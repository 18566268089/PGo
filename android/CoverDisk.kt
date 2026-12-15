package app.pgo.mobile

import java.io.File
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec

internal class CoverDisk(root:File) {
    private val dir=File(root,"pgo-covers")
    private val key by lazy {storageKey("pgo.cover.v1")}
    private val age=7L*86400000
    private fun hash(url:String)=MessageDigest.getInstance("SHA-256").digest(url.toByteArray())
    private fun file(id:ByteArray)=File(dir,android.util.Base64.encodeToString(id,11)+".img")
    @Synchronized fun read(url:String):ByteArray?=runCatching{
        val id=hash(url)
        val f=file(id)
        if(!f.isFile)return null
        if(f.length() !in 29L..4194332L||System.currentTimeMillis()-f.lastModified()>age){f.delete();return null}
        val data=f.readBytes()
        Cipher.getInstance("AES/GCM/NoPadding").run{
            init(Cipher.DECRYPT_MODE,key,GCMParameterSpec(128,data,0,12))
            updateAAD(id)
            doFinal(data,12,data.size-12)
        }
    }.getOrNull()
    @Synchronized fun save(url:String,bytes:ByteArray){
        runCatching{
            dir.mkdirs()
            val id=hash(url)
            val cipher=Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE,key)
            cipher.updateAAD(id)
            val payload=cipher.iv+cipher.doFinal(bytes)
            val files=dir.listFiles()?.filter{it.extension=="img"}?.sortedBy{it.lastModified()}?:return
            var total=files.sumOf{it.length()}+payload.size
            for((i,f) in files.withIndex()){
                if(total<=64L*1024*1024&&files.size-i<1500&&System.currentTimeMillis()-f.lastModified()<=age)break
                val n=f.length()
                if(f.delete())total-=n
            }
            if(total>64L*1024*1024)return
            val tmp=File(dir,"pending")
            try{tmp.writeBytes(payload);tmp.renameTo(file(id))}finally{tmp.delete()}
        }
    }
    @Synchronized fun clear()=runCatching{!dir.exists()||dir.listFiles()?.map{it.delete()}?.all{it}==true}.getOrDefault(false)
}
