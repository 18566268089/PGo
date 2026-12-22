package app.pgo.mobile

import android.graphics.BitmapFactory
import android.util.LruCache
import android.webkit.WebResourceResponse
import java.io.ByteArrayOutputStream
import java.net.URI
import java.net.URL
import java.util.concurrent.Semaphore
import javax.net.ssl.HttpsURLConnection

// Keep in sync with the XV adapter. Only individual frames are supported.
private val xvFramePath=Regex("""/[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}/[0-9]{1,3}/xv_[0-9]{1,3}_t[.]jpg""")
internal fun isXvCoverPath(uri:URI):Boolean =
    (uri.path.startsWith("/videos/thumbs") && uri.path.split('/').none{it==".."}) || xvFramePath.matches(uri.rawPath)

internal object Covers {
    private const val maxBytes=4*1024*1024
    private val slots=Semaphore(5)
    private data class Image(val mime:String,val bytes:ByteArray)
    private val cache=object:LruCache<String,Image>(16*1024*1024){
        override fun sizeOf(key:String,value:Image)=value.bytes.size
    }
    private val imgPath=Regex(""".*\.(?:jpe?g|webp|png|avif)$""",RegexOption.IGNORE_CASE)
    private val ipv4Host=Regex("""\d{1,3}(?:\.\d{1,3}){3}""")
    private fun isPublicHost(host:String)=host.contains('.')&&host!="localhost"&&!host.endsWith(".local")&&!host.endsWith(".internal")&&!ipv4Host.matches(host)&&!host.contains(':')
    private fun allowed(url:URL):Boolean {
        val uri=url.toURI()
        val host=uri.host?.lowercase()?:return false
        if(uri.scheme!="https"||uri.userInfo!=null||uri.port !in listOf(-1,443)||uri.toString().length>4096)return false
        if(host.endsWith(".xvideos-cdn.com"))return isXvCoverPath(uri)
        if(host.endsWith(".eporner.com"))return uri.path.startsWith("/thumbs/")&&uri.path.split('/').none{it==".."}
        if(listOf("jable.tv","mushroomtrack.com","saawsedge.com","fourhoi.com","fivetiu.com","sixyik.com","surrit.com","b-cdn.net","cloudfront.net").any{host==it||host.endsWith("."+it)}||Regex("""(?:^|\.)missav[a-z0-9-]*\.[a-z]{2,6}""").matches(host)||JavFeed.isAllowedCoverHost(host))return true
        if(listOf("phncdn.com","phprcdn.com").any{host==it||host.endsWith("."+it)})return true
        return host in listOf("www.pornhub.com","pornhub.com")&&uri.path.startsWith("/pics/")&&uri.path.split('/').none{it==".."}
    }
    private fun response(code:String,image:Image?=null)=WebResourceResponse(
        image?.mime?:"text/plain",null,if(image==null)502 else 200,if(image==null)"Unavailable" else "OK",
        mapOf("X-PGo-Cover" to code,"Cache-Control" to "no-store","X-Content-Type-Options" to "nosniff"),
        (image?.bytes?:ByteArray(0)).inputStream()
    )
    private var disk:CoverDisk?=null
    @Volatile private var epoch=0L
    fun initDisk(root:java.io.File){if(disk==null)disk=CoverDisk(root)}
    @Synchronized fun clear():Boolean{
        epoch++;cache.evictAll();return disk?.clear()?:true
    }
    fun get(address:String,persist:Boolean):WebResourceResponse {
        val stamp=epoch
        cache.get(address)?.let{return response("cache",it)}
        if(!slots.tryAcquire())return response("busy")
        try {
            var url=URI(address).toURL()
            val xv=url.host.lowercase().endsWith(".xvideos-cdn.com")
            val ep=url.host.lowercase().endsWith(".eporner.com")
            val ph=listOf("phncdn.com","phprcdn.com","pornhub.com").any{url.host.lowercase()==it||url.host.lowercase().endsWith("."+it)}
            val jb=listOf("jable.tv","mushroomtrack.com","saawsedge.com").any{url.host.lowercase()==it||url.host.lowercase().endsWith("."+it)}
            val ma=!xv&&!ep&&!ph&&!jb
            if(persist&&allowed(url))disk?.read(address)?.let{bytes->
                val opts=BitmapFactory.Options().apply{inJustDecodeBounds=true}
                BitmapFactory.decodeByteArray(bytes,0,bytes.size,opts)
                opts.outMimeType?.let{mime->
                    val img=Image(mime,bytes)
                    synchronized(this){if(stamp==epoch)cache.put(address,img)}
                    return response("disk",img)
                }
            }
            repeat(3){
                if(!allowed(url))return response("invalid")
                if(url.host.lowercase().endsWith(".xvideos-cdn.com")!=xv||url.host.lowercase().endsWith(".eporner.com")!=ep)return response("redirect")
                val c=url.openConnection() as HttpsURLConnection
                try {
                    c.instanceFollowRedirects=false
                    c.useCaches=false
                    c.connectTimeout=4000;c.readTimeout=5000
                    c.setRequestProperty("Referer",if(xv)"https://www.xvideos.com/" else if(ep)"https://www.eporner.com/" else if(jb)"https://jable.tv/" else if(ma)"https://missav.ws/" else "https://www.pornhub.com/")
                    c.setRequestProperty("Accept","image/webp,image/jpeg,image/png,image/*;q=0.7")
                    c.setRequestProperty("User-Agent",if(jb||ma)JavFeed.userAgent() else "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36")
                    if(jb||ma)JavFeed.cookieFor(url)?.let{c.setRequestProperty("Cookie",it)}
                    val status=c.responseCode
                    if(status in 300..399){
                        url=URL(url,c.getHeaderField("Location")?:return response("redirect"))
                        return@repeat
                    }
                    if(status!=200)return response("HTTP$status")
                    if(c.contentLengthLong>maxBytes)return response("size")
                    val out=ByteArrayOutputStream()
                    c.inputStream.use{stream->
                        val block=ByteArray(16384)
                        while(true){
                            val n=stream.read(block)
                            if(n<0)break
                            if(n+out.size()>maxBytes)return response("size")
                            out.write(block,0,n)
                        }
                    }
                    val bytes=out.toByteArray()
                    val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true}
                    BitmapFactory.decodeByteArray(bytes,0,bytes.size,bounds)
                    val mime=bounds.outMimeType?:return response("format")
                    if(mime !in listOf("image/jpeg","image/png","image/webp","image/gif","image/avif")||
                        bounds.outWidth<16||bounds.outHeight<16||bounds.outWidth.toLong()*bounds.outHeight>16000000L)
                        return response("format")
                    val image=Image(mime,bytes)
                    synchronized(this){
                        if(stamp==epoch){
                            cache.put(address,image)
                            if(persist)disk?.save(address,bytes)
                        }
                    }
                    return response("ok",image)
                }finally{c.disconnect()}
            }
            return response("redirect")
        }catch(_:java.net.SocketTimeoutException){return response("timeout")}
        catch(_:java.net.UnknownHostException){return response("dns")}
        catch(_:javax.net.ssl.SSLException){return response("tls")}
        catch(_:Exception){return response("network")}
        finally{slots.release()}
    }
}
