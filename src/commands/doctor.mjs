// qgate doctor —— 体检安装状态 + 指引用户修复
import { existsSync, readdirSync, statSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const QGATE_DIR = join(homedir(), ".qgate");

export async function runDoctor() {
  const lines = [];
  const ok = (m) => lines.push(`  ✓ ${m}`);
  const bad = (m) => lines.push(`  ✗ ${m}（修复：见 docs/PRODUCT-PLAN.md）`);
  const warn = (m) => lines.push(`  ! ${m}`);

  // profile
  const profilePath = join(QGATE_DIR, "profile.json");
  if (existsSync(profilePath)) {
    ok(`profile: ${profilePath}`);
  } else {
    bad("未检测到 profile，先在项目目录运行 qgate detect");
  }

  // 各宿主注册状态
  const home = process.env.HOME || process.env.USERPROFILE || ".";
  const claudeSettings = join(home, ".claude", "settings.json");
  lines.push("宿主注册：");
  if (existsSync(claudeSettings)) {
    const s = readFileSync(claudeSettings, "utf8");
    lines.push(s.includes("qgate")
      ? `  ✓ Claude Code hooks 已注册`
      : `  ! Claude Code settings 存在但无 qgate hooks（重跑 qgate init --host claude）`);
  } else {
    warn("未找到 Claude Code（未安装或未使用）");
  }
  if (existsSync(join(home, ".codex", "AGENTS.md"))) {
    const a = readFileSync(join(home, ".codex", "AGENTS.md"), "utf8");
    lines.push(a.includes("qgate") ? "  ✓ Codex AGENTS.md 已注入" : "  ! Codex AGENTS.md 无 qgate 段");
  } else {
    warn("未找到 Codex（未安装或未使用）");
  }

  // pending 残留（拦截误伤排查用）
  const sessions = join(QGATE_DIR, "sessions");
  if (existsSync(sessions)) {
    const pend = readdirSync(sessions).filter((f) => {
      const p = join(sessions, f);
      try { return f.endsWith(".pending") && statSync(p).size > 0; } catch { return false; }
    });
    lines.push(pend.length ? `  ! ${pend.length} 个会话 pending 残留（若被误拦可删除 ${sessions} 下对应文件）` : "  ✓ 无 pending 残留");
  }

  // 本地崩溃日志
  const logs = join(QGATE_DIR, "logs");
  if (existsSync(logs)) {
    const n = readdirSync(logs).length;
    lines.push(n > 0 ? `  ! 本地有 ${n} 条错误日志（qgate doctor --send 可上传净化报告，MVP 暂未实现上传）` : "  ✓ 无错误日志");
  }

  console.log(`qgate doctor\n${lines.join("\n")}`);
}
