'use strict';
const CV_GRADES={
 brilliant:['!!','Brilian','#168e9c','Kandidat pengorbanan material dengan kompensasi taktis.'],
 best:['★','Terbaik','#3e8b4b','Langkah terbaik atau hampir setara menurut pencarian.'],
 excellent:['✓','Sangat bagus','#4b9654','Hampir setara dengan langkah terbaik.'],
 good:['thumb','Bagus','#70934b','Langkah layak dengan selisih evaluasi kecil.'],
 interesting:['!?','Menarik','#8b7948','Posisi kira-kira seimbang, tetapi alternatif lebih baik.'],
 forced:['→','Terpaksa','#687c90','Satu-satunya langkah legal.'],
 inaccuracy:['?!','Kurang akurat','#a9842a','Kehilangan sebagian keuntungan posisi.'],
 mistake:['?','Kesalahan','#bc672b','Kehilangan keuntungan posisi cukup besar.'],
 blunder:['??','Kesalahan fatal','#b94646','Kehilangan keuntungan besar atau melewatkan skakmat langsung.'],
 pending:['…','Menganalisis','#637b70','Stockfish sedang membandingkan langkah.'],
 unrated:['–','Belum dinilai','#637b70','Evaluasi belum selesai atau tidak tersedia.']
};
function cvGradeWorker(){const url=URL.createObjectURL(new Blob([CV_MOVE_GRADE_WORKER],{type:'text/javascript'}));try{return new Worker(url);}finally{URL.revokeObjectURL(url);}}
function cvGradeBadge(kind){
 const m=CV_GRADES[kind]||CV_GRADES.unrated,b=document.createElement('span');b.className='cv-grade-badge';b.style.backgroundColor=m[2];b.title=m[1];b.setAttribute('aria-label',m[1]);
 if(m[0]==='thumb'){const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');p.setAttribute('d','M7 10v10H3V10h4zm2 10V10l4-7c1.5 0 2.5 1.4 2.2 3l-.8 4H20c1.1 0 1.9 1 1.6 2.1l-2 6.5c-.2.8-.9 1.4-1.8 1.4H9z');p.setAttribute('fill','currentColor');s.appendChild(p);b.appendChild(s);}else b.textContent=m[0];return b;
}
function cvGradeScore(v){if(!Number.isFinite(v))return '—';if(Math.abs(v)>29000)return v>0?'Skakmat +':'Skakmat −';return (v>=0?'+':'')+(v/100).toFixed(2);}
function cvGradeDetail(entry){const q=entry?.grade||{kind:'unrated'},m=CV_GRADES[q.kind]||CV_GRADES.unrated;return q.depth?m[3]+' · Terbaik: '+q.bestSan+' · Evaluasi '+cvGradeScore(q.playedScore)+' / '+cvGradeScore(q.bestScore)+' · Kedalaman '+q.depth+(q.targetDepth?' / '+q.targetDepth:''):m[3];}
const CV_GRADE_DEPTHS=[8,10,12,15,18,20,25,30],CV_GRADE_TIMES=[2,5,10,20,40,60];
function cvGradeRead(key,allowed,def){try{const n=Number(localStorage.getItem(key));return allowed.includes(n)?n:def;}catch{return def;}}
let cvGradeDepth=cvGradeRead('cv-grade-depth',CV_GRADE_DEPTHS,15),cvGradeSeconds=cvGradeRead('cv-grade-seconds',CV_GRADE_TIMES,10);
function cvGradeSetup(depth,time){
 if(!depth||!time)return;
 if(!depth.options.length)for(const n of CV_GRADE_DEPTHS)depth.add(new Option(String(n),String(n)));
 if(!time.options.length)for(const n of CV_GRADE_TIMES)time.add(new Option(n+' detik',String(n)));
 depth.value=String(cvGradeDepth);time.value=String(cvGradeSeconds);
}
function cvGradeSave(depth,time){
 const d=Number(depth.value),t=Number(time.value);
 if(CV_GRADE_DEPTHS.includes(d))cvGradeDepth=d;if(CV_GRADE_TIMES.includes(t))cvGradeSeconds=t;
 try{localStorage.setItem('cv-grade-depth',String(cvGradeDepth));localStorage.setItem('cv-grade-seconds',String(cvGradeSeconds));}catch{}
}
function cvGradeNative(command,payload=''){try{return prompt(command,payload)||'';}catch{return '';}}
function cvGradeNativeResult(task,r){
 if(!r||r.error||!r.depth||!Number.isFinite(r.bestScore)||!Number.isFinite(r.playedScore))return {kind:'unrated',depth:0};
 const root=parseFen(task.fen),moves=legal(root),played=moves.find(m=>uc(m)===task.uci),best=moves.find(m=>uc(m)===r.best);
 if(!played||!best)return {kind:'unrated',depth:0};
 const next=apply(root,played),loss=Math.max(0,r.bestScore-r.playedScore),isMate=checked(next)&&!legal(next).length;
 // If the restricted search disagrees substantially with the root search, avoid overstating accuracy.
 if(r.playedScore>r.bestScore+50&&uc(best)!==task.uci)return {kind:'unrated',depth:0};
 let sacrifice=0;const type=next.b[played[1]].toLowerCase(),gain=val[root.b[played[1]].toLowerCase()]||0;
 if(r.depth>=12&&loss<=15&&'nbrq'.includes(type)&&!played[2]){
  for(const reply of legal(next).filter(m=>m[1]===played[1]))sacrifice=Math.max(sacrifice,exchangeGain(next,reply)-gain);
 }
 const unique=Number.isFinite(r.secondScore)&&r.bestScore-r.secondScore>=35&&r.best===task.uci;
 const missedMate=r.bestScore>=29999&&r.playedScore<29000;
 const kind=cvGradeCategory({forced:moves.length===1,isMate,missedMate,depth:r.depth,sacrifice,verifiedSacrifice:sacrifice>=200&&r.playedScore>=0&&unique,unique,loss,played:r.playedScore,best:r.bestScore});
 return {kind,depth:r.depth,targetDepth:task.depth,loss,bestScore:r.bestScore,playedScore:r.playedScore,best:r.best,bestSan:san(root,best),playedSan:san(root,played),side:root.t,source:'Stockfish 19',opportunity:typeof cvDetectOpportunity==='function'?cvDetectOpportunity(root,played,best,r):null};
}
function cvGradeQueue(callback){
 let current=null,queue=[],serial=0,timer=null,timeout=null;
 function release(){if(timer!==null)clearInterval(timer);if(timeout!==null)clearTimeout(timeout);timer=timeout=null;cvGradeNative('CV_GRADE_CANCEL');}
 function finish(id,result){if(id!==serial||!current)return;release();const task=current;current=null;callback(task.entry,result);pump();}
 function pump(){
  if(current||!queue.length)return;current=queue.shift();const id=++serial,task=current;
  const fail=()=>finish(id,{kind:'unrated',depth:0});
  if(cvGradeNative('CV_GRADE_START',JSON.stringify({id,fen:task.fen,uci:task.uci,depth:task.depth,ms:task.ms}))!=='OK'){fail();return;}
  timer=setInterval(()=>{if(id!==serial)return;const raw=cvGradeNative('CV_GRADE_POLL');if(!raw)return;try{const r=JSON.parse(raw);if(r.id===id)finish(id,cvGradeNativeResult(task,r));}catch{fail();}},180);
  timeout=setTimeout(fail,task.ms+12000);
 }
 return {add(entry,fen,uci){if(queue.length>=12){const old=queue.shift();callback(old.entry,{kind:'unrated',depth:0});}queue.push({entry,fen,uci,depth:cvGradeDepth,ms:cvGradeSeconds*1000});pump();},clear(){serial++;release();current=null;queue=[];}};
}
function cvGradeHistory(entries){
 const root=document.createElement('div');root.className='cv-grade-history';
 for(const item of entries.slice(-150).reverse()){
  const row=document.createElement('div');row.className='cv-grade-row';
  const q=item.grade||{kind:'unrated'};row.appendChild(cvGradeBadge(q.kind));
  const text=document.createElement('div'),strong=document.createElement('strong'),small=document.createElement('small');
  strong.textContent=item.full+(item.t===1?'. ':'… ')+item.san+' · '+(CV_GRADES[q.kind]||CV_GRADES.unrated)[1];small.textContent=cvGradeDetail(item);text.append(strong,small);const missed=cvOpportunityBlock(q.opportunity);if(missed)text.appendChild(missed);row.appendChild(text);root.appendChild(row);
 }return root;
}
function cvGradeRender(panel,board,latest,item,dest,open){
 board.querySelectorAll('.cv-grade-badge').forEach(e=>e.remove());panel.textContent='';panel.hidden=!item;if(!item)return;
 if(dest&&latest?.grade){const cell=Array.from(board.children).find(c=>c.dataset.square===dest);if(cell)cell.appendChild(cvGradeBadge(latest.grade.kind));}
 const q=item.grade||{kind:'unrated'},m=CV_GRADES[q.kind]||CV_GRADES.unrated;panel.appendChild(cvGradeBadge(q.kind));
 const b=document.createElement(open?'button':'div');if(open)b.onclick=open;
 const strong=document.createElement('strong'),small=document.createElement('small');strong.textContent=item.san+' · '+m[1];small.textContent=(q.depth?'Terbaik: '+q.bestSan+' · Evaluasi '+cvGradeScore(q.playedScore)+' · Kedalaman '+q.depth+(q.targetDepth?' / '+q.targetDepth:''):m[3])+(item!==latest?' · Langkah Anda':'');b.append(strong,small);if(q.opportunity){const missed=document.createElement('small');missed.className='cv-opportunity-summary';missed.textContent='⊙ '+cvOpportunityText(q.opportunity);b.appendChild(missed);}panel.appendChild(b);
 if(q.opportunity?.review){const view=document.createElement('button');view.type='button';view.className='cv-review-open cv-review-panel-button';view.textContent='Lihat papan';view.onclick=()=>cvOpenOpportunityReview(q.opportunity);panel.appendChild(view);}
}
