package app.pgo.mobile

import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

object CloudSync {
    private const val API = "https://api.github.com"
    private const val UA = "PGo-CloudSync/1.0"
    private val REPO_RE = Regex("""^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$""")
    private val PATH_RE = Regex("""^[A-Za-z0-9_./-]{1,180}$""")
    private val BRANCH_RE = Regex("""^[A-Za-z0-9_./-]{1,80}$""")

    private data class Resp(val code: Int, val body: String, val etag: String)

    private fun validPath(path: String): Boolean =
        PATH_RE.matches(path) && !path.startsWith("/") && !path.contains("..")

    private fun encodePath(path: String): String =
        path.split('/').joinToString("/") { URLEncoder.encode(it, "UTF-8").replace("+", "%20") }

    private fun request(
        method: String,
        urlStr: String,
        token: String,
        bodyJson: String? = null,
        etag: String = ""
    ): Resp {
        val conn = URL(urlStr).openConnection() as HttpURLConnection
        try {
            conn.requestMethod = method
            conn.connectTimeout = 12000
            conn.readTimeout = 20000
            conn.useCaches = false
            conn.setRequestProperty("User-Agent", UA)
            conn.setRequestProperty("Accept", "application/vnd.github+json")
            conn.setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
            conn.setRequestProperty("Authorization", "Bearer $token")
            if (etag.isNotEmpty()) conn.setRequestProperty("If-None-Match", etag)
            if (bodyJson != null) {
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(bodyJson) }
            }
            val code = conn.responseCode
            val respEtag = conn.getHeaderField("ETag") ?: ""
            val stream = if (code in 200..399) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { reader ->
                val sb = StringBuilder()
                val buf = CharArray(8192)
                while (true) {
                    val n = reader.read(buf)
                    if (n < 0) break
                    if (sb.length + n > 12_000_000) throw java.io.IOException("响应过大")
                    sb.append(buf, 0, n)
                }
                sb.toString()
            } ?: ""
            return Resp(code, text, respEtag)
        } finally {
            conn.disconnect()
        }
    }

    private fun decodeBase64Content(raw: String): String {
        val clean = raw.replace("\n", "").replace("\r", "").trim()
        return String(Base64.decode(clean, Base64.DEFAULT), Charsets.UTF_8)
    }

    private fun readErrorMessage(resp: Resp): String {
        val msg = runCatching { JSONObject(resp.body).optString("message", "") }.getOrDefault("")
        return when (resp.code) {
            401 -> "GitHub Token 无效或已过期（HTTP 401）"
            403 -> "GitHub 权限不足或触发限流（HTTP 403${if (msg.isNotEmpty()) ": $msg" else ""}）"
            404 -> "仓库或文件路径不存在（HTTP 404）"
            409, 422 -> "云端文件已被其他设备更新（冲突）"
            else -> "GitHub 请求失败 HTTP ${resp.code}${if (msg.isNotEmpty()) ": $msg" else ""}"
        }
    }

    private fun testRepo(repo: String, token: String, branch: String, path: String): JSONObject {
        val r = request("GET", "$API/repos/$repo", token)
        if (r.code != 200) return JSONObject().put("ok", false).put("error", readErrorMessage(r))
        val obj = JSONObject(r.body)
        val isPrivate = obj.optBoolean("private", false)
        val defBranch = branch.ifEmpty { obj.optString("default_branch", "main") }
        val refQuery = if (defBranch.isNotEmpty()) "?ref=${URLEncoder.encode(defBranch, "UTF-8")}" else ""
        val fileResp = request("GET", "$API/repos/$repo/contents/${encodePath(path)}$refQuery", token)
        val exists = fileResp.code == 200
        val fileObj = if (exists) runCatching { JSONObject(fileResp.body) }.getOrNull() else null
        return JSONObject()
            .put("ok", true)
            .put("privateRepo", isPrivate)
            .put("defaultBranch", defBranch)
            .put("exists", exists)
            .put("sha", fileObj?.optString("sha", "") ?: "")
            .put("size", fileObj?.optLong("size", 0L) ?: 0L)
    }

    private fun pull(repo: String, token: String, branch: String, path: String, etag: String): JSONObject {
        val refQuery = if (branch.isNotEmpty()) "?ref=${URLEncoder.encode(branch, "UTF-8")}" else ""
        val r = request("GET", "$API/repos/$repo/contents/${encodePath(path)}$refQuery", token, null, etag)
        if (r.code == 304) return JSONObject().put("ok", true).put("notModified", true).put("etag", etag)
        if (r.code == 404) return JSONObject().put("ok", true).put("notFound", true)
        if (r.code != 200) return JSONObject().put("ok", false).put("error", readErrorMessage(r))
        val obj = JSONObject(r.body)
        val sha = obj.optString("sha", "")
        var content = ""
        val rawB64 = obj.optString("content", "")
        if (rawB64.isNotEmpty() && obj.optString("encoding") == "base64") {
            content = decodeBase64Content(rawB64)
        } else if (sha.isNotEmpty()) {
            // Files > 1MB use Git Blob API
            val blobResp = request("GET", "$API/repos/$repo/git/blobs/$sha", token)
            if (blobResp.code != 200) return JSONObject().put("ok", false).put("error", readErrorMessage(blobResp))
            val blobObj = JSONObject(blobResp.body)
            content = decodeBase64Content(blobObj.optString("content", ""))
        }
        return JSONObject()
            .put("ok", true)
            .put("sha", sha)
            .put("etag", r.etag)
            .put("size", obj.optLong("size", content.length.toLong()))
            .put("content", content)
    }

    private fun push(repo: String, token: String, branch: String, path: String, content: String, sha: String, message: String): JSONObject {
        val b64 = Base64.encodeToString(content.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
        val payload = JSONObject()
            .put("message", message.ifEmpty { "sync(Android): update backup" })
            .put("content", b64)
        if (sha.isNotEmpty()) payload.put("sha", sha)
        if (branch.isNotEmpty()) payload.put("branch", branch)
        val r = request("PUT", "$API/repos/$repo/contents/${encodePath(path)}", token, payload.toString())
        if (r.code == 409 || r.code == 422) {
            return JSONObject().put("ok", false).put("conflict", true).put("error", readErrorMessage(r))
        }
        if (r.code != 200 && r.code != 201) {
            return JSONObject().put("ok", false).put("error", readErrorMessage(r))
        }
        val obj = runCatching { JSONObject(r.body) }.getOrNull()
        val newSha = obj?.optJSONObject("content")?.optString("sha", "") ?: ""
        val commitSha = obj?.optJSONObject("commit")?.optString("sha", "") ?: ""
        return JSONObject()
            .put("ok", true)
            .put("sha", newSha)
            .put("etag", r.etag)
            .put("commitSha", commitSha)
    }

    private fun listSnapshots(repo: String, token: String, branch: String, dir: String): JSONObject {
        val refQuery = if (branch.isNotEmpty()) "?ref=${URLEncoder.encode(branch, "UTF-8")}" else ""
        val r = request("GET", "$API/repos/$repo/contents/${encodePath(dir)}$refQuery", token)
        if (r.code == 404) return JSONObject().put("ok", true).put("files", JSONArray())
        if (r.code != 200) return JSONObject().put("ok", false).put("error", readErrorMessage(r))
        val arr = runCatching { JSONArray(r.body) }.getOrElse { JSONArray() }
        val out = JSONArray()
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            if (item.optString("type") != "file") continue
            out.put(
                JSONObject()
                    .put("name", item.optString("name", ""))
                    .put("path", item.optString("path", ""))
                    .put("sha", item.optString("sha", ""))
                    .put("size", item.optLong("size", 0L))
            )
        }
        return JSONObject().put("ok", true).put("files", out)
    }

    private fun deleteFile(repo: String, token: String, branch: String, path: String, sha: String, message: String): JSONObject {
        val payload = JSONObject()
            .put("message", message.ifEmpty { "sync(Android): prune old snapshot" })
            .put("sha", sha)
        if (branch.isNotEmpty()) payload.put("branch", branch)
        val r = request("DELETE", "$API/repos/$repo/contents/${encodePath(path)}", token, payload.toString())
        if (r.code != 200 && r.code != 204 && r.code != 404) {
            return JSONObject().put("ok", false).put("error", readErrorMessage(r))
        }
        return JSONObject().put("ok", true)
    }

    fun handle(args: JSONObject): JSONObject {
        val op = args.optString("op", "")
        val repo = args.optString("repo", "").trim()
        val token = args.optString("token", "").trim()
        val branch = args.optString("branch", "").trim()
        val path = args.optString("path", "pgo-sync.enc.json").trim()
        if (!REPO_RE.matches(repo)) return JSONObject().put("ok", false).put("error", "仓库名格式应为 用户名/仓库名")
        if (token.length < 10) return JSONObject().put("ok", false).put("error", "请填写有效的 GitHub Token")
        if (branch.isNotEmpty() && !BRANCH_RE.matches(branch)) return JSONObject().put("ok", false).put("error", "分支名称无效")
        if (op != "listSnapshots" && !validPath(path)) return JSONObject().put("ok", false).put("error", "备份文件路径无效")
        return try {
            when (op) {
                "test" -> testRepo(repo, token, branch, path)
                "pull" -> pull(repo, token, branch, path, args.optString("etag", "").trim())
                "push" -> push(repo, token, branch, path, args.optString("content", ""), args.optString("sha", "").trim(), args.optString("message", ""))
                "listSnapshots" -> {
                    val dir = args.optString("dir", "snapshots").trim()
                    if (!validPath(dir)) return JSONObject().put("ok", false).put("error", "快照目录无效")
                    listSnapshots(repo, token, branch, dir)
                }
                "deleteFile" -> deleteFile(repo, token, branch, path, args.optString("sha", "").trim(), args.optString("message", ""))
                else -> JSONObject().put("ok", false).put("error", "不支持的云同步操作")
            }
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", "云同步网络异常：${e.message ?: "请检查网络或代理"}")
        }
    }
}
