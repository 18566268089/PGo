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

class StateStore(dir: File, name:String="collection-v2.bin") {
    companion object {
        fun workCache(dir:File)=StateStore(dir,"work-cache-v1.bin")
    }
    private val legacy = if (name == "collection-v2.bin") AtomicFile(File(dir, "collection.bin")) else null
    private val file = AtomicFile(File(dir, name))
    private val key by lazy {storageKey("pgo.collection.v1")}
    fun access(update: JSONObject?): JSONObject = synchronized(StateStore::class.java) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        // Leave the encrypted v1 file intact, including until the first v2 commit succeeds.
        val source = if (file.baseFile.exists() || File(file.baseFile.path + ".bak").exists()) file else legacy ?: file
        val state = if (!source.baseFile.exists() && !File(source.baseFile.path + ".bak").exists()) JSONObject("""{"revision":"0","data":{}}""") else {
            val bytes = source.readFully()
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
        require(!a.has("site") || a.opt("site")=="ph")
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
    fun load(args:JSONObject,xvAgent:String):JSONObject {
        if(args.optString("site")=="xv")return XvFeed.load(args,xvAgent)
        if(args.optString("site")=="eporner")return EpFeed.load(args)
        if(args.optString("site") in listOf("jable","missav"))return JavFeed.load(args)
        val requested = URL(address(args))
        var url = requested
        var firstRedirect = 0
        val kind = args.optString("kind")
        val isTags = kind == "tags"
        val isCreator = kind == "creatorPage"
        val offset = args.optInt("offset", 0)
        if (isTags) tags(url.toString(), offset)?.let { return it }
        if (isCreator) creatorPages.get(url.toString())?.let { return JSONObject().put("html", it) }
        val cookies = linkedMapOf("accessAgeDisclaimerPH" to "1")
        var shortRetried = false
        repeat(4) {
            val conn = url.openConnection() as HttpsURLConnection
            try {
                conn.instanceFollowRedirects=false
                if(args.optString("reconnect")=="1")conn.setRequestProperty("Connection","close")
                conn.connectTimeout=5500
                conn.readTimeout=if(kind=="tags")20000 else 8000
                val html=kind in listOf("profile","weeklyPage","creatorPage","searchPeople","searchChannels")
                conn.useCaches=false
                if(html){
                    conn.setRequestProperty("Accept","text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                    conn.setRequestProperty("Accept-Language","en-US,en;q=0.9")
                    conn.setRequestProperty("User-Agent","Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36")
                    conn.setRequestProperty("Cookie",cookies.entries.joinToString("; "){"${it.key}=${it.value}"})
                }else{
                    conn.setRequestProperty("Accept","application/json, text/plain;q=0.8, */*;q=0.1")
                    conn.setRequestProperty("User-Agent","PGo/0.58.2")
                }
                val status=conn.responseCode
                var gotCookie=false
                conn.headerFields?.forEach { (k, vals) ->
                    if(k!=null&&k.equals("Set-Cookie",true)){
                        for(v in vals){
                            val pair=v.substringBefore(';').trim()
                            val eq=pair.indexOf('=')
                            if(eq>0){
                                val ck=pair.substring(0,eq).trim()
                                val cv=pair.substring(eq+1).trim()
                                if(ck.isNotEmpty()&&cookies[ck]!=cv){cookies[ck]=cv;gotCookie=true}
                            }
                        }
                    }
                }
                if(status in 300..399 && kind=="profile"){
                    val target=URL(url,conn.getHeaderField("Location") ?: return failure("redirect"))
                    val safeHost=target.protocol=="https"&&(target.port==-1||target.port==443)&&target.host.equals("www.pornhub.com",true)&&target.userInfo==null
                    val safePath=Regex("""^/(model|users|pornstar|channels)/[\p{L}\p{N}_%-]{1,200}(?:/videos(?:/upload)?)?/?$""").matches(target.path)
                    if(!safeHost||!safePath)return failure("redirect")
                    if(it==0) firstRedirect=status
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
                if(kind=="profile"&&body.length<4096&&!shortRetried&&(gotCookie||it==0)){
                    shortRetried=true
                    return@repeat
                }
                val shape=when {
                    body.isEmpty()->"empty"
                    body.startsWith("<")->"html"
                    body.startsWith("{")||body.startsWith("[")->"json"
                    else->"text"
                }
                if(shape=="html"&&Regex("""<title[^>]*>[^<]*(just a moment|access denied|verify your age|age verification|captcha|验证年龄|访问受限)|id=["']challenge-form["']""",RegexOption.IGNORE_CASE).containsMatchIn(body))
                    return failure("verification")
                if(kind=="profile"){
                    val path=url.path.trimEnd('/')
                    val tab=when {
                        path.endsWith("/videos/upload")->"uploads"
                        path.endsWith("/videos")->"videos"
                        else->"overview"
                    }
                    val sameProfile=path.split('/').take(3)==requested.path.split('/').take(3)
                    return JSONObject().put("html",body).put("nonHtml",shape!="html")
                        .put("redirected",it>0).put("redirectStatus",firstRedirect)
                        .put("sameProfile",sameProfile)
                        .put("finalTab",tab).put("tab",if(tab=="uploads")"uploads" else "videos")
                }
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
    private val gate = Any()
    private var server: java.net.ServerSocket? = null
    private var beacon: java.net.DatagramSocket? = null
    private var pairingCode = ""
    private var localSnapshot = "{}"
    private var legacyPeer = false
    private var incomingSnapshot: String? = null
    private var bindAddr = ""
    private var expiresAt = 0L

    private fun localLanIp(): String {
        runCatching {
            val ifaces = java.net.NetworkInterface.getNetworkInterfaces()
            while (ifaces.hasMoreElements()) {
                val ni = ifaces.nextElement()
                if (!ni.isUp || ni.isLoopback) continue
                val addrs = ni.inetAddresses
                while (addrs.hasMoreElements()) {
                    val ip = addrs.nextElement().hostAddress ?: continue
                    if (ip.indexOf(':') < 0 && privateIp.matches(ip)) return ip
                }
            }
        }
        return "127.0.0.1"
    }
    private fun generateCode(): String = (100000 + java.security.SecureRandom().nextInt(900000)).toString()
    private fun fixedEquals(a: String, b: String): Boolean {
        if (a.length != b.length) return false
        var d = 0
        for (i in a.indices) d = d or (a[i].code xor b[i].code)
        return d == 0
    }
    private fun stopLocked() {
        runCatching { server?.close() }
        runCatching { beacon?.close() }
        server = null; beacon = null; pairingCode = ""; bindAddr = ""; expiresAt = 0L; incomingSnapshot = null; legacyPeer = false
    }
    fun stop() { synchronized(gate) { stopLocked() } }
    private fun writeHttp(out: java.io.OutputStream, status: Int, body: String) {
        val data = body.toByteArray(Charsets.UTF_8)
        val head = "HTTP/1.1 $status ${if (status == 200) "OK" else "Error"}\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: ${data.size}\r\n\r\n".toByteArray(Charsets.US_ASCII)
        out.write(head); out.write(data); out.flush()
    }
    private fun handleClient(client: java.net.Socket) {
        client.use { sock ->
            runCatching {
                sock.soTimeout = 8000
                val inp = sock.getInputStream()
                val out = sock.getOutputStream()
                val head = StringBuilder()
                while (head.length < 8192) {
                    val b = inp.read(); if (b < 0) break
                    head.append(b.toChar())
                    if (b == 10 && head.length >= 4 && head.substring(head.length - 4) == "\r\n\r\n") break
                }
                val h = head.toString()
                val line = h.substringBefore("\r\n").split(" ")
                if (line.size != 3 || line[0] != "POST" || line[1] != "/sync/v2") {
                    if (line.getOrNull(1) == "/sync") {
                        synchronized(gate) { legacyPeer = true }
                        writeHttp(out, 426, """{"error":"同步版本不兼容，请升级两端 PGo"}"""); return
                    }
                    writeHttp(out, 404, """{"error":"not_found"}"""); return
                }
                val codeMatch = Regex("""(?im)^X-PGo-Sync-Code:\s*(\d{6})\r?$""").find(h)
                val lenMatch = Regex("""(?im)^Content-Length:\s*(\d+)\r?$""").find(h)
                val len = lenMatch?.groupValues?.get(1)?.toIntOrNull() ?: -1
                if (codeMatch == null || len < 2 || len > 4194304) {
                    writeHttp(out, 400, """{"error":"bad_request"}"""); return
                }
                val reply = synchronized(gate) {
                    if (server == null || System.currentTimeMillis() > expiresAt) {
                        stopLocked(); writeHttp(out, 410, """{"error":"expired"}"""); return
                    }
                    if (!fixedEquals(codeMatch.groupValues[1], pairingCode)) {
                        writeHttp(out, 403, """{"error":"配对码错误"}"""); return
                    }
                    localSnapshot
                }
                val buf = ByteArray(len)
                var pos = 0
                while (pos < len) {
                    val n = inp.read(buf, pos, len - pos); if (n <= 0) return; pos += n
                }
                val body = String(buf, Charsets.UTF_8)
                synchronized(gate) { if (server != null) incomingSnapshot = body }
                writeHttp(out, 200, reply)
            }
        }
    }
    fun handle(args: JSONObject): JSONObject {
        val op = args.optString("op", "status")
        if (op == "discover") return discover()
        if (op == "push") return push(args)
        synchronized(gate) {
            if (server != null && System.currentTimeMillis() > expiresAt) stopLocked()
            if (op == "stop") { stopLocked(); return JSONObject().put("active", false) }
            if (op == "update") {
                if (args.has("snapshot")) localSnapshot = args.optString("snapshot", "{}")
                return JSONObject().put("active", server != null)
            }
            if (op == "start") {
                stopLocked()
                localSnapshot = args.optString("snapshot", "{}")
                if (localSnapshot.length > 4194304) return failure("数据过大")
                val customCode = args.optString("code", "").trim()
                val persistent = args.optBoolean("persistent", false)
                return try {
                    val ss = java.net.ServerSocket(0)
                    server = ss
                    pairingCode = if (customCode.matches(Regex("\\d{6}"))) customCode else generateCode()
                    expiresAt = System.currentTimeMillis() + if (persistent) 365L * 86400_000L else 5L * 60_000L
                    bindAddr = "${localLanIp()}:${ss.localPort}"
                    val addrSnap = bindAddr
                    val hostSnap = (android.os.Build.MODEL ?: "Android").take(32)
                    Thread {
                        runCatching {
                            while (!ss.isClosed) {
                                val c = ss.accept()
                                Thread { handleClient(c) }.apply { isDaemon = true }.start()
                            }
                        }
                    }.apply { isDaemon = true }.start()
                    runCatching {
                        val u = java.net.DatagramSocket(18924)
                        beacon = u
                        Thread {
                            val buf = ByteArray(256)
                            runCatching {
                                while (!u.isClosed) {
                                    val pkt = java.net.DatagramPacket(buf, buf.size)
                                    u.receive(pkt)
                                    val msg = String(pkt.data, 0, pkt.length, Charsets.US_ASCII).trim()
                                    if (msg == "PGO-SYNC-DISCOVER") {
                                        val resp = JSONObject().put("addr", addrSnap).put("host", hostSnap).toString().toByteArray(Charsets.UTF_8)
                                        u.send(java.net.DatagramPacket(resp, resp.size, pkt.address, pkt.port))
                                    }
                                }
                            }
                        }.apply { isDaemon = true }.start()
                    }
                    JSONObject().put("active", true).put("addr", bindAddr).put("code", pairingCode).put("persistent", persistent)
                } catch (_: Exception) {
                    stopLocked(); failure("无法打开局域网同步端口")
                }
            }
            val inc = incomingSnapshot
            incomingSnapshot = null
            return JSONObject().put("active", server != null).put("addr", bindAddr).put("code", pairingCode).apply {
                if (legacyPeer) { put("legacyPeer", true); legacyPeer = false }
                if (inc != null) put("incoming", inc)
            }
        }
    }
    fun discover(): JSONObject {
        val selfAddr = synchronized(gate) { bindAddr }
        val sock = java.net.DatagramSocket()
        return try {
            sock.broadcast = true
            sock.soTimeout = 400
            val probe = "PGO-SYNC-DISCOVER".toByteArray(Charsets.US_ASCII)
            val targets = linkedSetOf("255.255.255.255")
            runCatching {
                val ifaces = java.net.NetworkInterface.getNetworkInterfaces()
                while (ifaces.hasMoreElements()) {
                    val ni = ifaces.nextElement()
                    if (!ni.isUp || ni.isLoopback) continue
                    for (ia in ni.interfaceAddresses) {
                        ia.broadcast?.hostAddress?.let { if (it.indexOf(':') < 0) targets.add(it) }
                    }
                }
            }
            for (ip in targets) {
                runCatching {
                    val pkt = java.net.DatagramPacket(probe, probe.size, java.net.InetAddress.getByName(ip), 18924)
                    sock.send(pkt)
                }
            }
            val deadline = System.currentTimeMillis() + 1600L
            val buf = ByteArray(1024)
            while (System.currentTimeMillis() < deadline) {
                try {
                    val resp = java.net.DatagramPacket(buf, buf.size)
                    sock.receive(resp)
                    val json = JSONObject(String(resp.data, 0, resp.length, Charsets.UTF_8))
                    val addr = json.optString("addr").trim()
                    if (addr.isEmpty() || addr == selfAddr) continue
                    val parts = addr.split(":")
                    if (parts.size != 2 || !privateIp.matches(parts[0]) || (parts[1].toIntOrNull() ?: 0) !in 1024..65535) continue
                    return JSONObject().put("addr", addr).put("host", json.optString("host", "设备"))
                } catch (_: java.net.SocketTimeoutException) {}
            }
            failure("未发现其他开启同步的局域网设备（已排除本机），请确认对方已开启同步主机且在同一 Wi-Fi")
        } catch (_: Exception) {
            failure("局域网扫描失败，请手动输入对方地址")
        } finally {
            runCatching { sock.close() }
        }
    }
    fun push(args: JSONObject): JSONObject {
        val addr = args.optString("addr").trim()
        val selfAddr = synchronized(gate) { bindAddr }
        if (selfAddr.isNotEmpty() && addr == selfAddr) return failure("目标地址是本机，请扫描或输入另一台设备的地址")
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
            val header = "POST /sync/v2 HTTP/1.1\r\nHost: $addr\r\nX-PGo-Sync-Code: $code\r\nContent-Type: application/json\r\nContent-Length: ${payload.size}\r\nConnection: close\r\n\r\n"
            out.write(header.toByteArray(Charsets.US_ASCII))
            out.write(payload)
            out.flush()
            val raw = sock.getInputStream().readBytes()
            val text = String(raw, Charsets.UTF_8)
            val split = text.indexOf("\r\n\r\n")
            if (split < 0) return failure("电脑端响应无效")
            val statusLine = text.substringBefore("\r\n")
            val body = text.substring(split + 4)
            if (statusLine.contains(" 404 ") || statusLine.contains(" 426 ")) return failure("同步版本不兼容，请升级两端 PGo")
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
