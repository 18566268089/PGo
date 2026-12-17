# PGo Windows 0.28.0 / Android 0.28.0

Windows 专用界面由 windows/desktop.js 和 desktop.css 组合共享控件。窗口按钮通过受限的原生操作控制 WebView2 宿主，可在系统设置中启用关闭到托盘。暂停下载会中断当前引擎任务并将它放回队首。恢复时能否续传取决于引擎和源站。

## 平台边界

shared/ 包含界面、列表解析、搜索、播放控制、收藏及下载队列视图。bundle.ps1 将同一套资源打包到 EXE 和 APK。shared/platform.js 提供 feed、read、save、downloads、cover 等接口。页面只提交受限查询参数，平台端决定实际访问地址。

原生消息请求为 {id,op,args}，结果为 {id,result}。取消请求后忽略过期响应。read 返回 revision 与 data，save 提交 revision 和 JSON 字符串 body。版本冲突返回 conflict。两端独立保存数据，不进行设备间同步。

使用 ./build-both.ps1 同时构建两个平台，检查版本与共享模块，运行 Windows WebView2 集成测试并校验 APK。

## 两端共用功能

shared/recommend.js 负责多来源推荐、内容筛选、换批及不感兴趣记录。换批按栏目和筛选条件保留最近 12 批视频编号，无法获取新内容时保留上一批。shared/watch.js 处理两端播放器上报的有效播放时间、观看比例和快速退出。只有开启观看历史且未开启隐私模式时才记录。推荐会将选中的主题、标签或作者作为查询参数发送给来源站点。

shared/credits.js 负责识别上传者，shared/covers.js 统一调度封面请求和失败重试。两端原生接口都支持大标签目录的流式解析与每页 120 项的分页。Windows 版使用 windows/TagDirectory.cs，安卓版使用 android/TagDirectory.kt。

## Windows x64

使用 PowerShell 7 运行 ./build.ps1。依赖 .NET Framework 4.x 的 csc、Node.js。构建前运行前端测试，编译后运行 PGo.exe --test。--integration-test 通过真实 WebView2 加载界面和模拟状态，检查首页、播放、作者、下载及设置交互，不访问远端。--edge 可单独使用兼容模式。

windows/DesktopWindow.cs 使用 WebView2 原生 COM。优先查找 EXE 同目录的 Microsoft WebView2Loader.dll，其次检测本机 OneDrive 安装目录。仅加载已核对 SHA-256 的 x64 1.0.3124.44 文件。未随包分发加载器。加载失败时使用 Edge 应用窗口。正式分发前需要接入官方 SDK 并打包经许可的加载器。

内嵌窗口直接载入 HTML，主文档通过 windows/Bridge.cs 调用原生服务。本地文件和在线播放均通过随机路径的回环服务传输。windows/OnlineVideo.cs 优先解析公开 MP4 并转发范围请求，windows/playback.js 使用内置视频控件播放。分段流会尝试用 yt-dlp 和 FFmpeg 通过管道转封装，需要本机安装这两个工具且来源有可合并播放的音视频格式。该模式可能无法跳转和续播。只有手动选择网页播放时才打开嵌入页。兼容模式保留原 HTTP 接口。DPAPI 数据文件沿用原路径与格式。WebView2 的网站会话独立于 Edge。下载仍使用 Windows 外部工具，关闭窗口后会继续执行当前队列。

## Android

安卓专用界面由 android/mobile.js 和 mobile.css 组装，底部导航包含首页、发现、关注和我的。播放详情按返回键收起到迷你栏，进入全屏切换横屏。双击播放暂停和长按临时二倍速仅用于可直接控制的本地视频。

android/MainActivity.kt 装载 APK 中的本地页面，用限定目标来源的 WebMessagePort 传递消息。android/Services.kt 只接受受限的官网查询，使用 Android Keystore、AES-GCM 与 AtomicFile 保存应用数据。支持全屏、系统文件选择及返回键。Covers.kt 负责受限的原生图片请求及内存缓存。在线播放优先使用 Media3 ExoPlayer，播放失败时由用户手动选择网页播放器。android/playback.js 仅传递视频编号、进度及画面位置，android/Playback.kt 在原生侧解析来源并用 TextureView 显示画面。独立音轨使用 MergingMediaSource 同步。进度随观看历史加密保存，隐私模式下不读取和更新。

android/Downloads.kt 通过 download 消息管理单任务前台服务、目录授权和离线播放。任务和已完成文件索引由 StateStore 加密保存在 downloads.bin，媒体文件本身不加密。应用重启后队列需手动继续。目录选择只影响新任务。android/MediaSource.kt 读取公开 mediaDefinitions，支持 MP4 条件续传及未加密的 HLS 分片续传，Hls.kt 解析多级清晰度列表和独立音频组，使用 MediaExtractor 和 MediaMuxer 转封装。不支持加密分片、字节范围分片和直播。

使用 PowerShell 7 运行 ./build-android.ps1。使用 JDK 21、Gradle 9.5、Android Gradle Plugin 9.3.1、Android SDK 36 和构建工具 36.0.0。默认离线使用本机已有的只读依赖缓存。可通过 -Sdk、-Gradle、-JavaHome 指定 SDK 目录、Gradle 执行文件和 JDK 目录。联网初始化依赖时加入 -Online。脚本先生成 WebView 页面，再检查 APK 入口、播放器类和页面资源，签名验证成功后替换旧版。默认使用本机调试密钥。最低 Android 8.0。
