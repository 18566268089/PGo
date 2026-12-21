# Android 多站原生播放 · 0.48.0

上版在跨域网页上请求自动起播。项目负责人真机反馈 EP、XV 都仍需再次点击，因此改为原生播放优先。下载和播放能力分开判定，沿用 [站点隔离](003-isolation.md) 及 [下载引擎边界](004-android-downloads.md)。本版只改 Android，Windows 同步版本。

## 决策

1. 页面向 Android 发送站点及编号。EP 保留详情状态核对。PH 用现有 Kotlin 解析器，EP 和 XV 使用已打包的 yt-dlp 提取器。只向播放器返回经本站 HTTPS 域校验的公开媒体候选。Media3 直接读取媒体流，播放不经过下载队列。
2. 直接 MP4 优先。若需要 HLS，由 Kotlin 检查清单、码率分支及独立音轨，拒绝直播、加密或越界请求。每次重定向和分片请求都复查来源。失效时丢弃缓存，尝试其他格式或重取地址。回退到嵌入页前关闭原生会话。PH 的下载与原生解析判定仍独立于新增站点。
3. 非隐私模式最多保留一个播放解析子进程，空闲 60 秒回收。按站点与编号最多缓存 12 条解析结果，每条有效 60 秒。预热不抓取首页列表中的视频。下载任务自有进程，不占用播放管道。隐私模式既不提前取流也不复用结果。
4. 预取与首播共用解析器，当前点击优先。竖屏预解析最多三条，仅下一条持有已准备的播放器。预取会使用流量和内存，可关闭“预加载下一部”。停用站点会使相关任务失效，网络变化清空预取及地址缓存。切换视频后按会话编号忽略旧回调。

## 可验证证据

- `research/multisite/download/runner_test.py` 用模拟 HTTPS 检查协议、解析和原下载行为。
- `research/multisite/download/resolver-jvm.ps1` 通过 Kotlin 与真实 Python 子进程验证复用、抢占、异常恢复和隔离，使用模拟网络及 Android 运行环境。
- `research/multisite/PortalSourceTest.kt` 验证 MP4、HLS 选源和请求限制。`research/multisite/portal.test.cjs --release` 使用打包页面和模拟原生桥检查交互。
- 真机首帧、设备解码能力、网络及站点返回的可用格式由[真机清单](../PGo-v0480-S9-Android-Checklist.md)单独验收。
