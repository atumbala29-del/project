'use strict';
/* Automatic recommendations on the app's own board, only for the bottom side. */
let cvHintEnabled=true,cvHintSeconds=3;
try{cvHintEnabled=localStorage.getItem('cv-bottom-hint-enabled')!=='0';const t=Number(localStorage.getItem('cv-bottom-hint-time'));if([1,2,3,5,10].includes(t))cvHintSeconds=t;}catch{}
let cvHintKey='',cvHintResult=null,cvHintPending=false,cvHintSerial=0,cvHintDelay=null,cvHintPoll=null,cvHintTimeout=null,cvHintNativeActive=false;
function cvHintEligible(s,orientation,enabled,locked,finished){return !!enabled&&!locked&&!finished&&!!s&&s.t===orientation;}
// Conservative candidate label: actual PV must show an accepted sacrifice,
// not merely an attacked piece or a routine exchange. Same-depth MultiPV is required.
function cvHintBrilliant(root,m,answer){
 if(answer.depth<12||!Number.isFinite(answer.secondScore)||!Number.isFinite(answer.bestScore)||answer.bestScore<25||answer.bestScore-answer.secondScore<50)return null;
 const moves=legal(root),alternative=moves.find(x=>uc(x)===answer.secondMove);
 if(moves.length<2||!alternative||uc(alternative)===uc(m)||m[2]||!['n','b','r','q'].includes(root.b[m[0]].toLowerCase()))return null;
 const review=cvBuildOpportunityReview(root,m,answer.bestLine),frames=cvOpportunityFrames(review);
 if(!frames||frames.frames.length<3||review.moves[0]!==uc(m))return null;
 const first=frames.frames[0],reply=frames.frames[1],follow=frames.frames[2];
 if(!reply.capture||reply.capture.square!==square(m[1])||reply.position.t===root.t||follow.position.t!==root.t)return null;
 // A real sacrifice remains at least two pawns down relative to the root
 // after the first reply AND the next move; immediate recapture is not enough.
 const before=cvOpportunityMaterial(root,root.t);
 const lossAfterReply=before-cvOpportunityMaterial(frames.positions[2],root.t);
 const lossAfterFollow=before-cvOpportunityMaterial(frames.positions[3],root.t);
 if(lossAfterReply<200||lossAfterFollow<200)return null;
 // An already decisive position with many winning moves is not a convincing candidate.
 if(answer.secondScore>=600||answer.bestScore>=600&&answer.bestScore<29000&&answer.secondScore>=300)return null;
 return {piece:root.b[m[0]],square:square(m[1]),loss:Math.min(lossAfterReply,lossAfterFollow),review};
}
function cvHintValidate(fen,answer){
 if(!answer||answer.error||!Number.isFinite(answer.bestScore)||!Number.isInteger(answer.depth)||answer.depth<1)return null;
 try{
  const p=parseFen(fen),m=legal(p).find(x=>uc(x)===answer.best);if(!m)return null;
  const after=apply(p,m),cap=cvReviewCapture(p,m),isMate=checked(after)&&!legal(after).length;
  let reason=isMate?'Skakmat langsung.':answer.bestScore>29000?'Mesin menemukan jalur skakmat paksa.':cap?'Langkah terbaik melibatkan pengambilan '+cvReviewPieceName(cap.piece).toLowerCase()+' '+cap.square+'.':checked(after)?'Memberikan skak.':'Alternatif terbaik berdasarkan evaluasi posisi.';
  const replay=cvOpportunityReplay(p,answer.bestLine,answer.best);
  const brilliant=isMate?null:cvHintBrilliant(p,m,answer);
  if(brilliant)reason='Kandidat pengorbanan '+cvReviewPieceName(brilliant.piece).toLowerCase()+' di '+brilliant.square+'. Variasi Stockfish menunjukkan kompensasi meski material berkurang sekitar '+(brilliant.loss/100).toFixed(1)+' pion.';
  return {move:m,notation:san(p,m),score:answer.bestScore,depth:answer.depth,reason,line:replay.san,side:p.t,brilliant};
 }catch{return null;}
}
function cvHintStop(){
 cvHintSerial++;
 if(cvHintDelay!==null)clearTimeout(cvHintDelay);
 if(cvHintPoll!==null)clearInterval(cvHintPoll);
 if(cvHintTimeout!==null)clearTimeout(cvHintTimeout);
 cvHintDelay=cvHintPoll=cvHintTimeout=null;
 if(cvHintNativeActive)cvGradeNative('CV_HINT_CANCEL');
 cvHintNativeActive=false;cvHintPending=false;cvHintResult=null;cvHintKey='';
}
function cvHintSettingsChanged(){
 const toggle=$('cvHintToggle'),time=$('cvHintTime');if(!toggle||!time)return;
 cvHintEnabled=toggle.checked;cvHintSeconds=[1,2,3,5,10].includes(Number(time.value))?Number(time.value):3;
 try{localStorage.setItem('cv-bottom-hint-enabled',cvHintEnabled?'1':'0');localStorage.setItem('cv-bottom-hint-time',String(cvHintSeconds));}catch{}
 cvHintSync();
}
function cvHintSync(){
 const panel=$('cvHintPanel'),board=$('board');if(!panel||!board)return;
 const toggle=$('cvHintToggle'),time=$('cvHintTime');if(toggle)toggle.checked=cvHintEnabled;if(time)time.value=String(cvHintSeconds);
 // Do not analyze a side the app's bot is about to play automatically.
 const botTurn=!isAnalysisMode()&&humanColor!==0&&game.t!==humanColor;
 const eligible=cvHintEligible(game,boardOrientation,cvHintEnabled,editing||busy||botTurn,editing?false:!!currentOutcome());
 if(!eligible){if(cvHintKey||cvHintNativeActive)cvHintStop();cvHintPaint(false);if(typeof cvTacSync==='function')cvTacSync();return;}
 const fen=toFen(game),key=fen+'|'+boardOrientation+'|'+cvGradeDepth+'|'+cvHintSeconds;
 if(key!==cvHintKey){
  cvHintStop();cvHintKey=key;cvHintPending=true;
  const id=++cvHintSerial,depth=cvGradeDepth,ms=cvHintSeconds*1000;
  cvHintDelay=setTimeout(()=>{
   cvHintDelay=null;if(id!==cvHintSerial)return;
   const done=result=>{
    if(id!==cvHintSerial)return;
    if(cvHintPoll!==null)clearInterval(cvHintPoll);
    if(cvHintTimeout!==null)clearTimeout(cvHintTimeout);
    cvHintPoll=cvHintTimeout=null;
    if(cvHintNativeActive)cvGradeNative('CV_HINT_CANCEL');
    cvHintNativeActive=false;cvHintPending=false;cvHintResult=result;cvHintSync();
   };
   const response=cvGradeNative('CV_HINT_START',JSON.stringify({id,fen,depth,ms}));
   if(response!=='OK'){done(null);return;}
   cvHintNativeActive=true;
   cvHintPoll=setInterval(()=>{
    if(id!==cvHintSerial)return;
    const raw=cvGradeNative('CV_HINT_POLL');if(!raw)return;
    try{const answer=JSON.parse(raw);if(answer.id===id)done(cvHintValidate(fen,answer));}catch{done(null);}
   },180);
   cvHintTimeout=setTimeout(()=>done(null),ms+12000);
  },220);
 }
 cvHintPaint(true);
}
function cvHintPaint(visible){
 const panel=$('cvHintPanel'),board=$('board');if(!panel||!board)return;
 board.querySelectorAll('.cv-hint-arrow,.cv-hint-brilliant-badge').forEach(e=>e.remove());
 board.querySelectorAll('.cv-hint-from,.cv-hint-to').forEach(e=>e.classList.remove('cv-hint-from','cv-hint-to'));
 panel.textContent='';panel.classList.toggle('cv-hint-brilliant',visible&&!!cvHintResult?.brilliant);panel.hidden=!visible;if(!visible)return;
 const title=document.createElement('strong'),details=document.createElement('small');
 const color=boardOrientation===1?'Putih':'Hitam';
 title.textContent=cvHintPending?'Mencari langkah terbaik · '+color:cvHintResult?'Saran '+color+' · '+cvHintResult.notation+(cvHintResult.brilliant?' · Brilian !!':' · Terbaik ★'):'Saran '+color+' belum tersedia';
 if(cvHintResult){
  const r=cvHintResult;
  details.textContent=r.reason+' Evaluasi '+cvGradeScore(r.score)+' · Kedalaman '+r.depth+'/'+cvGradeDepth;
  const cells=Array.from(board.querySelectorAll('[data-square]')),from=cells.find(c=>c.dataset.square===square(r.move[0])),to=cells.find(c=>c.dataset.square===square(r.move[1]));
  if(from&&to){
   from.classList.add('cv-hint-from');to.classList.add('cv-hint-to');
   if(r.brilliant){const badge=document.createElement('span');badge.className='cv-hint-brilliant-badge';badge.textContent='!!';badge.title='Kandidat Brilian';badge.setAttribute('aria-label','Kandidat Brilian');to.append(badge);}
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
   svg.setAttribute('viewBox','0 0 800 800');svg.classList.add('cv-hint-arrow');svg.setAttribute('aria-hidden','true');
   const xy=i=>{const n=(i>>4)*8+(i&7),v=boardOrientation===1?n:63-n;return [v%8*100+50,Math.floor(v/8)*100+50];};
   const [x1,y1]=xy(r.move[0]),[x2,y2]=xy(r.move[1]),dx=x2-x1,dy=y2-y1,l=Math.hypot(dx,dy),ux=dx/l,uy=dy/l;
   const ex=x2-ux*17,ey=y2-uy*17,bx=ex-ux*25,by=ey-uy*25;
   const p=document.createElementNS(ns,'path');p.setAttribute('d','M '+(x1+ux*24)+' '+(y1+uy*24)+' L '+bx+' '+by+' M '+(bx-uy*13)+' '+(by+ux*13)+' L '+ex+' '+ey+' L '+(bx+uy*13)+' '+(by-ux*13));p.setAttribute('fill','none');p.setAttribute('stroke',r.brilliant?'#39c5ef':'#20cdbd');p.setAttribute('stroke-width','11');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');svg.append(p);board.append(svg);
  }
 }else details.textContent=cvHintPending?'Stockfish 19 sedang menghitung.':'Mesin belum memberikan hasil yang dapat divalidasi.';
 panel.append(title,details);
 if(cvHintResult?.brilliant){const b=cvHintResult.brilliant,review=document.createElement('button');review.type='button';review.className='cv-review-open';review.textContent='Lihat variasi pengorbanan';review.onclick=()=>cvOpenOpportunityReview({title:'Kandidat Brilian',playedSan:'Posisi saat ini',bestSan:cvHintResult.notation,priority:'Analisis',review:b.review});panel.append(review);}
 if(cvHintResult?.line?.length){const line=document.createElement('small');line.textContent='Variasi: '+cvHintResult.line.slice(0,6).join(' ');panel.append(line);}
 if(typeof cvTacSync==='function')cvTacSync();
}
