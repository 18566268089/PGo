package app.pgo.mobile

import java.io.*
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import org.json.JSONArray
import org.json.JSONTokener
import android.media.*

class Transfer(val id:String,val site:String="ph",val report:(String)->Unit){
    val key=MediaPolicy.key(site,id)
    @Volatile var stopped=false
    @Volatile private var connection:HttpsURLConnection?=null
    fun stop(){ stopped=true; val c=connection; if(c!=null)Thread{c.disconnect()}.start() }
    fun checkActive(){if(stopped)throw InterruptedIOException()}
    val page=MediaPolicy.reference(site,id)
    fun allowed(u:URL)=MediaPolicy.allowed(site,u)
    private fun <T> read(start:URL,offset:Long=0,validator:String="",gzip:Boolean=false,pageOnly:Boolean=false,use:(HttpsURLConnection)->T):T {
        var u=start
        repeat(5){
            checkActive()
            require(MediaPolicy.allowed(site,u,pageOnly)){"不支持此媒体域名"}
            val c=u.openConnection() as HttpsURLConnection
            connection=c
            try{
                c.instanceFollowRedirects=false
                c.connectTimeout=10000;c.readTimeout=15000
                c.setRequestProperty("User-Agent",if(site=="jable"||site=="missav")JavFeed.userAgent() else "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36")
                if(!gzip||offset>0)c.setRequestProperty("Accept-Encoding","identity")
                c.setRequestProperty("Referer",page)
                if(offset>0){
                    c.setRequestProperty("Range","bytes="+offset+"-")
                    c.setRequestProperty("If-Range",validator)
                }
                val status=c.responseCode
                if(status in listOf(301,302,303,307,308)){
                    u=URL(u,c.getHeaderField("Location")?:error("缺少跳转地址"));return@repeat
                }
                if(status!=200 && !(offset>0&&status==206))error("媒体请求失败 HTTP "+status)
                return use(c)
            }finally{connection=null;c.disconnect()}
        }
        error("来源跳转次数过多")
    }
    private fun text(u:URL,pageOnly:Boolean=false)=read(u,gzip=true,pageOnly=pageOnly){c->body(c)}
    private fun body(c:HttpsURLConnection):String {
        val result=StringBuilder()
        c.inputStream.bufferedReader().use{r->
            val buf=CharArray(16384)
            while(true){
                checkActive()
                val n=r.read(buf);if(n<0)break
                require(result.length+n<=8000000){"来源信息过大"}
                result.append(buf,0,n)
            }
        }
        return result.toString()
    }
    private val hls=Hls { u->read(u,gzip=true){c->
        val lines=body(c).removePrefix("\uFEFF").trim().lines().map{it.trim()}.filter{it.isNotEmpty()}
        require(lines.firstOrNull()=="#EXTM3U"){"播放列表无效"}
        val allowAes=site=="jable"||site=="missav"
        require(lines.none{it.startsWith("#EXT-X-KEY:")&&it.substringAfter(":").split(",").none{field->field=="METHOD=NONE"||(allowAes&&field=="METHOD=AES-128")}||it.startsWith("#EXT-X-SESSION-KEY")}){"不支持加密视频"}
        require(lines.none{it.startsWith("#EXT-X-BYTERANGE")||it.startsWith("#EXT-X-I-FRAMES-ONLY")}){"不支持此分片格式"}
        Manifest(c.url,lines)
    }}
    fun fastSources():List<Source>{
        require(MediaPolicy.native(site,id))
        val list=mutableListOf<Source>()
        val visited=mutableSetOf<String>()
        for(address in listOf("https://www.pornhub.com/embed/"+id,page)){
            val html=try{text(URL(address),pageOnly=true)}catch(e:Exception){if(address!=page)continue else throw e}
            for(match in Regex("""["']mediaDefinitions["']\s*:\s*(?=\[)""").findAll(html).take(1)){
                val rows=runCatching{JSONTokener(html.substring(match.range.last+1)).nextValue() as JSONArray}.getOrNull()?:continue
                for(i in 0 until minOf(rows.length(),60)){
                    val row=rows.optJSONObject(i)?:continue
                    val raw=row.optString("videoUrl").replace("&amp;","&")
                    val u=runCatching{URL(raw)}.getOrNull()?:continue
                    if(!allowed(u)||!visited.add(raw))continue
                    val height=row.optString("quality").removeSuffix("p").toIntOrNull()?:0
                    val fmt=row.optString("format").lowercase()
                    when{
                        u.path.endsWith(".m3u8",true)||fmt=="hls" -> list.add(Source(u,height,true))
                        u.path.endsWith(".mp4",true)||(fmt=="mp4"&&!u.host.endsWith(".pornhub.com")&&height>0) -> list.add(Source(u,height,false))
                    }
                }
            }
            if(list.isNotEmpty())break
        }
        checkActive()
        require(list.isNotEmpty()){"未找到公开可播放的视频"}
        return list.distinctBy{Triple(it.url.toString(),it.height,it.hls)}
    }
    fun pickFast(choices:List<Source>,limit:Int):Source{
        val under=choices.filter{it.height in 1..limit}.sortedWith(compareByDescending<Source>{it.height}.thenBy{!it.hls})
        if(under.isNotEmpty())return under.first()
        val adaptive=choices.filter{it.height==0&&it.hls}
        if(adaptive.isNotEmpty())return adaptive.first()
        return choices.minByOrNull{if(it.height>0)it.height else Int.MAX_VALUE}?:choices.first()
    }
    fun sources():List<Source>{
        if(site=="jable"||site=="missav"){
            report("正在解析视频流…")
            val list=JavFeed.resolveSources(site,id)
            checkActive()
            return hls.choices(list)
        }
        require(MediaPolicy.native(site,id))
        report("正在读取可用清晰度…")
        val list=mutableListOf<Source>()
        val visited=mutableSetOf<String>()
        fun definitions(rows:JSONArray,depth:Int=0){
            for(i in 0 until minOf(rows.length(),60)){
                val row=rows.optJSONObject(i)?:continue
                val raw=row.optString("videoUrl").replace("&amp;","&")
                val u=runCatching{URL(raw)}.getOrNull()?:continue
                if(!allowed(u)||!visited.add(raw))continue
                val height=row.optString("quality").removeSuffix("p").toIntOrNull()?:0
                when{
                    u.path.endsWith(".m3u8",true)||row.optString("format")=="hls" -> list.add(Source(u,height,true))
                    u.path.endsWith(".mp4",true)||depth>0&&row.optString("format")=="mp4"&&height>0 ->list.add(Source(u,height,false))
                    depth==0&&row.optString("format")=="mp4"&&u.host.endsWith(".pornhub.com") -> {
                        val nested=runCatching{JSONArray(text(u))}.getOrNull()
                        if(nested!=null)definitions(nested,1)
                    }
                    height>0&&row.optString("format")=="mp4" ->list.add(Source(u,height,false))
                }
            }
        }
        for(address in listOf("https://www.pornhub.com/embed/"+id,page)){
            val html=try{text(URL(address),pageOnly=true)}catch(e:Exception){if(address!=page)continue else throw e}
            for(match in Regex("""["']mediaDefinitions["']\s*:\s*(?=\[)""").findAll(html).take(1)){
                val json=runCatching{JSONTokener(html.substring(match.range.last+1)).nextValue() as JSONArray}.getOrNull()
                if(json!=null)definitions(json)
            }
            if(list.isNotEmpty())break
        }
        checkActive()
        require(list.isNotEmpty()){"未找到公开可下载的视频，可能需要验证或源站未提供支持的格式"}
        return hls.choices(list)
    }
    fun playable(choices:List<Source>,height:Int)=hls.resolve(choices,height)
    // Do not fetch an HLS manifest when a progressive file is already usable.
    // Keep the manifest as a fallback. For HLS-only videos validate the selected
    // VOD variant and any audio rendition on the worker before handing it to Media3.
    fun portalSource(raw:List<Source>,limit:Int):Pair<List<Source>,Source>{
        require(site!="ph")
        checkActive()
        val inputs=raw.filter{allowed(it.url)&&(it.audio?.let(::allowed)?:true)}
        val mp4=inputs.filterNot{it.hls}
        if(mp4.isNotEmpty())return inputs to pickFast(mp4,limit)
        val variants=hls.choices(inputs).filter{allowed(it.url)&&(it.audio?.let(::allowed)?:true)}
        val ceiling=if(variants.any{it.height<=limit})limit else Int.MAX_VALUE
        return variants to hls.resolve(variants,ceiling)
    }
    private fun copy(c:HttpsURLConnection,out:OutputStream,progress:(Long)->Unit){
        require(c.contentType?.lowercase()?.let{it.contains("html")||it.contains("json")}!=true){"来源未返回视频"}
        var count=0L
        c.inputStream.use{stream->
            val buf=ByteArray(128*1024)
            while(true){
                checkActive()
                val n=stream.read(buf);if(n<0)break
                out.write(buf,0,n);count+=n;progress(count)
            }
        }
        require(count>0&&(c.contentLengthLong<0||count==c.contentLengthLong)){"下载不完整，请重试"}
    }
    fun download(dir:File,limit:String):File{
        val options=sources()
        val max=limit.toIntOrNull()?:Int.MAX_VALUE
        val src=hls.resolve(options,max)
        val part=File(dir,"video.part")
        val state=File(dir,"progress")
        val prefix=src.height.toString()+":"+src.hls+":"
        val previous=if(state.exists())state.readText() else ""
        if(!previous.startsWith(prefix))part.delete()
        if(!src.hls){
            val old=previous.removePrefix(prefix)
            val validator=if(previous.startsWith(prefix))old.substringBefore('\n') else ""
            val total=old.substringAfter('\n',"").toLongOrNull()?:-1
            val offset=if(validator.isNotBlank()&&part.length() in 1L until total)part.length() else 0L
            read(src.url,offset,validator){c->
                val start=if(c.responseCode==206)offset else 0L
                if(start>0&&c.getHeaderField("Content-Range")!="bytes "+start+"-"+(total-1)+"/"+total){
                    state.delete();error("服务器返回的续传位置有误，请重新下载")
                }
                val size=c.contentLengthLong
                val tag=c.getHeaderField("ETag")?.takeIf{it.startsWith('"')}?:c.getHeaderField("Last-Modified").orEmpty()
                FileOutputStream(part,start>0).use{out->
                    state.writeText(prefix+tag+"\n"+(size+start))
                    copy(c,out){n->report(if(size>0)""+((n+start)*100/(start+size))+"%" else ""+n/1048576+" MB")}
                }
                if(start>0)require(part.length()==total){"视频不完整，请重试"}
            }
        }else{
            fetchTrack(src.url,part,state,prefix,0,if(src.audio==null)99 else 85,"视频")
            src.audio?.let{fetchTrack(it,File(dir,"audio.part"),File(dir,"audio.progress"),"audio:",85,14,"音频")}
        }
        checkActive()
        val output=File(dir,"complete.mp4")
        report("正在检查媒体轨道…")
        val video=MediaExtractor()
        var audio:MediaExtractor?=null
        try{
            video.setDataSource(part.path)
            val videoTrack=track(video,"video/")
            require(videoTrack>=0){"没有可播放的视频轨道"}
            if(src.hls){
                if(src.audio!=null){
                    audio=MediaExtractor()
                    audio.setDataSource(File(dir,"audio.part").path)
                }
                val sound=audio?:video
                val audioTrack=track(sound,"audio/")
                require(audio==null||audioTrack>=0){"独立音轨未包含可播放的音频"}
                report("正在合并音视频…")
                mux(output,video,videoTrack,sound,audioTrack)
            }else require(part.renameTo(output)){"无法保存文件"}
        }finally{video.release();audio?.release()}
        return output
    }
    private fun decryptAes128(raw:ByteArray,keyBytes:ByteArray,seg:HlsSegment):ByteArray{
        val iv=seg.iv?:ByteArray(16).also{arr->
            var v=seg.sequence
            for(k in 15 downTo 8){arr[k]=(v and 0xFFL).toByte();v=v ushr 8}
        }
        val cipher=javax.crypto.Cipher.getInstance("AES/CBC/PKCS5Padding")
        cipher.init(javax.crypto.Cipher.DECRYPT_MODE,javax.crypto.spec.SecretKeySpec(keyBytes,"AES"),javax.crypto.spec.IvParameterSpec(iv))
        return cipher.doFinal(raw)
    }
    private fun fetchTrack(url:URL,part:File,state:File,prefix:String,base:Int,span:Int,label:String){
        val previous=if(state.exists())state.readText() else ""
        val segItems=hls.segmentItems(url)
        val segments=segItems.map{it.url}
        require(segments.all(::allowed)){"分片来源无效"}
        val keyCache=java.util.concurrent.ConcurrentHashMap<String,ByteArray>()
        val fingerprint=java.security.MessageDigest.getInstance("SHA-256")
        for(segment in segments)fingerprint.update((segment.host+segment.path+"\n").toByteArray())
        val key=prefix+segments.size+":"+java.util.Base64.getEncoder().encodeToString(fingerprint.digest())+":"
        val saved=previous.removePrefix(key).split(":")
        val bytes=saved.getOrNull(1)?.toLongOrNull()?:0L
        val index=if(previous.startsWith(key)&&bytes in 1..part.length())saved.first().toIntOrNull()?:0 else 0
        RandomAccessFile(part,"rw").use{it.setLength(if(index==0)0 else bytes)}
        FileOutputStream(part,true).use{out->
            val pool=java.util.concurrent.Executors.newFixedThreadPool(3)
            try{
                var i=index
                while(i<segments.size){
                    checkActive()
                    val end=minOf(segments.size,i+3)
                    val futures=(i until end).map{idx->
                        pool.submit<ByteArray>{
                            val seg=segItems[idx]
                            val buf=ByteArrayOutputStream()
                            read(seg.url){c->copy(c,buf){}}
                            val raw=buf.toByteArray()
                            val ku=seg.keyUrl
                            if(ku!=null){
                                val kb=keyCache.computeIfAbsent(ku.toString()){
                                    val kbuf=ByteArrayOutputStream()
                                    read(ku){c->copy(c,kbuf){}}
                                    kbuf.toByteArray().also{require(it.size==16){"无效的 AES 密钥"}}
                                }
                                decryptAes128(raw,kb,seg)
                            }else raw
                        }
                    }
                    for((offset,f) in futures.withIndex()){
                        checkActive()
                        val data=try{f.get()}catch(e:java.util.concurrent.ExecutionException){throw e.cause?:e}
                        out.write(data)
                        val done=i+offset+1
                        state.writeText(key+done+":"+part.length())
                        report(""+(base+done*span/segments.size)+"% · "+label+" "+done+"/"+segments.size)
                    }
                    i=end
                }
            }finally{pool.shutdownNow()}
        }
    }
    private fun track(input:MediaExtractor,prefix:String)=(0 until input.trackCount).firstOrNull{
        input.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith(prefix)==true
    }?:-1

    private fun mux(output:File,video:MediaExtractor,vi:Int,sound:MediaExtractor,ai:Int){
        val mux=MediaMuxer(output.path,MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
        try{
            fun add(input:MediaExtractor,index:Int):Int {
                val target=mux.addTrack(input.getTrackFormat(index))
                input.selectTrack(index)
                return target
            }
            val videoId=add(video,vi)
            val audioId=if(ai>=0)add(sound,ai) else -1
            mux.start()
            val buffer=java.nio.ByteBuffer.allocateDirect(8*1024*1024)
            val info=MediaCodec.BufferInfo()
            // A shared extractor already interleaves samples on a common clock.
            val separate=video!==sound
            val videoStart=video.sampleTime
            val audioStart=if(separate)sound.sampleTime else videoStart
            var wroteVideo=false
            var wroteAudio=false
            while(true){
                checkActive()
                val vt=if(video.sampleTrackIndex<0)Long.MAX_VALUE else video.sampleTime-videoStart
                val at=if(!separate||sound.sampleTrackIndex<0)Long.MAX_VALUE else sound.sampleTime-audioStart
                if(vt==Long.MAX_VALUE&&at==Long.MAX_VALUE)break
                val input=if(vt<=at)video else sound
                val isVideo=input===video&&input.sampleTrackIndex==vi
                buffer.clear()
                val n=input.readSampleData(buffer,0)
                require(n>=0){"读取媒体分片失败"}
                require(input.sampleFlags and MediaExtractor.SAMPLE_FLAG_ENCRYPTED==0){"不支持加密视频"}
                info.set(0,n,minOf(vt,at).coerceAtLeast(0),input.sampleFlags and 1)
                mux.writeSampleData(if(isVideo)videoId else audioId,buffer,info)
                if(isVideo)wroteVideo=true else wroteAudio=true
                input.advance()
            }
            require(wroteVideo&&(ai<0||wroteAudio)){"音视频轨道不完整"}
            mux.stop()
        }finally{mux.release()}
    }
}
