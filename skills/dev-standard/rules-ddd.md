// rules-ddd.md —— DDD/COLA 架构补充（qgate；命中 adapter/app/domain/infrastructure 模块结构时叠加）

> base 层与栈包条款全部适用；本文件只写分层与领域建模的附加约束。

## 分层依赖（硬条款）

- 依赖方向单向：adapter(app 启动层) → app(应用层) → domain(领域层)；infrastructure 实现 domain/app 定义的接口。
- domain 层零外部依赖：不 import MyBatis/JPA/HTTP 客户端/Spring 注解以外的框架类型；纯领域逻辑 + 值对象 + 领域服务。
- app 层编排用例：一个用例一个 Executor/CommandHandler；不做协议解析（那是 adapter 的事）。
- infrastructure 只实现接口，不反向被 domain import；仓储接口定义在 domain，实现在 infrastructure。
- client/adapter 对外契约（DTO）不泄漏领域对象——出入应用层前完成转换。

## CQE（命令/查询/事件分离）

- 写操作用 Command（含全部入参 + 操作者上下文），读操作用 Query（可直连查询层不经过领域模型）。
- 一个 Command 一个业务动作，不造「万能保存」接口。
- 领域事件命名过去式（`OrderPaid`），事件载体不可变。

## 聚合与扩展点

- 聚合根是事务一致性与不变式的边界：跨聚合引用只存 ID，不做对象直连。
- 聚合内业务规则放聚合根/实体方法，不写在 app 层服务里（应用服务只编排：取聚合 → 调领域方法 → 持久化 → 发事件）。
- 可扩展点（COLA extension）：按业务身份（租户/业务线）路由实现，扩展点接口定义在 domain，实现注册在 infrastructure；新业务分支优先扩展点而非 if-else 堆叠。

## 反模式清单

- 贫血域模型：domain 只有字段没有行为——把不变式校验和状态流转移进实体。
- Fat Service：app 层服务超过编排职责（出现计算/规则）——下沉到领域层。
- 跨层直查：app/domain 直接持 Mapper/DAO——走仓储接口。
- 值对象可变：金额/区间/编码等值对象不可变，比较用值语义。
