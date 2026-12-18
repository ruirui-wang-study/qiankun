// rules-java-spring.md —— Java/Spring 栈包（qgate 通用版）
// 移植自内部规范 rules-backend.md + rules-mysql.md（MyBatis 部分），已剥离公司内部系统引用。
// 语言无关条款在 SKILL.md base 层，本文件只写 Java/Spring 专属。

## 接口与分层

- 新接口只用 `@PostMapping`（存量一致性优先时随宿主仓库惯例）。
- Controller / Listener / Job / MQ 消费者只做协议适配、参数校验和调用业务入口；不写业务规则，不直接访问 Mapper、Redis 或其他服务的数据。
- 先确定运行时角色与业务 owner：API 应用不新增消费者、Job 与数据访问；MQ 应用不新增 Controller 与业务规则；Job 应用不新增 Controller 与消费者。历史混放代码不顺带拆分，但新逻辑不能继续混放。
- Service 只直接调用本业务模块的 Mapper；跨模块数据与行为走该模块的 Service。Service 之间单向依赖，公共能力抽到公共 Service。
- 固定表专属 Service 与表名对应，继承项目统一的 Service 基类（如 MyBatis-Plus 的 `ServiceImpl`）。

## DTO 与校验

- 先看目标链路的存量做法保持一致：存量用注解校验则新参数用新 DTO（`@NotNull`/`@NotBlank`/`@NotEmpty`，非必填按业务加 `@Size`/`@Length`）；存量没有注解校验则新代码也不加。
- 同一项目内新类名不得与任何已有类重名，包不同也不行。
- 时间范围查询必须成对出现，否则按参数异常处理。
- DTO 新增字段必须带 javadoc（多行块，注明业务含义），禁止无注释字段。

## 状态修改（硬条款）

- 写操作必须有服务端权限校验，不依赖前端或网关拦截。
- 状态修改用单条原子 UPDATE 完成条件和赋值；查-算-写三段式必须带状态前置条件或版本号。
- UPDATE 影响 0 行时按业务异常返回，不静默成功。
- 重复提交同一目标状态直接短路返回，不落库、不刷新审计字段。

## 常量、枚举、配置

- 魔法值先搜现有常量类；没有则加到项目主常量类，命名体现「应用_模块_业务_参数」全大写下划线。
- 状态、类型、是否：先复用已有枚举；没有再按现有枚举风格新增，业务代码必须使用该枚举，数据库存数字。
- 配置项先写入已有配置类；没有则新建应用级配置类，命名小写点分（`应用.模块.业务.参数`）。
- 第三方的域名、账号和密码放配置中心或环境变量，不写在代码或注释里。

## 新增 Spring bean（防启动冲突，硬条款）

新增某类型的 bean（尤其 `Executor`/`ThreadPoolTaskExecutor`/`DataSource`/`RestTemplate`/`CacheManager` 这类基础设施 bean）前，必须先全仓反查该类型的存量注入点——按类型注入（`@Autowired Type field` 无 qualifier、构造器参数）要求容器里该类型 bean 唯一，新增第二个同类型 bean 会让存量注入点启动即报 `NoUniqueBeanDefinitionException`，且编译和单测都发现不了。反查到同类型已有 bean 且存在按类型注入时，按序处理：

1. 给存量 bean 加 `@Primary`，新增 bean 由使用方按名显式指定（`@Qualifier`/`@Async("name")`）——首选，存量注入行为零变化
2. 新增 bean 标 `@Primary`，仅当新 bean 确应成为该类型默认时
3. 存量注入点逐个补 `@Qualifier`——改动面大，不推荐

## MyBatis / SQL

- SQL 写在 Mapper XML；无嵌套子查询（子查询里再套子查询），无复杂函数表达式（嵌套函数、多层 CASE WHEN）——多层数据加工拆到 Java 组装。
- 分页不用超大 offset；深分页用游标/覆盖索引。
- `UPDATE`/`DELETE` 必须带 WHERE 且走索引；批量操作分批（单批 ≤1000）。
- 通用 SQL 性能与设计条款见 `rules-sql.md`。
- **提交前 SQL 自动验证**：`qgate verify <mapper.xml>`，EXPLAIN 失败的语句必须修复后再交付。

## 日志与异常

- 使用 `@Slf4j`，只打 `info` 和 `error`。
- 新接口、新方法、关键业务节点（状态变更、金额、名单判定、批量、外部调用前后）都要打日志，写影响范围。
- 对象参数 JSON 序列化后打印；敏感字段（手机号/身份证/银行卡/姓名/邮箱/地址）先脱敏；不打密码、Token、密钥。
- 禁止 `System.out.println`、`e.printStackTrace()`、吞异常。
- 异常文案用业务语言（宿主语言与仓库惯例一致），技术术语与标识符保持原文。

## 可读性

- 一次方法调用在 120 字符内保持单行；多次调用写多条语句。
- 代码用简类名 + 正常 import，禁止全限定名内联。
- 可能为 null 的对象比较用 `Objects.equals`。
- 只调整本次新增或直接修改的代码，不重排整个类。
- 类上已有 Lombok 时不补 getter/setter/构造器；不把存量字段注入改成构造器注入；`@Autowired` 与 `@Resource` 可并存不统一。
