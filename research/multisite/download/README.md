# S0.4 Android 下载探针

仅供开发机和受控真机使用。包名 app.pgo.s0download，独立调试签名。清单允许 HTTP 以运行回环测试，不得并入正式包。程序不接受外部 URL。测试来源是项目自带的 windows/test-clip.mp4，在末尾添加 1 MiB 的 MP4 free 区块，使传输持续足够长。模拟主清单只包含两个声明的分辨率。

## 复现

1. 在项目根目录用 PowerShell 7 运行 `./research/multisite/download/build-probe.ps1`。沿用本机 Android SDK 36、JDK 21 和 Gradle 9.5 缓存。首次需要联网下载 [Maven AAR](https://central.sonatype.com/artifact/io.github.junkfood02.youtubedl-android/library/0.18.1)，脚本校验固定 SHA-256。仅提取 arm64 Python 和打包的 yt-dlp，不带 FFmpeg、QuickJS 或自动更新。
2. 仅在获准测试的单台设备执行。检查 `adb shell pm path app.pgo.s0download` 无结果，若已有同名包立即停止。用 `adb install dist/PGo-S0.4-download.apk` 全新安装，禁止覆盖式安装。
3. 运行 `adb shell am start -W -n app.pgo.s0download/.Probe`。前台服务执行验证，前台续传核验完成后 Activity 尝试退到后台进行第二次下载。若退后台 15 秒仍无结果，重新执行 am start 唤回现有 singleTask，记录是否恢复。按进程号过滤 `adb logcat -d --pid=<PID> -s PGoS04:I`，观察至 PASS 或 FAIL。应用启动一次后不重复启动，避免复用文件。
4. 核对 interrupted_bytes 在 range_offsets 中出现，equal 为 True，played_ms 大于 0。清晰度测试单独核对 synthetic_height，区分 foreground_verified、静音播放进度和第二轮传输。若出现 foreground again，PASS 不能单独证明纯后台成功。记录安装包字节数、应用主进程 PSS 和 yt-dlp 子进程 RSS，三者口径不同。
5. 本轮新装成功后，无论成败，执行 `adb uninstall app.pgo.s0download`，用 pm path 复查测试包消失、app.pgo.mobile 仍在。

## 范围

回环服务限制在 127.0.0.1 的随机端口。单个 Python 进程内用进度回调取消首次下载，释放文件后用新的 YoutubeDL 实例续传。范围不含 PGo 下载按钮、整机重启、持续锁屏或公网带宽测试。测试 APK 使用独立运行时，正式版不引入任何新依赖。
