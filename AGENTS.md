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

## 自动提交推送与发版规范（强制）

每次完成功能开发或修复并通过双端构建与测试后，**自动完成提交、推送与 GitHub Release 发版**（除非用户明确要求仅本地测试）。为兼容终端审批的「始终允许（前缀匹配）」，以下每一步必须拆分为**单条直接调用、不含变量赋值或分号拼接**的固定前缀命令：

1. 使用 `D:\workspace\GitForWindow\cmd\git.exe` 分别执行 `add`、`commit` 与 `-c http.sslBackend=schannel push origin main`。
2. 先将本次变更说明写入 `dist\release-notes.txt`，再执行 `powershell -NoProfile -ExecutionPolicy Bypass -File .\release.ps1 -SkipBuild -NotesFile dist\release-notes.txt`（脚本会自动发现本机 `gh.exe` 并上传 `dist/` 下的 APK、EXE、ZIP、`SHA256SUMS.txt` 与 `latest.json`）。

## 交互语言
- 与用户的所有回复、提问、步骤清单均使用中文。
