'use strict';
/* Local review of the pre-move position; does not read or mutate live gameplay state. */
const CV_REVIEW_NAMES={p:'Pion',n:'Kuda',b:'Gajah',r:'Benteng',q:'Menteri',k:'Raja'};
function cvReviewPieceName(piece){return CV_REVIEW_NAMES[piece.toLowerCase()]||'Bidak';}
function cvReviewCapture(p,m){
 const victimIndex=m[3]==='ep'?m[1]+16*p.t:m[1],victim=p.b[victimIndex];
 if(!victim||victim==='.'||side(victim)!==-p.t)return null;
 return {square:square(victimIndex),piece:victim,attacker:p.b[m[0]],source:square(m[0]),destination:square(m[1]),enPassant:m[3]==='ep'};
}
function cvBuildOpportunityReview(root,best,raw){
 const primary=uc(best);
 const tokens=typeof raw==='string'?raw.trim().split(/\s+/).slice(0,10):[];
 const candidates=tokens[0]===primary?tokens:[primary];
 const moves=[],captures=[];let p=parseFen(toFen(root));
 for(const token of candidates){
  const m=legal(p).find(x=>uc(x)===token);if(!m)break;
  const capture=cvReviewCapture(p,m),i=moves.length;
  if(capture&&p.t===root.t)captures.push({...capture,step:i});
  moves.push(uc(m));p=apply(p,m);
 }
 return {fen:toFen(root),moves,captures,side:root.t};
}
function cvOpportunityCaptureSummary(review){
 const capture=review?.captures?.[0];if(!capture)return '';
 return (capture.step===0?'Penyerang: ':'Target taktis pada langkah '+(capture.step+1)+': ')+cvReviewPieceName(capture.attacker)+' '+capture.source+' → '+cvReviewPieceName(capture.piece)+' '+capture.square+(capture.enPassant?' (en passant)':'');
}
function cvOpportunityFrames(review){
 if(!review||typeof review.fen!=='string'||!Array.isArray(review.moves)||review.moves.length>10)return null;
 try{
  const root=parseFen(review.fen),frames=[],positions=[root];let p=root;
  for(const token of review.moves){
   const m=legal(p).find(x=>uc(x)===token);if(!m)break;
   frames.push({position:p,move:m,capture:cvReviewCapture(p,m),notation:san(p,m)});
   p=apply(p,m);positions.push(p);
  }
  if(!frames.length)return null;
  return {root,frames,positions};
 }catch{return null;}
}
function cvOpenOpportunityReview(o){
 const review=o?.review,model=cvOpportunityFrames(review);if(!model)return;
 const existing=document.getElementById('cvOpportunityReviewOverlay');if(existing)existing.remove();
 const overlay=document.createElement('div');overlay.id='cvOpportunityReviewOverlay';overlay.className='cv-review-overlay';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Tinjau kesempatan terlewat');
 const card=document.createElement('section');card.className='cv-review-card';
 const heading=document.createElement('header'),title=document.createElement('strong'),close=document.createElement('button');
 title.textContent='Tinjau kesempatan terlewat';close.type='button';close.textContent='Tutup';heading.append(title,close);card.append(heading);
 const intro=document.createElement('p');intro.className='cv-review-intro';intro.textContent=o.title+' · '+o.playedSan+' → '+o.bestSan+' · Prioritas '+o.priority;card.append(intro);
 const board=document.createElement('div');board.className='cv-review-board';board.setAttribute('role','img');card.append(board);
 const legend=document.createElement('div');legend.className='cv-review-legend';legend.innerHTML='<span><i class="source"></i>Penyerang / asal</span><span><i class="victim"></i>Bidak target</span><span><i class="dest"></i>Petak tujuan</span>';card.append(legend);
 const description=document.createElement('p');description.className='cv-review-description';description.setAttribute('aria-live','polite');card.append(description);
 const navigation=document.createElement('div');navigation.className='cv-review-nav';card.append(navigation);
 const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;navigation.append(b);return b;};
 let cursor=review.tacticalMarks?model.frames.length:0,orientation=model.root.t,closed=false;
 const first=button('Awal',()=>{cursor=0;draw();}),back=button('‹ Sebelumnya',()=>{cursor=Math.max(0,cursor-1);draw();}),next=button('Berikutnya ›',()=>{cursor=Math.min(model.frames.length,cursor+1);draw();}),flip=button('Putar',()=>{orientation=-orientation;draw();});
 const targetStep=model.frames.findIndex(frame=>frame.position.t===model.root.t&&frame.capture);
 const jump=button('Lihat target',()=>{cursor=targetStep;draw();});jump.hidden=targetStep<0;
 const variation=document.createElement('div');variation.className='cv-review-variation';card.append(variation);
 const note=document.createElement('p');note.className='cv-review-intro';note.textContent='Posisi sebelum langkah aktual. Variasi ini merupakan jalur Stockfish, bukan jaminan respons lawan. Papan permainan tidak diubah.';card.append(note);
 const remove=()=>{if(closed)return;closed=true;overlay.remove();document.removeEventListener('keydown',onKey);};
 const onKey=e=>{if(e.key==='Escape'){e.preventDefault();remove();}};
 close.onclick=remove;overlay.onclick=e=>{if(e.target===overlay)remove();};document.addEventListener('keydown',onKey);overlay.append(card);document.body.append(overlay);
 function draw(){
  board.textContent='';const pos=model.positions[cursor],frame=model.frames[cursor]||null,cap=frame?.capture;
  const toVisual=i=>{const j=(i>>4)*8+(i&7);return orientation===1?j:63-j;};
  for(let j=0;j<64;j++){
   const n=orientation===1?j:63-j,i=(n>>3)*16+(n&7),piece=pos.b[i],cell=document.createElement('div');
   cell.className='cv-review-square '+(((n>>3)+(n&7))%2?'dark':'light');
   if(frame&&i===frame.move[0])cell.classList.add('source');
   if(frame&&i===frame.move[1])cell.classList.add('dest');
   if(cap&&square(i)===cap.square)cell.classList.add('victim');
   if(review.tacticalMarks&&cursor===model.frames.length){if(review.tacticalMarks.sources.includes(square(i)))cell.classList.add('source');if(review.tacticalMarks.targets.includes(square(i)))cell.classList.add('victim');}
   if(piece!=='.'){
    const img=document.createElement('img');img.src='pieces/'+(side(piece)===1?'w':'b')+piece.toLowerCase()+'.png';img.alt='';
    img.onerror=()=>{if(img.parentNode){const glyph=document.createElement('span');glyph.className='cv-review-glyph';glyph.textContent=GLYPH[piece];img.replaceWith(glyph);}};
    cell.append(img);
   }
   const tag=document.createElement('small');tag.className='cv-review-coordinate';tag.textContent=(j%8===0?square(i)[1]:'')+(j>=56?square(i)[0]:'');cell.append(tag);board.append(cell);
  }
  if(frame){
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 800 800');svg.classList.add('cv-review-arrow');svg.setAttribute('aria-hidden','true');
   const xy=i=>{const v=toVisual(i);return [v%8*100+50,Math.floor(v/8)*100+50];};
   const [x1,y1]=xy(frame.move[0]),[x2,y2]=xy(frame.move[1]),dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len;
   const start=[x1+ux*25,y1+uy*25],end=[x2-ux*15,y2-uy*15],base=[end[0]-ux*26,end[1]-uy*26];
   const path=document.createElementNS(ns,'path');path.setAttribute('d','M '+start.join(' ')+' L '+base.join(' ')+' M '+(base[0]-uy*12)+' '+(base[1]+ux*12)+' L '+end.join(' ')+' L '+(base[0]+uy*12)+' '+(base[1]-ux*12));path.setAttribute('fill','none');path.setAttribute('stroke','#20d4ca');path.setAttribute('stroke-width','12');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');path.setAttribute('opacity','.92');svg.append(path);board.append(svg);
  }
  if(!frame)description.textContent=review.tacticalMarks?'Pola setelah langkah: '+o.title+' · Penyerang biru, target merah.':'Akhir variasi yang tersedia · '+cursor+'/'+model.frames.length;
  else if(cap)description.textContent='Langkah '+(cursor+1)+'/'+model.frames.length+' · '+(pos.t===model.root.t?'Sisi yang dianalisis':'Balasan lawan')+': '+cvReviewPieceName(cap.attacker)+' '+cap.source+' dapat mengambil '+cvReviewPieceName(cap.piece)+' '+cap.square+(cap.enPassant?' (en passant)':'')+' · '+frame.notation;
  else description.textContent='Langkah '+(cursor+1)+'/'+model.frames.length+' · '+(pos.t===model.root.t?'Sisi yang dianalisis':'Balasan lawan')+': '+cvReviewPieceName(pos.b[frame.move[0]])+' '+square(frame.move[0])+' → '+square(frame.move[1])+' · '+frame.notation;
  board.setAttribute('aria-label',description.textContent);
  back.disabled=first.disabled=cursor===0;next.disabled=cursor>=model.frames.length;jump.disabled=cursor===targetStep;
  variation.textContent='';model.frames.forEach((step,i)=>{const b=document.createElement('button');b.type='button';b.textContent=step.notation;b.className=i===cursor?'active':'';b.onclick=()=>{cursor=i;draw();};variation.append(b);});
 }
 draw();close.focus();
}
