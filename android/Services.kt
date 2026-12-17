package app.pgo.mobile

import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import java.io.File
import java.net.URL
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

internal fun storageKey(alias:String):SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        return (store.getKey(alias, null) as? SecretKey) ?: KeyGenerator.getInstance("AES", "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build())
            generateKey()
        }
    }

class StateStore(dir: File, name:String="collection.bin") {
    private val file = AtomicFile(File(dir, name))
    private val key by lazy {storageKey("pgo.collection.v1")}
    fun access(update: JSONObject?): JSONObject = synchronized(StateStore::class.java) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        val state = if (!file.baseFile.exists()) JSONObject("""{"revision":"0","data":{}}""") else {
            val bytes = file.readFully()
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
            JSONObject(String(cipher.doFinal(bytes, 12, bytes.size-12), Charsets.UTF_8))
        }
        if (update == null) return@synchronized state
        if (state.getString("revision") != update.getString("revision")) return@synchronized failure("conflict")
        val json = update.getString("body")
        if (json.toByteArray().size > 4194304) return@synchronized failure("size")
        val next = UUID.randomUUID().toString()
        state.put("revision", next).put("data", JSONObject(json))
        cipher.init(Cipher.ENCRYPT_MODE, key)
        require(cipher.iv.size == 12)
        val payload = cipher.iv + cipher.doFinal(state.toString().toByteArray())
        val out = file.startWrite()
        try { out.write(payload); file.finishWrite(out) }
        catch (e: Exception) { file.failWrite(out); throw e }
        JSONObject().put("revision",next)
    }
}
fun failure(reason:String) = JSONObject().put("error",reason)

object Feed {
    private const val base = "https://www.pornhub.com/"
    private const val api = base+"webmasters/"
    fun address(a: JSONObject): String {
        val kind = a.optString("kind")
        val v = a.optString("value").trim()
        when (kind) {
            "creatorPage" -> {require(v.matches(Regex("[a-zA-Z0-9_-]{4,100}")));return base+"view_video.php?viewkey=$v"}
            "searchPeople" -> {require(v.length in 1..200);return base+"pornstars/search?search="+Uri.encode(v)}
            "searchChannels" -> {require(v.length in 1..200);return base+"channels/search?channelSearch="+Uri.encode(v)}
            "categories" -> return api+"categories"
            "tags" -> {require(v.matches(Regex("[a-z0]")));return api+"tags?list=$v"}
            "detail" -> {require(v.matches(Regex("[a-zA-Z0-9_-]{4,100}")));return api+"video_by_id?id=$v&thumbsize=medium"}
        }
        val page = a.getInt("page")
        require(page in 1..999)
        if(kind=="weeklyPage")return base+"video?o=mv&t=w&page=$page"
        if (kind == "profile") {
            require(Regex("""(model|users|pornstar|channels)/[\p{L}\p{N}_-]{1,150}""").matches(v))
            val tab = when (a.optString("tab")) {
                "uploads" -> "/videos/upload"
                "overview" -> ""
                else -> "/videos"
            }
            return base+Uri.encode(v,"/")+tab+(if(page==1) "" else "?page=$page")
        }
        val q = a.optString("q").trim()
        require(q.length <= 200 && kind in listOf("","tags[]","stars[]","categories[]"))
        val period = a.optString("period")
        require(period.isEmpty() || period in listOf("daily","weekly","monthly","alltime"))
        val order = when(val sort = a.optString("sort")) {
            "weekly" -> "&ordering=mostviewed&period=" + period.ifEmpty { "weekly" }
            "newest","featured" -> "&ordering=$sort" + (if(period.isEmpty()) "" else "&period=$period")
            "relevance" -> if(period.isEmpty()) "" else "&period=$period"
            else -> error("sort")
        }
        return buildString {
            append(api+"search?")
            if(a.optString("simple")!="1")append("thumbsize=medium&")
            append("page=$page")
            if(kind.isNotEmpty()){require(v.length in 1..200);append("&"+(if(kind=="categories[]")"category" else kind)+"="+Uri.encode(v))}
            if(q.isNotEmpty())append("&search="+Uri.encode(q))
            append(order)
        }
    }
    private val directories = android.util.LruCache<String, TagDirectory.Index>(2)
    private val creatorPages = android.util.LruCache<String, String>(80)
    private fun tags(url: String, offset: Int, conn: HttpsURLConnection? = null): JSONObject? {
        val index = directories.get(url) ?: run {
            if (conn == null) return null
            val parsed = try {
                TagDirectory.read(conn.inputStream.bufferedReader())
            } catch (e: java.net.SocketTimeoutException) { throw e }
              catch (_: Exception) { return failure("format") }
            if (parsed.names.isNotEmpty()) directories.put(url, parsed)
            parsed
        }
        val total = index.names.size
        val start = offset.coerceIn(0, total)
        val end = minOf(total, start + TagDirectory.pageSize)
        return JSONObject().put("tags", org.json.JSONArray(index.names.subList(start, end)))
            .put("total", total).put("partial", index.partial).put("pageSize",TagDirectory.pageSize)
    }
    fun load(args:JSONObject):JSONObject {
        var url = URL(address(args))
        val kind = args.optString("kind")
        val isTags = kind == "tags"
        val isCreator = kind == "creatorPage"
        val offset = args.optInt("offset", 0)
        if (isTags) tags(url.toString(), offset)?.let { return it }
        if (isCreator) creatorPages.get(url.toString())?.let { return JSONObject().put("html", it) }
        repeat(3) {
            val conn = url.openConnection() as HttpsURLConnection
            try {
                conn.instanceFollowRedirects=false
                if(args.optString("reconnect")=="1")conn.setRequestProperty("Connection","close")
                conn.connectTimeout=5500
                conn.readTimeout=if(kind=="tags")20000 else 8000
                val html=kind in listOf("profile","weeklyPage","creatorPage","searchPeople","searchChannels")
                conn.useCaches=false
                conn.setRequestProperty("Accept",if(html)"text/html" else "application/json, text/plain;q=0.8, */*;q=0.1")
                conn.setRequestProperty("User-Agent","PGo/0.31.1")
                val status=conn.responseCode
                if(status in 300..399 && kind=="profile"){
                    val target=URL(url,conn.getHeaderField("Location") ?: return failure("redirect"))
                    val safeHost=target.protocol=="https"&&(target.port==-1||target.port==443)&&target.host.equals("www.pornhub.com",true)&&target.userInfo==null
                    val safePath=Regex("""^/(model|users|pornstar|channels)/[\p{L}\p{N}_%-]{1,200}(?:/videos(?:/upload)?)?/?$""").matches(target.path)
                    if(!safeHost||!safePath)return failure("redirect")
                    url=target
                    return@repeat
                }
                if(status!=200)return failure("HTTP $status")
                if(isTags)return tags(url.toString(),offset,conn) ?: failure("format")
                val body=conn.inputStream.bufferedReader().use { reader ->
                    val chunk=CharArray(8192)
                    val buf=StringBuilder()
                    while(true){
                        val n=reader.read(chunk)
                        if(n<0)break
                        if(buf.length+n>6000000)return failure("size")
                        buf.append(chunk,0,n)
                        if(isCreator&&buf.length>=160000){
                            val cut=buf.indexOf("id=\"comments\"").takeIf{it>0}?:buf.indexOf("id=\"cmtWrapper\"")
                            if(cut>0){buf.setLength(cut);break}
                        }
                    }
                    buf.toString().trim().removePrefix("\uFEFF").trimStart()
                }
                if(kind=="profile")return JSONObject().put("html",body)
                    .put("tab",if(url.path.endsWith("/upload"))"uploads" else "videos")
                val shape=when {
                    body.isEmpty()->"empty"
                    body.startsWith("<")->"html"
                    body.startsWith("{")||body.startsWith("[")->"json"
                    else->"text"
                }
                if(shape=="html"&&Regex("""<title[^>]*>[^<]*(just a moment|access denied|verify your age|age verification|captcha|验证年龄|访问受限)|id=["']challenge-form["']""",RegexOption.IGNORE_CASE).containsMatchIn(body))
                    return failure("verification")
                if(html&&shape=="html"){
                    if(isCreator)creatorPages.put(url.toString(),body)
                    return JSONObject().put("html",body)
                }
                val invalid=failure("format").put("shape",shape).put("status",status)
                return try{
                    when {
                        body.startsWith("{")->JSONObject(body)
                        body.startsWith("[")->JSONObject().put("videos",org.json.JSONArray(body))
                        else->invalid
                    }
                }catch(_:org.json.JSONException){invalid}
            } finally { conn.disconnect() }
        }
        return failure("redirect")
    }
}

object LanSync {
    private val privateIp = Regex("""^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|127\.0\.0\.1)$""")
    fun push(args: JSONObject): JSONObject {
        val addr = args.optString("addr").trim()
        val code = args.optString("code").trim()
        val snapshot = args.optString("snapshot")
        val parts = addr.split(":")
        if (parts.size != 2) return failure("地址格式应为 IP:端口")
        val host = parts[0]
        val port = parts[1].toIntOrNull() ?: return failure("端口无效")
        if (!privateIp.matches(host) || port !in 1024..65535) return failure("仅支持局域网私有 IP 地址")
        if (!code.matches(Regex("\\d{6}"))) return failure("请输入 6 位数字配对码")
        val payload = snapshot.toByteArray(Charsets.UTF_8)
        if (payload.size > 4194304) return failure("同步数据超过 4 MB 限制")
        val sock = java.net.Socket()
        try {
            sock.connect(java.net.InetSocketAddress(host, port), 5000)
            sock.soTimeout = 10000
            val out = sock.getOutputStream()
            val header = "POST /sync HTTP/1.1\r\nHost: $addr\r\nX-PGo-Sync-Code: $code\r\nContent-Type: application/json\r\nContent-Length: ${payload.size}\r\nConnection: close\r\n\r\n"
            out.write(header.toByteArray(Charsets.US_ASCII))
            out.write(payload)
            out.flush()
            val raw = sock.getInputStream().readBytes()
            val text = String(raw, Charsets.UTF_8)
            val split = text.indexOf("\r\n\r\n")
            if (split < 0) return failure("电脑端响应无效")
            val statusLine = text.substringBefore("\r\n")
            val body = text.substring(split + 4)
            if (!statusLine.contains(" 200 ")) {
                val err = runCatching { JSONObject(body).optString("error") }.getOrDefault("")
                return failure(err.ifEmpty { "同步被拒绝 ($statusLine)" })
            }
            return JSONObject().put("remote", body)
        } catch (e: Exception) {
            return failure("无法连接电脑端，请确认同一 Wi-Fi 且防火墙允许访问")
        } finally {
            runCatching { sock.close() }
        }
    }
}
