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
    for(status in listOf(302,404)){
        overrideStatus=status
        val result=read("home",4)
        check(requests==listOf("/new/3"))
        check(result.getString("error").contains("HTTP $status"))
        check(result.getString("trace").contains("HTTP $status"))
    }
    println("PASS XV native home pages 1-5, fresh pages 1-3, search, category, redirect reset and 404")
}
