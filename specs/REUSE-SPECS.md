# 复用资产规格（从内部工具移植的行为规格书）

本目录记录 qgate 各核心组件的**行为规格**——它们最初在内部工具中实现并经生产验证，
移植时以此为验收标准。本仓库不含内部实现源码，仅描述可复用的设计。

## 1. 强制自检门（hooks/check → `src/core/hook.mjs`）

内部实现为 224 行 PowerShell 脚本，以下行为必须 1:1 保留：

- **编辑事件识别**：扩展名白名单（Java/XML/Vue/SQL/JS/TS/页面代码及其配置）；`.tmp`、`outputs`、`node_modules`、`target` 等目录排除
- **工具名归一**：多宿主字段名兜底链（`tool_name|toolName|name`、`file_path|filePath|path|target_file`），编辑类工具含 `apply_patch`
- **pending 会话**：PostToolUse 检出代码编辑后会话置 pending；Stop 阶段检查回复含自检标题（可配置 marker，默认 `## 自检`），缺失则 `decision: block` 拦截一次
- **协议兼容**：Claude Code（JSON stdin→JSON stdout/exit2）、Cursor（同族）、Codex/其他（见 PRODUCT-PLAN §3 三族 adapter）
- **性能纪律**：stdin 完整读入再解析、UTF-8 无 BOM 输出、冷启 <200ms

## 2. SQL 自动验证（verify-sql → `src/core/verify-sql.mjs`）

内部实现 141 行 Node，闭环骨架复用：

1. Mapper XML / SQL 文件解析 → 标签配平校验
2. 提取 select/insert/update/delete 语句
3. 剥动态标签、`#{}` 占位符→NULL、清理悬空连接词
4. 每条 SQL 执行 EXPLAIN（只读零风险）
5. 失败详情以 additionalContext 喂回 AI 自修

移植改造点：
- 删除一切内置数据库凭据（凭据只来自 `~/.qgate/config.json` 或 env，chmod 600）
- 驱动适配器接口：sqlite（`EXPLAIN QUERY PLAN`）/ mysql（`EXPLAIN`）/ pg（`EXPLAIN`）
- SQL 来源适配器：MyBatis XML / 裸 .sql / Prisma migrations

## 3. 安装器（install → `qgate init`）

内部实现 338 行 PowerShell，行为规格：

- 多宿主幂等安装（重复执行返回 exists；路径已存在但指向别处时**拒绝覆盖**）
- 规范文件链接（symlink/junction，失败兜底复制）
- 每宿主 hook 注册（带 marker 注释便于卸载与识别）
- MCP 配置注入（stdio 本地 server 声明）
- 凭据表单"输一次共用+个别覆盖"模式，只写本机配置不落仓库
- 规则块 marker 注入（`<!-- qgate:start/end -->`）到宿主规则文件

## 4. 规范体系（skills/dev-standard）

- **通用层 + 覆盖层 + 优先级链**：仓库内更严规则 > 项目覆盖层 > 个人扩展 > base
- **按需加载**：SKILL.md 只做分流，细则文件（backend/sql/ddd/frontend/各栈包）按 profile 命中后才读
- **覆盖层只写专有条款**，不重复通用条款
- 中文母版 + 英文版；"注释/日志语言"条款做成配置项

## 5. 遥测（可选看板）

内部验证过的采集事件类型：install / session_start / code_edit / self_check_block / self_check_reported / mcp_call。
对外产品默认**零遥测**；本地看板为 Pro 可选（FastAPI+SQLite 单文件架构，自托管）。