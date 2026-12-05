package com.chessvision.practice;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.net.Uri;
import org.json.JSONObject;
public final class PracticeActivity extends Activity {
    private WebView web;
    private com.chessvision.analysis.MoveAnalysisHost gradeHost;
    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        gradeHost=new com.chessvision.analysis.MoveAnalysisHost(this);
        web=new WebView(this);web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(true);
        web.getSettings().setBlockNetworkLoads(true);
        String fen=getIntent().getStringExtra("fen");
        if(fen==null||fen.length()>200)fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
        final String position=fen;
        final int side=getIntent().getIntExtra("side",1)==-1?-1:1;
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                return !r.getUrl().toString().equals("file:///android_asset/practice_board.html");
            }
            @Override public void onPageFinished(WebView v,String u){
                if(u.equals("file:///android_asset/practice_board.html"))
                    v.evaluateJavascript("cvPracticeInit("+JSONObject.quote(position)+","+side+")",null);
            }
        });
        web.setWebChromeClient(new android.webkit.WebChromeClient(){
            @Override public boolean onJsPrompt(WebView v,String url,String msg,String value,android.webkit.JsPromptResult result){
                if(msg!=null&&msg.startsWith("CV_GRADE_")&&"file:///android_asset/practice_board.html".equals(url)){result.confirm(gradeHost.command(msg,value));return true;}
                return false;
            }
        });
        setContentView(web);
        web.loadUrl("file:///android_asset/practice_board.html");
    }
    @Override protected void onPause(){if(web!=null)web.evaluateJavascript("cvPracticeStop()",null);super.onPause();}
    @Override protected void onDestroy(){if(gradeHost!=null)gradeHost.cancel();if(web!=null){web.destroy();web=null;}super.onDestroy();}
}
