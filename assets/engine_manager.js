/* Chess Vision 2.3.3: UCI interface. Stockfish runs as an Android ARM64 native process;
   imported engines are standalone JavaScript UCI Web Workers, NOT native EXE/ELF. */
'use strict';
const CV_ENGINE_KEY='chessvision_v23_engine';
const CV_STOCKFISH_NATIVE_AVAILABLE=true; // Native ARM64 is initialized only after user selection.
const CV_ELO_KEY='chessvision_v23_elo';
const CV_LIMIT_KEY='chessvision_v23_limit';
// UCI tuning belongs to the UCI engine, not Kestrel's gameplay modes.
const CV_SF_THINK_KEY='chessvision_v238_sf_think_ms';
const CV_SF_THREADS_KEY='chessvision_v238_sf_threads';
const CV_SF_HASH_KEY='chessvision_v238_sf_hash_mb';
const CV_SF_STYLE_KEY='chessvision_v239_sf_search_style';
let stockfishSearchStyle='adaptive';
const CV_SF_TIMES=[5000,10000,15000,30000,60000];
const CV_SF_THREADS=[1,2,3,4];
const CV_SF_HASH=[32,64,128,256];
let chosenEngine='kestrel';
let stockfishLimit=false;
let stockfishElo=2400;
let stockfishMoveMs=15000;
let stockfishThreads=2;
let stockfishHashMb=128;
let customEngineSource=null;
let customEngineName='';
try {
  const c=localStorage.getItem(CV_ENGINE_KEY);
  if(['kestrel','stockfish','custom'].includes(c)) chosenEngine=c;
  // Retain the last selected engine. Native startup is deferred until a search is requested.
  // Engine startup failures must not overwrite the saved user preference.
  stockfishLimit=localStorage.getItem(CV_LIMIT_KEY)==='1';
  const e=Number(localStorage.getItem(CV_ELO_KEY));if(e>=1320&&e<=3190)stockfishElo=e;
  if(localStorage.getItem(CV_SF_STYLE_KEY)==='fixed')stockfishSearchStyle='fixed';
  const think=Number(localStorage.getItem(CV_SF_THINK_KEY));if(CV_SF_TIMES.includes(think))stockfishMoveMs=think;
  const threads=Number(localStorage.getItem(CV_SF_THREADS_KEY));if(CV_SF_THREADS.includes(threads))stockfishThreads=threads;
  const hash=Number(localStorage.getItem(CV_SF_HASH_KEY));if(CV_SF_HASH.includes(hash))stockfishHashMb=hash;
} catch(_) {}
const CV_ALLOWED_ELO_MIN=1320,CV_ALLOWED_ELO_MAX=3190;
function cvIsKestrel(){return chosenEngine==='kestrel';}
function cvIsUci(){return chosenEngine!=='kestrel';}
function cvEngineLabel(){return chosenEngine==='stockfish'?'Stockfish 19':chosenEngine==='custom'?(customEngineName||'UCI impor'):'Kestrel 2.2';}
function cvUciPrompt(command){
  try {
    const answer=window.prompt(command,'');
    return answer===null?'ERR:Android UCI bridge tidak tersedia':answer;
  } catch(e){return 'ERR:'+String(e.message||e);}
}
function cvPackMove(text){
  if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(text||''))return 0;
  const codes={n:2,b:3,r:4,q:5};
  return index(text.slice(0,2))|(index(text.slice(2,4))<<7)|((codes[text[4]]||0)<<14);
}
class CvNativeTransport {
  constructor(onChunk,onError){
    this.onChunk=onChunk;this.onError=onError;
    const result=cvUciPrompt('CV_START');
    if(result!=='OK')throw Error('Stockfish native belum dapat dijalankan: '+result);
    this.timer=setInterval(()=>{
      const chunk=cvUciPrompt('CV_POLL');
      if(chunk.startsWith('ERR:')){this.onError(chunk);this.destroy();}
      else if(chunk)this.onChunk(chunk);
    },55);
  }
  send(text){const r=cvUciPrompt('CV_SEND:'+text);if(r!=='OK')throw Error(r);}
  destroy(){if(this.timer){clearInterval(this.timer);this.timer=null;}cvUciPrompt('CV_STOP');}
}
class CvWorkerTransport {
  constructor(source,onChunk,onError){
    this.onChunk=onChunk;this.onError=onError;
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    try {this.worker=new Worker(url);} finally {URL.revokeObjectURL(url);}
    this.worker.onmessage=ev=>{
      const text=typeof ev.data==='string'?ev.data:(ev.data && typeof ev.data.data==='string'?ev.data.data:'');
      if(text)this.onChunk(text+'\n');
    };
    this.worker.onerror=ev=>this.onError('UCI Worker error: '+(ev.message||'unknown'));
  }
  send(text){this.worker.postMessage(text);}
  destroy(){this.worker.terminate();}
}
// A conservative early-stop policy. This does not replace Stockfish's search.
function cvAdaptiveStable(samples,budget,elapsed){
  if(samples.length<4||elapsed<Math.max(850,Math.min(3000,Math.floor(budget*.22))))return false;
  const tail=samples.slice(-4),last=tail[3];
  if(last.depth<18||last.nodes<100000||last.depth-tail[0].depth<3)return false;
  if(tail.some((p,i)=>!p.exact||p.mate||p.uci!==last.uci||Math.abs(p.score)>=29000||(i>0&&p.depth!==tail[i-1].depth+1)))return false;
  return Math.max(...tail.map(p=>p.score))-Math.min(...tail.map(p=>p.score))<=20;
}
class CvUciAdapter {
  constructor(type){
    this.type=type;
    this.onmessage=null;this.onerror=null;this.pending=null;this.job=null;
    this.buffer='';this.ready=false;this.stopped=false;
    this.lines=new Map();this.bestInfo=null;this.started=0;
    this.stability=[];this.stopRequested=false;this.adaptiveStopped=false;
    // Do not reset Stockfish Hash on every turn: retain its transposition table.
    this.options=new Map();
    this.transport=type==='stockfish'
      ?new CvNativeTransport(s=>this.receive(s),s=>this.fail(s))
      :new CvWorkerTransport(customEngineSource,s=>this.receive(s),s=>this.fail(s));
    this.transport.send('uci');
    this.timeout=setTimeout(()=>this.fail('Engine tidak membalas uci/readyok (timeout 12 detik).'),12000);
  }
  emit(data){if(this.onmessage)this.onmessage({data});}
  fail(error){
    if(this.stopped)return;
    this.emit({type:'error',id:this.job?.id??this.pending?.id,error});
    this.terminate();
    if(this.type==='stockfish' && typeof $==='function') {
      const status=$('engineImportStatus');
      if(status)status.textContent='Stockfish gagal: '+String(error).slice(0,190)+' · tidak ada fallback otomatis.';
    }
  }
  receive(chunk){
    if(this.stopped)return;
    this.buffer+=chunk;
    // An engine may send a very long info/debug line; bound retained data.
    if(this.buffer.length>262144)this.buffer=this.buffer.slice(-65536);
    const lines=this.buffer.split(/\r?\n/);this.buffer=lines.pop();
    for(const line of lines)try{this.handleLine(line.trim());}catch(e){this.fail(String(e));}
  }
  handleLine(line){
    if(!line)return;
    if(line==='uciok'){this.transport.send('isready');return;}
    if(line==='readyok'){
      this.ready=true;clearTimeout(this.timeout);this.timeout=null;this.emit({type:'ready'});
      if(this.pending){const job=this.pending;this.pending=null;this.run(job);}
      return;
    }
    if(!this.job)return;
    if(line.startsWith('info ')){
      const depth=Number(/\bdepth\s+(\d+)/.exec(line)?.[1]||0);
      const pv=/\bpv\s+(.+)$/.exec(line)?.[1]?.trim().split(/\s+/)||[];
      if(!depth||!pv.length)return;
      const cp=/\bscore\s+cp\s+(-?\d+)/.exec(line);
      const mate=/\bscore\s+mate\s+(-?\d+)/.exec(line);
      if(!cp&&!mate)return;
      const score=cp?Number(cp[1]):(Number(mate[1])>=0?1:-1)*(30000-Math.abs(Number(mate[1]))*2);
      const multipv=Number(/\bmultipv\s+(\d+)/.exec(line)?.[1]||1);
      const data={uci:pv[0],line:pv.slice(0,10),score,depth,
        nodes:Number(/\bnodes\s+(\d+)/.exec(line)?.[1]||0),proof:mate?Math.abs(Number(mate[1])):0,
        primary:multipv===1,elapsed:Date.now()-this.started,exact:!(/\b(?:upperbound|lowerbound)\b/.test(line)),mate:!!mate};
      this.lines.set(multipv,data);
      if(multipv===1){this.bestInfo=data;
        this.emit({type:'progress',id:this.job.id,depth:data.depth,nodes:data.nodes,score:data.score,move:cvPackMove(data.uci)});
        // Only unrestricted Stockfish automatic play may stop early; never manual MultiPV.
        if(this.job && this.type==='stockfish' && this.job.adaptive && !stockfishLimit && !this.stopRequested){
          const prev=this.stability[this.stability.length-1];
          if(!data.exact||data.mate||!cvPackMove(data.uci))this.stability=[];
          else if(!prev||data.depth>prev.depth){this.stability.push(data);if(this.stability.length>4)this.stability.shift();}
          else if(data.depth===prev.depth)this.stability[this.stability.length-1]=data;
          else this.stability=[];
          if(cvAdaptiveStable(this.stability,this.job.ms,data.elapsed)){
            this.adaptiveStopped=true;this.stopSearch();
          }
        }
      }
      return;
    }
    if(line.startsWith('bestmove ')){
      const uci=line.split(/\s+/)[1];
      const task=this.job;this.job=null;
      const top=this.bestInfo || {uci,score:0,depth:0,nodes:0,line:[uci],proof:0};
      const elapsed=Date.now()-this.started;
      if(task.type==='multi'){
        const candidates=Array.from(this.lines.entries()).sort((a,b)=>a[0]-b[0]).map(([_,d])=>d);
        if(!candidates.some(d=>d.uci===uci)) candidates.unshift({...top,uci,primary:true});
        this.emit({type:'multiDone',id:task.id,candidates:candidates.slice(0,5),elapsed});
      } else {
        this.emit({type:'done',id:task.id,move:cvPackMove(uci),score:top.score,
          depth:top.depth,nodes:top.nodes,line:top.line,elapsed,adaptiveStopped:this.adaptiveStopped});
      }
    }
  }
  postMessage(task){
    if(!['search','multi'].includes(task?.type))return;
    if(!this.ready){this.pending=task;return;}
    this.run(task);
  }
  setOption(name,value){
    const text=String(value);
    if(this.options.get(name)===text)return;
    this.transport.send('setoption name '+name+' value '+text);
    this.options.set(name,text);
  }
  stopSearch(){
    if(!this.stopped && this.job && !this.stopRequested){this.stopRequested=true;this.transport.send('stop');}
  }
  run(task){
    if(this.stopped)return;
    try {
      this.job=task;this.lines.clear();this.bestInfo=null;this.started=Date.now();
      this.stability=[];this.stopRequested=false;this.adaptiveStopped=false;
      const multi=task.type==='multi';
      if(this.type==='stockfish'){
        this.setOption('Threads',stockfishThreads);
        this.setOption('Hash',stockfishHashMb);
        this.setOption('Skill Level',20);
        this.setOption('UCI_LimitStrength',stockfishLimit?'true':'false');
        if(stockfishLimit)this.setOption('UCI_Elo',stockfishElo);
        this.setOption('Move Overhead',90);
      }
      // A single principal variation is required for maximum playing strength.
      this.setOption('MultiPV',multi?5:1);
      const hasHistory=typeof task.rootFen==='string' && Array.isArray(task.moves)
          && task.moves.every(m=>/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
      this.transport.send('position fen '+(hasHistory?task.rootFen:task.fen)
        +(hasHistory&&task.moves.length?' moves '+task.moves.join(' '):''));
      const budget=Math.max(30,Math.floor(task.ms*.97));
      this.transport.send('go movetime '+budget);
    }catch(e){this.fail(String(e.message||e));}
  }
  terminate(){
    if(this.stopped)return;
    this.stopped=true;
    if(this.timeout)clearTimeout(this.timeout);
    if(this.transport)this.transport.destroy();
  }
}
function cvCreateUciWorker(){
  if(chosenEngine==='custom'&&!customEngineSource)throw Error('Impor dulu engine UCI JavaScript (.js).');
  if(chosenEngine==='stockfish'&&!CV_STOCKFISH_NATIVE_AVAILABLE) throw Error('Stockfish ARM64 hanya tersedia dalam APK bundel native.');
  return new CvUciAdapter(chosenEngine);
}
function cvEngineChanged(){
  const value=$('engineChoice').value;
  if(!['kestrel','stockfish','custom'].includes(value))return;
  if(value==='stockfish'&&!CV_STOCKFISH_NATIVE_AVAILABLE){
    $('engineChoice').value=chosenEngine;
    $('engineImportStatus').textContent='Stockfish 19 membutuhkan perangkat Android ARM64.';
    return;
  }
  if(value==='custom'&&!customEngineSource){
    $('engineChoice').value=chosenEngine;
    $('engineImportStatus').textContent='Belum ada engine UCI JS. Pilih file .js lebih dulu.';
    return;
  }
  if(value===chosenEngine)return;
  clearAutomatic();
  if(engineWorker){engineWorker.terminate();engineWorker=null;}
  chosenEngine=value;
  try{localStorage.setItem(CV_ENGINE_KEY,value);}catch(_){}
  cvSyncEngineUi();
  $('engineImportStatus').textContent='Aktif: '+cvEngineLabel();
  resetBotClock();resetAnalysis();refresh();persistGame();scheduleEngine();
}
function cvStrengthChanged(){
  stockfishLimit=$('strengthMode').value==='elo';
  $('eloRow').hidden=!stockfishLimit;
  try{localStorage.setItem(CV_LIMIT_KEY,stockfishLimit?'1':'0');}catch(_){}
  cvSyncEngineUi();if(engineWorker&&chosenEngine==='stockfish'){clearAutomatic();engineWorker.terminate();engineWorker=null;scheduleEngine();}
  if(typeof refresh==='function')refresh();
}
function cvEloChanged(){
  stockfishElo=Math.max(CV_ALLOWED_ELO_MIN,Math.min(CV_ALLOWED_ELO_MAX,Math.round(Number($('stockfishElo').value)/10)*10));
  $('eloValue').textContent=String(stockfishElo);
  try{localStorage.setItem(CV_ELO_KEY,String(stockfishElo));}catch(_){}
  if(engineWorker&&chosenEngine==='stockfish'){clearAutomatic();engineWorker.terminate();engineWorker=null;scheduleEngine();}
  cvSyncEngineUi();if(typeof refresh==='function')refresh();
}
function cvSyncEngineUi(){
  const kestrel=cvIsKestrel();
  const group=$('kestrelModeSection');if(group)group.hidden=!kestrel;
  const sf=$('stockfishSettings');if(sf)sf.hidden=chosenEngine!=='stockfish';
  const gameClock=$('kestrelClockRow');if(gameClock)gameClock.hidden=!kestrel;
  const clock=$('clockWrap');if(clock)clock.hidden=!kestrel;
  const dropdown=$('engineChoice');if(dropdown)dropdown.value=chosenEngine;
  const strength=$('stockfishStrengthLabel');if(strength)strength.textContent=stockfishLimit?'Target ELO '+stockfishElo:'Maximum · unrestricted UCI';
  const style=$('stockfishSearchStyle');if(style)style.value=stockfishSearchStyle;
  const think=$('stockfishThinkMs');if(think)think.value=String(stockfishMoveMs);
  const timeLabel=$('stockfishTimeLabel');if(timeLabel)timeLabel.textContent=stockfishSearchStyle==='adaptive'?'Maksimum per langkah':'Waktu per langkah';
  const threads=$('stockfishThreads');if(threads)threads.value=String(stockfishThreads);
  const hash=$('stockfishHash');if(hash)hash.value=String(stockfishHashMb);
  if(typeof refresh==='function' && $('engineProfileName')){
    $('engineProfileName').textContent=cvEngineLabel();
    const info=$('engineProfileMeta');
    if(info)info.textContent=kestrel?'Custom WASM · mode '+APP_MODES[appMode]:chosenEngine==='stockfish'
      ?(stockfishLimit?'ELO '+stockfishElo:'Kekuatan penuh')+' · '+(stockfishSearchStyle==='adaptive'?'≤':'')+(stockfishMoveMs/1000)+' dtk · '+stockfishThreads+'T / '+stockfishHashMb+'MB'
      :'UCI Worker · pengaturan mandiri';
    $('app')?.classList.toggle('uci-engine',!kestrel);
    $('app')?.classList.toggle('stockfish-engine',chosenEngine==='stockfish');
  }
}
function cvSearchStyleChanged(){
  const v=$('stockfishSearchStyle').value;
  if(!['adaptive','fixed'].includes(v))return;
  stockfishSearchStyle=v;
  try{localStorage.setItem(CV_SF_STYLE_KEY,v);}catch(_){}
  cvSyncEngineUi();if(typeof refresh==='function')refresh();persistGame();
}
function cvResourceChanged(){
  const think=Number($('stockfishThinkMs').value);
  const threads=Number($('stockfishThreads').value);
  const hash=Number($('stockfishHash').value);
  if(!CV_SF_TIMES.includes(think)||!CV_SF_THREADS.includes(threads)||!CV_SF_HASH.includes(hash))return;
  const resourceChanged=threads!==stockfishThreads||hash!==stockfishHashMb;
  stockfishMoveMs=think;stockfishThreads=threads;stockfishHashMb=hash;
  try{localStorage.setItem(CV_SF_THINK_KEY,String(think));localStorage.setItem(CV_SF_THREADS_KEY,String(threads));localStorage.setItem(CV_SF_HASH_KEY,String(hash));}catch(_){}
  if(resourceChanged && chosenEngine==='stockfish' && engineWorker){
    clearAutomatic();engineWorker.terminate();engineWorker=null;scheduleEngine();
  }
  cvSyncEngineUi();if(typeof persistGame==='function')persistGame();
}
const CV_ENGINE_DB='chessvision_engines_v23';
function cvEngineDb(){return new Promise((resolve,reject)=>{
  const req=indexedDB.open(CV_ENGINE_DB,1);
  req.onupgradeneeded=()=>req.result.createObjectStore('engines');
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
});}
async function cvPersistCustom(name,source){
  const db=await cvEngineDb();
  try{await new Promise((resolve,reject)=>{
    const tx=db.transaction('engines','readwrite');tx.objectStore('engines').put({name,source},'current');
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
}
async function cvRestoreCustom(){
  try{
    const db=await cvEngineDb();
    const record=await new Promise((resolve,reject)=>{
      const tx=db.transaction('engines','readonly');const r=tx.objectStore('engines').get('current');
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });db.close();
    if(record && typeof record.source==='string'){
      customEngineSource=record.source;customEngineName=record.name;
      $('engineChoice').querySelector('[value="custom"]').textContent='UCI: '+record.name;
      $('engineImportStatus').textContent='Engine impor tersedia: '+record.name;
    }
  }catch(e){
    try{const r=JSON.parse(localStorage.getItem(CV_ENGINE_DB+'_fallback')||'null');
      if(r?.name&&r?.source){customEngineSource=r.source;customEngineName=r.name;
        $('engineChoice').querySelector('[value="custom"]').textContent='UCI: '+r.name;}
    }catch(_){}
  }
  if(chosenEngine==='custom'&&!customEngineSource){chosenEngine='kestrel';$('engineChoice').value='kestrel';}
  else $('engineChoice').value=chosenEngine;
  cvSyncEngineUi();
}
async function cvImportJsEngine(event){
  const file=event.target.files?.[0];if(!file)return;
  const status=$('engineImportStatus');
  if(!/\.js$/i.test(file.name)||file.size>12*1024*1024||file.size<10){
    status.textContent='Impor hanya JavaScript UCI Worker (.js) sampai 12 MB.';return;
  }
  try{
    const source=await file.text();
    if(!/postMessage|onmessage|addEventListener/.test(source))throw Error('File tidak tampak seperti UCI Worker.');
    let saved=false;
    try{await cvPersistCustom(file.name,source);saved=true;}
    catch(_){try{if(source.length<1800000){localStorage.setItem(CV_ENGINE_DB+'_fallback',JSON.stringify({name:file.name,source}));saved=true;}}catch(_){} }
    customEngineSource=source;customEngineName=file.name;
    $('engineChoice').querySelector('[value="custom"]').textContent='UCI: '+file.name;
    status.textContent='Diimpor: '+file.name+' (Worker UCI). '+(saved?'Tersimpan.':'Hanya sesi ini.')+' Pilih di menu Mesin.';
  }catch(e){status.textContent='Impor gagal: '+e.message;}
  event.target.value='';
}
function cvInitManager(){
  const disabled=$('engineChoice').querySelector('option[value="stockfish"]');
  if(disabled){disabled.disabled=false;disabled.textContent='Stockfish 19 (Android ARM64, built-in)';}
  $('engineImportStatus').textContent='Aktif: '+cvEngineLabel()+' · Pilihan engine tersimpan otomatis. Stockfish dimulai saat pencarian diperlukan.';
  $('strengthMode').value=stockfishLimit?'elo':'max';
  $('eloRow').hidden=!stockfishLimit;
  $('stockfishElo').value=String(stockfishElo);
  $('eloValue').textContent=String(stockfishElo);
  $('engineChoice').value=chosenEngine;
  cvSyncEngineUi();
  cvRestoreCustom();
}
