# qgate · 产品方案（AI 开发质量门）

> 面向独立开发者 / 一人公司 / AI 独立产品开发者的 AI 代码质量工具。
> 让 AI 写代码之前核对事实、写完必须自检、SQL 先过 EXPLAIN——挂进你已有的 AI 编码宿主，零部署。

## 一、产品理念

市面上的 AI 编码工具解决「写得快」，qgate 解决「写得对」。核心是质量闭环：

1. **规范注入**（skill/规则文件）：AI 动手前先核对事实、给出计划
2. **强制自检**（hooks/pre-commit）：AI 改完代码必须逐条输出自检清单，缺自检直接拦截
3. **SQL 即刻验证**：改动涉及的 SQL 全部先过 EXPLAIN，错误喂回 AI 自修
4. **可度量**（可选本地看板）：拦截率、自检率、SQL 命中率

## 二、目标用户

- 独立开发者 / 一人公司
- 用 AI 编码工具（Claude Code / Cursor / Codex CLI 等）但担心质量失控的人
- 做 AI 产品、自己就是重度 AI 编码用户的人

部署形态：**不部署，只挂载**。npx 一条命令挂进已有宿主，零运维。

## 三、宿主兼容矩阵

| 宿主 | 规范注入 | MCP | hooks | 强制门形态 | 梯队 |
|------|---------|-----|-------|-----------|------|
| Claude Code | skills + CLAUDE.md | ✅ 成熟 | PreToolUse/PostToolUse/Stop | 实时拦截 | 一 |
| Cursor | `.cursor/rules/*.mdc` | ✅ | Claude 风格 JSON hooks | 实时拦截 | 一 |
| Codex CLI | AGENTS.md 层级 | ✅ config.toml | 无工具级 hook | pre-commit 强制门 | 一 |
| OpenCode | AGENTS.md + 原生 skills | ✅ | 插件 API（进程内 TS） | 实时拦截（进程内） | 一 |
| Windsurf / Cline / Roo Code / Gemini CLI | 各自 rules 目录 | ✅ | 协议不稳定 | pre-commit 强制门 | 二 |

**深度策略**：第一梯队三件全给；第二梯队只做「规则文件编译 + MCP 写入」，强制门统一**下沉到 git pre-commit**（所有宿主共享同一个 gate，不追各家频繁变动的 hooks 协议）。关键决策：**hook 是增量体验，pre-commit 是底线保证**。

### hooks 协议抽象（核心架构）

单二进制入口 `qgate`，收敛为规范化事件协议：

```
宿主原始 stdin → adapter.parse(host, raw) → CanonicalEvent → core.check() → Verdict → adapter.respond()
```

- **CanonicalEvent**：`{ host, event, tool: edit|write|patch|bash|other, file_path, session_id, cwd }`
- **Verdict**：`{ action: allow|warn|block, message, rule_hits }`
- **Family A（Claude-JSON 族）**：Claude Code / Cursor / Roo / Cline。差异封在 adapter（matcher 语法、工具名归一、阻断语义）。每个 adapter ≈50 行
- **Family B（进程内插件族）**：OpenCode。生成 ~30 行 TS 插件，内部只调 `qgate hook --stdin`，不 import SDK（避免宿主 API 版本漂移）
- **Family C（无 hook 族）**：Codex/Windsurf/Cline/Roo/Gemini。规则文本软约束 + git pre-commit 硬门 + `qgate ci`（团队版 CI）

## 四、OS 兼容：Node ≥18 单运行时

全量 Node ESM，零 PowerShell 依赖。四家第一梯队宿主本身跑在 Node 上，用户机器必有 Node。

- hook 核心：纯 Node 实现（stdin 完整读入、UTF-8 无 BOM、冷启 <200ms，esbuild 打单文件）
- 安装器：`qgate init` 单命令，symlink 失败兜底直接复制（npm/marketplace 渠道自带更新）

## 五、技术栈兼容：语言无关质量门 + 栈包

**base 层（语言无关，全栈生效）**：事实核对（禁臆造 API/表结构）、入口发现、改动计划先行、自检清单、密钥不落库、SQL 通用性能条款（N+1/缺索引/SELECT */大事务）、分支纪律（无仓库跳过）、幂等。

**栈包**（按 profile 命中加载）：

| 包 | 内容 |
|----|------|
| `java-spring` | Spring/MyBatis/事务/分页 |
| `ts-node` | zod 边界校验、async 错误吞噬、fetch 超时上限、any 红线、迁移纪律 |
| `python` | type hints、pydantic、裸 except 红线、依赖管理、alembic |
| `frontend` | 组件边界、状态管理、构建产物不进 git |

**与用户已有 lint 共存**：仓库已有 ESLint/Checkstyle/ruff 时风格条款以既有配置为准；qgate 定位是 **AI 行为门**，不是第二套 lint。

**SQL 验证优先级**：SQLite（免费层王牌：零凭据零部署本地即验）→ MySQL → PostgreSQL。SQL 来源适配器：MyBatis XML → 裸 .sql/migration → Prisma schema/migrations。

## 六、项目形态兼容：profile 检测引擎

`qgate detect` 扫描一次写 profile，规则路由全由它驱动：

- `pom.xml`→java（spring-boot-starter→spring；DDD 目录结构→ddd）；`package.json`→ts/node（next/vite→frontend）；`pyproject.toml`→python；prisma provider / DATABASE_URL→db 类型；workspace 文件→monorepo
- **monorepo**：逐成员独立 profile，hook 按 file_path 查所属包加载规则
- **无仓库场景**：`loose` profile——砍分支纪律、自检保留，"不用建仓库，npx 一下就生效"
- **覆盖层三层**：官方栈包 → 项目层 `.qgate/rules-*.md` → 个人层 `~/.qgate/rules-custom.md`
- pre-commit 共存：已有 husky 时追加链尾不覆盖

## 七、商业模式：open-core + 订阅

**防盗版的诚实结论**：规则是 Markdown 防不住复制也不该防。护城河在服务侧：规范热更新通道、团队 overlay 分发、规则版本锁。抄走静态规则=抄走一份会过期的快照。

**License**：`qgate login` → Ed25519 签名设备 License，hook 路径纯本地验签零网络（延迟预算 <200ms），30 天宽限期后联网续验。签发跑 Cloudflare Workers（无状态免运维）。

**切分**：

- **免费**：base 质量门（EN+CN）、单宿主安装、SQLite SQL 验证、detect、pre-commit 门、通用 MCP
- **Pro**：全栈包 + 多宿主强制门 + MySQL/PG 验证 + 规则热更新 + 本地看板
- **Team**：org overlay 私有分发（"写一份 overlay.md，全团队每个 AI 都守你们的规矩"）、License 池、CI 门、聚合指标

**定价锚点**（锚宿主订阅 $10-20/月，质量门必须低于宿主）：Pro 发布价 $9/月或 $79/年早鸟，稳态 $12-15/月；Team $12/席/月 5 席起；lifetime 限时 $249。

## 八、分发与升级

- **渠道**：npm `npx qgate init`（第一渠道）+ Claude marketplace + Homebrew/winget。npm 为源，同版本号。
- **规范热更新**（规范≠代码，独立于 npm 发版）：内容寻址规则包（pack + hash），`qgate update` 从 CDN 拉取。`.qgate/rules.lock` 钉团队版本（可提交进仓库），升级显式 opt-in。

## 九、数据与隐私

- **默认零遥测**，落地页显式承诺。反馈回路：崩溃本地环形日志（不留代码内容）+ `qgate doctor` 显式上传净化报告 + 匿名规则命中计数（opt-in）+ `qgate feedback`
- **SQL 验证全本地**：连接串只在本地配置文件（chmod 600），MVP 不提供任何云验证

## 十、路线图

### MVP（3 个月，可开卖）

1. `qgate` Node CLI：init（四宿主）/ detect / update / login / doctor / ci
2. 规范库：base + java-spring + ts-node + python + frontend + sql，EN/CN 双语
3. SQL 验证：SQLite + MySQL 本地驱动（PG fast-follow）
4. License：Ed25519 离线验签 + Workers 签发
5. 渠道：npm + marketplace + Homebrew

### MVP 明确不做

二梯队 hooks 深度适配、Oracle 验证（留企业版）、Go/Rust 栈包、Team 分发 UI、云 SQL 验证、IM 机器人桥、看板（Pro 后置）

## License

MIT