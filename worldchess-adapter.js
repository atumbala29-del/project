'use strict';
// Read-only adapter for World Chess boards.
function cvWorldVisible(e){
 if(!e||!e.getClientRects().length)return false;
 const s=getComputedStyle(e);return s.visibility==='visible'&&s.display!=='none'&&e.closest('[aria-hidden="true"]')===null;
}
function cvWorldPracticeUi(){
 if(!cvWorldGameRoute(location.href))return false;
 const nodes=Array.from(document.querySelectorAll('button,[role="button"],[data-component],span')).filter(cvWorldVisible);
 const labels=nodes.map(e=>[e.textContent,e.getAttribute('aria-label'),e.getAttribute('title')].filter(Boolean).map(x=>x.trim().toLowerCase())).flat();
 const nonRated=labels.some(x=>/^(non[- ]rated|unrated|tidak berperingkat)$/.test(x));
 const bot=labels.some(x=>/^(computer|bot|ai opponent|play against computer|lawan bot|komputer)$/.test(x));
 const hint=labels.some(x=>/^(hint|petunjuk)$/.test(x));
 const undo=labels.some(x=>/^(undo|takeback|batalkan langkah)$/.test(x));
 return nonRated&&bot&&hint&&undo;
}
// World Chess uses div.cg-board, div.cg-piece and 0x88 square indexes.
// Coordinate labels are independent of the rotated piece layer.
function cvWorldSquareClass(raw){
 if(!/^(?:0|[1-9][0-9]{0,2})$/.test(String(raw)))return null;
 const n=Number(raw);
 if(n>=128||(n&0x88))return null;
 return 'square-'+((n&7)+1)+(8-(n>>4));
}
function cvWorldOrientation(board,layer){
 const m=getComputedStyle(layer).transform;
 let orientation;
 if(m==='none')orientation=1;
 else{
  try{
   const a=new DOMMatrixReadOnly(m);
   if(Math.abs(a.b)>.02||Math.abs(a.c)>.02||Math.abs(a.a-a.d)>.02||Math.abs(Math.abs(a.a)-1)>.02)return null;
   orientation=a.a>0?1:-1;
  }catch{return null;}
 }
 const labels=Array.from(board.querySelectorAll('.cg-titles .row span')).map(e=>e.textContent.trim()).join('');
 if(labels&&labels!==(orientation===1?'abcdefgh':'hgfedcba'))return null;
 return orientation;
}
function cvWorldSnapshot(){
 if(!cvWorldPracticeUi())return null;
 const boards=Array.from(document.querySelectorAll('div.cg-board[data-cg-type="board"]')).filter(b=>cvWorldVisible(b)&&b.getBoundingClientRect().width>=100);
 if(boards.length!==1)return null;
 const board=boards[0],r=board.getBoundingClientRect();
 if(Math.abs(r.width-r.height)>Math.max(2,r.width*.02))return null;
 const pieces=Array.from(board.querySelectorAll('div.cg-piece[data-cg-type="piece"][data-square]')).filter(e=>cvWorldVisible(e)&&!e.classList.contains('ghost'));
 if(pieces.length<2||pieces.length>32)return null;
 const layer=pieces[0].parentElement?.parentElement;
 if(!layer||layer.parentElement!==board||pieces.some(e=>e.parentElement?.parentElement!==layer))return null;
 const orientation=cvWorldOrientation(board,layer);
 if(!orientation)return null;
 const classes=[];
 for(const el of pieces){
  if(el.classList.contains('dragging')||el.classList.contains('dragged'))return null;
  const roles=Array.from(el.classList).filter(c=>/^[wb][kqrbnp]$/.test(c)),square=cvWorldSquareClass(el.getAttribute('data-square'));
  if(roles.length!==1||!square)return null;
  classes.push([roles[0],square]);
 }
 const placement=cvDomPlacement(classes);if(!placement)return null;
 return {board,placement,orientation,mode:'computer',key:placement+'|'+orientation+'|computer'};
}
