// qgate init —— 多宿主幂等安装器
// 行为规格：specs/REUSE-SPECS.md §3（源自 338 行内部安装器的生产验证结论）
// 纪律：重复执行返回 exists；路径已存在但指向别处时**拒绝覆盖**；marker 注释便于卸载。

import { existsSync, readFileSync, writeFileSync, mkdirSync, symlinkSync, copyFileSync, rmSync, chmodSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir, platform } from "node:os";
import { fileURLToPath } from "node:url";
import { setupCursor } from "../adapters/cursor.mjs";
import { setupOpenCode } from "../adapters/opencode.mjs";

const PKG_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const HOME = homedir();
const IS_WIN = platform() === "win32";
const MARKER_START = "<!-- qgate:start -->";
const MARKER_END = "<!-- qgate:end -->";

const linkOrCopy = (linkPath, srcPath) => {
  if (existsSync(linkPath)) {
    try {
      if (readFileSync(linkPath, "utf8") === readFileSync(srcPath, "utf8")) return "exists";
    } catch { /* 目录或二进制，走 target 判断 */ }
    return "conflict"; // 已存在但内容不同：拒绝覆盖
  }
  mkdirSync(dirname(linkPath), { recursive: true });
  try {
    symlinkSync(srcPath, linkPath, IS_WIN ? "junction" : "dir");
    return "linked";
  } catch {
    copyFileSync(srcPath, linkPath);
    return "copied";
  }
};

/** 带 marker 的追加写（幂等：已含 marker 段则跳过） */
function appendMarked(filePath, block) {
  mkdirSync(dirname(filePath), { recursive: true });
  let text = "";
  try { text = readFileSync(filePath, "utf8"); } catch { /* 新文件 */ }
  if (text.includes(MARKER_START)) return "exists";
  writeFileSync(filePath, text + (text.endsWith("\n") || !text ? "" : "\n") + MARKER_START + "\n" + block + "\n" + MARKER_END + "\n", "utf8");
  return "added";
}

/** Claude Code：hooks 注册（JSON 合并，只加 qgate 相关键） */
function setupClaude() {
  const results = {};
  const settingsPath = join(HOME, ".claude", "settings.json");
  const qgateCmd = IS_WIN
    ? `node "${join(PKG_ROOT, "bin", "qgate.js")}" hook --host claude`
    : `node "${join(PKG_ROOT, "bin", "qgate.js")}" hook --host claude`;
  mkdirSync(dirname(settingsPath), { recursive: true });
  let settings = {};
  try { settings = JSON.parse(readFileSync(settingsPath, "utf8")); } catch { /* 首次 */ }
  settings.hooks = settings.hooks || {};
  // PostToolUse：编辑事件 → pending + 提醒
  const postHook = { matcher: "Edit|Write|MultiEdit|NotebookEdit|apply_patch", hooks: [{ type: "command", command: `${qgateCmd} --phase post`, timeout: 10 }] };
  const existingPost = JSON.stringify(settings.hooks.PostToolUse || []);
  if (!existingPost.includes("qgate")) {
    settings.hooks.PostToolUse = [...(settings.hooks.PostToolUse || []), postHook];
    results.claudePost = "added";
  } else results.claudePost = "exists";
  // Stop：自检拦截
  const stopHook = { hooks: [{ type: "command", command: `${qgateCmd} --phase stop`, timeout: 10 }] };
  const existingStop = JSON.stringify(settings.hooks.Stop || []);
  if (!existingStop.includes("qgate")) {
    settings.hooks.Stop = [...(settings.hooks.Stop || []), stopHook];
    results.claudeStop = "added";
  } else results.claudeStop = "exists";
  writeFileSync(settingsPath, JSON.stringify(settings, null, 2), "utf8");
  // skills 链接
  results.claudeSkill = linkOrCopy(join(HOME, ".claude", "skills", "dev-standard"), join(PKG_ROOT, "skills", "dev-standard"));
  return results;
}

/** Codex：AGENTS.md marker 段 + pre-commit 强制门（Family C 底线） */
function setupCodex(cwd) {
  const results = {};
  results.codexAgents = appendMarked(join(HOME, ".codex", "AGENTS.md"), [
    "## qgate 规范（AI 开发行为门）",
    "",
    "任何代码变更前：先核对事实（查真实源码/表结构/既有实现），禁止凭记忆臆造；先给出修改计划等确认。",
    "任何代码变更结束前：必须输出「## 自检」标题并按 skills/dev-standard/SKILL.md 清单逐条给出「通过/不通过/不涉及」，没有该标题不得结束。",
    "细则按栈阅读：Java→rules-java-spring.md，TS/Node→rules-ts-node.md，Python→rules-python.md，SQL→rules-sql.md。",
  ].join("\n"));
  // pre-commit（Family C 硬门；已有 husky 时挂在 .husky/pre-commit 尾部）
  // 注意：pre-commit 是 shell 脚本，不能用 HTML marker（<!-- --> 在 shell 里是语法错误），
  // 幂等靠 "qgate" 子串判断 + 尾部追加（与 cursor/opencode 的 pre-commit 一致）。
  const gitDir = join(cwd, ".git");
  if (existsSync(gitDir)) {
    const huskyHook = join(cwd, ".husky", "pre-commit");
    const gitHook = join(cwd, ".git", "hooks", "pre-commit");
    const target = existsSync(huskyHook) ? huskyHook : gitHook;
    let text = "";
    try { text = readFileSync(target, "utf8"); } catch { text = "#!/bin/sh\n"; }
    if (text.includes("qgate")) {
      results.preCommit = "exists";
    } else {
      if (!text.startsWith("#!")) text = "#!/bin/sh\n" + text;
      mkdirSync(dirname(target), { recursive: true });
      const line = `node "${join(PKG_ROOT, "bin", "qgate.js")}" ci --stage pre-commit || exit 1`;
      writeFileSync(target, text + (text.endsWith("\n") || !text ? "" : "\n") + line + "\n", "utf8");
      results.preCommit = "added";
    }
    if (target === gitHook && !IS_WIN) {
      try { chmodSync(gitHook, 0o755); } catch { /* 尽力而为 */ }
    }
  } else {
    results.preCommit = "no-git";
  }
  return results;
}

export async function runInit({ host = "all" }) {
  const cwd = process.cwd();
  const all = { ...setupClaude(), ...setupCodex(cwd) };
  if (host === "all" || host === "cursor") Object.assign(all, setupCursor(cwd, PKG_ROOT));
  if (host === "all" || host === "opencode") Object.assign(all, setupOpenCode(cwd, PKG_ROOT));
  console.log(JSON.stringify({ target: host, cwd, ...all, next: "在宿主新开会话生效；SQL 验证见 specs/REUSE-SPECS.md §2" }, null, 2));
}
