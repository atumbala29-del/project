package com.chessvision.analysis;

import android.content.Context;
import android.util.Log;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.*;

/** Independent, cancellable Stockfish process for local post-move review. */
public final class MoveAnalysisHost {
    private static final Pattern DEPTH=Pattern.compile("\\bdepth (\\d+)\\b");
    private static final Pattern MULTI=Pattern.compile("\\bmultipv (\\d+)\\b");
    private static final Pattern SCORE=Pattern.compile("\\bscore (cp|mate) (-?\\d+)\\b");
    private static final Pattern PV=Pattern.compile("\\bpv ([a-h][1-8][a-h][1-8][qrbn]?)\\b");
    private static final Pattern MOVE=Pattern.compile("[a-h][1-8][a-h][1-8][qrbn]?");
    private static final Pattern FEN=Pattern.compile("[prnbqkPRNBQK1-8/]+ [wb] (?:-|K?Q?k?q?) (?:-|[a-h][36]) \\d+ \\d+");
    private final Context context;
    private Job job;
    public MoveAnalysisHost(Context c){context=c.getApplicationContext();}
    private static final class Sample {
        int score;String move;String line;
        Sample(int s,String m,String l){score=s;move=m;line=l;}
    }
    private static final class Job {
        final int id,depth,ms;final String fen,uci;final boolean hint;
        volatile Process process;
        volatile boolean cancelled;
        volatile String result;
        Job(int i,int d,int t,String f,String u,boolean h){id=i;depth=d;ms=t;fen=f;uci=u;hint=h;}
    }
    public synchronized String command(String command,String value){
        try{
            if("CV_GRADE_CANCEL".equals(command)){cancel();return "OK";}
            if("CV_GRADE_POLL".equals(command)){
                if(job==null)return "";
                return job.result==null?"":job.result;
            }
            if(!"CV_GRADE_START".equals(command))return "ERR:command";
            JSONObject data=new JSONObject(value);
            int id=data.getInt("id"),depth=data.getInt("depth"),ms=data.getInt("ms");
            String fen=data.getString("fen"),uci=data.optString("uci","");boolean hint=data.optBoolean("hint",false);
            if(id<1||depth<6||depth>30||ms<1000||ms>60000||fen.length()>150||!FEN.matcher(fen).matches()||(!hint&&!MOVE.matcher(uci).matches()))return "ERR:invalid";
            cancel();
            Job j=new Job(id,depth,ms,fen,uci,hint);job=j;
            Thread thread=new Thread(()->run(j),"CV-Stockfish-Analysis");thread.setDaemon(true);thread.start();return "OK";
        }catch(Exception e){return "ERR:"+e.getClass().getSimpleName();}
    }
    public synchronized void cancel(){if(job!=null){job.cancelled=true;Process p=job.process;if(p!=null)p.destroyForcibly();job=null;}}
    private void check(Job j)throws IOException {if(j.cancelled)throw new IOException("cancelled");}
    private static void send(BufferedWriter w,String s)throws IOException{w.write(s);w.newLine();w.flush();}
    private void await(Job j,BufferedReader r,String token)throws IOException{
        String s;while((s=r.readLine())!=null){check(j);if(s.equals(token))return;}throw new EOFException(token);
    }
    private Map<Integer,Map<Integer,Sample>> search(Job j,BufferedReader r,BufferedWriter w,boolean restrict,int limit)throws IOException{
        check(j);send(w,"setoption name MultiPV value "+(restrict?1:2));send(w,"isready");await(j,r,"readyok");
        send(w,"position fen "+j.fen);
        send(w,"go depth "+j.depth+" movetime "+limit+(restrict?" searchmoves "+j.uci:""));
        Map<Integer,Map<Integer,Sample>> records=new TreeMap<>();
        String s;while((s=r.readLine())!=null){
            check(j);if(s.startsWith("bestmove "))return records;
            if(!s.startsWith("info ")||s.contains("lowerbound")||s.contains("upperbound"))continue;
            Matcher dm=DEPTH.matcher(s),sm=SCORE.matcher(s),pm=PV.matcher(s),mm=MULTI.matcher(s);
            if(!dm.find()||!sm.find()||!pm.find())continue;
            int d=Integer.parseInt(dm.group(1)),rank=mm.find()?Integer.parseInt(mm.group(1)):1;
            int v=Integer.parseInt(sm.group(2));if("mate".equals(sm.group(1)))v=v==0?-30000:(v>0?1:-1)*(30000-Math.min(999,Math.abs(v)));
            records.computeIfAbsent(d,k->new HashMap<>()).put(rank,new Sample(v,pm.group(1),s.substring(pm.start(1)).trim()));
        }throw new EOFException("bestmove");
    }
    private void run(Job j){
        Process p=null;
        try{
            File exe=new File(context.getApplicationInfo().nativeLibraryDir,"libstockfish.so");
            if(!exe.canExecute())throw new IOException("engine unavailable");
            check(j);p=new ProcessBuilder(exe.getAbsolutePath()).redirectErrorStream(true).start();j.process=p;check(j);
            try(BufferedReader r=new BufferedReader(new InputStreamReader(p.getInputStream(),StandardCharsets.UTF_8));BufferedWriter w=new BufferedWriter(new OutputStreamWriter(p.getOutputStream(),StandardCharsets.UTF_8))){
                send(w,"uci");await(j,r,"uciok");
                send(w,"setoption name Threads value 1");send(w,"setoption name Hash value "+(j.hint?16:32));send(w,"setoption name UCI_LimitStrength value false");send(w,"isready");await(j,r,"readyok");
                if(j.hint){
                    Map<Integer,Map<Integer,Sample>> hints=search(j,r,w,false,j.ms);
                    int chosen=0;Sample best=null,second=null;
                    for(int depth:new TreeSet<>(hints.keySet())){
                        Sample candidate=hints.get(depth).get(1),alternative=hints.get(depth).get(2);
                        if(candidate!=null){chosen=depth;best=candidate;second=alternative;}
                    }
                    if(best==null)throw new IOException("no completed hint");
                    JSONObject result=new JSONObject().put("id",j.id).put("depth",chosen).put("best",best.move).put("bestScore",best.score).put("bestLine",best.line);
                    if(second!=null&&!best.move.equals(second.move))result.put("secondScore",second.score).put("secondMove",second.move);
                    if(!j.cancelled)j.result=result.toString();
                    return;
                }
                Map<Integer,Map<Integer,Sample>> root=search(j,r,w,false,j.ms/2);
                Map<Integer,Map<Integer,Sample>> played=search(j,r,w,true,j.ms-j.ms/2);
                int chosen=0;Sample best=null,actual=null,second=null;
                for(int depth:new TreeSet<>(root.keySet())){
                    Map<Integer,Sample> row=root.get(depth),forced=played.get(depth);
                    Sample a=row.get(1),b=row.get(2),c=forced==null?null:forced.get(1);
                    if(a==null)continue;
                    // Same depth, prefer identical root search scores when available.
                    if(a.move.equals(j.uci))c=a;else if(b!=null&&b.move.equals(j.uci))c=b;
                    if(c==null||!c.move.equals(j.uci))continue;
                    chosen=depth;best=a;actual=c;second=b;
                }
                if(chosen==0)throw new IOException("no comparable depth");
                JSONObject result=new JSONObject().put("id",j.id).put("depth",chosen).put("best",best.move).put("bestScore",best.score).put("playedScore",actual.score).put("bestLine",best.line).put("playedLine",actual.line);
                if(second!=null)result.put("secondScore",second.score).put("secondMove",second.move);
                if(!j.cancelled)j.result=result.toString();
            }
        }catch(Exception e){if(!j.cancelled){Log.w("CVMoveAnalysis","Analysis failed",e);try{j.result=new JSONObject().put("id",j.id).put("error","analysis unavailable").toString();}catch(Exception ignored){}}}
        finally{if(p!=null)p.destroyForcibly();j.process=null;}
    }
}
