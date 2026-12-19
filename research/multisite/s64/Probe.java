package app.pgo.s64check;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.util.*;

public final class Probe extends Activity {
  private static final String ROOT="https://pgo.invalid/";
  private static final String FRAME="https://www.xvideos.com/embedframe/";
  private void report(String text,String url){
    if(ROOT.equals(web.getUrl()))web.evaluateJavascript("window.reportFailure("+org.json.JSONObject.quote(text)+","+org.json.JSONObject.quote(url)+")",null);
  }
  private WebView web;
  private void event(String name){
    if(ROOT.equals(web.getUrl()))web.evaluateJavascript("window.probeEvent && window.probeEvent('"+name+"')",null);
  }
  private FrameLayout layout;
  private View full;
  private WebChromeClient.CustomViewCallback callback;
  private WebResourceResponse resource(WebResourceRequest req){
    String url=req.getUrl().toString();
    if(!url.startsWith(ROOT))return null;
    if(req.isForMainFrame()&&ROOT.equals(url)){
      Map<String,String> headers=new HashMap<>();
      headers.put("Cache-Control","no-store");
      headers.put("Referrer-Policy","no-referrer");
      headers.put("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-src https://www.xvideos.com/embedframe/; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
      try{
        return new WebResourceResponse("text/html","utf-8",200,"OK",headers,getAssets().open("host.html"));
      }catch(IOException ignored){}
    }
    return new WebResourceResponse("text/plain","utf-8",404,"Not found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
  }
  @Override public void onCreate(Bundle state){
    super.onCreate(state);
    getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
    web=new WebView(this);layout=new FrameLayout(this);layout.addView(web);setContentView(layout);
    WebSettings s=web.getSettings();
    s.setJavaScriptEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    s.setJavaScriptCanOpenWindowsAutomatically(false);
    s.setCacheMode(WebSettings.LOAD_NO_CACHE);
    CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
    web.setWebViewClient(new WebViewClient(){
      @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){return resource(req);}
      @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){
        String url=req.getUrl().toString();
        return req.isForMainFrame()||!"https".equals(req.getUrl().getScheme());
      }
      @Override public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError error){
        if(req.getUrl().toString().startsWith(FRAME))report("嵌入页网络错误 "+error.getErrorCode(),req.getUrl().toString());
      }
      @Override public void onReceivedHttpError(WebView v,WebResourceRequest req,WebResourceResponse res){
        if(req.getUrl().toString().startsWith(FRAME))report("嵌入页 HTTP "+res.getStatusCode(),req.getUrl().toString());
      }
    });
    web.setWebChromeClient(new WebChromeClient(){
      @Override public boolean onConsoleMessage(ConsoleMessage m){
        String t=m.message().toLowerCase(Locale.ROOT);
        if(m.messageLevel()==ConsoleMessage.MessageLevel.ERROR&&t.contains("xvideos.com")&&
           (t.contains("x-frame-options")||t.contains("frame-ancestors")||t.contains("frame-src")))
          report("浏览器报告框架策略限制，请核对是否被拒绝嵌入","");
        return true;
      }
      @Override public void onShowCustomView(View view,CustomViewCallback cb){
        if(full!=null){cb.onCustomViewHidden();return;}
        full=view;callback=cb;layout.addView(view,new FrameLayout.LayoutParams(-1,-1));web.setVisibility(View.INVISIBLE);
        event("enter");
      }
      @Override public void onHideCustomView(){exitFull();}
    });
    web.loadUrl(ROOT);
  }
  private void exitFull(){
    if(full==null)return;
    layout.removeView(full);full=null;web.setVisibility(View.VISIBLE);
    WebChromeClient.CustomViewCallback old=callback;callback=null;old.onCustomViewHidden();
    event("exit");
  }
  @Override protected void onStop(){
    exitFull();
    event("stop");
    web.onPause();
    super.onStop();
  }
  @Override protected void onStart(){super.onStart();web.onResume();}
  @Override public void onBackPressed(){if(full!=null)exitFull();else super.onBackPressed();}
  @Override protected void onDestroy(){exitFull();layout.removeView(web);web.destroy();super.onDestroy();}
}
