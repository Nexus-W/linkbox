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
