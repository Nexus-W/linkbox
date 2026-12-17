/* 框选批量后台开链接 — 后台服务
 * 内容脚本不能直接调用 chrome.tabs，必须由这里代劳。
 * active:false 保证新标签在后台打开，当前页面不失焦。
 */

const GAP_MS = 120;      // 每个标签 / 每个下载之间的间隔，太快会让浏览器瞬卡
const HARD_MAX = 200;    // 硬上限，防止意外传入超大数组把浏览器打爆
const GROUP = true;      // 开完自动归到一个折叠标签组里
const DOWNLOAD_DIR = 'linkbox';

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;

  if (msg.type === 'OPEN_BG' && Array.isArray(msg.urls)) {
    const urls = msg.urls.slice(0, HARD_MAX);
    const base = sender.tab && typeof sender.tab.index === 'number' ? sender.tab.index : null;

    openAll(urls, base);

    sendResponse({ ok: true, count: urls.length });
    return;
  }

  if (msg.type === 'DOWNLOAD' && Array.isArray(msg.items)) {
    const items = msg.items.slice(0, HARD_MAX);
    downloadAll(items, !!msg.saveAs);
    sendResponse({ ok: true, count: items.length });
  }
});

async function downloadAll(items, saveAs) {
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    try {
      await chrome.downloads.download({
        url: it.url,
        filename: DOWNLOAD_DIR + '/' + it.host + '/' + it.name,
        conflictAction: 'uniquify',
        saveAs: saveAs
      });
    } catch (e) {
      console.warn('[框选开链接] 下载失败:', it.url, e);
    }

    if (i < items.length - 1) await sleep(GAP_MS);
  }
}

async function openAll(urls, baseIndex) {
  const ids = [];

  for (let i = 0; i < urls.length; i++) {
    const props = { url: urls[i], active: false };
    // 依次插到当前标签右边，保持原页面的相对顺序
    if (baseIndex !== null) props.index = baseIndex + 1 + i;

    try {
      const tab = await chrome.tabs.create(props);
      if (tab && tab.id != null) ids.push(tab.id);
    } catch (err) {
      // index 越界等情况：退化成追加到末尾
      try {
        const tab = await chrome.tabs.create({ url: urls[i], active: false });
        if (tab && tab.id != null) ids.push(tab.id);
      } catch (e) {
        console.warn('[框选开链接] 打开失败:', urls[i], e);
      }
    }

    if (i < urls.length - 1) await sleep(GAP_MS);
  }

  if (!GROUP || ids.length === 0) return;

  // 归组并折叠：标签条几乎看不出变化，前台绝不受打扰。
  // 任何一步不支持都直接跳过，不影响「已经打开」这个主结果。
  try {
    const groupId = await chrome.tabs.group({ tabIds: ids });
    await chrome.tabGroups.update(groupId, {
      title: '框选 ' + ids.length,
      color: 'blue',
      collapsed: true
    });
  } catch (err) {
    console.warn('[框选开链接] 自动分组失败（不影响已打开的标签）:', err);
  }
}
