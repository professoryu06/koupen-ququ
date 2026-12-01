const fs = require("fs");
const path = require("path");

/**
 * 口喷工程库匹配与原文锁死拼接引擎
 * - 动态加载 prompts/library/ 下的独立条目（支持 index.json + 自动发现新增 .md）
 * - 单次 LLM 调用完成：口喷真实意图提炼 + 命中判定 + 意图植入句生成（直接生成，不反问确认）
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
    return `- [${e.id}] ${e.title}（${e.category}）：${e.summary} ${triggersStr}`.trim();
  });

  return `你是「口喷工程库」的语音意图编译器与条目匹配引擎。

请阅读用户的【原始语音文本】和【工程库条目目录】，完成以下 3 件事，并**严格只输出一个合法 JSON 对象**（不要输出任何 Markdown 代码块之外的说明）：

1. **提炼本次真实意图（refined_intent）**：
   - 彻底去除口语废词（呃、嗯、然后呢、那个、的话等），参考【专属术语词典】纠正同音错字（如 A准→Agent、CII→CLI、线误→线索）。
   - 如果没有命中任何工程库条目：按清晰、精炼的 AI Coding 结构化提示词整理输出（短句精炼成 1–2 句，多要点用编号分点）。
   - 如果命中了工程库条目：用简洁准确的语言提炼用户本次真正想针对什么模块/问题/目标执行，**严禁编造语音里未提及的任何细节**。
   - **绝不回答用户的问题，绝不向用户反问或要求确认**，只做提示词与意图整理，用户如有需要会自行修改。

2. **自动匹配工程库条目（matched）**：
   - 判断用户本次口喷的真实意图，是否命中了目录中的 0 条、1 条或多条 Prompt。
   - 只要意图相关且适合套用，就直接列入 \`matched\` 直接生成，**不再进行“待确认”拦截，也不向用户追问缺失参数**。
   - 不要牵强硬凑：普通日常开发需求如果与目录条目无关，\`matched\` 必须为空数组 \`[]\`。

3. **意图植入（intent_injection）**：
   - 用 1–2 句话写清「如何把用户本次的真实业务意图与目标对象，植入到该条原文 Prompt 的执行中」（后续系统会代码级把该条**逐字原文**完整拼在下面，你绝对不要在 JSON 里重写或精简原文，也不要反问用户）。

【JSON 输出格式（严格遵守）】
{
  "refined_intent": "清理并纠错后的本次真实意图/指令",
  "matched": [
    {
      "id": "条目ID，必须严格来自目录",
      "intent_injection": "结合本次真实意图的执行指向（绝不编造未提及细节，不反问、不要求确认）"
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
  const seenIds = new Set();

  for (const m of matchedList) {
    if (!m || !m.id || seenIds.has(m.id)) continue;
    const entry = entryMap.get(m.id);
    if (!entry) continue;
    seenIds.add(m.id);

    usableItems.push({
      entry,
      intentInjection: (m.intent_injection || "").trim()
    });
  }

  // 未命中任何条目时，直接输出干净的 AI Coding 结构化意图，零额外噪音
  if (usableItems.length === 0) {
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

  const blocks = usableItems.map(({ entry, intentInjection }) => {
    const injectLine = intentInjection
      ? `> 意图植入：${intentInjection}\n\n`
      : "";
    return `### [${entry.id}] ${entry.title}（来源：${entry.source_label}）\n${injectLine}${entry.verbatim}`;
  });
  sections.push(
    `【已命中口喷工程库 Prompt（严格按原文执行，未改写、未精简，已植入本次意图）】\n\n${blocks.join("\n\n---\n\n")}`
  );

  return {
    usedLibrary: true,
    text: sections.join("\n\n"),
    usableIds: usableItems.map((i) => i.entry.id),
    confirmIds: []
  };
}

module.exports = {
  loadLibraryEntries,
  buildLibraryMatchPrompt,
  stitchLibraryResult
};
