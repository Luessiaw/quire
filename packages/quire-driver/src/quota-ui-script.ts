// Browser-side quota line for the DSH composer dock. Kept as a plain JS string
// so the web server can serve it without a separate frontend build.
export const quotaUiScript = String.raw`
(() => {
  'use strict';
  const ID = 'quire-quota-inline';
  const TIP_ID = 'quire-quota-tooltip';
  const STYLE_ID = 'quire-quota-style';
  const REFRESH_MS = 60000;
  let latestViews = [];
  let fetchedAt = 0;
  let pinned = false;
  let activeAnchor = null;
  let tipEl = null;
  let scheduled = false;

  const pad2 = (value) => String(value).padStart(2, '0');

  function formatClock(ms) {
    if (!Number.isFinite(ms)) return '';
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) return '';
    const now = new Date();
    const clock = pad2(date.getHours()) + ':' + pad2(date.getMinutes());
    if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) return clock;
    const month = date.getMonth() + 1;
    const day = date.getDate();
    if (date.getFullYear() === now.getFullYear()) return month + '月' + day + '日 ' + clock;
    return date.getFullYear() + '年' + month + '月' + day + '日 ' + clock;
  }

  function windowLabel(minutes) {
    if (minutes === null || minutes === undefined) return '窗口';
    if (minutes >= 1440) {
      const days = Math.round(minutes / 1440);
      return days === 7 ? '本周' : days === 1 ? '每日' : days + '天';
    }
    if (minutes >= 60) return Math.round(minutes / 60) + '小时';
    return Math.round(minutes) + '分钟';
  }

  function windowView(window) {
    if (!window) return null;
    const used = Number.isFinite(window.usedPercent) ? window.usedPercent : 100;
    const remaining = Math.min(100, Math.max(0, Math.round(100 - used)));
    const resetsAt = typeof window.resetsAt === 'number' && Number.isFinite(window.resetsAt)
      ? new Date(window.resetsAt * 1000)
      : null;
    const validReset = resetsAt && !Number.isNaN(resetsAt.getTime()) ? resetsAt : null;
    return {
      remaining,
      label: windowLabel(window.windowDurationMins),
      resetsAt: validReset,
      exhausted: remaining <= 0,
    };
  }

  function quotaViews(snapshot) {
    if (!snapshot) return [];
    const byId = snapshot.rateLimitsByLimitId;
    const source = (byId && byId.codex) || (byId && Object.values(byId)[0]) || snapshot;
    return [windowView(source.primary), windowView(source.secondary)].filter(Boolean);
  }

  function meterSegment(view) {
    return view.label + ' ' + (view.exhausted ? '已耗尽' : view.remaining + '%');
  }

  function tooltipText(views) {
    const lines = views.map((view) => {
      const state = view.exhausted ? '已耗尽' : '剩余 ' + view.remaining + '%';
      let reset = '刷新时间未知';
      if (view.resetsAt) {
        reset = view.resetsAt.getTime() <= Date.now()
          ? '即将刷新'
          : '刷新时间 ' + formatClock(view.resetsAt.getTime());
      }
      return view.label + '额度：' + state + '，' + reset;
    });
    if (fetchedAt) lines.push('更新于 ' + formatClock(fetchedAt));
    return lines.join('\n');
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.quire-quota-inline{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;padding:1px 8px;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-tertiary);font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer;user-select:none;outline:none}',
      '.quire-quota-inline:hover,.quire-quota-inline[aria-expanded="true"],.quire-quota-inline:focus-visible{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}',
      '.quire-quota-label{color:var(--dsw-alias-label-tertiary)}',
      '.quire-quota-value{display:inline-flex;align-items:center;white-space:nowrap;color:var(--dsw-alias-label-primary)}',
      '.quire-quota-separator{color:var(--dsw-alias-separator-primary);margin:0 6px}',
      '.quire-quota-window.exhausted{color:var(--dsw-alias-state-error-primary)}',
      '.quire-quota-tooltip{position:fixed;z-index:1100;display:none;max-width:min(50vw,320px);padding:8px 10px;border:0.5px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-tooltip-bg);color:var(--dsw-static-neutral-bluish-00);font-size:12px;line-height:1.55;white-space:pre-line;box-shadow:0 6px 20px rgba(0,0,0,.25);pointer-events:none}',
    ].join('\n');
    document.head.appendChild(style);
  }

  function ensureTip() {
    if (tipEl) return tipEl;
    tipEl = document.createElement('div');
    tipEl.id = TIP_ID;
    tipEl.className = 'quire-quota-tooltip';
    tipEl.setAttribute('role', 'tooltip');
    document.body.appendChild(tipEl);
    return tipEl;
  }

  function positionTip(anchor) {
    if (!tipEl) return;
    const rect = anchor.getBoundingClientRect();
    const tipRect = tipEl.getBoundingClientRect();
    const left = Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - tipRect.width - 8));
    let top = rect.top - tipRect.height - 8;
    if (top < 8) top = Math.min(window.innerHeight - tipRect.height - 8, rect.bottom + 8);
    tipEl.style.left = left + 'px';
    tipEl.style.top = Math.max(8, top) + 'px';
  }

  function showTip(anchor) {
    if (!latestViews.length) return;
    ensureStyle();
    const tip = ensureTip();
    tip.textContent = tooltipText(latestViews);
    tip.style.display = 'block';
    activeAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    positionTip(anchor);
  }

  function hideTip() {
    if (tipEl) tipEl.style.display = 'none';
    if (activeAnchor) activeAnchor.setAttribute('aria-expanded', 'false');
    activeAnchor = null;
  }

  function createNode() {
    const node = document.createElement('span');
    node.id = ID;
    node.className = 'quire-quota-inline';
    node.setAttribute('role', 'button');
    node.setAttribute('tabindex', '0');
    node.setAttribute('aria-expanded', 'false');
    node.setAttribute('aria-label', '剩余额度');
    const label = document.createElement('span');
    label.className = 'quire-quota-label';
    label.textContent = '剩余额度';
    const value = document.createElement('span');
    value.className = 'quire-quota-value';
    node.append(label, value);
    node.addEventListener('mouseenter', () => { if (!pinned) showTip(node); });
    node.addEventListener('mouseleave', () => { if (!pinned) hideTip(); });
    node.addEventListener('click', (event) => {
      event.stopPropagation();
      pinned = !pinned;
      if (pinned) showTip(node); else hideTip();
    });
    node.addEventListener('focus', () => { if (!pinned) showTip(node); });
    node.addEventListener('blur', () => { if (!pinned) hideTip(); });
    node.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Escape') return;
      event.preventDefault();
      if (event.key === 'Escape') { pinned = false; hideTip(); return; }
      pinned = !pinned;
      if (pinned) showTip(node); else hideTip();
    });
    return node;
  }

  function render() {
    const node = document.getElementById(ID);
    if (!node) return;
    const value = node.querySelector('.quire-quota-value');
    if (!value) return;
    if (!latestViews.length) {
      node.style.display = 'none';
      hideTip();
      return;
    }
    node.style.display = 'inline-flex';
    value.textContent = '';
    latestViews.forEach((view, index) => {
      if (index > 0) {
        const separator = document.createElement('span');
        separator.className = 'quire-quota-separator';
        separator.setAttribute('aria-hidden', 'true');
        separator.textContent = ' · ';
        value.appendChild(separator);
      }
      const segment = document.createElement('span');
      segment.className = 'quire-quota-window' + (view.exhausted ? ' exhausted' : '');
      segment.textContent = meterSegment(view);
      value.appendChild(segment);
    });
    node.setAttribute('aria-label', '剩余额度 ' + latestViews.map(meterSegment).join('，'));
    if (activeAnchor && tipEl && tipEl.style.display === 'block') {
      tipEl.textContent = tooltipText(latestViews);
      positionTip(activeAnchor);
    }
  }

  function mount() {
    const oldBadge = document.getElementById('quire-quota-badge');
    if (oldBadge) oldBadge.remove();
    const visible = Array.from(document.querySelectorAll('[data-composer-dock]'))
      .filter((dock) => {
        const rect = dock.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
    const dock = visible.find((candidate) => Array.from(candidate.children)
      .some((child) => child.id !== ID && child.id !== 'quire-quota-badge'));
    if (!dock) {
      const existing = document.getElementById(ID);
      if (existing) existing.remove();
      hideTip();
      return;
    }
    let node = document.getElementById(ID);
    if (node && node.parentElement === dock) return;
    if (!node) node = createNode();
    ensureStyle();
    dock.appendChild(node);
    render();
  }

  function scheduleMount() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      mount();
    });
  }

  async function refresh() {
    try {
      const response = await fetch('/quire/quota', { credentials: 'same-origin' });
      if (!response.ok) return;
      const data = await response.json();
      latestViews = quotaViews(data);
      fetchedAt = Date.now();
      render();
      scheduleMount();
    } catch {}
  }

  function start() {
    ensureStyle();
    mount();
    void refresh();
    const observer = new MutationObserver(scheduleMount);
    observer.observe(document.body, { childList: true, subtree: true });
    window.setInterval(() => { void refresh(); }, REFRESH_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
    window.addEventListener('resize', () => { pinned = false; hideTip(); });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      pinned = false;
      hideTip();
    });
    document.addEventListener('pointerdown', (event) => {
      const node = document.getElementById(ID);
      if (node && node.contains(event.target)) return;
      pinned = false;
      hideTip();
    }, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
`;
