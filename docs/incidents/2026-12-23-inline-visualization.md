# Quire 对话中的交互图只显示一行文字

> 类型：复盘 · 状态：frozen · 最后验证：2026-12-24
> 本文记录首次反馈和源码核查结果。尚未修复，待在 Quire 中复现并定位。

## 现象与范围

2026-12-23 讨论 Server Atlas 设计时，助手在一条回复中给出了可切换的依赖图和思维导图。
用户在 Quire 中反馈“我看不到你输出的两个方案，只能看到一行文字”。
随后改用字符图沟通。受影响的是对话内的图形展示，Portal 的独立地图页面不经过这条链路。

按 Quire 对话展示的兼容性缺口跟进。即使当前客户端不支持交互图，也需要给出可理解的替代内容。
未取得当时的浏览器截图、原始消息事件或 DOM，不能断言用户具体看到了哪些字符，
也不能据此认定是前端、驱动或资源读取中的某一环节出错。

## 可核对的证据

- 原回复正文包含一条 `visualize` 引用，载荷中的 `path` 指向
  `/home/luessiaw/storage/srv/projects/atlas-conversation/atlas-views.html`。
  2026-12-24 核查时该文件存在，包含两个视图、交互脚本和依赖宿主的 `viz-carousel` 切换结构。
  它是会话临时产物，未纳入 Quire 仓库。文件存在只能证明内容已生成。
- Quire 源码基线为 `e856356`。在 `packages/quire-driver/src/dsh-events.ts` 中，
  `ingest` 收集 `item/agentMessage/delta` 字符串，普通回复经 `assistant/message` 的
  `text` 块传递。另一个需覆盖的路径是 `packages/quire-recovery/src/host.js` 从
  `agentMessage.text` 重建历史。
- 在 `vendor/dsh/packages/client/ui-chat/src/client/chat/` 下，
  `AssistantNodeView.tsx` 使用 `AssistantMarkdown.tsx`，后者将文本块交给 `MarkdownText`。
  在 Quire 自有包及 DSH 对话和 Markdown 相关源码中未找到专门解析该标记的实现。
  以上为源码检查，未确认当时部署的构建版本和实际事件内容。

## 下一次排查

1. 在开发环境准备仅含两段测试文字和切换按钮的无敏感内容样例。用下列转义形式构造测试消息，
   将路径换成该会话允许访问的测试产物，解码外层 JSON 字符串一次。标记单独占一行，上下各放一段普通文字。

   ```json
   "\uE200visualize\uE202{\"path\":\"/example/chart.html\"}\uE201"
   ```

2. 对照 app-server 文本增量、DSH 已保存消息和浏览器渲染输入，检查标记是否完整到达。
   覆盖标记跨多个增量的情况。只记录脱敏后的标记形态和事件类型。
3. 如果标记完整到达但显示为文字，检查客户端解析和渲染入口。如果已识别标记，继续核对会话资源授权、
   加载结果和宿主交互支持。如果上游就缺失，先查事件投影。分别验证首次显示、刷新和恢复历史。
4. 遵循 [Quire 架构边界](../reference/architecture.md)，优先评估自有插件或驱动的适配位置。
   避免直接修改冻结的 DSH 快照。

## 验收要点

- 支持该类型时，两个视图都能看到并可切换，前后文字完整，刷新后不重复显示。
- 暂不支持或资源已失效时，明确告知原因并尽可能提供可读摘要或已授权的替代入口。
  不裸露内部标记或主机路径，不静默吞掉整段内容。
- 代码块里作为示例的标记仍按文本展示。普通 Markdown 和图片保持原有行为。
- 消息中的路径不构成读取授权。测试越界路径、跨会话引用均被拒绝。
  如需运行脚本，应隔离执行，不能将生成的 HTML 直接注入 Quire 页面。
