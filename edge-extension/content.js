/* 框选批量后台开链接 — 内容脚本
 * 按住 Shift 拖一个矩形，框内所有链接交给后台在后台标签页打开，当前页保持前台。
 */

(function () {
  'use strict';

  /* ================= 可调参数 ================= */

  // 触发键：'shiftKey' | 'altKey' | 'ctrlKey'
  const TRIGGER = 'shiftKey';

  // 数量超过这个值时，在确认弹窗里额外提示一句「可能卡顿」
  const SOFT_LIMIT = 30;

  // 小于这个像素数视为误触
  const MIN_BOX = 6;

  const ACCENT = '#0A84FF';

  /* ============================================ */

  if (window.top !== window) return;

  let dragging = false;
  let startX = 0, startY = 0;
  let overlay = null, box = null;
  let prevUserSelect = '';

  /* ---------- 框选层 ---------- */

  function buildOverlay() {
    overlay = document.createElement('div');
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:2147483647',
      'cursor:crosshair', 'background:transparent',
      'user-select:none', '-webkit-user-select:none',
      'touch-action:none'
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
    startX = e.clientX;
    startY = e.clientY;

    prevUserSelect = document.documentElement.style.userSelect || '';
    document.documentElement.style.userSelect = 'none';

    buildOverlay();
    drawBox(e.clientX, e.clientY);
  }

  function drawBox(cx, cy) {
    if (!box) return;
    box.style.left = Math.min(startX, cx) + 'px';
    box.style.top = Math.min(startY, cy) + 'px';
    box.style.width = Math.abs(cx - startX) + 'px';
    box.style.height = Math.abs(cy - startY) + 'px';
  }

  function onMouseMove(e) {
    if (!dragging) return;
    e.preventDefault();
    e.stopPropagation();
    drawBox(e.clientX, e.clientY);
  }

  function onMouseUp(e) {
    if (!dragging) return;
    dragging = false;
    e.preventDefault();
    e.stopPropagation();

    const r = {
      left: Math.min(startX, e.clientX),
      top: Math.min(startY, e.clientY),
      right: Math.max(startX, e.clientX),
      bottom: Math.max(startY, e.clientY)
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

  // 视口坐标系的矩形相交判定。getBoundingClientRect 与 clientX/clientY 同源，
  // 不需要任何滚动/偏移换算。
  function intersects(el, r) {
    const b = el.getBoundingClientRect();
    if (b.width <= 0 || b.height <= 0) return false;
    return !(b.left > r.right || b.right < r.left || b.top > r.bottom || b.bottom < r.top);
  }

  function handleSelection(r) {
    const anchors = [];
    collectAnchors(document, anchors);

    const seen = new Set();
    const urls = [];

    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const u = toUrl(a);
      if (!u) continue;
      if (!intersects(a, r)) continue;

      // 去重只看 origin+pathname+search，丢掉 hash
      const key = u.origin + u.pathname + u.search;
      if (seen.has(key)) continue;
      seen.add(key);
      urls.push(u.href);
    }

    if (urls.length === 0) {
      toast('框内没有可打开的链接');
      return;
    }

    askThenOpen(urls);
  }

  /* ---------- 确认弹窗 ---------- */

  function askThenOpen(urls) {
    const dark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);

    const mask = document.createElement('div');
    mask.setAttribute('data-lc-mask', '');
    mask.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:2147483647',
      'background:rgba(0,0,0,' + (dark ? '.55' : '.32') + ')',
      'display:flex', 'align-items:center', 'justify-content:center',
      'font:400 14px/1.5 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif'
    ].join(';');

    const card = document.createElement('div');
    card.style.cssText = [
      'min-width:284px', 'max-width:340px', 'padding:22px 20px 16px',
      'border-radius:16px', 'text-align:center', 'box-sizing:border-box',
      'background:' + (dark ? '#2c2c2e' : '#ffffff'),
      'color:' + (dark ? '#f5f5f7' : '#1c1c1e'),
      'box-shadow:0 16px 48px rgba(0,0,0,' + (dark ? '.6' : '.28') + ')'
    ].join(';');

    const title = document.createElement('div');
    title.textContent = '打开 ' + urls.length + ' 个链接？';
    title.style.cssText = 'font-size:17px;font-weight:600;letter-spacing:-.02em';

    const desc = document.createElement('div');
    desc.textContent = '将在后台新标签页打开，当前页面保持不变';
    desc.style.cssText = 'margin-top:6px;font-size:13px;color:' + (dark ? '#9a9aa0' : '#6e6e73');

    card.appendChild(title);
    card.appendChild(desc);

    if (urls.length > SOFT_LIMIT) {
      const warn = document.createElement('div');
      warn.textContent = '超过 ' + SOFT_LIMIT + ' 个，浏览器可能卡顿几秒';
      warn.style.cssText = 'margin-top:8px;font-size:12px;color:#FF9500';
      card.appendChild(warn);
    }

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px;margin-top:18px';
    row.appendChild(mkBtn('取消', false, dark, close));
    row.appendChild(mkBtn('打开', true, dark, function () { close(); afterConfirm(urls); }));
    card.appendChild(row);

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

  function afterConfirm(urls) {
    toast('后台打开 ' + urls.length + ' 个标签…');
    send(urls);
  }

  /* ---------- 交给后台 ---------- */

  function send(urls) {
    try {
      chrome.runtime.sendMessage({ type: 'OPEN_BG', urls: urls }, function () {
        // 扩展被重新加载后，旧内容脚本的 channel 会失效
        if (chrome.runtime.lastError) {
          toast('扩展已更新，请刷新本页后再试');
        }
      });
    } catch (_) {
      toast('扩展已更新，请刷新本页后再试');
    }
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

  document.addEventListener('dragstart', e => {
    if (dragging) e.preventDefault();
  }, true);

  window.addEventListener('blur', cancelDrag);

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') cancelDrag();
  }, true);

})();
