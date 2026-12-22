/* Quire brand client plugin.
 *
 * Hand-written loader artifact: the vendored DSH client module loader consumes
 * the same window.__ModuleLoader__.load() handoff that tsdown emits for its own
 * client packages. Keeping this file build-free lets the Quire brand package
 * live outside the frozen DSH workspace.
 */
window.__ModuleLoader__.load({
  id: "@quire/web",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    var React = require("react");
    var h = React.createElement;

    var TITLE = "Codex [Quire]";
    var MARK_D = "M12 3.6c.6 5.2 3.2 7.8 8.4 8.4-5.2.6-7.8 3.2-8.4 8.4-.6-5.2-3.2-7.8-8.4-8.4 5.2-.6 7.8-3.2 8.4-8.4Z";
    var RUNNING_MASK = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 3.6c.6 5.2 3.2 7.8 8.4 8.4-5.2.6-7.8 3.2-8.4 8.4-.6-5.2-3.2-7.8-8.4-8.4 5.2-.6 7.8-3.2 8.4-8.4Z' fill='%23000'/%3E%3C/svg%3E\")";

    var CSS = `
      :root {
        --quire-green: #10A37F;
        --quire-green-strong: #0B7A5F;
        --quire-green-bright: #19C39A;
      }

      /* Replace DSH's bluish static palette and DeepSeek blues with a neutral
         ink/gray scale plus Codex-style green. Static vars are declared on
         both body selectors so the dark block cannot win on specificity. */
      body, body[data-ds-dark-theme] {
        --dsw-static-deepseek-50: #EAF7F2 !important;
        --dsw-static-deepseek-100: #D8F0E8 !important;
        --dsw-static-deepseek-200: #B8E4D8 !important;
        --dsw-static-deepseek-300: #8AD3C0 !important;
        --dsw-static-deepseek-400: #4BB89E !important;
        --dsw-static-deepseek-450: #2FA88B !important;
        --dsw-static-deepseek-500: #10A37F !important;
        --dsw-static-deepseek-600: #0E8C6D !important;
        --dsw-static-deepseek-700-delete: #0B6F57 !important;
        --dsw-static-deepseek-800: #25443C !important;
        --dsw-static-deepseek-900: #1F3530 !important;
        --dsw-static-blue-50: #EAF7F2 !important;
        --dsw-static-blue-50p: #E6F4EF !important;
        --dsw-static-blue-75: #D8F0E8 !important;
        --dsw-static-blue-100: #B8E4D8 !important;
        --dsw-static-blue-300: #8AD3C0 !important;
        --dsw-static-blue-400: #4BB89E !important;
        --dsw-static-blue-450: #2FA88B !important;
        --dsw-static-blue-500: #10A37F !important;
        --dsw-static-blue-600: #0E8C6D !important;
        --dsw-static-blue-800: #25443C !important;
        --dsw-static-blue-900: #1F3530 !important;
        --dsw-static-blue-950: #17241F !important;
        --dsw-static-neutral-bluish-00: #FFFFFF !important;
        --dsw-static-neutral-bluish-50: #F9F9F9 !important;
        --dsw-static-neutral-bluish-60: #F7F7F8 !important;
        --dsw-static-neutral-bluish-75: #F2F2F2 !important;
        --dsw-static-neutral-bluish-100: #ECECEC !important;
        --dsw-static-neutral-bluish-150: #E5E5E5 !important;
        --dsw-static-neutral-bluish-200: #D9D9D9 !important;
        --dsw-static-neutral-bluish-300: #C7C7C7 !important;
        --dsw-static-neutral-bluish-400: #A8A8A8 !important;
        --dsw-static-neutral-bluish-500: #8F8F8F !important;
        --dsw-static-neutral-bluish-600: #757575 !important;
        --dsw-static-neutral-bluish-700: #5D5D5D !important;
        --dsw-static-neutral-bluish-750: #424242 !important;
        --dsw-static-neutral-bluish-800: #2F2F2F !important;
        --dsw-static-neutral-bluish-850: #262626 !important;
        --dsw-static-neutral-bluish-875: #1F1F1F !important;
        --dsw-static-neutral-bluish-900: #171717 !important;
        --dsw-static-neutral-bluish-950: #212121 !important;
        --dsw-static-neutral-bluish-1000: #0D0D0D !important;
        --quire-center: #FFFFFF;
      }

      body {
        --dsw-alias-bg-base: #FFFFFF !important;
        --dsw-alias-bg-layer-1: #FFFFFF !important;
        --dsw-alias-bg-layer-2: #FFFFFF !important;
        --dsw-alias-bg-layer-3: #FFFFFF !important;
        --dsw-alias-bg-document-preview: #F7F7F8 !important;
        --dsw-alias-label-primary: #0D0D0D !important;
        --dsw-alias-label-secondary: #5D5D5D !important;
        --dsw-alias-label-tertiary: #7A7A7A !important;
        --dsw-alias-border-l1: #E5E5E5 !important;
        --dsw-alias-border-l2: #D9D9D9 !important;
        --dsw-alias-border-l3: #CFCFCF !important;
        --dsw-alias-border-l4: #BFBFBF !important;
        --dsw-alias-brand-primary: #0D0D0D !important;
        --dsw-alias-brand-primary-new-colorprimary-new-color: #10A37F !important;
        --dsw-alias-button-primary-hover: #2F2F2F !important;
        --dsw-alias-label-deep-diving: #0B7A5F !important;
        --dsw-alias-label-deep-diving-shimmer: #2FA88B !important;
        --dsw-alias-link: #0B7A5F !important;
        --dsw-alias-onboarding-accent: #10A37F !important;
        --dsw-alias-markdown-code-block-banner: #F2F2F2 !important;
        --dsw-alias-markdown-code-block: #F7F7F8 !important;
        --dsw-alias-interactive-bg-hover: rgba(0, 0, 0, 0.06) !important;
        --dsw-alias-interactive-bg-active: rgba(0, 0, 0, 0.10) !important;
        --dsw-alias-interactive-bg-hover-accent: rgba(11, 122, 95, 0.12) !important;
        --dsw-alias-interactive-bg-hover-solid: #ECECEC !important;
        --dsw-specific-bubble: #F4F4F4 !important;
        --dsw-specific-bubble-highlight: #E8E8E8 !important;
        --dsw-specific-sidebar-fill: #F9F9F9 !important;
        --dsw-specific-sidebar-nav-item-active: #ECECEC !important;
        --dsw-specific-sidebar-nav-item-active-accent: #E6F4EF !important;
        --dsw-specific-sidebar-nav-item-hover: #F2F2F2 !important;
        --quire-center: #FFFFFF;
      }

      body[data-ds-dark-theme] {
        --dsw-alias-bg-base: #212121 !important;
        --dsw-alias-bg-layer-1: #2F2F2F !important;
        --dsw-alias-bg-layer-2: #2F2F2F !important;
        --dsw-alias-bg-layer-3: #2F2F2F !important;
        --dsw-alias-bg-document-preview: #171717 !important;
        --dsw-alias-label-primary: #ECECEC !important;
        --dsw-alias-label-secondary: #B4B4B4 !important;
        --dsw-alias-label-tertiary: #8E8E8E !important;
        --dsw-alias-border-l1: #424242 !important;
        --dsw-alias-border-l2: #4A4A4A !important;
        --dsw-alias-border-l3: #555555 !important;
        --dsw-alias-border-l4: #666666 !important;
        --dsw-alias-brand-primary: #F5F5F5 !important;
        --dsw-alias-brand-primary-new-colorprimary-new-color: #10A37F !important;
        --dsw-alias-button-primary-hover: #E5E5E5 !important;
        --dsw-alias-label-deep-diving: #9FE3CC !important;
        --dsw-alias-label-deep-diving-shimmer: #19C39A !important;
        --dsw-alias-link: #19C39A !important;
        --dsw-alias-onboarding-accent: #10A37F !important;
        --dsw-alias-markdown-code-block-banner: #1A1A1A !important;
        --dsw-alias-markdown-code-block: #0D0D0D !important;
        --dsw-alias-interactive-bg-hover: rgba(255, 255, 255, 0.08) !important;
        --dsw-alias-interactive-bg-active: rgba(255, 255, 255, 0.14) !important;
        --dsw-alias-interactive-bg-hover-accent: rgba(25, 195, 154, 0.18) !important;
        --dsw-alias-interactive-bg-hover-solid: #2F2F2F !important;
        --dsw-specific-bubble: #303030 !important;
        --dsw-specific-bubble-highlight: #3A3A3A !important;
        --dsw-specific-sidebar-fill: #171717 !important;
        --dsw-specific-sidebar-nav-item-active: #2F2F2F !important;
        --dsw-specific-sidebar-nav-item-active-accent: #1E3A32 !important;
        --dsw-specific-sidebar-nav-item-hover: #252525 !important;
        --quire-center: #212121;
      }

      .quire-mark,
      .quire-hero-mark {
        position: relative;
        top: 1.5px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--quire-green) !important;
      }
      .quire-mark svg,
      .quire-hero-mark svg { display: block; }
      .quire-hero-mark { animation: quire-breathe 7s ease-in-out infinite; }
      @keyframes quire-breathe {
        0%, 100% { transform: scale(1); }
        50% { transform: scale(1.04); }
      }
      @media (prefers-reduced-motion: reduce) {
        .quire-hero-mark { animation: none; }
      }

      .quire-wordmark {
        display: inline-flex;
        align-items: center;
        min-width: 0;
        white-space: nowrap;
        font-family: var(--dsw-font-family);
      }
      .quire-wordmark-main {
        color: var(--dsw-alias-label-primary);
        font-size: 18px;
        font-weight: 600;
        line-height: 24px;
        letter-spacing: -0.01em;
      }
      .quire-wordmark-badge {
        display: inline-flex;
        align-items: center;
        height: 18px;
        margin-left: 6px;
        padding: 0 5px;
        border: 1px solid var(--quire-green);
        border-radius: 5px;
        color: var(--quire-green-strong);
        font-size: 10px;
        font-weight: 600;
        line-height: 16px;
        letter-spacing: 0.01em;
      }
      body[data-ds-dark-theme] .quire-wordmark-badge {
        color: var(--quire-green-bright);
        border-color: var(--quire-green);
      }

      /* Replace the running whale-tail glyph with a Quire spark. */
      [data-chat-running] span[aria-hidden="true"] { display: none !important; }
      [data-chat-running] > span:last-child::before {
        content: "";
        width: 14px;
        height: 14px;
        flex: 0 0 14px;
        margin-right: 6px;
        background-color: var(--quire-green);
        -webkit-mask: ${RUNNING_MASK} center / contain no-repeat;
        mask: ${RUNNING_MASK} center / contain no-repeat;
      }
    `;

    function Spark(props) {
      var size = props.size || 24;
      return h("svg", {
        viewBox: "0 0 24 24",
        width: size,
        height: size,
        fill: "none",
        "aria-hidden": "true",
        focusable: "false"
      },
      h("path", { d: MARK_D, fill: "currentColor" }),
      h("circle", { cx: 12, cy: 12, r: 1.15, fill: "var(--quire-center)" }));
    }

    function BrandMark(props) {
      return h("span", { className: "quire-mark" }, h(Spark, { size: props.size || 24 }));
    }

    function BrandName() {
      return h("span", { className: "quire-wordmark" },
        h("span", { className: "quire-wordmark-main" }, "Codex"),
        h("span", { className: "quire-wordmark-badge" }, "Quire"));
    }

    function HeroMark() {
      return h("span", { className: "quire-hero-mark" }, h(Spark, { size: 34 }));
    }

    function injectStyle() {
      if (document.getElementById("quire-brand-styles") !== null) return;
      var style = document.createElement("style");
      style.id = "quire-brand-styles";
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    function replaceTextNodes(root, transform) {
      if (!root) return;
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      var nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      for (var i = 0; i < nodes.length; i += 1) {
        var node = nodes[i];
        var value = node.nodeValue || "";
        var next = transform(value);
        if (next !== value) node.nodeValue = next;
      }
    }

    function updateHero() {
      var mark = document.querySelector('[data-slot="conversation.hero.brand.mark"]');
      if (mark === null) return;
      var box = mark;
      var found = false;
      for (var depth = 0; depth < 8 && box.parentElement !== null; depth += 1) {
        box = box.parentElement;
        var text = box.textContent || "";
        if (text.includes("探索未至之境") || text.includes("Into the Unknown")
          || text.includes("预览版") || text.includes("Preview")) {
          found = true;
          break;
        }
      }
      if (!found) return;
      replaceTextNodes(box, function (value) {
        return value
          .replaceAll("探索未至之境", "有什么可以帮你？")
          .replaceAll("Into the Unknown", "What can I help with?");
      });
      hidePreviewBadge(box);
    }

    function hidePreviewBadge(root) {
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      var nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      for (var i = 0; i < nodes.length; i += 1) {
        var node = nodes[i];
        var value = (node.nodeValue || "").trim();
        if (value !== "预览版" && value !== "Preview") continue;
        var parent = node.parentElement;
        if (parent !== null && (parent.textContent || "").trim() === value) {
          parent.style.display = "none";
        }
        node.nodeValue = "";
      }
    }

    function updateStatusText() {
      var elements = document.querySelectorAll('[data-chat-running], [role="status"]');
      for (var i = 0; i < elements.length; i += 1) {
        replaceTextNodes(elements[i], function (value) {
          return value
            .replaceAll("深度求索中", "Codex 正在思考")
            .replaceAll("Deep diving", "Codex is thinking");
        });
      }
    }

    function hideSettingsRows() {
      var rows = document.querySelectorAll('[class*="_row"]');
      for (var i = 0; i < rows.length; i += 1) {
        var row = rows[i];
        var text = (row.textContent || "").trim();
        if (text.startsWith("当前版本：") || text.startsWith("Current version:")
          || text.includes("显示代码工作视图") || text.includes("Show coding view")) {
          row.style.display = "none";
        }
      }
      var buttons = document.querySelectorAll("button, [role=button]");
      for (var j = 0; j < buttons.length; j += 1) {
        var label = (buttons[j].textContent || "").trim();
        if (label === "打开配置文件" || label === "Open configuration file") {
          buttons[j].style.display = "none";
        }
      }
    }

    function installTextLayer() {
      var root = document.body || document.documentElement;
      var scheduled = false;
      function update() {
        scheduled = false;
        updateHero();
        updateStatusText();
        hideSettingsRows();
        if (document.title !== TITLE) document.title = TITLE;
      }
      function schedule() {
        if (scheduled) return;
        scheduled = true;
        if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(update);
        else window.setTimeout(update, 16);
      }
      var observer = new MutationObserver(schedule);
      observer.observe(root, { childList: true, subtree: true, characterData: true });
      schedule();
      return function disposeTextLayer() { observer.disconnect(); };
    }

    var inject = ["slots"];

    function apply(ctx) {
      injectStyle();
      if (typeof document !== "undefined") {
        document.title = TITLE;
      }
      ctx.slots.inject("sidebar.brand.mark", function () {
        return ctx.slots.inject("sidebar.brand.name", function* () {
          yield ctx.slots.register({ name: "sidebar.brand.mark" }, BrandMark);
          yield ctx.slots.register({ name: "sidebar.brand.name" }, BrandName);
        });
      });
      ctx.slots.inject("conversation.hero.brand.mark", function () {
        return ctx.slots.register({ name: "conversation.hero.brand.mark" }, HeroMark);
      });
      if (typeof ctx.effect === "function") {
        ctx.effect(function () { return installTextLayer(); }, "quire-brand.textLayer");
      } else {
        installTextLayer();
      }
    }

    exports.inject = inject;
    exports.apply = apply;
    return module.exports;
  }
});
