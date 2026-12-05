package com.chessvision.mobile.v23;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JsPromptResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceError;
import android.webkit.ConsoleMessage;
import android.widget.TextView;
import android.webkit.WebResourceRequest;
import android.util.Log;

public final class MainActivity extends Activity {
    private static final int FILE_REQUEST = 4071;
    private static final String TAG = "ChessVision";
    private WebView board;
    private com.chessvision.analysis.MoveAnalysisHost gradeHost,hintHost;
    private boolean selfTesting;
    private ValueCallback<Uri[]> pendingFile;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        gradeHost=new com.chessvision.analysis.MoveAnalysisHost(this);
        hintHost=new com.chessvision.analysis.MoveAnalysisHost(this);
        selfTesting=getIntent().getBooleanExtra("CV_SELF_TEST",false);
        getWindow().setStatusBarColor(0xff171e1c);
        getWindow().setNavigationBarColor(0xff171e1c);
        Log.i(TAG, "MainActivity created: Stockfish NOT loaded during startup");
        try {
            board = new WebView(this);
            WebSettings settings = board.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(true);
            board.setWebViewClient(new WebViewClient() {
                @Override public void onReceivedError(WebView view, WebResourceRequest request,
                                                      WebResourceError error) {
                    Log.e(TAG, "WebView error " + request.getUrl() + ": " + error.getDescription());
                }
                @Override public void onPageFinished(WebView view, String url) {
                    Log.i(TAG, "CV_UI_LOAD_COMPLETE " + url);
                    view.evaluateJavascript("(function(){return typeof cvCreateUciWorker;})()",
                        value -> Log.i(TAG, "CV_ENGINE_MANAGER=" + value));
                    view.evaluateJavascript("(function(){return typeof cvResourceChanged==='function' && typeof isKestrelMode==='function' && !!document.getElementById('stockfishHash') && !!document.getElementById('engineProfileName') && !!document.getElementById('stockfishSearchStyle') && typeof cvAdaptiveStable==='function';})()",
                        value -> Log.i(TAG, "CV_UI_V239_SETTINGS_PASS=" + value));
                }
            });
            board.setWebChromeClient(new Chrome());
            setContentView(board);
            board.loadUrl("file:///android_asset/index.html");
            if (getIntent().getBooleanExtra("CV_SELF_TEST", false)) {
                new Thread(() -> nativeSelfTest(), "ChessVision-SelfTest").start();
            }
        } catch (Throwable t) {
            Log.e(TAG, "Startup failure", t);
            TextView errorView = new TextView(this);
            errorView.setText("Chess Vision startup error. Check AndroidRuntime logcat.");
            setContentView(errorView);
        }
    }

    private void nativeSelfTest() {
        try {
            String start = StockfishHost.handleCommand(this, "CV_START");
            if (!"OK".equals(start)) throw new IllegalStateException("start: " + start);
            StockfishHost.handleCommand(this, "CV_SEND:uci");
            if (!awaitUci("uciok", 15000)) throw new IllegalStateException("uciok timeout");
            StockfishHost.handleCommand(this, "CV_SEND:isready");
            if (!awaitUci("readyok", 15000)) throw new IllegalStateException("readyok timeout");
            StockfishHost.handleCommand(this, "CV_SEND:position startpos");
            StockfishHost.handleCommand(this, "CV_SEND:go movetime 250");
            if (!awaitUci("bestmove ", 20000)) throw new IllegalStateException("bestmove timeout");
            Log.i(TAG, "CV_UCI_SELFTEST_PASS");
            String req=new org.json.JSONObject().put("id",1).put("depth",8).put("ms",2000).put("fen","7k/5Q2/6K1/8/8/8/8/8 w - - 0 1").put("uci","f7g7").toString();
            if(!"OK".equals(gradeHost.command("CV_GRADE_START",req)))throw new IllegalStateException("grade start");
            long end=android.os.SystemClock.uptimeMillis()+15000;
            boolean passed=false;
            while(android.os.SystemClock.uptimeMillis()<end){
                String answer=gradeHost.command("CV_GRADE_POLL","");
                if(!answer.isEmpty()){org.json.JSONObject q=new org.json.JSONObject(answer);passed=q.optInt("depth")>0&&q.optInt("playedScore")>29000;break;}
                Thread.sleep(80);
            }
            gradeHost.cancel();
            if(!passed)throw new IllegalStateException("grade analysis failed");
            Log.i(TAG,"CV_GRADE_NATIVE_SELFTEST_PASS");
            String hintReq=new org.json.JSONObject().put("id",2).put("depth",8).put("ms",2000).put("fen","7k/5Q2/6K1/8/8/8/8/8 w - - 0 1").put("hint",true).toString();
            if(!"OK".equals(hintHost.command("CV_GRADE_START",hintReq)))throw new IllegalStateException("hint start");
            end=android.os.SystemClock.uptimeMillis()+15000;passed=false;
            while(android.os.SystemClock.uptimeMillis()<end){
                String answer=hintHost.command("CV_GRADE_POLL","");
                if(!answer.isEmpty()){org.json.JSONObject q=new org.json.JSONObject(answer);passed=q.optInt("depth")>0&&q.optInt("bestScore")>29000&&!q.optString("best").isEmpty();break;}
                Thread.sleep(80);
            }
            hintHost.cancel();
            if(!passed)throw new IllegalStateException("hint analysis failed");
            Log.i(TAG,"CV_HINT_NATIVE_SELFTEST_PASS");
        } catch (Throwable t) {
            Log.e(TAG, "CV_UCI_SELFTEST_FAIL", t);
        } finally {
            try { StockfishHost.stop(); } catch (Throwable ignored) {}
        }
    }

    private boolean awaitUci(String marker, long timeout) throws InterruptedException {
        long deadline = android.os.SystemClock.uptimeMillis() + timeout;
        StringBuilder collected = new StringBuilder();
        while (android.os.SystemClock.uptimeMillis() < deadline) {
            String chunk = StockfishHost.handleCommand(this, "CV_POLL");
            if (chunk.startsWith("ERR:")) throw new IllegalStateException(chunk);
            collected.append(chunk);
            if (collected.indexOf(marker) >= 0) return true;
            if (collected.length() > 65536) collected.delete(0, collected.length() - 16384);
            Thread.sleep(70);
        }
        return false;
    }

    private final class Chrome extends WebChromeClient {
        @Override public boolean onConsoleMessage(ConsoleMessage message) {
            if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                Log.e(TAG, "JavaScript: " + message.message() + " at " + message.sourceId() + ":" + message.lineNumber());
            }
            return super.onConsoleMessage(message);
        }
        @Override public boolean onJsPrompt(WebView view, String url, String message,
                                             String defaultValue, JsPromptResult result) {
            if (message == null || !message.startsWith("CV_")) return false;
            if ("CV_OPEN_PRACTICE_BOARD".equals(message)) {
                if (!"file:///android_asset/index.html".equals(url)) {result.cancel();return true;}
                try {
                    org.json.JSONObject payload=new org.json.JSONObject(defaultValue);
                    String fen=payload.getString("fen");
                    int side=payload.getInt("side");
                    if(fen.length()>200 || (side!=1&&side!=-1)){result.confirm("ERR: invalid position");return true;}
                    Intent target=new Intent("com.chessvision.practice.OPEN")
                        .setComponent(new android.content.ComponentName("com.chessvision.practice","com.chessvision.practice.PracticeActivity"))
                        .putExtra("fen",fen).putExtra("side",side);
                    startActivity(target);
                    result.confirm("OK");
                }catch(ActivityNotFoundException e){result.confirm("ERR: Install Chess Vision Practice Board APK");}
                catch(Exception e){result.confirm("ERR: "+e.getClass().getSimpleName());}
                return true;
            }
            if(message.startsWith("CV_HINT_")){
                if(!"file:///android_asset/index.html".equals(url)){result.cancel();return true;}
                if(selfTesting){result.confirm("ERR:selftest");return true;}
                String action=message.substring("CV_HINT_".length());
                if("START".equals(action)){
                    try{
                        org.json.JSONObject payload=new org.json.JSONObject(defaultValue);
                        payload.put("hint",true);
                        result.confirm(hintHost.command("CV_GRADE_START",payload.toString()));
                    }catch(Exception e){result.confirm("ERR:invalid");}
                }else if("POLL".equals(action)||"CANCEL".equals(action)){
                    result.confirm(hintHost.command("CV_GRADE_"+action,""));
                }else result.confirm("ERR:command");
                return true;
            }
            if(message.startsWith("CV_GRADE_")){
                if(!"file:///android_asset/index.html".equals(url)){result.cancel();return true;}
                result.confirm(gradeHost.command(message,defaultValue));return true;
            }
            String answer;
            try { answer = StockfishHost.handleCommand(MainActivity.this, message); }
            catch (Throwable t) {
                Log.e(TAG, "Stockfish bridge error", t);
                answer = "ERR:" + t.getClass().getSimpleName() + ":" + t.getMessage();
            }
            result.confirm(answer == null ? "ERR:UNKNOWN" : answer);
            return true;
        }

        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                    FileChooserParams params) {
            if (pendingFile != null) pendingFile.onReceiveValue(null);
            pendingFile = callback;
            try { startActivityForResult(params.createIntent(), FILE_REQUEST); return true; }
            catch (RuntimeException e) {
                pendingFile.onReceiveValue(null);
                pendingFile = null;
                return true;
            }
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_REQUEST) return;
        if (pendingFile != null) {
            pendingFile.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
            pendingFile = null;
        }
    }

    @Override protected void onDestroy() {
        if(gradeHost!=null)gradeHost.cancel();
        if(hintHost!=null)hintHost.cancel();
        try { StockfishHost.stop(); } catch (Throwable t) { Log.e(TAG, "Stop failed", t); }
        if (pendingFile != null) { pendingFile.onReceiveValue(null); pendingFile = null; }
        if (board != null) { board.destroy(); board = null; }
        super.onDestroy();
    }
}
