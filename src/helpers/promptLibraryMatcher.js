const fs = require("fs");
const path = require("path");

/**
 * 口喷工程库匹配与原文锁死拼接引擎
 * - 动态加载 prompts/library/ 下的独立条目（支持 index.json + 自动发现新增 .md）
 * - 单次 LLM 调用完成：口喷真实意图提炼 + 命中判定 + 可用性/待确认判定 + 意图植入句生成
 * - 代码级原文锁死：从磁盘逐字读取命中条目原文拼接，确保 0% 改写、精简或替换表达
 */

function extractVerbatimFromMarkdown(mdContent) {
  if (!mdContent) return "";
  const markerRegex = /^##\s*原文[^\r\n]*\r?\n+/m;
  const match = mdContent.match(markerRegex);
  if (match) {
    const startIdx = match.index + match[0].length;
    return mdContent.slice(startIdx).trim();
  }
  // 去掉可选 YAML frontmatter 后返回正文
  const withoutFrontmatter = mdContent.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, "");
  return withoutFrontmatter.trim();
}

function loadLibraryEntries(promptsDir) {
  const libraryDir = path.join(promptsDir, "library");
  if (!fs.existsSync(libraryDir)) {
    return { libraryDir, entries: [] };
  }

  const indexPath = path.join(libraryDir, "index.json");
  let indexedEntries = [];
  if (fs.existsSync(indexPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(indexPath, "utf-8"));
      if (Array.isArray(parsed.entries)) {
        indexedEntries = parsed.entries;
      }
    } catch (_) {}
  }

  const loadedMap = new Map();
  const entries = [];

  for (const meta of indexedEntries) {
    if (!meta || !meta.filename) continue;
    const fullPath = path.join(libraryDir, meta.filename);
    if (!fs.existsSync(fullPath)) continue;
    const rawMd = fs.readFileSync(fullPath, "utf-8");
    const verbatim = extractVerbatimFromMarkdown(rawMd);
    if (!verbatim) continue;
    const item = {
      id: meta.id || meta.filename.replace(/\.md$/i, ""),
      title: meta.title || meta.filename.replace(/\.md$/i, ""),
      category: meta.category || "未分类",
      source: meta.source || "external_shared",
      source_label: meta.source_label || "他人分享（外来素材）",
      filename: meta.filename,
      strict_verbatim: meta.strict_verbatim !== false,
      summary: meta.summary || "",
      triggers: Array.isArray(meta.triggers) ? meta.triggers : [],
      requires_confirm_if_missing: Array.isArray(meta.requires_confirm_if_missing)
        ? meta.requires_confirm_if_missing
        : [],
      verbatim
    };
    entries.push(item);
    loadedMap.set(meta.filename, true);
  }

  // 自动发现用户后续直接丢进 prompts/library/ 的新 .md 文件
  const allMdFiles = fs
    .readdirSync(libraryDir)
    .filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")
    .sort();

  for (const filename of allMdFiles) {
    if (loadedMap.has(filename)) continue;
    const fullPath = path.join(libraryDir, filename);
    const rawMd = fs.readFileSync(fullPath, "utf-8");
    const verbatim = extractVerbatimFromMarkdown(rawMd);
    if (!verbatim) continue;
    const baseName = filename.replace(/\.md$/i, "");
    entries.push({
      id: baseName,
      title: baseName,
      category: "自定义扩展",
      source: "external_shared",
      source_label: "外来/扩展素材",
      filename,
      strict_verbatim: true,
      summary: verbatim.slice(0, 80),
      triggers: [],
      requires_confirm_if_missing: [],
      verbatim
    });
  }

  return { libraryDir, entries };
}

function buildLibraryMatchPrompt(rawSpeechText, glossaryText, entries) {
  const catalogLines = entries.map((e) => {
    const triggersStr = e.triggers.length > 0 ? `触发词参考：${e.triggers.join("、")}` : "";
    const confirmReq =
      e.requires_confirm_if_missing.length > 0
        ? ` | 缺少则必须待确认的参数：${e.requires_confirm_if_missing.join("、")}`
        : "";
    return `- [${e.id}] ${e.title}（${e.category}）：${e.summary} ${triggersStr}${confirmReq}`;
  });

  return `你是「口喷工程库」的语音意图编译器与条目匹配裁判。

请阅读用户的【原始语音文本】和【工程库条目目录】，完成以下 4 件事，并**严格只输出一个合法 JSON 对象**（不要输出任何 Markdown 代码块之外的说明）：

1. **提炼本次真实意图（refined_intent）**：
   - 彻底去除口语废词（呃、嗯、然后呢、那个、的话等），参考【专属术语词典】纠正同音错字（如 A准→Agent、CII→CLI、线误→线索）。
   - 如果没有命中任何工程库条目：按清晰、精炼的 AI Coding 结构化提示词整理输出（短句精炼成 1–2 句，多要点用编号分点）。
   - 如果命中了工程库条目：用简洁准确的语言提炼用户本次真正想针对什么模块/问题/目标执行，**严禁编造语音里未提及的任何细节**。
   - **绝不回答用户的问题，只做提示词与意图整理**。

2. **自动匹配工程库条目（matched）**：
   - 判断用户本次口喷的真实意图，是否明确命中了目录中的 0 条、1 条或多条 Prompt。
   - 不要牵强硬凑！普通日常开发需求如果与目录条目无关，\`matched\` 必须为空数组 \`[]\`。

3. **可用性判断（status: "usable" 或 "need_confirm"）**：
   - \`"usable"\`：用户意图明确命中该条，且该条不缺少必填参数（若条目标注了「缺少则必须待确认的参数」如具体天数/时间范围，而用户语音里**明确说了**具体天数如“最近7天”，才可判为 \`usable\`）。
   - \`"need_confirm"\`：满足以下任意一条时，**必须判为 \`need_confirm\`**，并在 \`reason\` 中说明需向用户确认什么：
     a) 用户意图只是模糊擦边、无法确定是否真要严格套用该条；
     b) 该条目原文依赖关键参数（如“最近XX天”“最近XX时间”）而用户语音中未提及具体数值，绝不能擅自编造；
     c) 原文包含强动作指令（如“直接合并上线”）而用户语音中未明确授权直接上线，或存在冲突需要用户确认。

4. **意图植入（intent_injection，仅 usable 条目填写）**：
   - 用 1–2 句话写清「如何把用户本次的真实业务意图与目标对象，植入到该条原文 Prompt 的执行中」（后续系统会代码级把该条**逐字原文**完整拼在下面，你绝对不要在 JSON 里重写或精简原文）。

【JSON 输出格式（严格遵守）】
{
  "refined_intent": "清理并纠错后的本次真实意图/指令",
  "matched": [
    {
      "id": "条目ID，必须严格来自目录",
      "status": "usable 或 need_confirm",
      "intent_injection": "仅 status=usable 时填写：结合本次真实意图的执行指向（绝不编造未提及细节）",
      "reason": "仅 status=need_confirm 时填写：向用户确认是否套用及需补充的信息"
    }
  ]
}

【专属术语词典】
${glossaryText || "（无）"}

【工程库条目目录（来源：他人分享素材）】
${catalogLines.join("\n")}

【原始语音文本】
\`\`\`
${rawSpeechText}
\`\`\`

请直接输出上述 JSON 对象：`;
}

function extractJsonObject(rawText) {
  if (!rawText || typeof rawText !== "string") return null;
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  try {
    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
  } catch (_) {
    return null;
  }
}

function stitchLibraryResult(llmOutputText, entries) {
  const parsed = extractJsonObject(llmOutputText);
  if (!parsed || typeof parsed !== "object") {
    return {
      usedLibrary: false,
      text: (llmOutputText || "").trim(),
      usableIds: [],
      confirmIds: []
    };
  }

  const refinedIntent = (parsed.refined_intent || "").trim();
  const matchedList = Array.isArray(parsed.matched) ? parsed.matched : [];
  const entryMap = new Map(entries.map((e) => [e.id, e]));

  const usableItems = [];
  const confirmItems = [];
  const seenIds = new Set();

  for (const m of matchedList) {
    if (!m || !m.id || seenIds.has(m.id)) continue;
    const entry = entryMap.get(m.id);
    if (!entry) continue;
    seenIds.add(m.id);

    if (m.status === "usable") {
      usableItems.push({
        entry,
        intentInjection: (m.intent_injection || "").trim()
      });
    } else {
      confirmItems.push({
        entry,
        reason: (m.reason || "语义存在不确定性，请确认是否按该条原文套用。").trim()
      });
    }
  }

  // 未命中任何条目时，直接输出干净的 AI Coding 结构化意图，零额外噪音
  if (usableItems.length === 0 && confirmItems.length === 0) {
    return {
      usedLibrary: false,
      text: refinedIntent || (llmOutputText || "").trim(),
      usableIds: [],
      confirmIds: []
    };
  }

  const sections = [];

  if (refinedIntent) {
    sections.push(`【本次真实意图】\n${refinedIntent}`);
  }

  if (usableItems.length > 0) {
    const blocks = usableItems.map(({ entry, intentInjection }) => {
      const injectLine = intentInjection
        ? `> 意图植入：${intentInjection}\n\n`
        : "";
      return `### [${entry.id}] ${entry.title}（来源：${entry.source_label}）\n${injectLine}${entry.verbatim}`;
    });
    sections.push(
      `【已命中口喷工程库 Prompt（严格按原文执行，未改写、未精简，已植入本次意图）】\n\n${blocks.join("\n\n---\n\n")}`
    );
  }

  if (confirmItems.length > 0) {
    const confirmLines = confirmItems.map(
      ({ entry, reason }) => `- **[${entry.id}] ${entry.title}**（来源：${entry.source_label}）：${reason}`
    );
    sections.push(
      `【待确认条目（暂未自动套用，请确认后再决定是否执行）】\n${confirmLines.join("\n")}`
    );
  }

  return {
    usedLibrary: true,
    text: sections.join("\n\n"),
    usableIds: usableItems.map((i) => i.entry.id),
    confirmIds: confirmItems.map((i) => i.entry.id)
  };
}

module.exports = {
  loadLibraryEntries,
  buildLibraryMatchPrompt,
  stitchLibraryResult
};
