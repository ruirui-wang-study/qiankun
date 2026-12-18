#!/usr/bin/env node
// qgate CLI 入口 —— 子命令路由
// 设计规格：docs/PRODUCT-PLAN.md §8、installer/README.md

import { runInit } from "../src/commands/init.mjs";
import { runDetect } from "../src/commands/detect.mjs";
import { runHook } from "../src/core/hook.mjs";
import { runDoctor } from "../src/commands/doctor.mjs";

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
    case "doctor":
      await runDoctor();
      break;
    case "update":
    case "login":
    case "ci":
      console.error(`qgate ${cmd}: 未实现（MVP 后续版本）`);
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
