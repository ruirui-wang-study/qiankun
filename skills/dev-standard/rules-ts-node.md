// rules-ts-node.md —— TypeScript/Node 栈包（qgate 新写，面向 AI 独立产品开发者主力栈）

## 边界与校验

- 所有外部输入（HTTP body/query、CLI 参数、env、队列消息）在边界处用 zod / valibot 或手写 guard 校验，校验后的类型才进业务层；禁止 `as` 断言替代校验。
- `any` 红线：业务代码禁止 `any`/`as any`；第三方类型缺失时用 `unknown` + 收窄，或写最小类型声明。
- 深层属性访问用可选链 + 空值合并；不用 `!` 非空断言（除非有注释说明不变式）。

## 异步与错误

- 每个 `async` 函数的错误必须有归宿：要么 await 并 try-catch 处理，要么返回给调用方。禁止「fire-and-forget」不加 catch——未处理的 rejection 会让进程崩溃或静默丢任务。
- `Promise.all` 并发数组时，需要部分成功容忍的用 `allSettled` 并逐个处理 rejected。
- 外部调用（HTTP/DB/队列）必须带超时（AbortSignal.timeout 或客户端超时配置）与重试上限；不知道失败后果时不加重试、不编造成功结果。
- 进程级兜底：`process.on("unhandledRejection"/"uncaughtException")` 记日志并优雅退出，不吞掉继续跑。

## HTTP 与 API

- 路由 handler 只做：解析+校验 → 调服务 → 序列化响应。业务规则不下沉到 handler，也不上浮到路由层。
- 响应结构统一（成功 `{ data }` / 失败 `{ error: { code, message } }`），错误码进常量或枚举，不散落字符串。
- 状态修改接口必须幂等：同一请求重复提交返回相同结果（幂等键或天然幂等方法）。
- CORS/鉴权/限流在中间件层统一处理，不在每个 handler 手写。

## 数据层

- ORM（Prisma/TypeORM/Drizzle）迁移文件与 schema 同一提交，迁移可重复执行（up 有 down 或可重放）。
- 禁止字符串拼接 SQL——参数化查询或 ORM API。
- 事务边界：多表写必须在同一事务；事务内不做外部调用（HTTP/队列）。
- N+1 查询：循环内逐条查库改为 `IN` 批量查询或 include/join。
- 连接必须释放（`finally` 里 close/release），连接池大小显式配置。

## 配置与密钥

- 配置走 env + 启动时校验（zod schema），禁止业务代码直读 `process.env` 散落各处。
- 密钥/Token 只进 env 或密钥管理，不进代码、日志、git；提交前用 `git diff --staged` 自查密钥。
- `.env` 进 `.gitignore`；仓库提供 `.env.example`（无真实值）。

## 日志

- 结构化日志（pino/winston），格式带 level/time/module/context；禁止 `console.log` 调试残留进入提交。
- 日志对象 JSON 序列化；敏感字段脱敏；不打密钥。
- 关键节点必打：启动配置摘要（不含密钥）、外部调用前后、批量处理数量、状态变更。

## 测试与类型

- 业务逻辑改动至少带一条「输入 → 期望输出」断言；没有断言的测试不提交。
- mock 只替代边界（网络/时钟/随机），不 mock 被测逻辑本身。
- `tsconfig` 开 `strict`；存量未开时新文件目录先行（渐进收严）。

## 工程纪律

- 依赖新增走包管理器（npm/pnpm/yarn）不在手改 lockfile；提交含 lockfile。
- Node 内置能力优先（`node:sqlite`/`fetch`/`crypto`），不为一件事引一个大依赖。
- 死代码（未引用的导出/文件）删除，不注释保留。
