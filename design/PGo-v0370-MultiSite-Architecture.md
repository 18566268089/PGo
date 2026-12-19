# PGo v0.37.0 多源视频门户技术架构文档（Logo 切换 · 站点独立版）

> **目标**：将 PGo 升级为**多站点独立门户**。用户通过**点击左上角 PGo Logo** 快速切换站点（首版 **Pornhub `ph` + Eporner `eporner` 官方播放器**，XVideos 暂缓）。切换后，每个站点的首页、为你推荐、分类/标签、作者/频道与搜索结果**完全独立展示，不混排、不互相污染**；同时收藏夹、观看历史、下载与局域网同步保持统一跨站管理。

---

## 1. 核心设计原则

1. **点击 Logo 一键切站，零 UI 膨胀**：
   - 不在首页顶部或侧边栏额外堆砌站点 Tab 栏；
   - **Android 移动端**：点击顶栏左上角 `▶ PGo · PH ▾` Logo，弹出底部站点切换卡片（展示已启用来源、已验证能力和最近检测状态，点击即切）；
   - **Windows 桌面端**：点击侧栏顶部 `▶ PGo · PH ▾` Logo，弹出悬浮站点切换菜单（支持快捷键 `Ctrl+Shift+S` 唤起）。
2. **各站点浏览空间完全独立**：
   - 每个站点维护独立的首页缓存（`savedHomes[site]`）、分类与标签体系、搜索历史/结果、作者主页与推荐上下文；
   - 切换站点时，进入目标站点的独立首页，卡片无需贴杂乱的跨站角标，保持最纯净的视觉体验。
3. **跨站个人资产统一管理 + 旧数据迁移**：
   - 收藏夹、观看历史、断点续播、播放队列、下载管理、局域网自动同步**统一跨站保存**；
   - 缺少来源时依受信链接识别，仅确认符合旧 PH 格式后按 PH 迁移；从收藏夹或历史点开其他站点的视频时，自动按条目来源选择可用播放器。
4. **安全白名单不降级**：
   - 双端原生层（`Services.kt`、`MediaSource.kt`、`Launcher.cs`、`Covers.cs`）坚持显式域名白名单校验，杜绝 SSRF 和任意外链跳转。

---

## 2. 统一数据模型升级

### 2.1 `VideoItem`（归一化视频对象）
```json
{
  "uid": "eporner:abc123XYZ",
  "site": "eporner",
  "siteId": "abc123XYZ",
  "page": "https://www.eporner.com/video-abc123XYZ/example-title/",
  "title": "Example Video",
  "thumb": "https://static-eu-cdn.eporner.com/thumbs/...",
  "duration": "18:42",
  "views": 124500,
  "quality": null,
  "author": null,
  "raw": { "...": "站点原始字段" }
}
```
- **S2 标识**：通过站点适配器验证规范链接和编号后构造 `uid = site + ":" + siteId`，保留 page 用于回链。编号按原样保留大小写，跨时间稳定性需复测。作者与关注记录带来源，关注键、已看键和关注更新键按站区分。D1 已确认各站独立关注列表，切站查看。旧关注归 PH。
- **迁移**：缺少来源时只识别受信链接。字段冲突或未知来源的记录隔离保留，禁止联网。先备份再幂等迁移，保留旧 PH 进度。原始响应仅用于运行时，持久化字段由 pack 明确选取。旧端无法无损合并时暂停同步并提示升级。

### 2.2 站点偏好

- activeSite 为本机上次浏览来源。enabledSites 只接受已开放且验证通过的站点，首次启动保持 PH。首次进入加载首页，同一会话切回恢复该站首页和滚动位置。停用保留个人数据并停止新请求，至少保留一站。详见 [隔离决策](adr/003-isolation.md)。

## 3. 接入能力与限制（S0 修订）

以 [S0 实测报告](PGo-v0370-S0-Feasibility.md) 为证据。原设计稿为布局参考，站点、画质、测速和下载文案依实际能力呈现。

| 能力 | PH | EP | XV |
|---|---|---|---|
| 浏览 | 保留现有实现 | API v2 小样本通过 | 等待书面授权或官方分发渠道 |
| 播放 | 保留原生路径 | 仅官方嵌入播放器，实际播放见报告 | 暂不开放 |
| 下载 | 保留原有任务 | 禁用，含批量、队列和快捷入口 | 暂不开放 |
| 关注、连刷与进度 | 现有能力回归 | 未验证不展示 | 未验证 |
| Logo | PH | EP，不承诺 4K | XV 仅作规划 |

### 3.1 EP

按 [官方 API v2](https://www.eporner.com/api/v2/) 使用 video/search、video/id、categories、pornstars 和 oembed。周榜、最新、高评分分别使用 top-weekly、latest、top-rated。缺少相关度排序时显示实际排序。keywords 与出演者目录不能直接代表上传者。按 total_pages 判断是否继续。

只从验证过的编号构建官方 embed 地址，展示显著的详情回链。外部框架不得使用本地原生桥，不向其注入脚本或覆盖控件。播放器不可用时显示原因和允许的官方入口。不得解析媒体直链或下载、缓存视频文件。按 [官方使用条件](https://www.eporner.com/api/v2/) 每日至少一次处理移除清单，首次增量请求传 since，后续使用 after 和 next，成功应用整页后保存游标。移除受影响的展示、推荐和缓存，防止旧备份重新引入。首次全量核验、离线失效策略和客户端长期未启动时如何达标需在发布前确认。

### 3.2 XV

[站点条款](https://info.xvideos.net/legal/tos/) 对自动提取要求明确书面授权。0.41.0 按负责人要求在 Android 主包开放手动链接嵌入验证。取得授权或确认其他许可渠道前，不启用主动探测、网页抓取、自动列表和下载。S6.4 独立验证包已由负责人确认单条 XV 视频可在 Android WebView 内嵌播放，未验证列表接口或正式接入授权。

## 4. 系统分层与状态隔离

```mermaid
flowchart TB
    LOGO["点击左上角 PGo Logo\n弹出站点切换器 (PH / Eporner)"]
    CTX["SiteContext (shared/sites.js)\n维护 activeSite 与各站独立缓存 savedHomes[site]"]
    UI["独立站点视图\n首页 · 为你推荐 · 分类标签 · 搜索 · 作者主页 · 竖屏/沉浸连刷"]
    ASSETS["跨站统一本地资产\n收藏夹 · 观看历史 · 播放队列 · 下载管理 · 局域网同步"]
    NATIVE["双端原生层 (按 site 分发 + 严格域名白名单)\nAndroid: Services.kt / MediaSource.kt / Playback.kt\nWindows: Launcher.cs / Covers.cs / OnlineVideo.cs"]

    LOGO --> CTX
    CTX --> UI
    UI --> NATIVE
    ASSETS --> NATIVE
```

### 4.1 站点切换时的状态隔离流程（`switchSite(nextSite)`）
1. 将当前站点的首页快照存入 `savedHomes[activeSite]`；
2. 仅终止旧站浏览请求并递增切换序号，异步回写同时校验站点与序号，保留已有下载任务，退出多选模式与竖屏/沉浸模式；
3. 更新 `activeSite = nextSite`，持久化到 `prefs.activeSite`；
4. 更新左上角 Logo 旁的站点徽标（`PH` / `EP`）与顶部/发现页菜单适配；
5. 若 `savedHomes[nextSite]` 已有缓存则秒级恢复该站点界面，否则立即请求目标站点首页！

---

## 5. 模块与验证

- 共享层新增站点注册表、独立适配器和上下文，更新 bundle.ps1 与 tests.cjs 加载顺序。适配器提供 matchUrl、normalize、getHome、search、getDetail、getCapabilities，分类、作者、播放和下载按能力开放。
- data、profiles、credits、discovery 处理来源差异。browse、warm、recommend 按站隔离异步结果、兴趣输入和负反馈。collection、manage、settings 负责迁移、同步和设备偏好。
- player、downloads 及双端 playback.js 按条目来源分发。Android 涉及 mobile.js、mobile.css、Services.kt、Covers.kt、MainActivity.kt、MediaSource.kt、Playback.kt、Downloads.kt。Windows 涉及 desktop.js、desktop.css、Launcher.cs、Covers.cs、DesktopWindow.cs、OnlineVideo.cs、Downloads.cs、QueueStore.cs、WindowsDownloadEngine.cs。原生层按用途校验地址和重定向，禁止跨站回退。
- 依 [任务书](PGo-v0370-MultiSite-Plan.md) 分阶段实施，优先完成 Android 真机验证与集成，Windows [基线阻塞](PGo-v0370-S0-Baseline.md) 移至 W1。独立测试包不计入正式发版验收。

