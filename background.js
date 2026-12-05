'use strict';
importScripts('review-dom-core.js');
const page=n=>chrome.runtime.getURL(n);
let creating=null;
async function ensureHost(){
 if(await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[page('review-host.html')]}).then(x=>x.length))return;
 if(!creating)creating=chrome.offscreen.createDocument({url:'review-host.html',reasons:['WORKERS'],justification:'Run local Stockfish practice analysis independently of the side panel.'}).finally(()=>creating=null);
 await creating;
}
const host=(action,data={})=>chrome.runtime.sendMessage({target:'cv-host',action,...data});
const board=(tabId,action,data={})=>chrome.tabs.sendMessage(tabId,{target:'cv-board',action,...data});
async function activeTab(){return (await chrome.tabs.query({active:true,currentWindow:true}))[0];}
async function validTab(id){try{const t=await chrome.tabs.get(id);return cvCandidateUrl(t.url||'');}catch{return false;}}
let voiceTab=null,voiceKey='',voiceEpoch=0,voiceBusy=false,voiceSerial=0,repeatPending=false,sessionJobs=Promise.resolve(),indonesianVoices=[],autoMoveState={enabled:false,maxDelay:5,dynamicTimer:true,dynamicThreshold:30},userBaseSettings=null,appliedStockfishTier='',lastClockSeconds=null;
// Google's standard Bahasa Indonesia voice may not expose gender metadata.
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

function notifyVoiceBusy(tabId,busy){if(tabId!=null)board(tabId,'voice-busy',{busy}).catch(()=>{});}
function finishVoice(serial,tabId){if(serial!==voiceSerial)return;voiceBusy=false;notifyVoiceBusy(tabId,false);}
function stopVoice(reset=true){
 voiceEpoch++;voiceSerial++;voiceBusy=false;
 const old=voiceTab;voiceTab=null;if(old!==null){try{chrome.tts.stop();}catch{}notifyVoiceBusy(old,false);}
 if(reset)voiceKey='';
}
// The announcement language is always Indonesian, independent of voice locale.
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
 if(!cvVoicePhrase(v))return false;
 const selected=selectedIndonesianVoice(message.voiceName);
 if(!selected){const key='missing|'+tabId+'|'+(message.voiceName||'auto-id');if(voiceKey!==key){voiceKey=key;host('notice',{text:'Google Bahasa Indonesia belum tersedia melalui TTS Chrome. Tidak menggunakan voice Inggris.'}).catch(()=>{});}return false;}
 const phrase=cvVoicePhrase(v,message.voiceFormat);
 // Preserve the selected actor's supported locale for TTS voice routing only.
 const key=tabId+'|'+message.key+'|'+v.from+v.to+(v.promotion||'')+'|'+selected.voiceName+'|'+message.voiceFormat;
 if(force&&voiceBusy)return false;
 if(!force&&voiceKey===key)return false;
 voiceKey=key;voiceTab=tabId;const serial=++voiceSerial;voiceBusy=true;notifyVoiceBusy(tabId,true);
 setTimeout(()=>finishVoice(serial,tabId),12000);
 try{chrome.tts.speak(phrase,{lang:selected.lang,voiceName:selected.voiceName,...(selected.extensionId?{extensionId:selected.extensionId}:{}),rate:1,pitch:1,volume:1,enqueue:false,requiredEventTypes:['end'],onEvent:event=>{if(['end','interrupted','cancelled','error'].includes(event.type))finishVoice(serial,tabId);}},()=>{const err=chrome.runtime.lastError;if(err){finishVoice(serial,tabId);if(serial===voiceSerial)host('notice',{text:'Suara tidak tersedia: '+err.message}).catch(()=>{});}});return true;}catch{finishVoice(serial,tabId);return false;}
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
 if(!autoMoveState.dynamicTimer||typeof clockSeconds!=='number'||!Number.isFinite(clockSeconds)){
  return {tier:'normal',settings:{...base,hint:hintForced}};
 }
 const thr=Math.max(5,Number(autoMoveState.dynamicThreshold)||30);
 if(clockSeconds<=thr){
  return {tier:'critical',settings:{...base,hint:hintForced,hintMode:'realtime',depth:8,seconds:2}};
 }
 if(clockSeconds<=thr*2){
  const midDepth=Math.min(Number(base.depth)||40,15);
  const midSeconds=Math.min(Number(base.seconds)||60,5);
  return {tier:'medium',settings:{...base,hint:hintForced,hintMode:'realtime',depth:midDepth,seconds:midSeconds}};
 }
 return {tier:'normal',settings:{...base,hint:hintForced}};
}
function sessionAction(fn){const result=sessionJobs.catch(()=>{}).then(fn);sessionJobs=result.catch(()=>{});return result;}
async function connect(tab,settings,resume=false,shortcut=false){
    if(!tab?.id||!cvCandidateUrl(tab.url||''))throw Error('Buka halaman Chess.com, World Chess, atau Lichess, lalu Hubungkan papan.');
    await ensureHost();const old=await host('state');
    if(!resume)await chrome.scripting.executeScript({target:{tabId:tab.id},files:['review-dom-core.js','worldchess-adapter.js','review-dom-bridge.js']});
    if(cvWorldGameRoute(tab.url||'')){
     const probe=await board(tab.id,'probe');
     if(!probe?.ok)throw Error(probe?.error||'Papan World Chess belum terverifikasi.');
    }
    if(shortcut&&!await cvActivePracticeTab(tab.id))throw Error('Halaman tidak lagi aktif.');
    stopVoice();if(old?.boundTabId!=null)await board(old.boundTabId,'stop').catch(()=>{});
    await host('stop');
    const chosen=settings||userBaseSettings||old.settings,sessionToken=crypto.randomUUID();
    if(chosen)userBaseSettings={...chosen};
    syncAutoMoveConfig(chosen);
    appliedStockfishTier='normal';
    lastClockSeconds=null;
    const effectiveSettings=autoMoveState.enabled?{...chosen,hint:true}:chosen;
    await host('start',{tabId:tab.id,url:tab.url,settings:effectiveSettings,sessionToken});const started=await board(tab.id,'start',{shortcuts:cvShortcutSettings(chosen),sessionToken,autoMove:autoMoveState});
    if(!started?.ok){await host('stop');throw Error(started?.error||'Papan tidak dapat dihubungkan.');}
    chrome.action.setBadgeText({text:''}).catch(()=>{});chrome.action.setTitle({title:'Chess Vision · Analisis'}).catch(()=>{});return {ok:true};
}
async function stopSession(){
 await ensureHost();const old=await host('state');stopVoice();appliedStockfishTier='';lastClockSeconds=null;
 const targetId=old?.tabId??old?.boundTabId;
 if(targetId!=null)await board(targetId,'stop',{retain:true}).catch(()=>{});
 await host('stop',{retain:true});
 chrome.action.setBadgeText({text:''}).catch(()=>{});return {ok:true};
}
const cvShortcutPages=["https://chess.com/*","https://www.chess.com/*","https://worldchess.com/*","https://www.worldchess.com/*","https://lichess.org/*","https://www.lichess.org/*"];
async function cvActivePracticeTab(id){
 if(id==null)return null;
 try{const t=await chrome.tabs.get(id);if(!t.active||!cvCandidateUrl(t.url||''))return null;return (await chrome.windows.get(t.windowId)).focused===true?t:null;}catch{return null;}
}
async function cvActiveShortcutTab(id){
 if(id==null)return null;
 try{const t=await chrome.tabs.get(id);if(!t.active||!cvShortcutSite(t.url||''))return null;return (await chrome.windows.get(t.windowId)).focused===true?t:null;}catch{return null;}
}
async function cvRunTabShortcut(st,tab,action){
 if(action==='disconnectKey')return (st.tabId!=null||st.boundTabId!=null)?stopSession():{ok:true};
 if(!cvCandidateUrl(tab.url||''))return {ok:false,error:'Buka halaman catur yang didukung.'};
 return connect(tab,userBaseSettings||st.settings,false,true);
}
async function refreshShortcutPages(settings){
 const shortcuts=cvShortcutSettings(settings);
 try{const tabs=await chrome.tabs.query({url:cvShortcutPages});await Promise.all(tabs.filter(t=>cvShortcutSite(t.url||'')).map(t=>board(t.id,'shortcuts',{shortcuts}).catch(()=>{})));}catch{}
}
async function cvFocusedSender(sender,st){
 if(sender.frameId!==0||sender.tab?.id!==st?.boundTabId)return false;
 try{const t=await chrome.tabs.get(sender.tab.id);if(!t.active||t.url!==st.boundUrl||!cvCandidateUrl(t.url||''))return false;return (await chrome.windows.get(t.windowId)).focused===true;}catch{return false;}
}
function autoMoveStatusText(state){
 const dynInfo=state.dynamicTimer?' · Dinamis <'+state.dynamicThreshold+' dtk':'';
 if(state.dynamicTimer&&typeof lastClockSeconds==='number'&&Number.isFinite(lastClockSeconds)&&lastClockSeconds<=state.dynamicThreshold){
  return 'Mode kritis (sisa '+Math.ceil(lastClockSeconds)+' dtk): Stockfish & Auto Move instant.';
 }
 if(!state.enabled)return state.dynamicTimer?'Auto Move nonaktif (Stockfish dinamis <'+state.dynamicThreshold+' dtk).':'Auto Move nonaktif.';
 return (state.maxDelay>0?'Auto Move aktif (acak maks '+state.maxDelay+' dtk':'Auto Move aktif (langsung')+dynInfo+').';
}
chrome.action.onClicked.addListener(tab=>{if(tab.id!=null)chrome.sidePanel.open({tabId:tab.id}).catch(console.error);});
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg?.target!=='cv-bg')return;
 const panel=sender.url===page('review-panel.html'),fromHost=sender.url===page('review-host.html'),fromBoard=sender.tab?.id!=null;
 if(!panel&&!fromHost&&!fromBoard)return;
 (async()=>{
  if(panel){
   if(msg.action==='voices'){const voices=await refreshIndonesianVoices();return {ok:true,voices:voices.map(v=>({name:v.voiceName,lang:v.lang,remote:!!v.remote}))};}
   if(msg.action==='attach'){
    const tab=await activeTab();
    return sessionAction(()=>connect(tab,msg.settings));
   }
   await ensureHost();
   if(msg.action==='state')return host('state');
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
     if(autoMoveState.enabled&&st?.tabId!==tab.id){
      await sessionAction(()=>connect(tab,msg.settings||userBaseSettings||st?.settings));
     }else if(st?.tabId===tab.id){
      const dyn=resolveDynamicHostSettings(lastClockSeconds,st?.settings);
      appliedStockfishTier=dyn.tier;
      await host('settings',{settings:dyn.settings}).catch(()=>{});
      await board(tab.id,'local-auto',{subAction:'set',...autoMoveState}).catch(()=>{});
     }
     return {ok:true,...autoMoveState,status:autoMoveStatusText(autoMoveState)};
    }
    if(typeof msg.desiredEnabled==='boolean')autoMoveState.enabled=msg.desiredEnabled;
    if(Number.isFinite(Number(msg.maxDelay)))autoMoveState.maxDelay=Math.max(0,Number(msg.maxDelay));
    if(typeof msg.dynamicTimer==='boolean')autoMoveState.dynamicTimer=msg.dynamicTimer;
    if(Number.isFinite(Number(msg.dynamicThreshold)))autoMoveState.dynamicThreshold=Math.max(5,Number(msg.dynamicThreshold));
    if(st?.tabId===tab.id){
     const r=await board(tab.id,'local-auto',{subAction:'state'}).catch(()=>null);
     if(r?.ok)return {...r,...autoMoveState,status:autoMoveStatusText(autoMoveState)};
    }
    return {ok:true,...autoMoveState,status:autoMoveState.enabled?'Auto Move siap · Klik Connect untuk mulai.':'Siap diaktifkan di Chess.com, World Chess, atau Lichess.'};
   }
   if(msg.action==='panel-shortcut'){
    return sessionAction(async()=>{
     const st=await host('state'),action=msg.shortcutAction;
     if(!['connectKey','disconnectKey','voiceRepeatKey'].includes(action)||!cvShortcutValid(msg.spec)||msg.spec==='off'||st.settings[action]!==msg.spec)return {ok:false};
     const active=await activeTab(),tab=await cvActiveShortcutTab(active?.id);
     if(!tab)return {ok:false};
     if(action==='voiceRepeatKey'){
      return board(tab.id,'repeat-now',{repeatKey:msg.spec}).catch(()=>({ok:false}));
     }
     return cvRunTabShortcut(st,tab,action);
    });
   }
   if(msg.action==='stop')return sessionAction(stopSession);
   if(msg.action==='settings'){
    const current=await host('state');
    if(!msg.settings?.hint||!msg.settings?.hintVoice||current?.settings?.voiceName!==msg.settings.voiceName||current?.settings?.voiceFormat!==msg.settings.voiceFormat)stopVoice();
    userBaseSettings={...msg.settings};
    syncAutoMoveConfig(msg.settings);
    appliedStockfishTier='';
    if(current?.tabId!=null)await board(current.tabId,'local-auto',{subAction:'set',...autoMoveState}).catch(()=>{});
    const dyn=resolveDynamicHostSettings(lastClockSeconds,msg.settings);
    appliedStockfishTier=dyn.tier;
    const r=await host('settings',{settings:dyn.settings});
    await refreshShortcutPages(msg.settings);
    return r;
   }
   if(['settings','confirm','pattern'].includes(msg.action))return host(msg.action,{settings:msg.settings,fen:msg.fen,index:msg.index});
  }
  if(fromBoard&&msg.action==='notice'&&sender.frameId===0){
   await ensureHost();
   return host('notice',{text:String(msg.text||'')});
  }
  if(fromBoard&&msg.action==='shortcut-config'&&sender.frameId===0){
   await ensureHost();const st=await host('state');return {ok:true,shortcuts:cvShortcutSettings(st.settings)};
  }
  if(fromBoard&&msg.action==='shortcut'&&sender.frameId===0){
   return sessionAction(async()=>{
    await ensureHost();const st=await host('state'),action=msg.shortcutAction,id=sender.tab.id;
    if(!['connectKey','disconnectKey'].includes(action)||!cvShortcutValid(msg.spec)||msg.spec==='off'||st.settings[action]!==msg.spec)return {ok:false};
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
    const st=await host('state');if(!cvShortcutValid(msg.repeatKey)||msg.repeatKey==='off'||st.settings.voiceRepeatKey!==msg.repeatKey||!await cvFocusedSender(sender,st))return {ok:false};
    const rec=await host('repeat-voice',{tabId:id,key:msg.key,repeatKey:msg.repeatKey});
    if(!rec?.ok||epoch!==voiceEpoch||serial!==voiceSerial||voiceBusy)return {ok:false};
    await refreshIndonesianVoices();
    const check=await board(id,'voice-check',{key:msg.key,repeatKey:msg.repeatKey,sessionToken:st.sessionToken});
    if(!check?.ok||!await cvFocusedSender(sender,st)||epoch!==voiceEpoch||serial!==voiceSerial||voiceBusy)return {ok:false};
    return {ok:speakMove(id,rec,true)===true};
   }finally{repeatPending=false;}
  }
  if(fromBoard&&msg.action==='event'&&sender.frameId===0){
   const id=sender.tab.id,st=await host('state');if(id!==st.tabId||!msg.sessionToken||msg.sessionToken!==st.sessionToken)return {ok:false};if(!await validTab(id)){if(voiceTab===id)stopVoice();await host('ended',{tabId:id}).catch(()=>{});return {ok:false};}
   if((voiceTab===null||voiceTab===id)&&['position','changing','unavailable','practice-ended'].includes(msg.event?.type))stopVoice();
   if(msg.event?.type==='practice-ended'){lastClockSeconds=null;await host('ended',{tabId:id});return {ok:false};}
   if(msg.event?.type==='position'){
    const clk=typeof msg.event.clockSeconds==='number'&&Number.isFinite(msg.event.clockSeconds)?msg.event.clockSeconds:null;
    lastClockSeconds=clk;
    const dyn=resolveDynamicHostSettings(clk,st.settings);
    if(dyn.tier!==appliedStockfishTier){
     appliedStockfishTier=dyn.tier;
     await host('settings',{settings:dyn.settings}).catch(()=>{});
    }
   }
   return host('event',{tabId:id,event:msg.event,sessionToken:msg.sessionToken});
  }
  if(fromHost&&msg.action==='paint'){
   const st=await host('state');if(st.tabId!==msg.tabId||!msg.sessionToken||msg.sessionToken!==st.sessionToken)return {ok:false};
   if(!await validTab(msg.tabId)){if(voiceTab===msg.tabId)stopVoice();await host('ended',{tabId:msg.tabId}).catch(()=>{});return {ok:false};}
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
chrome.tabs.onRemoved.addListener(id=>{if(voiceTab===id)stopVoice();host('ended',{tabId:id}).catch(()=>{});});
chrome.tabs.onUpdated.addListener((id,change,tab)=>{
 if(change.status==='loading'||change.url){
  if(voiceTab===id)stopVoice();
  host('ended',{tabId:id}).catch(()=>{});
 }
 if(change.status==='complete'&&cvShortcutSite(tab?.url||'')){
  chrome.scripting.executeScript({target:{tabId:id},files:['review-dom-core.js','worldchess-adapter.js','review-dom-bridge.js']}).catch(()=>{});
 }
});