  /* ---------- 平台适配：扩展（MV3） ---------- */

  function platformOpen(list) {
    sendMessage({ type: 'OPEN_BG', urls: list });
  }

  function platformDownload(items, saveAs) {
    sendMessage({ type: 'DOWNLOAD', items: items, saveAs: !!saveAs });
  }

  function sendMessage(msg) {
    try {
      chrome.runtime.sendMessage(msg, function () {
        // 扩展被重新加载后，旧内容脚本的 channel 会失效
        if (chrome.runtime.lastError) {
          toast('扩展已更新，请刷新本页后再试');
        }
      });
    } catch (_) {
      toast('扩展已更新，请刷新本页后再试');
    }
  }
