'use strict';
const $=id=>document.getElementById(id),maxThreads=Math.max(1,Math.min(32,navigator.hardwareConcurrency||4));
const delayChoices=[0,1,2,3,5,8,10,15];
const thresholdChoices=[10,15,20,30,45,60];
const settings={strengthMode:'maximum',elo:2000,hint:true,hintMode:'realtime',hintArrow:true,hintVoice:false,voiceRepeatKey:'k:0:control',connectKey:'k:6:c',disconnectKey:'k:6:d',voiceFormat:'detail',voiceName:'auto-id',grade:true,gradeOpponent:false,threat:true,ownThreat:true,tactics:true,threads:Math.min(2,maxThreads),hash:64,depth:20,seconds:5,autoMove:false,autoMoveMaxDelay:5,dynamicTimer:true,dynamicThreshold:30};
const choices={threads:Array.from({length:maxThreads},(_,i)=>i+1),hash:[32,64,128,256,512,1024],depth:[8,12,15,20,25,30,35,40,50],seconds:[2,5,10,20,40,60,120]};
try{const s=JSON.parse(localStorage.getItem('cv-review-panel-settings')||'{}');for(const k of Object.keys(settings))if(typeof settings[k]==='boolean'?typeof s[k]==='boolean':k==='voiceName'?typeof s[k]==='string'&&/^google\b/i.test(s[k])&&!/\b(?:male|pria|english)\b/i.test(s[k])&&s[k].length<=256:k==='strengthMode'?['maximum','elo'].includes(s[k]):k==='elo'?cvValidElo(s[k]):k==='voiceFormat'?['detail','coordinates'].includes(s[k]):k==='hintMode'?['realtime','adaptive','final'].includes(s[k]):k==='autoMoveMaxDelay'?delayChoices.includes(Number(s[k])):k==='dynamicThreshold'?thresholdChoices.includes(Number(s[k])):choices[k]?.includes(s[k]))settings[k]=(k==='autoMoveMaxDelay'||k==='dynamicThreshold')?Number(s[k]):s[k];Object.assign(settings,cvShortcutSettings(s));}catch{}
const saveMobilePreferences=()=>chrome.storage.local.set({'cv-mobile-panel-settings':{...settings,autoMove:false}}).catch(()=>{});
const send=async(action,data={})=>{
 if(data.settings)await saveMobilePreferences();
 return chrome.runtime.sendMessage({target:'cv-bg',action,...data});
};
chrome.storage.local.get('cv-mobile-panel-settings').then(r=>{if(!r['cv-mobile-panel-settings'])return saveMobilePreferences();}).catch(()=>{});
for(const [k,a] of Object.entries(choices))for(const n of a)$(k).add(new Option(n,n));
for(const k of Object.keys(settings)){const e=$(k);if(!e||k in CV_SHORTCUT_DEFAULTS||k==='strengthMode'||k==='elo')continue;if(k==='voiceName'&&settings[k]!=='auto-id')e.add(new Option(settings[k],settings[k]));if(e.type==='checkbox')e.checked=settings[k];else e.value=String(settings[k]);e.onchange=()=>{settings[k]=e.type==='checkbox'?e.checked:['voiceName','voiceFormat','hintMode'].includes(k)?e.value:Number(e.value);localStorage.setItem('cv-review-panel-settings',JSON.stringify(settings));send('settings',{settings}).catch(()=>{});};}
function renderStrength(){
 $('strengthMode').value=settings.strengthMode;
 $('eloControl').hidden=settings.strengthMode!=='elo';
 $('elo').value=String(settings.elo);
 $('eloValue').textContent=String(settings.elo);
}
function saveStrength(){
 localStorage.setItem('cv-review-panel-settings',JSON.stringify(settings));
 send('settings',{settings}).catch(e=>{$('status').textContent='Pengaturan ELO gagal: '+e.message;});
}
$('strengthMode').onchange=()=>{settings.strengthMode=$('strengthMode').value;renderStrength();saveStrength();};
$('elo').oninput=()=>{$('eloValue').textContent=$('elo').value;};
$('elo').onchange=()=>{const v=Number($('elo').value);if(cvValidElo(v)){settings.elo=v;renderStrength();saveStrength();}};
renderStrength();
function setupAutoMoveControls(){
 const sideEl=$('localAutoSide');
 const sideRow=sideEl?sideEl.closest('label,div,.row,.field')||sideEl.parentElement:null;
 if(!$('localAutoDelay')){
  const box=document.createElement('div');
  box.id='localAutoDynamicBox';
  box.style.cssText='display:flex;flex-direction:column;gap:6px;margin-top:6px;';

  const delayWrap=document.createElement('div');
  delayWrap.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;';
  const delayLbl=document.createElement('span');
  delayLbl.textContent='Jeda acak maksimal';
  const delaySel=document.createElement('select');
  delaySel.id='localAutoDelay';
  if(sideEl?.className)delaySel.className=sideEl.className;
  for(const sec of delayChoices){
   delaySel.add(new Option(sec===0?'Langsung (0 dtk)':'Maks '+sec+' detik',String(sec)));
  }
  delaySel.value=String(settings.autoMoveMaxDelay);
  delaySel.onchange=()=>{
   settings.autoMoveMaxDelay=Number(delaySel.value);
   localStorage.setItem('cv-review-panel-settings',JSON.stringify(settings));
   send('settings',{settings}).catch(()=>{});
   changeLocalAuto();
  };
  delayWrap.append(delayLbl,delaySel);

  const dynWrap=document.createElement('label');
  dynWrap.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;';
  const dynLbl=document.createElement('span');
  dynLbl.textContent='Timer dinamis (sisa waktu)';
  const dynChk=document.createElement('input');
  dynChk.type='checkbox';
  dynChk.id='localAutoDynamic';
  dynChk.checked=!!settings.dynamicTimer;
  dynChk.onchange=()=>{
   settings.dynamicTimer=dynChk.checked;
   localStorage.setItem('cv-review-panel-settings',JSON.stringify(settings));
   send('settings',{settings}).catch(()=>{});
   changeLocalAuto();
  };
  dynWrap.append(dynLbl,dynChk);

  const thrWrap=document.createElement('div');
  thrWrap.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;';
  const thrLbl=document.createElement('span');
  thrLbl.textContent='Batas instant';
  const thrSel=document.createElement('select');
  thrSel.id='localAutoThreshold';
  if(sideEl?.className)thrSel.className=sideEl.className;
  for(const sec of thresholdChoices){
   thrSel.add(new Option('Di bawah '+sec+' detik',String(sec)));
  }
  thrSel.value=String(settings.dynamicThreshold);
  thrSel.onchange=()=>{
   settings.dynamicThreshold=Number(thrSel.value);
   localStorage.setItem('cv-review-panel-settings',JSON.stringify(settings));
   send('settings',{settings}).catch(()=>{});
   changeLocalAuto();
  };
  thrWrap.append(thrLbl,thrSel);

  box.append(delayWrap,dynWrap,thrWrap);
  if(sideRow&&!sideRow.contains($('localAutoMove'))&&sideRow.parentElement)sideRow.parentElement.insertBefore(box,sideRow);
  else if($('localAutoMove')){
   const moveRow=$('localAutoMove').closest('label,div,.row,.field')||$('localAutoMove').parentElement;
   if(moveRow&&moveRow.parentElement)moveRow.parentElement.insertBefore(box,moveRow.nextSibling);
  }
 }
 if(sideRow&&!sideRow.contains($('localAutoMove'))&&!sideRow.contains($('localAutoStatus'))){
  sideRow.remove();
 }else if(sideEl){
  if(sideEl.previousElementSibling&&!sideEl.previousElementSibling.querySelector('input,select,button'))sideEl.previousElementSibling.remove();
  sideEl.remove();
 }
 return {delayEl:$('localAutoDelay'),dynEl:$('localAutoDynamic'),thrEl:$('localAutoThreshold')};
}
setupAutoMoveControls();
let editingFen=false,busy=false,refreshPending=false,patternKey='',localError='';
$('fen').oninput=()=>editingFen=true;
async function refresh(){
 if(busy||refreshPending)return;refreshPending=true;
 try{const s=await send('state');if(busy)return;if(!s?.ok){$('status').textContent=s?.error||'Host belum siap.';$('engine').textContent='Status engine tidak terkonfirmasi';$('attach').disabled=false;$('disconnect').disabled=false;$('confirm').disabled=true;return;}
 $('disconnect').disabled=s.tabId==null;$('attach').disabled=s.tabId!=null;$('confirm').disabled=!s.ready;
 if(s.tabId!=null)localError='';
 if(!localError)$('status').textContent=s.status||'Belum terhubung';
 if(s.tabId==null){$('engine').textContent='Belum terhubung';$('suggestion').textContent='';$('lastGrade').textContent='';$('opponentGrade').textContent='';$('patterns').textContent='';patternKey='';return;}
 for(const k of ['status','engine','suggestion','lastGrade','opponentGrade'])$(k).textContent=s[k]||'';
 if(!editingFen)$('fen').value=s.fen||'';
 const key=JSON.stringify(s.patterns||[]);if(key!==patternKey){patternKey=key;$('patterns').textContent='';(s.patterns||[]).forEach((x,i)=>{const b=document.createElement('button');b.textContent=x;b.onclick=()=>send('pattern',{index:i});$('patterns').append(b);});}
 }catch(e){$('status').textContent=e.message||'Status host tidak tersedia.';}finally{refreshPending=false;}
}
$('attach').onclick=async()=>{busy=true;localError='';$('attach').disabled=true;$('status').textContent='Menghubungkan papan…';try{const r=await send('attach',{settings});if(!r?.ok)throw Error(r?.error||'Koneksi gagal');editingFen=false;}catch(e){localError=e.message;$('status').textContent=localError;}finally{busy=false;$('attach').disabled=false;refresh();}};
$('disconnect').onclick=async()=>{try{const tab=await localStudioTab();if(tab)await localStudioMessage(tab,'set',{enabled:false,side:'player',maxDelay:settings.autoMoveMaxDelay});}catch{}localError='';await send('stop');$('status').textContent='Papan dilepas.';$('engine').textContent='Belum terhubung';for(const k of ['fen','suggestion','lastGrade','opponentGrade','patterns']){if(k==='fen')$(k).value='';else $(k).textContent='';}editingFen=false;refresh();refreshLocalAuto();};
$('confirm').onclick=async()=>{await send('confirm',{fen:$('fen').value});editingFen=false;refresh();};
$('studio').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('studio.html')});
const localStudioUrl=chrome.runtime.getURL('studio.html');
let localAutoBusy=false,localAutoGeneration=0;
async function activeCurrentTab(){const tabs=await chrome.tabs.query({active:true,currentWindow:true});return tabs[0]||null;}
async function localStudioTab(){const tabs=await chrome.tabs.query({active:true,currentWindow:true,url:localStudioUrl});return tabs.find(t=>t.id!=null&&t.url===localStudioUrl)||null;}
async function localStudioMessage(tab,action,data={}){return chrome.runtime.sendMessage({target:'cv-local-studio',tabId:tab.id,action,...data});}
async function refreshLocalAuto(){
 if(localAutoBusy)return;const id=++localAutoGeneration;
 const {delayEl,dynEl,thrEl}=setupAutoMoveControls();
 try{
  const tab=await activeCurrentTab();
  let r=null;
  if(tab?.id!=null&&tab.url===localStudioUrl)r=await localStudioMessage(tab,'state');
  else if(tab?.id!=null&&cvCandidateUrl(tab.url||''))r=await send('local-auto',{tabId:tab.id,subAction:'state'});
  if(id!==localAutoGeneration||localAutoBusy)return;
  const available=r?.ok===true;
  $('localAutoMove').disabled=!available;
  if(delayEl)delayEl.disabled=!available;
  if(dynEl)dynEl.disabled=!available;
  if(thrEl)thrEl.disabled=!available||!settings.dynamicTimer;
  $('localAutoMove').checked=available&&!!r.enabled;
  if(available)settings.autoMove=!!r.enabled;
  if(delayEl)delayEl.value=String(settings.autoMoveMaxDelay);
  if(dynEl)dynEl.checked=!!settings.dynamicTimer;
  if(thrEl)thrEl.value=String(settings.dynamicThreshold);
  $('localAutoStatus').textContent=available?r.status:'Buka Chess.com, World Chess, Lichess, atau Studio.';
 }catch{
  if(id===localAutoGeneration&&!localAutoBusy){
   $('localAutoMove').disabled=true;
   if(delayEl)delayEl.disabled=true;
   if(dynEl)dynEl.disabled=true;
   if(thrEl)thrEl.disabled=true;
   $('localAutoMove').checked=!!settings.autoMove;
   $('localAutoStatus').textContent='Buka Chess.com, World Chess, Lichess, atau Studio.';
  }
 }
}
async function changeLocalAuto(){
 localAutoBusy=true;localAutoGeneration++;
 const {delayEl,dynEl,thrEl}=setupAutoMoveControls();
 const maxDelay=delayEl?Number(delayEl.value):settings.autoMoveMaxDelay;
 const dynamicTimer=dynEl?dynEl.checked:!!settings.dynamicTimer;
 const dynamicThreshold=thrEl?Number(thrEl.value):settings.dynamicThreshold;
 const enabled=$('localAutoMove').checked;
 settings.autoMove=enabled;
 settings.autoMoveMaxDelay=maxDelay;
 settings.dynamicTimer=dynamicTimer;
 settings.dynamicThreshold=dynamicThreshold;
 localStorage.setItem('cv-review-panel-settings',JSON.stringify(settings));
 if(thrEl)thrEl.disabled=!dynamicTimer;
 try{
  const tab=await activeCurrentTab();
  let r=null;
  if(tab?.id!=null&&tab.url===localStudioUrl)r=await localStudioMessage(tab,'set',{enabled,side:'player',maxDelay});
  else if(tab?.id!=null&&cvCandidateUrl(tab.url||''))r=await send('local-auto',{tabId:tab.id,subAction:'set',enabled,maxDelay,dynamicTimer,dynamicThreshold,settings});
  else throw Error('Buka Chess.com, World Chess, Lichess, atau Studio terlebih dahulu.');
  if(!r?.ok)throw Error(r?.error||'Auto Move belum siap.');
  $('localAutoMove').checked=!!r.enabled;
  $('localAutoStatus').textContent=r.status||'';
 }catch(e){
  $('localAutoStatus').textContent=e.message;
 }finally{
  localAutoBusy=false;
  refreshLocalAuto();
 }
}
$('localAutoMove').onchange=changeLocalAuto;
setInterval(()=>{if(!document.hidden)refreshLocalAuto();},1500);refreshLocalAuto();
let captureKey=null,captureModifier=null;
function renderShortcutButtons(){for(const k of Object.keys(CV_SHORTCUT_DEFAULTS))$(k).textContent=cvShortcutLabel(settings[k]);}
function endCapture(){captureKey=null;captureModifier=null;$('captureArea').hidden=true;}
function saveShortcut(v){
 if(!captureKey||!cvShortcutValid(v))return;
 const k=captureKey;
 if(v!=='off'&&Object.keys(CV_SHORTCUT_DEFAULTS).some(other=>other!==k&&settings[other]===v)){$('captureStatus').textContent='Shortcut sudah digunakan. Pilih yang lain.';return;}
 settings[k]=v;localStorage.setItem('cv-review-panel-settings',JSON.stringify(settings));send('settings',{settings}).catch(()=>{});renderShortcutButtons();endCapture();
}
for(const k of Object.keys(CV_SHORTCUT_DEFAULTS))$(k).onclick=()=>{captureKey=k;captureModifier=null;$('captureArea').hidden=false;$('captureStatus').textContent='Tekan tombol atau gunakan mouse di area rekam.';$('capturePad').focus();};
$('captureCancel').onclick=endCapture;$('captureOff').onclick=()=>saveShortcut('off');
$('capturePad').addEventListener('keydown',e=>{
 if(!captureKey||!e.isTrusted||e.repeat)return;
 e.preventDefault();e.stopPropagation();
 if(['Control','Alt','Shift','Meta'].includes(e.key)){captureModifier=cvShortcutEvent(e,'key');return;}
 captureModifier=null;saveShortcut(cvShortcutEvent(e,'key'));
});
$('capturePad').addEventListener('keyup',e=>{if(captureKey&&captureModifier&&['Control','Alt','Shift','Meta'].includes(e.key)){e.preventDefault();const v=captureModifier;captureModifier=null;saveShortcut(v);}});
$('capturePad').addEventListener('pointerdown',e=>{if(captureKey&&e.isTrusted){e.preventDefault();saveShortcut(cvShortcutEvent(e,'mouse'));}});
$('capturePad').addEventListener('contextmenu',e=>e.preventDefault());
$('capturePad').addEventListener('wheel',e=>{if(captureKey&&e.isTrusted){e.preventDefault();saveShortcut(cvShortcutEvent(e,'wheel'));}},{passive:false});
renderShortcutButtons();
let panelShortcut=null;
const panelEditable=e=>!!e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),#captureArea');
document.addEventListener('keydown',e=>{
 if(captureKey||!e.isTrusted||e.isComposing||panelEditable(e)||!document.hasFocus()){panelShortcut=null;return;}
 if(e.repeat)return;
 const spec=cvShortcutEvent(e,'key'),action=['connectKey','disconnectKey'].find(k=>settings[k]===spec&&spec!=='off');
 panelShortcut=action?{action,spec,key:e.key.toLowerCase()}:null;
},true);
document.addEventListener('keyup',e=>{
 const armed=panelShortcut;panelShortcut=null;
 if(!armed||captureKey||!e.isTrusted||panelEditable(e)||!document.hasFocus()||e.key.toLowerCase()!==armed.key||cvShortcutEvent(e,'key')!==armed.spec)return;
 send('panel-shortcut',{shortcutAction:armed.action,spec:armed.spec}).then(r=>{if(r?.error){localError=r.error;$('status').textContent=localError;}else if(r?.ok)localError='';refresh();}).catch(()=>{});
},true);
window.addEventListener('blur',()=>{panelShortcut=null;});
async function refreshVoices(){
 const e=$('voiceName'),selected=settings.voiceName;
 try{
  const r=await send('voices');if(!r?.ok)return;
  const voices=r.voices||[];e.replaceChildren(new Option('Otomatis · Google Indonesia','auto-id'));
  for(const v of voices)if(!Array.from(e.options).some(o=>o.value===v.name))e.add(new Option(v.name+' · '+v.lang+(v.remote?' (online)':''),v.name));
  if(!Array.from(e.options).some(o=>o.value===selected)){settings.voiceName='auto-id';localStorage.setItem('cv-review-panel-settings',JSON.stringify(settings));send('settings',{settings}).catch(()=>{});}
  e.value=settings.voiceName;
  $('voiceInfo').textContent=voices.length?'Google Bahasa Indonesia diprioritaskan dengan nada dan tempo asli.':'Google Bahasa Indonesia belum terdeteksi. Tidak ada fallback ke voice Inggris atau paket Windows.';
 }catch{$('voiceInfo').textContent='Daftar suara belum dapat dibaca.';}
}
$('refreshVoices').onclick=refreshVoices;
$('settingsPanel').addEventListener('toggle',()=>{if($('settingsPanel').open)refreshVoices();});
setInterval(()=>{if(!document.hidden)refresh();},1500);refresh();