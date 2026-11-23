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
      afterConfirm(picked);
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
