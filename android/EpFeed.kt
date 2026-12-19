package app.pgo.mobile

import java.net.URL
import java.net.URLEncoder
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

internal object EpFeed {
    private val videoId=Regex("[a-zA-Z0-9]{1,80}")
    private var retryAt=0L
    private var retryStatus=503
    fun address(a:JSONObject):String {
        val params=linkedMapOf<String,String>()
        val value=a.optString("value")
        val path=when(a.getString("kind")){
            "categories"->"categories"
            "performers"->{
                params["page"]=a.getInt("page").also{require(it in 1..100000)}.toString()
                params["per_page"]="30"
                "pornstars"
            }
            "detail","status"->{
                val status=a.getString("kind")=="status"
                require(videoId.matches(value))
                params["id"]=value
                if(!status){
                    params["fields"]="pornstars,categories,quality"
                    params["thumbs"]="all"
                }
                if(status)"video/status" else "video/id"
            }
            "removed"->{
                params["per_page"]="1000"
                if(a.has("after"))params["after"]=a.getString("after").also{require(it.length in 1..2048)}
                else params["since"]=a.getLong("since").also{require(it>0)}.toString()
                "video/removed"
            }
            "list"->{
                params["query"]=value.ifBlank{"all"}.also{require(it.length<=256)}
                params["per_page"]="30"
                params["page"]=a.getInt("page").also{require(it in 1..999)}.toString()
                params["order"]=when(a.optString("sort")){
                    "weekly"->"top-weekly"
                    "featured"->"top-rated"
                    else->"latest"
                }
                params["fields"]="pornstars,categories,quality"
                params["thumbs"]="default"
                params["thumbsize"]="medium"
                params["gay"]=a.optString("gay","0").also{require(it in listOf("0","1","2"))}
                "video/search"
            }
            else->error("不支持的 EP 请求")
        }
        return "https://www.eporner.com/api/v2/$path/"+if(params.isEmpty())"" else
            params.entries.joinToString("&","?"){it.key+"="+URLEncoder.encode(it.value,"UTF-8")}
    }
    private fun cacheSeconds(conn:HttpsURLConnection):Int {
        val controls=conn.getHeaderField("Cache-Control")?.lowercase()?.split(',')?.map{it.trim()}?:return 0
        if(controls.any{it=="no-store"||it.startsWith("no-cache")})return 0
        val ttl=controls.firstOrNull{it.startsWith("max-age=")}?.substringAfter('=')?.toIntOrNull()?:return 0
        val age=conn.getHeaderFieldInt("Age",0).coerceAtLeast(0)
        return (ttl.coerceIn(0,3600)-age).coerceAtLeast(0)
    }
    private fun cooldown():JSONObject {
        val seconds=((retryAt-System.currentTimeMillis()+999)/1000).coerceAtLeast(1)
        return failure("EP HTTP $retryStatus · 请在 ${seconds} 秒后重试").put("retryAfter",seconds)
    }
    // The UI and removal job share one request lane, even after a WebView cancellation.
    @Synchronized fun load(a:JSONObject):JSONObject {
        if(System.currentTimeMillis()<retryAt)return cooldown()
        val conn=URL(address(a)).openConnection() as HttpsURLConnection
        try{
            conn.instanceFollowRedirects=false
            conn.useCaches=false
            conn.connectTimeout=5500;conn.readTimeout=10000
            conn.setRequestProperty("Accept","application/json")
            val status=conn.responseCode
            if(status==503||status==429){
                val now=System.currentTimeMillis()
                val seconds=conn.getHeaderField("Retry-After")?.trim()?.toIntOrNull()
                retryAt=if(seconds!=null)now+seconds.coerceAtLeast(1)*1000L
                        else conn.getHeaderFieldDate("Retry-After",now+60000L).coerceAtLeast(now+1000L)
                retryStatus=status
                return cooldown()
            }
            if(status!=200)return failure("EP HTTP $status")
            val body=StringBuilder()
            conn.inputStream.bufferedReader().use{reader->
                val buf=CharArray(8192)
                while(true){
                    val n=reader.read(buf)
                    if(n<0)break
                    if(body.length+n>2000000)return failure("EP 响应过大")
                    body.append(buf,0,n)
                }
            }
            if(body.toString().trim()=="[]")return failure("EP 视频暂不可用")
            return JSONObject(body.toString()).put("site","eporner").put("cacheSeconds",cacheSeconds(conn))
        }catch(e:Exception){return failure("EP 请求失败")}
        finally{conn.disconnect()}
    }
}
