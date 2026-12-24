package app.pgo.mobile

import org.json.JSONObject
import java.io.IOException
import java.net.InetAddress
import java.net.URI
import java.net.URL
import java.net.URLEncoder
import javax.net.ssl.HttpsURLConnection

// Isolated feed and HLS resolver for Jable and MissAV. Keeps PH/EP/XV paths untouched.
internal object JavFeed {
    private val missavHosts = listOf("missav.ws", "missav.ai", "missav123.com", "missav.com")
    @Volatile private var activeMissavHost = "missav.ws"
    @Volatile private var prefs: android.content.SharedPreferences? = null
    @Volatile private var browser: JavBrowser? = null
    @Volatile private var ua = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
    private val cookies = java.util.concurrent.ConcurrentHashMap<String, String>()
    private val detailCache = java.util.concurrent.ConcurrentHashMap<String, Pair<Long, Pair<String, String>>>()
    private val sourceCache = java.util.concurrent.ConcurrentHashMap<String, Pair<Long, List<Source>>>()
    private val coverHosts = java.util.Collections.newSetFromMap(java.util.concurrent.ConcurrentHashMap<String, Boolean>())
    private val coverImgRx = Regex("""https://([a-z0-9-]+(?:\.[a-z0-9-]+)+)/[^\s'"<>]+\.(?:jpe?g|webp|png|avif)(?:\?[^\s'"<>]*)?""", RegexOption.IGNORE_CASE)

    fun init(context: android.content.Context) {
        val sp = context.applicationContext.getSharedPreferences("pgo_jav_prefs", android.content.Context.MODE_PRIVATE)
        prefs = sp
        val saved = sp.getString("missav_host", "")?.trim()?.lowercase().orEmpty()
        if (saved.isNotEmpty() && hostPattern.matches(saved) && saved.contains("missav")) activeMissavHost = saved
    }
    private fun rememberMissavHost(host: String) {
        val h = host.trim().lowercase()
        if (h.isEmpty() || !hostPattern.matches(h)) return
        if (activeMissavHost != h) {
            activeMissavHost = h
            runCatching { prefs?.edit()?.putString("missav_host", h)?.apply() }
        }
    }
    private fun cacheSources(site: String, id: String, list: List<Source>) {
        if (list.isEmpty()) return
        if (sourceCache.size > 24) sourceCache.clear()
        sourceCache["$site:$id"] = System.currentTimeMillis() to list
    }
    private fun cachedSources(site: String, id: String): List<Source>? {
        val hit = sourceCache["$site:$id"] ?: return null
        if (System.currentTimeMillis() - hit.first > 5 * 60_000L) {
            sourceCache.remove("$site:$id")
            return null
        }
        return hit.second
    }

    private fun cacheDetail(site: String, id: String, html: String, host: String) {
        if (detailCache.size > 24) detailCache.clear()
        detailCache["$site:$id"] = System.currentTimeMillis() to (html to host)
    }
    private fun cachedDetail(site: String, id: String): Pair<String, String>? {
        val hit = detailCache["$site:$id"] ?: return null
        if (System.currentTimeMillis() - hit.first > 5 * 60_000L) {
            detailCache.remove("$site:$id")
            return null
        }
        return hit.second
    }

    fun registerCoverHosts(html: String) {
        if (html.isEmpty()) return
        if (coverHosts.size > 64) coverHosts.clear()
        for (m in coverImgRx.findAll(html)) {
            val h = m.groupValues[1].lowercase()
            if (h == "localhost" || h.endsWith(".local") || h.endsWith(".internal") || ipv4Pattern.matches(h) || h.contains(':')) continue
            if (h.contains("pornhub") || h.contains("eporner") || h.contains("xvideos")) continue
            coverHosts.add(h)
        }
    }
    fun isAllowedCoverHost(host: String): Boolean = coverHosts.contains(host.lowercase())
    private val jableId = Regex("[a-zA-Z0-9_-]{2,80}")
    private val missavId = Regex("[a-zA-Z0-9][a-zA-Z0-9_-]{2,79}")
    private val hostPattern = Regex("[a-z0-9-]+(?:\\.[a-z0-9-]+)+")
    private val ipv4Pattern = Regex("\\d{1,3}(?:\\.\\d{1,3}){3}")

    fun attachBrowser(b: JavBrowser?) { browser = b }
    fun updateUserAgent(value: String?) { if (!value.isNullOrBlank()) ua = value }
    fun userAgent(): String = ua
    fun saveCookie(host: String, cookie: String) {
        val h = host.lowercase().removePrefix("www.")
        if (h.isNotEmpty() && cookie.isNotBlank()) cookies[h] = cookie
    }
    fun cookieFor(url: URL): String? {
        val host = url.host?.lowercase() ?: return null
        cookies[host]?.let { return it }
        for ((k, v) in cookies) {
            if (host == k || host.endsWith(".$k")) return v
        }
        return runCatching { android.webkit.CookieManager.getInstance().getCookie(url.toString()) }.getOrNull()?.takeIf { it.isNotBlank() }
    }

    fun validId(site: String, id: String): Boolean = when (site) {
        "jable" -> jableId.matches(id)
        "missav" -> missavId.matches(id)
        else -> false
    }

    fun page(site: String, id: String): String {
        require(validId(site, id))
        return if (site == "jable") "https://jable.tv/videos/$id/" else "https://$activeMissavHost/cn/$id"
    }

    fun allowedMedia(site: String, url: URL): Boolean {
        if (site != "jable" && site != "missav") return false
        val uri = runCatching { url.toURI() }.getOrNull() ?: return false
        val host = uri.host?.lowercase() ?: return false
        if (uri.scheme != "https" || uri.port !in listOf(-1, 443) || uri.rawUserInfo != null) return false
        if (host == "localhost" || host.endsWith(".local") || host.endsWith(".internal") || !host.contains('.')) return false
        if (ipv4Pattern.matches(host) || host.contains(':')) return false
        return hostPattern.matches(host)
    }

    private fun jableEndpoint(args: JSONObject): String {
        val kind = args.optString("kind")
        val value = args.optString("value").trim()
        val page = args.optInt("page", 1)
        require(page in 1..999)
        return when (kind) {
            "home", "hot" -> if (page == 1) "https://jable.tv/hot/" else "https://jable.tv/hot/$page/"
            "newest" -> if (page == 1) "https://jable.tv/latest-updates/" else "https://jable.tv/latest-updates/$page/"
            "categories" -> "https://jable.tv/categories/"
            "models" -> if (page == 1) "https://jable.tv/models/" else "https://jable.tv/models/$page/"
            "model" -> {
                require(Regex("[a-zA-Z0-9_-]{1,120}").matches(value))
                if (page == 1) "https://jable.tv/models/$value/" else "https://jable.tv/models/$value/$page/"
            }
            "detail" -> {
                require(validId("jable", value))
                "https://jable.tv/videos/$value/"
            }
            "category" -> {
                require(Regex("[a-zA-Z0-9_-]{1,80}").matches(value))
                if (page == 1) "https://jable.tv/categories/$value/" else "https://jable.tv/categories/$value/$page/"
            }
            "search" -> {
                require(value.isNotBlank() && value.length <= 200)
                "https://jable.tv/search/${URLEncoder.encode(value, "UTF-8")}/" + if (page > 1) "?from_videos=$page" else ""
            }
            else -> error("Unknown Jable kind")
        }
    }

    private fun missavPath(args: JSONObject): String {
        val kind = args.optString("kind")
        val value = args.optString("value").trim()
        val page = args.optInt("page", 1)
        val cast = args.optString("castFilter").trim()
        val version = args.optString("versionFilter").trim()
        require(page in 1..999)
        fun buildQuery(filterVal: String = "", sortVal: String = ""): String {
            val qParts = ArrayList<String>(3)
            if (filterVal.isNotEmpty()) qParts.add("filters=$filterVal")
            if (sortVal.isNotEmpty()) qParts.add("sort=$sortVal")
            if (page > 1) qParts.add("page=$page")
            return if (qParts.isNotEmpty()) "?" + qParts.joinToString("&") else ""
        }
        val castVal = if (cast == "individual" || cast == "multiple") cast else ""
        val verVal = if (version == "chinese-subtitle" || version == "uncensored-leak") version else ""
        val listFilter = castVal.ifEmpty { if (verVal == "chinese-subtitle") "chinese-subtitle" else "" }
        val qCast = buildQuery(castVal)
        val qList = buildQuery(listFilter)
        val p = if (page > 1) "?page=$page" else ""
        return when (kind) {
            "home" -> if (verVal.isNotEmpty()) "/cn/$verVal${buildQuery(castVal, "today_views")}" else "/cn/new$qCast"
            "newest" -> if (verVal.isNotEmpty()) "/cn/$verVal$qCast" else "/cn/new$qCast"
            "hot" -> if (verVal.isNotEmpty()) "/cn/$verVal${buildQuery(castVal, "weekly_views")}" else "/cn/weekly-hot$qCast"
            "filter" -> {
                require(value in listOf("chinese-subtitle", "uncensored-leak"))
                "/cn/$value$qCast"
            }
            "categories" -> "/cn/genres"
            "actresses" -> "/cn/actresses$p"
            "makers" -> "/cn/makers$p"
            "actress" -> {
                require(value.isNotBlank() && value.length <= 120 && !value.contains('/') && !value.contains(".."))
                "/cn/actresses/${URLEncoder.encode(value, "UTF-8")}$qList"
            }
            "maker" -> {
                require(value.isNotBlank() && value.length <= 120 && !value.contains('/') && !value.contains(".."))
                "/cn/makers/${URLEncoder.encode(value, "UTF-8")}$qList"
            }
            "detail" -> {
                require(validId("missav", value))
                "/cn/$value"
            }
            "category" -> {
                require(value.isNotBlank() && value.length <= 80 && !value.contains('/') && !value.contains(".."))
                "/cn/genres/${URLEncoder.encode(value, "UTF-8")}$qList"
            }
            "search" -> {
                require(value.isNotBlank() && value.length <= 200)
                "/cn/search/${URLEncoder.encode(value, "UTF-8")}$qList"
            }
            else -> error("Unknown MissAV kind")
        }
    }

    private fun looksLikeCloudflare(code: Int, body: String): Boolean {
        if (code == 403 || code == 503) return true
        return body.contains("cf-browser-verification", ignoreCase = true) ||
            body.contains("challenges.cloudflare.com", ignoreCase = true) ||
            Regex("<title[^>]*>\\s*(?:Just a moment|Attention Required|请稍候)", RegexOption.IGNORE_CASE).containsMatchIn(body)
    }

    private data class PageReply(val code: Int, val body: String, val host: String, val error: String = "")

    private fun fetchHtml(startUrl: String, referer: String, siteLabel: String = ""): PageReply {
        val wv = browser
        if (wv != null) {
            val r = wv.fetchHtml(startUrl, siteLabel.ifEmpty { "站点" })
            return PageReply(r.code, r.body, r.host, r.error)
        }
        var current = URL(startUrl)
        repeat(5) {
            val c = current.openConnection() as HttpsURLConnection
            try {
                c.instanceFollowRedirects = false
                c.useCaches = false
                c.connectTimeout = 9000
                c.readTimeout = 12000
                c.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8")
                c.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8")
                c.setRequestProperty("Upgrade-Insecure-Requests", "1")
                c.setRequestProperty("User-Agent", ua)
                cookieFor(current)?.let { c.setRequestProperty("Cookie", it) }
                if (referer.isNotEmpty()) c.setRequestProperty("Referer", referer)
                val code = c.responseCode
                if (code in 300..399) {
                    val loc = c.getHeaderField("Location") ?: return PageReply(code, "", current.host)
                    val next = URL(current, loc)
                    if (next.protocol != "https" || next.port !in listOf(-1, 443)) return PageReply(code, "", current.host)
                    current = next
                    return@repeat
                }
                val stream = if (code in 200..299) c.inputStream else c.errorStream
                val sb = StringBuilder()
                if (stream != null) {
                    stream.bufferedReader(Charsets.UTF_8).use { reader ->
                        val buf = CharArray(8192)
                        while (true) {
                            val n = reader.read(buf)
                            if (n < 0) break
                            if (sb.length + n > 5 * 1024 * 1024) throw IOException("响应过大")
                            sb.append(buf, 0, n)
                        }
                    }
                }
                return PageReply(code, sb.toString(), current.host)
            } finally {
                c.disconnect()
            }
        }
        return PageReply(0, "", current.host)
    }

    private fun orderedMissavHosts(): List<String> {
        val first = activeMissavHost
        return listOf(first) + missavHosts.filter { !it.equals(first, ignoreCase = true) }
    }

    fun load(args: JSONObject): JSONObject {
        val site = args.optString("site")
        if (site == "jable") {
            return try {
                val kind = args.optString("kind")
                val value = args.optString("value").trim()
                if (kind == "detail" && validId("jable", value)) {
                    cachedDetail("jable", value)?.let { (html, host) ->
                        return JSONObject().put("site", "jable").put("html", html).put("host", host).put("cached", true)
                    }
                }
                val url = jableEndpoint(args)
                val reply = fetchHtml(url, "https://jable.tv/", "Jable")
                if (reply.error.isNotEmpty()) return failure(reply.error)
                if (looksLikeCloudflare(reply.code, reply.body))
                    return failure("Jable 触发 Cloudflare 验证（HTTP ${reply.code}），请重试并在弹窗中完成验证")
                if (reply.code != 200) return failure("Jable HTTP ${reply.code}")
                registerCoverHosts(reply.body)
                if (kind == "detail" && validId("jable", value)) {
                    cacheDetail("jable", value, reply.body, reply.host)
                    val urls = extractM3u8("jable", reply.body)
                    if (urls.isNotEmpty()) cacheSources("jable", value, urls.take(4).map { Source(it, 0, true) })
                }
                JSONObject().put("site", "jable").put("html", reply.body).put("host", reply.host)
            } catch (e: Exception) {
                failure("Jable 请求失败 · ${e.message ?: "network"}")
            }
        }
        if (site == "missav") {
            val kind = args.optString("kind")
            val value = args.optString("value").trim()
            if (kind == "detail" && validId("missav", value)) {
                cachedDetail("missav", value)?.let { (html, host) ->
                    return JSONObject().put("site", "missav").put("html", html).put("host", host).put("cached", true)
                }
            }
            val path = try { missavPath(args) } catch (_: Exception) { return failure("input") }
            var lastError = "MissAV 网络连接失败"
            for (host in orderedMissavHosts()) {
                try {
                    val reply = fetchHtml("https://$host$path", "https://$host/", "MissAV")
                    if (reply.error.isNotEmpty()) {
                        lastError = reply.error
                        if (reply.error.contains("取消")) return failure(reply.error)
                        continue
                    }
                    if (looksLikeCloudflare(reply.code, reply.body)) {
                        lastError = "MissAV ($host) 触发 Cloudflare 验证（HTTP ${reply.code}）"
                        continue
                    }
                    if (reply.code != 200) {
                        lastError = "MissAV ($host) HTTP ${reply.code}"
                        continue
                    }
                    rememberMissavHost(reply.host)
                    registerCoverHosts(reply.body)
                    if (kind == "detail" && validId("missav", value)) {
                        cacheDetail("missav", value, reply.body, reply.host)
                        val unpacked = unpackPacker(reply.body)
                        val urls = extractM3u8("missav", unpacked).ifEmpty { extractM3u8("missav", reply.body) }
                        if (urls.isNotEmpty()) {
                            val sorted = urls.sortedByDescending { it.path.endsWith("playlist.m3u8", ignoreCase = true) }
                            cacheSources("missav", value, sorted.take(4).map { Source(it, 0, true) })
                        }
                    }
                    return JSONObject().put("site", "missav").put("html", reply.body).put("host", reply.host).put("path", path)
                } catch (e: Exception) {
                    lastError = "MissAV ($host) ${e.javaClass.simpleName}"
                }
            }
            return failure(lastError)
        }
        return failure("input")
    }

    internal fun unpackPacker(html: String): String {
        if (html.isEmpty()) return ""
        val sb = StringBuilder()
        val rx = Regex(
            """eval\(function\(p,a,c,k,e,[dr]\)\{.*?\}\('((?:\\'|[^'])*)',\s*(\d+),\s*(\d+),\s*'((?:\\'|[^'])*)'\.split\('\|'\)""",
            RegexOption.DOT_MATCHES_ALL
        )
        val wordRx = Regex("""\b\w+\b""")
        for (m in rx.findAll(html)) {
            val p = m.groupValues[1].replace("\\'", "'").replace("\\\\", "\\")
            val a = m.groupValues[2].toIntOrNull() ?: continue
            val c = m.groupValues[3].toIntOrNull() ?: continue
            if (a !in 2..62 || c !in 0..20000) continue
            val k = m.groupValues[4].split('|')
            fun baseN(num: Int): String {
                val prefix = if (num < a) "" else baseN(num / a)
                val r = num % a
                val ch = when {
                    r > 35 -> (r + 29).toChar()
                    r < 10 -> ('0'.code + r).toChar()
                    else -> ('a'.code + r - 10).toChar()
                }
                return prefix + ch
            }
            val dict = HashMap<String, String>()
            for (i in (c - 1) downTo 0) {
                if (i < k.size && k[i].isNotEmpty()) dict[baseN(i)] = k[i]
            }
            val decoded = wordRx.replace(p) { tok -> dict[tok.value] ?: tok.value }
            sb.appendLine(decoded)
        }
        return sb.toString()
    }

    private fun extractM3u8(site: String, text: String): List<URL> {
        if (text.isEmpty()) return emptyList()
        val seen = LinkedHashSet<String>()
        val result = ArrayList<URL>()
        val rx = Regex("""https?://[^\s'"<>\\]+\.m3u8(?:\?[^\s'"<>\\]*)?""", RegexOption.IGNORE_CASE)
        for (m in rx.findAll(text)) {
            val raw = m.value.replace("\\/", "/").replace("&amp;", "&")
            val u = runCatching { URL(raw) }.getOrNull() ?: continue
            if (allowedMedia(site, u) && seen.add(u.toString())) result.add(u)
        }
        return result
    }

    fun resolveSources(site: String, id: String): List<Source> {
        require(validId(site, id)) { "视频编号无效" }
        cachedSources(site, id)?.let { return it }
        if (site == "jable") {
            val reply = fetchHtml("https://jable.tv/videos/$id/", "https://jable.tv/", "Jable")
            if (reply.error.isNotEmpty() || reply.code != 200 || looksLikeCloudflare(reply.code, reply.body))
                throw IOException(reply.error.ifEmpty { "Jable 触发访问限制 HTTP ${reply.code}" })
            registerCoverHosts(reply.body)
            cacheDetail("jable", id, reply.body, reply.host)
            val urls = extractM3u8("jable", reply.body)
            if (urls.isEmpty()) throw IOException("未找到 Jable 播放流")
            return urls.take(4).map { Source(it, 0, true) }.also { cacheSources("jable", id, it) }
        }
        if (site == "missav") {
            for (host in orderedMissavHosts()) {
                try {
                    val reply = fetchHtml("https://$host/cn/$id", "https://$host/", "MissAV")
                    if (reply.error.contains("取消")) throw IOException(reply.error)
                    if (reply.error.isNotEmpty() || reply.code != 200 || looksLikeCloudflare(reply.code, reply.body)) continue
                    rememberMissavHost(reply.host)
                    registerCoverHosts(reply.body)
                    cacheDetail("missav", id, reply.body, reply.host)
                    val unpacked = unpackPacker(reply.body)
                    val urls = extractM3u8("missav", unpacked).ifEmpty { extractM3u8("missav", reply.body) }
                    if (urls.isNotEmpty()) {
                        val sorted = urls.sortedByDescending { it.path.endsWith("playlist.m3u8", ignoreCase = true) }
                        return sorted.take(4).map { Source(it, 0, true) }.also { cacheSources("missav", id, it) }
                    }
                } catch (_: Exception) {}
            }
            throw IOException("未找到 MissAV 播放流")
        }
        throw IOException("不支持的站点")
    }
}
