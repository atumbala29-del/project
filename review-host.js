'use strict';
const $=id=>document.getElementById(id);
let boundTabId=null,boundUrl='',sessionToken='',lockedHintKey='',lockedHint=null;
function resetHintLock(){lockedHintKey='';lockedHint=null;}
function hintPositionKey(p,s){return p&&s?toFen(p)+'|'+s.orientation:'';}
function showHint(){if(!hint)return;const label=hint.limited?'ELO '+hint.elo+' · ':hint.brilliant?'Brilian !! · ':'Terbaik · ';$('suggestion').textContent=label+hint.notation+(Number.isFinite(hint.score)?' · '+cvGradeScore(hint.score):'')+(Number.isInteger(hint.depth)?' · Depth '+hint.depth:'')+' · '+hint.line.join(' ');}
let engineInit=null,engineConfig='',phase='',jobs=Promise.resolve(),rootCache=new Map(),lastPlayerStep=null,lastOpponentStep=null,opponentStep=null,opponentMark=null,punishCaptures=[],opponentText='',tabId=null,gradeMark=null,gradeCache=new Map(),patternItems=[],port=null,snapshot=null,position=null,previous=null,worker=null,serial=0,hint=null,tacticalMark=null,gradeText='',attachSerial=0,boardReady=false,lastVerified=null,retryCount=0,retryTimer=null;
const maxThreads=Math.max(1,Math.min(32,navigator.hardwareConcurrency||4));
const settings={strengthMode:'maximum',elo:2000,autoMove:false,instant:false,hint:true,hintMode:'realtime',hintArrow:true,hintVoice:false,voiceRepeatKey:'k:0:control',connectKey:'k:6:c',disconnectKey:'k:6:d',voiceFormat:'detail',voiceName:'auto-id',grade:true,gradeOpponent:false,threat:true,ownThreat:true,tactics:true,threads:Math.min(2,maxThreads),hash:64,depth:20,seconds:5};
try{const saved=JSON.parse(localStorage.getItem('cv-mobile-host-effective-settings')||'{}');for(const k of ['hint','hintArrow','hintVoice','grade','gradeOpponent','threat','ownThreat','tactics'])if(typeof saved[k]==='boolean')settings[k]=saved[k];Object.assign(settings,cvShortcutSettings(saved));if(['maximum','elo'].includes(saved.strengthMode))settings.strengthMode=saved.strengthMode;if(cvValidElo(saved.elo))settings.elo=saved.elo;if(['realtime','adaptive','final'].includes(saved.hintMode))settings.hintMode=saved.hintMode;if(['detail','coordinates'].includes(saved.voiceFormat))settings.voiceFormat=saved.voiceFormat;if(typeof saved.voiceName==='string'&&/^google\b/i.test(saved.voiceName)&&!/\b(?:male|pria|english)\b/i.test(saved.voiceName)&&saved.voiceName.length<=256)settings.voiceName=saved.voiceName;for(const [k,a] of [['threads',Array.from({length:maxThreads},(_,i)=>i+1)],['hash',[32,64,128,256,512,1024]],['depth',[8,12,15,20,25,30,35,40,50]],['seconds',[2,5,10,20,40,60,120]]])if(a.includes(saved[k]))settings[k]=saved[k];}catch{}
for(const [k,a] of [['threads',Array.from({length:maxThreads},(_,i)=>i+1)],['hash',[32,64,128,256,512,1024]],['depth',[8,12,15,20,25,30,35,40,50]],['seconds',[2,5,10,20,40,60,120]]])for(const n of a)$(k).add(new Option(n,n));
for(const k of Object.keys(settings)){const e=$(k);if(!e)continue;if(k==='voiceName'&&settings[k]!=='auto-id')e.add(new Option(settings[k],settings[k]));if(e.type==='checkbox')e.checked=settings[k];else e.value=String(settings[k]);e.onchange=()=>{settings[k]=e.type==='checkbox'?e.checked:['voiceRepeatKey','connectKey','disconnectKey','voiceName','voiceFormat','hintMode'].includes(k)?e.value:Number(e.value);try{localStorage.setItem('cv-mobile-host-effective-settings',JSON.stringify(settings));}catch{}run();};}
function status(s){$('status').textContent=s;}
function cancel(hard=false){serial++;punishCaptures=[];if(hard){if(worker)worker.close();worker=null;engineInit=null;engineConfig='';phase='';}else if((phase==='hint'||phase==='refine'||((settings.instant||settings.autoMove)&&(phase==='grade'||phase==='opponent-grade'))||(phase==='opponent-grade'&&!settings.gradeOpponent))&&worker)worker.stopSearch();hint=null;tacticalMark=null;}
function clear(){try{port?.postMessage({type:'clear'});}catch{}}
function disconnect(){sessionToken='';resetHintLock();gradeMark=null;gradeCache.clear();rootCache.clear();lastPlayerStep=null;lastOpponentStep=null;opponentStep=null;opponentMark=null;opponentText='';patternItems=[];tabId=null;if(retryTimer!==null)clearTimeout(retryTimer);retryTimer=null;retryCount=0;attachSerial++;boardReady=false;$('confirm').disabled=true;cancel(true);clear();port=null;status('Papan dilepas.');snapshot=position=previous=lastVerified=null;gradeText='';$('disconnect').disabled=true;$('fen').value='';$('engine').textContent='Belum terhubung';$('suggestion').textContent='';$('lastGrade').textContent='';$('opponentGrade').textContent='';$('patterns').textContent='';}
function placement(p){return toFen(p).split(' ')[0];}
function validFen(fen){
 const p=parseFen(fen);if(checked(p,-p.t))throw Error('Giliran atau posisi raja tidak legal.');
 for(let i=0;i<128;i++)if(on(i)&&p.b[i].toLowerCase()==='p'&&[0,7].includes(i>>4))throw Error('Pion pada baris promosi.');
 for(const [bit,k,kp,r,rp] of [[1,116,'K',119,'R'],[2,116,'K',112,'R'],[4,4,'k',7,'r'],[8,4,'k',0,'r']])if((p.c&bit)&&(p.b[k]!==kp||p.b[r]!==rp))throw Error('Hak rokade tidak cocok.');
 if(p.ep>=0&&(!on(p.ep)||p.b[p.ep]!=='.'||(p.ep>>4)!==(p.t===1?2:5)||p.b[p.ep+16*p.t]!== (p.t===1?'p':'P')))throw Error('En passant tidak cocok.');
 if(!snapshot||placement(p)!==snapshot.placement)throw Error('Susunan bidak FEN tidak cocok dengan papan.');
 return p;
}
$('confirm').onclick=()=>{try{if(!port||!snapshot||!boardReady)throw Error('Hubungkan papan terlebih dahulu.');if(!$('fen').value.trim())throw Error('FEN masih kosong.');position=validFen($('fen').value);lastVerified=position;previous=null;lastPlayerStep=null;lastOpponentStep=null;opponentStep=null;opponentMark=null;opponentText='';gradeMark=null;gradeText='';run();}catch(e){status(e.message);}};
function receive(msg,timingChanged=false){
 const old=snapshot,wasReady=boardReady;if(old?.key!==msg.key)resetHintLock();if(retryTimer!==null)clearTimeout(retryTimer);retryTimer=null;if(old?.key!==msg.key)retryCount=0;snapshot=msg;boardReady=true;$('confirm').disabled=false;
 if(old&&old.key===msg.key&&position&&JSON.stringify(old.histories||[])===JSON.stringify(msg.histories||[])){if(!wasReady||timingChanged||old.moveDeadline!==msg.moveDeadline)run();else if(msg.refreshRecommendation&&cvCandidateUrl(boundUrl)){if(hint)paint();else if(!phase)run();}return;}
 cancel();clear();gradeText='';gradeMark=null;opponentText='';opponentMark=null;opponentStep=null;previous=null;
 const t=cvDomRecover(lastVerified,msg.placement,msg.mode,msg.histories);
 if(t){
  if((!t.steps.length&&msg.placement===BASE_FEN.split(' ')[0])||(old&&old.orientation!==msg.orientation)){lastPlayerStep=null;lastOpponentStep=null;}
  position=t.position;lastVerified=position;
  const steps=t.steps.slice().reverse();
  previous=steps.find(x=>x.before.t===msg.orientation)||lastPlayerStep;
  opponentStep=steps.find(x=>x.before.t===-msg.orientation)||lastOpponentStep;
  // A complete replay must not retain a later move when navigating backward.
  if(t.steps.length&&toFen(t.steps[0].before)===BASE_FEN){
   previous=steps.find(x=>x.before.t===msg.orientation)||null;
   opponentStep=steps.find(x=>x.before.t===-msg.orientation)||null;
  }
  lastPlayerStep=previous;lastOpponentStep=opponentStep;
 }else position=null;
 if(!position){$('fen').value=msg.placement+' ';$('engine').textContent='Menunggu FEN lengkap';$('suggestion').textContent='';$('lastGrade').textContent='';$('opponentGrade').textContent='';$('patterns').textContent='';status('Papan terbaca, tetapi riwayat langkah belum dapat diverifikasi. Tempel FEN lengkap jika pemulihan otomatis tidak tersedia.');if(retryCount<6){retryCount++;retryTimer=setTimeout(()=>{retryTimer=null;if(port&&snapshot?.key===msg.key&&!position)try{port.postMessage({type:'retry'});}catch{}},500);}return;}
 $('fen').value=toFen(position);run();
}
function paint(){
 if(!port||!snapshot||!position||!boardReady)return;
 const marks=[],team=snapshot.orientation,finished=!!gameOutcome(position,legal(position),null);
 if(!finished&&settings.threat)for(const a of cvTacThreats(position,team).slice(0,5)){for(const i of a.sources)marks.push({square:square(i),kind:'source'});for(const i of a.targets)marks.push({square:square(i),kind:'target'});}
 // Reverse the defending side to find our own threats, using the same legal exchange criteria.
 if(!finished&&settings.ownThreat)for(const a of cvTacThreats(position,-team).slice(0,5)){for(const i of a.sources)marks.push({square:square(i),kind:'own-source'});for(const i of a.targets)marks.push({square:square(i),kind:'own-target'});}
 if(!finished&&settings.tactics&&tacticalMark){for(const i of tacticalMark.sources)marks.push({square:square(i),kind:'source'});for(const i of tacticalMark.targets)marks.push({square:square(i),kind:'target'});}
 if(!finished&&settings.gradeOpponent)for(const capture of punishCaptures){marks.push({square:capture.source,kind:'capture-source'});marks.push({square:capture.target,kind:'capture-target'});}
 const recommendation=!finished&&settings.hint&&hint&&position.t===team?{from:square(hint.move[0]),to:square(hint.move[1]),brilliant:!!hint.brilliant,promotion:hint.move[2]||''}:null;
 const arrow=settings.hintArrow?recommendation:null;
 const autoMoveRecommendation=settings.autoMove?recommendation:null;
 const voice=settings.hintVoice&&recommendation?cvDomVoiceMove(position,hint.move,hint.notation):null;
 try{port.postMessage({type:'marks',key:snapshot.key,marks,arrow,autoMoveRecommendation,voice,voiceRepeatKey:settings.voiceRepeatKey,voiceName:settings.voiceName,voiceFormat:settings.voiceFormat,grade:settings.grade&&gradeMark&&position.b[index(gradeMark.square)]===gradeMark.piece?gradeMark:null,opponentGrade:settings.gradeOpponent&&opponentMark&&position.b[index(opponentMark.square)]===opponentMark.piece?opponentMark:null});}catch{}
}
function renderPatterns(){
 const root=$('patterns');root.textContent='';patternItems=[];if(!position||!snapshot||!settings.tactics)return;
 const data=cvTacPatterns(position,snapshot.orientation).slice(0,6);patternItems=data;
 if(!data.length){root.textContent='Belum ada pola utama pada posisi ini.';return;}
 for(const item of data){const b=document.createElement('button');b.textContent=item.title+' · '+item.detail;b.onclick=()=>{tacticalMark=item;paint();};root.append(b);}
}

function gradeKey(s){return toFen(s.before)+'|'+uc(s.move)+'|'+settings.depth+'|'+settings.seconds;}
function displayGrade(step,g,opponent=false){
 const meta=CV_GRADES[g.kind]||CV_GRADES.unrated,s=san(step.before,step.move);
 let text=s+' · '+meta[1]+(g.depth?' · '+cvGradeScore(g.playedScore)+' · Depth '+g.depth:'');
 if(g.opportunity)text+=' · '+cvOpportunityText(g.opportunity);
 const mark={square:square(step.move[1]),piece:apply(step.before,step.move).b[step.move[1]],kind:g.kind,san:s};
 if(opponent){
  punishCaptures=settings.gradeOpponent?cvDomPunishCaptures(position,snapshot.orientation,step,g):[];
  if(punishCaptures.length)text+=' · Peluang tangkap (estimasi): '+punishCaptures.map(c=>cvReviewPieceName(c.attacker)+' '+c.source+' → '+cvReviewPieceName(c.victim)+' '+c.target+' (+'+(c.gain/100).toFixed(1)+')').join('; ');
  opponentText=text;opponentMark=mark;$('opponentGrade').textContent=text;
 }
 else{gradeText=text;gradeMark=mark;$('lastGrade').textContent=text;}
 try{paint();}catch{}
}
function cvFastRootGrade(step,records){
 if(!records)return null;
 const r=cvWebComparable(records,null,uc(step.move));
 if(!r||r.depth<8)return null;
 const g=cvGradeNativeResult({fen:toFen(step.before),uci:uc(step.move),depth:settings.depth},r);
 return g.depth?g:null;
}
function cacheRoot(fen,records){
 // Copy completed rows; never retain mutable worker search records.
 const rows=rootCache.get(fen)||new Map();
 for(const [depth,row] of records)if(depth>=8&&row.has(1)&&row.has(2))rows.set(depth,new Map(row));
 if(rows.size)rootCache.set(fen,rows);
 if(rootCache.size>24)rootCache.delete(rootCache.keys().next().value);
}
function rememberGrade(key,g){if(g?.depth){const old=gradeCache.get(key);if(!old||g.depth>=old.depth)gradeCache.set(key,g);if(gradeCache.size>150)gradeCache.delete(gradeCache.keys().next().value);}}
async function getEngine(){
 const config=settings.threads+'|'+settings.hash;
 if(!worker||worker.closed||engineConfig!==config){
  if(worker)worker.close();
  worker=new CvWebEngine(settings);engineConfig=config;engineInit=worker.init();
 }
 const w=worker;
 try{await engineInit;return w;}
 catch(e){if(worker===w){w.close();worker=null;engineInit=null;engineConfig='';}throw e;}
}
async function getEngineWithRetry(current){
 try{return await getEngine();}
 catch(e){
  if(!current())throw e;
  $('engine').textContent='Stockfish · Mengulang inisialisasi';
  return getEngine();
 }
}
function cvLimitedHint(fen,result,elo){
 if(!result||!cvValidElo(elo))return null;
 try{
  const p=parseFen(fen),move=legal(p).find(m=>uc(m)===result.best);
  if(!move)return null;
  const replay=cvOpportunityReplay(p,result.bestLine||result.best,result.best);
  return {move,notation:san(p,move),score:Number.isFinite(result.bestScore)?result.bestScore:null,depth:Number.isInteger(result.depth)?result.depth:null,reason:'Pilihan asli Stockfish dengan target ELO '+elo+'.',line:replay.san,side:p.t,brilliant:null,limited:true,elo};
 }catch{return null;}
}
// At most one recovery, only for the still-current position. Never replay input.
async function cvMobileFindRecommendation({query,publish,current,hasHint,allowRetry,recover,onRetry}){
 let attempted=false;
 try{
  const r=await query(false);
  if(!current())return;
  publish(r,true);
 }catch(e){
  if(!current())return;
  if(!allowRetry||hasHint())throw e;
  attempted=true;
  onRetry?.();
  await recover();
  if(!current())return;
  const r=await query(true);
  if(current())publish(r,true);
 }
 if(!attempted&&allowRetry&&current()&&!hasHint()){
  onRetry?.();
  const r=await query(true);
  if(current())publish(r,true);
 }
}
function run(){
 cancel();clear();$('suggestion').textContent='';$('lastGrade').textContent=settings.grade?gradeText:'';$('opponentGrade').textContent=settings.gradeOpponent?opponentText:'';
 if(!port||!snapshot||!position||!boardReady)return;
 status('Papan terhubung · '+(snapshot.mode==='computer'?'Lawan Bot':'Analisis')+' · '+(snapshot.orientation===1?'Putih':'Hitam')+' di bawah');
 const id=serial,p=position,prev=previous,instant=settings.instant===true;
 const deadline=settings.autoMove&&Number.isFinite(snapshot.moveDeadline)?snapshot.moveDeadline:null,timed=deadline!==null;
 const wantHint=settings.hint&&(settings.hintArrow||settings.hintVoice||settings.autoMove)&&p.t===snapshot.orientation&&legal(p).length>0&&!drawReason(p,null);
 const limited=settings.strengthMode==='elo',targetElo=settings.elo,finalMode=limited||settings.hintMode==='final',adaptiveMode=!limited&&settings.hintMode==='adaptive',minHintDepth=Math.min(settings.depth,12),lockKey=hintPositionKey(p,snapshot);
 if(!finalMode||lockedHintKey!==lockKey)resetHintLock();
 if(finalMode&&wantHint&&lockedHint)hint=lockedHint;
 const searchHint=wantHint&&!hint;
 const tasks=[{step:prev,opponent:false,enabled:settings.grade},{step:opponentStep,opponent:true,enabled:settings.gradeOpponent}].filter(x=>x.enabled&&x.step);
 gradeMark=null;opponentMark=null;
 if(!tasks.some(x=>!x.opponent))$('lastGrade').textContent='';
 if(!tasks.some(x=>x.opponent))$('opponentGrade').textContent='';
 for(const task of tasks){
  const step=task.step,key=gradeKey(step);
  task.key=key;task.fast=gradeCache.get(key)||cvFastRootGrade(step,rootCache.get(toFen(step.before)));
  if(task.fast)rememberGrade(key,task.fast);
  displayGrade(step,task.fast||{kind:instant?'unrated':'pending'},task.opponent);
 }
 try{renderPatterns();paint();}catch(e){status('Deteksi pola gagal: '+e.message);}
 if(hint)showHint();
 else if(searchHint)$('suggestion').textContent=finalMode?'Stockfish sedang mencari langkah final…':adaptiveMode?'Stockfish sedang mencari hasil awal yang lebih matang…':'Stockfish sedang mencari langkah terbaik…';
 else if(settings.hint&&(settings.hintArrow||settings.hintVoice)&&p.t!==snapshot.orientation)$('suggestion').textContent='Menunggu giliran sisi bawah.';
 if(!searchHint&&(instant||tasks.every(x=>x.fast))){ $('engine').textContent='Analisis siap';return;}
 jobs=jobs.catch(()=>{}).then(async()=>{
  if(id!==serial||!port)return;
  let w=null;
  try{
   $('engine').textContent=worker&&!worker.closed?'Stockfish 19 · Siap':'Memuat Stockfish 19…';
   w=await getEngineWithRetry(()=>id===serial&&!!port);if(id!==serial)return;
   $('engine').textContent=w.name+' · '+w.resources.threads+' thread · '+w.resources.hash+' MB'+(w.resources.threads!==w.resources.requested?' · diminta '+w.resources.requested+' (isolasi WASM tidak aktif)':'');
   // In critical time, current-position advice must not queue behind grading.
   for(const task of (instant||(timed&&searchHint)?[]:tasks)){
    const {step:prev,key,opponent}=task;
    let g=gradeCache.get(key)||cvFastRootGrade(prev,rootCache.get(toFen(prev.before)));
    if(!g){
     phase=opponent?'opponent-grade':'grade';
     const r=await w.analyze(toFen(prev.before),Math.min(settings.depth,18),Math.min(900,settings.seconds*1000),uc(prev.move));
     g=r?cvGradeNativeResult({fen:toFen(prev.before),uci:uc(prev.move),depth:settings.depth},r):{kind:'unrated',depth:0};
     // A bot reply must not discard an in-flight grade of the same move.
     if(worker===w&&!w.closed)rememberGrade(key,g);
    }
    if(id!==serial)return;
    displayGrade(prev,g,opponent);
   }
   if(searchHint){
    phase='hint';const fen=toFen(p);
    // Realtime publishes validated progress; Final publishes only after completion.
    const current=()=>id===serial&&boardReady&&hintPositionKey(position,snapshot)===lockKey;
    const publish=(r,completed=false)=>{
     if(!current()||(finalMode&&!completed)||(adaptiveMode&&!completed&&(!r||r.depth<minHintDepth)))return;
     const v=limited?cvLimitedHint(fen,r,targetElo):cvHintValidate(fen,r);if(!v)return;
     if(finalMode){lockedHintKey=lockKey;lockedHint=v;}
     hint=v;showHint();try{paint();}catch{}
    };
    const progress=finalMode?undefined:r=>publish(r);
    const remember=records=>{if(worker===w&&!w.closed)cacheRoot(fen,records);};
    // Critical mode uses a single principal variation and publishes the first
    // legal Stockfish result; normal analysis retains the original MultiPV path.
    const query=async(recovery)=>{
     const searchOptions={fast:instant||timed||recovery,current,deadline:timed&&!recovery?deadline-180:null,minimumSearchMs:settings.autoMove?250:1};
     const budget=recovery?Math.min(1000,settings.seconds*1000):settings.seconds*1000;
     if(limited)return w.recommendLimited(fen,instant?Math.min(settings.depth,6):settings.depth,instant?(recovery?Math.min(350,budget):150):budget,targetElo,{...searchOptions,instant});
     if(instant)return cvWebComparable(await w.search(fen,8,1000,1,undefined,progress,remember,1,searchOptions),null,null);
     if(timed||recovery)return cvWebComparable(await w.search(fen,settings.depth,budget,2,undefined,progress,remember,8,searchOptions),null,null);
     return w.analyze(fen,settings.depth,budget,null,progress,remember);
    };
    await cvMobileFindRecommendation({
     query,publish,current,hasHint:()=>!!hint,allowRetry:settings.autoMove,
     onRetry:()=>{$('engine').textContent='Stockfish · Pemulihan analisis';},
     recover:async()=>{
      if(!current())return;
      if(worker===w){w.close();worker=null;engineInit=null;engineConfig='';}
      w=await getEngine();
     }
    });
    if(!current())return;
    if(!hint){$('suggestion').textContent='Belum ada rekomendasi yang tervalidasi';if(settings.autoMove&&cvCandidateUrl(boundUrl))port?.postMessage({type:'practice-status',key:snapshot.key,text:'Stockfish belum menghasilkan rekomendasi valid setelah pemulihan. Periksa engine.'});}
   }
   for(const task of tasks){
    if(instant||(timed&&searchHint)||settings.seconds<=1||id!==serial)break;
    const {step:prev,key,opponent}=task;
    phase='refine';
    const current=gradeCache.get(key);
    if(!current||current.depth<Math.min(settings.depth,18)){
     const r=await w.analyze(toFen(prev.before),settings.depth,settings.seconds*1000,uc(prev.move));
     const g=r?cvGradeNativeResult({fen:toFen(prev.before),uci:uc(prev.move),depth:settings.depth},r):null;
     if(worker===w&&!w.closed)rememberGrade(key,g);
     if(id===serial&&g?.depth)displayGrade(prev,gradeCache.get(key),opponent);
    }
   }
  }catch(e){if(id===serial){$('engine').textContent='Analisis gagal: '+e.message;if(settings.autoMove&&cvCandidateUrl(boundUrl)&&snapshot)try{port?.postMessage({type:'practice-status',key:snapshot.key,text:'Stockfish gagal: '+e.message});}catch{}}if(worker===w||!w){if(worker)worker.close();worker=null;engineInit=null;engineConfig='';}}
  finally{if(worker===w||!worker)phase='';}
 });
}
function applySettings(next){
 if(!next)return;
 if(['maximum','elo'].includes(next.strengthMode)&&settings.strengthMode!==next.strengthMode){resetHintLock();settings.strengthMode=next.strengthMode;}
 if(cvValidElo(next.elo)&&settings.elo!==next.elo){resetHintLock();settings.elo=next.elo;}
 if(['realtime','adaptive','final'].includes(next.hintMode)&&settings.hintMode!==next.hintMode){resetHintLock();settings.hintMode=next.hintMode;}
 if(['depth','seconds','threads','hash'].some(k=>typeof next[k]==='number'&&next[k]!==settings[k])||(typeof next.instant==='boolean'&&next.instant!==settings.instant))resetHintLock();
 for(const k of ['autoMove','instant','hint','hintArrow','hintVoice','grade','gradeOpponent','threat','ownThreat','tactics'])if(typeof next[k]==='boolean')settings[k]=next[k];
 Object.assign(settings,cvShortcutSettings({...settings,...next}));if(['detail','coordinates'].includes(next.voiceFormat))settings.voiceFormat=next.voiceFormat;
 if(typeof next.voiceName==='string'&&next.voiceName.length<=256&&(next.voiceName==='auto-id'||(/^google\b/i.test(next.voiceName)&&!/\b(?:male|pria|english)\b/i.test(next.voiceName))))settings.voiceName=next.voiceName;
 for(const [k,a] of [['threads',Array.from({length:maxThreads},(_,i)=>i+1)],['hash',[32,64,128,256,512,1024]],['depth',[8,10,12,15,20,25,30,35,40,50]],['seconds',[1,2,5,10,20,40,60,120]]])if(a.includes(next[k]))settings[k]=next[k];
}
function state(){return {ok:true,tabId,boundTabId,boundUrl,sessionToken,ready:boardReady,settings:{...settings},fen:$('fen').value,status:$('status').textContent,engine:$('engine').textContent,suggestion:$('suggestion').textContent,lastGrade:$('lastGrade').textContent,opponentGrade:$('opponentGrade').textContent,patterns:patternItems.map(x=>x.title+' · '+x.detail)};}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg?.target!=='cv-host'||sender.id!==chrome.runtime.id)return;
 try{
  if(msg.action==='state'){reply(state());return;}
  if(msg.action==='notice'){status(String(msg.text||''));reply({ok:true});return;}
  if(msg.action==='stop'){disconnect();if(!msg.retain){boundTabId=null;boundUrl='';}reply({ok:true});return;}
  if(msg.action==='ended'){if(msg.tabId===tabId)disconnect();if(msg.tabId===boundTabId){boundTabId=null;boundUrl='';}reply({ok:true});return;}
  if(msg.action==='start'){
   disconnect();tabId=msg.tabId;boundTabId=msg.tabId;boundUrl=msg.url;sessionToken=msg.sessionToken;applySettings(msg.settings);
   port={postMessage(message){if(tabId!=null)chrome.runtime.sendMessage({target:'cv-bg',action:'paint',tabId,message,sessionToken}).catch(()=>{});}};
   status('Menunggu posisi papan');reply({ok:true});return;
  }
  if(msg.action==='repeat-voice'){
   const ok=tabId===msg.tabId&&boardReady&&port&&snapshot&&position&&snapshot.key===msg.key&&position.t===snapshot.orientation&&settings.hint&&settings.hintVoice&&settings.voiceRepeatKey!=='off'&&settings.voiceRepeatKey===msg.repeatKey&&hint;
   if(!ok){reply({ok:false});return;}
   const voice=cvDomVoiceMove(position,hint.move,hint.notation);
   reply(voice?{ok:true,key:snapshot.key,voiceName:settings.voiceName,voiceFormat:settings.voiceFormat,voice}:{ok:false});return;
  }
  if(msg.action==='event'){
   if(tabId!==msg.tabId||!port||msg.sessionToken!==sessionToken){reply({ok:false});return;}
   const event=msg.event;
   if(event.type==='position'){try{if(msg.settings)applySettings(msg.settings);receive(event,!!msg.settings);}catch(e){boardReady=false;cancel();clear();status('Gagal membaca posisi: '+e.message);}}
   else if(event.type==='changing'||event.type==='unavailable'){boardReady=false;cancel();clear();$('suggestion').textContent='Menunggu posisi stabil…';}
  }
  if(msg.action==='settings'){applySettings(msg.settings);try{localStorage.setItem('cv-mobile-host-effective-settings',JSON.stringify(settings));}catch{}run();}
  if(msg.action==='confirm'){$('fen').value=msg.fen;$('confirm').onclick();}
  if(msg.action==='pattern'&&patternItems[msg.index]){tacticalMark=patternItems[msg.index];paint();}
  reply({ok:true});
 }catch(e){reply({error:e.message});}
});
