# PGo Windows 0.46.0 / Android 0.46.0

Windows 专用界面由 windows/desktop.js 和 desktop.css 组合共享控件。窗口按钮通过受限的原生操作控制 WebView2 宿主，可在系统设置中启用关闭到托盘。暂停下载会中断当前引擎任务并将它放回队首。恢复时能否续传取决于引擎和源站。

## 站点适配与浏览隔离（S1–S3）

Android 通过 Logo 打开站点选择器。shared/portal.js 保存各站首页位置、筛选和搜索推荐记录，切换时中止浏览请求并校验切换序号。PH 沿用备份顶层字段，其余来源使用 siteData。本机偏好 activeSite 和 enabledSites 不参与同步。详见 [隔离决策](design/adr/003-isolation.md)。

shared/modules.json 定义共享脚本顺序，bundle.ps1 与 tests.cjs 共用。Android 注册 ph、eporner 和 xv，-SiteTest 另注册离线样例。Windows 只注册 ph。shared/sites/ph.js 处理站内链接、视频、首页与搜索、分类、详情、封面和能力声明。ph-profiles.js 负责周榜与作者主页，ph-credits.js 区分上传者和出演者。界面通过注册表获取能力，网络请求沿用 platform.feed，显式附带 site=ph。Android Feed.address 与 Windows Api 兼容不带站点的旧请求，拒绝显式未知来源。收藏、历史、队列和关注使用 v2 格式。

## Android 离线异常测试（S6）

仅 `-SiteTest` 构建通过 bundle.ps1 注入 research/multisite/sample-site.js。沿用 sample 标识，使用合成数据与本地画布视频，支持个人资产恢复。同步快照排除本地测试来源。常规包包含 PH、EP 和 XV，不含测试来源。列表按站点与编号去重，区分空结果、无效记录、重复分页与请求失败。见 [S6 离线验证](design/PGo-v0400-S6-Offline.md)。

## Android EP、XV 功能补齐（0.46.0）

完整差异及真机清单见 [阶段任务书 S8](design/PGo-v0370-MultiSite-Plan.md#s8--epxv-与-ph-的-android-功能差异)。后面的章节记录各版本首次引入能力时的范围。

- 首页沿用各站的分页与换批逻辑。`shared/recommend.js` 的 `rankPortal` 在本机按本站兴趣重排，`relatedPortal` 在同站作品内匹配主题、发布者、出演者和标题词。标题只用于相似度。卡片上的精确屏蔽使用 `recV2.blocks.profiles` 保存站点、角色、主页和可用的账号 ID，保留原有按名称输入的规则。
- `shared/browse.js` 根据实际字段启用本地筛选。XV 搜索、分类的本地排序保留站点原顺序。`android/EpFeed.kt` 请求分类、出演者、画质字段，列表保留默认封面，详情允许返回分帧缩略图。
- `android/site-follows.js` 从本站已有署名和关注构建作者目录。用户点查找后才发送按钮显示的公开主页标识对应的搜索词。候选视频须有同角色且匹配 ID 或主页的署名。请求取消、切站或进入隐私模式后不接收迟到数据。
- `android/mobile.js` 的竖屏模式区分原生和嵌入播放。嵌入模式保留单个官方播放器，框外按钮和手势负责切换，原生播放控制与下载仍按站点能力限制。

构建后执行 `node research/multisite/portal.test.cjs --release` 和 `node research/multisite/discover-parity.test.cjs --release` 检查 Android 页面。模拟环境不验证官网数据覆盖率或音视频实播。

## Android EP 首页换批（0.45.1）

在 EP 首页下拉、点击刷新、再次点击底部「首页」或当前排序标签，都会从本轮已加载的最后一页继续。切换热门、高分、最新时从第 1 页开始新一轮。搜索和分类刷新仍保留原查询并返回第 1 页。

`shared/browse.js` 中的 `nextHomeBatch` 让 EP 首页换批、手动下一页和滚动加载共用分页与去重逻辑。已见视频按站点和区分大小写的视频编号记录，只放在当前首页的内存快照中。切站返回时随快照恢复。每次最多串行读取三页，跳过重复或被筛选完的页面。遇到错误保留原列表和页码，连续三页无新增时记住下次起点。EP 按接口返回的总页数停止，到底后可以主动从第 1 页重新浏览。诊断可查看「EP 换一批」、请求页码、已见和新增可见数量。

回归命令为 `node research/multisite/portal.test.cjs --release`，使用模拟列表和本地 Android 页面。覆盖缓存、连续刷新、切站恢复、重复页、筛选、滚动续页、失败重试和末页处理。

## Android 首页署名（0.45.0）

首页、分类、搜索和续页共用列表解析。点视频卡片的「发布」「频道」或「出演」一行查看完整署名并关注，点封面仍打开视频。卡片的「⋯ → 视频署名」也可进入。隐私模式隐藏署名和关注入口。诊断中仅报告含署名的视频数与总数。

- EP 沿用 [API v2](https://www.eporner.com/api/v2/) 的 `fields=pornstars`，保留每位出演者的 ID。仅在视频记录另有可核对的会员或频道链接时显示发布者。官方公开字段没有承诺提供上传账号，空白卡片可能较多。播放详情缺少可选字段时保留同一视频的列表署名。
- XV 在已有卡片内部匹配发布者链接，参考 [rodrigogs 的列表样本](https://github.com/rodrigogs/xvideos/blob/master/test/fixtures/listing-dashboard.html#L92-L98)。一张卡片对应多个视频、同一视频出现冲突账号、只有名字或仅标注出演者时不推断发布者。用户手动关联单独标明。识别过程不额外请求作者主页，不轮询官网动态。用户收藏、入队、开启历史或主动关注后，署名随对应记录保存。

用 `node research/multisite/portal.test.cjs --release` 验证生成的 Android 页面。48 张卡片为合成样本，不代表线上覆盖率。见 [分站关注范围](design/PGo-v04310-EP-XV-Follow-Feasibility.md)。

## Android 分站关注（0.44.0 · F0–F3）

共享层在 `shared/library.js` 校验每条关注所属站点、角色、ID 和主页地址。PH 继续兼容原记录。EP 与 XV 按站点和角色分组，有 ID 时按 ID 识别，缺少 ID 时要求主页路径完全一致。仅重新接纳旧隔离区中能通过校验的 XV 关注。备份和配对设备同步包括关注与手动关联，官网账号的订阅仍由用户在浏览器中管理。

Android 在 `android/site-follows.js` 展示关注、添加主页、出演者目录和作品。隐私模式隐藏关注并中止查询，锁屏关闭关注弹窗。切站保留播放器时仅在视频所属站点提供关注操作。

- EP 通过 `android/EpFeed.kt` 请求目录和视频的出演者字段。`shared/sites/eporner.js` 逐次查询候选作品，按出演者 ID 复核，合并同一视频并过滤已下架条目。遵循缓存有效期和限流等待时间。未标注出演者的视频可能缺失。会员和频道仅提供主页入口。
- XV 可粘贴主页，或在独立官网浏览页点击「关注」并回到应用确认。仅传递校验后的主页路径。用户可从播放页关联视频，或在关注菜单粘贴视频链接。手动关系只写入关注记录，解除后不会从队列或历史中恢复。自 0.45.0 起支持读取列表中的明确署名。

实现范围和验收方法见 [EP 与 XV 作者关注](design/PGo-v04310-EP-XV-Follow-Feasibility.md)。

## Android XV 自动列表（0.43.10）

切到 XV 后，android/XvFeed.kt 按页请求固定域名下的首页、热门、最新、搜索和分类 HTML。shared/sites/xv.js 在不挂载到页面的 template 内解析卡片，输出标准视频记录。发现页按 /c/ 链接动态提取分类，未识别结构时提示错误。列表 UI、翻页、收藏和队列复用共享模块，视频仍使用嵌入播放器。官网浏览保留为手动入口。未开启后台批量采集。连续下拉时，当前首页缓存仅在内存中记录本轮已展示的视频标识，换批和滚动续页均据此去重。首页首屏为 /，第 N 页（N ≥ 2）使用 /new/{N-1}。“最新”从 /new/1 开始，后续按编号递增。两个入口共用编号页，每次下拉按原排序向后检查，首页最多三页，其他排序最多两页。无新增、分页跳回首页或请求失败时保留原列表。

封面兼容旧版 /videos/thumbs 路径及新版 UUID 目录下的 xv_数字_t.jpg。优先采用卡片提供的具体帧地址，只有 THUMBNUM 模板时使用第 1 帧。前端和 Android 图片加载器均校验 HTTPS、CDN 域和路径。

分页编号参考 [首页样本](https://github.com/rodrigogs/xvideos/blob/master/test/fixtures/listing-dashboard.html#L440) 和 [下一页样本](https://github.com/rodrigogs/xvideos/blob/master/test/fixtures/listing-fresh.html#L77)。其他路径及页面标记参考 [rodrigogs/xvideos](https://github.com/rodrigogs/xvideos/blob/master/src/videos.ts)。仅用离线样本验证，实际站点兼容性未确认。依据 [XV 条款](https://info.xvideos.net/legal/tos/)，自动提取前需取得书面许可，项目尚未提供该许可。

## Android XV 官网浏览（0.42.0，历史方案）

Logo 菜单选择 XV 时，若没有正在播放的视频则在独立 WebView 打开官网首页。有播放器时保留小窗，先显示站内导航。列表路径参考 [rodrigogs/xvideos](https://github.com/rodrigogs/xvideos/blob/master/src/videos.ts)。PGo 只发送用户选择的页面类型、分类标识或关键词，由 android/XvBrowser.kt 构造受限 HTTPS 地址。官网负责列表渲染和翻页。浏览页无 PGo 消息桥，不提取网页数据，退出或切后台销毁视图。WebView 可能保留官网 Cookie 和站点存储。用户点击可识别的视频链接后仅将编号交给 PGo，第三方窗口与外站主导航被拦截。

## Android XV 链接播放（0.41.0）

Android 通过 shared/sites/xv.js 注册链接来源。首页只展示本地输入框，点击打开后由 shared/library.js 校验地址，提取编号并去掉标题和分享参数。shared/player.js 使用固定 HTTPS 嵌入地址，不查详情、提取媒体或请求列表。关闭来源时移除当前 XV 播放器。Android 进入后台后释放框架，前台手动重载。Windows 仅识别并隔离同步记录，不注册 XV 播放器。

## Android EP 官方播放器（S5）

bundle.ps1 仅在 Android 载入 shared/sites/eporner.js。android/EpFeed.kt 只构造官方 API 地址，拒绝自动重定向。详情返回的视频编号和嵌入地址必须匹配原条目，播放器使用官方 iframe，原页链接独立显示。EP 不进入原生解析和下载。前台同步与 android/EpRemovalJob.kt 共用最近成功时间，后台写入前校验本地版本。详见 [限制与验证](design/PGo-v0390-S5-Android.md)。

## Android 播放与下载（S4）

浏览站独立于播放条目。队列、详情、预加载与下载使用条目来源，观看进度按 uid 查找。android/Downloads.kt 按 site 与 id 匹配下载和重试，旧任务默认 PH。android/MediaPolicy.kt 仅允许 PH 原生解析，android/CheckedMediaDataSource.kt 在连接前检查每次跳转和分片，播放器封面复用 Covers。具体边界和待验收项见 [S4 记录](design/PGo-v0370-MultiSite-Plan.md)。

shared/library.js 负责离线校验、隔离与去重。视频按区分大小写的 site:siteId 合并，保留规范 URL。followingBySite 按来源保存关注。shared/collection.js 在首次读取旧数据后向独立的 collection-v2.bin（Android）或 collection-v2.dat（Windows）写入加密快照，保留原版文件。下载队列独立。shared/manage.js 读 v1/v2 备份，导出 v2，局域网走 POST /sync/v2，仅交换加密的 v2 数据，排除 prefs 和无效隔离项。

移动端验证可执行 ./build-both.ps1 -CheckOnly 检查版本和双端资源标记，再用 ./build-android.ps1 -KeepPrevious 保留旧版 APK。完整构建仍执行 ./build-both.ps1。

## 平台边界

shared/ 包含界面、列表解析、搜索、播放控制、收藏及下载队列视图。bundle.ps1 将同一套资源打包到 EXE 和 APK。shared/platform.js 提供 feed、read、save、downloads、cover 等接口。页面只提交受限查询参数，平台端决定实际访问地址。

原生消息请求为 {id,op,args}，结果为 {id,result}。取消请求后忽略过期响应。read 返回 revision 与 data，save 提交 revision 和 JSON 字符串 body。版本冲突返回 conflict。两端独立保存本地数据，可通过 shared/manage.js 与原生同步接口进行局域网同步。

使用 ./build-both.ps1 同时构建两个平台，检查版本与共享模块，运行 Windows WebView2 集成测试并校验 APK。

## 两端共用功能

shared/recommend.js 负责多来源推荐、内容筛选、换批及不感兴趣记录。换批按栏目和筛选条件保留最近 12 批视频编号，无法获取新内容时保留上一批。shared/watch.js 处理两端播放器上报的有效播放时间、观看比例和快速退出。只有开启观看历史且未开启隐私模式时才记录。推荐会将选中的主题、标签或作者作为查询参数发送给来源站点。

shared/credits.js 负责识别上传者，shared/covers.js 统一调度封面请求和失败重试。两端原生接口都支持大标签目录的流式解析与每页 120 项的分页。Windows 版使用 windows/TagDirectory.cs，安卓版使用 android/TagDirectory.kt。

## 打包输出

正式包和独立测试包统一输出到项目根目录的 `dist/`，构建脚本自动创建目录。Windows 产物为 `dist/PGo.exe` 和 `dist/PGo-Windows.zip`，Android 正式包为 `dist/PGo-v<版本号>.apk`。使用 `./build-android.ps1 -KeepPrevious` 保留历史正式包。

## Windows x64

使用 PowerShell 7 运行 ./build.ps1。依赖 .NET Framework 4.x 的 csc、Node.js。构建前运行前端测试，编译后运行 dist/PGo.exe --test。--integration-test 通过真实 WebView2 加载界面和模拟状态，检查首页、播放、作者、下载及设置交互，不访问远端。--edge 可单独使用兼容模式。

windows/DesktopWindow.cs 使用 WebView2 原生 COM。优先查找 EXE 同目录的 Microsoft WebView2Loader.dll，其次检测本机 OneDrive 安装目录。仅加载已核对 SHA-256 的 x64 1.0.3124.44 文件。未随包分发加载器。加载失败时使用 Edge 应用窗口。正式分发前需要接入官方 SDK 并打包经许可的加载器。

内嵌窗口直接载入 HTML，主文档通过 windows/Bridge.cs 调用原生服务。本地文件和在线播放均通过随机路径的回环服务传输。windows/OnlineVideo.cs 优先解析公开 MP4 并转发范围请求，windows/playback.js 使用内置视频控件播放。分段流会尝试用 yt-dlp 和 FFmpeg 通过管道转封装，需要本机安装这两个工具且来源有可合并播放的音视频格式。该模式可能无法跳转和续播。只有手动选择网页播放时才打开嵌入页。兼容模式保留原 HTTP 接口。DPAPI 数据文件沿用原路径与格式。WebView2 的网站会话独立于 Edge。下载仍使用 Windows 外部工具，关闭窗口后会继续执行当前队列。

## Android

安卓专用界面由 android/mobile.js 和 mobile.css 组装，底部导航包含首页、发现、关注和我的。播放详情按返回键收起到迷你栏，进入全屏切换横屏。双击播放暂停和长按临时二倍速仅用于可直接控制的本地视频。

android/MainActivity.kt 装载 APK 中的本地页面，用限定目标来源的 WebMessagePort 传递消息。android/Services.kt 只接受受限的官网查询，使用 Android Keystore、AES-GCM 与 AtomicFile 保存应用数据。支持全屏、系统文件选择及返回键。Covers.kt 负责受限的原生图片请求及内存缓存。在线播放优先使用 Media3 ExoPlayer，播放失败时由用户手动选择网页播放器。android/playback.js 仅传递视频编号、进度及画面位置，android/Playback.kt 在原生侧解析来源并用 TextureView 显示画面。独立音轨使用 MergingMediaSource 同步。进度随观看历史加密保存，隐私模式下不读取和更新。

android/Downloads.kt 通过 download 消息管理单任务前台服务、目录授权和离线播放。任务和已完成文件索引由 StateStore 加密保存在 downloads.bin，媒体文件本身不加密。应用重启后队列需手动继续。目录选择只影响新任务。android/MediaSource.kt 读取公开 mediaDefinitions，支持 MP4 条件续传及未加密的 HLS 分片续传，Hls.kt 解析多级清晰度列表和独立音频组，使用 MediaExtractor 和 MediaMuxer 转封装。不支持加密分片、字节范围分片和直播。

使用 PowerShell 7 运行 ./build-android.ps1。使用 JDK 21、Gradle 9.5、Android Gradle Plugin 9.3.1、Android SDK 36 和构建工具 36.0.0。默认离线使用本机已有的只读依赖缓存。可通过 -Sdk、-Gradle、-JavaHome 指定 SDK 目录、Gradle 执行文件和 JDK 目录。联网初始化依赖时加入 -Online。脚本先生成 WebView 页面，再检查 APK 入口、播放器类和页面资源，签名验证成功后替换旧版。默认使用本机调试密钥。最低 Android 8.0。
