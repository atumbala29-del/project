'use strict';
importScripts('review-dom-core.js');
const page=n=>chrome.runtime.getURL(n);
// Mobile uses the action popup; the same panel is also available in extension options.
let creating=null,recoveringHost=null,activeSession=null,restorePromise=null,sessionWrites=Promise.resolve();
const SESSION_KEY='cv-mobile-session';
function isDeadReceiverError(err){
 const m=String(err||'').toLowerCase();
 return m.includes('receiving end does not exist')||m.includes('message port closed')||m.includes('could not establish connection');
}
let mobileHostTabId=null;
async function offscreenExists(){
 try{
  if(typeof chrome.offscreen?.hasDocument==='function')return await chrome.offscreen.hasDocument();
  if(typeof chrome.runtime.getContexts==='function')return (await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[page('review-host.html')]})).length>0;
 }catch{}
 return false;
}
async function hostTabs(){
 const tabs=await chrome.tabs.query({}).catch(()=>[]);
 return tabs.filter(t=>t.id!=null&&(t.url===page('review-host.html')||t.pendingUrl===page('review-host.html')));
}
async function hasHost(){return await offscreenExists()||(await hostTabs()).length>0;}
async function closeHost(){
 if(await offscreenExists())await chrome.offscreen.closeDocument().catch(()=>{});
 const tabs=await hostTabs();
 await Promise.all(tabs.map(t=>chrome.tabs.remove(t.id).catch(()=>{})));
 mobileHostTabId=null;
}
async function waitHostReady(attempts=3){
 for(let i=0;i<attempts;i++){
  const s=await hostRaw('state',{},1000);
  if(s?.ok)return s;
  if(i+1<attempts)await new Promise(resolve=>setTimeout(resolve,250));
 }
 return null;
}
async function ensureHost(){
 if(creating)return creating;
 creating=(async()=>{
  const offscreen=await offscreenExists(),existing=await hostTabs();
  if(offscreen||existing.length){
   if(existing.length)mobileHostTabId=existing[0].id;
   if(await waitHostReady())return;
   if(activeSession)throw Error('Host Stockfish tidak merespons.');
   await closeHost();
  }
  if(typeof chrome.offscreen?.createDocument==='function'){
   try{
    await chrome.offscreen.createDocument({url:'review-host.html',reasons:['WORKERS'],justification:'Run the Stockfish worker independently of the mobile controller.'});
    if(await waitHostReady(10))return;
    await chrome.offscreen.closeDocument().catch(()=>{});
   }catch(e){console.warn('Offscreen host unavailable, using background extension tab',e);}
  }
  const tab=await chrome.tabs.create({url:page('review-host.html'),active:false});
  mobileHostTabId=tab.id;
  // Wait for the host's message listener before accepting the first request.
  if(await waitHostReady(20))return;
  if(mobileHostTabId!=null)await chrome.tabs.remove(mobileHostTabId).catch(()=>{});
  mobileHostTabId=null;
  throw Error('Host Stockfish tidak siap. Periksa dukungan extension dan tab background Kribo.');
 })().finally(()=>{creating=null;});
 return creating;
}
function hostRaw(action,data={},timeoutMs=3500){
 return new Promise(resolve=>{
  let settled=false;
  const timer=setTimeout(()=>{
   if(settled)return;
   settled=true;
   resolve({ok:false,timedOut:true});
  },timeoutMs);
  try{
   chrome.runtime.sendMessage({target:'cv-host',action,...data},res=>{
    const err=chrome.runtime.lastError;
    if(settled)return;
    settled=true;
    clearTimeout(timer);
    if(err)resolve({ok:false,error:err.message||String(err)});
    else resolve(res||{ok:false});
   });
  }catch(e){
   if(!settled){
    settled=true;
    clearTimeout(timer);
    resolve({ok:false,error:e.message||String(e)});
   }
  }
 });
}
async function recoverHost(){
 if(recoveringHost)return recoveringHost;
 recoveringHost=(async()=>{
  try{
   if(creating)await creating;
   const session=activeSession;
   if(session){
    const live=await board(session.tabId,'session-status',{},1500);
    if(activeSession!==session||!live?.connected||live.sessionToken!==session.sessionToken||live.url!==session.url)throw Error('Sesi papan sudah berubah.');
   }
   if(await hasHost())await closeHost();
   await ensureHost();
   if(session&&activeSession===session){
    const started=await hostRaw('start',{tabId:session.tabId,url:session.url,settings:session.settings,sessionToken:session.sessionToken},3500);
    if(!started?.ok)throw Error(started?.error||'Host gagal memulihkan sesi.');
    const fresh=await board(session.tabId,'session-refresh',{sessionToken:session.sessionToken},1500);
    if(!fresh?.ok)throw Error(fresh?.error||'Papan belum siap.');
   }
  }finally{
   recoveringHost=null;
  }
 })();
 return recoveringHost;
}
async function host(action,data={}){
 if(['stop','ended'].includes(action)&&!await hasHost())return {ok:true};
 const res=await hostRaw(action,data,3500);
 if((res?.timedOut||isDeadReceiverError(res?.error))&&['event','settings','start','confirm','pattern'].includes(action)&&activeSession){
  const session=activeSession;
  try{await recoverHost();}catch(e){return {ok:false,error:e.message||'Pemulihan host gagal.'};}
  if(activeSession===session&&action==='event')return {ok:true,recovering:true};
  if(activeSession===session&&action==='settings')return hostRaw(action,data,3500);
 }
 return res;
}
function board(tabId,action,data={},timeoutMs=5000){
 return new Promise(resolve=>{
  if(tabId==null){resolve({ok:false,error:'Tab tidak tersedia.'});return;}
  let settled=false;
  const finish=result=>{if(settled)return;settled=true;clearTimeout(timer);resolve(result);};
  const timer=setTimeout(()=>finish({ok:false,timedOut:true,error:'Papan tidak merespons dalam batas waktu.'}),timeoutMs);
  try{
   chrome.tabs.sendMessage(tabId,{target:'cv-board',action,...data},res=>{
    const err=chrome.runtime.lastError;
    finish(err?{ok:false,error:err.message||String(err)}:res||{ok:false,error:'Papan tidak mengirim respons.'});
   });
  }catch(e){finish({ok:false,error:e.message||String(e)});}
 });
}
async function activeTab(){
 const cur=(await chrome.tabs.query({active:true,currentWindow:true}).catch(()=>[]))[0];
 if(cur?.url&&cvCandidateUrl(cur.url))return cur;
 const all=await chrome.tabs.query({}).catch(()=>[]);
 const candidates=all.filter(t=>t.url&&cvCandidateUrl(t.url));
 if(!candidates.length)return cur;
 candidates.sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0));
 return candidates[0];
}
async function validTab(id){try{const t=await chrome.tabs.get(id);return cvCandidateUrl(t.url||'');}catch{return false;}}
let voiceTab=null,voiceKey='',voiceEpoch=0,voiceBusy=false,voiceSerial=0,repeatPending=false,sessionJobs=Promise.resolve(),indonesianVoices=[],autoMoveState={enabled:false,maxDelay:5,dynamicTimer:true,dynamicThreshold:30},userBaseSettings=null,appliedStockfishTier='',lastClockSeconds=null;
function cvIndonesianVoices(voices){
 const result=(Array.isArray(voices)?voices:[]).filter(v=>typeof v.voiceName==='string'&&/^google\b/i.test(v.voiceName)&&/^id(?:[-_]ID)?$/i.test(v.lang||'')&&v.gender!=='male'&&!/\b(male|pria)\b/i.test(v.voiceName)&&(!Array.isArray(v.eventTypes)||!v.eventTypes.length||v.eventTypes.includes('end')));
 const rank=v=>/^google\s+(bahasa\s+)?indonesia(?:n)?$/i.test(v.voiceName.trim())?0:v.gender==='female'||/\b(female|wanita)\b/i.test(v.voiceName)?1:2;
 return result.sort((a,b)=>rank(a)-rank(b)||a.voiceName.localeCompare(b.voiceName));
}
async function refreshIndonesianVoices(){
 try{indonesianVoices=cvIndonesianVoices(await chrome.tts.getVoices());}catch{indonesianVoices=[];}
 return indonesianVoices;
}
function selectedIndonesianVoice(name){return indonesianVoices.find(v=>v.voiceName===name)||indonesianVoices[0];}

function notifyVoiceBusy(tabId,busy){if(tabId!=null)board(tabId,'voice-busy',{busy});}
function finishVoice(serial,tabId){if(serial!==voiceSerial)return;voiceBusy=false;notifyVoiceBusy(tabId,false);}
function stopVoice(reset=true){
 voiceEpoch++;voiceSerial++;voiceBusy=false;
 const old=voiceTab;voiceTab=null;
 if(old!==null){
  try{chrome.tts.stop();}catch{}
  board(old,'stop-speak');
  notifyVoiceBusy(old,false);
 }
 if(reset)voiceKey='';
}
function cvVoicePhrase(v,format='detail'){
 const validSquare=s=>typeof s==='string'&&/^[a-h][1-8]$/.test(s);
 const names={p:'pion',n:'kuda',b:'bishop',r:'benteng',q:'ratu',k:'raja'};
 if(!v||!validSquare(v.from)||!validSquare(v.to)||!Object.hasOwn(names,v.piece))return null;
 if(v.promotion&&!['q','r','b','n'].includes(v.promotion))return null;
 const numbers=['','satu','dua','tiga','empat','lima','enam','tujuh','delapan'],letters={a:'a',b:'be',c:'ce',d:'de',e:'e',f:'ef',g:'ge',h:'ha'};
 const say=s=>letters[s[0]]+' '+numbers[Number(s[1])];
 if(format==='coordinates')return say(v.from)+' ke '+say(v.to)+(v.promotion?', promosi jadi '+names[v.promotion]:'');
 let phrase;
 if(v.castle){
  if(v.piece!=='k'||!['short','long'].includes(v.castle.side)||!validSquare(v.castle.rook))return null;
  phrase='Rokade '+(v.castle.side==='short'?'pendek':'panjang')+', raja '+say(v.from)+' ke '+say(v.to)+', benteng '+say(v.castle.rook);
 }else if(v.capture){
  if(!Object.hasOwn(names,v.capture.piece)||!validSquare(v.capture.square))return null;
  phrase=names[v.piece]+' '+say(v.from)+' makan '+names[v.capture.piece]+' '+say(v.capture.square);
  if(v.enPassant)phrase+=', en passant ke '+say(v.to);
 }else phrase=names[v.piece]+' '+say(v.from)+' ke '+say(v.to);
 if(v.promotion)phrase+=', promosi jadi '+names[v.promotion];
 if(v.check==='mate')phrase+=', skakmat';else if(v.check==='check')phrase+=', skak';
 return phrase;
}
function speakMove(tabId,message,force=false){
 const v=message?.voice;
 const phrase=cvVoicePhrase(v,message.voiceFormat);
 if(!phrase)return false;
 const selected=selectedIndonesianVoice(message.voiceName);
 const voiceId=selected?selected.voiceName:'android-webspeech';
 const key=tabId+'|'+message.key+'|'+v.from+v.to+(v.promotion||'')+'|'+voiceId+'|'+message.voiceFormat;
 if(force&&voiceBusy)return false;
 if(!force&&voiceKey===key)return false;
 voiceKey=key;voiceTab=tabId;
 if(!selected){
  board(tabId,'speak-fallback',{phrase,key:message.key});
  return true;
 }
 const serial=++voiceSerial;voiceBusy=true;notifyVoiceBusy(tabId,true);
 setTimeout(()=>finishVoice(serial,tabId),12000);
 try{
  chrome.tts.speak(phrase,{lang:selected.lang,voiceName:selected.voiceName,...(selected.extensionId?{extensionId:selected.extensionId}:{}),rate:1,pitch:1,volume:1,enqueue:false,requiredEventTypes:['end'],onEvent:event=>{if(['end','interrupted','cancelled','error'].includes(event.type))finishVoice(serial,tabId);}},()=>{
   const err=chrome.runtime.lastError;
   if(err){
    finishVoice(serial,tabId);
    board(tabId,'speak-fallback',{phrase,key:message.key});
   }
  });
  return true;
 }catch{
  finishVoice(serial,tabId);
  board(tabId,'speak-fallback',{phrase,key:message.key});
  return true;
 }
}
function syncAutoMoveConfig(s){
 if(!s)return;
 if(typeof s.autoMove==='boolean')autoMoveState.enabled=s.autoMove;
 if(s.autoMoveMaxDelay!=null&&Number.isFinite(Number(s.autoMoveMaxDelay)))autoMoveState.maxDelay=Math.max(0,Number(s.autoMoveMaxDelay));
 if(typeof s.dynamicTimer==='boolean')autoMoveState.dynamicTimer=s.dynamicTimer;
 if(s.dynamicThreshold!=null&&Number.isFinite(Number(s.dynamicThreshold)))autoMoveState.dynamicThreshold=Math.max(5,Number(s.dynamicThreshold));
}
function resolveDynamicHostSettings(clockSeconds,fallbackSettings){
 const base=userBaseSettings||fallbackSettings||{};
 const hintForced=autoMoveState.enabled?true:base.hint;
 const automatic=!!autoMoveState.enabled;
 const isAndroid=/Android/i.test(navigator.userAgent||'');
 const mobileCap=isAndroid?{hintMode:'realtime',depth:Math.min(Number(base.depth)||12,12),seconds:Math.min(Number(base.seconds)||2,2)}:{};
 if(!autoMoveState.dynamicTimer||typeof clockSeconds!=='number'||!Number.isFinite(clockSeconds)){
  return {tier:'normal',settings:{...base,...mobileCap,hint:hintForced,autoMove:automatic,instant:false}};
 }
 const thr=Math.max(5,Number(autoMoveState.dynamicThreshold)||30);
 if(clockSeconds<=thr){
  return {tier:'critical',settings:{...base,hint:hintForced,autoMove:automatic,instant:true,hintMode:'realtime',depth:8,seconds:1}};
 }
 if(clockSeconds<=thr*2){
  const midDepth=Math.min(Number(base.depth)||12,10);
  const midSeconds=Math.min(Number(base.seconds)||2,2);
  return {tier:'medium',settings:{...base,hint:hintForced,autoMove:automatic,instant:false,hintMode:'realtime',depth:midDepth,seconds:midSeconds}};
 }
 return {tier:'normal',settings:{...base,...mobileCap,hint:hintForced,autoMove:automatic,instant:false}};
}
// Session storage contains identity and preferences only, not moves.
function persistSession(){
 const record=activeSession?{tabId:activeSession.tabId,url:activeSession.url,sessionToken:activeSession.sessionToken,baseSettings:userBaseSettings?{...userBaseSettings}:null}:null;
 sessionWrites=sessionWrites.catch(()=>{}).then(async()=>{
  try{
   if(!chrome.storage?.session)return;
   if(record)await chrome.storage.session.set({[SESSION_KEY]:record});
   else await chrome.storage.session.remove(SESSION_KEY);
  }catch{}
 });
 return sessionWrites;
}
function matchingSession(st,live,tab){
 return !!(tab&&st?.ok&&live?.ok&&live.connected&&st.tabId===tab.id&&st.boundUrl===tab.url&&live.url===tab.url&&typeof st.sessionToken==='string'&&st.sessionToken&&st.sessionToken===live.sessionToken);
}
async function restoreSession(){
 if(restorePromise)return restorePromise;
 restorePromise=(async()=>{
  if(activeSession||!await hasHost())return;
  const st=await hostRaw('state',{},1500);
  if(!st?.ok||st.tabId==null||!st.sessionToken)return;
  const tab=await chrome.tabs.get(st.tabId).catch(()=>null);
  if(!tab?.id||!cvCandidateUrl(tab.url||''))return;
  const live=await board(tab.id,'session-status',{},1500);
  if(!matchingSession(st,live,tab))return;
  let record=null;
  try{record=(await chrome.storage?.session?.get(SESSION_KEY))?.[SESSION_KEY]||null;}catch{}
  const saved=await chrome.storage.local.get('cv-mobile-panel-settings').catch(()=>({}));
  const same=record?.sessionToken===st.sessionToken&&record?.tabId===tab.id;
  userBaseSettings={...(st.settings||{}),...(same?record.baseSettings||{}:saved['cv-mobile-panel-settings']||{}),autoMove:!!live.autoMove?.enabled};
  syncAutoMoveConfig(userBaseSettings);
  syncAutoMoveConfig({autoMove:!!live.autoMove?.enabled,autoMoveMaxDelay:live.autoMove?.maxDelay,dynamicTimer:live.autoMove?.dynamicTimer,dynamicThreshold:live.autoMove?.dynamicThreshold});
  activeSession={tabId:tab.id,url:tab.url,sessionToken:st.sessionToken,settings:{...st.settings},lastPositionEvent:null};
  appliedStockfishTier='';lastClockSeconds=null;
  await persistSession();
 })().catch(e=>console.warn('Mobile session restore:',e));
 return restorePromise;
}
function sessionAction(fn){const result=sessionJobs.catch(()=>{}).then(fn);sessionJobs=result.catch(()=>{});return result;}
async function connect(tab,settings,resume=false,shortcut=false){
 if(!tab?.id||!cvCandidateUrl(tab.url||''))throw Error('Buka halaman Chess.com, World Chess, atau Lichess, lalu Hubungkan papan.');
 if(activeSession&&!await waitHostReady(1)){
  const oldSession=activeSession;activeSession=null;
  await persistSession();await board(oldSession.tabId,'session-close',{sessionToken:oldSession.sessionToken});
 }
 await ensureHost(tab.id);
 const old=await host('state');
 if(!resume)await chrome.scripting.executeScript({target:{tabId:tab.id},files:['review-dom-core.js','worldchess-adapter.js','mobile-hud.js','review-dom-bridge.js']}).catch(()=>{});
 if(cvWorldGameRoute(tab.url||'')){
  const probe=await board(tab.id,'probe');
  if(!probe?.ok)throw Error(probe?.error||'Papan World Chess belum terverifikasi.');
 }
 if(shortcut&&!await cvActivePracticeTab(tab.id))throw Error('Halaman tidak lagi aktif.');
 stopVoice();if(old?.boundTabId!=null)await board(old.boundTabId,'stop');
 await host('stop');
 const chosen=settings||userBaseSettings||old.settings,sessionToken=crypto.randomUUID();
 if(chosen)userBaseSettings={...chosen};
 syncAutoMoveConfig(chosen);
 appliedStockfishTier='normal';
 lastClockSeconds=null;
 const dyn=resolveDynamicHostSettings(null,chosen);
 activeSession={tabId:tab.id,url:tab.url,settings:dyn.settings,sessionToken,lastPositionEvent:null};
 const opened=await hostRaw('start',{tabId:tab.id,url:tab.url,settings:dyn.settings,sessionToken},3500);
 if(!opened?.ok){activeSession=null;await persistSession();await host('stop');throw Error(opened?.error||'Host Stockfish gagal mengonfirmasi koneksi.');}
 const started=await board(tab.id,'start',{shortcuts:cvShortcutSettings(chosen),sessionToken,autoMove:autoMoveState});
 if(!started?.ok){activeSession=null;await persistSession();await board(tab.id,'session-close',{sessionToken});await host('stop');throw Error(started?.error||'Papan tidak dapat dihubungkan.');}
 await persistSession();
 return {ok:true};
}
async function stopSession(){
 const prev=activeSession;
 activeSession=null;
 await persistSession();
 const existing=await hasHost();
 const old=existing?await host('state'):{};
 stopVoice();appliedStockfishTier='';lastClockSeconds=null;
 const targetId=prev?.tabId??old?.tabId??old?.boundTabId;
 if(targetId!=null)await board(targetId,'stop',{retain:true});
 if(existing)await host('stop',{retain:true});
 return {ok:true};
}
const cvShortcutPages=["https://chess.com/*","https://www.chess.com/*","https://m.chess.com/*","https://worldchess.com/*","https://www.worldchess.com/*","https://lichess.org/*","https://www.lichess.org/*"];
async function cvActivePracticeTab(id){
 if(id==null)return null;
 try{const t=await chrome.tabs.get(id);if(!t.active||!cvCandidateUrl(t.url||''))return null;return t;}catch{return null;}
}
async function cvActiveShortcutTab(id){
 if(id==null)return null;
 try{const t=await chrome.tabs.get(id);if(!t.active||!cvShortcutSite(t.url||''))return null;return t;}catch{return null;}
}
async function cvRunTabShortcut(st,tab,action){
 if(action==='disconnectKey')return (activeSession||st?.tabId!=null||st?.boundTabId!=null)?stopSession():{ok:true};
 if(!cvCandidateUrl(tab.url||''))return {ok:false,error:'Buka halaman catur yang didukung.'};
 return connect(tab,userBaseSettings||st?.settings,false,true);
}
async function refreshShortcutPages(settings){
 const shortcuts=cvShortcutSettings(settings);
 try{const tabs=await chrome.tabs.query({url:cvShortcutPages});await Promise.all(tabs.filter(t=>cvShortcutSite(t.url||'')).map(t=>board(t.id,'shortcuts',{shortcuts})));}catch{}
}
async function cvFocusedSender(sender,st){
 const boundId=activeSession?.tabId??st?.boundTabId;
 const boundHref=activeSession?.url??st?.boundUrl;
 if(sender.frameId!==0||sender.tab?.id!==boundId)return false;
 try{const t=await chrome.tabs.get(sender.tab.id);return t.active&&t.url===boundHref&&cvCandidateUrl(t.url||'');}catch{return false;}
}
function autoMoveStatusText(state){
 const dynInfo=state.dynamicTimer?' · Dinamis <'+state.dynamicThreshold+' dtk':'';
 if(state.dynamicTimer&&typeof lastClockSeconds==='number'&&Number.isFinite(lastClockSeconds)&&lastClockSeconds<=state.dynamicThreshold){
  return 'Mode kritis (sisa '+Math.ceil(lastClockSeconds)+' dtk): Stockfish & Auto Move instant.';
 }
 if(!state.enabled)return state.dynamicTimer?'Auto Move nonaktif (Stockfish dinamis <'+state.dynamicThreshold+' dtk).':'Auto Move nonaktif.';
 return (state.maxDelay>0?'Auto Move aktif (acak maks '+state.maxDelay+' dtk':'Auto Move aktif (langsung')+dynInfo+').';
}
chrome.runtime.onConnect.addListener(port=>{
 if(port.name!=='cv-keepalive')return;
 port.onMessage.addListener(msg=>{
  if(msg?.type==='ping'){
   try{port.postMessage({type:'pong'});}catch{}
  }
 });
});
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg?.target!=='cv-bg')return;
 const panel=sender.url===page('review-panel.html'),fromHost=sender.url===page('review-host.html'),fromBoard=sender.tab?.id!=null;
 if(!panel&&!fromHost&&!fromBoard)return;
 (async()=>{
  await restoreSession();
  if(panel){
   if(msg.action==='voices'){const voices=await refreshIndonesianVoices();return {ok:true,voices:voices.length?voices.map(v=>({name:v.voiceName,lang:v.lang,remote:!!v.remote})):[{name:'Android Speech (id-ID)',lang:'id-ID',remote:false}]};}
   if(msg.action==='attach'){
    const tab=await activeTab();
    return sessionAction(()=>connect(tab,msg.settings));
   }
   if(msg.action==='state'){
    if(recoveringHost||creating)return {ok:true,tabId:activeSession?.tabId??null,ready:false,status:'Memeriksa host Stockfish…',engine:'Sedang memulihkan sesi'};
    if(!await hasHost())return activeSession?{ok:false,error:'Host Stockfish terputus. Hubungkan kembali.'}:{ok:true,tabId:null,ready:false,status:'Belum terhubung',engine:'Belum terhubung'};
    const st=await hostRaw('state');
    if(!st?.ok)return {ok:false,error:'Host Stockfish tidak merespons. Periksa koneksi.'};
    if(st.tabId!=null&&!activeSession)return {ok:true,tabId:null,ready:false,status:'Sesi lama tidak terverifikasi. Hubungkan kembali.',engine:'Belum terhubung'};
    return st;
   }
   if(msg.action==='stop')return sessionAction(stopSession);
   if(msg.action==='local-auto'&&msg.subAction==='state'){
    const tab=msg.tabId!=null?await chrome.tabs.get(msg.tabId).catch(()=>null):await activeTab();
    if(!tab?.id||!cvCandidateUrl(tab.url||''))return {ok:false,error:'Buka halaman catur yang didukung.'};
    if(activeSession?.tabId!==tab.id)return {ok:true,...autoMoveState,enabled:false,status:'Belum terhubung'};
    const live=await board(tab.id,'local-auto',{subAction:'state'},2000);
    if(!live?.ok)return {ok:false,error:live?.error||'Status papan belum terkonfirmasi.'};
    return {...autoMoveState,...live,status:live.issue||autoMoveStatusText({...autoMoveState,...live})};
   }
   if(msg.action==='settings'&&!activeSession&&!await hasHost()){
    userBaseSettings={...msg.settings};syncAutoMoveConfig({...msg.settings,autoMove:false});
    await refreshShortcutPages(msg.settings);return {ok:true};
   }
   await ensureHost();
   if(msg.action==='local-auto'){
    const tab=msg.tabId!=null?await chrome.tabs.get(msg.tabId).catch(()=>null):await activeTab();
    if(!tab?.id||!cvCandidateUrl(tab.url||''))return {ok:false,error:'Buka Chess.com, World Chess, atau Lichess terlebih dahulu.'};
    const st=await host('state');
    if(msg.subAction==='set'){
     if(msg.settings)userBaseSettings={...msg.settings};
     const nextMax=Number.isFinite(Number(msg.maxDelay))?Math.max(0,Number(msg.maxDelay)):autoMoveState.maxDelay;
     const nextDyn=typeof msg.dynamicTimer==='boolean'?msg.dynamicTimer:autoMoveState.dynamicTimer;
     const nextThr=Number.isFinite(Number(msg.dynamicThreshold))?Math.max(5,Number(msg.dynamicThreshold)):autoMoveState.dynamicThreshold;
     autoMoveState={enabled:!!msg.enabled,maxDelay:nextMax,dynamicTimer:nextDyn,dynamicThreshold:nextThr};
     appliedStockfishTier='';
     if(autoMoveState.enabled&&(activeSession?.tabId??st?.tabId)!==tab.id){
      await sessionAction(()=>connect(tab,msg.settings||userBaseSettings||st?.settings));
     }else if((activeSession?.tabId??st?.tabId)===tab.id){
      const dyn=resolveDynamicHostSettings(lastClockSeconds,st?.settings);
      appliedStockfishTier=dyn.tier;
      if(activeSession)activeSession.settings=dyn.settings;
      const accepted=await board(tab.id,'local-auto',{subAction:'set',...autoMoveState});
      if(!accepted?.ok)throw Error(accepted?.error||'Auto Move gagal diterapkan pada papan.');
      await host('settings',{settings:dyn.settings});
     }
     await persistSession();
     return {ok:true,...autoMoveState,status:autoMoveStatusText(autoMoveState)};
    }
    return {ok:false,error:'Aksi pengaturan tidak dikenal.'};
   }
   if(msg.action==='panel-shortcut'){
    return sessionAction(async()=>{
     const st=await host('state'),action=msg.shortcutAction;
     if(!['connectKey','disconnectKey','voiceRepeatKey'].includes(action)||!cvShortcutValid(msg.spec)||msg.spec==='off'||st.settings[action]!==msg.spec)return {ok:false};
     const active=await activeTab(),tab=await cvActiveShortcutTab(active?.id);
     if(!tab)return {ok:false};
     if(action==='voiceRepeatKey'){
      return board(tab.id,'repeat-now',{repeatKey:msg.spec});
     }
     return cvRunTabShortcut(st,tab,action);
    });
   }
   if(msg.action==='settings'){
    const current=await host('state');
    if(!msg.settings?.hint||!msg.settings?.hintVoice||current?.settings?.voiceName!==msg.settings.voiceName||current?.settings?.voiceFormat!==msg.settings.voiceFormat)stopVoice();
    userBaseSettings={...msg.settings,autoMove:!!autoMoveState.enabled};
    syncAutoMoveConfig(userBaseSettings);
    appliedStockfishTier='';
    const targetTabId=activeSession?.tabId??current?.tabId;
    if(targetTabId!=null)await board(targetTabId,'local-auto',{subAction:'set',...autoMoveState});
    const dyn=resolveDynamicHostSettings(lastClockSeconds,msg.settings);
    appliedStockfishTier=dyn.tier;
    if(activeSession)activeSession.settings=dyn.settings;
    const r=await host('settings',{settings:dyn.settings});
    await persistSession();
    await refreshShortcutPages(msg.settings);
    return r;
   }
   if(['settings','confirm','pattern'].includes(msg.action))return host(msg.action,{settings:msg.settings,fen:msg.fen,index:msg.index});
  }
  if(fromBoard&&msg.action==='hud-control'&&sender.frameId===0){
   return sessionAction(async()=>{
    if(sender.id!==chrome.runtime.id||!['connect','auto'].includes(msg.kind)||typeof msg.enabled!=='boolean')return {ok:false,error:'Permintaan kontrol tidak valid.'};
    // Use the same tab lookup and URL predicate as the main extension panel.
    // Android's active flag and MessageSender.url may lag behind SPA navigation.
    const tab=await chrome.tabs.get(sender.tab.id).catch(()=>null);
    if(!tab?.id||!cvCandidateUrl(tab.url||''))return {ok:false,error:'Buka halaman catur yang didukung (sesuai main).'};
    // The existing connect() path owns any board compatibility checks.
    const st=await hasHost()?await host('state'):{};
    const connected=activeSession?.tabId===tab.id&&activeSession?.url===tab.url;
    if(msg.kind==='connect'){
     if(!msg.enabled){
      if(!connected&&st?.tabId!==tab.id)return {ok:true};
      autoMoveState.enabled=false;
      if(userBaseSettings)userBaseSettings.autoMove=false;
      return stopSession();
     }
     const saved=await chrome.storage.local.get('cv-mobile-panel-settings').catch(()=>({}));
     const settings={...(st?.settings||{}),...(userBaseSettings||{}),...(saved['cv-mobile-panel-settings']||{}),autoMove:false};
     autoMoveState.enabled=false;
     return connect(tab,settings,false,false);
    }
    if(!connected)return {ok:false,error:'Tekan Play untuk menghubungkan papan terlebih dahulu.'};
    const previous=autoMoveState.enabled;
    autoMoveState.enabled=msg.enabled;
    if(userBaseSettings)userBaseSettings.autoMove=msg.enabled;
    const dyn=resolveDynamicHostSettings(lastClockSeconds,st?.settings);
    try{
     const accepted=await board(tab.id,'local-auto',{subAction:'set',...autoMoveState});
     if(!accepted?.ok)throw Error(accepted?.error||'Auto Move tidak dapat diterapkan.');
     const result=await host('settings',{settings:dyn.settings});
     if(!result?.ok)throw Error(result?.error||'Stockfish belum siap.');
     if(!activeSession||activeSession.tabId!==tab.id)throw Error('Sesi berubah selama permintaan.');
     activeSession.settings=dyn.settings;appliedStockfishTier=dyn.tier;
     await persistSession();
     return {ok:true,enabled:msg.enabled};
    }catch(e){
     autoMoveState.enabled=previous;
     if(userBaseSettings)userBaseSettings.autoMove=previous;
     await board(tab.id,'local-auto',{subAction:'set',...autoMoveState});
     throw e;
    }
   });
  }
  if(fromBoard&&msg.action==='watchdog-recover'&&sender.frameId===0)return {ok:false};
  if(fromBoard&&msg.action==='session-health'&&sender.frameId===0){
   if(sender.id!==chrome.runtime.id||activeSession?.tabId!==sender.tab.id||!msg.sessionToken||activeSession.sessionToken!==msg.sessionToken)return {ok:false,disconnected:true,error:'Sesi tidak lagi tersedia.'};
   const session=activeSession;
   if(recoveringHost||creating)return {ok:true,recovering:true,ready:false};
   const st=await hostRaw('state',{},1500);
   if(activeSession!==session)return {ok:false,disconnected:true,error:'Sesi telah berubah.'};
   if(recoveringHost||creating)return {ok:true,recovering:true,ready:false};
   if(st?.ok&&st.tabId===session.tabId&&st.sessionToken===msg.sessionToken)return {ok:true,engine:st.engine,ready:st.ready};
   if(st?.ok)return {ok:false,disconnected:true,error:'Host tidak memiliki sesi yang sama.'};
   return {ok:false,error:'Host Stockfish tidak merespons. Hubungkan kembali jika kendala berlanjut.'};
  }
  if(fromBoard&&msg.action==='notice'&&sender.frameId===0){
   await ensureHost(sender.tab.id);
   return host('notice',{text:String(msg.text||'')});
  }
  if(fromBoard&&msg.action==='shortcut-config'&&sender.frameId===0){
   if(!await hasHost())return {ok:true,shortcuts:cvShortcutSettings(userBaseSettings||{})};
   const st=await host('state');
   return {ok:true,shortcuts:cvShortcutSettings(st?.settings||{})};
  }
  if(fromBoard&&msg.action==='shortcut'&&sender.frameId===0){
   return sessionAction(async()=>{
    await ensureHost(sender.tab.id);const st=await host('state'),action=msg.shortcutAction,id=sender.tab.id;
    if(!['connectKey','disconnectKey'].includes(action)||!cvShortcutValid(msg.spec)||msg.spec==='off'||st?.settings?.[action]!==msg.spec)return {ok:false};
    if(!await cvActiveShortcutTab(id))return {ok:false};
    const ok=await board(id,'shortcut-check',{shortcutAction:action,spec:msg.spec});
    const tab=await cvActiveShortcutTab(id);if(!ok?.ok||!tab)return {ok:false};
    return cvRunTabShortcut(st,tab,action);
   });
  }
  if(fromBoard&&msg.action==='repeat-voice'&&sender.frameId===0){
   if(voiceBusy||repeatPending)return {ok:true,ignored:true};
   repeatPending=true;
   try{
    const id=sender.tab.id,epoch=voiceEpoch,serial=voiceSerial;
    try{if(await chrome.tts.isSpeaking())chrome.tts.stop();}catch{}
    const st=await host('state');if(!cvShortcutValid(msg.repeatKey)||msg.repeatKey==='off'||st?.settings?.voiceRepeatKey!==msg.repeatKey||!await cvFocusedSender(sender,st))return {ok:false};
    const rec=await host('repeat-voice',{tabId:id,key:msg.key,repeatKey:msg.repeatKey});
    if(!rec?.ok||epoch!==voiceEpoch||serial!==voiceSerial||voiceBusy)return {ok:false};
    await refreshIndonesianVoices();
    const token=activeSession?.sessionToken||st?.sessionToken;
    const check=await board(id,'voice-check',{key:msg.key,repeatKey:msg.repeatKey,sessionToken:token});
    if(!check?.ok||!await cvFocusedSender(sender,st)||epoch!==voiceEpoch||serial!==voiceSerial||voiceBusy)return {ok:false};
    return {ok:speakMove(id,rec,true)===true};
   }finally{repeatPending=false;}
  }
  if(fromBoard&&msg.action==='event'&&sender.frameId===0){
   const id=sender.tab.id;
   let expectedId=activeSession?.tabId;
   let expectedToken=activeSession?.sessionToken;
   let baseSettings=activeSession?.settings;
   if(expectedId==null||!expectedToken){
    const st=await host('state');
    expectedId=st?.tabId;
    expectedToken=st?.sessionToken;
    baseSettings=st?.settings;
   }
   if(id!==expectedId||!msg.sessionToken||msg.sessionToken!==expectedToken||!activeSession)return {ok:false,disconnected:true,error:'Sesi papan tidak terverifikasi.'};
   if(!await validTab(id)){if(voiceTab===id)stopVoice();activeSession=null;await persistSession();await host('ended',{tabId:id});return {ok:false};}
   if((voiceTab===null||voiceTab===id)&&['position','changing','unavailable','practice-ended'].includes(msg.event?.type))stopVoice();
   if(msg.event?.type==='practice-ended'){lastClockSeconds=null;activeSession=null;await persistSession();await host('ended',{tabId:id});return {ok:false};}
   let eventSettings=null;
   if(msg.event?.type==='position'){
    if(activeSession)activeSession.lastPositionEvent=msg.event;
    const clk=typeof msg.event.clockSeconds==='number'&&Number.isFinite(msg.event.clockSeconds)?msg.event.clockSeconds:null;
    lastClockSeconds=clk;
    const dyn=resolveDynamicHostSettings(clk,baseSettings);
    if(dyn.tier!==appliedStockfishTier){
     appliedStockfishTier=dyn.tier;
     if(activeSession)activeSession.settings=dyn.settings;
     eventSettings=dyn.settings;
    }
   }
   const res=await host('event',{tabId:id,event:msg.event,sessionToken:msg.sessionToken,settings:eventSettings});
   if(res?.timedOut||isDeadReceiverError(res?.error))return {ok:true,recovering:true};
   return res;
  }
  if(fromHost&&msg.action==='paint'){
   const expectedId=activeSession?.tabId;
   const expectedToken=activeSession?.sessionToken;
   if(expectedId==null||!expectedToken||expectedId!==msg.tabId||!msg.sessionToken||msg.sessionToken!==expectedToken)return {ok:false};
   if(!await validTab(msg.tabId)){if(voiceTab===msg.tabId)stopVoice();activeSession=null;await persistSession();await host('ended',{tabId:msg.tabId});return {ok:false};}
   try{
    const message=msg.message;
    if(message?.type==='clear'&&(voiceTab===null||voiceTab===msg.tabId))stopVoice(false);
    const epoch=voiceEpoch;
    if(message?.type==='marks'&&message.voice)await refreshIndonesianVoices();
    const result=await board(msg.tabId,'paint',{message,sessionToken:msg.sessionToken});
    if(result?.painted&&epoch===voiceEpoch&&message?.type==='marks'&&message.voice)speakMove(msg.tabId,message);
    return {ok:true};
   }catch{return {ok:false};}
  }
  return {ok:false};
 })().then(reply,e=>reply({error:e.message||String(e)}));return true;
});
chrome.tabs.onRemoved.addListener(id=>{
 if(id===mobileHostTabId){mobileHostTabId=null;return;}
 if(voiceTab===id)stopVoice();
 if(activeSession?.tabId===id){activeSession=null;persistSession();}
 host('ended',{tabId:id});
});
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
 if(id===mobileHostTabId||tab?.url===page('review-host.html')||tab?.pendingUrl===page('review-host.html'))return;
 if(change.status==='loading'||change.url){
  if(voiceTab===id)stopVoice();
  if(activeSession?.tabId===id&&change.url&&change.url!==activeSession.url){activeSession=null;persistSession();}
  host('ended',{tabId:id});
 }
 if(change.status==='complete'&&cvShortcutSite(tab?.url||'')){
  chrome.scripting.executeScript({target:{tabId:id},files:['review-dom-core.js','worldchess-adapter.js','mobile-hud.js','review-dom-bridge.js']}).catch(()=>{});
 }
});