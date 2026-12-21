# @quire/web

Quire 的浏览器品牌/主题客户端插件，加载在 vendored DSH Web 客户端之上。

## 组成

- `src/host.js`：空的 host 半侧，由 Quire patch 以 `file://…/src/host.js` 加载。
- `src/client/index.js`：手写的 `window.__ModuleLoader__.load` 客户端 bundle。它通过
  `dsh.client` 声明被 `client-modules` 扫描、组合并下发。
- `assets/favicon.svg`、`favicon-dark.svg`：构建时复制到 DSH web dist，作为标签页/PWA 图标。

## 提供的能力

- 占用 `sidebar.brand.mark`、`sidebar.brand.name`、`conversation.hero.brand.mark`，
  显示自绘 Quire Spark 与 `ChatGPT [Quire]` 小徽标。
- 注入 Quire 主题 token：中性灰阶 + ChatGPT 绿；覆盖 DSH 的蓝/DeepSeek 色变量。
- 少量可见文案适配：首屏 `Into the Unknown` / `探索未至之境` →
  `What can I help with?` / `有什么可以帮你？`；运行状态 `Deep diving` /
  `深度求索中` → `ChatGPT is thinking` / `ChatGPT 正在思考`；隐藏首屏 `Preview`。
- 用 CSS 把运行时的 DSH 鲸尾图标替换为 Quire Spark。
- 配合 hide 配置隐藏 `ui-brand-official`、`ui-settings-models`、`ui-agent-preset`、`ui-settings-session-log`；文案适配器还隐藏设置中的 DSH 版本、开发者工具行和“打开配置文件”按钮。

## 不做什么

- 不修改 `vendor/dsh` 源码；DSH 仍是冻结快照。
- 不改变 session、Codex 协议、工具卡、审批或 quota 的逻辑。
- 不把 Quire 声明为 OpenAI 官方项目；`ChatGPT [Quire]` 是自绘的界面品牌。
