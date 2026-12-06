// Convert a user-supplied, inert Lichess finished-game archive into PGN.
// Never fetch the current page, attach a listener, or trust a live game route.
function cvLichessArchivePgn(root){
 const lists=Array.from(root.querySelectorAll('i5d .col1-moves > app'));
 if(lists.length!==1)throw Error('Arsip Lichess harus memiliki satu daftar riwayat lengkap.');
 const children=Array.from(lists[0].children);
 const resultNode=children.at(-1);
 if(!resultNode?.classList.contains('result-wrap'))throw Error('Pertandingan Lichess belum memiliki hasil akhir.');
 const result=resultNode.querySelector('.result')?.textContent.trim();
 const status=resultNode.querySelector('.status')?.textContent.trim();
 if(!['1-0','0-1','1/2-1/2'].includes(result)||!status)throw Error('Hasil akhir Lichess belum tersedia.');
 let ply=0,number=0,parts=[];
 for(const el of children.slice(0,-1)){
  if(el.localName==='qzm'){
   const n=el.textContent.trim();
   if(ply%2!==0||number!==ply/2||n!==String(number+1))throw Error('Nomor langkah Lichess tidak berurutan.');
   number++;parts.push(number+'.');continue;
  }
  if(el.localName!=='z7yx'||number!==Math.floor(ply/2)+1||el.children.length)throw Error('Format riwayat Lichess tidak lengkap atau tidak didukung.');
  const san=el.textContent.trim();
  if(!/^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?$/.test(san))throw Error('Notasi Lichess tidak valid: '+san);
  parts.push(san);if(++ply>500)throw Error('Riwayat Lichess terlalu panjang.');
 }
 if(!ply||number!==Math.ceil(ply/2))throw Error('Riwayat Lichess kosong atau tidak lengkap.');
 return '[Result "'+result+'"]\n\n'+parts.join(' ')+' '+result;
}
// Read the finished World Chess table from an inert, explicitly imported archive.
// No website queries, active-board attachment, overlay or live move recommendations.
function cvWorldArchivePgn(root){
 const tables=Array.from(root.querySelectorAll('[data-component="GameNotationTable"]'));
 if(tables.length!==1)throw Error('Arsip World Chess harus memuat satu tabel riwayat.');
 const table=tables[0],results=table.querySelectorAll('[data-component="GameNotationTableResult"] [data-ix="result"]');
 if(results.length!==1)throw Error('Pertandingan World Chess belum memiliki hasil akhir.');
 const scores=Array.from(results[0].querySelectorAll('[class*="_table_result_score_"]'));
 if(scores.length!==1)throw Error('Skor akhir World Chess tidak tersedia.');
 const result=scores[0].textContent.trim().replace(/[—–−]/g,'-').replace(/\s+/g,'').replace(/^½-½$/,'1/2-1/2');
 if(!['1-0','0-1','1/2-1/2'].includes(result))throw Error('Hasil akhir World Chess tidak valid.');
 const nodes=Array.from(table.querySelectorAll('button[id^="move_"]'));
 if(!nodes.length||nodes.length>500)throw Error('Riwayat World Chess kosong atau terlalu panjang.');
 const signatures=[
  ['M10.46 7.38c.12-.07.19-.2 0-.32a2.35 2.35 0 0 1-.77-1.59','P'],
  ['M10.3 8.26c-.54-.43-.72-1-.72-1.63A2.6 2.6 0 0 1 12.12 4','P'],
  ['M4.15 5.65c.27.03.52.15.7.35.2.2.31.46.33.73a1.23 1.23 0 0 1-.54.93','Q'],
  ['M20.77 22 7.63 22a5.2 5.2 0 0 1 .63-3.08c.85-1.62 2.8-2.5 2.91-4.82','N']
 ];
 const rows=new Map();
 for(const node of nodes){
  const m=/^move_(\d+)_table_/.exec(node.id),notation=node.querySelector('[data-component="GameNotationMoveNotation"]');
  if(!m||!notation||rows.has(Number(m[1])))throw Error('Urutan history World Chess tidak valid.');
  const raw=notation.textContent.trim().replace(/0/g,'O');
  if(!/^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?$/.test(raw))throw Error('Notasi World Chess tidak didukung: '+raw);
  const path=node.querySelector('[data-component="Chesspiece"] svg path')?.getAttribute('d')?.trim()||'';
  const piece=signatures.find(([prefix])=>path.startsWith(prefix))?.[1]||null;
  rows.set(Number(m[1]),{raw,piece,icon:!!path});
 }
 let p=parseFen(BASE_FEN),parts=[];
 const clean=s=>s.replace(/[+#]$/,'');
 for(let i=0;i<nodes.length;i++){
  const row=rows.get(i);if(!row)throw Error('Riwayat World Chess tidak berurutan.');
  const {raw,piece,icon}=row,full=/^[KQRBN]/.test(raw)||/^O-O/.test(raw),token=clean(raw);
  const matches=legal(p).filter(m=>{
   const role=p.b[m[0]].toUpperCase(),s=san(p,m),plain=clean(s);
   if(piece&&role!==piece)return false;
   if(/[+#]$/.test(raw)&&!s.endsWith(raw.slice(-1)))return false;
   if(full||!icon)return plain===token;
   return plain===token||plain.replace(/^[KQRBN]/,'')===token;
  });
  if(matches.length!==1)throw Error('Langkah World Chess '+(i+1)+' ambigu atau tidak legal. Gunakan ekspor PGN lengkap.');
  const m=matches[0];if(i%2===0)parts.push((Math.floor(i/2)+1)+'.');parts.push(san(p,m));p=apply(p,m);
 }
 return '[Result "'+result+'"]\n\n'+parts.join(' ')+' '+result;
}
// Read an inert, user-selected archive containing a complete finished PGN, Lichess or World Chess notation.
// Never query, inject into, or monitor the active website.
function cvArchivePgn(raw,name){
 if(!/\.html?$/i.test(name))return raw;
 const template=document.createElement('template');template.innerHTML=raw;
 const candidates=Array.from(template.content.querySelectorAll('pre,textarea')).map(e=>e.textContent.trim()).filter(x=>/\[Result\s+"(?:1-0|0-1|1\/2-1\/2)"\]/.test(x)&&/(?:^|\s)(?:1-0|0-1|1\/2-1\/2)\s*$/.test(x));
 if(candidates.length===1)return candidates[0];
 if(candidates.length===0){const lichess=template.content.querySelector('i5d .col1-moves > app'),world=template.content.querySelector('[data-component="GameNotationTable"]');if(lichess&&!world)return cvLichessArchivePgn(template.content);if(world&&!lichess)return cvWorldArchivePgn(template.content);}
 throw Error('Arsip HTML harus memuat satu PGN atau riwayat Lichess/World Chess lengkap dengan hasil akhir.');
}
'use strict';
const $=id=>document.getElementById(id);
let position=parseFen(BASE_FEN),orientation=1,undo=[],entries=[],redo=[],selected=-1,last=null,hint=null,engine=null,epoch=0,working=false,notice='',marks=null;
let autoMoveEnabled=false,autoMoveSide='bottom',localStudioTabId=null;
const maxThreads=Math.max(1,Math.min(32,navigator.hardwareConcurrency||4));
const settings={hint:true,grade:true,tac:true,depth:20,seconds:5,threads:Math.min(2,maxThreads),hash:64};
try{const saved=JSON.parse(localStorage.getItem('cv-studio-settings')||'{}');for(const k of ['hint','grade','tac'])if(typeof saved[k]==='boolean')settings[k]=saved[k];if([8,10,12,15,18,20,25,30,35,40,50].includes(saved.depth))settings.depth=saved.depth;if([2,5,10,20,40,60,120].includes(saved.seconds))settings.seconds=saved.seconds;if(Number.isInteger(saved.threads)&&saved.threads>=1&&saved.threads<=maxThreads)settings.threads=saved.threads;if([32,64,128,256,512,1024].includes(saved.hash))settings.hash=saved.hash;}catch{}
for(let n=1;n<=maxThreads;n++)$('threads').add(new Option(n+(n===maxThreads?' (maksimum)':''),n));for(const n of [32,64,128,256,512,1024])$('hash').add(new Option(n+' MB',n));
for(const n of [8,10,12,15,18,20,25,30,35,40,50])$('depth').add(new Option(n,n));for(const n of [2,5,10,20,40,60,120])$('seconds').add(new Option(n+' detik',n));
const setNotice=s=>{$('notice').textContent=s;};
function save(){try{localStorage.setItem('cv-studio-settings',JSON.stringify(settings));localStorage.setItem('cv-studio-game',JSON.stringify({fen:toFen(position),orientation,undo:undo.map(toFen),entries,redo}));}catch{}}
function stop(){epoch++;if(engine)engine.close();engine=null;working=false;hint=null;marks=null;}
function validFen(text){
 const p=parseFen(text);if(p.b.filter(x=>x==='K').length!==1||p.b.filter(x=>x==='k').length!==1||checked(p,-p.t))throw Error('Posisi raja atau giliran tidak legal.');
 for(let i=0;i<128;i++)if(on(i)&&p.b[i].toLowerCase()==='p'&&[0,7].includes(i>>4))throw Error('Pion tidak boleh berada pada baris promosi.');
 const required=[[1,116,'K',119,'R'],[2,116,'K',112,'R'],[4,4,'k',7,'r'],[8,4,'k',0,'r']];for(const [bit,k,kp,r,rp] of required)if((p.c&bit)&&(p.b[k]!==kp||p.b[r]!==rp))throw Error('Hak rokade tidak cocok.');
 if(p.ep>=0&&(!on(p.ep)||p.b[p.ep]!=='.'||(p.ep>>4)!==(p.t===1?2:5)||p.b[p.ep+16*p.t]!== (p.t===1?'p':'P')))throw Error('Petak en passant tidak cocok.');
 return p;
}
try{const s=JSON.parse(localStorage.getItem('cv-studio-game')||'null');if(s){position=validFen(s.fen);orientation=s.orientation===-1?-1:1;undo=Array.isArray(s.undo)?s.undo.map(parseFen):[];entries=Array.isArray(s.entries)?s.entries:[];if(undo.length!==entries.length){undo=[];entries=[];}redo=cvRestoreRedo(position,s.redo);last=cvHistoryPrevious(position,undo,entries);}}catch{position=parseFen(BASE_FEN);undo=[];entries=[];redo=[];}
function piece(el,p){if(p==='.')return;const img=document.createElement('img');img.src='pieces/'+(side(p)===1?'w':'b')+p.toLowerCase()+'.png';img.alt=GLYPH[p];img.onerror=()=>{el.textContent=GLYPH[p];};el.append(img);}
function visual(i,team){const n=(i>>4)*8+(i&7);return team===1?n:63-n;}
function squareAt(j,team){const n=team===1?j:63-j;return (n>>3)*16+(n&7);}
function arrow(board,m,color){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 800 800');svg.classList.add('cv-hint-arrow');
 const xy=i=>{const v=visual(i,orientation);return [v%8*100+50,Math.floor(v/8)*100+50];};const [x,y]=xy(m[0]),[a,b]=xy(m[1]),dx=a-x,dy=b-y,l=Math.hypot(dx,dy),ux=dx/l,uy=dy/l,ex=a-ux*14,ey=b-uy*14,bx=ex-ux*25,by=ey-uy*25;
 const p=document.createElementNS(ns,'path');p.setAttribute('d','M '+(x+ux*24)+' '+(y+uy*24)+' L '+bx+' '+by+' M '+(bx-uy*12)+' '+(by+ux*12)+' L '+ex+' '+ey+' L '+(bx+uy*12)+' '+(by-ux*12));p.setAttribute('stroke',color);p.setAttribute('stroke-width','11');p.setAttribute('stroke-linecap','round');p.setAttribute('stroke-linejoin','round');p.setAttribute('fill','none');svg.append(p);board.append(svg);
}
function outcome(){return gameOutcome(position,legal(position),historyCounts(position,undo));}
function pauseAutoMove(){autoMoveEnabled=false;$('autoMoveToggle').checked=false;}
function autoMoveReady(){return autoMoveEnabled&&position.t===(autoMoveSide==='opponent'?-orientation:orientation)&&!outcome();}
function render(){
 if(autoMoveEnabled&&outcome())pauseAutoMove();
 $('autoMoveStatus').textContent=!autoMoveEnabled?'Nonaktif · papan Studio lokal':!autoMoveReady()?(autoMoveSide==='opponent'?'Menunggu langkah Anda':'Menunggu langkah sisi lawan'):working?'Stockfish menganalisis langkah otomatis':'Auto Move aktif';
 const board=$('board');board.textContent='';const options=selected>=0?legal(position).filter(m=>m[0]===selected):[];
 for(let j=0;j<64;j++){const i=squareAt(j,orientation),p=position.b[i],b=document.createElement('button');b.type='button';b.className='sq '+(((i>>4)+(i&7))%2?'dark':'light');b.dataset.square=square(i);b.setAttribute('aria-label',square(i)+' '+p);piece(b,p);if(last&&last.slice(0,2).includes(i))b.classList.add('last');if(i===selected)b.classList.add('selected');if(options.some(m=>m[1]===i))b.classList.add('target');if(marks?.sources.includes(i))b.classList.add('cv-tac-source');if(marks?.targets.includes(i))b.classList.add('cv-tac-target');if(hint&&settings.hint&&position.t===orientation&&hint.move.slice(0,2).includes(i))b.classList.add('cv-hint-to');const c=document.createElement('span');c.className='coord';c.textContent=(j%8===0?square(i)[1]:'')+(j>=56?square(i)[0]:'');b.append(c);b.onclick=()=>tap(i);board.append(b);}
 const showHint=settings.hint&&position.t===orientation&&!outcome();
 if(showHint&&hint)arrow(board,hint.move,hint.brilliant?'#39c5ef':'#20cdbd');
 $('turn').textContent=outcome()||'Giliran '+(position.t===1?'Putih':'Hitam')+(checked(position)?' · skak':'');
 $('positionStatus').textContent=orientation===1?'Putih di bawah':'Hitam di bawah';
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;$('analyze').disabled=working||!!outcome();$('reviewAll').disabled=working||!entries.length;$('fen').value=toFen(position);
 const h=$('hint');h.hidden=!showHint;h.textContent='';if(showHint){const title=document.createElement('strong');title.textContent=hint?(hint.brilliant?'Brilian !! · ':'Terbaik ★ · ')+hint.notation:working?'Stockfish sedang menganalisis':'Belum ada rekomendasi';h.append(title);if(hint){const d=document.createElement('small');d.textContent=hint.reason+' · '+cvGradeScore(hint.score)+' · Kedalaman '+hint.depth+'/'+settings.depth;h.append(d);const v=document.createElement('small');v.textContent=hint.line.join(' ');h.append(v);if(hint.brilliant){const b=document.createElement('button');b.textContent='Lihat variasi pengorbanan';b.onclick=()=>cvOpenOpportunityReview({title:'Kandidat Brilian',playedSan:'Posisi saat ini',bestSan:hint.notation,priority:'Pembelajaran',review:hint.brilliant.review});h.append(b);}}}
 const item=entries.at(-1);cvGradeRender($('grade'),board,item,item,last?square(last[1]):null,null);
 const list=$('history');list.textContent='';for(let i=0;i<entries.length;i++){const e=entries[i],r=document.createElement('div');r.className='hist-row';r.append(cvGradeBadge(e.grade?.kind||'unrated'),document.createTextNode(e.full+(e.t===1?'. ':'… ')+e.san+' · '+(CV_GRADES[e.grade?.kind||'unrated']||CV_GRADES.unrated)[1]));const b=document.createElement('button');b.textContent='Review';b.onclick=()=>reviewEntry(i);r.append(b);list.append(r);}
 renderTactics();
}
function renderTactics(){
 const p=$('tactics');p.textContent='';p.hidden=!settings.tac;if(!settings.tac)return;
 const title=document.createElement('strong');title.textContent='Pelatih taktik';p.append(title);
 const data=cvTacAnalyze(position,orientation,hint),all=[...data.threats,...data.patterns];
 if(!outcome()&&position.t===orientation)for(const x of cvTacCandidates(position,hint))all.push(x);
 for(const x of all.slice(0,8)){const b=document.createElement('button');b.className='cv-tac-item';b.textContent=x.title+' · '+x.detail;b.onclick=()=>{if(x.move){const review=cvBuildOpportunityReview(position,x.move,uc(x.move));review.tacticalMarks={sources:x.sources.map(square),targets:x.targets.map(square)};cvOpenOpportunityReview({title:x.title,playedSan:'Posisi saat ini',bestSan:san(position,x.move),priority:'Pembelajaran',review});}else{marks=x;render();}};p.append(b);}
 if(!all.length){const s=document.createElement('small');s.textContent='Deteksi aktif. Belum ada pola yang memenuhi kriteria.';p.append(s);}
}
async function runAnalysis(job){
 stop();const id=epoch;working=true;$('engineState').textContent='Memuat Stockfish 19';render();
 let w=null;
 try{w=new CvWebEngine(settings);engine=w;await w.init();if(id!==epoch)return;$('engineState').textContent=w.name+' · '+w.resources.threads+' thread · '+w.resources.hash+' MB'+(w.resources.requested>w.resources.threads?' (browser tidak mendukung multi-thread)':'');await job(w,id);}
 catch(e){if(id===epoch){setNotice(String(e.message||e));$('engineState').textContent='Analisis belum tersedia';}}
 finally{if(id===epoch){if(w)w.close();engine=null;working=false;render();save();}}
}
async function gradeOne(w,id,i){
 const e=entries[i],p=undo[i];if(!e||!p)return;
 const r=await w.analyze(toFen(p),settings.depth,settings.seconds*1000,e.uci);if(id!==epoch)return;
 e.grade=r?cvGradeNativeResult({fen:toFen(p),uci:e.uci,depth:settings.depth},r):{kind:'unrated',depth:0};
}
async function suggest(w,id){if(!(autoMoveReady()||(settings.hint&&position.t===orientation&&!outcome())))return;const fen=toFen(position);const r=await w.analyze(fen,settings.depth,settings.seconds*1000,null);if(id===epoch&&fen===toFen(position))hint=cvHintValidate(fen,r);}
async function auto(i=-1){
 if(!((i>=0&&settings.grade)||(autoMoveReady()||(settings.hint&&position.t===orientation&&!outcome())))){render();return;}
 const fen=toFen(position),analysis=runAnalysis(async(w,id)=>{if(i>=0&&settings.grade)await gradeOne(w,id,i);if(id===epoch)await suggest(w,id);}),id=epoch;
 await analysis;
 if(id!==epoch||fen!==toFen(position)||!autoMoveReady())return;
 const move=hint?.move&&legal(position).find(m=>uc(m)===uc(hint.move));
 if(!move){pauseAutoMove();render();setNotice('Auto Move dihentikan: langkah legal belum tersedia.');return;}
 commitStudioMove(move);
}
function commitStudioMove(move){
 if(outcome())return false;const m=legal(position).find(x=>uc(x)===uc(move));if(!m)return false;
 stop();const e={uci:uc(m),san:san(position,m),t:position.t,full:position.full};undo.push(position);entries.push(e);redo=[];position=apply(position,m);last=m;selected=-1;save();render();auto(entries.length-1);return true;
}
function tap(i){
 if(outcome())return;
 const opts=selected>=0?legal(position).filter(m=>m[0]===selected&&m[1]===i):[];
 if(opts.length){let m=opts[0];if(opts.length>1){const q=prompt('Promosi: q (menteri), r, b, n','q');m=opts.find(x=>x[2]===q);if(!m)return;}if(autoMoveReady())pauseAutoMove();commitStudioMove(m);return;}
 selected=side(position.b[i])===position.t?i:-1;render();
}
function reviewEntry(i){
 const e=entries[i],p=undo[i];if(!e||!p)return;
 if(e.grade?.opportunity?.review){cvOpenOpportunityReview(e.grade.opportunity);return;}
 if(e.grade?.best){const m=legal(p).find(x=>uc(x)===e.grade.best);if(m){cvOpenOpportunityReview({title:(CV_GRADES[e.grade.kind]||CV_GRADES.unrated)[1],playedSan:e.san,bestSan:san(p,m),priority:'Review',review:cvBuildOpportunityReview(p,m,uc(m))});return;}}
 pauseAutoMove();runAnalysis(async(w,id)=>{await gradeOne(w,id,i);if(id===epoch){setNotice('Penilaian langkah '+e.san+' selesai.');}});
}
function load(p,sideValue=orientation){pauseAutoMove();stop();position=p;orientation=sideValue;undo=[];entries=[];redo=[];last=null;selected=-1;render();save();auto();}
$('undo').onclick=()=>{pauseAutoMove();stop();const r=cvUndoGroup(position,undo,entries,1);if(!r)return;position=r.position;redo.push(r.group);last=cvHistoryPrevious(position,undo,entries);selected=-1;render();save();auto();};
$('redo').onclick=()=>{pauseAutoMove();stop();const r=cvReplayGroup(position,redo.at(-1));if(!r)return;redo.pop();for(const s of r.steps){undo.push(s.before);entries.push(s.entry);last=s.move;}position=r.position;selected=-1;render();save();auto();};
$('flip').onclick=()=>{pauseAutoMove();stop();orientation=-orientation;selected=-1;render();save();auto();};
$('analyze').onclick=()=>{pauseAutoMove();return runAnalysis(async(w,id)=>{if(entries.length)await gradeOne(w,id,entries.length-1);if(id===epoch)await suggest(w,id);});};
$('reviewAll').onclick=()=>{pauseAutoMove();return runAnalysis(async(w,id)=>{for(let i=0;i<entries.length&&id===epoch;i++){if(!entries[i].grade?.depth)await gradeOne(w,id,i);if(id===epoch){setNotice('Review '+(i+1)+'/'+entries.length);render();save();}}if(id===epoch)await suggest(w,id);});};
$('reset').onclick=()=>load(parseFen(BASE_FEN));
$('fenLoad').onclick=()=>{try{load(validFen($('fen').value));}catch(e){setNotice(e.message);}};
$('fenCopy').onclick=()=>navigator.clipboard.writeText(toFen(position)).then(()=>setNotice('FEN disalin.')).catch(()=>{$('fen').select();});
for(const [id,key] of [['hintToggle','hint'],['gradeToggle','grade'],['tacToggle','tac'],['depth','depth'],['seconds','seconds'],['threads','threads'],['hash','hash']]){const e=$(id);if(e.type==='checkbox')e.checked=settings[key];else e.value=String(settings[key]);e.onchange=()=>{stop();settings[key]=e.type==='checkbox'?e.checked:Number(e.value);save();render();auto();};}
$('autoMoveToggle').checked=false;
function setLocalAuto(enabled,side){stop();autoMoveSide=side==='opponent'?'opponent':'bottom';$('autoMoveSide').value=autoMoveSide;autoMoveEnabled=enabled===true&&!document.hidden&&!outcome();$('autoMoveToggle').checked=autoMoveEnabled;render();auto();}
$('autoMoveToggle').onchange=()=>setLocalAuto($('autoMoveToggle').checked,$('autoMoveSide').value);
$('autoMoveSide').onchange=()=>setLocalAuto($('autoMoveToggle').checked,$('autoMoveSide').value);
chrome.tabs.getCurrent().then(t=>{localStudioTabId=t?.id??null;}).catch(()=>{});
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg?.target!=='cv-local-studio'||sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL('review-panel.html')||localStudioTabId===null||msg.tabId!==localStudioTabId)return;
 if(msg.action==='set')setLocalAuto(msg.enabled,msg.side);
 else if(msg.action!=='state')return;
 reply({ok:true,enabled:autoMoveEnabled,side:autoMoveSide,status:$('autoMoveStatus').textContent});
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&autoMoveEnabled){pauseAutoMove();stop();render();}});
window.addEventListener('pagehide',()=>{pauseAutoMove();stop();});
async function importFinishedPgn(source){
 if(autoMoveEnabled){pauseAutoMove();stop();render();}
 if(!/(?:^|\s)(1-0|0-1|1\/2-1\/2)\s*$/.test(source.trim()))throw Error('Impor hanya PGN dengan hasil pertandingan selesai.');const {Chess}=await import('./vendor/chess.js');const g=new Chess();g.loadPgn(source);const result=g.getHeaders().Result;if(!['1-0','0-1','1/2-1/2'].includes(result)||!source.trim().endsWith(result))throw Error('Hasil PGN tidak konsisten.');const moves=g.history({verbose:true});if(!moves.length||moves.length>500)throw Error('Riwayat tidak tersedia atau terlalu panjang.');let p=validFen(moves[0].before);const u=[],e=[];for(const x of moves){const token=x.from+x.to+(x.promotion||''),m=legal(p).find(y=>uc(y)===token);if(!m)throw Error('Langkah PGN tidak valid: '+token);u.push(p);e.push({uci:token,san:san(p,m),t:p.t,full:p.full});p=apply(p,m);}stop();undo=u;entries=e;redo=[];position=p;last=cvHistoryPrevious(p,u,e);selected=-1;render();save();setNotice('PGN selesai diimpor. Gunakan Nilai seluruh riwayat untuk review.');
}
$('pgnFile').onchange=async()=>{try{const file=$('pgnFile').files[0];if(!file||file.size>2e6)throw Error('Pilih PGN atau HTML maksimal 2 MB.');await importFinishedPgn(cvArchivePgn(await file.text(),file.name));}catch(e){setNotice(e.message);}};
$('lichessImport').onclick=async()=>{try{const raw=$('lichessHtml').value;if(!raw.trim()||raw.length>2e6)throw Error('Tempel HTML riwayat Lichess maksimal 2 MB.');const source=cvArchivePgn(raw,'lichess.html');await importFinishedPgn(source);}catch(e){setNotice(e.message);}};
$('worldImport').onclick=async()=>{try{const raw=$('worldHtml').value;if(!raw.trim()||raw.length>2e6)throw Error('Tempel HTML riwayat World Chess maksimal 2 MB.');const template=document.createElement('template');template.innerHTML=raw;await importFinishedPgn(cvWorldArchivePgn(template.content));}catch(e){setNotice(e.message);}};

let sourceCanvas=null,imageReview=null,templates=[];
try{const raw=JSON.parse(localStorage.getItem('cv-studio-theme')||'[]');if(Array.isArray(raw)&&raw.length===32)templates=raw;}catch{}
function crop(){if(!sourceCanvas)throw Error('Pilih screenshot terlebih dahulu.');const x=Number($('cropX').value),y=Number($('cropY').value),s=Number($('cropS').value);if(![x,y,s].every(Number.isFinite)||x<0||y<0||s<8||x+s>sourceCanvas.width||y+s>sourceCanvas.height)throw Error('Crop di luar gambar.');return {x,y,s};}
function drawCrop(){if(!sourceCanvas)return;const c=$('cropCanvas');c.width=sourceCanvas.width;c.height=sourceCanvas.height;c.hidden=false;const ctx=c.getContext('2d');ctx.drawImage(sourceCanvas,0,0);try{const q=crop();ctx.strokeStyle='#25d8f2';ctx.lineWidth=Math.max(2,c.width/350);ctx.strokeRect(q.x,q.y,q.s,q.s);}catch{}}
function feature(c,r,f){const a=document.createElement('canvas');a.width=a.height=40;const g=a.getContext('2d',{willReadFrequently:true}),z=c.s/8;g.drawImage(sourceCanvas,c.x+f*z,c.y+r*z,z,z,0,0,40,40);return CVRecognition.extract(g.getImageData(0,0,40,40).data,40);}
$('imageFile').onchange=async()=>{try{const file=$('imageFile').files[0];if(!file||file.size>20e6)throw Error('Pilih gambar maksimal 20 MB.');const im=await createImageBitmap(file),scale=Math.min(1,1600/Math.max(im.width,im.height));sourceCanvas=document.createElement('canvas');sourceCanvas.width=Math.round(im.width*scale);sourceCanvas.height=Math.round(im.height*scale);sourceCanvas.getContext('2d').drawImage(im,0,0,sourceCanvas.width,sourceCanvas.height);im.close();const s=Math.min(sourceCanvas.width,sourceCanvas.height);$('cropX').value=Math.floor((sourceCanvas.width-s)/2);$('cropY').value=Math.floor((sourceCanvas.height-s)/2);$('cropS').value=s;imageReview=null;$('importReview').hidden=true;drawCrop();setNotice('Atur X, Y dan Sisi agar kotak biru tepat pada papan.');}catch(e){setNotice(e.message);}};
for(const id of ['cropX','cropY','cropS','sourceSide'])$(id).onchange=()=>{imageReview=null;$('importReview').hidden=true;drawCrop();};
$('calibrate').onclick=()=>{try{const c=crop(),team=Number($('sourceSide').value),start=parseFen(BASE_FEN),t=[];for(let j=0;j<64;j++){const p=start.b[squareAt(j,team)],f=feature(c,j>>3,j&7);if(p!=='.'){if(f.occupancy!=='occupied')throw Error('Kalibrasi gagal pada '+square(squareAt(j,team)));t.push({p,feature:f,calibrated:true});}else if(f.occupancy==='occupied')throw Error('Gunakan posisi awal tanpa highlight.');}templates=t;localStorage.setItem('cv-studio-theme',JSON.stringify(t));setNotice('Kalibrasi tema tersimpan.');}catch(e){setNotice(e.message);}};
for(const p of '.KQRBNPkqrbnp')$('paint').add(new Option(p==='.'?'Kosong':GLYPH[p]+' '+cvReviewPieceName(p),p));
function renderImage(){const b=$('imageBoard'),team=Number($('sourceSide').value);b.textContent='';$('confirmImage').checked=false;for(let j=0;j<64;j++){const i=squareAt(j,team),v=imageReview[i],e=document.createElement('button');e.className='sq '+(((j>>3)+(j&7))%2?'dark':'light')+(v.uncertain?' uncertain':'');piece(e,v.p);e.title=square(i);e.onclick=()=>{imageReview[i]={p:$('paint').value,uncertain:false};renderImage();};b.append(e);}$('scanInfo').textContent=Object.values(imageReview).filter(x=>x.uncertain).length+' petak perlu dikoreksi. Pilih bidak pada daftar, lalu ketuk petak.';}
$('scan').onclick=()=>{try{if(!templates.length)throw Error('Kalibrasi satu kali menggunakan screenshot posisi awal dengan tema yang sama.');const c=crop(),team=Number($('sourceSide').value);imageReview={};for(let j=0;j<64;j++)imageReview[squareAt(j,team)]=CVRecognition.classify(feature(c,j>>3,j&7),templates);$('importReview').hidden=false;$('imageTurn').value='';renderImage();}catch(e){setNotice(e.message);}};
$('applyImage').onclick=()=>{try{if(!imageReview||!$('confirmImage').checked||!$('imageTurn').value||Object.values(imageReview).some(x=>x.uncertain))throw Error('Periksa dan koreksi semua petak, lalu pilih giliran.');const p=parseFen(BASE_FEN);p.b.fill('.');for(const [i,v] of Object.entries(imageReview))p.b[Number(i)]=v.p;p.t=$('imageTurn').value==='w'?1:-1;p.c=0;p.ep=-1;p.half=0;p.full=1;load(validFen(toFen(p)),Number($('sourceSide').value));$('importReview').hidden=true;setNotice('Posisi screenshot dimuat.');}catch(e){setNotice(e.message);}};
render();auto();
