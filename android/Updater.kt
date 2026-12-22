package app.pgo.mobile

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

object AppUpdater {
    private const val REPO = "18566268089/PGo"
    private const val USER_AGENT = "PGo-Updater/1.0"
    private val dlExecutor = Executors.newSingleThreadExecutor()
    private val gate = Any()
    private val cancelFlag = AtomicBoolean(false)

    @Volatile private var state = "idle"
    @Volatile private var downloaded = 0L
    @Volatile private var total = 0L
    @Volatile private var fileName = ""
    @Volatile private var version = ""
    @Volatile private var lastError = ""
    @Volatile private var readyFile: File? = null

    fun currentVersion(ctx: Context): String = runCatching {
        ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "0.0.0"
    }.getOrDefault("0.0.0")

    fun isNewer(latest: String, current: String): Boolean {
        val a = latest.trim().removePrefix("v").removePrefix("V").substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }
        val b = current.trim().removePrefix("v").removePrefix("V").substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }
        val max = maxOf(a.size, b.size)
        for (i in 0 until max) {
            val av = a.getOrElse(i) { 0 }
            val bv = b.getOrElse(i) { 0 }
            if (av != bv) return av > bv
        }
        return false
    }

    private fun normalizeProxy(raw: String): String {
        val s = raw.trim()
        if (s.isEmpty()) return ""
        if (!s.startsWith("https://", ignoreCase = true)) return ""
        return if (s.endsWith("/")) s else "$s/"
    }

    private fun applyProxy(url: String, proxy: String): String {
        val p = normalizeProxy(proxy)
        return if (p.isEmpty()) url else p + url
    }

    private fun validDownloadUrl(url: String): Boolean {
        return url.startsWith("https://github.com/$REPO/releases/download/") ||
            url.startsWith("https://objects.githubusercontent.com/") ||
            url.startsWith("https://release-assets.githubusercontent.com/")
    }

    private fun httpGetText(urlStr: String, timeoutMs: Int = 15000): String {
        var cur = urlStr
        repeat(6) {
            val conn = (URL(cur).openConnection() as HttpURLConnection)
            try {
                conn.instanceFollowRedirects = false
                conn.connectTimeout = timeoutMs
                conn.readTimeout = timeoutMs
                conn.useCaches = false
                conn.setRequestProperty("User-Agent", USER_AGENT)
                conn.setRequestProperty("Accept", "application/vnd.github+json, application/json;q=0.9, text/plain;q=0.5")
                val code = conn.responseCode
                if (code in 300..399) {
                    val loc = conn.getHeaderField("Location") ?: throw java.io.IOException("HTTP $code")
                    cur = URL(URL(cur), loc).toString()
                    return@repeat
                }
                if (code != 200) throw java.io.IOException("HTTP $code")
                return conn.inputStream.bufferedReader(Charsets.UTF_8).use { reader ->
                    val buf = StringBuilder()
                    val chunk = CharArray(8192)
                    while (true) {
                        val n = reader.read(chunk)
                        if (n < 0) break
                        if (buf.length + n > 2_000_000) throw java.io.IOException("响应过大")
                        buf.append(chunk, 0, n)
                    }
                    buf.toString()
                }
            } finally {
                conn.disconnect()
            }
        }
        throw java.io.IOException("重定向次数过多")
    }

    private fun parseSha256Sums(text: String, targetName: String): String {
        for (line in text.lineSequence()) {
            val trimmed = line.trim()
            if (trimmed.isEmpty()) continue
            val m = Regex("""^([a-fA-F0-9]{64})\s+\*?(.+)$""").find(trimmed) ?: continue
            val name = m.groupValues[2].trim().substringAfterLast('/')
            if (name.equals(targetName, ignoreCase = true)) return m.groupValues[1].lowercase()
        }
        return ""
    }

    private fun parseLatestJson(raw: String, current: String): JSONObject? {
        val meta = runCatching { JSONObject(raw) }.getOrNull() ?: return null
        val latest = meta.optString("version").trim().removePrefix("v").removePrefix("V")
        if (latest.isEmpty()) return null
        val androidObj = meta.optJSONObject("android")
        val assetName = androidObj?.optString("name", "") ?: ""
        val assetUrl = androidObj?.optString("url", "") ?: ""
        val assetSize = androidObj?.optLong("size", 0L) ?: 0L
        val sha256 = androidObj?.optString("sha256", "") ?: ""
        return JSONObject()
            .put("ok", true)
            .put("current", current)
            .put("latest", latest)
            .put("hasUpdate", isNewer(latest, current))
            .put("prerelease", meta.optBoolean("prerelease", false))
            .put("name", meta.optString("name", "v$latest"))
            .put("notes", meta.optString("notes", ""))
            .put("htmlUrl", meta.optString("htmlUrl", "https://github.com/$REPO/releases/latest"))
            .put("publishedAt", meta.optString("publishedAt", ""))
            .put("assetName", assetName)
            .put("assetUrl", assetUrl)
            .put("assetSize", assetSize)
            .put("sha256", sha256)
    }

    private fun checkViaLatestRedirect(current: String, proxy: String): JSONObject? {
        val targetUrl = applyProxy("https://github.com/$REPO/releases/latest", proxy)
        return runCatching {
            val conn = URL(targetUrl).openConnection() as HttpURLConnection
            try {
                conn.instanceFollowRedirects = false
                conn.connectTimeout = 10000
                conn.readTimeout = 10000
                conn.useCaches = false
                conn.setRequestProperty("User-Agent", USER_AGENT)
                val code = conn.responseCode
                if (code !in 300..399) return@runCatching null
                val loc = conn.getHeaderField("Location") ?: return@runCatching null
                val m = Regex("""/releases/tag/v?(\d+(?:\.\d+)+)""", RegexOption.IGNORE_CASE).find(loc) ?: return@runCatching null
                val latest = m.groupValues[1]
                val tag = "v$latest"
                val apkName = "PGo-v$latest.apk"
                JSONObject()
                    .put("ok", true)
                    .put("current", current)
                    .put("latest", latest)
                    .put("hasUpdate", isNewer(latest, current))
                    .put("prerelease", false)
                    .put("name", "PGo $tag")
                    .put("notes", "已通过 GitHub Releases 检测到最新版本 $tag（已自动绕过 API 限流）。")
                    .put("htmlUrl", "https://github.com/$REPO/releases/tag/$tag")
                    .put("publishedAt", "")
                    .put("assetName", apkName)
                    .put("assetUrl", "https://github.com/$REPO/releases/download/$tag/$apkName")
                    .put("assetSize", 0L)
                    .put("sha256", "")
            } finally {
                conn.disconnect()
            }
        }.getOrNull()
    }

    private fun check(ctx: Context, prerelease: Boolean, proxy: String): JSONObject {
        val current = currentVersion(ctx)
        // 1. Prefer static latest.json on github.com CDN (immune to api.github.com 60/hr IP rate limit HTTP 403)
        if (!prerelease) {
            val latestUrl = applyProxy("https://github.com/$REPO/releases/latest/download/latest.json", proxy)
            runCatching { parseLatestJson(httpGetText(latestUrl, 15000), current) }.getOrNull()?.let { return it }
        }
        // 2. GitHub Releases API (supports prerelease channel)
        val release: JSONObject? = try {
            if (!prerelease) {
                JSONObject(httpGetText("https://api.github.com/repos/$REPO/releases/latest", 10000))
            } else {
                val arr = JSONArray(httpGetText("https://api.github.com/repos/$REPO/releases?per_page=8", 10000))
                var picked: JSONObject? = null
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i) ?: continue
                    if (!item.optBoolean("draft", false)) {
                        picked = item
                        break
                    }
                }
                picked
            }
        } catch (apiErr: Exception) {
            // 3. Fallback to latest.json (even when prerelease was enabled) and 302 tag redirect (zero API quota)
            if (prerelease) {
                val latestUrl = applyProxy("https://github.com/$REPO/releases/latest/download/latest.json", proxy)
                runCatching { parseLatestJson(httpGetText(latestUrl, 15000), current) }.getOrNull()?.let { return it }
            }
            checkViaLatestRedirect(current, proxy)?.let { return it }
            val msg = apiErr.message ?: "网络异常"
            val hint = if (msg.contains("403")) "GitHub API 匿名限流（HTTP 403），请稍后重试或配置下载镜像前缀" else "检查更新失败：$msg"
            return JSONObject().put("ok", false).put("error", hint)
        }

        if (release == null) {
            return JSONObject().put("ok", false).put("error", "暂无可用发布版本")
        }
        val tag = release.optString("tag_name", "").trim()
        val latest = tag.removePrefix("v").removePrefix("V")
        if (latest.isEmpty()) {
            return JSONObject().put("ok", false).put("error", "未识别到发布版本号")
        }
        val assets = release.optJSONArray("assets") ?: JSONArray()
        var apkName = ""
        var apkUrl = ""
        var apkSize = 0L
        var sumsUrl = ""
        var latestJsonUrl = ""
        for (i in 0 until assets.length()) {
            val a = assets.optJSONObject(i) ?: continue
            val name = a.optString("name", "")
            val url = a.optString("browser_download_url", "")
            if (name.equals("SHA256SUMS.txt", ignoreCase = true)) sumsUrl = url
            else if (name.equals("latest.json", ignoreCase = true)) latestJsonUrl = url
            else if (name.endsWith(".apk", ignoreCase = true) && !name.contains("S6-test", ignoreCase = true)) {
                if (apkName.isEmpty() || name.startsWith("PGo-v")) {
                    apkName = name
                    apkUrl = url
                    apkSize = a.optLong("size", 0L)
                }
            }
        }
        var sha256 = ""
        if (apkName.isNotEmpty() && sumsUrl.isNotEmpty()) {
            sha256 = runCatching { parseSha256Sums(httpGetText(applyProxy(sumsUrl, proxy), 6000), apkName) }.getOrDefault("")
        }
        if (sha256.isEmpty() && latestJsonUrl.isNotEmpty()) {
            sha256 = runCatching {
                JSONObject(httpGetText(applyProxy(latestJsonUrl, proxy), 6000))
                    .optJSONObject("android")?.optString("sha256", "") ?: ""
            }.getOrDefault("")
        }
        return JSONObject()
            .put("ok", true)
            .put("current", current)
            .put("latest", latest)
            .put("hasUpdate", isNewer(latest, current))
            .put("prerelease", release.optBoolean("prerelease", false))
            .put("name", release.optString("name", tag))
            .put("notes", release.optString("body", ""))
            .put("htmlUrl", release.optString("html_url", "https://github.com/$REPO/releases/latest"))
            .put("publishedAt", release.optString("published_at", ""))
            .put("assetName", apkName)
            .put("assetUrl", apkUrl)
            .put("assetSize", apkSize)
            .put("sha256", sha256)
    }

    private fun startDownload(ctx: Context, args: JSONObject): JSONObject {
        val rawUrl = args.optString("url", "").trim()
        val rawName = args.optString("name", "").trim()
        val expectedSha = args.optString("sha256", "").trim().lowercase()
        val ver = args.optString("version", "").trim()
        val proxy = args.optString("proxy", "").trim()

        if (!validDownloadUrl(rawUrl)) {
            return JSONObject().put("ok", false).put("error", "下载地址不受信任")
        }
        if (!Regex("""^PGo[\w.-]{1,60}\.apk$""").matches(rawName)) {
            return JSONObject().put("ok", false).put("error", "安装包文件名无效")
        }
        synchronized(gate) {
            if (state == "downloading" || state == "verifying") {
                return statusJson().put("ok", true)
            }
            cancelFlag.set(false)
            state = "downloading"
            downloaded = 0L
            total = args.optLong("size", 0L).coerceAtLeast(0L)
            fileName = rawName
            version = ver
            lastError = ""
            readyFile = null
        }

        val appCtx = ctx.applicationContext
        dlExecutor.execute {
            val dir = File(appCtx.cacheDir, "updates").apply { mkdirs() }
            // Clean previous apks
            dir.listFiles()?.forEach { f ->
                if (f.name != rawName && f.name != "$rawName.part") f.delete()
            }
            val partFile = File(dir, "$rawName.part")
            val finalFile = File(dir, rawName)
            if (partFile.exists()) partFile.delete()
            try {
                var cur = applyProxy(rawUrl, proxy)
                var conn: HttpURLConnection? = null
                repeat(6) {
                    val c = URL(cur).openConnection() as HttpURLConnection
                    c.instanceFollowRedirects = false
                    c.connectTimeout = 15000
                    c.readTimeout = 30000
                    c.useCaches = false
                    c.setRequestProperty("User-Agent", USER_AGENT)
                    val code = c.responseCode
                    if (code in 300..399) {
                        val loc = c.getHeaderField("Location") ?: run { c.disconnect(); throw java.io.IOException("HTTP $code") }
                        c.disconnect()
                        cur = URL(URL(cur), loc).toString()
                        return@repeat
                    }
                    if (code != 200) {
                        c.disconnect()
                        throw java.io.IOException("下载失败 HTTP $code")
                    }
                    conn = c
                    return@repeat
                }
                val activeConn = conn ?: throw java.io.IOException("下载重定向失败")
                try {
                    val len = activeConn.contentLengthLong
                    if (len > 0) total = len
                    val digest = MessageDigest.getInstance("SHA-256")
                    activeConn.inputStream.use { input ->
                        FileOutputStream(partFile).use { out ->
                            val buf = ByteArray(32768)
                            while (true) {
                                if (cancelFlag.get()) {
                                    partFile.delete()
                                    state = "idle"
                                    return@execute
                                }
                                val n = input.read(buf)
                                if (n < 0) break
                                out.write(buf, 0, n)
                                digest.update(buf, 0, n)
                                downloaded += n
                            }
                        }
                    }
                    state = "verifying"
                    val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
                    if (expectedSha.length == 64 && !actualSha.equals(expectedSha, ignoreCase = true)) {
                        partFile.delete()
                        lastError = "安装包 SHA-256 校验失败，请重新下载"
                        state = "error"
                        return@execute
                    }
                    if (finalFile.exists()) finalFile.delete()
                    if (!partFile.renameTo(finalFile)) {
                        partFile.copyTo(finalFile, overwrite = true)
                        partFile.delete()
                    }
                    readyFile = finalFile
                    state = "ready"
                } finally {
                    activeConn.disconnect()
                }
            } catch (e: Exception) {
                partFile.delete()
                if (cancelFlag.get()) {
                    state = "idle"
                } else {
                    lastError = e.message ?: "下载失败"
                    state = "error"
                }
            }
        }
        return statusJson().put("ok", true)
    }

    private fun install(ctx: Context): JSONObject {
        val file = readyFile
        if (state != "ready" || file == null || !file.exists()) {
            return JSONObject().put("ok", false).put("error", "安装包尚未就绪，请先下载")
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.packageManager.canRequestPackageInstalls()) {
            runCatching {
                val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}"))
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                ctx.startActivity(intent)
            }
            return JSONObject()
                .put("ok", false)
                .put("needPermission", true)
                .put("error", "请在系统设置中允许 PGo 安装未知应用，然后返回再次点击「立即安装」")
        }
        return try {
            val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(intent)
            JSONObject().put("ok", true)
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", "无法拉起系统安装器：${e.message ?: "未知错误"}")
        }
    }

    private fun statusJson(): JSONObject {
        val pct = if (total > 0) ((downloaded * 100L) / total).toInt().coerceIn(0, 100) else 0
        return JSONObject()
            .put("state", state)
            .put("progress", pct)
            .put("downloaded", downloaded)
            .put("total", total)
            .put("fileName", fileName)
            .put("version", version)
            .put("error", lastError)
            .put("canInstall", state == "ready" && readyFile?.exists() == true)
    }

    fun handle(ctx: Context, args: JSONObject): JSONObject {
        return when (args.optString("op", "status")) {
            "check" -> check(ctx, args.optBoolean("prerelease", false), args.optString("proxy", ""))
            "download" -> startDownload(ctx, args)
            "status" -> statusJson().put("ok", true)
            "cancel" -> {
                cancelFlag.set(true)
                if (state != "downloading") state = "idle"
                statusJson().put("ok", true)
            }
            "install" -> install(ctx)
            else -> JSONObject().put("ok", false).put("error", "不支持的更新操作")
        }
    }
}
