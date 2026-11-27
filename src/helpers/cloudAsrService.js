const fs = require("fs");
const path = require("path");

/**
 * 云端多语种 ASR（阿里云千问 qwen3-asr-flash）+ 静音能量检测 + 废语料闸门 + 确定性纠错
 * 支持粤语、普通话、英文混说，零本地模型下载
 */

const DEFAULT_QWEN_ASR_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";
const DEFAULT_QWEN_ASR_MODEL = "qwen3-asr-flash";

/**
 * 检查 16-bit PCM WAV 音频是否几乎为静音，避免误触空音频导致云端 ASR 幻觉回显热词
 */
function analyzeWavAudio(wavBuffer) {
  if (!wavBuffer || wavBuffer.length <= 44) {
    return { durationSec: 0, rms: 0, isSilent: true };
  }
  // 粗略查找 "data" chunk，兼容标准 44 字节头或带扩展头的 WAV
  let dataOffset = 44;
  let dataSize = wavBuffer.length - 44;
  const dataMarker = wavBuffer.indexOf(Buffer.from("data"));
  if (dataMarker !== -1 && dataMarker + 8 < wavBuffer.length) {
    dataSize = Math.min(wavBuffer.readUInt32LE(dataMarker + 4), wavBuffer.length - (dataMarker + 8));
    dataOffset = dataMarker + 8;
  }

  let sampleRate = 16000;
  try {
    sampleRate = wavBuffer.readUInt32LE(24) || 16000;
  } catch (_) {}

  const numSamples = Math.floor(dataSize / 2);
  if (numSamples <= 0) {
    return { durationSec: 0, rms: 0, isSilent: true };
  }

  let sumSq = 0;
  const step = numSamples > 32000 ? 4 : 1; // 长音频抽样提速
  let count = 0;
  for (let i = 0; i < numSamples; i += step) {
    const sample = wavBuffer.readInt16LE(dataOffset + i * 2) / 32768;
    sumSq += sample * sample;
    count++;
  }

  const rms = Math.sqrt(sumSq / Math.max(1, count));
  const durationSec = numSamples / sampleRate;
  // 极短(<0.25s)或能量极低(纯静音底噪)直接判为静音
  const isSilent = durationSec < 0.25 || rms < 0.0025;
  return { durationSec: Number(durationSec.toFixed(2)), rms: Number(rms.toFixed(5)), isSilent };
}

/**
 * 调用阿里云千问 qwen3-asr-flash（OpenAI 兼容 HTTP 接口，支持粤语/普通话/英语自动识别 + 术语上下文热词）
 */
async function transcribeWithQwenCloudASR(wavBuffer, options = {}) {
  const {
    apiKey,
    baseUrl = DEFAULT_QWEN_ASR_URL,
    model = DEFAULT_QWEN_ASR_MODEL,
    language = "auto",
    glossaryText = "",
    timeoutMs = 30000
  } = options;

  if (!apiKey || !apiKey.trim()) {
    throw new Error("未配置阿里云千问 ASR API Key，请在设置页填写");
  }

  const audioInfo = analyzeWavAudio(wavBuffer);
  if (audioInfo.isSilent) {
    return {
      success: true,
      skipped: true,
      skipReason: "检测到静音或极短误触音频，已自动拦截",
      text: "",
      raw_text: "",
      duration: audioInfo.durationSec,
      language: language || "auto",
      provider: "qwen_cloud"
    };
  }

  const endpoint = baseUrl.includes("/chat/completions")
    ? baseUrl.trim()
    : `${baseUrl.replace(/\/+$/, "")}/chat/completions`;

  const b64Audio = `data:audio/wav;base64,${wavBuffer.toString("base64")}`;

  const messages = [];
  const cleanGlossary = (glossaryText || "").trim();
  if (cleanGlossary) {
    messages.push({
      role: "system",
      content: [{ type: "text", text: cleanGlossary }]
    });
  }
  messages.push({
    role: "user",
    content: [{ type: "input_audio", input_audio: { data: b64Audio } }]
  });

  const asrOptions = { enable_itn: true };
  if (language && language !== "auto") {
    asrOptions.language = language;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startTime = Date.now();

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        asr_options: asrOptions
      }),
      signal: controller.signal
    });

    const elapsedMs = Date.now() - startTime;
    const rawRespText = await response.text();

    if (!response.ok) {
      throw new Error(`千问云端 ASR 请求失败 (HTTP ${response.status}): ${rawRespText.slice(0, 260)}`);
    }

    const data = JSON.parse(rawRespText);
    const msg = data.choices?.[0]?.message;
    let transcript = (msg?.content || "").trim();
    const detectedLang = msg?.annotations?.[0]?.language || language || "auto";

    // 防御性拦截：极少数背景噪声下如果模型把热词表原封不动回显出来，直接视为空音频丢弃
    if (cleanGlossary && transcript && transcript.replace(/[.,，。\s]/g, "") === cleanGlossary.replace(/[.,，。、\s]/g, "")) {
      return {
        success: true,
        skipped: true,
        skipReason: "检测到纯背景底噪回显，已自动丢弃",
        text: "",
        raw_text: "",
        duration: audioInfo.durationSec,
        elapsedMs,
        language: detectedLang,
        provider: "qwen_cloud"
      };
    }

    return {
      success: true,
      skipped: false,
      text: transcript,
      raw_text: transcript,
      duration: audioInfo.durationSec,
      elapsedMs,
      language: detectedLang,
      model,
      provider: "qwen_cloud"
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 废语料闸门 + 确定性铁错词替换表（0 Token 毫秒级净化）
 */
function applyDeterministicPurification(rawText, promptsDir) {
  const input = (rawText || "").trim();
  if (!input) {
    return { skipped: true, skipReason: "识别文本为空", text: "", appliedRules: [] };
  }

  let rulesConfig = { replacements: [], garbage_short_words: [] };
  try {
    const rulesPath = path.join(promptsDir, "asr_replacements.json");
    if (fs.existsSync(rulesPath)) {
      rulesConfig = JSON.parse(fs.readFileSync(rulesPath, "utf-8"));
    }
  } catch (_) {}

  // 1. 废语料闸门：去标点后长度 < 4 且属于无实义语气单字/系统回显，直接丢弃
  const stripped = input.replace(/[，。！？、,.!?\s~～…]/g, "");
  const garbageSet = new Set(
    Array.isArray(rulesConfig.garbage_short_words) ? rulesConfig.garbage_short_words : []
  );
  if (
    stripped.length === 0 ||
    input.includes("请提供需要优化的原始文本") ||
    (stripped.length <= 2 && garbageSet.has(stripped)) ||
    (stripped.length < 4 && [...stripped].every((ch) => garbageSet.has(ch)))
  ) {
    return {
      skipped: true,
      skipReason: `已拦截无实义短语料「${input}」`,
      text: "",
      appliedRules: []
    };
  }

  // 2. 确定性铁错词替换（0 成本秒修）
  let cleaned = input;
  const appliedRules = [];
  for (const rule of rulesConfig.replacements || []) {
    if (!rule || !rule.pattern || typeof rule.replace !== "string") continue;
    try {
      const regex = new RegExp(rule.pattern, rule.flags || "g");
      if (regex.test(cleaned)) {
        cleaned = cleaned.replace(regex, rule.replace);
        appliedRules.push(`${rule.pattern} -> ${rule.replace}`);
      }
    } catch (_) {}
  }

  return {
    skipped: false,
    text: cleaned,
    appliedRules
  };
}

module.exports = {
  DEFAULT_QWEN_ASR_URL,
  DEFAULT_QWEN_ASR_MODEL,
  analyzeWavAudio,
  transcribeWithQwenCloudASR,
  applyDeterministicPurification
};
