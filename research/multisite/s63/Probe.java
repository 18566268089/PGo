package app.pgo.s63check;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.util.*;

public final class Probe extends Activity {
  private static final String ROOT="https://pgo.invalid/";
  private static final String FRAME="https://media.invalid/";
  private WebView web;
  private FrameLayout layout;
  private View full;
  private WebChromeClient.CustomViewCallback callback;
  private WebResourceResponse resource(WebResourceRequest req){
    String url=req.getUrl().toString();
    boolean parent=req.isForMainFrame()&&ROOT.equals(url);
    boolean denied=(FRAME+"blocked").equals(url);
    boolean child=!req.isForMainFrame()&&(denied||(FRAME+"video").equals(url));
    if("GET".equals(req.getMethod())&&(parent||child)){
      Map<String,String> headers=new HashMap<>();
      headers.put("Cache-Control","no-store");
      headers.put("Referrer-Policy","no-referrer");
      headers.put("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src data:; frame-src https://media.invalid; frame-ancestors "+(parent||denied?"'none'":"https://pgo.invalid"));
      try{
        return new WebResourceResponse("text/html","utf-8",200,"OK",headers,getAssets().open(parent?"host.html":"child.html"));
      }catch(IOException ignored){}
    }
    return new WebResourceResponse("text/plain","utf-8",404,"Not found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
  }
  @Override public void onCreate(Bundle state){
    super.onCreate(state);
    web=new WebView(this);layout=new FrameLayout(this);layout.addView(web);setContentView(layout);
    WebSettings s=web.getSettings();
    s.setJavaScriptEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    s.setJavaScriptCanOpenWindowsAutomatically(false);
    web.setWebViewClient(new WebViewClient(){
      @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){return resource(req);}
      @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){
        String url=req.getUrl().toString();
        return req.isForMainFrame()||!((FRAME+"video").equals(url)||(FRAME+"blocked").equals(url));
      }
    });
    web.setWebChromeClient(new WebChromeClient(){
      @Override public void onShowCustomView(View view,CustomViewCallback cb){
        if(full!=null){cb.onCustomViewHidden();return;}
        full=view;callback=cb;layout.addView(view,new FrameLayout.LayoutParams(-1,-1));web.setVisibility(View.INVISIBLE);
      }
      @Override public void onHideCustomView(){exitFull();}
    });
    web.loadUrl(ROOT);
  }
  private void exitFull(){
    if(full==null)return;
    layout.removeView(full);full=null;web.setVisibility(View.VISIBLE);
    WebChromeClient.CustomViewCallback old=callback;callback=null;old.onCustomViewHidden();
  }
  @Override public void onBackPressed(){if(full!=null)exitFull();else super.onBackPressed();}
  @Override protected void onDestroy(){exitFull();layout.removeView(web);web.destroy();super.onDestroy();}
}
