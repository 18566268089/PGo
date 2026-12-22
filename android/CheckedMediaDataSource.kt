package app.pgo.mobile

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.datasource.BaseDataSource
import androidx.media3.datasource.DataSpec
import java.io.EOFException
import java.io.IOException
import java.io.InputStream
import java.net.URL
import javax.net.ssl.HttpsURLConnection

// Media3 opens playlists, audio and segments separately. Check each hop before connecting.
internal class CheckedMediaDataSource(private val task:Transfer):BaseDataSource(true){
    private var connection:HttpsURLConnection?=null
    private var stream:InputStream?=null
    private var remaining=-1L
    private var opened=false
    override fun getUri():Uri?=connection?.url?.let{Uri.parse(it.toString())}
    override fun open(spec:DataSpec):Long {
        transferInitializing(spec)
        var url=URL(spec.uri.toString())
        try{
            repeat(5){
                task.checkActive()
                if(!task.allowed(url))throw IOException("媒体地址不属于当前来源")
                val c=url.openConnection() as HttpsURLConnection
                connection=c
                c.instanceFollowRedirects=false
                c.connectTimeout=5000
                c.readTimeout=10000
                c.setRequestProperty("User-Agent",if(task.site=="jable"||task.site=="missav")JavFeed.userAgent() else YtPlaybackResolver.USER_AGENT)
                c.setRequestProperty("Referer",task.page)
                if(task.site=="jable"||task.site=="missav"){
                    runCatching{URL(task.page)}.getOrNull()?.let{u->
                        c.setRequestProperty("Origin","${u.protocol}://${u.host}")
                    }
                    JavFeed.cookieFor(url)?.let{c.setRequestProperty("Cookie",it)}
                }
                c.setRequestProperty("Accept-Encoding","identity")
                if(spec.position>0||spec.length>=0){
                    val end=if(spec.length<0)"" else (spec.position+spec.length-1).toString()
                    c.setRequestProperty("Range","bytes="+spec.position+"-"+end)
                }
                val code=c.responseCode
                if(code in listOf(301,302,303,307,308)){
                    url=URL(url,c.getHeaderField("Location")?:throw IOException("缺少跳转地址"))
                    c.disconnect();connection=null
                    return@repeat
                }
                if(code==416&&c.getHeaderField("Content-Range")=="bytes */"+spec.position){
                    remaining=0
                }else{
                    if(code!=200&&code!=206)throw IOException("媒体请求失败 HTTP "+code)
                    if(task.site!="ph"&&c.contentType?.substringBefore(';')?.trim()?.lowercase() in listOf("text/html","application/json"))
                        throw IOException("未返回视频流")
                    if(code==206&&c.getHeaderField("Content-Range")?.startsWith("bytes "+spec.position+"-")!=true)
                        throw IOException("媒体返回位置错误")
                    val input=c.inputStream
                    stream=input
                    val skip=if(code==200)spec.position else 0L
                    var left=skip
                    while(left>0){
                        task.checkActive()
                        val n=input.skip(left)
                        if(n>0)left-=n else if(input.read()<0)throw EOFException() else left--
                    }
                    remaining=when{
                        spec.length>=0->spec.length
                        c.contentLengthLong>=0->c.contentLengthLong-skip
                        else->-1L
                    }
                }
                opened=true
                transferStarted(spec)
                return remaining
            }
            throw IOException("媒体跳转次数过多")
        }catch(e:Exception){
            close()
            throw if(e is IOException)e else IOException(e)
        }
    }
    override fun read(buffer:ByteArray,offset:Int,length:Int):Int{
        task.checkActive()
        if(length==0)return 0
        if(remaining==0L)return C.RESULT_END_OF_INPUT
        val n=stream!!.read(buffer,offset,if(remaining<0)length else minOf(length.toLong(),remaining).toInt())
        if(n<0){
            if(remaining>0)throw EOFException()
            return C.RESULT_END_OF_INPUT
        }
        if(remaining>0)remaining-=n
        bytesTransferred(n)
        return n
    }
    override fun close(){
        try{stream?.close()}finally{
            stream=null
            connection?.disconnect();connection=null
            if(opened){opened=false;transferEnded()}
        }
    }
}
