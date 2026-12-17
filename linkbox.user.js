// ==UserScript==
// @name         框选批量后台开链接
// @name:en      Linkbox — Drag to Open Links in Background
// @namespace    https://github.com/Nexus-W/linkbox
// @version      1.4.1
// @description  按住 Shift 拖一个矩形，框内链接在后台新标签页打开，图片/视频批量下载，当前页面保持前台不动
// @description:en  Drag a box to open links in background tabs, or batch-download images / videos inside. The current page keeps focus.
// @author       Aeon
// @license      MIT
// @homepageURL  https://github.com/Nexus-W/linkbox
// @supportURL   https://github.com/Nexus-W/linkbox/issues
// @downloadURL  https://raw.githubusercontent.com/Nexus-W/linkbox/main/linkbox.user.js
// @updateURL    https://raw.githubusercontent.com/Nexus-W/linkbox/main/linkbox.user.js
// @icon         https://raw.githubusercontent.com/Nexus-W/linkbox/main/edge-extension/icons/icon-128.png
// @match        *://*/*
// @grant        GM_openInTab
// @grant        GM_download
// @connect      *
// @noframes
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  /* ---------- 平台适配：用户脚本（Tampermonkey / Violentmonkey） ---------- */

  function platformOpen(list) {
    const hasGM = typeof GM_openInTab === 'function';
    let i = 0;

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

  function platformDownload(items, saveAs) {
    const hasGM = typeof GM_download === 'function';

    if (!hasGM) {
      toast('当前脚本管理器不支持 GM_download，无法下载');
      return;
    }

    let i = 0;

    (function next() {
      if (i >= items.length) return;
      const it = items[i++];

      try {
        GM_download({
          url: it.url,
          name: DOWNLOAD_DIR + '/' + it.host + '/' + it.name,
          saveAs: !!saveAs,
          onerror: function () { toast('下载失败：' + it.name); }
        });
      } catch (err) {
        console.warn('[框选开链接] 下载异常', it.url, err);
      }

      setTimeout(next, GAP_MS);
    })();
  }

  /* ================= 可调参数 ================= */

  // 触发键：'shiftKey' | 'altKey' | 'ctrlKey'
  const TRIGGER = 'shiftKey';

  // 数量超过这个值时，在确认弹窗里额外提示一句「可能卡顿」
  const SOFT_LIMIT = 30;

  // 标签 / 下载之间的间隔（毫秒）
  const GAP_MS = 120;

  // 下载子目录（相对浏览器默认下载目录）
  const DOWNLOAD_DIR = 'linkbox';

  // 小于这个像素数视为误触
  const MIN_BOX = 6;

  const ACCENT = '#0A84FF';

  /* ============================================ */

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

  /* ---------- 媒体采集 ---------- */

  const IMG_EXT = /\.(?:jpe?g|png|webp|gif|svg|avif|bmp|ico|jfif)(?:$|[?#])/i;
  const VID_EXT = /\.(?:mp4|webm|mov|m4v|ogv|mkv|ts|flv|avi)(?:$|[?#])/i;
  const MIN_MEDIA_SIDE = 16;   // 小于这个边长当作图标 / 追踪像素

  // blob: / HLS 这类拿不到文件直链的视频，保留条目并说明原因，
  // 否则会被误以为「视频根本没识别到」
  const BLOCK_REASON = {
    blob: {
      name: '流媒体视频',
      text: '流媒体（blob:）。播放器用 MSE 把视频拆成大量小分片边下边播，页面里没有文件地址，无法直接下载。需要时请用专门的下载工具（如 yt-dlp / lux / N_m3u8DL-RE）。'
    },
    hls: {
      name: 'HLS 播放列表',
      text: 'HLS 播放列表（.m3u8）。它指向一串 .ts 分片，需要把全部分片下载后再合并、转封装，本脚本不做。'
    },
    none: {
      name: '未知视频',
      text: '没有找到可用的视频地址（可能还在加载，或由脚本动态生成）。'
    }
  };

  function absUrl(raw) {
    if (!raw) return null;
    const t = String(raw).trim();
    if (!t || t === '#' || /^javascript:/i.test(t)) return null;
    let u;
    try {
      u = new URL(t, document.baseURI);
    } catch (_) {
      return null;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u;
  }

  // 从 srcset 里挑宽度最大的一项
  function pickFromSrcset(srcset) {
    if (!srcset) return null;
    let best = null;
    let bestW = -1;
    String(srcset).split(',').forEach(function (part) {
      const seg = part.trim().split(/\s+/);
      if (!seg[0]) return;
      let w = 1;
      const m = /^(\d+(?:\.\d+)?)(w|x)$/.exec(seg[1] || '');
      if (m) w = parseFloat(m[1]) * (m[2] === 'x' ? 1000 : 1);
      if (w > bestW) { bestW = w; best = seg[0]; }
    });
    return best;
  }

  function fileNameOf(url, fallback) {
    try {
      const p = new URL(url).pathname.split('/').pop() || '';
      const n = decodeURIComponent(p).replace(/[\\/:*?"<>|]+/g, '_').trim();
      if (n && n.length <= 120) return n;
    } catch (_) {}
    return fallback;
  }

  function collectElements(root, out) {
    const nodes = root.querySelectorAll('*');
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      out.push(el);
      if (el.shadowRoot) collectElements(el.shadowRoot, out);
    }
  }

  // 扫框内的 <img> / <video> / 背景图 / 指向媒体文件的 <a>。
  // 返回 { images, videos, skipped }，skipped 是拿不到直链的数量（blob: 等）。
  function collectMedia(r) {
    const images = [];
    const videos = [];
    let skipped = 0;
    const seen = new Set();
    const els = [];
    collectElements(document, els);

    function pushItem(list, kind, url, preview, text) {
      if (seen.has(url)) return;
      seen.add(url);
      let u;
      try { u = new URL(url); } catch (_) { return; }
      list.push({
        kind: kind,
        url: url,
        preview: preview || url,
        name: fileNameOf(url, kind + '-' + (list.length + 1)),
        host: u.host.replace(/^www\./, '').replace(/[\\/:*?"<>|]+/g, '_'),
        text: text || '',
        on: true
      });
    }

    const blockedSeen = new Set();

    function pushBlocked(reason, raw) {
      const key = 'blocked:' + (raw || ('idx' + videos.length));
      if (blockedSeen.has(key)) return;
      blockedSeen.add(key);
      const info = BLOCK_REASON[reason] || BLOCK_REASON.none;
      videos.push({
        kind: 'video',
        url: '',
        preview: '',
        name: info.name,
        host: '',
        text: '',
        on: false,
        blocked: reason,
        reasonText: info.text
      });
    }

    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      const tag = el.tagName;

      if (tag === 'IMG') {
        if (!intersects(el, r)) continue;
        const nw = el.naturalWidth || 0;
        const nh = el.naturalHeight || 0;
        if (nw && nw <= MIN_MEDIA_SIDE && nh <= MIN_MEDIA_SIDE) continue;

        const cands = [];
        // 外面包着指向图片文件的 <a>，那通常才是原图
        const a = el.closest ? el.closest('a[href]') : null;
        if (a && IMG_EXT.test(a.getAttribute('href') || '')) cands.push(a.getAttribute('href'));
        cands.push(el.currentSrc || '');
        cands.push(el.getAttribute('src') || '');
        cands.push(pickFromSrcset(el.getAttribute('srcset')) || '');
        ['data-src', 'data-original', 'data-lazy-src', 'data-url', 'data-echo', 'data-lazyload'].forEach(function (k) {
          cands.push(el.getAttribute(k) || '');
        });

        let u = null;
        for (let c = 0; c < cands.length && !u; c++) u = absUrl(cands[c]);
        if (!u) { skipped++; continue; }

        const pv = absUrl(el.currentSrc || el.getAttribute('src') || '') || u;
        pushItem(images, 'image', u.href, pv.href, el.getAttribute('alt') || '');
        continue;
      }

      if (tag === 'VIDEO') {
        if (!intersects(el, r)) continue;
        const cands = [el.currentSrc || '', el.getAttribute('src') || ''];
        const srcs = el.querySelectorAll('source[src]');
        for (let s = 0; s < srcs.length; s++) cands.push(srcs[s].getAttribute('src') || '');

        const rawFirst = cands.filter(function (c) { return !!c; })[0] || '';

        if (/\.m3u8(?:$|[?#])/i.test(rawFirst)) {
          pushBlocked('hls', rawFirst);
          continue;
        }

        let u = null;
        for (let c = 0; c < cands.length && !u; c++) u = absUrl(cands[c]);
        if (!u) {
          pushBlocked(/^blob:/i.test(rawFirst) ? 'blob' : 'none', rawFirst);
          continue;
        }

        const pu = absUrl(el.getAttribute('poster') || '');
        pushItem(videos, 'video', u.href, pu ? pu.href : '', '');
        continue;
      }

      if (tag === 'A') {
        if (!intersects(el, r)) continue;
        const href = el.getAttribute('href') || '';
        if (VID_EXT.test(href)) {
          const u = absUrl(href);
          if (u) pushItem(videos, 'video', u.href, '', '');
        } else if (/\.m3u8(?:$|[?#])/i.test(href)) {
          pushBlocked('hls', href);
        } else if (IMG_EXT.test(href) && !el.querySelector('img')) {
          const u = absUrl(href);
          if (u) pushItem(images, 'image', u.href, u.href, '');
        }
        continue;
      }
    }

    // CSS 背景图
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (el.tagName === 'IMG' || el.tagName === 'VIDEO' || el.tagName === 'A') continue;
      if (!intersects(el, r)) continue;
      const bg = getComputedStyle(el).backgroundImage;
      if (!bg || bg.indexOf('url(') === -1) continue;
      const re = /url\((['"]?)(.*?)\1\)/g;
      let m;
      while ((m = re.exec(bg))) {
        const u = absUrl(m[2]);
        if (u) pushItem(images, 'image', u.href, u.href, '');
      }
    }

    return { images: images, videos: videos, skipped: skipped };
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

    const media = collectMedia(r);
    const mediaCount = media.images.length + media.videos.length;

    if (items.length === 0 && mediaCount === 0) {
      toast('框内没有可打开的链接或可下载的媒体');
      return;
    }

    askThenOpen(items, media);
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

  function askThenOpen(items, media) {
    const dark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const C = dark
      ? { card: '#2c2c2e', text: '#f5f5f7', sub: '#9a9aa0', line: '#3a3a3c', soft: '#38383a', accent: '#0A84FF' }
      : { card: '#ffffff', text: '#1c1c1e', sub: '#6e6e73', line: '#e5e5ea', soft: '#f2f2f7', accent: '#007AFF' };

    const images = (media && media.images) || [];
    const videos = (media && media.videos) || [];
    const skipped = (media && media.skipped) || 0;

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

    const tabs = [];
    if (items.length) tabs.push({ key: 'links', label: '链接', count: items.length });
    if (images.length) tabs.push({ key: 'images', label: '图片', count: images.length });
    if (videos.length) {
      const goodV = videos.filter(function (v) { return !v.blocked; }).length;
      tabs.push({ key: 'videos', label: '视频', count: videos.length, blockedOnly: goodV === 0 });
    }

    let active = tabs.length ? tabs[0].key : 'links';
    let saveAs = false;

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
    title.style.cssText = 'font-size:16px;font-weight:600;letter-spacing:-.02em';

    const sub = document.createElement('div');
    sub.style.cssText = 'margin-top:4px;font-size:12px;color:' + C.sub;

    head.appendChild(title);
    head.appendChild(sub);
    card.appendChild(head);

    /* 标签栏（只有一种内容时不出现） */
    const tabbar = document.createElement('div');
    tabbar.style.cssText = 'display:flex;gap:6px;padding:0 18px 10px';
    const tabBtns = {};
    tabs.forEach(function (t) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-lc-tab', t.key);
      b.textContent = t.label + ' ' + t.count + (t.blockedOnly ? '（无法下载）' : '');
      if (t.blockedOnly) b.setAttribute('data-lc-tab-blocked', '');
      b.style.cssText = 'flex:0 0 auto;padding:6px 12px;border:0;border-radius:8px;' +
        'font:500 12.5px/1 -apple-system,"Segoe UI","PingFang SC",sans-serif;cursor:pointer;' +
        'background:transparent;color:' + C.sub;
      b.addEventListener('click', function () { switchTab(t.key); });
      tabBtns[t.key] = b;
      tabbar.appendChild(b);
    });
    if (tabs.length > 1) card.appendChild(tabbar);

    /* 列表区 */
    const body = document.createElement('div');
    body.style.cssText = 'flex:1;min-height:70px;overflow-y:auto;padding:2px 14px 6px';
    card.appendChild(body);

    const panes = {};
    if (items.length) {
      const pane = document.createElement('div');
      pane.setAttribute('data-lc-pane', 'links');
      buildLinkPane(pane);
      panes.links = pane;
      body.appendChild(pane);
    }
    if (images.length) {
      const pane = document.createElement('div');
      pane.setAttribute('data-lc-pane', 'images');
      renderMediaPane(pane, images, 'image');
      panes.images = pane;
      body.appendChild(pane);
    }
    if (videos.length) {
      const pane = document.createElement('div');
      pane.setAttribute('data-lc-pane', 'videos');
      renderMediaPane(pane, videos, 'video');
      panes.videos = pane;
      body.appendChild(pane);
    }

    /* 底部 */
    const foot = document.createElement('div');
    foot.style.cssText = 'padding:10px 18px 15px;border-top:1px solid ' + C.line;

    const saveRow = document.createElement('label');
    saveRow.style.cssText = 'display:none;align-items:center;gap:7px;margin-bottom:10px;font-size:12px;color:' + C.sub + ';cursor:pointer';

    const saveCb = document.createElement('input');
    saveCb.type = 'checkbox';
    saveCb.setAttribute('data-lc-saveas', '');
    saveCb.style.cssText = 'accent-color:' + C.accent + ';width:14px;height:14px;margin:0;cursor:pointer;flex:0 0 auto';
    saveCb.addEventListener('change', function () { saveAs = saveCb.checked; });

    const saveTxt = document.createElement('span');
    saveTxt.textContent = '逐个另存为（关闭时自动存到 下载/' + DOWNLOAD_DIR + '/站点名/）';

    saveRow.appendChild(saveCb);
    saveRow.appendChild(saveTxt);

    const count = document.createElement('div');
    count.style.cssText = 'margin-bottom:10px;font-size:12px;color:' + C.sub;

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:10px';

    foot.appendChild(saveRow);
    foot.appendChild(count);
    foot.appendChild(row);
    card.appendChild(foot);

    /* ---------- 链接面板 ---------- */

    function buildLinkPane(container) {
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
        container.appendChild(box);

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
    }

    function syncGroup(g, gcb) {
      let on = 0;
      for (let i = 0; i < g.items.length; i++) if (g.items[i].on) on++;
      gcb.checked = on === g.items.length;
      gcb.indeterminate = on > 0 && on < g.items.length;
    }

    /* ---------- 媒体面板 ---------- */

    function renderMediaPane(container, list, kind) {
      const good = [];
      const bad = [];
      for (let i = 0; i < list.length; i++) (list[i].blocked ? bad : good).push(list[i]);

      if (good.length) {
        const top = document.createElement('label');
        top.style.cssText = 'display:flex;align-items:center;gap:7px;padding:4px 6px 8px;font-size:12px;color:' + C.sub + ';cursor:pointer';

        const topCb = document.createElement('input');
        topCb.type = 'checkbox';
        topCb.setAttribute('data-lc-checkall', '');
        topCb.style.cssText = 'accent-color:' + C.accent + ';width:14px;height:14px;margin:0;cursor:pointer;flex:0 0 auto';

        const topTxt = document.createElement('span');
        top.appendChild(topCb);
        top.appendChild(topTxt);
        container.appendChild(top);

        const grid = document.createElement('div');
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:2px 2px 6px';
        container.appendChild(grid);

        const shown = Math.min(good.length, MAX_ROWS);

        for (let i = 0; i < shown; i++) {
          const it = good[i];

          const tile = document.createElement('label');
          tile.style.cssText = 'position:relative;display:flex;flex-direction:column;gap:4px;padding:5px;' +
            'border-radius:9px;background:' + C.soft + ';cursor:pointer;min-width:0';

          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.setAttribute('data-lc-media-item', '');
          cb.checked = it.on;
          cb.style.cssText = 'position:absolute;top:6px;left:6px;width:15px;height:15px;margin:0;' +
            'accent-color:' + C.accent + ';cursor:pointer;z-index:1';

          const thumb = document.createElement('div');
          thumb.style.cssText = 'height:58px;border-radius:6px;overflow:hidden;display:flex;align-items:center;' +
            'justify-content:center;background:' + (dark ? '#1c1c1e' : '#ffffff');

          if (kind === 'video' && !it.preview) {
            const ph = document.createElement('div');
            ph.textContent = '▶';
            ph.style.cssText = 'font-size:20px;color:' + C.sub;
            thumb.appendChild(ph);
          } else {
            const im = document.createElement('img');
            im.src = it.preview;
            im.referrerPolicy = 'no-referrer';
            im.loading = 'lazy';
            im.alt = '';
            im.style.cssText = 'max-width:100%;max-height:58px;object-fit:cover;display:block';
            im.addEventListener('error', function () { im.style.display = 'none'; });
            thumb.appendChild(im);
            if (kind === 'video') {
              const badge = document.createElement('div');
              badge.textContent = '▶';
              badge.style.cssText = 'position:absolute;bottom:26px;right:8px;font-size:12px;color:#fff;' +
                'background:rgba(0,0,0,.55);border-radius:5px;padding:1px 4px;pointer-events:none';
              tile.appendChild(badge);
            }
          }

          const nm = document.createElement('div');
          nm.textContent = it.name;
          nm.title = it.name;
          nm.style.cssText = 'font-size:10.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:' + C.sub;

          tile.appendChild(cb);
          tile.appendChild(thumb);
          tile.appendChild(nm);

          it._cb = cb;

          cb.addEventListener('change', function () {
            it.on = cb.checked;
            syncMediaAll();
            updateFoot();
          });

          grid.appendChild(tile);
        }

        function syncMediaAll() {
          let on = 0;
          for (let i = 0; i < good.length; i++) if (good[i].on) on++;
          topCb.checked = on === good.length;
          topCb.indeterminate = on > 0 && on < good.length;
          topTxt.textContent = '全选（' + on + '/' + good.length + '）';
        }

        topCb.addEventListener('change', function () {
          const v = topCb.checked;
          good.forEach(function (x) {
            x.on = v;
            if (x._cb) x._cb.checked = v;
          });
          updateFoot();
        });

        syncMediaAll();
      }

      // 拿不到直链的条目：整行列出原因，避免被误以为「没识别到」
      for (let i = 0; i < bad.length; i++) {
        const note = document.createElement('div');
        note.setAttribute('data-lc-blocked', '');
        note.style.cssText = 'margin:6px 2px 8px;padding:10px 12px;border-radius:9px;background:' + C.soft +
          ';border:1px dashed ' + C.line + ';font-size:11.5px;line-height:1.55;color:' + C.sub;

        const h = document.createElement('div');
        h.textContent = '⊘ ' + bad[i].name + '：无法直接下载';
        h.style.cssText = 'font-weight:600;font-size:12px;color:' + C.text + ';margin-bottom:3px';

        const t = document.createElement('div');
        t.textContent = bad[i].reasonText;

        note.appendChild(h);
        note.appendChild(t);
        container.appendChild(note);
      }
    }

    /* ---------- 底部与切换 ---------- */

    const cancelBtn = mkBtn('取消', false, dark, close);
    const okBtn = mkBtn('打开', true, dark, function () {
      const list = activeList();
      const picked = [];
      for (let i = 0; i < list.length; i++) if (list[i].on) picked.push(list[i]);
      if (picked.length === 0) return;

      if (active === 'links') {
        close();
        doOpen(picked.map(function (x) { return x.url; }));
      } else {
        close();
        doDownload(picked.map(function (x) {
          return { url: x.url, name: x.name, host: x.host };
        }), saveAs);
      }
    });
    row.appendChild(cancelBtn);
    row.appendChild(okBtn);

    function activeList() {
      if (active === 'images') return images;
      if (active === 'videos') return videos;
      return items;
    }

    function updateFoot() {
      const list = activeList();
      let n = 0;
      for (let i = 0; i < list.length; i++) if (list[i].on) n++;
      count.textContent = '已选 ' + n + ' 个' +
        (active === 'links' && n > SOFT_LIMIT ? '（超过 ' + SOFT_LIMIT + ' 个，可能卡顿几秒）' : '');
      okBtn.disabled = n === 0;
      okBtn.style.opacity = n === 0 ? '.45' : '1';
      okBtn.style.cursor = n === 0 ? 'default' : 'pointer';
    }

    function subtitleFor(key) {
      if (key === 'links') {
        if (tabs.length > 1) return '链接 ' + total + ' 个，按样式分成 ' + groups.length + ' 组';
        return groups.length > 1
          ? '共 ' + total + ' 个，按样式分成 ' + groups.length + ' 组。默认只勾选字号最大的一组'
          : '共 ' + total + ' 个链接，将在后台新标签页打开';
      }
      if (key === 'images') {
        let s = '共 ' + images.length + ' 张图片，默认全部勾选';
        if (skipped > 0) s += '；另有 ' + skipped + ' 个地址拿不到，已跳过';
        return s;
      }
      const badV = videos.filter(function (v) { return v.blocked; }).length;
      const goodV = videos.length - badV;
      if (goodV === 0) {
        return '检测到 ' + videos.length + ' 个流媒体视频（blob: / HLS），页面里没有文件地址，无法直接下载';
      }
      if (badV > 0) return '共 ' + videos.length + ' 个视频，其中 ' + badV + ' 个是流媒体，无法直接下载';
      return '共 ' + videos.length + ' 个视频，默认全部勾选';
    }

    function switchTab(key) {
      active = key;

      Object.keys(panes).forEach(function (k) {
        panes[k].style.display = (k === key) ? 'block' : 'none';
      });
      Object.keys(tabBtns).forEach(function (k) {
        const on = k === key;
        tabBtns[k].style.background = on ? (dark ? '#48484a' : '#e5e5ea') : 'transparent';
        tabBtns[k].style.color = on ? C.text : C.sub;
        tabBtns[k].style.fontWeight = on ? '600' : '400';
        if (tabBtns[k].hasAttribute('data-lc-tab-blocked')) {
          tabBtns[k].style.color = C.sub;
          tabBtns[k].style.opacity = on ? '.85' : '.55';
        }
      });

      const curTab = tabs.filter(function (t) { return t.key === key; })[0];
      title.textContent =
        tabs.length > 1 ? '选择要处理的内容' :
        key === 'images' ? '选择要下载的图片' :
        key === 'videos' ? (curTab && curTab.blockedOnly ? '无法直接下载的视频' : '选择要下载的视频') :
        '选择要打开的链接';
      sub.textContent = subtitleFor(key);

      saveRow.style.display = (key === 'links') ? 'none' : 'flex';
      okBtn.textContent = (key === 'links') ? '打开' : '下载';

      updateFoot();
    }

    switchTab(active);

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

  /* ---------- 动作分发 ---------- */

  function doOpen(urls) {
    toast('后台打开 ' + urls.length + ' 个标签…');
    platformOpen(urls);
  }

  function doDownload(items, saveAs) {
    toast('开始下载 ' + items.length + ' 个文件…');
    platformDownload(items, saveAs);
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
