// ==UserScript==
// @name         框选批量后台开链接
// @name:en      Linkbox — Drag to Open Links in Background
// @namespace    https://github.com/Nexus-W/linkbox
// @version      1.3.0
// @description  按住 Shift 拖一个矩形，框内所有链接在后台新标签页打开，当前页面保持前台不动
// @description:en  Drag a box on any page to open every link inside in background tabs. The current page keeps focus.
// @author       Aeon
// @license      MIT
// @homepageURL  https://github.com/Nexus-W/linkbox
// @supportURL   https://github.com/Nexus-W/linkbox/issues
// @downloadURL  https://raw.githubusercontent.com/Nexus-W/linkbox/main/linkbox.user.js
// @updateURL    https://raw.githubusercontent.com/Nexus-W/linkbox/main/linkbox.user.js
// @icon         https://raw.githubusercontent.com/Nexus-W/linkbox/main/edge-extension/icons/icon-128.png
// @match        *://*/*
// @grant        GM_openInTab
// @noframes
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  /* ================= 可调参数（想换手感只改这里） ================= */

  // 触发键：'shiftKey' | 'altKey' | 'ctrlKey'
  // 默认 shift——不惊动浏览器 UI。alt 在 Windows 上会抢菜单焦点，ctrl 会和「新标签打开」抢手势
  const TRIGGER = 'shiftKey';

  // 数量超过这个值时，在确认弹窗里额外提示一句「可能卡顿」
  const SOFT_LIMIT = 30;

  // 每个标签之间的间隔（毫秒）。太快会让浏览器瞬卡
  const GAP_MS = 120;

  // 框小于这个像素数视为误触，不执行
  const MIN_BOX = 6;

  const ACCENT = '#0A84FF';

  /* ================================================================ */

  if (window.top !== window) return;

  // 自动滚动：拖到距视口上/下边缘这么近时开始滚
  const EDGE_ZONE = 56;
  // 每帧最多滚多少像素（约等于 60fps 下 1200px/s）
  const MAX_SCROLL = 20;

  let dragging = false;
  let startDocX = 0, startDocY = 0;   // 起点用「文档坐标」，滚动时不会漂
  let lastClientX = 0, lastClientY = 0;
  let overlay = null, box = null;
  let prevUserSelect = '';
  let tickTimer = 0;

  function scrollX() { return window.scrollX || window.pageXOffset || 0; }
  function scrollY() { return window.scrollY || window.pageYOffset || 0; }

  function maxScrollY() {
    const de = document.documentElement;
    const body = document.body;
    const h = Math.max(de.scrollHeight, body ? body.scrollHeight : 0);
    return Math.max(0, h - window.innerHeight);
  }

  /* ---------- 框选层 ---------- */

  function buildOverlay() {
    overlay = document.createElement('div');
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:2147483647',
      'cursor:crosshair', 'background:transparent',
      'user-select:none', '-webkit-user-select:none',
      'touch-action:none',
      // 选区可以超出视口，裁掉超出的部分，避免画到窗口外面
      'overflow:hidden'
    ].join(';');

    box = document.createElement('div');
    box.style.cssText = [
      'position:absolute', 'left:0', 'top:0', 'width:0', 'height:0',
      'border:1px solid ' + ACCENT,
      'background:rgba(10,132,255,.12)',
      'border-radius:2px',
      'pointer-events:none',
      'box-sizing:border-box'
    ].join(';');

    overlay.appendChild(box);
    document.documentElement.appendChild(overlay);
  }

  function destroyOverlay() {
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    box = null;
  }

  /* ---------- 拖拽生命周期 ---------- */

  function onMouseDown(e) {
    if (dragging) return;
    if (!e[TRIGGER] || e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('[data-lc-mask], [contenteditable="true"]')) return;

    e.preventDefault();
    e.stopPropagation();

    dragging = true;
    lastClientX = e.clientX;
    lastClientY = e.clientY;
    startDocX = e.clientX + scrollX();
    startDocY = e.clientY + scrollY();

    prevUserSelect = document.documentElement.style.userSelect || '';
    document.documentElement.style.userSelect = 'none';

    buildOverlay();
    drawBox();

    // 不加这个循环，鼠标停在边缘不动时页面不会滚（mousemove 不触发）
    tickTimer = setInterval(tick, 16);
  }

  // 选区用文档坐标保存，渲染时换算回视口坐标。
  // 这样页面滚动时选区只会在屏幕上平移，范围本身不会错乱。
  function drawBox() {
    if (!box) return;
    const curX = lastClientX + scrollX();
    const curY = lastClientY + scrollY();
    const sx0 = scrollX(), sy0 = scrollY();

    box.style.left = (Math.min(startDocX, curX) - sx0) + 'px';
    box.style.top = (Math.min(startDocY, curY) - sy0) + 'px';
    box.style.width = Math.abs(curX - startDocX) + 'px';
    box.style.height = Math.abs(curY - startDocY) + 'px';
  }

  function tick() {
    if (!dragging) return;

    const h = window.innerHeight;
    let dy = 0;

    if (lastClientY > h - EDGE_ZONE) {
      // 越靠近边缘滚得越快，避免贴边时龟速
      const t = Math.min(1, (lastClientY - (h - EDGE_ZONE)) / EDGE_ZONE);
      dy = Math.ceil(MAX_SCROLL * t);
    } else if (lastClientY < EDGE_ZONE) {
      const t = Math.min(1, (EDGE_ZONE - lastClientY) / EDGE_ZONE);
      dy = -Math.ceil(MAX_SCROLL * t);
    }

    if (dy !== 0) {
      const before = scrollY();
      const next = Math.max(0, Math.min(maxScrollY(), before + dy));
      if (next !== before) {
        window.scrollTo(scrollX(), next);
        drawBox();
      }
    }
  }

  function onMouseMove(e) {
    if (!dragging) return;
    e.preventDefault();
    e.stopPropagation();
    lastClientX = e.clientX;
    lastClientY = e.clientY;
    drawBox();
  }

  function onMouseUp(e) {
    if (!dragging) return;
    dragging = false;
    e.preventDefault();
    e.stopPropagation();

    lastClientX = e.clientX;
    lastClientY = e.clientY;

    const curX = e.clientX + scrollX();
    const curY = e.clientY + scrollY();
    const r = {
      left: Math.min(startDocX, curX),
      top: Math.min(startDocY, curY),
      right: Math.max(startDocX, curX),
      bottom: Math.max(startDocY, curY)
    };

    finishDrag();
    if (r.right - r.left < MIN_BOX || r.bottom - r.top < MIN_BOX) return;

    try {
      handleSelection(r);
    } catch (err) {
      console.error('[框选开链接]', err);
      toast('出错了，详见控制台');
    }
  }

  function finishDrag() {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = 0;
    }
    destroyOverlay();
    document.documentElement.style.userSelect = prevUserSelect;
  }

  function cancelDrag() {
    if (!dragging) return;
    dragging = false;
    finishDrag();
  }

  /* ---------- 链接采集 ---------- */

  // 递归穿透 shadow DOM：querySelectorAll 不会进入 shadowRoot
  function collectAnchors(root, out) {
    root.querySelectorAll('a[href]').forEach(a => out.push(a));
    const nodes = root.querySelectorAll('*');
    for (let i = 0; i < nodes.length; i++) {
      const sr = nodes[i].shadowRoot;
      if (sr) collectAnchors(sr, out);
    }
  }

  const SKIP_PREFIX = /^(javascript:|mailto:|tel:|data:|blob:)/i;

  function toUrl(a) {
    const raw = a.getAttribute('href');
    if (!raw) return null;
    const t = raw.trim();
    if (!t || t === '#') return null;
    if (SKIP_PREFIX.test(t)) return null;
    let u;
    try {
      u = new URL(t, document.baseURI);
    } catch (_) {
      return null;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u;
  }

  // 判相交。rect 是文档坐标，元素用 getBoundingClientRect 拿到的是视口坐标，
  // 补上 scroll 偏移即可对齐——两者本就同源，不需要 offsetParent 逐层累加。
  function intersects(el, r) {
    const b = el.getBoundingClientRect();
    if (b.width <= 0 || b.height <= 0) return false;

    const ox = scrollX(), oy = scrollY();
    const l = b.left + ox, t = b.top + oy;
    const rr = b.right + ox, bb = b.bottom + oy;

    return !(l > r.right || rr < r.left || t > r.bottom || bb < r.top);
  }

  function handleSelection(r) {
    const anchors = [];
    collectAnchors(document, anchors);

    const seen = new Set();
    const items = [];

    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const u = toUrl(a);
      if (!u) continue;
      if (!intersects(a, r)) continue;

      // 去重只看 origin+pathname+search，丢掉 hash
      const key = u.origin + u.pathname + u.search;
      if (seen.has(key)) continue;
      seen.add(key);

      // 顺手把「长相」记下来，供后面分组用
      const cs = getComputedStyle(a);
      items.push({
        url: u.href,
        host: u.host.replace(/^www\./, ''),
        text: (a.innerText || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        size: Math.round((parseFloat(cs.fontSize) || 0) * 10) / 10,
        color: cs.color,
        bold: parseInt(cs.fontWeight, 10) >= 600,
        on: true
      });
    }

    if (items.length === 0) {
      toast('框内没有可打开的链接');
      return;
    }

    askThenOpen(items);
  }

  /* ---------- 选择面板 ---------- */

  const MAX_ROWS = 300;

  // 按「字号 + 颜色 + 是否加粗」分组。
  // 这三项正是肉眼区分「标题 / 元信息」的依据，比按 URL 结构猜类型可靠：
  // GitHub 列表里仓库名和右侧日期是完全不同的路径，而「标题 + 作者名」那种页面
  // 两者 URL 结构可能一模一样，按路径分不开。
  function groupItems(items) {
    const map = new Map();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const k = it.size + '|' + it.color + '|' + (it.bold ? 1 : 0);
      let g = map.get(k);
      if (!g) {
        g = { size: it.size, bold: it.bold, items: [] };
        map.set(k, g);
      }
      g.items.push(it);
    }
    const arr = [];
    map.forEach(function (g) { arr.push(g); });
    arr.sort(function (a, b) {
      return b.size - a.size || b.items.length - a.items.length;
    });
    return arr;
  }

  function askThenOpen(items) {
    const dark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const C = dark
      ? { card: '#2c2c2e', text: '#f5f5f7', sub: '#9a9aa0', line: '#3a3a3c', soft: '#38383a', accent: '#0A84FF' }
      : { card: '#ffffff', text: '#1c1c1e', sub: '#6e6e73', line: '#e5e5ea', soft: '#f2f2f7', accent: '#007AFF' };

    const groups = groupItems(items);
    const total = items.length;

    // 多于一组时默认只勾字号最大的那组（通常就是标题 / 主链接），其余交给用户判断。
    // 这一步是「5 行变 6 个链接」的直接解法：次要链接默认不勾。
    if (groups.length > 1) {
      for (let i = 0; i < groups.length; i++) {
        const on = i === 0;
        groups[i].items.forEach(function (it) { it.on = on; });
      }
    } else {
      items.forEach(function (it) { it.on = true; });
    }

    const mask = document.createElement('div');
    mask.setAttribute('data-lc-mask', '');
    mask.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:2147483647',
      'background:rgba(0,0,0,' + (dark ? '.55' : '.32') + ')',
      'display:flex', 'align-items:center', 'justify-content:center',
      'font:400 13px/1.5 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif'
    ].join(';');

    const card = document.createElement('div');
    card.style.cssText = [
      'width:470px', 'max-width:92vw', 'max-height:80vh',
      'display:flex', 'flex-direction:column', 'overflow:hidden',
      'border-radius:16px', 'box-sizing:border-box',
      'background:' + C.card, 'color:' + C.text,
      'box-shadow:0 16px 48px rgba(0,0,0,' + (dark ? '.6' : '.28') + ')'
    ].join(';');

    /* 头部 */
    const head = document.createElement('div');
    head.style.cssText = 'padding:16px 18px 10px';

    const title = document.createElement('div');
    title.textContent = '选择要打开的链接';
    title.style.cssText = 'font-size:16px;font-weight:600;letter-spacing:-.02em';

    const sub = document.createElement('div');
    sub.style.cssText = 'margin-top:4px;font-size:12px;color:' + C.sub;
    sub.textContent = groups.length > 1
      ? '共 ' + total + ' 个，按样式分成 ' + groups.length + ' 组。默认只勾选字号最大的一组'
      : '共 ' + total + ' 个链接，将在后台新标签页打开';

    head.appendChild(title);
    head.appendChild(sub);
    card.appendChild(head);

    /* 列表 */
    const body = document.createElement('div');
    body.style.cssText = 'flex:1;min-height:70px;overflow-y:auto;padding:2px 14px 6px';
    card.appendChild(body);

    /* 底部 */
    const foot = document.createElement('div');
    foot.style.cssText = 'padding:10px 18px 15px;border-top:1px solid ' + C.line;

    const count = document.createElement('div');
    count.style.cssText = 'margin-bottom:10px;font-size:12px;color:' + C.sub;

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px';

    foot.appendChild(count);
    foot.appendChild(row);
    card.appendChild(foot);

    let shown = 0;

    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi];

      const box = document.createElement('div');
      box.style.cssText = 'margin-bottom:8px';

      const ghead = document.createElement('div');
      ghead.style.cssText = [
        'display:flex', 'align-items:center', 'gap:8px',
        'padding:8px 10px', 'border-radius:9px', 'background:' + C.soft
      ].join(';');

      const gcb = document.createElement('input');
      gcb.type = 'checkbox';
      gcb.setAttribute('data-lc-group', '');
      gcb.style.cssText = 'accent-color:' + C.accent + ';width:15px;height:15px;margin:0;cursor:pointer;flex:0 0 auto';

      const gtext = document.createElement('div');
      gtext.style.cssText = 'flex:1;min-width:0;display:flex;align-items:baseline;gap:7px;cursor:pointer';

      const gnum = document.createElement('span');
      gnum.textContent = g.items.length + ' 个';
      gnum.style.cssText = 'font-weight:600;font-size:12.5px;flex:0 0 auto';

      const ghint = document.createElement('span');
      const hint = [Math.round(g.size) + 'px'];
      if (g.bold) hint.push('加粗');
      if (g.items[0]) hint.push(g.items[0].host);
      ghint.textContent = hint.join(' · ');
      ghint.style.cssText = 'font-size:11.5px;color:' + C.sub + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap';

      gtext.appendChild(gnum);
      gtext.appendChild(ghint);
      // 点组名也能整组开关，不用瞄那个小方框
      gtext.addEventListener('click', function () { gcb.click(); });
      ghead.appendChild(gcb);
      ghead.appendChild(gtext);

      const list = document.createElement('div');
      list.style.cssText = 'padding-top:2px';

      g.items.forEach(function (it) {
        if (shown >= MAX_ROWS) return;
        shown++;

        const line = document.createElement('label');
        line.style.cssText = 'display:flex;align-items:flex-start;gap:8px;padding:5px 8px;border-radius:7px;cursor:pointer';

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.setAttribute('data-lc-item', '');
        cb.checked = it.on;
        cb.style.cssText = 'accent-color:' + C.accent + ';width:14px;height:14px;margin:2px 0 0;cursor:pointer;flex:0 0 auto';

        const meta = document.createElement('div');
        meta.style.cssText = 'flex:1;min-width:0;line-height:1.35';

        const tt = document.createElement('div');
        tt.textContent = it.text || '(无文字)';
        tt.style.cssText = 'font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';

        const uu = document.createElement('div');
        uu.textContent = it.url.replace(/^https?:\/\//, '');
        uu.style.cssText = 'font-size:11px;color:' + C.sub + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap';

        meta.appendChild(tt);
        meta.appendChild(uu);
        line.appendChild(cb);
        line.appendChild(meta);

        it._cb = cb;
        cb.addEventListener('change', function () {
          it.on = cb.checked;
          syncGroup(g, gcb);
          updateFoot();
        });

        list.appendChild(line);
      });

      box.appendChild(ghead);
      box.appendChild(list);
      body.appendChild(box);

      gcb.addEventListener('change', function () {
        const v = gcb.checked;
        g.items.forEach(function (it) {
          it.on = v;
          if (it._cb) it._cb.checked = v;
        });
        updateFoot();
      });

      syncGroup(g, gcb);
    }

    function syncGroup(g, gcb) {
      let on = 0;
      for (let i = 0; i < g.items.length; i++) if (g.items[i].on) on++;
      gcb.checked = on === g.items.length;
      gcb.indeterminate = on > 0 && on < g.items.length;
    }

    const cancelBtn = mkBtn('取消', false, dark, close);
    const okBtn = mkBtn('打开', true, dark, function () {
      const picked = [];
      for (let i = 0; i < items.length; i++) if (items[i].on) picked.push(items[i].url);
      if (picked.length === 0) return;
      close();
      openInBackground(picked);
    });
    row.appendChild(cancelBtn);
    row.appendChild(okBtn);

    function updateFoot() {
      let n = 0;
      for (let i = 0; i < items.length; i++) if (items[i].on) n++;
      count.textContent = '已选 ' + n + ' 个' +
        (n > SOFT_LIMIT ? '（超过 ' + SOFT_LIMIT + ' 个，可能卡顿几秒）' : '');
      okBtn.disabled = n === 0;
      okBtn.style.opacity = n === 0 ? '.45' : '1';
      okBtn.style.cursor = n === 0 ? 'default' : 'pointer';
    }
    updateFoot();

    mask.appendChild(card);
    document.documentElement.appendChild(mask);

    mask.addEventListener('mousedown', e => e.stopPropagation(), true);
    mask.addEventListener('click', e => { if (e.target === mask) close(); });
    document.addEventListener('keydown', onEsc, true);

    function onEsc(e) {
      if (e.key === 'Escape') close();
    }

    function close() {
      document.removeEventListener('keydown', onEsc, true);
      if (mask.parentNode) mask.parentNode.removeChild(mask);
    }
  }

  function mkBtn(label, primary, dark, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute(primary ? 'data-lc-ok' : 'data-lc-cancel', '');
    b.style.cssText = [
      'flex:1', 'height:40px', 'border:0', 'border-radius:10px', 'padding:0',
      'font:600 15px/1 -apple-system,"Segoe UI","PingFang SC",sans-serif',
      'cursor:pointer',
      'background:' + (primary ? (dark ? '#0A84FF' : '#007AFF') : (dark ? '#3a3a3c' : '#f2f2f7')),
      'color:' + (primary ? '#ffffff' : (dark ? '#f5f5f7' : '#1c1c1e'))
    ].join(';');
    b.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    return b;
  }

  /* ---------- 后台开标签 ---------- */

  function openInBackground(list) {
    const hasGM = typeof GM_openInTab === 'function';
    let i = 0;

    toast('后台打开 ' + list.length + ' 个标签…');

    (function next() {
      if (i >= list.length) return;
      const url = list[i++];

      if (hasGM) {
        // active:false 就是「前台页面不动」的关键；insert:true 让新标签紧跟当前标签
        GM_openInTab(url, { active: false, insert: true });
      } else {
        // 没有 GM API 时退化：会抢焦点，仅作兜底
        const w = window.open(url, '_blank');
        if (w) w.blur();
      }

      setTimeout(next, GAP_MS);
    })();
  }

  /* ---------- 轻提示 ---------- */

  function toast(msg) {
    const d = document.createElement('div');
    d.textContent = msg;
    d.style.cssText = [
      'position:fixed', 'left:50%', 'bottom:36px', 'transform:translateX(-50%)',
      'z-index:2147483647', 'padding:10px 18px', 'border-radius:10px',
      'background:rgba(0,0,0,.82)', 'color:#fff', 'pointer-events:none',
      'font:500 13px/1.5 -apple-system,"Segoe UI","PingFang SC",sans-serif',
      'opacity:0', 'transition:opacity .18s ease'
    ].join(';');
    document.documentElement.appendChild(d);
    requestAnimationFrame(() => { d.style.opacity = '1'; });
    setTimeout(() => {
      d.style.opacity = '0';
      setTimeout(() => d.remove(), 240);
    }, 1800);
  }

  /* ---------- 事件绑定 ---------- */

  document.addEventListener('mousedown', onMouseDown, true);
  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('mouseup', onMouseUp, true);

  // 拖拽时禁止浏览器原生的「拖链接 / 拖图片」
  document.addEventListener('dragstart', e => {
    if (dragging) e.preventDefault();
  }, true);

  // 拖到窗口外松手、或切走窗口 → 视为取消，避免遮罩层残留把整页点不动
  window.addEventListener('blur', cancelDrag);

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') cancelDrag();
  }, true);

})();
