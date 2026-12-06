'use strict';
(()=>{
 if(!cvShortcutSite(location.href)||globalThis.cvReviewBridgeReady)return;
 globalThis.cvReviewBridgeReady=true;
 let connection=false,overlay=null,timer=null,stable='',count=0,last='',lastHistoryKey='',lastClockTier='',stableSince=0,moveTiming=null,lastMoveDeadline=null,committed=null,held=null,invalidSince=0,retry=false,sessionUrl='',repeatKey='off',repeatArmed=false,repeatPosition='',voiceBusy=false,boundUrl='',shortcuts=cvShortcutSettings({}),keyArmed=null,mouseArmed=null,lastWheel=0,eventGeneration=0,sessionToken='',autoMove={enabled:false,maxDelay:5,dynamicTimer:true,dynamicThreshold:30},lastAutoMoveKey='',lastConfirmedAutoMoveKey='',deferredRecommendationKey='',autoMoveTimer=null,pendingAutoArrow=null,pendingAutoKey='',pendingAutoInstant=false,pendingAutoDeadline=null,autoMoveJob=null,autoMoveIssue='',trustedMoving=false,keepAlivePort=null,keepAliveTimer=null,paintWatchdog=null,recoveringNow=false,cachedMoveHistory=[],sessionIssue='',healthPending=false,lastHealthCheck=0;
 const safeSend=msg=>{
  if(!chrome.runtime?.id)return Promise.reject(new Error('invalidated'));
  try{return chrome.runtime.sendMessage(msg);}catch(e){return Promise.reject(e);}
 };
 function startKeepAlivePort(){
  stopKeepAlivePort();
  if(!chrome.runtime?.id)return;
  try{
   keepAlivePort=chrome.runtime.connect({name:'cv-keepalive'});
   keepAlivePort.onDisconnect.addListener(()=>{
    keepAlivePort=null;
    if(connection&&chrome.runtime?.id)setTimeout(startKeepAlivePort,1000);
   });
   keepAliveTimer=setInterval(()=>{
    if(!connection){stopKeepAlivePort();return;}
    try{keepAlivePort?.postMessage({type:'ping'});}catch{startKeepAlivePort();}
   },15000);
  }catch{}
 }
 function stopKeepAlivePort(){
  if(keepAliveTimer!==null){clearInterval(keepAliveTimer);keepAliveTimer=null;}
  try{keepAlivePort?.disconnect();}catch{}
  keepAlivePort=null;
 }
 function clearPaintWatchdog(){
  if(paintWatchdog!==null){clearTimeout(paintWatchdog);paintWatchdog=null;}
  if(recoveringNow){recoveringNow=false;}
 }
 function armPaintWatchdog(){
  clearPaintWatchdog();
  paintWatchdog=setTimeout(()=>{
   paintWatchdog=null;
   if(!connection||held!==null)return;
   recoveringNow=true;
   
   checkSessionHealth(true).finally(()=>{recoveringNow=false;});
  },8000);
 }
 async function checkSessionHealth(force=false){
  if(!connection||document.hidden||healthPending||(!force&&Date.now()-lastHealthCheck<5000))return;
  healthPending=true;lastHealthCheck=Date.now();
  const generation=eventGeneration,token=sessionToken;
  try{
   let deadline;
   const r=await Promise.race([safeSend({target:'cv-bg',action:'session-health',sessionToken:token}),new Promise(resolve=>{deadline=setTimeout(()=>resolve({ok:false,error:'Pemeriksaan host melewati batas waktu.'}),8000);})]).finally(()=>clearTimeout(deadline));
   if(generation!==eventGeneration||token!==sessionToken)return;
   if(r?.disconnected){stop(true);sessionIssue=r.error||'Sesi terputus. Hubungkan kembali.';}
   else sessionIssue=r?.recovering?'Host sedang dipulihkan.':r?.ok?'':r?.error||'Status host belum dapat dikonfirmasi.';
  }catch(e){if(generation===eventGeneration)sessionIssue='Komunikasi dengan host terputus.';}
  finally{healthPending=false;}
 }
 const emit=event=>{
  const generation=eventGeneration,token=sessionToken;
  if(event?.type==='position')armPaintWatchdog();
  return safeSend({target:'cv-bg',action:'event',event,sessionToken:token}).then(r=>{
   if(generation!==eventGeneration||!connection)return;
   if(r?.disconnected||(r?.ok===false&&!r?.error)){stop(true);sessionIssue=r?.error||'Sesi terputus. Hubungkan kembali.';}
   else if(r?.ok===false||r?.error)sessionIssue=r?.error||'Host belum merespons.';
  }).catch(()=>{
   if(generation===eventGeneration&&connection){stop();sessionIssue='Komunikasi dengan host terputus. Hubungkan kembali.';}
  });
 };
 function speakFallbackIndonesian(phrase){
  if(!phrase||typeof speechSynthesis==='undefined')return;
  try{
   speechSynthesis.cancel();
   const u=new SpeechSynthesisUtterance(phrase);
   u.lang='id-ID';
   const voices=speechSynthesis.getVoices();
   const idVoice=voices.find(v=>/^id(?:[-_]ID)?$/i.test(v.lang||'')&&/google/i.test(v.name))||voices.find(v=>/^id(?:[-_]ID)?$/i.test(v.lang||''));
   if(idVoice)u.voice=idVoice;
   u.rate=1.05;
   speechSynthesis.speak(u);
  }catch{}
 }
 function stopFallbackSpeech(){
  try{if(typeof speechSynthesis!=='undefined')speechSynthesis.cancel();}catch{}
 }
 function clear(){overlay?.remove();overlay=null;repeatKey=shortcuts.voiceRepeatKey||'off';repeatArmed=false;repeatPosition='';}
 function parseClockSeconds(text){
  const clean=String(text||'').replace(/\s+/g,'').trim();
  if(!clean)return null;
  const parts=clean.split(':');
  if(parts.length===3){
   const h=Number(parts[0]),m=Number(parts[1]),s=Number(parts[2]);
   if(Number.isFinite(h)&&Number.isFinite(m)&&Number.isFinite(s))return h*3600+m*60+s;
  }else if(parts.length===2){
   const m=Number(parts[0]),s=Number(parts[1]);
   if(Number.isFinite(m)&&Number.isFinite(s))return m*60+s;
  }else if(parts.length===1&&/^\d+(?:\.\d+)?$/.test(parts[0])){
   const s=Number(parts[0]);
   if(Number.isFinite(s))return s;
  }
  return null;
 }
 function readBottomClockSeconds(){
  if(cvWorldGameRoute(location.href)){
   const timers=Array.from(document.querySelectorAll('[data-component="GamePlayerTimer"]')).filter(el=>{
    const r=el.getBoundingClientRect();
    return r.width>0&&r.height>0;
   });
   if(!timers.length)return null;
   timers.sort((a,b)=>b.getBoundingClientRect().top-a.getBoundingClientRect().top);
   return parseClockSeconds(timers[0].textContent);
  }
  if(cvLichessRoute(location.href)){
   const el=Array.from(document.querySelectorAll('.rclock-bottom .time, .rclock.rclock-bottom .time')).find(n=>n.getClientRects().length);
   return el?parseClockSeconds(el.textContent):null;
  }
  const chessCandidates=Array.from(document.querySelectorAll('#player-bottom .clock-time-monospace, #player-bottom .clock-component, #player-bottom [data-cy="clock-time"], .board-layout-bottom .clock-time-monospace')).filter(el=>el.getClientRects().length&&!el.closest('.move-time-time,.move-time-content'));
  for(const el of chessCandidates){
   const val=parseClockSeconds(el.textContent);
   if(val!==null)return val;
  }
  return null;
 }
 function pieceAtSquare(placement,sq){
  if(!placement||!/^[a-h][1-8]$/.test(sq))return null;
  const targetFile=sq.charCodeAt(0)-97,targetRank=8-Number(sq[1]);
  const rows=placement.split('/');
  if(rows.length!==8)return null;
  let col=0;
  for(const ch of rows[targetRank]){
   if(ch>='1'&&ch<='8')col+=Number(ch);
   else{
    if(col===targetFile)return ch;
    col++;
   }
  }
  return null;
 }
 function isBottomSideMove(moveColor,orientation){
  const bottomColor=orientation===1?'w':'b';
  return moveColor===bottomColor;
 }
 function sendPtr(target,type,x,y,buttons){
  if(!target)return;
  try{target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,composed:true,view:window,pointerId:1,pointerType:'mouse',isPrimary:true,button:0,buttons,clientX:x,clientY:y}));}catch{}
 }
 function sendMouse(target,type,x,y,buttons){
  if(!target)return;
  try{target.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,composed:true,view:window,button:0,buttons,clientX:x,clientY:y}));}catch{}
 }
 function deepQueryAll(selector,root=document){
  const results=[];
  const visit=node=>{
   if(!node)return;
   if(node.querySelectorAll)results.push(...node.querySelectorAll(selector));
   const all=node.querySelectorAll?node.querySelectorAll('*'):[];
   for(const el of all){
    if(el.shadowRoot)visit(el.shadowRoot);
   }
  };
  visit(root);
  return results;
 }
 function deepElementFromPoint(x,y){
  let el=document.elementFromPoint(x,y);
  const visited=new Set();
  while(el&&el.shadowRoot&&!visited.has(el)){
   visited.add(el);
   const inner=el.shadowRoot.elementFromPoint(x,y);
   if(!inner||inner===el)break;
   el=inner;
  }
  return el;
 }
 function isVisibleBox(el){
  if(!el)return false;
  const r=el.getBoundingClientRect();
  return r.width>4&&r.height>4;
 }
 function findPromotionElement(moveColor,toX,toY){
  const lichessQueen=deepQueryAll('#promotion-choice piece.queen, #promotion-choice .queen, .promotion-choice .queen').find(isVisibleBox);
  if(lichessQueen)return lichessQueen;
  const chessComQueen=deepQueryAll(`.promotion-window .promotion-piece.${moveColor}q, .promotion-window [data-piece="${moveColor}q"], .promotion-window [class*="promotion-piece"][class$="q"], [class*="promotion-window"] .${moveColor}q`).find(isVisibleBox);
  if(chessComQueen)return chessComQueen;
  const chessComPieces=deepQueryAll('.promotion-window .promotion-piece, .promotion-window [data-piece], [class*="promotion-window"] [class*="promotion-piece"]').filter(isVisibleBox);
  if(chessComPieces.length){
   if(Number.isFinite(toY))chessComPieces.sort((a,b)=>Math.abs((a.getBoundingClientRect().top+a.getBoundingClientRect().height/2)-toY)-Math.abs((b.getBoundingClientRect().top+b.getBoundingClientRect().height/2)-toY));
   return chessComPieces[0];
  }
  const promoContainers=deepQueryAll('[data-component*="Promotion" i],[class*="promotion" i],[data-testid*="promotion" i]').filter(el=>!el.hasAttribute('data-cv-review-overlay')&&!el.closest('[data-cv-review-overlay]'));
  for(const box of promoContainers){
   const explicit=Array.from(box.querySelectorAll('[data-piece*="q" i],[data-role="queen" i],[class*="queen" i],[aria-label*="queen" i],[title*="queen" i]')).find(isVisibleBox);
   if(explicit)return explicit;
   const btns=Array.from(box.querySelectorAll('button,[role="button"],[data-piece],[data-component="Chesspiece"]')).filter(isVisibleBox);
   for(const b of btns){
    const path=b.querySelector('svg path');
    if(path&&(path.getAttribute('d')||'').trim().startsWith('M4.15 5.65c.27.03.52.15.7.35'))return b.closest('button,[role="button"],[data-piece]')||b;
   }
   if(btns.length>=2){
    const sorted=[...btns];
    if(Number.isFinite(toY))sorted.sort((a,b)=>Math.abs((a.getBoundingClientRect().top+a.getBoundingClientRect().height/2)-toY)-Math.abs((b.getBoundingClientRect().top+b.getBoundingClientRect().height/2)-toY));
    return sorted[0].closest('button,[role="button"],[data-piece]')||sorted[0];
   }
  }
  if(Number.isFinite(toX)&&Number.isFinite(toY)){
   const hit=deepElementFromPoint(toX,toY);
   if(hit&&!hit.closest('[data-cv-review-overlay]')){
    const p=hit.closest('.promotion-window .promotion-piece, [class*="promotion" i] button, [class*="promotion" i] [role="button"], [class*="promotion" i] [data-piece], [data-component="Chesspiece"]');
    if(p&&isVisibleBox(p))return p;
   }
  }
  return null;
 }
 function clearPendingAutoMove(){
  if(autoMoveTimer!==null)clearTimeout(autoMoveTimer);
  autoMoveTimer=null;pendingAutoArrow=null;pendingAutoKey='';pendingAutoInstant=false;pendingAutoDeadline=null;
 }
 function moveJobCurrent(job){
  return autoMoveJob===job&&connection&&autoMove.enabled&&job.generation===eventGeneration&&job.token===sessionToken&&location.href===boundUrl;
 }
 function finishAutoMove(job,cancel=false){
  if(autoMoveJob!==job)return;
  if(job.timer!==null)clearTimeout(job.timer);
  job.timer=null;
  if(cancel&&job.release){try{job.release();}catch{}}
  job.release=null;autoMoveJob=null;trustedMoving=false;
 }
 function cancelAutoMove(){
  clearPendingAutoMove();
  if(autoMoveJob)finishAutoMove(autoMoveJob,true);
 }
 function moveLater(job,ms,fn){
  if(!moveJobCurrent(job)){finishAutoMove(job,true);return;}
  job.timer=setTimeout(()=>{
   job.timer=null;
   if(!moveJobCurrent(job)){finishAutoMove(job,true);return;}
   try{fn();}catch{autoMoveIssue='Eksekusi input gagal. Periksa posisi papan.';finishAutoMove(job,true);}
  },ms);
 }
 function finishAfterPosition(job,deadline=Date.now()+(hudEligible()?3000:1000)){
  if(!moveJobCurrent(job)){finishAutoMove(job,true);return;}
  const cur=boardSnapshot();
  if(cur&&cur.key!==job.key){lastConfirmedAutoMoveKey=job.key;autoMoveIssue='';finishAutoMove(job);return;}
  if(Date.now()>=deadline){autoMoveIssue=hudEligible()?'Langkah belum terkonfirmasi. Periksa papan; input tidak dikirim ulang.':'Input tidak mengubah papan. Nonaktifkan lalu aktifkan Auto Move untuk mencoba ulang.';finishAutoMove(job);return;}
  moveLater(job,60,()=>finishAfterPosition(job,deadline));
 }
 // Restore the promotion-menu input sequence without repeating the board drag.
 function promotionCompleted(job,moveColor){
  const cur=boardSnapshot(),queen=moveColor==='w'?'Q':'q';
  return !!cur&&cur.key!==job.key&&pieceAtSquare(cur.placement,job.from)!==job.piece&&pieceAtSquare(cur.placement,job.to)===queen;
 }
 function clickPromotionTarget(target,job,moveColor){
  const r=target.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
  const active=()=>moveJobCurrent(job)&&target.isConnected!==false&&isVisibleBox(target)&&!promotionCompleted(job,moveColor);
  // A choice can be consumed on pointerdown, mousedown, pointerup or click.
  // Stop immediately once the menu closes or the promotion is confirmed.
  for(const [send,type,buttons] of [[sendPtr,'pointerdown',1],[sendMouse,'mousedown',1],[sendPtr,'pointerup',0],[sendMouse,'mouseup',0],[sendMouse,'click',0]]){
   if(!active())return;
   send(target,type,x,y,buttons);
  }
 }
 function resolvePromotionOnce(job,moveColor,toX,toY,deadline=Date.now()+2500){
  if(!moveJobCurrent(job)){finishAutoMove(job,true);return;}
  if(promotionCompleted(job,moveColor)){lastConfirmedAutoMoveKey=job.key;autoMoveIssue='';finishAutoMove(job);return;}
  if(!job.promotionSelected){
   const target=findPromotionElement(moveColor,toX,toY);
   if(target){
    job.promotionSelected=true;
    clickPromotionTarget(target,job,moveColor);
   }
  }
  if(promotionCompleted(job,moveColor)){lastConfirmedAutoMoveKey=job.key;autoMoveIssue='';finishAutoMove(job);return;}
  if(Date.now()>=deadline){autoMoveIssue='Promosi otomatis ke ratu belum terkonfirmasi.';finishAutoMove(job);return;}
  moveLater(job,60,()=>resolvePromotionOnce(job,moveColor,toX,toY,deadline));
 }
 function executeBoardMove(cur,job,fromCoord,toCoord,isPromotion,moveColor){
  const rect=cur.board.getBoundingClientRect();
  const fromX=rect.left+(fromCoord[0]+0.5)*(rect.width/8),fromY=rect.top+(fromCoord[1]+0.5)*(rect.height/8);
  const toX=rect.left+(toCoord[0]+0.5)*(rect.width/8),toY=rect.top+(toCoord[1]+0.5)*(rect.height/8);
  const afterInput=()=>{job.release=null;if(isPromotion)resolvePromotionOnce(job,moveColor,toX,toY);else finishAfterPosition(job);};
  if(cvLichessRoute(location.href)){
   const kbInput=Array.from(document.querySelectorAll('.keyboard-move input, input.mousetrap, input[placeholder*="move" i], input[placeholder*="gerakan" i]')).find(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&!el.disabled;});
   if(kbInput){
    const uci=job.from+job.to+(isPromotion?'q':'');
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;
    kbInput.focus();
    if(setter)setter.call(kbInput,uci);else kbInput.value=uci;
    kbInput.dispatchEvent(new Event('input',{bubbles:true}));
    kbInput.dispatchEvent(new Event('change',{bubbles:true}));
    kbInput.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));
    kbInput.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));
    try{kbInput.blur();}catch{}
    finishAfterPosition(job);
    return;
   }
  }
  // Select exactly one input family for this attempt. Never chain pointer, mouse, and click fallbacks.
  const mouse=cvLichessRoute(location.href);
  const send=mouse?sendMouse:sendPtr;
  const prefix=mouse?'mouse':'pointer';
  const source=deepElementFromPoint(fromX,fromY)||cur.board;
  job.release=()=>send(source,mouse?'mouseup':'pointercancel',fromX,fromY,0);
  send(source,prefix+'down',fromX,fromY,1);
  moveLater(job,30,()=>{
   send(document,prefix+'move',(fromX+toX)/2,(fromY+toY)/2,1);
   const target=deepElementFromPoint(toX,toY)||cur.board;
   send(target,prefix+'move',toX,toY,1);
   moveLater(job,30,()=>{
    const drop=deepElementFromPoint(toX,toY)||cur.board;
    send(drop,prefix+'up',toX,toY,0);
    afterInput();
   });
  });
 }
 function autoMoveClockTier(clockSec=readBottomClockSeconds()){
  if(!autoMove.dynamicTimer||!Number.isFinite(clockSec))return 'normal';
  const thr=Math.max(5,Number(autoMove.dynamicThreshold)||30);
  return clockSec<=thr?'critical':clockSec<=thr*2?'medium':'normal';
 }
 function getEffectiveAutoMoveDelayMs(tier=autoMoveClockTier()){
  const baseMaxSec=Math.max(0,Number(autoMove.maxDelay)||0);
  if(tier==='critical')return 0;
  const effectiveMaxSec=tier==='medium'?Math.min(baseMaxSec,2):baseMaxSec;
  if(effectiveMaxSec<=0)return 60;
  const maxMs=effectiveMaxSec*1000;
  const minMs=Math.min(350,Math.floor(maxMs*0.15));
  return Math.floor(minMs+Math.random()*(maxMs-minMs));
 }
 // One sampled target per observed board position, shared by search and input.
 function updateMoveTiming(key,tier,now=Date.now()){
  if(!autoMove.enabled){moveTiming=null;return null;}
  const maxMs=tier==='critical'?0:Math.max(0,Number(autoMove.maxDelay)||0)*1000;
  const cap=tier==='medium'?Math.min(maxMs,2000):maxMs;
  if(!moveTiming||moveTiming.key!==key){
   const start=stable===key&&stableSince>0?stableSince:now;
   moveTiming={key,start,deadline:start+(cap>0?getEffectiveAutoMoveDelayMs(tier):0)};
  }else{
   // Never add another random delay when time becomes critical or settings change.
   moveTiming.deadline=Math.min(moveTiming.deadline,moveTiming.start+cap);
  }
  return moveTiming.deadline;
 }
 function scheduleAutoMove(snap,arrow,key){
  if(!connection||!autoMove.enabled||trustedMoving||autoMoveJob||!arrow?.from||!arrow?.to||lastAutoMoveKey===key)return;
  if(hudEligible()&&held!==null){deferredRecommendationKey=key;autoMoveIssue='Menunggu papan stabil.';return;}
  const tier=autoMoveClockTier(),instant=tier==='critical',deadline=updateMoveTiming(key,tier);
  if(autoMoveTimer!==null&&pendingAutoKey===key&&pendingAutoDeadline===deadline&&(!instant||pendingAutoInstant)){pendingAutoArrow=arrow;return;}
  clearPendingAutoMove();
  pendingAutoArrow=arrow;pendingAutoKey=key;pendingAutoInstant=instant;pendingAutoDeadline=deadline;
  const generation=eventGeneration,token=sessionToken;
  autoMoveTimer=setTimeout(()=>{
   const moveArrow=pendingAutoArrow;
   clearPendingAutoMove();
   if(!connection||!autoMove.enabled||trustedMoving||autoMoveJob||generation!==eventGeneration||token!==sessionToken||location.href!==boundUrl||lastAutoMoveKey===key||!moveArrow)return;
   if(held!==null){if(hudEligible()){deferredRecommendationKey=key;autoMoveIssue='Menunggu papan stabil.';}return;}
   const cur=boardSnapshot();
   if(!cur||!cur.board.isConnected||cur.key!==key){if(hudEligible()&&!cur){deferredRecommendationKey=key;autoMoveIssue='Menunggu papan stabil.';}return;}
   const piece=pieceAtSquare(cur.placement,moveArrow.from);
   if(!piece)return;
   const moveColor=piece===piece.toUpperCase()?'w':'b';
   if(!isBottomSideMove(moveColor,cur.orientation))return;
   const xy=s=>{if(!/^[a-h][1-8]$/.test(s))return null;const x=s.charCodeAt(0)-97,y=8-Number(s[1]);return cur.orientation===1?[x,y]:[7-x,7-y];};
   const fromCoord=xy(moveArrow.from),toCoord=xy(moveArrow.to);
   if(!fromCoord||!toCoord)return;
   const isPromotion=(piece==='P'&&moveArrow.to[1]==='8')||(piece==='p'&&moveArrow.to[1]==='1');
   lastAutoMoveKey=key;deferredRecommendationKey='';autoMoveIssue='';
   const job={key,from:moveArrow.from,to:moveArrow.to,piece,generation,token,timer:null,release:null};
   autoMoveJob=job;trustedMoving=true;
   try{executeBoardMove(cur,job,fromCoord,toCoord,isPromotion,moveColor);}catch{autoMoveIssue='Input Auto Move gagal dijalankan.';finishAutoMove(job,true);}
  },instant?0:Math.max(0,deadline-Date.now()-60));
 }
 function normalizeSanFigurines(s){
  return String(s||'').replace(/[♔♚]/g,'K').replace(/[♕♛]/g,'Q').replace(/[♖♜]/g,'R').replace(/[♗♝]/g,'B').replace(/[♘♞]/g,'N').replace(/[♙♟]/g,'');
 }
 function indexedHistory(nodes,indexOf,tokenOf){
  const rows=new Map();
  if(!nodes.length||nodes.length>600)return null;
  for(const node of nodes){
   const i=indexOf(node),t=tokenOf(node);
   if(!Number.isInteger(i)||i<0||i>=600||!t||rows.has(i))return null;
   rows.set(i,{token:t,node});
  }
  const ordered=[...rows.entries()].sort((a,b)=>a[0]-b[0]);
  const first=ordered[0]?.[0];
  return (first===0||first===1)&&ordered.every(([n],i)=>n===first+i)?ordered.map(([,v])=>v):null;
 }
 function chessFigurineRole(el){
  if(!el)return '';
  const names={king:'K',queen:'Q',rook:'R',bishop:'B',knight:'N',pawn:'P'};
  for(const attr of ['data-figurine','data-piece','aria-label','title']){
   const value=String(el.getAttribute(attr)||'').trim().toLowerCase();
   if(/^[wb]?[kqrbnp]$/.test(value))return value.slice(-1).toUpperCase();
   const match=value.split(/[^a-z]+/).find(x=>names[x]);
   if(match)return names[match];
  }
  for(const cls of Array.from(el.classList||[])){
   const match=String(cls).toLowerCase().split(/[^a-z]+/).find(x=>names[x]);
   if(match)return names[match];
  }
  const glyph=cvDomSanToken(el.textContent||'');
  return /^[KQRBN]$/.test(glyph)?glyph:'~';
 }
 function chessHistoryToken(node){
  const main=node.querySelector('.node-highlight-content')||node;
  for(const el of [node,main]){
   const explicit=el.getAttribute('data-san')||el.getAttribute('data-move-san');
   if(explicit){const t=cvDomSanToken(explicit);if(cvDomHistoryTokenValid(t))return t;}
  }
  const clone=main.cloneNode(true);
  const figurine=main.querySelector('[data-figurine],[data-piece],.figurine,.icon-font-chess');
  const role=chessFigurineRole(figurine);
  clone.querySelectorAll('[data-figurine],[data-piece],.figurine,.icon-font-chess,.annotation-icon,.timestamp,[class*="timestamp"],[class*="clock"],[class*="number"]').forEach(el=>el.remove());
  const token=cvDomFigurineToken(clone.textContent.trim(),role);
  return cvDomHistoryTokenValid(token)?token:null;
 }
 function worldPieceFromSvg(node){
  const icon=node.querySelector('[data-component="Chesspiece"] svg path');
  if(!icon)return null;
  const d=(icon.getAttribute('d')||'').trim();
  if(d.startsWith('M10.46 7.38c.12-.07.19-.2 0-.32')||d.startsWith('M10.3 8.26c-.54-.43-.72-1-.72-1.63'))return 'P';
  if(d.startsWith('M6.78 7.6c-.05-.26-.21-.8-.21-1.7')||d.startsWith('M20.77 22 7.63 22'))return 'N';
  if(d.startsWith('M11.67 3c.67 0 1.2.7 1.2 1.26')||d.startsWith('M12.27 4c.83 0 1.6.82 1.6 1.57'))return 'B';
  if(d.startsWith('M4.15 5.65c.27.03.52.15.7.35'))return 'Q';
  return '~';
 }
 function worldHistoryToken(node){
  const notation=node.matches?.('[data-component="GameNotationMoveNotation"]')?node:node.querySelector('[data-component="GameNotationMoveNotation"]');
  if(!notation)return null;
  const raw=normalizeSanFigurines(notation.textContent.trim());
  if(!raw)return null;
  // The SVG can be a rook/king or an unknown glyph, not necessarily a promotion.
  const explicit=node.getAttribute?.('data-san')||node.getAttribute?.('data-move-san')||notation.getAttribute?.('data-san');
  if(explicit)return cvDomSanToken(explicit);
  return cvDomFigurineToken(raw,worldPieceFromSvg(node));
 }
 function lichessMoveToken(el){
  const sanEl=el.querySelector('san');
  if(sanEl)return cvDomSanToken(normalizeSanFigurines(sanEl.textContent.trim()));
  const clone=el.cloneNode(true);
  clone.querySelectorAll('eval,glyph,index,comment,lines,.lines').forEach(x=>x.remove());
  return cvDomSanToken(normalizeSanFigurines(clone.textContent.trim()));
 }
 function histories(){
  const result=[],seen=new Set();
  function add(tokens){
   if(!tokens?.length||result.length>=8||!tokens.every(cvDomHistoryTokenValid))return;
   if(tokens.length>=cachedMoveHistory.length)cachedMoveHistory=[...tokens];
   const key=tokens.join(' ');
   if(!seen.has(key)){seen.add(key);result.push(tokens);}
  }
  if(cvWorldGameRoute(location.href)){
   if(!cvWorldPracticeUi())return [];
   for(const root of deepQueryAll('[data-component="GameNotationTable"],[data-component="GameNotationHorizontal"],[data-component="GameNotationVertical"],[data-component="GameNotation"]')){
    if(!root.getClientRects().length)continue;
    const nodes=Array.from(root.querySelectorAll('[id^="move_"]')).filter(n=>n.querySelector('[data-component="GameNotationMoveNotation"]')&&!n.querySelector('[id^="move_"]'));
    const rows=indexedHistory(nodes,n=>Number(/^move_(\d+)_/.exec(n.id)?.[1]??NaN),worldHistoryToken);
    if(rows){
     const selected=rows.findIndex(x=>x.node.getAttribute('aria-current')==='true'||x.node.getAttribute('aria-pressed')==='true'||/(?:active|selected|current)/i.test(x.node.className));
     if(selected>=0&&selected<rows.length-1)add(rows.slice(0,selected+1).map(x=>x.token));
     add(rows.map(x=>x.token));
    }else{
     // Some layouts use non-contiguous IDs or different move wrappers. DOM order
     // is only a candidate; the host must replay it legally to the observed board.
     const wrappers=nodes.length?nodes:Array.from(root.querySelectorAll('[data-component="GameNotationMoveNotation"]')).map(n=>n.closest('button,[role="button"],[id^="move_"]')||n.parentElement||n);
     const unique=[...new Set(wrappers)];
     if(unique.length&&unique.length<=600){
      const tokens=unique.map(worldHistoryToken);
      if(tokens.every(Boolean))add(tokens);
     }
    }
   }
   if(!result.length&&cachedMoveHistory.length)add(cachedMoveHistory);
   return result;
  }
  if(cvLichessRoute(location.href)){
   const sanRe=/^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?)$/;
   const numRe=/^\d+\.{0,3}$/;
   const containers=new Set([
    ...document.querySelectorAll('l4x,rm6,.tview2,.analyse__moves'),
    ...Array.from(document.querySelectorAll('.round__app *,.analyse__round *,main *')).filter(el=>{
     if(!el.getClientRects().length||el.children.length<2||el.children.length>1200)return false;
     return numRe.test(el.children[0]?.textContent?.trim()||'');
    })
   ]);
   for(const root of containers){
    if(!root||!root.getClientRects().length)continue;
    let candidates;
    if(root.matches('.tview2,.analyse__moves')){
     candidates=Array.from(root.querySelectorAll('move,kwdb')).filter(n=>n.getClientRects().length&&!n.closest('.lines,lines'));
     if(!candidates.length)candidates=Array.from(root.querySelectorAll('*')).filter(n=>n.getClientRects().length&&!n.closest('.lines,lines')&&!n.querySelector('san')&&!numRe.test(n.textContent.trim())&&sanRe.test(lichessMoveToken(n)));
    }else{
     candidates=Array.from(root.children).filter(n=>n.getClientRects().length&&!n.matches('i5z,index,eval,glyph,comment,lines,.lines')&&!numRe.test(n.textContent.trim()));
    }
    if(!candidates.length||candidates.length>600)continue;
    const tokens=[],nodes=[];
    let ok=true;
    for(const n of candidates){
     if(n.matches('i5z,index,eval,glyph,comment,lines,.lines')||numRe.test(n.textContent.trim()))continue;
     const t=lichessMoveToken(n);
     if(!t||!sanRe.test(t)){if(tokens.length)break;ok=false;break;}
     tokens.push(t);nodes.push(n);
    }
    if(!ok||!tokens.length)continue;
    const activeIdx=nodes.findIndex(n=>n.classList.contains('active')||n.classList.contains('current'));
    if(activeIdx>=0&&activeIdx<tokens.length-1)add(tokens.slice(0,activeIdx+1));
    add(tokens);
   }
   if(!result.length&&cachedMoveHistory.length)add(cachedMoveHistory);
   return result;
  }
  for(const root of deepQueryAll('wc-simple-move-list,wc-vertical-move-list,wc-horizontal-move-list,wc-move-list,.horizontal-move-list,.move-list-horizontal')){
   const candidates=deepQueryAll('.main-line-ply[data-node],[data-node]',root);
   const mainLine=candidates.filter(n=>n.matches('.main-line-ply[data-node]'));
   const nodes=(mainLine.length?mainLine:candidates).filter(n=>!n.querySelector('[data-node]'));
   const rows=indexedHistory(nodes,n=>Number(/^(?:0-)?(\d+)$/.exec(n.getAttribute('data-node'))?.[1]??NaN),chessHistoryToken);
   if(rows){
    const selected=rows.findIndex(x=>x.node.querySelector('.node-highlight-content.selected')||x.node.classList.contains('selected'));
    if(selected>=0)add(rows.slice(0,selected+1).map(x=>x.token));
    add(rows.map(x=>x.token));
   }else if(nodes.length&&nodes.length<=600){
    const fallbackRows=nodes.map(n=>({node:n,token:chessHistoryToken(n)}));
    if(fallbackRows.length&&fallbackRows.every(x=>x.token)){
     const selected=fallbackRows.findIndex(x=>x.node.querySelector('.node-highlight-content.selected')||x.node.classList.contains('selected'));
     if(selected>=0)add(fallbackRows.slice(0,selected+1).map(x=>x.token));
     add(fallbackRows.map(x=>x.token));
    }
   }
  }
  for(const tokens of legacyHistories())add(tokens);
  if(!result.length&&cachedMoveHistory.length)add(cachedMoveHistory);
  return result;
 }
 function legacyHistories(){
  const result=[],seen=new Set();
  const roots=deepQueryAll('wc-simple-move-list,wc-vertical-move-list,wc-horizontal-move-list,wc-move-list,.move-list,.vertical-move-list,.simple-move-list,.horizontal-move-list,[data-component="GameLayoutMobileNotation"],[data-component="GameLayoutDesktopNotation"]');
  function token(node){return chessHistoryToken(node);}
  for(const root of roots){
   for(const selector of ['[data-san],[data-move-san]','[data-ply]','.node','.move','.move-text']){
    const nodes=deepQueryAll(selector,root).filter(n=>!n.querySelector(selector));
    if(!nodes.length||nodes.length>600)continue;
    const tokens=nodes.map(token);
    if(tokens.some(t=>!t))continue;
    const key=tokens.join(' ');if(!seen.has(key)){seen.add(key);result.push(tokens);}
    if(result.length>=8)return result;
   }
  }
  return result;
 }
 function cvLichessSnapshot(){
  if(!cvLichessRoute(location.href))return null;
  let boards=Array.from(document.querySelectorAll('cg-board')).filter(b=>{const r=b.getBoundingClientRect();return r.width>=100&&r.height>=100;});
  if(boards.length>1)boards=boards.filter(b=>b.closest('.main-board,.round__app__board,.analyse__board'));
  if(boards.length!==1)return null;
  const board=boards[0],r=board.getBoundingClientRect();
  if(board.querySelector('piece.dragging,piece.dragged'))return null;
  const wrap=board.closest('.cg-wrap');
  let orientation=1;
  if(wrap?.classList.contains('orientation-black'))orientation=-1;
  else if(wrap?.classList.contains('orientation-white'))orientation=1;
  else{
   const files=Array.from(wrap?.querySelectorAll('coords.files coord')||[]).map(e=>e.textContent.trim()).join('');
   if(files==='hgfedcba')orientation=-1;
  }
  const pieces=Array.from(board.querySelectorAll('piece')).filter(e=>!e.classList.contains('ghost')&&e.getClientRects().length&&getComputedStyle(e).display!=='none');
  if(pieces.length<2||pieces.length>32)return null;
  const roleMap={pawn:'p',knight:'n',bishop:'b',rook:'r',queen:'q',king:'k'};
  const w=board.clientWidth||r.width,h=board.clientHeight||r.height;
  const sqW=w/8,sqH=h/8,classes=[];
  for(const el of pieces){
   const color=el.classList.contains('white')?'w':el.classList.contains('black')?'b':null;
   const roleKey=Array.from(el.classList).find(c=>roleMap[c]);
   if(!color||!roleKey)return null;
   const m=getComputedStyle(el).transform;
   let x=0,y=0;
   if(m&&m!=='none'){
    try{const mat=new DOMMatrixReadOnly(m);x=mat.e;y=mat.f;}catch{return null;}
   }
   const col=Math.round(x/sqW),row=Math.round(y/sqH);
   if(col<0||col>7||row<0||row>7)return null;
   if(Math.abs(x-col*sqW)>sqW*.25||Math.abs(y-row*sqH)>sqH*.25)return null;
   const file=orientation===1?col+1:8-col;
   const rank=orientation===1?8-row:row+1;
   classes.push([color+roleMap[roleKey],'square-'+file+rank]);
  }
  const placement=cvDomPlacement(classes);if(!placement)return null;
  return {board,placement,orientation,mode:'computer',key:placement+'|'+orientation+'|computer'};
 }
 function boardSnapshot(){
  if(cvWorldGameRoute(location.href))return cvWorldSnapshot();
  if(cvLichessRoute(location.href))return cvLichessSnapshot();
  if(!cvReviewUrl(location.href)&&!/^\/(?:game|play|analysis)\b/i.test(location.pathname))return null;
  let boards=deepQueryAll('wc-chess-board,chess-board').filter(b=>{const r=b.getBoundingClientRect();return r.width>=100&&r.height>=100;});
  if(boards.length>1){
   const mainBoards=boards.filter(b=>b.closest('#board-layout-chessboard,.board-layout-chessboard,.board-layout-main'));
   if(mainBoards.length)boards=mainBoards;
   else boards.sort((a,b)=>(b.getBoundingClientRect().width*b.getBoundingClientRect().height)-(a.getBoundingClientRect().width*a.getBoundingClientRect().height));
  }
  if(!boards.length)return null;
  const board=boards[0];if(board.querySelector('.piece.dragging,.piece.dragged,.piece.is-dragging'))return null;
  const pieces=Array.from(board.querySelectorAll('.piece')).filter(p=>!p.classList.contains('dragging')&&!p.classList.contains('ghost')&&p.getClientRects().length);
  const placement=cvDomPlacement(pieces.map(p=>p.classList));
  if(!placement)return null;
  const orientation=board.classList.contains('flipped')?-1:1;
  const mode=cvReviewMode(location.href)||'computer';
  return {board,placement,orientation,mode,key:placement+'|'+orientation+'|'+mode};
 }
 function stop(retain=false){
  cancelAutoMove();
  eventGeneration++;sessionToken='';trustedMoving=false;sessionIssue='';lastHealthCheck=0;
  clearPaintWatchdog();
  stopKeepAlivePort();
  lastAutoMoveKey='';lastConfirmedAutoMoveKey='';deferredRecommendationKey='';autoMoveIssue='';
  clear();stopFallbackSpeech();
  if(timer!==null)clearInterval(timer);
  timer=null;connection=false;stable=last=lastHistoryKey=lastClockTier='';stableSince=0;moveTiming=null;lastMoveDeadline=null;count=0;committed=null;held=null;invalidSince=0;retry=false;sessionUrl='';voiceBusy=false;repeatArmed=false;keyArmed=mouseArmed=null;
  if(retain!==true){boundUrl='';cachedMoveHistory=[];}
  
  if(chrome.runtime?.id)loadShortcuts();
 }
 document.addEventListener('pointerdown',e=>{
  if(connection&&!trustedMoving&&e.isPrimary&&e.isTrusted&&e.target.closest?.('wc-chess-board .piece,div.cg-board,cg-board'))held=e.pointerId;
 },true);
 const release=e=>{if(held===e.pointerId){held=null;stable='';count=0;}};
 document.addEventListener('pointerup',release,true);document.addEventListener('pointercancel',release,true);
 window.addEventListener('blur',()=>{held=null;stable='';count=0;});
 function tick(){
  if(!connection)return;
  checkSessionHealth();
  if(!chrome.runtime?.id){stop();return;}
  if(location.href!==boundUrl||!cvCandidateUrl(location.href)||(sessionUrl&&cvWorldGameRoute(sessionUrl)&&(location.href!==sessionUrl||!cvWorldPracticeUi()))){emit({type:'practice-ended'});stop();return;}
  if(held!==null||trustedMoving)return;
  const snap=boardSnapshot();
  if(!snap){
   stable='';count=0;
   if(!invalidSince)invalidSince=Date.now();
   if(Date.now()-invalidSince>1200&&last){clear();committed=null;last=lastHistoryKey='';emit({type:'unavailable'});}
   return;
  }
  invalidSince=0;
  if(snap.key!==stable){stable=snap.key;stableSince=Date.now();count=1;return;}
  if(++count<2)return;
  const currentHistories=histories();
  const histKey=currentHistories.map(h=>h.join(' ')).join('|');
  const clockSeconds=readBottomClockSeconds(),clockTier=autoMoveClockTier(clockSeconds);
  const moveDeadline=updateMoveTiming(snap.key,clockTier);
  // Shorten an existing timer, including an in-place transition to Instant.
  if(autoMoveTimer!==null&&pendingAutoKey===snap.key&&pendingAutoArrow&&(pendingAutoDeadline!==moveDeadline||(clockTier==='critical'&&!pendingAutoInstant)))scheduleAutoMove(snap,pendingAutoArrow,pendingAutoKey);
  // Notify the host even if the board hasn't changed when a clock tier changes.
  const refreshRecommendation=hudEligible()&&autoMove.enabled&&deferredRecommendationKey===snap.key&&lastAutoMoveKey!==snap.key;
  if(deferredRecommendationKey)deferredRecommendationKey='';
  if(last===snap.key&&lastHistoryKey===histKey&&lastClockTier===clockTier&&lastMoveDeadline===moveDeadline&&!retry&&!refreshRecommendation)return;
  retry=false;
  if(last!==snap.key){clear();clearPendingAutoMove();if(lastAutoMoveKey!==snap.key){lastAutoMoveKey='';lastConfirmedAutoMoveKey='';autoMoveIssue='';}}
  last=snap.key;lastHistoryKey=histKey;lastClockTier=clockTier;lastMoveDeadline=moveDeadline;committed=snap;
  emit({type:'position',placement:snap.placement,orientation:snap.orientation,key:snap.key,mode:snap.mode,histories:currentHistories,clockSeconds,moveDeadline,refreshRecommendation});
 }
 function mark(message){
  clearPaintWatchdog();
  if(sessionUrl&&cvWorldGameRoute(sessionUrl)&&(location.href!==sessionUrl||!cvWorldPracticeUi())){emit({type:'practice-ended'});stop();return;}
  const snap=held!==null?committed:boardSnapshot();
  if(!snap||!snap.board.isConnected||snap.key!==message.key){if(hudEligible()&&autoMove.enabled&&message.autoMoveRecommendation&&!snap&&message.key===last&&lastAutoMoveKey!==message.key){deferredRecommendationKey=message.key;autoMoveIssue='Menunggu papan stabil.';}return;}
  clear();
  const layer=document.createElement('div');
  layer.setAttribute('data-cv-review-overlay','');Object.assign(layer.style,{position:'absolute',inset:'0',zIndex:'5',pointerEvents:'none'});
  const xy=s=>{if(!/^[a-h][1-8]$/.test(s))return null;const x=s.charCodeAt(0)-97,y=8-Number(s[1]);return snap.orientation===1?[x,y]:[7-x,7-y];};
  const colors={target:'#e55046',source:'#41a5e7',best:'#2fc9a5','capture-source':'#2fc96b','capture-target':'#ff9a32','own-source':'#54d87a','own-target':'#f5d04c'};
  const distinct=new Map();
  for(const item of Array.isArray(message.marks)?message.marks.slice(0,48):[])if(item&&xy(item.square)&&colors[item.kind])distinct.set(item.square+'|'+item.kind,item);
  const squareCounts=new Map();
  for(const item of distinct.values())if(!item.kind.startsWith('own-'))squareCounts.set(item.square,true);
  const ownSources=new Set([...distinct.values()].filter(x=>x.kind==='own-source').map(x=>x.square));
  for(const item of distinct.values()){
   const p=xy(item.square);if(!p||!colors[item.kind])continue;
   const el=document.createElement('div');el.dataset.cvMark=item.kind;el.dataset.cvSquare=item.square;const capture=item.kind.startsWith('capture-'),own=item.kind.startsWith('own-');const overlap=own&&(squareCounts.has(item.square)||(item.kind==='own-target'&&ownSources.has(item.square)));const offset=overlap?0.6:0;Object.assign(el.style,{position:'absolute',left:(p[0]*12.5+offset)+'%',top:(p[1]*12.5+offset)+'%',width:(12.5-2*offset)+'%',height:(12.5-2*offset)+'%',boxSizing:'border-box',border:(capture?'5px dashed ':'3px solid ')+colors[item.kind],background:own?'transparent':colors[item.kind]+'30',zIndex:own?'1':'0'});layer.append(el);
  }
  const a=message.arrow,from=a&&xy(a.from),to=a&&xy(a.to);
  if(from&&to){
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 800 800');Object.assign(svg.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none'});
   const x=from[0]*100+50,y=from[1]*100+50,X=to[0]*100+50,Y=to[1]*100+50,dx=X-x,dy=Y-y,len=Math.hypot(dx,dy);
   if(len){const ux=dx/len,uy=dy/len,ex=X-ux*15,ey=Y-uy*15,bx=ex-ux*25,by=ey-uy*25,p=document.createElementNS(ns,'path');p.setAttribute('d','M '+(x+ux*24)+' '+(y+uy*24)+' L '+bx+' '+by+' M '+(bx-uy*14)+' '+(by+ux*14)+' L '+ex+' '+ey+' L '+(bx+uy*14)+' '+(by-ux*14));p.setAttribute('stroke',a.brilliant?'#42caff':'#28cfa9');p.setAttribute('stroke-width','11');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');p.setAttribute('fill','none');svg.append(p);layer.append(svg);}
  }
  const grades={brilliant:['!!','#168e9c','Brilian'],best:['★','#3e8b4b','Terbaik'],excellent:['✓','#4b9654','Sangat bagus'],good:['+','#70934b','Bagus'],interesting:['!?','#8b7948','Menarik'],forced:['→','#687c90','Terpaksa'],inaccuracy:['?!','#a9842a','Kurang akurat'],mistake:['?','#bc672b','Kesalahan'],blunder:['??','#b94646','Blunder'],pending:['…','#637b70','Menganalisis'],unrated:['–','#637b70','Belum dinilai']};
  for(const [side,g] of [['player',message.grade],['opponent',message.opponentGrade]]){
   const at=g&&xy(g.square),meta=g&&grades[g.kind];
   if(at&&meta){const badge=document.createElement('div');badge.dataset.cvGrade=g.kind;badge.dataset.cvGradeSide=side;badge.setAttribute('aria-label',meta[2]+' '+g.san);badge.title=g.san+' · '+meta[2];badge.textContent=meta[0];Object.assign(badge.style,{position:'absolute',left:(at[0]+0.69)*12.5+'%',top:at[1]*12.5+'%',width:'4%',height:'4%',borderRadius:'50%',background:meta[1],color:'#fff',display:'grid',placeItems:'center',font:'bold clamp(12px,1.5vw,20px) system-ui',border:'1px solid #fff9',zIndex:'10',boxShadow:'0 1px 4px #0007',pointerEvents:'none'});layer.append(badge);}
  }
  snap.board.append(layer);overlay=layer;
  if(message.voice&&cvShortcutValid(message.voiceRepeatKey)&&message.voiceRepeatKey!=='off'){repeatKey=message.voiceRepeatKey;repeatPosition=message.key;}
  const recommendation=message.autoMoveRecommendation;
  if(autoMove.enabled&&recommendation?.from&&recommendation?.to)scheduleAutoMove(snap,recommendation,message.key);
  return true;
 }
 chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(msg?.target!=='cv-board'||sender.id!==chrome.runtime.id)return;
  if(msg.action==='speak-fallback'){speakFallbackIndonesian(msg.phrase);reply({ok:true});return;}
  if(msg.action==='stop-speak'){stopFallbackSpeech();reply({ok:true});return;}
  if(msg.action==='stop'){stop(msg.retain===true);reply({ok:true});return;}
  if(msg.action==='session-status'){reply({ok:true,connected:connection&&boundUrl===location.href,url:location.href,sessionToken,autoMove:{...autoMove}});return;}
  if(msg.action==='session-close'){if(connection&&msg.sessionToken===sessionToken)stop(true);reply({ok:true});return;}
  if(msg.action==='session-refresh'){if(!connection||msg.sessionToken!==sessionToken){reply({ok:false});return;}retry=true;tick();reply({ok:true});return;}
  if(msg.action==='shortcuts'){const next=cvShortcutSettings(msg.shortcuts);if(JSON.stringify(next)!==JSON.stringify(shortcuts)){shortcuts=next;repeatKey=shortcuts.voiceRepeatKey||'off';keyArmed=mouseArmed=null;}reply({ok:true});return;}
  if(msg.action==='shortcut-check'){reply({ok:focusedShortcutPage()&&shortcuts[msg.shortcutAction]===msg.spec&&['connectKey','disconnectKey'].includes(msg.shortcutAction)});return;}
  if(!cvCandidateUrl(location.href)){stop();reply({ok:false});return;}
  if(msg.action==='local-auto'){
   if(msg.subAction==='set'){
    const nextMax=Number.isFinite(Number(msg.maxDelay))?Math.max(0,Number(msg.maxDelay)):autoMove.maxDelay;
    const nextDyn=typeof msg.dynamicTimer==='boolean'?msg.dynamicTimer:autoMove.dynamicTimer;
    const nextThr=Number.isFinite(Number(msg.dynamicThreshold))?Math.max(5,Number(msg.dynamicThreshold)):autoMove.dynamicThreshold;
    const wasEnabled=autoMove.enabled;
    autoMove={enabled:!!msg.enabled,maxDelay:nextMax,dynamicTimer:nextDyn,dynamicThreshold:nextThr};
    if(!autoMove.enabled){cancelAutoMove();moveTiming=null;deferredRecommendationKey='';}
    else if(!wasEnabled){moveTiming=null;stableSince=Date.now();clearPendingAutoMove();if(autoMoveIssue&&(!hudEligible()||!lastAutoMoveKey)){lastAutoMoveKey='';autoMoveIssue='';}}
    
    if(autoMove.enabled&&connection&&last&&!trustedMoving&&!autoMoveJob){retry=true;tick();}
   }
   const stText=!autoMove.enabled?'Auto Move nonaktif.':autoMove.maxDelay>0?'Auto Move sisi bawah aktif (acak maks '+autoMove.maxDelay+' dtk).':'Auto Move sisi bawah aktif (langsung).';
   reply({ok:true,...autoMove,status:stText,issue:autoMove.enabled?autoMoveIssue:''});
   return;
  }
  if(msg.action==='probe'){
   if(!cvWorldGameRoute(location.href)){reply({ok:false});return;}
   if(!cvWorldPracticeUi()){reply({ok:false,error:'World Chess: kontrol latihan Hint dan Undo serta status Non-rated harus terlihat.'});return;}
   if(!cvWorldSnapshot()){reply({ok:false,error:'World Chess: mode latihan terdeteksi, tetapi format DOM papan belum didukung.'});return;}
   reply({ok:true});return;
  }
  if(msg.action==='start'){
   stop();
   if(cvWorldGameRoute(location.href)&&!cvWorldSnapshot()){reply({ok:false,error:'World Chess: mode latihan atau papan belum terverifikasi.'});return;}
   if(cvLichessRoute(location.href)&&!cvLichessSnapshot()){reply({ok:false,error:'Lichess: papan catur belum ditemukan.'});return;}
   if(msg.autoMove){
    const nextMax=Number.isFinite(Number(msg.autoMove.maxDelay))?Math.max(0,Number(msg.autoMove.maxDelay)):5;
    const nextDyn=typeof msg.autoMove.dynamicTimer==='boolean'?msg.autoMove.dynamicTimer:true;
    const nextThr=Number.isFinite(Number(msg.autoMove.dynamicThreshold))?Math.max(5,Number(msg.autoMove.dynamicThreshold)):30;
    autoMove={enabled:!!msg.autoMove.enabled,maxDelay:nextMax,dynamicTimer:nextDyn,dynamicThreshold:nextThr};
   }
   sessionUrl=location.href;boundUrl=sessionUrl;sessionToken=msg.sessionToken;shortcuts=cvShortcutSettings(msg.shortcuts);repeatKey=shortcuts.voiceRepeatKey||'off';connection=true;startKeepAlivePort();timer=setInterval(tick,200);tick();
  }
  if(msg.action==='voice-busy'){
   voiceBusy=connection&&msg.busy===true;
   if(voiceBusy){repeatArmed=false;if(keyArmed?.action==='voiceRepeatKey')keyArmed=null;if(mouseArmed?.action==='voiceRepeatKey')mouseArmed=null;}
   reply({ok:true});return;
  }
  if(msg.action==='voice-check'){
   const snap=connection&&msg.sessionToken===sessionToken&&held===null&&(!cvWorldGameRoute(location.href)||(location.href===sessionUrl&&cvWorldPracticeUi()))?boardSnapshot():null;
   reply({ok:focusedPage()&&!voiceBusy&&!!snap&&snap.key===msg.key&&repeatPosition===msg.key&&repeatKey===msg.repeatKey&&repeatKey!=='off'});return;
  }
  if(msg.action==='repeat-now'){
   if(!connection||voiceBusy||held!==null||!repeatPosition||repeatKey!==msg.repeatKey||repeatKey==='off'){reply({ok:false});return;}
   const snap=boardSnapshot();
   if(!snap||snap.key!==repeatPosition){reply({ok:false});return;}
   safeSend({target:'cv-bg',action:'repeat-voice',key:snap.key,repeatKey:msg.repeatKey}).catch(()=>{});
   reply({ok:true});return;
  }
  if(msg.action==='paint'&&connection&&msg.sessionToken===sessionToken){
   const m=msg.message;
   if(m?.type==='marks'){reply({ok:true,painted:mark(m)===true});return;}
   if(m?.type==='clear'){clearPaintWatchdog();clear();}
   if(m?.type==='retry'){retry=true;tick();}
   if(m?.type==='practice-status'&&hudEligible()&&m.key===last&&autoMove.enabled&&!autoMoveJob&&lastAutoMoveKey!==last){autoMoveIssue=String(m.text||'').slice(0,180);}
  }
  reply({ok:true});
 });
 function focusedShortcutPage(){return document.visibilityState==='visible'&&document.hasFocus()&&!!cvShortcutSite(location.href);}
 function focusedPage(){return (!connection||location.href===boundUrl)&&document.visibilityState==='visible'&&document.hasFocus()&&cvCandidateUrl(location.href)&&(!cvWorldGameRoute(location.href)||cvWorldPracticeUi());}
 const editable=e=>{
  const el=e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
  if(!el)return false;
  if(el.matches('.keyboard-move input, input.mousetrap'))return false;
  return true;
 };
 function chooseAction(spec){
  if(!spec||spec==='off')return null;
  return Object.keys(shortcuts).find(k=>shortcuts[k]===spec&&(k==='connectKey'||k==='disconnectKey'||(connection&&!voiceBusy&&!!repeatPosition&&repeatKey===spec&&focusedPage())))||null;
 }
 function dispatchShortcut(action,spec){
  if(!focusedShortcutPage()||chooseAction(spec)!==action)return;
  if(action==='voiceRepeatKey'){
   if(held!==null)return;
   const snap=boardSnapshot();
   if(!snap||snap.key!==repeatPosition)return;
   safeSend({target:'cv-bg',action:'repeat-voice',key:snap.key,repeatKey:spec}).catch(()=>{});
  }else safeSend({target:'cv-bg',action:'shortcut',shortcutAction:action,spec}).catch(()=>{});
 }
 document.addEventListener('keydown',e=>{
  if(!focusedShortcutPage()||!e.isTrusted||editable(e)||e.isComposing){keyArmed=null;return;}
  if(e.repeat)return;
  const spec=cvShortcutEvent(e,'key'),action=chooseAction(spec);
  keyArmed=action?{action,spec,key:e.key.toLowerCase(),code:e.code}:null;
 },true);
 document.addEventListener('keyup',e=>{
  const armed=keyArmed;keyArmed=null;
  if(!armed||!e.isTrusted||editable(e))return;
  if(e.key.toLowerCase()!==armed.key&&(!armed.code||e.code!==armed.code))return;
  dispatchShortcut(armed.action,armed.spec);
 },true);
 document.addEventListener('pointerdown',e=>{
  mouseArmed=null;
  if(!focusedShortcutPage()||!e.isTrusted||editable(e)||e.pointerType!=='mouse')return;
  const spec=cvShortcutEvent(e,'mouse'),action=chooseAction(spec);
  if(action)mouseArmed={action,spec,x:e.clientX,y:e.clientY,button:e.button};
 },true);
 document.addEventListener('pointerup',e=>{
  const armed=mouseArmed;mouseArmed=null;
  if(!armed||!e.isTrusted||editable(e)||e.button!==armed.button||Math.hypot(e.clientX-armed.x,e.clientY-armed.y)>5)return;
  dispatchShortcut(armed.action,armed.spec);
 },true);
 document.addEventListener('pointercancel',()=>{mouseArmed=null;},true);
 document.addEventListener('wheel',e=>{
  if(!focusedShortcutPage()||!e.isTrusted||editable(e))return;
  const spec=cvShortcutEvent(e,'wheel'),action=chooseAction(spec),now=Date.now(),previous=lastWheel;lastWheel=now;
  if(action&&now-previous>350)dispatchShortcut(action,spec);
 },{capture:true,passive:true});
 window.addEventListener('blur',()=>{keyArmed=mouseArmed=null;repeatArmed=false;});
 async function loadShortcuts(){
  try{
   const r=await safeSend({target:'cv-bg',action:'shortcut-config'});
   if(r?.ok&&r.shortcuts){shortcuts=cvShortcutSettings(r.shortcuts);repeatKey=shortcuts.voiceRepeatKey||'off';}
  }catch{}
 }
 window.addEventListener('focus',loadShortcuts);
 window.addEventListener('pageshow',()=>{stable=last=lastHistoryKey='';count=0;invalidSince=0;loadShortcuts();if(connection){retry=true;tick();}});
 window.addEventListener('popstate',()=>{stable=last=lastHistoryKey='';count=0;invalidSince=0;});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){loadShortcuts();if(connection){retry=true;tick();}}});
 loadShortcuts();
 const hudEligible=()=>cvCandidateUrl(location.href)&&(!cvWorldGameRoute(location.href)||cvWorldPracticeUi());
 globalThis.cvMountMobileHud?.({
  eligible:hudEligible,
  state:()=>({connected:connection&&boundUrl===location.href,automatic:autoMove.enabled,issue:sessionIssue||(autoMove.enabled?autoMoveIssue:''),phase:!autoMove.enabled?'':autoMoveJob?'Menunggu konfirmasi langkah':autoMoveTimer!==null?'Menunggu jadwal langkah':''}),
  action:kind=>safeSend({target:'cv-bg',action:'hud-control',kind,enabled:kind==='connect'?!connection:!autoMove.enabled})
 });
 window.addEventListener('pagehide',stop);
})();