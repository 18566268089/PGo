package app.pgo.s0download;

import android.app.*;
import android.content.Intent;
import android.os.*;
import android.util.Log;
import java.io.*;
import java.nio.file.*;
import java.util.zip.*;

public class Probe extends Activity {
    static final String TAG="PGoS04";
    static volatile Probe active;
    public void onCreate(Bundle b) {
        super.onCreate(b);
        android.widget.TextView t=new android.widget.TextView(this);
        t.setText("PGo S0.4 · 本机下载测试，稍后自动退至后台");
        setContentView(t);
        startForegroundService(new Intent(this,Worker.class));
        active=this;
    }
    public void onDestroy(){if(active==this)active=null;super.onDestroy();}
    public void onNewIntent(Intent i){super.onNewIntent(i); Log.i(TAG,"foreground again");}
    public static class Worker extends Service {
        public IBinder onBind(Intent i){return null;}
        public void onCreate(){
            super.onCreate();
            getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel("probe","本机验证",NotificationManager.IMPORTANCE_LOW));
            startForeground(1,new Notification.Builder(this,"probe")
                .setSmallIcon(android.R.drawable.stat_sys_download).setContentTitle("PGo 本机下载验证").build());
            new Thread(()->{
                try{test();Log.i(TAG,"PASS");}
                catch(Exception e){Log.e(TAG,"FAIL "+e);}
                finally{stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();}
            }).start();
        }
        void test() throws Exception {
            Path root=getFilesDir().toPath();
            long start=SystemClock.elapsedRealtime();
            try(ZipInputStream z=new ZipInputStream(getAssets().open("python.zip"))){
                for(ZipEntry e;(e=z.getNextEntry())!=null;){
                    Path dest=root.resolve(e.getName()).normalize();
                    if(!dest.startsWith(root))throw new IOException("unexpected entry");
                    if(!e.isDirectory()){
                        Files.createDirectories(dest.getParent());
                        Files.copy(z,dest,StandardCopyOption.REPLACE_EXISTING);
                    }
                }
            }
            // ZipInputStream restores Unix link entries as short text files.
            Path lib=root.resolve("usr/lib");
            try(DirectoryStream<Path> files=Files.newDirectoryStream(lib,"lib*.so*")){
                for(Path entry:files){
                    if(!Files.isRegularFile(entry,LinkOption.NOFOLLOW_LINKS)||Files.size(entry)>100)continue;
                    String target=new String(Files.readAllBytes(entry),"UTF-8");
                    if(!target.matches("lib[A-Za-z0-9_.+-]+")||!Files.exists(lib.resolve(target)))
                        throw new IOException("unexpected lib alias");
                    Files.delete(entry);
                    Files.createSymbolicLink(entry,Paths.get(target));
                }
            }
            for(String n:new String[]{"probe.py","clip.mp4","ytdlp"}){
                try(InputStream in=getAssets().open(n)){Files.copy(in,root.resolve(n),StandardCopyOption.REPLACE_EXISTING);}
            }
            String python=getApplicationInfo().nativeLibraryDir+"/libpython.so";
            ProcessBuilder pb=new ProcessBuilder(python,"-u","-B","probe.py",python);
            pb.directory(getFilesDir()).redirectErrorStream(true);
            pb.environment().put("LD_LIBRARY_PATH",root+"/usr/lib");
            pb.environment().put("PYTHONHOME",root+"/usr");
            pb.environment().put("HOME",root.toString());
            pb.environment().put("TMPDIR",getCacheDir().toString());
            pb.environment().put("PYTHONDONTWRITEBYTECODE","1");
            Log.i(TAG,"setup_ms="+(SystemClock.elapsedRealtime()-start));
            java.lang.Process p=pb.start();
            try(BufferedReader r=new BufferedReader(new InputStreamReader(p.getInputStream()))){
                for(String s;(s=r.readLine())!=null;){
                    Log.i(TAG,s);
                    Probe a=active;
                    if(s.startsWith("background_trial") && a!=null)
                        a.runOnUiThread(()->Log.i(TAG,"background="+a.moveTaskToBack(true)));
                    if(s.startsWith("foreground_verified"))verifyPlayback(root);
                }
            }
            if(p.waitFor()!=0)throw new IOException("python exit "+p.exitValue());
        }
        void verifyPlayback(Path root) throws Exception {
            android.media.MediaPlayer m=new android.media.MediaPlayer();
            try{
                m.setDataSource(root.resolve("result.mp4").toString());
                m.setVolume(0,0);m.prepare();m.start();Thread.sleep(1200);
                Log.i(TAG,"duration_ms="+m.getDuration()+" played_ms="+m.getCurrentPosition());
                if(m.getCurrentPosition()<=0)throw new IOException("playback stalled");
            }finally{m.release();}
        }
    }
}
