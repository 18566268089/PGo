# S0 基线 · 2026-12-18

基线提交 `e23c72776eb2d1b7820c0d67452c2acea9409a46`，Windows 0.36.1.0，Android 0.36.1（3601）。使用源文件副本、独立目录及测试签名。原应用、个人备份和正式签名未用于实验。

| 检查 | 结果 | 证据 |
|---|---|---|
| 双端版本和打包标记 | 通过 | `build-both.ps1:3-13`，进入 Windows 构建 |
| Node v24.19.0 三组测试 | 通过 | [原版输出](../research/multisite/reports/baseline.txt) |
| Windows 编译、自检 | 通过 | `build.ps1:17-22` 之后生成 EXE 与 ZIP |
| 原版 WebView2 集成 | **失败，退出码 7** | `build-both.ps1:16`、`windows/Launcher.cs:217`。独立缓存重跑仍为 7 |
| Android 独立构建 | 通过 | [签名与包信息](../research/multisite/reports/android.txt)，SDK 36，APK v2/v3 签名通过。首次临时目录默认 SDK 缺少 android-36，显式指定原项目配置使用的 SDK 后成功 |
| 临时副本对照 | 通过 | [双端构建输出](../research/multisite/reports/temporary-build.txt)。这项结果仅适用于实验副本 |

## Windows 基线阻塞

`windows/DesktopWindow.cs:43-55,123` 只接受指定 SHA-256 的 WebView2Loader.dll。程序目录无该文件，本机 OneDrive 26.228.1122.0003 的 DLL 由 Microsoft Corporation 有效签名，但哈希不同。

| 来源 | SHA-256 |
|---|---|
| 源码固定值 | `CA0C39FD59FDEB1A77897245262FEF4BCC355AA7969B4272DCE8B8B7A72E8DF5` |
| 本机签名文件 | `585F89C90887782E28730F4E8A282A8726ED4722438ED62BF53EF12E4189E968` |

原值下的诊断只记录到 failed，未进入环境回调。临时副本保留哈希校验，替换为已验签文件的哈希并增加错误日志后，原集成用例通过。建议单独处理加载器分发与版本固定，使用可核验的依赖，避免依赖 OneDrive 更新节奏。验收要求为正式源文件在干净环境通过双端构建。S0 没有修改正式加载器。

## 复现与旧数据

在包含项目工具配置的隔离副本运行 `node tests.cjs`、`node recommend.test.cjs`、`node manage.test.cjs`、`./build-both.ps1`。隔离目录离开原相邻工具目录时设置 PGO_GRADLE、PGO_ANDROID_SDK 及 GRADLE_RO_DEP_CACHE。若 Windows 中断，可用 `./build-android.ps1` 单测 Android。以上构建脚本会替换所在目录的产物。

在仓库根运行 `node research/multisite/legacy.test.cjs` 已通过。使用 [合成旧版快照](../research/multisite/samples/legacy.json)，调用现有 pack/unpack，核对一个收藏、一个历史、一个队列条目的链接、标题、时间、7000 ms 位置和观看统计。另含关注与搜索各一项，尚未验证全量恢复。[下载样本](../research/multisite/samples/downloads.json) 各端一项，为逻辑结构示例，不能直接写入真实存储。Windows 加密队列见 `windows/QueueStore.cs:10-39`，Android 见 `android/Downloads.kt:40-51,112`。未执行真实用户数据迁移、跨端合并及回退。
