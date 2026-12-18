// rules-frontend.md —— 前端栈包（qgate 泛化版；内部 Avue 语料不随产品分发）

## 组件边界

- 组件单一职责：一个组件一个关注点；超过 ~200 行或第三个条件分支时考虑拆分。
- Props 用类型声明（TS interface / PropTypes），必填与默认值显式；不透传未文档化的 props。
- 组件不直接改 props（单向数据流）；对外事件语义化命名（`update:modelValue`/`change`/`submit`）。
- 业务请求不在深层子组件发起——数据获取集中在页面/容器组件或状态层，子组件只接收数据与发出事件。

## 状态管理

- 服务端状态与客户端状态分开（服务端状态用 react-query/swr/pinia store 等，不复制进本地 state）。
- 派生数据用计算属性/computed/selector，不手动同步副本。
- 状态变更可追溯：复杂表单/多步流程用单一 state 源，禁止多处 setState 互相同步。

## API 与安全

- 接口调用集中在 API 层文件，组件不手写 fetch/axios URL；超时与错误处理统一封装。
- 用户输入渲染防 XSS：不用 `v-html`/`dangerouslySetInnerHTML`（确需富文本时过 sanitize 库）。
- 敏感信息（手机号/姓名等）展示前脱敏；不出现在 URL query 与前端日志。
- Token 不进 localStorage（优先 httpOnly cookie；确需存储时明确写进安全评审）。

## 性能

- 列表渲染带稳定 key（不用 index 当 key 于可增删列表）。
- 大列表虚拟滚动；图片懒加载；路由级代码分割。
- 防抖/节流搜索与滚动事件；事件监听在组件卸载时清理（含定时器与订阅）。

## 工程纪律

- 构建产物（dist/build）不进 git。
- 样式不写行内魔法值；主题色/间距用设计令牌或变量。
- 仓库已有 ESLint/Prettier 时以仓库配置为准——qgate 只补 AI 行为规范（组件边界/数据流/安全），不重复风格条款。
- 表单校验前后端双份：前端做体验校验，服务端做权威校验，前端校验不能替代服务端。
