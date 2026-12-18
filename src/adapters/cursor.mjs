// qgate Cursor adapter（Family A 变体）—— .cursor/rules/qgate.mdc + hooks 注册
// 规格：docs/PRODUCT-PLAN.md §3 Family A；安装纪律同 init.mjs（幂等/拒绝覆盖/marker）

import { existsSync, readFileSync, writeFileSync, mkdirSync, chmodSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";

const HOME = homedir();

export function setupCursor(cwd, pkgRoot) {
  const results = {};
  const qgateCmd = `node "${join(pkgRoot, "bin", "qgate.js")}" hook --host cursor`;

  // 1) 项目级规则文件 .cursor/rules/qgate.mdc（frontmatter + 正文）
  const rulesDir = join(cwd, ".cursor", "rules");
  const mdcPath = join(rulesDir, "qgate.mdc");
  mkdirSync(rulesDir, { recursive: true });
  const mdcBody = [
    "---",
    "description: qgate AI dev quality gate (always applied)",
    "alwaysApply: true",
    "---",
    "",
    "## qgate 规范（AI 开发行为门）",
    "",
    "任何代码变更前：先核对事实（查真实源码/表结构/既有实现），禁止凭记忆臆造；先给出修改计划等确认。",
    "任何代码变更结束前：必须输出「## 自检」标题并按规范清单逐条给出「通过/不通过/不涉及」，没有该标题不得结束。",
    "细则按栈阅读：Java→rules-java-spring.md，TS/Node→rules-ts-node.md，Python→rules-python.md，SQL→rules-sql.md，DDD→rules-ddd.md。",
  ].join("\n");
  if (existsSync(mdcPath)) {
    results.cursorRules = readFileSync(mdcPath, "utf8").includes("qgate") ? "exists" : "conflict";
  } else {
    writeFileSync(mdcPath, mdcBody, "utf8");
    results.cursorRules = "created";
  }

  // 2) 全局 skills 语义：Cursor 无 skills 目录——把规范细则编译进全局 rules（用户级）
  const globalRules = join(HOME, ".cursor", "rules");
  mkdirSync(globalRules, { recursive: true });
  const globalMdc = join(globalRules, "qgate-standard.mdc");
  const srcSkill = join(pkgRoot, "skills", "dev-standard", "SKILL.md");
  if (existsSync(globalMdc)) {
    results.cursorGlobalRules = readFileSync(globalMdc, "utf8").includes("qgate") ? "exists" : "conflict";
  } else {
    const skillText = existsSync(srcSkill) ? readFileSync(srcSkill, "utf8") : "（规范文件缺失）";
    writeFileSync(globalMdc, ["---", "description: qgate dev standard base rules", "alwaysApply: true", "---", "", skillText].join("\n"), "utf8");
    results.cursorGlobalRules = "created";
  }

  // 3) hooks（Cursor hooks.json，Claude 风格 JSON；Cursor hooks 处于演进期，失败不影响主链路）
  const hooksPath = join(HOME, ".cursor", "hooks.json");
  try {
    let cfg = {};
    try { cfg = JSON.parse(stripBom(readFileSync(hooksPath, "utf8"))); } catch { /* 首次 */ }
    cfg.PostToolUse = cfg.PostToolUse || [];
    const postEntry = { matcher: "edit_file|apply_patch|create_file", command: `${qgateCmd} --phase post` };
    if (!JSON.stringify(cfg.PostToolUse).includes("qgate")) {
      cfg.PostToolUse.push(postEntry);
      cfg.Stop = cfg.Stop || [];
      if (!JSON.stringify(cfg.Stop).includes("qgate")) cfg.Stop.push({ command: `${qgateCmd} --phase stop` });
      mkdirSync(dirname(hooksPath), { recursive: true });
      writeFileSync(hooksPath, JSON.stringify(cfg, null, 2), "utf8");
      results.cursorHooks = "added";
    } else results.cursorHooks = "exists";
  } catch {
    results.cursorHooks = "skipped (hooks 配置写入失败，pre-commit 门兜底)";
  }

  // 4) pre-commit 兜底（Cursor hooks 不稳定时仍是硬门）
  results.cursorPreCommit = setupPreCommit(cwd, pkgRoot);

  return results;
}

function setupPreCommit(cwd, pkgRoot) {
  const huskyHook = join(cwd, ".husky", "pre-commit");
  const gitHook = join(cwd, ".git", "hooks", "pre-commit");
  const target = existsSync(huskyHook) ? huskyHook : existsSync(join(cwd, ".git")) ? gitHook : null;
  if (!target) return "no-git";
  const isWin = process.platform === "win32";
  const line = `node "${join(pkgRoot, "bin", "qgate.js")}" ci --stage pre-commit || exit 1`;
  let text = "";
  try { text = readFileSync(target, "utf8"); } catch { text = "#!/bin/sh\n"; mkdirSync(dirname(target), { recursive: true }); }
  if (text.includes("qgate")) return "exists";
  if (target === gitHook && !text.startsWith("#!")) text = "#!/bin/sh\n" + text;
  writeFileSync(target, text + (text.endsWith("\n") || !text ? "" : "\n") + line + "\n", "utf8");
  if (!isWin && target === gitHook) {
    try { chmodSync(target, 0o755); } catch { /* 尽力 */ }
  }
  return "added";
}

function stripBom(s) { return s && s.charCodeAt(0) === 0xfeff ? s.slice(1) : s; }
