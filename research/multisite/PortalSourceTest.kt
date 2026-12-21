package app.pgo.mobile

import java.io.ByteArrayInputStream
import java.net.URL
import java.net.URLStreamHandler
import java.security.cert.Certificate
import javax.net.ssl.HttpsURLConnection

// JVM-only integration of the real Transfer, Hls and MediaPolicy with fixed in-memory manifests.
// Run in its own JVM so the handler never affects other test cases.
fun main(){
    val opens=mutableListOf<String>()
    val master="#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=1920x1080,BANDWIDTH=2000\nhigh\n"+
        "#EXT-X-STREAM-INF:RESOLUTION=1280x720,BANDWIDTH=1000\nmid"
    val vod="#EXTM3U\n#EXTINF:3,\nclip.ts\n#EXT-X-ENDLIST"
    val fixtures=mapOf("/master" to master,"/high" to vod,"/mid" to vod,
        "/encrypted" to "#EXTM3U\n#EXT-X-KEY:METHOD=AES-128\n#EXT-X-ENDLIST",
        "/live" to "#EXTM3U\n#EXTINF:3,\nx.ts",
        "/offsite" to "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nhttps://other.invalid/video")
    URL.setURLStreamHandlerFactory{scheme->
        if(scheme!="https")null else object:URLStreamHandler(){
            override fun openConnection(u:URL):HttpsURLConnection{
                opens.add(u.path)
                check(u.host=="edge.eporner.com"||u.host=="edge.xvideos-cdn.com")
                return object:HttpsURLConnection(u){
                    override fun connect(){}
                    override fun disconnect(){}
                    override fun usingProxy()=false
                    override fun getCipherSuite()="fixture"
                    override fun getServerCertificates()=emptyArray<Certificate>()
                    override fun getLocalCertificates()=emptyArray<Certificate>()
                    override fun getResponseCode():Int{
                        val site=if(u.host=="edge.eporner.com")"eporner" else "xv"
                        check(getRequestProperty("Referer")==MediaPolicy.reference(site,"same123"))
                        return 200
                    }
                    override fun getInputStream()=ByteArrayInputStream(fixtures.getValue(u.path).toByteArray())
                }
            }
        }
    }
    for((site,host) in mapOf("eporner" to "edge.eporner.com","xv" to "edge.xvideos-cdn.com")){
        val job=Transfer("same123",site){}
        fun src(path:String,height:Int=0)=Source(URL("https://$host/$path"),height,height==0)
        opens.clear()
        val mixed=listOf(src("1080.mp4",1080),src("720.mp4",720),src("master"))
        check(job.portalSource(mixed,720).second.height==720)
        check(job.portalSource(mixed,Int.MAX_VALUE).second.height==1080)
        check(runCatching{job.fastSources()}.isFailure&&runCatching{job.sources()}.isFailure)
        check(opens.isEmpty())
        val (choices,stream)=job.portalSource(listOf(src("master")),720)
        check(choices.map{it.height}==listOf(1080,720)&&stream.url.path=="/mid")
        check(opens==listOf("/master","/mid"))
        for(bad in listOf("encrypted","live","offsite"))check(runCatching{job.portalSource(listOf(src(bad)),720)}.isFailure)
        check("/video" !in opens)
        job.stop()
        check(runCatching{job.portalSource(mixed,720)}.isFailure)
    }
    println("PASS EP/XV progressive, VOD, no PH fallback, live/encrypted/foreign playlist rejection and cancel")
}
