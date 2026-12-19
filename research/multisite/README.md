# S0 隔离验证

在仓库根目录用 Node 运行 `node research/multisite/legacy.test.cjs`。样本均为合成数据，下载队列样本只供后续兼容性测试。

用 PowerShell 7 运行 `./research/multisite/eporner/probe.ps1`，匿名访问 EP 官方 API 和两个 HEAD 地址，向标准输出写入结构与计数。复测时另存新文件，避免覆盖首轮。输出出现 error 时逐项检查。此脚本不会点击播放。

Android 探针由独立临时 Gradle 工程编译，使用项目 settings.gradle、AGP 9.3.1、SDK 36、minSdk 26、targetSdk 35 和 app.pgo.s0check 包名。将 android/Probe.java 放入 src/main/java，清单仅申请 INTERNET，禁用备份、明文流量，声明导出的 .Probe。独立调试签名，勿覆盖已安装的同名包。经授权运行后仅查看该进程 PGoS0Check 事件，手动确认播放，卸载测试包并复核。禁止将探针装入正式应用。

见 [基线](../../design/PGo-v0370-S0-Baseline.md) 和 [可行性报告](../../design/PGo-v0370-S0-Feasibility.md)。报告目录包含两轮 API 统计及筛选后的构建日志，不含视频、个人备份或签名材料。
