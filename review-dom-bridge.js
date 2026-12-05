'use strict';
(()=>{
 const isAndroid=/Android/i.test(navigator.userAgent||'');
 if(!isAndroid)document.getElementById('cv-mobile-hud')?.remove();
 if(!cvShortcutSite(location.href)||globalThis.cvReviewBridgeReady)return;
 globalThis.cvReviewBridgeReady=true;
 let connection=false,overlay=null,timer=null,stable='',count=0,last='',lastHistoryKey='',committed=null,held=null,invalidSince=0,retry=false,sessionUrl='',repeatKey='off',repeatArmed=false,repeatPosition='',voiceBusy=false,boundUrl='',shortcuts=cvShortcutSettings({}),keyArmed=null,mouseArmed=null,lastWheel=0,eventGeneration=0,sessionToken='',autoMove={enabled:false,maxDelay:5,dynamicTimer:true,dynamicThreshold:30},lastAutoMoveKey='',autoMoveTimer=null,pendingAutoArrow=null,trustedMoving=false,keepAlivePort=null,keepAliveTimer=null,paintWatchdog=null,recoveringNow=false,cachedMoveHistory=[];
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
  if(recoveringNow){recoveringNow=false;syncMobileHud();}
 }
 function armPaintWatchdog(){
  clearPaintWatchdog();
  paintWatchdog=setTimeout(()=>{
   paintWatchdog=null;
   if(!connection||held!==null)return;
   recoveringNow=true;
   syncMobileHud();
   safeSend({target:'cv-bg',action:'watchdog-recover'}).catch(()=>{});
   setTimeout(()=>{
    if(connection){
     recoveringNow=false;
     syncMobileHud();
     retry=true;
     tick();
    }
   },1400);
  },4500);
 }
 const emit=event=>{
  const generation=eventGeneration,token=sessionToken;
  if(event?.type==='position')armPaintWatchdog();
  return safeSend({target:'cv-bg',action:'event',event,sessionToken:token}).then(r=>{
   if(generation===eventGeneration&&connection&&r?.ok===false&&!r?.error)stop(true);
  }).catch(()=>{
   if(generation===eventGeneration&&connection)stop();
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
 let hudMinimized=false,hudSide='right';
 try{
  hudMinimized=localStorage.getItem('cv_hud_min')==='1';
  if(localStorage.getItem('cv_hud_side')==='left')hudSide='left';
 }catch{}
 function saveHudPrefs(){
  try{
   localStorage.setItem('cv_hud_min',hudMinimized?'1':'0');
   localStorage.setItem('cv_hud_side',hudSide);
  }catch{}
 }
 function makeHudSvg(kind){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('width','14');
  svg.setAttribute('height','14');
  svg.style.display='block';
  svg.style.pointerEvents='none';
  const p=document.createElementNS(ns,'path');
  p.setAttribute('fill','currentColor');
  if(kind==='play')p.setAttribute('d','M8 5v14l11-7z');
  else if(kind==='stop')p.setAttribute('d','M6 6h12v12H6z');
  else if(kind==='recover')p.setAttribute('d','M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 7.75 10h-2.1A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z');
  else if(kind==='auto')p.setAttribute('d','M13 2L4 14h7l-1 8 9-12h-7l1-8z');
  svg.append(p);
  return svg;
 }
 function setHudIcon(btn,kind){
  if(btn.dataset.cvIcon===kind)return;
  btn.dataset.cvIcon=kind;
  btn.replaceChildren(makeHudSvg(kind));
 }
 function syncMobileHud(){
  const root=document.getElementById('cv-mobile-hud');
  if(!root)return;
  const grip=root.querySelector('[data-cv-hud="grip"]');
  const connBtn=root.querySelector('[data-cv-hud="connect"]');
  const autoBtn=root.querySelector('[data-cv-hud="auto"]');
  const minBtn=root.querySelector('[data-cv-hud="min"]');
  const expBtn=root.querySelector('[data-cv-hud="expand"]');
  const dot=root.querySelector('[data-cv-hud="dot"]');
  if(connBtn){
   const iconKind=connection?(recoveringNow?'recover':'stop'):'play';
   setHudIcon(connBtn,iconKind);
   connBtn.title=connection?(recoveringNow?'Memulihkan...':'Stop'):'Connect';
   connBtn.style.background=connection?(recoveringNow?'#d97706':'#b94646'):'#28a745';
  }
  if(autoBtn){
   setHudIcon(autoBtn,'auto');
   autoBtn.title=autoMove.enabled?'Auto Move: ON':'Auto Move: OFF';
   autoBtn.style.background=autoMove.enabled?'#168e9c':'#3a424a';
   autoBtn.style.opacity=autoMove.enabled?'1':'0.75';
   autoBtn.style.boxShadow=autoMove.enabled?'0 0 0 1.5px rgba(255,255,255,0.45)':'none';
  }
  if(dot){
   dot.style.background=connection?(recoveringNow?'#d97706':'#28a745'):'#8b949e';
   dot.style.boxShadow=autoMove.enabled?'0 0 0 2px #168e9c':'none';
  }
  if(hudMinimized){
   if(grip)grip.style.display='none';
   if(connBtn)connBtn.style.display='none';
   if(autoBtn)autoBtn.style.display='none';
   if(minBtn)minBtn.style.display='none';
   if(expBtn)expBtn.style.display='flex';
   root.style.padding='4px';
   root.style.gap='0';
   if(hudSide==='left'){
    root.style.left='0px';
    root.style.right='auto';
    root.style.borderRadius='0 999px 999px 0';
   }else{
    root.style.right='0px';
    root.style.left='auto';
    root.style.borderRadius='999px 0 0 999px';
   }
  }else{
   if(grip)grip.style.display='inline-block';
   if(connBtn)connBtn.style.display='inline-flex';
   if(autoBtn)autoBtn.style.display='inline-flex';
   if(minBtn)minBtn.style.display='inline-flex';
   if(expBtn)expBtn.style.display='none';
   root.style.padding='5px 7px';
   root.style.gap='5px';
   root.style.borderRadius='999px';
   if(hudSide==='left'){
    root.style.left='10px';
    root.style.right='auto';
   }else{
    root.style.right='10px';
    root.style.left='auto';
   }
   requestAnimationFrame(()=>{
    const r=root.getBoundingClientRect();
    if(r.bottom>window.innerHeight-8){
     root.style.top=Math.max(8,window.innerHeight-r.height-12)+'px';
     root.style.bottom='auto';
    }
   });
  }
 }
 function ensureMobileHud(){
  if(!isAndroid)return;
  if(document.getElementById('cv-mobile-hud'))return;
  const hud=document.createElement('div');
  hud.id='cv-mobile-hud';
  Object.assign(hud.style,{position:'fixed',right:'10px',bottom:'64px',zIndex:'2147483646',display:'flex',alignItems:'center',gap:'5px',padding:'5px 7px',borderRadius:'999px',background:'rgba(20,24,28,0.92)',border:'1px solid rgba(255,255,255,0.2)',boxShadow:'0 4px 14px rgba(0,0,0,0.45)',fontFamily:'system-ui,sans-serif',fontSize:'12px',color:'#fff',touchAction:'none',userSelect:'none'});
  const grip=document.createElement('span');
  grip.dataset.cvHud='grip';
  grip.textContent='⋮⋮';
  Object.assign(grip.style,{padding:'2px 3px',opacity:'0.7',cursor:'grab',fontWeight:'bold'});
  const connBtn=document.createElement('button');
  connBtn.type='button';
  connBtn.dataset.cvHud='connect';
  Object.assign(connBtn.style,{border:'none',borderRadius:'50%',width:'28px',height:'28px',display:'inline-flex',alignItems:'center',justifyContent:'center',padding:'0',color:'#fff',background:'#28a745',cursor:'pointer'});
  setHudIcon(connBtn,'play');
  const autoBtn=document.createElement('button');
  autoBtn.type='button';
  autoBtn.dataset.cvHud='auto';
  Object.assign(autoBtn.style,{border:'none',borderRadius:'50%',width:'28px',height:'28px',display:'inline-flex',alignItems:'center',justifyContent:'center',padding:'0',color:'#fff',background:'#3a424a',cursor:'pointer'});
  setHudIcon(autoBtn,'auto');
  const minBtn=document.createElement('button');
  minBtn.type='button';
  minBtn.dataset.cvHud='min';
  minBtn.textContent='−';
  minBtn.title='Perkecil ke tepi layar';
  Object.assign(minBtn.style,{border:'none',borderRadius:'50%',width:'24px',height:'24px',display:'inline-flex',alignItems:'center',justifyContent:'center',padding:'0',color:'#fff',background:'rgba(255,255,255,0.14)',fontWeight:'bold',fontSize:'14px',cursor:'pointer'});
  const expBtn=document.createElement('button');
  expBtn.type='button';
  expBtn.dataset.cvHud='expand';
  expBtn.title='Perbesar kontrol';
  Object.assign(expBtn.style,{border:'none',borderRadius:'999px',padding:'5px 8px',display:'none',alignItems:'center',gap:'5px',color:'#fff',background:'transparent',fontWeight:'700',fontSize:'12px',cursor:'pointer'});
  const dot=document.createElement('span');
  dot.dataset.cvHud='dot';
  Object.assign(dot.style,{width:'9px',height:'9px',borderRadius:'50%',background:'#8b949e',display:'inline-block'});
  const expIcon=document.createElement('span');
  expIcon.textContent='⤢';
  expBtn.append(dot,expIcon);
  connBtn.addEventListener('click',e=>{
   e.stopPropagation();
   safeSend({target:'cv-bg',action:connection?'hud-stop':'hud-connect'}).then(r=>{
    if(r?.error)alert(r.error);
    syncMobileHud();
   }).catch(()=>{});
  });
  autoBtn.addEventListener('click',e=>{
   e.stopPropagation();
   safeSend({target:'cv-bg',action:'hud-toggle-auto'}).then(r=>{
    if(r?.ok&&r.autoMove)autoMove={...autoMove,...r.autoMove};
    syncMobileHud();
   }).catch(()=>{});
  });
  minBtn.addEventListener('click',e=>{
   e.stopPropagation();
   const r=hud.getBoundingClientRect();
   hudSide=(r.left+r.width/2)<(window.innerWidth/2)?'left':'right';
   hudMinimized=true;
   saveHudPrefs();
   syncMobileHud();
  });
  let drag=null;
  grip.addEventListener('pointerdown',e=>{
   const r=hud.getBoundingClientRect();
   drag={dx:e.clientX-r.left,dy:e.clientY-r.top};
   grip.setPointerCapture?.(e.pointerId);
  });
  grip.addEventListener('pointermove',e=>{
   if(!drag)return;
   const x=Math.max(4,Math.min(window.innerWidth-hud.offsetWidth-4,e.clientX-drag.dx));
   const y=Math.max(4,Math.min(window.innerHeight-hud.offsetHeight-4,e.clientY-drag.dy));
   hud.style.left=x+'px';
   hud.style.top=y+'px';
   hud.style.right='auto';
   hud.style.bottom='auto';
  });
  const endDrag=()=>{
   if(!drag)return;
   drag=null;
   const r=hud.getBoundingClientRect();
   hudSide=(r.left+r.width/2)<(window.innerWidth/2)?'left':'right';
   saveHudPrefs();
  };
  grip.addEventListener('pointerup',endDrag);
  grip.addEventListener('pointercancel',endDrag);
  let miniDrag=null;
  expBtn.addEventListener('pointerdown',e=>{
   const r=hud.getBoundingClientRect();
   miniDrag={startX:e.clientX,startY:e.clientY,dx:e.clientX-r.left,dy:e.clientY-r.top,moved:false};
   expBtn.setPointerCapture?.(e.pointerId);
  });
  expBtn.addEventListener('pointermove',e=>{
   if(!miniDrag)return;
   if(Math.hypot(e.clientX-miniDrag.startX,e.clientY-miniDrag.startY)>6)miniDrag.moved=true;
   if(!miniDrag.moved)return;
   const x=Math.max(0,Math.min(window.innerWidth-hud.offsetWidth,e.clientX-miniDrag.dx));
   const y=Math.max(8,Math.min(window.innerHeight-hud.offsetHeight-8,e.clientY-miniDrag.dy));
   hud.style.left=x+'px';
   hud.style.top=y+'px';
   hud.style.right='auto';
   hud.style.bottom='auto';
   hud.style.borderRadius='999px';
  });
  const endMiniDrag=()=>{
   if(!miniDrag)return;
   const wasMoved=miniDrag.moved;
   miniDrag=null;
   if(!wasMoved){
    hudMinimized=false;
    saveHudPrefs();
    syncMobileHud();
    return;
   }
   const r=hud.getBoundingClientRect();
   hudSide=(r.left+r.width/2)<(window.innerWidth/2)?'left':'right';
   saveHudPrefs();
   syncMobileHud();
  };
  expBtn.addEventListener('pointerup',endMiniDrag);
  expBtn.addEventListener('pointercancel',()=>{miniDrag=null;syncMobileHud();});
  hud.append(grip,connBtn,autoBtn,minBtn,expBtn);
  (document.body||document.documentElement).append(hud);
  syncMobileHud();
  window.addEventListener('resize',syncMobileHud);
  safeSend({target:'cv-bg',action:'hud-state'}).then(r=>{
   if(r?.ok){
    if(r.autoMove)autoMove={...autoMove,...r.autoMove};
    syncMobileHud();
   }
  }).catch(()=>{});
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
 function clickPromotionTarget(el,fallbackX,fallbackY){
  const r=el?.getBoundingClientRect?.();
  const x=(r&&r.width>0)?r.left+r.width/2:fallbackX;
  const y=(r&&r.height>0)?r.top+r.height/2:fallbackY;
  const target=el||deepElementFromPoint(x,y);
  if(!target)return;
  sendPtr(target,'pointerdown',x,y,1);
  sendMouse(target,'mousedown',x,y,1);
  sendPtr(target,'pointerup',x,y,0);
  sendMouse(target,'mouseup',x,y,0);
  sendMouse(target,'click',x,y,0);
  try{target.click?.();}catch{}
 }
 function resolvePromotionToQueen(key,fromSquare,pawnPiece,moveColor,toX,toY,done){
  let attempts=0;
  const step=()=>{
   const cur=boardSnapshot();
   if(cur&&cur.key!==key&&pieceAtSquare(cur.placement,fromSquare)!==pawnPiece){
    done();
    return;
   }
   const promoEl=findPromotionElement(moveColor,toX,toY);
   clickPromotionTarget(promoEl,toX,toY);
   if(++attempts<6){
    setTimeout(step,90);
    return;
   }
   done();
  };
  setTimeout(step,50);
 }
 function executeLichessMove(cur,key,fromCoord,toCoord,fromSquare,toSquare,piece,isPromotion,moveColor){
  const kbInput=Array.from(document.querySelectorAll('.keyboard-move input, input.mousetrap, input[placeholder*="move" i], input[placeholder*="gerakan" i]')).find(el=>{
   const r=el.getBoundingClientRect();
   return r.width>0&&r.height>0&&!el.disabled;
  });
  if(kbInput){
   const uci=fromSquare+toSquare+(isPromotion?'q':'');
   const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;
   kbInput.focus();
   if(setter)setter.call(kbInput,uci);
   else kbInput.value=uci;
   kbInput.dispatchEvent(new Event('input',{bubbles:true}));
   kbInput.dispatchEvent(new Event('change',{bubbles:true}));
   kbInput.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));
   kbInput.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true}));
   try{kbInput.blur();}catch{}
   return;
  }
  const rect=cur.board.getBoundingClientRect();
  const fromX=rect.left+(fromCoord[0]+0.5)*(rect.width/8);
  const fromY=rect.top+(fromCoord[1]+0.5)*(rect.height/8);
  const toX=rect.left+(toCoord[0]+0.5)*(rect.width/8);
  const toY=rect.top+(toCoord[1]+0.5)*(rect.height/8);
  trustedMoving=true;
  const cFrom=deepElementFromPoint(fromX,fromY)||cur.board;
  sendPtr(cFrom,'pointerdown',fromX,fromY,1);
  sendMouse(cFrom,'mousedown',fromX,fromY,1);
  sendPtr(cFrom,'pointerup',fromX,fromY,0);
  sendMouse(cFrom,'mouseup',fromX,fromY,0);
  sendMouse(cFrom,'click',fromX,fromY,0);
  setTimeout(()=>{
   const cTo=deepElementFromPoint(toX,toY)||cur.board;
   sendPtr(cTo,'pointerdown',toX,toY,1);
   sendMouse(cTo,'mousedown',toX,toY,1);
   sendPtr(cTo,'pointerup',toX,toY,0);
   sendMouse(cTo,'mouseup',toX,toY,0);
   sendMouse(cTo,'click',toX,toY,0);
   if(isPromotion){
    resolvePromotionToQueen(key,fromSquare,piece,moveColor,toX,toY,()=>{trustedMoving=false;held=null;});
   }else{
    setTimeout(()=>{trustedMoving=false;held=null;},60);
   }
  },65);
 }
 function executeBoardMove(cur,key,fromCoord,toCoord,fromSquare,toSquare,piece,isPromotion,moveColor){
  if(cvLichessRoute(location.href)){
   executeLichessMove(cur,key,fromCoord,toCoord,fromSquare,toSquare,piece,isPromotion,moveColor);
   return;
  }
  const rect=cur.board.getBoundingClientRect();
  const fromX=rect.left+(fromCoord[0]+0.5)*(rect.width/8);
  const fromY=rect.top+(fromCoord[1]+0.5)*(rect.height/8);
  const toX=rect.left+(toCoord[0]+0.5)*(rect.width/8);
  const toY=rect.top+(toCoord[1]+0.5)*(rect.height/8);
  const finish=()=>{
   trustedMoving=false;
   held=null;
  };
  if(isPromotion){
   trustedMoving=true;
   const pFrom=deepElementFromPoint(fromX,fromY)||cur.board;
   sendPtr(pFrom,'pointerdown',fromX,fromY,1);
   sendMouse(pFrom,'mousedown',fromX,fromY,1);
   setTimeout(()=>{
    const midX=(fromX+toX)/2,midY=(fromY+toY)/2;
    sendPtr(document,'pointermove',midX,midY,1);
    sendMouse(document,'mousemove',midX,midY,1);
    const pTo=deepElementFromPoint(toX,toY)||cur.board;
    sendPtr(pTo,'pointermove',toX,toY,1);
    sendMouse(pTo,'mousemove',toX,toY,1);
    setTimeout(()=>{
     const pDrop=deepElementFromPoint(toX,toY)||cur.board;
     sendPtr(pDrop,'pointerup',toX,toY,0);
     sendMouse(pDrop,'mouseup',toX,toY,0);
     resolvePromotionToQueen(key,fromSquare,piece,moveColor,toX,toY,finish);
    },35);
   },35);
   return;
  }
  const runClickFallback=()=>{
   const s3=boardSnapshot();
   if(!s3||s3.key!==key||pieceAtSquare(s3.placement,fromSquare)!==piece){finish();return;}
   const cFrom=deepElementFromPoint(fromX,fromY)||s3.board;
   sendPtr(cFrom,'pointerdown',fromX,fromY,1);
   sendPtr(cFrom,'pointerup',fromX,fromY,0);
   sendMouse(cFrom,'click',fromX,fromY,0);
   setTimeout(()=>{
    const cTo=deepElementFromPoint(toX,toY)||s3.board;
    sendPtr(cTo,'pointerdown',toX,toY,1);
    sendPtr(cTo,'pointerup',toX,toY,0);
    sendMouse(cTo,'click',toX,toY,0);
    setTimeout(finish,60);
   },55);
  };
  const runMouseDragFallback=()=>{
   const s2=boardSnapshot();
   if(!s2||s2.key!==key||pieceAtSquare(s2.placement,fromSquare)!==piece){finish();return;}
   const mFrom=deepElementFromPoint(fromX,fromY)||s2.board;
   sendMouse(mFrom,'mousedown',fromX,fromY,1);
   setTimeout(()=>{
    sendMouse(document,'mousemove',(fromX+toX)/2,(fromY+toY)/2,1);
    const mTo=deepElementFromPoint(toX,toY)||s2.board;
    sendMouse(mTo,'mousemove',toX,toY,1);
    setTimeout(()=>{
     const mDrop=deepElementFromPoint(toX,toY)||s2.board;
     sendMouse(mDrop,'mouseup',toX,toY,0);
     setTimeout(runClickFallback,90);
    },30);
   },30);
  };
  trustedMoving=true;
  const pFrom=deepElementFromPoint(fromX,fromY)||cur.board;
  sendPtr(pFrom,'pointerdown',fromX,fromY,1);
  setTimeout(()=>{
   sendPtr(document,'pointermove',(fromX+toX)/2,(fromY+toY)/2,1);
   const pTo=deepElementFromPoint(toX,toY)||cur.board;
   sendPtr(pTo,'pointermove',toX,toY,1);
   setTimeout(()=>{
    const pDrop=deepElementFromPoint(toX,toY)||cur.board;
    sendPtr(pDrop,'pointerup',toX,toY,0);
    setTimeout(runMouseDragFallback,90);
   },30);
  },30);
 }
 function getEffectiveAutoMoveDelayMs(){
  const baseMaxSec=Math.max(0,Number(autoMove.maxDelay)||0);
  let effectiveMaxSec=baseMaxSec;
  if(autoMove.dynamicTimer){
   const clockSec=readBottomClockSeconds();
   const thr=Math.max(5,Number(autoMove.dynamicThreshold)||30);
   if(clockSec!==null){
    if(clockSec<=thr)effectiveMaxSec=0;
    else if(clockSec<=thr*2)effectiveMaxSec=Math.min(baseMaxSec,2);
   }
  }
  if(effectiveMaxSec<=0)return 60;
  const maxMs=effectiveMaxSec*1000;
  const minMs=Math.min(350,Math.floor(maxMs*0.15));
  return Math.floor(minMs+Math.random()*(maxMs-minMs));
 }
 function scheduleAutoMove(snap,arrow,key){
  if(!autoMove.enabled||!arrow?.from||!arrow?.to)return;
  if(lastAutoMoveKey===key){
   if(autoMoveTimer!==null)pendingAutoArrow=arrow;
   return;
  }
  const piece=pieceAtSquare(snap.placement,arrow.from);
  if(!piece)return;
  const moveColor=piece===piece.toUpperCase()?'w':'b';
  if(!isBottomSideMove(moveColor,snap.orientation))return;
  lastAutoMoveKey=key;
  pendingAutoArrow=arrow;
  if(autoMoveTimer!==null)clearTimeout(autoMoveTimer);
  const delayMs=getEffectiveAutoMoveDelayMs();
  autoMoveTimer=setTimeout(()=>{
   autoMoveTimer=null;
   const moveArrow=pendingAutoArrow||arrow;
   pendingAutoArrow=null;
   if(!connection||!autoMove.enabled||held!==null||!moveArrow?.from||!moveArrow?.to)return;
   const cur=boardSnapshot();
   if(!cur||!cur.board.isConnected||cur.key!==key)return;
   const xy=s=>{if(!/^[a-h][1-8]$/.test(s))return null;const x=s.charCodeAt(0)-97,y=8-Number(s[1]);return cur.orientation===1?[x,y]:[7-x,7-y];};
   const fromCoord=xy(moveArrow.from),toCoord=xy(moveArrow.to);
   if(!fromCoord||!toCoord)return;
   const isPromotion=(piece==='P'&&moveArrow.to[1]==='8')||(piece==='p'&&moveArrow.to[1]==='1');
   executeBoardMove(cur,key,fromCoord,toCoord,moveArrow.from,moveArrow.to,piece,isPromotion,moveColor);
  },delayMs);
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
  return ordered.every(([n],i)=>n===i)?ordered.map(([,v])=>v):null;
 }
 function chessHistoryToken(node){
  const main=node.querySelector('.node-highlight-content')||node;
  const clone=main.cloneNode(true);
  const fig=main.querySelector('[data-figurine]');
  const piece=fig?(fig.getAttribute('data-figurine')||'').toUpperCase():'';
  if(fig&&!/^[KQRBNP]$/.test(piece))return null;
  clone.querySelectorAll('[data-figurine],.icon-font-chess,.annotation-icon,.timestamp,[class*="timestamp"],[class*="clock"],[class*="number"]').forEach(e=>e.remove());
  let raw=normalizeSanFigurines(clone.textContent.trim()).replace(/^\d+\.(?:\.\.)?\s*/,'');
  if(piece&&piece!=='P'){
   if(raw.includes('='))raw=raw.replace(/=(?![KQRBN])/i,'='+piece);
   else if(/^[a-h](?:x[a-h])?[18][+#]?$/.test(raw))raw=raw.replace(/^([a-h](?:x[a-h])?[18])([+#]?)$/,'$1='+piece+'$2');
   else if(!/^[KQRBN]/.test(raw))raw=piece+raw;
  }
  return cvDomSanToken(raw);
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
  const notation=node.querySelector('[data-component="GameNotationMoveNotation"]');
  if(!notation)return null;
  let raw=normalizeSanFigurines(notation.textContent.trim());
  if(!raw)return null;
  if(/^O-O/.test(raw)||/^[KQRBN]/.test(raw))return cvDomSanToken(raw);
  const svgPiece=worldPieceFromSvg(node);
  const promoMatch=raw.match(/^([a-h](?:x[a-h])?[18])(?:=([KQRBN]?))?([+#]?)$/);
  if(promoMatch){
   let promo=promoMatch[2]||((svgPiece&&svgPiece!=='P'&&svgPiece!=='~')?svgPiece:'');
   if(!promo){
    const snap=cvWorldSnapshot();
    const sq=promoMatch[1].slice(-2);
    const onBoard=snap?pieceAtSquare(snap.placement,sq)?.toUpperCase():null;
    promo=(onBoard&&['Q','R','B','N'].includes(onBoard))?onBoard:'Q';
   }
   return cvDomSanToken(promoMatch[1]+'='+promo+promoMatch[3]);
  }
  const value=cvDomSanToken(raw);
  if(!value)return null;
  if(!svgPiece||svgPiece==='P')return value;
  return svgPiece+value;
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
   if(!tokens?.length||result.length>=8)return;
   if(tokens.length>=cachedMoveHistory.length)cachedMoveHistory=[...tokens];
   const key=tokens.join(' ');
   if(!seen.has(key)){seen.add(key);result.push(tokens);}
  }
  if(cvWorldGameRoute(location.href)){
   if(!cvWorldPracticeUi())return [];
   for(const root of deepQueryAll('[data-component="GameNotationTable"],[data-component="GameNotationHorizontal"],[data-component="GameNotationVertical"],[data-component="GameNotation"]')){
    if(!root.getClientRects().length)continue;
    const nodes=Array.from(root.querySelectorAll('button[id^="move_"]')).filter(n=>n.querySelector('[data-component="GameNotationMoveNotation"]'));
    const rows=indexedHistory(nodes,n=>Number(/^move_(\d+)_/.exec(n.id)?.[1]??NaN),worldHistoryToken);
    if(!rows)continue;
    const selected=rows.findIndex(x=>x.node.getAttribute('aria-current')==='true'||x.node.getAttribute('aria-pressed')==='true'||/(?:active|selected|current)/i.test(x.node.className));
    if(selected>=0&&selected<rows.length-1)add(rows.slice(0,selected+1).map(x=>x.token));
    add(rows.map(x=>x.token));
   }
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
   const nodes=deepQueryAll('.main-line-ply[data-node],[data-node]',root);
   const rows=indexedHistory(nodes,n=>Number(/^(?:0-)?(\d+)$/.exec(n.getAttribute('data-node'))?.[1]??NaN),chessHistoryToken);
   if(rows){
    const selected=rows.findIndex(x=>x.node.querySelector('.node-highlight-content.selected')||x.node.classList.contains('selected'));
    if(selected>=0)add(rows.slice(0,selected+1).map(x=>x.token));
    add(rows.map(x=>x.token));
   }else if(nodes.length&&nodes.length<=600){
    const fallbackRows=nodes.map(n=>({node:n,token:chessHistoryToken(n)})).filter(x=>x.token);
    if(fallbackRows.length){
     const selected=fallbackRows.findIndex(x=>x.node.querySelector('.node-highlight-content.selected')||x.node.classList.contains('selected'));
     if(selected>=0)add(fallbackRows.slice(0,selected+1).map(x=>x.token));
     add(fallbackRows.map(x=>x.token));
    }
   }
  }
  if(!result.length)for(const tokens of legacyHistories())add(tokens);
  if(!result.length&&cachedMoveHistory.length)add(cachedMoveHistory);
  return result;
 }
 function legacyHistories(){
  const result=[],seen=new Set();
  const roots=deepQueryAll('wc-simple-move-list,wc-vertical-move-list,wc-horizontal-move-list,wc-move-list,.move-list,.vertical-move-list,.simple-move-list,.horizontal-move-list,[data-component="GameLayoutMobileNotation"],[data-component="GameLayoutDesktopNotation"]');
  function token(node){
   const explicit=node.getAttribute('data-san')||node.getAttribute('data-move-san');
   if(explicit)return cvDomSanToken(normalizeSanFigurines(explicit));
   let value=normalizeSanFigurines(node.textContent.trim()).replace(/^\d+\.(?:\.\.)?\s*/,'');
   const figurine=node.querySelector('[data-figurine], [data-piece], .figurine');
   if(figurine){
    const a=figurine.getAttribute('data-figurine')||figurine.getAttribute('data-piece')||figurine.getAttribute('aria-label')||'';
    const name={knight:'N',bishop:'B',rook:'R',queen:'Q',king:'K',pawn:''};
    const piece=/^[wb]?[kqrbn]$/i.test(a)?a.slice(-1).toUpperCase():name[a.toLowerCase()]||'';
    if(piece){
     if(value.includes('='))value=value.replace(/=(?![KQRBN])/i,'='+piece);
     else if(/^[a-h](?:x[a-h])?[18][+#]?$/.test(value))value=value.replace(/^([a-h](?:x[a-h])?[18])([+#]?)$/,'$1='+piece+'$2');
     else if(!/^[KQRBN]/.test(value))value=piece+value;
    }
   }
   return cvDomSanToken(value);
  }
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
  eventGeneration++;sessionToken='';trustedMoving=false;
  clearPaintWatchdog();
  stopKeepAlivePort();
  if(autoMoveTimer!==null)clearTimeout(autoMoveTimer);
  autoMoveTimer=null;pendingAutoArrow=null;lastAutoMoveKey='';
  clear();stopFallbackSpeech();
  if(timer!==null)clearInterval(timer);
  timer=null;connection=false;stable=last=lastHistoryKey='';count=0;committed=null;held=null;invalidSince=0;retry=false;sessionUrl='';voiceBusy=false;repeatArmed=false;keyArmed=mouseArmed=null;
  if(retain!==true){boundUrl='';cachedMoveHistory=[];}
  syncMobileHud();
  if(chrome.runtime?.id)loadShortcuts();
 }
 document.addEventListener('pointerdown',e=>{
  if(e.target?.closest?.('#cv-mobile-hud'))return;
  if(connection&&!trustedMoving&&e.isPrimary&&e.isTrusted&&e.target.closest?.('wc-chess-board .piece,div.cg-board,cg-board'))held=e.pointerId;
 },true);
 const release=e=>{if(held===e.pointerId){held=null;stable='';count=0;}};
 document.addEventListener('pointerup',release,true);document.addEventListener('pointercancel',release,true);
 window.addEventListener('blur',()=>{held=null;stable='';count=0;});
 function tick(){
  if(!connection)return;
  if(!chrome.runtime?.id){stop();return;}
  if(location.href!==boundUrl||!cvCandidateUrl(location.href)||(sessionUrl&&cvWorldGameRoute(sessionUrl)&&(location.href!==sessionUrl||!cvWorldPracticeUi()))){emit({type:'practice-ended'});stop();return;}
  if(held!==null)return;
  const snap=boardSnapshot();
  if(!snap){
   stable='';count=0;
   if(!invalidSince)invalidSince=Date.now();
   if(Date.now()-invalidSince>1200&&last){clear();committed=null;last=lastHistoryKey='';emit({type:'unavailable'});}
   return;
  }
  invalidSince=0;
  if(snap.key!==stable){stable=snap.key;count=1;return;}
  if(++count<2)return;
  const currentHistories=snap.mode==='computer'?histories():[];
  const histKey=currentHistories.map(h=>h.join(' ')).join('|');
  if(last===snap.key&&lastHistoryKey===histKey&&!retry)return;
  retry=false;
  if(last!==snap.key){clear();if(autoMoveTimer!==null){clearTimeout(autoMoveTimer);autoMoveTimer=null;pendingAutoArrow=null;}}
  last=snap.key;lastHistoryKey=histKey;committed=snap;
  emit({type:'position',placement:snap.placement,orientation:snap.orientation,key:snap.key,mode:snap.mode,histories:currentHistories,clockSeconds:readBottomClockSeconds()});
 }
 function mark(message){
  clearPaintWatchdog();
  if(sessionUrl&&cvWorldGameRoute(sessionUrl)&&(location.href!==sessionUrl||!cvWorldPracticeUi())){emit({type:'practice-ended'});stop();return;}
  const snap=held!==null?committed:boardSnapshot();
  if(!snap||!snap.board.isConnected||snap.key!==message.key)return;
  clear();
  const layer=document.createElement('div');
  layer.setAttribute('data-cv-review-overlay','');Object.assign(layer.style,{position:'absolute',inset:'0',zIndex:'5',pointerEvents:'none'});
  const xy=s=>{if(!/^[a-h][1-8]$/.test(s))return null;const x=s.charCodeAt(0)-97,y=8-Number(s[1]);return snap.orientation===1?[x,y]:[7-x,7-y];};
  const colors={target:'#e55046',source:'#41a5e7',best:'#2fc9a5','capture-source':'#2fc96b','capture-target':'#ff9a32'};
  for(const item of Array.isArray(message.marks)?message.marks.slice(0,24):[]){
   const p=xy(item.square);if(!p||!colors[item.kind])continue;
   const el=document.createElement('div');el.dataset.cvMark=item.kind;el.dataset.cvSquare=item.square;const capture=item.kind.startsWith('capture-');Object.assign(el.style,{position:'absolute',left:p[0]*12.5+'%',top:p[1]*12.5+'%',width:'12.5%',height:'12.5%',boxSizing:'border-box',border:(capture?'5px dashed ':'3px solid ')+colors[item.kind],background:colors[item.kind]+'30'});layer.append(el);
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
  if(autoMove.enabled&&a?.from&&a?.to)scheduleAutoMove(snap,a,message.key);
  return true;
 }
 chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(msg?.target!=='cv-board'||sender.id!==chrome.runtime.id)return;
  if(msg.action==='speak-fallback'){speakFallbackIndonesian(msg.phrase);reply({ok:true});return;}
  if(msg.action==='stop-speak'){stopFallbackSpeech();reply({ok:true});return;}
  if(msg.action==='stop'){stop(msg.retain===true);reply({ok:true});return;}
  if(msg.action==='shortcuts'){const next=cvShortcutSettings(msg.shortcuts);if(JSON.stringify(next)!==JSON.stringify(shortcuts)){shortcuts=next;repeatKey=shortcuts.voiceRepeatKey||'off';keyArmed=mouseArmed=null;}reply({ok:true});return;}
  if(msg.action==='shortcut-check'){reply({ok:focusedShortcutPage()&&shortcuts[msg.shortcutAction]===msg.spec&&['connectKey','disconnectKey'].includes(msg.shortcutAction)});return;}
  if(!cvCandidateUrl(location.href)){stop();reply({ok:false});return;}
  if(msg.action==='local-auto'){
   if(msg.subAction==='set'){
    const nextMax=Number.isFinite(Number(msg.maxDelay))?Math.max(0,Number(msg.maxDelay)):autoMove.maxDelay;
    const nextDyn=typeof msg.dynamicTimer==='boolean'?msg.dynamicTimer:autoMove.dynamicTimer;
    const nextThr=Number.isFinite(Number(msg.dynamicThreshold))?Math.max(5,Number(msg.dynamicThreshold)):autoMove.dynamicThreshold;
    autoMove={enabled:!!msg.enabled,maxDelay:nextMax,dynamicTimer:nextDyn,dynamicThreshold:nextThr};
    lastAutoMoveKey='';
    if(autoMoveTimer!==null){clearTimeout(autoMoveTimer);autoMoveTimer=null;pendingAutoArrow=null;}
    syncMobileHud();
    if(autoMove.enabled&&connection&&last){retry=true;tick();}
   }
   const stText=!autoMove.enabled?'Auto Move nonaktif.':autoMove.maxDelay>0?'Auto Move sisi bawah aktif (acak maks '+autoMove.maxDelay+' dtk).':'Auto Move sisi bawah aktif (langsung).';
   reply({ok:true,...autoMove,status:stText});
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
   sessionUrl=location.href;boundUrl=sessionUrl;sessionToken=msg.sessionToken;shortcuts=cvShortcutSettings(msg.shortcuts);repeatKey=shortcuts.voiceRepeatKey||'off';connection=true;startKeepAlivePort();syncMobileHud();timer=setInterval(tick,200);tick();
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
 function toggleConnectShortcut(){
  if(!cvCandidateUrl(location.href))return;
  try{navigator.vibrate?.(45);}catch{}
  safeSend({target:'cv-bg',action:connection?'hud-stop':'hud-connect'}).then(r=>{
   if(r?.error)alert(r.error);
   syncMobileHud();
  }).catch(()=>{});
 }
let swipeTapStart=null,lastSwipeTap=0;
 const isIgnoredTapTarget=el=>!!el?.closest?.('#cv-mobile-hud,button,a,input,textarea,select,wc-chess-board,chess-board,cg-board,[data-component="Chessboard"]');
 document.addEventListener('touchstart',e=>{
  if(e.touches.length!==1||isIgnoredTapTarget(e.target)){swipeTapStart=null;return;}
  const t=e.touches[0];
  swipeTapStart={x:t.clientX,y:t.clientY,moved:false,time:Date.now()};
 },{capture:true,passive:true});
 document.addEventListener('touchmove',e=>{
  if(!swipeTapStart||e.touches.length!==1)return;
  const t=e.touches[0];
  if(Math.hypot(t.clientX-swipeTapStart.x,t.clientY-swipeTapStart.y)>=16){
   swipeTapStart.moved=true;
  }
 },{capture:true,passive:true});
 document.addEventListener('touchend',e=>{
  if(!swipeTapStart||e.changedTouches.length!==1)return;
  const t=e.changedTouches[0],now=Date.now();
  const dur=now-swipeTapStart.time;
  const dist=Math.hypot(t.clientX-swipeTapStart.x,t.clientY-swipeTapStart.y);
  const isSwipeTap=swipeTapStart.moved&&dist>=16&&dist<=180&&dur<=380;
  swipeTapStart=null;
  if(!isSwipeTap)return;
  if(now-lastSwipeTap<=550){
   lastSwipeTap=0;
   toggleConnectShortcut();
  }else{
   lastSwipeTap=now;
  }
 },{capture:true,passive:true});
 ensureMobileHud();
 loadShortcuts();
 window.addEventListener('pagehide',stop);
})();