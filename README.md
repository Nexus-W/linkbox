# Linkbox

> 在任意网页上拖一个框，框内所有链接一次性在**后台**打开。当前页面不失焦、不跳转。

![框选](docs/drag.png)

## 为什么有这个

[Linkclump](https://github.com/benblack86/linkclump) 是这个手势的开创者，10 万用户、MIT、561 star。但它是 Manifest V2：

| 时间 | 事件 |
|---|---|
| 2024-04 | 作者归档仓库，未做 MV3 迁移 |
| 2025-07-24 | Chrome 138 起全线禁用 MV2，无法重新启用 |
| 2026-08-31 | 商店移除所有剩余 MV2 扩展 |

Linkbox 只做一件小事：把这个手势用 MV3 / 用户脚本重新实现一遍，代码短到**两分钟能读完**。这也是它唯一的主张——一个会读取你所有网页的扩展，你至少应该能把它读完。

## 特性

- 拖框内所有 `<a>` 链接，一次打开
- **图片 / 视频批量下载**：`<img>`（含 `srcset` / `<picture>` / `data-src` 懒加载 / 外层 `<a>` 指向的大图）、CSS 背景图、`<video>/<source>` 直链、指向媒体文件的链接
- 面板按内容类型分「链接 / 图片 / 视频」标签，按需切换；同一框里的媒体默认全选
- **拖到视口上/下边缘自动滚动**，长页面不用分段框选
- **打开前弹出选择面板**：链接按样式自动分组，默认只勾选「主链接」那一组，其余可逐组开关或逐条勾选
- **后台打开**（`active: false`），当前页面保持前台
- URL 规范化去重，忽略 `#hash`；过滤 `javascript:` / `mailto:` / `tel:` / 纯 `#` / 隐藏元素
- 下载默认存到 `下载/linkbox/<站点名>/`，同名自动加后缀；面板上有「逐个另存为」开关（默认关）
- 扩展版额外：打开后自动归入**折叠的标签组**；下载走 `chrome.downloads`，会带上登录 cookie
- 零依赖；两个入口由 `src/` 拼接生成，见「开发」

## 安装

### 方式一：用户脚本（Tampermonkey）

1. 安装 [Tampermonkey](https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd)
   Edge / Chrome **138+** 必须再开两个开关，否则脚本装了也不跑、且不报错：
   - `edge://extensions` → 右上角 **开发人员模式**
   - 同一页 → Tampermonkey **详细信息** → **「允许用户脚本」**
2. 打开 [`linkbox.user.js`](./linkbox.user.js) 的 raw 地址，Tampermonkey 会弹安装页

> 走 raw URL 而不是本地文件：`.user.js` 在本地磁盘是 `file://`，Tampermonkey 默认无权读取，拖进浏览器不会有任何反应。这也是加 `@updateURL` 的原因——以后更新只需在 Tampermonkey 里点「检查更新」。

### 方式二：扩展（免商店）

1. 下载本仓库（`Code` → `Download ZIP`，或 `git clone`）
2. 打开 `edge://extensions`，开启左下角 **开发人员模式**
3. 点 **「加载解压缩的扩展」**，选择 `edge-extension` 文件夹（是**文件夹**，不是里面的文件）
4. 已打开的网页需要刷新一次

## 使用

**按住 `Shift` 拖一个矩形** → 松手 → 在面板里确认要开哪些 → 后台打开。

拖到视口**上边缘**或**下边缘**时页面会自动滚动，越靠边滚得越快，长列表可以一次框完。滚动时选区固定在页面上，不会错位。

`Esc` 取消。图标点开有同样的三行说明。

![选择面板](docs/confirm.png)

### 链接 / 图片 / 视频 三个标签

面板顶部的标签只在框里存在该类内容时出现：

| 标签 | 采集内容 | 主按钮 |
|---|---|---|
| 链接 N | `<a>`，按样式分组 | 打开（后台标签页） |
| 图片 N | `<img>` / 背景图，缩略图网格 | 下载 |
| 视频 N | `<video>` / `<source>` / 指向媒体文件的链接 | 下载 |

媒体标签下方有 **「逐个另存为」** 开关，默认关闭——文件自动存到 `下载/linkbox/<站点名>/`，同名自动加 `(1)(2)` 后缀。打开后每个文件弹一次系统保存对话框，适合少量精挑，批量时文件多了会点到手软。

> 只有「有直链」的资源能下。`<video src="blob:...">` 这类流媒体（B 站、YouTube 等）在 DOM 里没有文件地址：脚本仍会把它列成灰显的「视频 N（无法下载）」标签，点进去能看具体原因（blob: / HLS），但不会提供下载。

### 为什么要分组

列表页里同一行常常挂了好几个链接。以 GitHub 仓库列表为例：每行的仓库名指向 `/user/repo`，
右侧的更新时间指向 `/user/repo/commits` —— **URL 完全不同，按 URL 去重救不了**。
框 5 行会得到 6 个链接，多出来的那个正是你不想要的。

面板按「字号 + 颜色 + 是否加粗」把链接分组，并**默认只勾选字号最大的那一组**（通常就是标题 / 主链接）。
上面那个例子会分成 `4 个 · 17px` 和 `4 个 · 11px` 两组，默认只勾前者，一次「打开」就是你要的那几个。
分错了就点组名整组切换，或展开逐条勾选。

选样式而不是选 URL 结构，是因为「标题 + 作者名」这类页面上两者的 URL 可能一模一样，
但字号和颜色一定不同 —— 那是排版本身留下的信号，比猜 URL 规律可靠。

> 分组只决定「默认勾哪些」，不会隐藏任何链接。所有候选都在面板里列出来，随时能改。

触发键写死在源码顶部（`const TRIGGER = 'shiftKey'`），可以改成 `'altKey'` 或 `'ctrlKey'`。默认用 Shift 是因为 Windows 上按 Alt 会抢浏览器菜单焦点，Ctrl 又和「新标签打开」抢手势。

## 权限说明

| 权限 | 为什么需要 |
|---|---|
| `host_permissions: <all_urls>` | 内容脚本必须在任意页面运行，才能「框选任意页面」。仅读取当页 DOM 用于计算链接位置，**不联网、不上报、无远程代码** |
| `tabGroups`（仅扩展版） | 打开后自动归组并折叠，让标签条不被撑爆 |
| `downloads`（仅扩展版） | 批量把媒体保存到下载目录；由浏览器发请求，会带上当前登录 cookie |
| `GM_download` + `@connect *`（仅用户脚本版） | 用户脚本的下载能力；跨域下载需要 `@connect` 放行所有域名 |

除此之外没有任何权限：**没有** `tabs` / `history` / `cookies` / `webRequest` / `bookmarks` / `storage`。用户脚本版的等价能力由 Tampermonkey 代理，脚本只调用 `GM_openInTab` / `GM_download`。

## 已知限制

这些是原理限制，不是待修的 bug：

- **跨域 iframe 里的链接和图片读不到**。内容脚本只在顶层帧运行（`@noframes` / `all_frames: false`），要支持得做帧间通信并同步坐标，工程量翻倍。
- **虚拟滚动列表只能抓到已渲染的节点**。框里看着 500 条、DOM 里只有 20 个 `<a>` 时，只能拿到那 20 个。自动滚动会让懒加载把更多节点渲染出来，但滚得太快时仍可能漏。
- **`blob:` / MSE 流媒体下不了**。`<video src="blob:...">` 是分片喂进去的，DOM 里没有文件地址；HLS（m3u8 + 多个 `.ts` 分片）要抓列表、解密、合并、转封装，不在本脚本范围内。面板会显示跳过了几个。
- **只自动竖向滚动**。横向滚动的宽表格需要先横向滚到位再框。
- **PDF 阅读器、`edge://` 页面无法注入**。

## 目录结构

```
src/                      共用源码（改这里）
  core.js                 全部逻辑：框选、采集、面板、下载编排
  shim-userscript.js      用户脚本适配：GM_openInTab / GM_download
  shim-extension.js       扩展适配：chrome.runtime 消息
  head-userscript.txt     用户脚本元数据头
  head-extension.txt      扩展头注释
linkbox.user.js           产物：用户脚本（Tampermonkey）
edge-extension/           MV3 扩展
  manifest.json
  background.js           service worker：chrome.tabs.create + 标签分组 + chrome.downloads
  content.js              产物：框选、链接/媒体采集、选择面板
  help.html               工具栏弹窗说明
  icons/                  16 / 32 / 48 / 128 / 512
tools/
  build.py                把 src/ 拼成两个入口
  make_icons.py           图标生成（PIL，4 倍超采样后 LANCZOS 缩放）
  test-userscript.html    用户脚本测试，29 项断言
  test-extension.html     扩展内容脚本测试，29 项断言
  shot-page.html          README 截图用页面
  setup_repo.py           把占位符替换成你的 GitHub 用户名
docs/                     README 截图
```

## 开发

改代码只改 `src/`，然后重新生成两个入口：

```bash
python tools/build.py
```

无其他依赖，纯字符串拼接。改完重新加载扩展或刷新脚本即可生效。

**跑测试**：双击 `tools/test-userscript.html` 或 `tools/test-extension.html`，页面底部会列出 PASS / FAIL。

命令行（无头浏览器）：

```bash
msedge --headless=new --disable-gpu --virtual-time-budget=8000 --dump-dom \
  "file:///path/to/tools/test-userscript.html"
```

测试覆盖：去重、`javascript:` / `mailto:` / `#` / `display:none` 过滤、矩形命中、`active:false`、2px 误触、遮罩清理、`user-select` 还原、「点取消一个都不开 / 点打开才开」，以及媒体标签、大图优先、`逐个另存为` 开关、自动滚动。

**重新生成图标**：

```bash
python tools/make_icons.py
```

## 和 Linkclump 的关系

不是 fork，代码独立重写，没有复用它的源码。唯一借鉴的是思路：用矩形与链接包围盒判相交。

原版用 `offsetLeft` 逐层累加算坐标再手动减滚动——这套算法在带 `transform` 的现代页面上会算错，而且它的滚动修正是 `parent.scrollleft`（属性名错拼），从来没生效过。这里改用 `getBoundingClientRect()`，与 `clientX/clientY` 天然同一坐标系，不需要任何换算。

## License

[MIT](./LICENSE)

---

## English

**Linkbox** — drag a rectangle on any page, every link inside opens in background tabs. The current page keeps focus.

Linkclump popularized this gesture but is Manifest V2, disabled across Chromium since July 2025. Linkbox reimplements it in ~250 lines with zero dependencies, so you can actually read the code before letting it touch every page you visit.

**Install (userscript):** install Tampermonkey, open the raw `linkbox.user.js` URL.
**Install (extension):** download the repo → `edge://extensions` → enable Developer mode → "Load unpacked" → select `edge-extension`.

**Use:** hold `Shift`, drag a box, confirm. `Esc` cancels.

**Permissions:** `host_permissions: <all_urls>` is required because the content script must run on any page to let you select links there. No network requests, no telemetry, no remote code. `tabGroups` (extension only) is used to collapse the opened tabs into one group.

**Known limits:** no cross-origin iframe support, virtualized lists only expose rendered nodes, no auto-scroll at viewport edges.
