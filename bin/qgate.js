#!/usr/bin/env node
// qgate CLI 入口 —— 子命令路由
// 设计规格：docs/PRODUCT-PLAN.md §8、installer/README.md

import { runInit } from "../src/commands/init.mjs";
import { runDetect } from "../src/commands/detect.mjs";
import { runHook } from "../src/core/hook.mjs";
import { runDoctor } from "../src/commands/doctor.mjs";
import { verifyFile } from "../src/core/verify-sql.mjs";
import { issueLicense } from "../src/core/license.mjs";

const [, , cmd, ...rest] = process.argv;
const arg = (name) => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : undefined;
};

try {
  switch (cmd) {
    case "init":
      await runInit({ host: arg("--host") });
      break;
    case "detect":
      await runDetect(arg("--cwd") || process.cwd());
      break;
    case "hook":
      // 强制自检门：stdin 收宿主事件，stdout/exit code 回 verdict
      await runHook({ host: arg("--host"), phase: arg("--phase") });
      break;
    case "verify":
      if (!rest.length) { console.error("usage: qgate verify <file.xml|file.sql>..."); process.exit(2); }
      for (const f of rest) {
        const r = await verifyFile(f);
        console.log(JSON.stringify(r, null, 2));
        if (r.failed > 0) process.exitCode = 1;
      }
      break;
    case "ci":
      // Family C 硬门：pre-commit 阶段对 staged diff 涉及的 SQL 做 EXPLAIN；自检拦截靠 stop 阶段
      console.error("qgate ci: pre-commit SQL 验证 MVP 版——直接复用 verify（对 staged 的 .xml/.sql 文件）");
      {
        const { execSync } = await import("node:child_process");
        let staged = [];
        try { staged = execSync("git diff --cached --name-only --diff-filter=ACM", { encoding: "utf8" }).split("\n").map(s => s.trim()).filter(Boolean); } catch {}
        const sqlFiles = staged.filter(f => /\.(xml|sql)$/i.test(f));
        if (!sqlFiles.length) { console.log("qgate ci: staged 无 SQL 文件，通过"); break; }
        let failed = 0;
        for (const f of sqlFiles) {
          const r = await verifyFile(f);
          console.log(JSON.stringify(r));
          failed += r.failed || 0;
        }
        if (failed > 0) { console.error(`qgate ci: ${failed} 条 SQL EXPLAIN 失败，拒绝提交（修复后重试，或 qgate doctor 查配置）`); process.exit(1); }
      }
      break;
    case "doctor":
      await runDoctor();
      break;
    case "login":
      {
        const licensee = arg("--email") || "dev@local";
        const days = parseInt(arg("--days") || "30", 10);
        const lic = issueLicense({ licensee, days });
        console.log(JSON.stringify({ issued: true, licensee: lic.licensee, plan: lic.plan, expiresAt: lic.expiresAt, note: "MVP 开发模式本地签发；正式版走 Workers 签发" }, null, 2));
      }
      break;
    case "update":
      console.error("qgate update: 规则热更新未实现（MVP 后续版本）");
      process.exit(2);
      break;
    default:
      console.log(`qgate — AI dev quality gate

Usage:
  qgate init [--host claude|cursor|codex|opencode|all]   挂载到宿主
  qgate detect [cwd]                                     扫描仓库特征写 profile
  qgate hook --host <host> --phase <pre|post|stop>       hooks 入口（由宿主调用）
  qgate doctor                                           体检安装状态`);
  }
} catch (e) {
  console.error(`qgate error: ${e.message}`);
  process.exit(1);
}
