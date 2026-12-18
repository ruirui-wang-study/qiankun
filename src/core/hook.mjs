// qgate 强制自检门核心 —— 宿主 hook 事件 → 规范化事件 → 检查 → verdict
// 行为规格：specs/REUSE-SPECS.md §1（源自内部工具 224 行实现的生产验证结论）
//
// 三阶段语义：
//   post: 编辑事件检出业务代码修改 → 会话置 pending → 输出 additionalContext 提醒自检
//   stop: 回复不含自检标题（marker）且会话 pending → block 一次并说明原因
//   pre : 预留（当前不做前置阻断）
//
// 纪律：stdin 必须完整读入再解析；输出 UTF-8 无 BOM；全程静默失败（hook 崩溃不阻塞宿主）；
//       冷启 <200ms —— 零依赖、无同步 IO（除 stdin/config 缓存）。

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const QGATE_DIR = join(homedir(), ".qgate");
const SESSIONS_DIR = join(QGATE_DIR, "sessions");
const MARKER_DEFAULT = "## 自检";
// 编辑类工具名归一表（多宿主差异 → 统一动词）
const EDIT_TOOLS = new Set([
  "edit", "write", "patch", "apply_patch", "multiedit", "notebookedit",
  "replace", "create_file", "edit_file", "edit_note", "str_replace_editor",
  "str_replace_based_edit_tool",
]);
// 代码文件扩展名白名单（触发 pending 的才是"业务代码"）
const CODE_EXTS = new Set([
  ".java", ".xml", ".vue", ".sql", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
  ".py", ".go", ".rs", ".php", ".rb", ".kt", ".swift", ".cs", ".c", ".cpp", ".h",
  ".yaml", ".yml", ".json", ".properties", ".gradle", ".html", ".css", ".scss",
]);
// 临时/产物目录排除（内部工具生产验证的清单）
const EXCLUDED_PATH_PARTS = [
  "/.tmp/", "\\tmp\\", "/outputs/", "\\outputs\\", "/node_modules/", "\\node_modules\\",
  "/target/", "\\target\\", "/dist/", "\\dist\\", "/build/", "\\build\\", "/.git/",
  "\\dist\\", "__pycache__", ".venv", "site-packages",
];

/** 读 stdin 为完整字符串（不依赖 TTY，超时兜底防挂死） */
function readStdin(timeoutMs = 3000) {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) return resolve("");
    let data = "";
    const timer = setTimeout(() => resolve(data), timeoutMs);
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => { data += c; });
    process.stdin.on("end", () => { clearTimeout(timer); resolve(data); });
    process.stdin.on("error", () => { clearTimeout(timer); resolve(data); });
  });
}

/** 多宿主字段名兜底归一（claude/cursor/codex/opencode 的 JSON 字段名有差异） */
function normalizeEvent(raw, host, phase) {
  // 剥 UTF-8 BOM——Windows 管道（PowerShell 5.1 Out-File 默认 UTF-16/带 BOM）常见坑，
  // 内部工具生产验证结论之一：不剥 BOM 则 JSON.parse 失败 → 事件按空处理 → pending 永远不写
  let text = raw || "";
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let body = {};
  try { body = JSON.parse(text.trim() || "{}"); } catch { /* 非法 JSON 按空事件处理 */ }
  const tool = body.tool_name || body.toolName || body.tool || body.name || "";
  const filePath = body.file_path || body.filePath || body.path || body.target_file
    || body.tool_input?.file_path || body.tool_input?.filePath || body.tool_input?.path || "";
  const sessionId = body.session_id || body.sessionId || body.conversation_id
    || body.transcript_path || "default";
  return { host, phase, tool: String(tool).toLowerCase(), filePath: String(filePath), sessionId: String(sessionId) };
}

const isEditTool = (t) => EDIT_TOOLS.has(t) || t.includes("edit") || t.includes("write") || t.includes("patch");
const isCodeFile = (p) => CODE_EXTS.has(p.slice(p.lastIndexOf(".")).toLowerCase());
const isExcludedPath = (p) => EXCLUDED_PATH_PARTS.some((part) => p.includes(part));

/** 会话 pending 标记文件（跨进程，因为 post 与 stop 是两次独立 hook 调用） */
const pendingPath = (sid) => join(SESSIONS_DIR, `${sid.replace(/[^\w.-]/g, "_")}.pending`);

function setPending(sid) {
  try {
    mkdirSync(SESSIONS_DIR, { recursive: true });
    writeFileSync(pendingPath(sid), new Date().toISOString(), "utf8");
  } catch { /* 静默：pending 失败只影响拦截精度，不影响宿主 */ }
}
function takePending(sid) {
  const p = pendingPath(sid);
  try {
    if (!existsSync(p)) return false;
    const existed = readFileSync(p, "utf8");
    try { writeFileSync(p, ""); } catch { /* 保留原文件亦可 */ }
    return existed.length > 0;
  } catch { return false; }
}

export async function runHook({ host = "claude", phase = "post" }) {
  const raw = await readStdin();
  const ev = normalizeEvent(raw, host, phase);
  // stop 分支需要原始 JSON（transcript_path）——同样剥 BOM
  let body = {};
  try {
    let text = raw || "";
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    body = JSON.parse(text.trim() || "{}");
  } catch { /* 同 normalizeEvent */ }

  // ---- post：编辑了业务代码 → 置 pending + 提醒自检 ----
  if (ev.phase === "post") {
    if (isEditTool(ev.tool) && ev.filePath && isCodeFile(ev.filePath) && !isExcludedPath(ev.filePath)) {
      setPending(ev.sessionId);
      // Claude-JSON 族：additionalContext 注入提醒；其他宿主 exit 0 即可（规则文本里已有软约束）
      if (ev.host === "claude" || ev.host === "cursor") {
        process.stdout.write(JSON.stringify({
          additionalContext: `代码已变更（业务代码，非临时脚本或文档）。结束前必须先读 qgate 规范自检清单（skills/dev-standard/SKILL.md「自检」节），并在回复里写出「## 自检」标题，逐条写「通过」「不通过」或「不涉及」。没有该标题不能结束。`,
        }));
      }
    }
    return; // exit 0
  }

  // ---- stop：pending 且回复无自检标题 → block 一次 ----
  if (ev.phase === "stop") {
    const pending = takePending(ev.sessionId);
    // 回复文本：优先 transcript（宿主给路径），stdin 里直接带内容时也可用
    let hasMarker = true; // 默认放行：拿不到回复内容时不误伤
    const transcript = body?.transcript_path || "";
    if (transcript && existsSync(transcript)) {
      try {
        const lines = readFileSync(transcript, "utf8").trim().split("\n");
        const text = lines.slice(-5).join("\n"); // 末尾几行足够判断 marker
        hasMarker = text.includes(MARKER_DEFAULT);
      } catch { hasMarker = true; }
    }
    if (pending && !hasMarker) {
      // Claude-JSON 族阻断语义：decision block + reason（喂回模型）
      process.stdout.write(JSON.stringify({
        decision: "block",
        reason: "本次会话修改了业务代码，但回复里没有「## 自检」清单。请按 skills/dev-standard/SKILL.md「自检清单」逐条给出「通过/不通过/不涉及」后结束。纯问答/文档改动可回复「本次无业务代码变更」。",
      }));
      process.exitCode = 0; // Claude hooks 用 JSON decision，不用 exit code
      return;
    }
    return;
  }

  // ---- pre：预留 ----
  return;
}
