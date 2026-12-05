'use strict';
(()=>{
 if(!cvShortcutSite(location.href)||globalThis.cvReviewBridgeReady)return;
 globalThis.cvReviewBridgeReady=true;
 let connection=false,overlay=null,timer=null,stable='',count=0,last='',committed=null,held=null,invalidSince=0,retry=false,sessionUrl='',repeatKey='off',repeatArmed=false,repeatPosition='',voiceBusy=false,boundUrl='',shortcuts=cvShortcutSettings({}),keyArmed=null,mouseArmed=null,lastWheel=0,eventGeneration=0,sessionToken='';
 const emit=event=>{const generation=eventGeneration,token=sessionToken;return chrome.runtime.sendMessage({target:'cv-bg',action:'event',event,sessionToken:token}).then(r=>{if(generation===eventGeneration&&connection&&r?.ok===false&&!r?.error)stop(true);}).catch(()=>{if(generation===eventGeneration&&connection)stop(true);});};
 function clear(){overlay?.remove();overlay=null;repeatKey='off';repeatArmed=false;repeatPosition='';}
 // Chess.com, World Chess, and Lichess move lists. Read only visible move-list nodes.
 // Exact, indexed main-line notation; avoid move numbers and clocks.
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
  const main=node.querySelector('.node-highlight-content');
  if(!main)return null;
  const clone=main.cloneNode(true);
  clone.querySelectorAll('[data-figurine],.icon-font-chess,.annotation-icon,.timestamp,[class*="timestamp"],[class*="clock"]').forEach(e=>e.remove());
  let value=cvDomSanToken(clone.textContent.trim());
  const fig=main.querySelector('[data-figurine]');
  if(fig){const piece=(fig.getAttribute('data-figurine')||'').toUpperCase();if(!/^[KQRBNP]$/.test(piece))return null;if(piece!=='P'&&!/^[KQRBN]/.test(value))value=piece+value;}
  return value;
 }
 function worldHistoryToken(node){
  const notation=node.querySelector('[data-component="GameNotationMoveNotation"]');
  if(!notation)return null;
  const raw=notation.textContent.trim(),value=cvDomSanToken(raw);
  if(!value)return null;
  if(/^[KQRBN♔♚♕♛♖♜♗♝♘♞♙♟]/.test(raw)||/^O-O/.test(value))return value;
  const icon=node.querySelector('[data-component="Chesspiece"] svg path');
  if(!icon)return value;
  const d=(icon.getAttribute('d')||'').trim();
  if(d.startsWith('M10.46 7.38c.12-.07.19-.2 0-.32')||d.startsWith('M10.3 8.26c-.54-.43-.72-1-.72-1.63'))return value;
  if(d.startsWith('M6.78 7.6c-.05-.26-.21-.8-.21-1.7')||d.startsWith('M20.77 22 7.63 22'))return 'N'+value;
  if(d.startsWith('M11.67 3c.67 0 1.2.7 1.2 1.26')||d.startsWith('M12.27 4c.83 0 1.6.82 1.6 1.57'))return 'B'+value;
  if(d.startsWith('M4.15 5.65c.27.03.52.15.7.35'))return 'Q'+value;
  return '~'+value;
 }
 function lichessMoveToken(el){
  const sanEl=el.querySelector('san');
  if(sanEl)return cvDomSanToken(sanEl.textContent.trim());
  const clone=el.cloneNode(true);
  clone.querySelectorAll('eval,glyph,index,comment,lines,.lines').forEach(x=>x.remove());
  return cvDomSanToken(clone.textContent.trim());
 }
 function histories(){
  const result=[],seen=new Set();
  function add(tokens){if(!tokens?.length||result.length>=8)return;const key=tokens.join(' ');if(!seen.has(key)){seen.add(key);result.push(tokens);}}
  if(cvWorldGameRoute(location.href)){
   if(!cvWorldPracticeUi())return [];
   for(const root of document.querySelectorAll('[data-component="GameNotationTable"],[data-component="GameNotationHorizontal"],[data-component="GameNotationVertical"],[data-component="GameNotation"]')){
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
   const sanRe=/^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)$/;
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
     candidates=Array.from(root.children).filter(n=>n.getClientRects().length&&!numRe.test(n.textContent.trim()));
    }
    if(!candidates.length||candidates.length>600)continue;
    const tokens=[],nodes=[];
    let ok=true;
    for(const n of candidates){
     const t=lichessMoveToken(n);
     if(!t||!sanRe.test(t)){if(tokens.length)break;ok=false;break;}
     tokens.push(t);nodes.push(n);
    }
    if(!ok||!tokens.length)continue;
    const activeIdx=nodes.findIndex(n=>n.classList.length>0);
    if(activeIdx>=0&&activeIdx<tokens.length-1)add(tokens.slice(0,activeIdx+1));
    add(tokens);
   }
   return result;
  }
  for(const root of document.querySelectorAll('wc-simple-move-list,wc-vertical-move-list,wc-move-list')){
   if(!root.getClientRects().length)continue;
   const nodes=Array.from(root.querySelectorAll('.main-line-ply[data-node]'));
   const rows=indexedHistory(nodes,n=>Number(/^0-(\d+)$/.exec(n.getAttribute('data-node'))?.[1]??NaN),chessHistoryToken);
   if(!rows)continue;
   const selected=rows.findIndex(x=>x.node.querySelector('.node-highlight-content.selected')||x.node.classList.contains('selected'));
   if(selected>=0)add(rows.slice(0,selected+1).map(x=>x.token));
   add(rows.map(x=>x.token));
  }
  if(!result.length)for(const tokens of legacyHistories())add(tokens);
  return result;
 }
 function legacyHistories(){
  const result=[],seen=new Set();
  const roots=document.querySelectorAll('wc-simple-move-list,wc-vertical-move-list,wc-move-list,.move-list,.vertical-move-list,.simple-move-list,[data-component="GameLayoutMobileNotation"],[data-component="GameLayoutDesktopNotation"]');
  function token(node){
   const explicit=node.getAttribute('data-san')||node.getAttribute('data-move-san');
   if(explicit)return cvDomSanToken(explicit);
   let value=node.textContent.trim();
   const figurine=node.querySelector('[data-figurine], [data-piece], .figurine');
   if(figurine){
    const a=figurine.getAttribute('data-figurine')||figurine.getAttribute('data-piece')||figurine.getAttribute('aria-label')||'';
    const name={knight:'N',bishop:'B',rook:'R',queen:'Q',king:'K',pawn:''};
    const piece=/^[wb]?[kqrbn]$/i.test(a)?a.slice(-1).toUpperCase():name[a.toLowerCase()]||'';
    if(piece&&!/^[KQRBN♔♚♕♛♖♜♗♝♘♞]/.test(value))value=piece+value;
   }
   return cvDomSanToken(value);
  }
  for(const root of roots){
   if(!root.getClientRects().length)continue;
   for(const selector of ['[data-san],[data-move-san]','[data-ply]','.node','.move','.move-text']){
    const nodes=Array.from(root.querySelectorAll(selector)).filter(n=>n.getClientRects().length&&!n.querySelector(selector));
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
  if(!cvReviewUrl(location.href))return null;
  const boards=Array.from(document.querySelectorAll('wc-chess-board')).filter(b=>{const r=b.getBoundingClientRect();return r.width>=100&&r.height>=100;});
  if(boards.length!==1)return null;
  const board=boards[0];if(board.querySelector('.piece.dragging,.piece.dragged,.piece.is-dragging'))return null;
  const pieces=Array.from(board.querySelectorAll('.piece')).filter(p=>!p.classList.contains('dragging')&&!p.classList.contains('ghost')&&p.getClientRects().length);
  const placement=cvDomPlacement(pieces.map(p=>p.classList));
  if(!placement)return null;
  const orientation=board.classList.contains('flipped')?-1:1;
  return {board,placement,orientation,mode:cvReviewMode(location.href),key:placement+'|'+orientation+'|'+cvReviewMode(location.href)};
 }
 function stop(retain=false){eventGeneration++;sessionToken='';clear();if(timer!==null)clearInterval(timer);timer=null;connection=false;stable=last='';count=0;committed=null;held=null;invalidSince=0;retry=false;sessionUrl='';voiceBusy=false;keyArmed=mouseArmed=null;if(retain!==true)boundUrl='';}
 // A held piece is not a move. Preserve the last verified board and keep the
 // search alive until release and a stable, complete placement.
 document.addEventListener('pointerdown',e=>{if(connection&&e.isPrimary&&e.target.closest?.('wc-chess-board .piece,div.cg-board,cg-board'))held=e.pointerId;},true);
 const release=e=>{if(held===e.pointerId){held=null;stable='';count=0;}};
 document.addEventListener('pointerup',release,true);document.addEventListener('pointercancel',release,true);
 window.addEventListener('blur',()=>{held=null;stable='';count=0;});
 function tick(){
  if(!connection)return;
  if(location.href!==boundUrl||!cvCandidateUrl(location.href)||(sessionUrl&&cvWorldGameRoute(sessionUrl)&&(location.href!==sessionUrl||!cvWorldPracticeUi()))){emit({type:'practice-ended'});stop();return;}
  if(held!==null)return;
  const snap=boardSnapshot();
  if(!snap){
   stable='';count=0;
   if(!invalidSince)invalidSince=Date.now();
   if(Date.now()-invalidSince>1200&&last){clear();committed=null;last='';emit({type:'unavailable'});}
   return;
  }
  invalidSince=0;
  if(snap.key!==stable){stable=snap.key;count=1;return;}
  if(++count<2)return;
  if(last===snap.key&&!retry)return;
  retry=false;
  if(last!==snap.key)clear();
  last=snap.key;committed=snap;
  emit({type:'position',placement:snap.placement,orientation:snap.orientation,key:snap.key,mode:snap.mode,histories:snap.mode==='computer'?histories():[]});
 }
 function mark(message){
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
  return true;
 }
 chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(msg?.target!=='cv-board'||sender.id!==chrome.runtime.id)return;
  if(msg.action==='stop'){stop(msg.retain===true);reply({ok:true});return;}
  if(msg.action==='shortcuts'){const next=cvShortcutSettings(msg.shortcuts);if(JSON.stringify(next)!==JSON.stringify(shortcuts)){shortcuts=next;keyArmed=mouseArmed=null;}reply({ok:true});return;}
  if(msg.action==='shortcut-check'){reply({ok:focusedShortcutPage()&&shortcuts[msg.shortcutAction]===msg.spec&&['connectKey','disconnectKey'].includes(msg.shortcutAction)});return;}
  if(!cvCandidateUrl(location.href)){stop();reply({ok:false});return;}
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
   sessionUrl=location.href;boundUrl=sessionUrl;sessionToken=msg.sessionToken;shortcuts=cvShortcutSettings(msg.shortcuts);connection=true;timer=setInterval(tick,200);tick();
  }
  if(msg.action==='voice-busy'){voiceBusy=connection&&msg.busy===true;if(voiceBusy){repeatArmed=false;if(keyArmed?.action==='voiceRepeatKey')keyArmed=null;if(mouseArmed?.action==='voiceRepeatKey')mouseArmed=null;}reply({ok:true});return;}
  if(msg.action==='voice-check'){
   const snap=connection&&msg.sessionToken===sessionToken&&held===null&&(!cvWorldGameRoute(location.href)||(location.href===sessionUrl&&cvWorldPracticeUi()))?boardSnapshot():null;
   reply({ok:focusedPage()&&!voiceBusy&&!!snap&&snap.key===msg.key&&repeatPosition===msg.key&&repeatKey===msg.repeatKey&&repeatKey!=='off'});return;
  }
  if(msg.action==='paint'&&connection&&msg.sessionToken===sessionToken){const m=msg.message;if(m?.type==='marks'){reply({ok:true,painted:mark(m)===true});return;}if(m?.type==='clear')clear();if(m?.type==='retry'){retry=true;tick();}}
  reply({ok:true});
 });
 // Keyboard and mouse events are local to this exact, focused, bound document.
 function focusedShortcutPage(){return document.visibilityState==='visible'&&document.hasFocus()&&!!cvShortcutSite(location.href);}
 function focusedPage(){return (!connection||location.href===boundUrl)&&document.visibilityState==='visible'&&document.hasFocus()&&cvCandidateUrl(location.href)&&(!cvWorldGameRoute(location.href)||cvWorldPracticeUi());}
 const editable=e=>!!e.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
 function chooseAction(spec){if(!spec||spec==='off')return null;return Object.keys(shortcuts).find(k=>shortcuts[k]===spec&&(k==='connectKey'||k==='disconnectKey'||(connection&&!voiceBusy&&!!repeatPosition&&repeatKey===spec&&focusedPage())))||null;}
 function dispatchShortcut(action,spec){
  if(!focusedShortcutPage()||chooseAction(spec)!==action)return;
  if(action==='voiceRepeatKey'){
   if(held!==null)return;const snap=boardSnapshot();if(!snap||snap.key!==repeatPosition)return;
   chrome.runtime.sendMessage({target:'cv-bg',action:'repeat-voice',key:snap.key,repeatKey:spec}).catch(()=>{});
  }else chrome.runtime.sendMessage({target:'cv-bg',action:'shortcut',shortcutAction:action,spec}).catch(()=>{});
 }
 document.addEventListener('keydown',e=>{
  if(!focusedShortcutPage()||!e.isTrusted||editable(e)||e.isComposing){keyArmed=null;return;}
  if(e.repeat)return;
  const spec=cvShortcutEvent(e,'key'),action=chooseAction(spec);keyArmed=action?{action,spec,key:e.key.toLowerCase()}:null;
 },true);
 document.addEventListener('keyup',e=>{
  const armed=keyArmed;keyArmed=null;
  if(!armed||!e.isTrusted||editable(e)||e.key.toLowerCase()!==armed.key||cvShortcutEvent(e,'key')!==armed.spec)return;
  dispatchShortcut(armed.action,armed.spec);
 },true);
 document.addEventListener('pointerdown',e=>{
  mouseArmed=null;if(!focusedShortcutPage()||!e.isTrusted||editable(e)||e.pointerType!=='mouse')return;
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
 async function loadShortcuts(){try{const r=await chrome.runtime.sendMessage({target:'cv-bg',action:'shortcut-config'});if(r?.ok&&r.shortcuts)shortcuts=cvShortcutSettings(r.shortcuts);}catch{}}
 window.addEventListener('focus',loadShortcuts);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')loadShortcuts();});
 loadShortcuts();
 window.addEventListener('pagehide',stop);
})();
