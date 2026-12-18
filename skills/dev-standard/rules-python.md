// rules-python.md —— Python 栈包（qgate 新写）

## 类型与边界

- 新代码带 type hints（函数签名必带；复杂结构用 dataclass/pydantic 模型）；存量无注解的模块新函数至少注解参数与返回。
- 外部输入（HTTP body、CLI 参数、env、队列消息）在边界处用 pydantic 校验，校验后的对象才进业务层。
- 禁止裸 `except:`；捕获具体异常或至少 `except Exception` 并记日志。禁止 `except: pass` 静默吞错。

## 异步与外部调用

- async 代码用 asyncio 原生库（httpx.AsyncClient / asyncpg）；同步上下文不混用 async。
- 外部调用必须带超时（`httpx.Timeout`/`requests.timeout`/数据库 connect_timeout）；不知道失败后果时不加重试、不编造成功结果。
- 重试用指数退避 + 上限；幂等才可重试。

## 数据层

- SQL 参数化（占位符 `%s`/`:name` 或 ORM），禁止 f-string/% 拼接 SQL。
- ORM 迁移（alembic/django-migrations）与模型变更同一提交；迁移文件不手改已应用的版本。
- 事务边界：多表写同一事务；事务内不做外部调用。
- N+1：循环内逐条查询改批量（`IN`/`selectinload`/`prefetch_related`）。
- 连接/会话用 context manager（`with`）确保释放；连接池显式配置。

## 配置与密钥

- 配置走 env + pydantic-settings 启动校验；禁止业务代码散读 `os.environ`。
- 密钥不进代码、日志、git；`.env` 进 `.gitignore`，仓库提供 `.env.example`。

## 工程与依赖

- 依赖管理用 uv/poetry/pip-tools 之一（跟仓库现状），lock 文件提交。
- Python 版本与依赖版本声明清楚（pyproject `requires-python`）。
- 格式化与 lint 跟仓库现状（ruff/black/mypy 已配置时以仓库配置为准——qgate 只补 AI 行为规范）。

## 日志与测试

- 用 `logging`（模块级 `logger = logging.getLogger(__name__)`），禁止 `print` 调试残留进提交。
- 结构化字段用 extra 或结构化库；敏感字段脱敏；不打密钥。
- 业务逻辑改动至少一条断言；mock 只替代边界（网络/时钟/随机）。
