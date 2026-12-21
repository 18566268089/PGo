package app.pgo.mobile

import java.net.URL
import java.net.URLStreamHandler
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

// Standalone JVM test. All HTTP(S) requests are handled in memory.
fun failure(reason:String)=JSONObject().put("error",reason)
private val requests=mutableListOf<String>()
private var overrideStatus=0
private class Reply(url:URL):HttpsURLConnection(url) {
    override fun connect() {}
    override fun disconnect() {}
    override fun usingProxy()=false
    override fun getCipherSuite()="offline"
    override fun getLocalCertificates()=null
    override fun getServerCertificates()=null
    override fun getResponseCode():Int {
        check(!instanceFollowRedirects && url.protocol=="https" && url.host=="www.xvideos.com")
        requests.add(url.file)
        return when {
            url.file.startsWith("/?p=")->302
            url.file=="/new"->404
            overrideStatus!=0->overrideStatus
            else->200
        }
    }
    override fun getHeaderField(name:String?)=if(name=="Location") "https://www.xvideos.com/" else null
    override fun getContentType()="text/html"
    override fun getInputStream()="<main>sample</main>".byteInputStream()
}

fun main(){
    URL.setURLStreamHandlerFactory { scheme->
        if(scheme!="https"&&scheme!="http")null else object:URLStreamHandler(){
            override fun openConnection(url:URL)=Reply(url)
        }
    }
    fun read(kind:String,n:Int,value:String=""):JSONObject {
        requests.clear()
        return XvFeed.load(JSONObject().put("kind",kind).put("page",n).put("value",value),"TestWebView")
    }
    // The dashboard labels /new/1 as page 2 and /new/2 as page 3.
    for((kind,paths) in listOf("home" to listOf("/","/new/1","/new/2","/new/3","/new/4"),
                             "fresh" to listOf("/new/1","/new/2","/new/3"))){
        for((index,path) in paths.withIndex()){
            val result=read(kind,index+1)
            check(requests==listOf(path)){"$kind page ${index+1} expected $path got $requests"}
            check(result.getString("html").contains("sample"))
        }
    }
    check(read("search",2,"private-query").getString("trace").contains("private-query").not())
    check(requests==listOf("/?k=private-query&p=1"))
    read("category",2,"Sample-23")
    check(requests==listOf("/c/Sample-23/1"))
    for(profile in listOf("profiles/studio","channels/studio","models/studio","studio-23")){
        check(read("publisher",1,profile).getString("trace").contains(profile).not())
        check(requests==listOf("/$profile"))
        for(tab in listOf("/uploads/","/videos")){
            check(xvPublisherPath(profile,1,tab)=="/$profile$tab")
        }
        for(tab in listOf("/likes","/videos?private","/uploads/1","//videos","/other/videos")){
            check(runCatching{xvPublisherPath(profile,1,tab)}.isFailure)
        }
        for(suffix in listOf("/videos/1","/uploads/latest/1/","?page=2","/?p=1")){
            check(xvPublisherPath(profile,2,suffix)=="/$profile$suffix")
        }
    }
    for(bad in listOf("","profiles/no/extra","../profiles/name","login","account","channels","videos","video123","200",
                      "https://outside.invalid","channels/wrong?private","profiles/%2e","/profiles/valid","profiles/one#x")){
        check(runCatching{xvPublisherPath(bad,1,"")}.isFailure)
    }
    for(bad in listOf("/3","/?p=1&token=fake","/uploads/../other","?page=0","/videos/2?x","/likes/2","/videos/2#x")){
        check(runCatching{xvPublisherPath("profiles/studio",2,bad)}.isFailure)
    }
    val author=XvRedirects("https://www.xvideos.com/profiles/studio",preservePage=true)
    check(author.follow("https://www.xvideos2.com/profiles/studio/")==null)
    for(wrong in listOf("/profiles/other","/channels/studio","/profiles/studio/videos/1","/?k=private","/")){
        check(author.follow(wrong)!=null)
        check(author.current.path=="/profiles/studio/")
        check(!author.destination.contains("studio"))
    }
    overrideStatus=302
    val mismatch=read("publisher",1,"profiles/studio")
    check(mismatch.getString("error").contains("已拒绝"))
    check(requests==listOf("/profiles/studio"))
    overrideStatus=429
    check(read("publisher",1,"profiles/studio").getInt("retryAfter")>0)
    for(status in listOf(302,404)){
        overrideStatus=status
        val result=read("home",4)
        check(requests==listOf("/new/3"))
        check(result.getString("error").contains("HTTP $status"))
        check(result.getString("trace").contains("HTTP $status"))
    }
    println("PASS XV native home pages 1-5, fresh pages 1-3, search, category, publisher paths, redirect isolation and 404")
}
