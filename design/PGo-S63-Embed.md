# S6.3 · 本地跨来源嵌入验证

负责人确认暂时没有官方代码，本轮只验证本地嵌入能力。没有访问 XV 视频、推算播放器地址或修改 PGo 主应用。当前 [XV 条款](https://info.xvideos.net/legal/tos/) 限制未经书面授权的自动访问和提取。本轮未取得适用于第三方应用的官方嵌入说明，真实接入仍待核实。

## 证据与复现

在项目根目录执行 `node research/multisite/s63/verify.cjs`。测试从 shared/player.js 提取 webPlayer 函数并模拟站点注册表。Node 仅监听本机回环地址。父子页面端口不同，父页不能读子页面 DOM。测试程序使用浏览器调试通道核对播放计时与帧数，子页另发带来源校验的状态消息。真实第三方播放器不一定提供这种消息。

六秒无声 VP8/WebM 由本机 Chrome 生成。模拟点击播放，检查播放时间超过 2 秒且处理视频帧超过 10 帧，暂停 350 毫秒后复核时间，恢复后检查视频继续推进。拒绝用例由子页面返回 `Content-Security-Policy: frame-ancestors 'none'`。检查请求确实到达、没有子页就绪消息，再切回正常页面。单独的 iframe 加载事件不能证明播放成功。

## 实测结果

| 无头 Chrome 视口 | 暂停时刻 | 已处理视频帧 | 暂停与恢复 | 禁止嵌入后重新加载 | 子页和顶层全屏 |
|---|---:|---:|---|---|---|
| 320 × 800 | 2.0232 秒 | 53 | 通过 | 通过 | 均被拒绝 |
| 390 × 800 | 2.0082 秒 | 52 | 通过 | 通过 | 均被拒绝 |

两档子页面的 fullscreenEnabled 为真，但请求实际返回 not granted。相同浏览器内不经过 iframe 的顶层全屏对照同样被拒绝，不能据此断定是跨来源限制。原始输出在 build/s63/results.json。签名校验通过，ADB 未检测到设备。

## Android 验证

Chrome 验证后执行 `./research/multisite/s63/build.ps1`。探针为独立调试包 `app.pgo.s63check` 1.0，使用本地 APK 资源模拟两个 HTTPS 来源，不申请联网权限，不读取 PGo 数据。使用 WebViewClient 拦截资源并通过 WebChromeClient 处理全屏。独立包不能复现真实站点的 Cookie、网络、广告、地区限制和年龄验证。

项目负责人在 Android 真机上确认「正常嵌入」播放成功，「禁止嵌入」显示「未收到就绪信号」。两项表现均符合本地用例预期。

禁止场景由 research/multisite/s63/Probe.java 设置 `frame-ancestors 'none'`。host.html 在 3 秒内未收到测试子页消息时显示提示。超时本身不能判断第三方站点是否禁止嵌入，也不能作为真实 XV 播放结论。

【待确认】真机暂停与继续、全屏与系统返回、切回正常场景后重新播放，以及 Android 和 WebView 版本。由项目负责人补充实测信息。
