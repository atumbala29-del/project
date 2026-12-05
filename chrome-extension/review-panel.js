'use strict';
const $=id=>document.getElementById(id),maxThreads=Math.max(1,Math.min(32,navigator.hardwareConcurrency||4));
const settings={hint:true,hintMode:'realtime',hintArrow:true,hintVoice:false,voiceRepeatKey:'k:0:control',connectKey:'k:6:c',disconnectKey:'k:6:d',voiceFormat:'detail',voiceName:'auto-id',grade:true,gradeOpponent:false,threat:true,tactics:true,threads:maxThreads,hash:512,depth:40,seconds:60};
const choices={threads:Array.from({length:maxThreads},(_,i)=>i+1),hash:[32,64,128,256,512,1024],depth:[8,12,15,20,25,30,35,40,50],seconds:[2,5,10,20,40,60,120]};
try{const s=JSON.parse(localStorage.getItem('cv-review-panel-settings')||'{}');for(const k of Object.keys(settings))if(typeof settings[k]==='boolean'?typeof s[k]==='boolean':k==='voiceName'?typeof s[k]==='string'&&/^google\b/i.test(s[k])&&!/\b(?:male|pria|english)\b/i.test(s[k])&&s[k].length<=256:k==='voiceFormat'?['detail','coordinates'].includes(s[k]):k==='hintMode'?['realtime','adaptive','final'].includes(s[k]):choices[k]?.includes(s[k]))settings[k]=s[k];Object.assign(settings,cvShortcutSettings(s));}catch{}
const send=(action,data={})=>chrome.runtime.sendMessage({target:'cv-bg',action,...data});
for(const [k,a] of Object.entries(choices))for(const n of a)$(k).add(new Option(n,n));
for(const k of Object.keys(settings)){const e=$(k);if(!e||k in CV_SHORTCUT_DEFAULTS)continue;if(k==='voiceName'&&settings[k]!=='auto-id')e.add(new Option(settings[k],settings[k]));if(e.type==='checkbox')e.checked=settings[k];else e.value=String(settings[k]);e.onchange=()=>{settings[k]=e.type==='checkbox'?e.checked:['voiceName','voiceFormat','hintMode'].includes(k)?e.value:Number(e.value);localStorage.setItem('cv-review-panel-settings',JSON.stringify(settings));send('settings',{settings}).catch(()=>{});};}
let editingFen=false,busy=false,patternKey='',localError='';
$('fen').oninput=()=>editingFen=true;
async function refresh(){
 if(busy)return;
 try{const s=await send('state');if(!s?.ok)return;
 $('disconnect').disabled=s.tabId==null;$('attach').disabled=s.tabId!=null;$('confirm').disabled=!s.ready;
 if(s.tabId!=null)localError='';
 if(!localError)$('status').textContent=s.status||'Belum terhubung';
 if(s.tabId==null){$('engine').textContent='Belum terhubung';$('suggestion').textContent='';$('lastGrade').textContent='';$('opponentGrade').textContent='';$('patterns').textContent='';patternKey='';return;}
 for(const k of ['status','engine','suggestion','lastGrade','opponentGrade'])$(k).textContent=s[k]||'';
 if(!editingFen)$('fen').value=s.fen||'';
 const key=JSON.stringify(s.patterns||[]);if(key!==patternKey){patternKey=key;$('patterns').textContent='';(s.patterns||[]).forEach((x,i)=>{const b=document.createElement('button');b.textContent=x;b.onclick=()=>send('pattern',{index:i});$('patterns').append(b);});}
 }catch{}
}
$('attach').onclick=async()=>{busy=true;localError='';$('attach').disabled=true;$('status').textContent='Menghubungkan papan…';try{const r=await send('attach',{settings});if(!r?.ok)throw Error(r?.error||'Koneksi gagal');editingFen=false;}catch(e){localError=e.message;$('status').textContent=localError;}finally{busy=false;$('attach').disabled=false;refresh();}};
$('disconnect').onclick=async()=>{try{const tab=await localStudioTab();if(tab)await localStudioMessage(tab,'set',{enabled:false,side:$('localAutoSide').value});}catch{}localError='';await send('stop');$('status').textContent='Papan dilepas.';$('engine').textContent='Belum terhubung';for(const k of ['fen','suggestion','lastGrade','opponentGrade','patterns']){if(k==='fen')$(k).value='';else $(k).textContent='';}editingFen=false;refresh();};
$('confirm').onclick=async()=>{await send('confirm',{fen:$('fen').value});editingFen=false;refresh();};
$('studio').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('studio.html')});
const localStudioUrl=chrome.runtime.getURL('studio.html');
let localAutoBusy=false,localAutoGeneration=0;
async function localStudioTab(){const tabs=await chrome.tabs.query({active:true,currentWindow:true,url:localStudioUrl});return tabs.find(t=>t.id!=null&&t.url===localStudioUrl)||null;}
async function localStudioMessage(tab,action,data={}){return chrome.runtime.sendMessage({target:'cv-local-studio',tabId:tab.id,action,...data});}
async function refreshLocalAuto(){
 if(localAutoBusy)return;const id=++localAutoGeneration;
 try{const tab=await localStudioTab();const r=tab?await localStudioMessage(tab,'state'):null;if(id!==localAutoGeneration||localAutoBusy)return;
 const available=r?.ok===true;$('localAutoMove').disabled=!available;$('localAutoSide').disabled=!available;$('localAutoMove').checked=available&&r.enabled;if(available)$('localAutoSide').value=r.side;$('localAutoStatus').textContent=available?r.status:'Buka Studio untuk latihan bot lokal.';
 }catch{if(id===localAutoGeneration&&!localAutoBusy){$('localAutoMove').disabled=true;$('localAutoSide').disabled=true;$('localAutoMove').checked=false;$('localAutoStatus').textContent='Buka Studio untuk latihan bot lokal.';}}
}
async function changeLocalAuto(){localAutoBusy=true;localAutoGeneration++;try{const tab=await localStudioTab();if(!tab)throw Error('Aktifkan tab Studio lokal terlebih dahulu.');const r=await localStudioMessage(tab,'set',{enabled:$('localAutoMove').checked,side:$('localAutoSide').value});if(!r?.ok)throw Error('Studio belum siap.');}catch(e){$('localAutoStatus').textContent=e.message;}finally{localAutoBusy=false;refreshLocalAuto();}}
$('localAutoMove').onchange=changeLocalAuto;$('localAutoSide').onchange=changeLocalAuto;
$('localPractice').onclick=()=>chrome.tabs.create({url:localStudioUrl});
setInterval(refreshLocalAuto,600);refreshLocalAuto();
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
setInterval(refresh,600);refresh();
