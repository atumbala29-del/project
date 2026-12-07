function cvWebResources(settings={},hardware=typeof navigator==='undefined'?4:navigator.hardwareConcurrency||4,isolated=typeof crossOriginIsolated!=='undefined'&&crossOriginIsolated){
 const max=Math.max(1,Math.min(32,Math.floor(hardware)||1));
 const requested=Math.max(1,Math.min(max,Math.floor(Number(settings.threads))||max));
 const memory=[32,64,128,256,512,1024].includes(Number(settings.hash))?Number(settings.hash):256;
 return {threads:isolated?requested:1,hash:memory,requested,isolated};
}
'use strict';
function cvWebInfo(line,records){
 if(!line.startsWith('info ')||/\b(?:lowerbound|upperbound)\b/.test(line))return;
 const d=line.match(/\bdepth (\d+)\b/),r=line.match(/\bmultipv (\d+)\b/),s=line.match(/\bscore (cp|mate) (-?\d+)\b/),pv=line.match(/\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]?)(?:\s+[a-h][1-8][a-h][1-8][qrbn]?)*)/);
 if(!d||!s||!pv)return;
 const depth=Number(d[1]),rank=r?Number(r[1]):1,n=Number(s[2]),score=s[1]==='mate'?(n===0?-30000:Math.sign(n)*(30000-Math.min(999,Math.abs(n)))):n,lineText=pv[1].trim();
 if(!records.has(depth))records.set(depth,new Map());
 records.get(depth).set(rank,{score,move:lineText.split(/\s+/)[0],line:lineText});
}
function cvWebComparable(root,played,uci){
 let out=null;
 for(const [depth,row] of [...root.entries()].sort((a,b)=>a[0]-b[0])){
  const a=row.get(1),b=row.get(2);if(!a)continue;
  const c=a.move===uci?a:b?.move===uci?b:played?.get(depth)?.get(1);
  if(uci&&(!c||c.move!==uci))continue;
  out={depth,best:a.move,bestScore:a.score,bestLine:a.line};
  if(b&&b.move!==a.move){out.secondScore=b.score;out.secondMove=b.move;}
  if(uci){out.playedScore=c.score;out.playedLine=c.line;}
 }
 return out;
}
const CV_ELO_MIN=1320,CV_ELO_MAX=3190;
function cvValidElo(value){return Number.isInteger(value)&&value>=CV_ELO_MIN&&value<=CV_ELO_MAX;}
function cvWebSelectedMove(records){
 const best=records?.bestmove;
 if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(best||''))return null;
 // In limited-strength mode Stockfish can deliberately select a move other
 // than the top PV. Never substitute PV1 for its final bestmove.
 for(const [depth,row] of [...records.entries()].sort((a,b)=>b[0]-a[0])){
  for(const candidate of row.values())if(candidate.move===best)return {best,bestScore:candidate.score,bestLine:candidate.line,depth};
 }
 return {best,bestScore:null,bestLine:best,depth:null};
}
class CvWebEngine{
 constructor(resources={}){this.resources=cvWebResources(resources);this.worker=new Worker(this.resources.threads>1?'vendor/stockfish-19.js':'vendor/stockfish-19-single.js');this.wait=null;this.closed=false;this.name='';this.eloRange=null;this.limitSupported=false;this.activeElo=null;this.activeMultiPV=null;this.searching=false;this.interrupted=false;this.worker.onmessage=e=>{for(const l of String(e.data).split(/\r?\n/)){if(l.startsWith('id name '))this.name=l.slice(8);this.wait?.accept(l);}};this.worker.onerror=e=>this.fail(Error('Stockfish gagal dimuat: '+(e.message||'worker error')));}
 fail(e){if(this.wait){const w=this.wait;this.wait=null;clearTimeout(w.timer);w.reject(e);}}
 stopSearch(){if(this.searching&&!this.interrupted){this.interrupted=true;this.worker.postMessage('stop');}}
 close(){this.closed=true;this.fail(Error('dibatalkan'));this.worker.terminate();}
 exchange(commands,match,consume,timeout){
  if(this.closed||this.wait)return Promise.reject(Error('mesin sibuk'));
  return new Promise((resolve,reject)=>{const w={reject,timer:null,accept:l=>{consume?.(l);if(match(l)){clearTimeout(w.timer);this.wait=null;resolve(l);}}};this.wait=w;w.timer=setTimeout(()=>{this.fail(Error('Stockfish timeout'));this.close();},timeout);try{for(const c of commands)this.worker.postMessage(c);}catch(e){this.fail(e);}});
 }
 async init(){await this.exchange(['uci'],l=>l==='uciok',l=>{const r=l.match(/^option name UCI_Elo type spin default \d+ min (\d+) max (\d+)\s*$/i);if(r)this.eloRange={min:Number(r[1]),max:Number(r[2])};if(/^option name UCI_LimitStrength type check\b/i.test(l))this.limitSupported=true;},45000);if(!/Stockfish\s+19(?:\b|\.)/i.test(this.name))throw Error('Versi mesin tidak sesuai: '+this.name);await this.exchange(['setoption name Threads value '+this.resources.threads,'setoption name Hash value '+this.resources.hash,'setoption name UCI_LimitStrength value false','setoption name Skill Level value 20','isready'],l=>l==='readyok',null,10000);}
 async prepareSearch(multi,elo=null,fast=false){
  if(elo!==null&&(!cvValidElo(elo)||!this.limitSupported||!this.eloRange||elo<this.eloRange.min||elo>this.eloRange.max))throw Error('Target ELO tidak didukung oleh engine ini.');
  const commands=[];
  if(this.activeElo!==elo){
   if(elo===null)commands.push('setoption name UCI_LimitStrength value false','setoption name Skill Level value 20');
   else commands.push('setoption name UCI_Elo value '+elo,'setoption name UCI_LimitStrength value true');
  }
  if(this.activeMultiPV!==multi||!fast)commands.push('setoption name MultiPV value '+multi);
  if(commands.length){
   await this.exchange([...commands,'isready'],l=>l==='readyok',null,10000);
   this.activeElo=elo;this.activeMultiPV=multi;
  }
 }
 async search(fen,depth,ms,multi,uci,onProgress,onRecords,minProgressDepth=8,options={}){
  const records=new Map();
  await this.prepareSearch(multi,options.elo??null,options.fast===true);
  if(options.current&&!options.current())return records;
  // Recompute after UCI setup: the deadline includes time already spent.
  const bounded=Number.isFinite(options.deadline);
  if(bounded)ms=Math.min(ms,Math.max(Math.max(1,Number(options.minimumMs)||1),Math.floor(options.deadline-Date.now())));
  this.searching=true;this.interrupted=false;
  let stopTimer=null;
  try{
   if(bounded)stopTimer=setTimeout(()=>this.stopSearch(),ms);
   const final=await this.exchange(['position fen '+fen,'go depth '+depth+' movetime '+ms+(uci?' searchmoves '+uci:'')],l=>l.startsWith('bestmove '),l=>{
    cvWebInfo(l,records);if(onRecords)onRecords(records);
    if(onProgress){const r=cvWebComparable(records,null,null);if(r&&r.depth>=minProgressDepth&&(r.secondMove||multi===1))onProgress(r);}
   },ms+15000);
   records.bestmove=String(final).split(/\s+/)[1]||'';
   return records;
  }finally{if(stopTimer!==null)clearTimeout(stopTimer);this.searching=false;}
 }
 async recommendMaximum(fen,depth,ms,onProgress,onRecords,options={}){
  // Only spend search capacity on a second PV when a meaningful comparison
  // is possible. Critical time retains the original single-PV fast path.
  const available=Number.isFinite(options.deadline)?Math.min(ms,options.deadline-Date.now()):ms;
  const multi=!options.instant&&depth>=12&&available>=1200?2:1;
  const records=await this.search(fen,depth,ms,multi,undefined,onProgress,onRecords,8,{fast:true,current:options.current,deadline:options.deadline,minimumMs:options.instant?500:1000});
  const selected=cvWebSelectedMove(records);
  if(!selected||multi!==2)return selected;
  // A brilliant candidate must be the actual final bestmove and have a
  // distinct, same-depth second PV. Never replace bestmove with a sacrifice.
  const row=records.get(selected.depth),first=row?.get(1),second=row?.get(2);
  if(selected.depth>=12&&first?.move===selected.best&&second&&second.move!==selected.best&&Number.isFinite(second.score)&&first.score>=second.score){
   return {...selected,secondMove:second.move,secondScore:second.score};
  }
  return selected;
 }
 async recommendLimited(fen,depth,ms,elo,options={}){
  const fast=options.instant===true||options.fast===true;
  try{
   const records=await this.search(fen,depth,ms,1,undefined,undefined,undefined,8,{elo,fast,current:options.current,deadline:options.deadline});
   return cvWebSelectedMove(records);
  }finally{
   // Keep native strength configured between critical searches. A subsequent
   // full-strength search always restores the unrestricted settings first.
   if(!fast&&!this.closed&&this.activeElo!==null)await this.prepareSearch(1,null,true);
  }
 }
 async analyze(fen,depth,ms,uci,onProgress,onRecords){
  const root=await this.search(fen,depth,uci?Math.floor(ms/2):ms,2,undefined,uci?undefined:onProgress,uci?undefined:onRecords);
  if(this.interrupted&&uci)return cvWebComparable(root,null,uci);
  const played=uci?await this.search(fen,depth,ms-Math.floor(ms/2),1,uci):null;
  return cvWebComparable(root,played,uci);
 }
}