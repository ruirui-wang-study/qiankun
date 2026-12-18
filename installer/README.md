# qgate installer 规格

`qgate init` 单命令多宿主安装器（Node ≥18 ESM）。行为规格见 [specs/REUSE-SPECS.md](../specs/REUSE-SPECS.md) §3。

## 目标行为

```bash
npx qgate init          # 交互式：检测宿主 → 选规范栈包 → 注册 hooks/MCP
qgate detect            # 扫描仓库特征写 profile（java/ts/python/monorepo/loose）
qgate update            # 规则热更新（内容寻址包，rules.lock 锁版本）
qgate doctor            # 自检安装状态 + 本地崩溃日志
qgate login / ci        # License / CI 门（Team）
```

## 安装产物

| 宿主 | 写入物 |
|------|--------|
| Claude Code | `~/.claude/settings.json` hooks（marker 注释）+ skills 链接 + `.mcp.json` |
| Cursor | `.cursor/rules/qgate.mdc` + `.cursor/mcp.json` + hooks |
| Codex | `~/.codex/AGENTS.md` marker 段 + `config.toml` mcp + `.git/hooks/pre-commit` |
| OpenCode | `opencode.json` + `.opencode/plugins/` 薄适配插件 |
| 其他 | 规则文件编译 + pre-commit |

全部幂等：重复执行返回 exists；路径已存在但指向别处时拒绝覆盖。