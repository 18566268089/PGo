package app.pgo.mobile

import android.content.Context
import java.io.File
import java.io.FileInputStream
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Paths
import java.util.zip.ZipInputStream

/** The executable always comes from the installed APK. No runtime downloads or updates. */
internal object YtRuntime {
    private fun native(context:Context,name:String)=File(context.applicationInfo.nativeLibraryDir,name)

    fun available(context:Context):Boolean =
        native(context,"libpython.so").canExecute() && native(context,"libpython.zip.so").isFile

    @Synchronized private fun prepare(context:Context):File {
        check(available(context))
        val root=File(context.noBackupFilesDir,"yt-runtime")
        val stamp=context.assets.open("yt/build-id").bufferedReader().use{it.readText()}+
            ":"+native(context,"libpython.zip.so").length()
        val required=listOf("usr/lib/libpython3.12.so","usr/lib/libandroid-support.so","usr/lib/python3.12/encodings/__init__.py",
            "usr/etc/tls/cert.pem","ytdlp","ytdlp_runner.py")
        fun intact(dir:File)=required.all{File(dir,it).let{f->f.isFile&&f.length()>0}}
        if(File(root,"ready").let{it.isFile&&it.readText()==stamp}&&intact(root))return root

        val staging=File(context.noBackupFilesDir,"yt-staging")
        // Files.walk does not follow the library symlinks created below.
        fun discard(dir:File){
            if(dir.exists())Files.walk(dir.toPath()).use{paths->
                paths.sorted(Comparator.reverseOrder()).forEach{Files.delete(it)}
            }
        }
        discard(staging)
        check(staging.mkdir())
        val base=staging.toPath()
        ZipInputStream(FileInputStream(native(context,"libpython.zip.so")).buffered()).use{zip->
            while(true){
                val entry=zip.nextEntry?:break
                val dest=base.resolve(entry.name).normalize()
                check(dest.startsWith(base.resolve("usr")))
                if(entry.isDirectory)Files.createDirectories(dest)
                else{
                    Files.createDirectories(dest.parent)
                    Files.copy(zip,dest)
                }
            }
        }
        // ZipInputStream extracts Unix symlinks as text. Accept only library
        // aliases in this directory, and create them after extracting all files.
        val lib=base.resolve("usr/lib")
        Files.newDirectoryStream(lib,"lib*.so*").use{files->
            for(file in files){
                if(!Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS)||Files.size(file)>100)continue
                val target=String(Files.readAllBytes(file),Charsets.US_ASCII)
                check(target.matches(Regex("lib[A-Za-z0-9_.+-]+"))&&Files.exists(lib.resolve(target)))
                Files.delete(file)
                Files.createSymbolicLink(file,Paths.get(target))
            }
        }
        for(name in listOf("ytdlp","ytdlp_runner.py")){
            context.assets.open("yt/$name").use{Files.copy(it,base.resolve(name))}
        }
        check(intact(staging))
        File(staging,"ready").writeText(stamp)
        discard(root)
        check(staging.renameTo(root))
        return root
    }

    fun command(context:Context,site:String,id:String,quality:String,dir:File,probe:Boolean):ProcessBuilder {
        require(YtTransfer.supports(site,id))
        require(quality=="best"||quality.toIntOrNull() in 1..8640)
        require(dir.isDirectory&&dir.canonicalFile.toPath().startsWith(File(context.filesDir,"offline").canonicalFile.toPath()))
        return launch(context,dir,site,id,quality,if(probe)"probe" else "download")
    }

    fun playback(context:Context):ProcessBuilder {
        // A live resolver must not keep a download job's temporary directory open.
        val dir=File(context.noBackupFilesDir,"yt-playback")
        check(dir.mkdirs()||dir.isDirectory)
        require(dir.canonicalFile==File(context.noBackupFilesDir.canonicalFile,dir.name))
        return launch(context,dir,"serve").redirectErrorStream(false).redirectError(File("/dev/null"))
    }

    private fun launch(context:Context,dir:File,vararg args:String):ProcessBuilder {
        val root=prepare(context)
        val python=native(context,"libpython.so")
        return ProcessBuilder(python.absolutePath,"-u","-s","-B",File(root,"ytdlp_runner.py").absolutePath,*args).apply{
            directory(dir)
            environment().apply{
                put("LD_LIBRARY_PATH","$root/usr/lib")
                put("PYTHONHOME","$root/usr")
                put("PYTHONPATH","$root/ytdlp")
                put("PYTHONDONTWRITEBYTECODE","1")
                put("PYTHONNOUSERSITE","1")
                put("PYTHONUTF8","1")
                put("YTDLP_NO_PLUGINS","1")
                put("SSL_CERT_FILE","$root/usr/etc/tls/cert.pem")
                put("HOME",dir.absolutePath)
                put("TMPDIR",dir.absolutePath)
            }
        }
    }
}
