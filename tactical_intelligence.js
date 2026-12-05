'use strict';
/* Local tactical analysis: no new engine process. */
function cvTacAttacks(p,from){
 const piece=p.b[from],team=side(piece),type=piece.toLowerCase(),out=[];
 if(!team)return out;
 if(type==='p')return [-1,1].map(d=>from-16*team+d).filter(on);
 const dirs=type==='q'?DIR.b.concat(DIR.r):DIR[type]||[];
 for(const d of dirs)for(let t=from+d;on(t);t+=d){out.push(t);if(p.b[t]!=='.'||type==='k'||type==='n')break;}
 return out;
}
function cvTacName(p,i){return cvReviewPieceName(p.b[i])+' '+square(i);}
function cvTacOtherTurn(p,team){return p.t===team?p:{...p,t:team,ep:-1};}
function cvTacThreats(p,team){
 const out=[],enemy=-team,king=p.b.indexOf(team===1?'K':'k');
 if(checked(p,team)){
  for(let i=0;i<128;i++)if(on(i)&&side(p.b[i])===enemy&&cvTacAttacks(p,i).includes(king))out.push({type:'check',priority:4000,title:'Raja sedang diserang',detail:cvTacName(p,i)+' memberi skak. Raja harus diselamatkan.',sources:[i],targets:[king]});
  return out;
 }
 if(checked(p,enemy))return out;
 const other=cvTacOtherTurn(p,enemy),byTarget=new Map();
 for(const m of legal(other)){
  const cap=cvReviewCapture(other,m);
  if(cap){
   const target=index(cap.square),gain=exchangeGain(other,m);
   if(gain>=100&&(!byTarget.has(target)||byTarget.get(target).gain<gain)){
    const defended=attacked(p,target,team);
    byTarget.set(target,{type:defended?'exchange':'hanging',priority:1000+gain,gain,title:defended?'Ancaman pertukaran merugikan':'Bidak terancam tanpa perlindungan',detail:cvTacName(p,m[0])+' dapat mengambil '+cvTacName(p,target)+'; estimasi pertukaran '+(gain/100).toFixed(1)+' pion jika lawan mendapat giliran.',sources:[m[0]],targets:[target]});
   }
  }
  const next=apply(other,m);
  if(checked(next)&&!legal(next).length)out.push({type:'mate',priority:5000,title:'Ancaman skakmat satu langkah',detail:'Jika posisi tidak berubah, lawan dapat memainkan '+san(other,m)+'.',sources:[m[0]],targets:[king],dest:m[1]});
 }
 return out.concat([...byTarget.values()]).sort((a,b)=>b.priority-a.priority).slice(0,8);
}
function cvTacPatterns(p,team){
 const out=[],seen=new Set();
 const add=(type,title,detail,sources,targets,priority)=>{const k=type+':'+sources.join(',')+':'+targets.join(',');if(!seen.has(k)){seen.add(k);out.push({type,title,detail,sources,targets,priority});}};
 for(let from=0;from<128;from++){
  if(!on(from)||side(p.b[from])!==team)continue;
  const type=p.b[from].toLowerCase(),cost=val[type]||0;
  if(type!=='k'){
   const targets=cvTacAttacks(p,from).filter(i=>side(p.b[i])===-team&&(p.b[i].toLowerCase()==='k'||(val[p.b[i].toLowerCase()]||0)>=Math.max(300,cost)||!attacked(p,i,-team)&&(val[p.b[i].toLowerCase()]||0)>=300));
   if(targets.length>=2)add('fork','Serangan ganda',cvTacName(p,from)+' menyerang '+targets.map(i=>cvTacName(p,i)).join(' dan ')+'. Periksa balasan lawan sebelum mengambil bidak.',[from],targets,200+targets.length);
  }
  if(!['b','r','q'].includes(type))continue;
  for(const d of type==='q'?DIR.b.concat(DIR.r):DIR[type]){
   const hits=[];
   for(let i=from+d;on(i);i+=d){if(p.b[i]==='.')continue;hits.push(i);if(hits.length===2)break;}
   if(hits.length!==2||hits.some(i=>side(p.b[i])!==-team))continue;
   const [front,rear]=hits,ft=p.b[front].toLowerCase(),rt=p.b[rear].toLowerCase(),fv=ft==='k'?20000:val[ft],rv=rt==='k'?20000:val[rt];
   if(rt==='k'||rv>fv)add('pin',rt==='k'?'Ikatan mutlak':'Ikatan relatif',cvTacName(p,from)+' mengikat '+cvTacName(p,front)+' di depan '+cvTacName(p,rear)+'. '+(rt==='k'?'Bidak tidak boleh membuka serangan terhadap rajanya.':'Bidak masih dapat bergerak, tetapi bisa membuka serangan ke target belakang.'),[from],[front,rear],rt==='k'?350:220);
   else if(fv>rv&&(ft==='k'||rv>=300))add('skewer','Serangan tusuk',cvTacName(p,from)+' menyerang '+cvTacName(p,front)+' dengan '+cvTacName(p,rear)+' di belakangnya.',[from],[front,rear],ft==='k'?340:210);
  }
 }
 return out.sort((a,b)=>b.priority-a.priority).slice(0,8);
}
function cvTacAfterMove(p,m){
 const next=apply(p,m),team=p.t,signature=x=>x.type+':'+x.sources.join(',')+':'+x.targets.join(',');
 const old=new Set(cvTacPatterns(p,team).map(signature)),patterns=cvTacPatterns(next,team).filter(x=>!old.has(signature(x)));
 for(let i=0;i<128;i++){
  if(!on(i)||i===m[0]||i===m[1]||side(next.b[i])!==team||next.b[i]!==p.b[i]||!['b','r','q'].includes(next.b[i].toLowerCase()))continue;
  const prior=new Set(cvTacAttacks(p,i));
  const targets=cvTacAttacks(next,i).filter(t=>!prior.has(t)&&side(next.b[t])===-team&&(next.b[t].toLowerCase()==='k'||(val[next.b[t].toLowerCase()]||0)>=300));
  if(targets.length)patterns.push({type:'discovered',title:'Serangan terbuka',detail:'Langkah '+san(p,m)+' membuka jalur '+cvTacName(next,i)+' menuju '+targets.map(t=>cvTacName(next,t)).join(' dan ')+'.',sources:[i],targets,priority:330});
 }
 return patterns.sort((a,b)=>b.priority-a.priority).slice(0,6);
}
function cvTacAnalyze(p,team,hint){
 const threats=cvTacThreats(p,team),patterns=cvTacPatterns(p,team);let suggested=[];
 if(hint&&p.t===team){const m=legal(p).find(x=>uc(x)===uc(hint.move));if(m)suggested=cvTacAfterMove(p,m);}
 return {threats,patterns,suggested};
}
// A played move can create a pattern regardless of whose turn comes next.
function cvTacLastPatterns(current,before,entry){
 if(!before||!entry||before.t!==entry.t)return [];
 const m=legal(before).find(x=>uc(x)===entry.uci);
 if(!m||toFen(apply(before,m))!==toFen(current))return [];
 const result=cvTacAfterMove(before,m);
 if(entry.grade?.kind==='brilliant')result.push({type:'sacrifice',title:'Pengorbanan brilian',detail:'Langkah '+entry.san+' dinilai sebagai kandidat brilian oleh Stockfish.',sources:[m[1]],targets:[],priority:380});
 return result;
}
function cvTacCandidates(p,hint){
 const candidates=[], seen=new Set();
 const moves=legal(p);
 // Inspect all legal moves once per position; do not require a native hint.
 // Screen immediately losing moves using a local same-square exchange estimate.
 for(const m of moves){
  if(m[2]&&m[2]!=='q')continue;
  const next=apply(p,m),gain=cvReviewCapture(p,m)?exchangeGain(p,m):0;
  if(gain<0)continue;
  const patterns=cvTacAfterMove(p,m);
  if(!patterns.length)continue;
  if(legal(next,true).some(reply=>reply[1]===m[1]&&exchangeGain(next,reply)>Math.max(100,gain)))continue;
  for(const item of patterns){
   const sig=item.type+':'+item.sources.join(',')+':'+item.targets.join(',');
   const recommended=!!hint&&uc(m)===uc(hint.move);
   candidates.push({...item,move:m,recommended,detail:san(p,m)+' · '+item.detail,priority:item.priority+(recommended?1000:0)});
  }
 }
 return candidates.sort((a,b)=>b.priority-a.priority).filter(x=>{const k=x.type+':'+uc(x.move);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,4);
}
let cvTacThreatEnabled=true,cvTacPatternEnabled=true;
try{cvTacThreatEnabled=localStorage.getItem('cv-tac-threats')!=='0';cvTacPatternEnabled=localStorage.getItem('cv-tac-patterns')!=='0';}catch{}
let cvTacKey='',cvTacData=null,cvTacSelected='';
function cvTacSettingsChanged(){
 cvTacThreatEnabled=$('cvTacThreatToggle').checked;cvTacPatternEnabled=$('cvTacPatternToggle').checked;
 try{localStorage.setItem('cv-tac-threats',cvTacThreatEnabled?'1':'0');localStorage.setItem('cv-tac-patterns',cvTacPatternEnabled?'1':'0');}catch{}
 cvTacSelected='';cvTacSync();
}
function cvTacClear(board){board.querySelectorAll('.cv-tac-source,.cv-tac-target').forEach(e=>e.classList.remove('cv-tac-source','cv-tac-target'));}
function cvTacMark(board,item){
 cvTacClear(board);if(!item)return;
 for(const cell of board.querySelectorAll('[data-square]')){
  if(item.sources.some(i=>square(i)===cell.dataset.square))cell.classList.add('cv-tac-source');
  if(item.targets.some(i=>square(i)===cell.dataset.square))cell.classList.add('cv-tac-target');
 }
}
function cvTacVisible(editing,threatEnabled,patternEnabled){return !editing&&(threatEnabled||patternEnabled);}
function cvTacSync(){
 const panel=$('cvTacPanel'),board=$('board');if(!panel||!board)return;
 const a=$('cvTacThreatToggle'),b=$('cvTacPatternToggle');if(a)a.checked=cvTacThreatEnabled;if(b)b.checked=cvTacPatternEnabled;
 cvTacClear(board);panel.textContent='';
 const enabled=cvTacVisible(editing,cvTacThreatEnabled,cvTacPatternEnabled);
 panel.hidden=!enabled;if(!enabled){cvTacKey='';cvTacSelected='';return;}
 const finished=!!currentOutcome(),team=boardOrientation;
 const hint=cvHintEnabled&&cvHintResult?.side===game.t?cvHintResult:null;
 const last=moveList[moveList.length-1],before=undoStack[undoStack.length-1];
 const key=toFen(game)+'|'+team+'|'+(hint?uc(hint.move):'')+'|'+(last?.grade?.kind||'')+'|'+cvTacThreatEnabled+'|'+cvTacPatternEnabled+'|'+finished;
 if(key!==cvTacKey){
  cvTacKey=key;cvTacSelected='';
  cvTacData={threats:cvTacThreatEnabled&&!finished?cvTacThreats(game,team):[],patterns:cvTacPatternEnabled?cvTacPatterns(game,team):[],last:cvTacPatternEnabled?cvTacLastPatterns(game,before,last):[],candidates:cvTacPatternEnabled&&!finished&&game.t===team?cvTacCandidates(game,hint):[]};
 }
 const title=document.createElement('strong');title.textContent='Pelatih taktik · '+(team===1?'Putih':'Hitam');panel.append(title);
 const summary=document.createElement('small');summary.textContent=finished?'Partai selesai · teknik terakhir tetap dapat ditinjau.':(game.t===team?'Giliran sisi bawah':'Giliran sisi atas')+' · deteksi aktif';panel.append(summary);
 const list=[];
 if(cvTacThreatEnabled)cvTacData.threats.forEach((x,i)=>list.push({item:x,id:'t'+i,group:'Ancaman',future:false}));
 if(cvTacPatternEnabled){
  cvTacData.last.forEach((x,i)=>list.push({item:x,id:'l'+i,group:'Langkah terakhir '+(last?.t===1?'Putih':'Hitam'),future:false}));
  cvTacData.patterns.forEach((x,i)=>list.push({item:x,id:'p'+i,group:'Pola saat ini',future:false}));
  cvTacData.candidates.forEach((x,i)=>list.push({item:x,id:'s'+i,group:x.recommended?'Saran Stockfish':'Peluang taktis (lokal)',future:true}));
 }
 const shown=list.slice(0,12);
 if(!shown.length){const small=document.createElement('small');small.textContent='Deteksi aktif. Belum ditemukan pola atau ancaman yang memenuhi kriteria pada posisi ini.';panel.append(small);return;}
 const selected=shown.find(x=>x.id===cvTacSelected);
 if(selected&&!selected.future)cvTacMark(board,selected.item);
 else if(!cvTacSelected){const first=shown.find(x=>!x.future);if(first)cvTacMark(board,first.item);}
 for(const entry of shown){
  const button=document.createElement('button');button.type='button';button.className='cv-tac-item'+(entry.id===cvTacSelected?' active':'');
  const strong=document.createElement('strong'),small=document.createElement('small');strong.textContent=entry.group+' · '+entry.item.title;small.textContent=entry.item.detail;button.append(strong,small);
  button.onclick=()=>{
   if(entry.future){
    const m=legal(game).find(x=>uc(x)===uc(entry.item.move));if(!m)return;
    const review=cvBuildOpportunityReview(game,m,uc(m));review.tacticalMarks={sources:entry.item.sources.map(square),targets:entry.item.targets.map(square)};
    cvOpenOpportunityReview({title:entry.item.title,playedSan:'Posisi saat ini',bestSan:san(game,m),priority:'Pembelajaran',review});
   }else{cvTacSelected=cvTacSelected===entry.id?'':entry.id;cvTacSync();}
  };panel.append(button);
 }
 const note=document.createElement('small');note.textContent='Biru: penyerang. Merah: target. Pola lokal belum membuktikan keuntungan; periksa balasan lawan.';panel.append(note);
}
