# PGo 项目开发规范

## 版本号递增规范（强制）

每次完成功能开发或修复后，**必须**同步递增 Windows 与 Android 双端版本号，并确保通过 `build-both.ps1` 的版本一致性检查：

1. **新增功能、大型功能迭代、重要优化**：递增大版本号（Minor，例如 `0.16.0` → `0.17.0`；Android `versionCode` +100，如 `1600` → `1700`）。
2. **Bug 修复、小型迭代**：递增小版本号（Patch，例如 `0.16.0` → `0.16.1`；Android `versionCode` +1，如 `1600` → `1601`）。

### 需同步更新版本号的文件清单
- `build.gradle`（`versionCode` 与 `versionName`）
- `windows/Launcher.cs`（`AssemblyVersion`、`User-Agent` 及 `--test` 自检字符串）
- `windows/DesktopWindow.cs`（窗口标题）
- `windows/desktop.js`（侧边栏版本显示）
- `windows/Covers.cs`、`windows/WindowsDownloadEngine.cs`、`android/Services.kt`（`User-Agent`）
- `shared/index.html`（`<title>` 与侧边栏版本显示）
- `shared/settings.js`（`#hostInfo`）
- `shared/browse.js`（诊断报告版本号）
- `ARCHITECTURE.md`（顶部标题）

## 打包输出目录

Android 正式包和测试包默认只打 ARM64（`arm64-v8a`）。构建后检查 APK 的原生库架构，保留现有文件命名规则。

所有正式包和测试包统一输出到项目根目录的 `dist/`，包含 APK、EXE 和 ZIP。打包脚本使用 `bundle.ps1` 中的 `Get-PGoDistDirectory` 创建并获取该目录。验收、安装和交付均从此目录取包。

## 交互语言
- 与用户的所有回复、提问、步骤清单均使用中文。
