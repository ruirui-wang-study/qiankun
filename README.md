# qiankun · AI 开发质量门

> 让 AI 写代码之前核对事实、写完必须自检、SQL 先过 EXPLAIN。
> 挂进你已有的 AI 编码宿主（Claude Code / Cursor / Codex CLI / OpenCode），零部署。

**状态**：MVP 已具备可运行闭环——CLI（init/detect/hook/verify/ci/doctor/login）+ 四宿主适配 + SQL 自动验证 + License 离线验签。剩余：MySQL/PG 驱动实测、`qgate update` 热更新、npm 发版、干净环境端到端（见 [docs/PRODUCT-PLAN.md](docs/PRODUCT-PLAN.md) §10 路线图）。

## 快速导航

- [产品方案](docs/PRODUCT-PLAN.md) —— 商业模式、宿主兼容矩阵、hooks 协议抽象、定价
- [复用资产规格](specs/REUSE-SPECS.md) —— 各核心组件的行为规格（强制自检门 / SQL 验证 / 安装器）
- [规范 base 层](skills/dev-standard/SKILL.md) —— 通用开发规范骨架（优先级链 / 多入口查全 / 22 条自检清单）
- [安装器规格](installer/README.md) —— `qgate init` 目标行为

## 核心理念

1. **规范注入** —— AI 动手前先核对事实、先出计划
2. **强制自检** —— 改完代码必须逐条自检，缺自检直接拦截（实时 hook + pre-commit 双保险）
3. **SQL 即刻验证** —— 改动涉及的 SQL 全部先过 EXPLAIN，错误喂回 AI 自修
4. **可度量** —— 拦截率 / 自检率 / SQL 命中率（可选本地看板）

## License

MIT