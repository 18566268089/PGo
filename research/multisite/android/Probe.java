package app.pgo.s0check;
import android.app.Activity;
import android.os.Bundle;
import android.util.Log;
import android.webkit.*;
import java.net.*;
import org.json.JSONObject;

public final class Probe extends Activity {
  static final String TAG="PGoS0Check";
  WebView w;
  String frame;
  void report(String event){Log.i(TAG,event);}
  public void onCreate(Bundle state){
    super.onCreate(state);
    getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
    w=new WebView(this);
    setContentView(w);
    w.getSettings().setJavaScriptEnabled(true);
    w.getSettings().setDomStorageEnabled(true);
    w.getSettings().setAllowFileAccess(false);
    w.getSettings().setAllowContentAccess(false);
    w.setWebChromeClient(new WebChromeClient(){
      public boolean onConsoleMessage(ConsoleMessage msg){
        if("S0-frame-load".equals(msg.message()))report("iframe-load");
        return true;
      }
    });
    w.setWebViewClient(new WebViewClient(){
      public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r){
        return r.isForMainFrame() || !"https".equals(r.getUrl().getScheme());
      }
      public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){
        if(r.getUrl().toString().equals(frame))report("frame-error "+e.getErrorCode());
      }
      public void onReceivedHttpError(WebView v,WebResourceRequest r,WebResourceResponse response){
        if(r.getUrl().toString().equals(frame))report("frame-http "+response.getStatusCode());
      }
    });
    new Thread(()->{
      try{
        HttpURLConnection c=(HttpURLConnection)new URL("https://www.eporner.com/api/v2/video/search/?per_page=1&order=top-weekly&thumbs=none").openConnection();
        c.setConnectTimeout(10000);c.setReadTimeout(10000);c.setInstanceFollowRedirects(false);
        report("api-http "+c.getResponseCode());
        JSONObject v;
        try(java.util.Scanner s=new java.util.Scanner(c.getInputStream(),"UTF-8")){
          v=new JSONObject(s.useDelimiter("\\A").next()).getJSONArray("videos").getJSONObject(0);
        }finally{c.disconnect();}
        String url=v.getString("url");
        frame=v.getString("embed");
        if(!frame.matches("https://www[.]eporner[.]com/embed/[A-Za-z0-9_-]+/") || !url.startsWith("https://www.eporner.com/"))throw new IllegalArgumentException();
        String html="<meta name=viewport content='width=device-width'><a href=\""+android.text.TextUtils.htmlEncode(url)+"\">Eporner</a><iframe width='100%' height='260' allowfullscreen onload=\"console.log('S0-frame-load')\" src='"+frame+"'></iframe>";
        runOnUiThread(()->w.loadDataWithBaseURL("https://pgo.invalid/",html,"text/html","utf-8",null));
      }catch(Exception e){report("api-error "+e.getClass().getSimpleName());}
    }).start();
  }
  public void onDestroy(){w.destroy();super.onDestroy();}
}
