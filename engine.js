/* Minimal original chess rules + alpha-beta analysis engine. No third-party code. */
'use strict';
const FILES='abcdefgh';
const DIR={q:[-17,-16,-15,-1,1,15,16,17],n:[-33,-31,-18,-14,14,18,31,33],b:[-17,-15,15,17],r:[-16,-1,1,16],k:[-17,-16,-15,-1,1,15,16,17]};
const GLYPH={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟︎','.':''};
const BASE_FEN='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const on=i=>i>=0&&i<128&&!(i&0x88);
const side=p=>!p||p==='.'?0:p===p.toUpperCase()?1:-1;
const square=i=>FILES[i&7]+(8-(i>>4));
const index=s=>(8-Number(s[1]))*16+FILES.indexOf(s[0]);
const uc=m=>square(m[0])+square(m[1])+(m[2]||'');
function parseFen(fen){
  const parts=fen.trim().split(/\s+/), b=Array(128).fill('.');
  if(parts.length<4||!/^[wb]$/.test(parts[1])||!/^(-|K?Q?k?q?)$/.test(parts[2])||!/^(-|[a-h][36])$/.test(parts[3]))throw Error('Invalid FEN metadata');
  if ((parts[4] !== undefined && !/^\d+$/.test(parts[4])) ||
      (parts[5] !== undefined && !/^[1-9]\d*$/.test(parts[5])) ||
      !Number.isSafeInteger(Number(parts[4] || 0)) || !Number.isSafeInteger(Number(parts[5] || 1))) throw Error('Invalid FEN move counters');
  const ranks=parts[0].split('/');if(ranks.length!==8)throw Error('FEN needs 8 ranks');
  ranks.forEach((row,r)=>{let c=0;for(const p of row){if(/^[1-8]$/.test(p))c+=Number(p);else{if(!/^[prnbqkPRNBQK]$/.test(p)||c>=8)throw Error('Invalid FEN rank');b[16*r+c++]=p;}}if(c!==8)throw Error('Invalid FEN rank');});
  if(b.filter(x=>x==='K').length!==1||b.filter(x=>x==='k').length!==1)throw Error('Exactly two kings are required');
  const c=(parts[2].includes('K')?1:0)|(parts[2].includes('Q')?2:0)|(parts[2].includes('k')?4:0)|(parts[2].includes('q')?8:0);
  return {b,t:parts[1]==='w'?1:-1,c,ep:parts[3]==='-'?-1:index(parts[3]),half:Number(parts[4]||0),full:Number(parts[5]||1)};
}
function toFen(s){const ranks=[];for(let r=0;r<8;r++){let row='',empty=0;for(let f=0;f<8;f++){const p=s.b[r*16+f];if(p==='.')empty++;else{if(empty)row+=empty;empty=0;row+=p;}}if(empty)row+=empty;ranks.push(row);}
 const c=(s.c&1?'K':'')+(s.c&2?'Q':'')+(s.c&4?'k':'')+(s.c&8?'q':'');return ranks.join('/')+' '+(s.t===1?'w':'b')+' '+(c||'-')+' '+(s.ep<0?'-':square(s.ep))+' '+s.half+' '+s.full;
}
function attacked(s,target,by){for(let f=0;f<128;f++){if(!on(f)||side(s.b[f])!==by)continue;const p=s.b[f].toLowerCase();if(p==='p'){if(target===f-16*by-1||target===f-16*by+1)return true;continue;}for(const d of (DIR[p]||DIR.k)){for(let t=f+d;on(t);t+=d){if(t===target)return true;if(s.b[t]!=='.'||p==='n'||p==='k')break;}}}return false;}
const checked=(s,color=s.t)=>attacked(s,s.b.indexOf(color===1?'K':'k'),-color);
function apply(s,m){const [f,t,promo,flag]=m,b=s.b.slice(),piece=b[f],captured=b[t];let c=s.c;b[f]='.';b[t]=promo?(s.t===1?promo.toUpperCase():promo):piece;if(flag==='ep')b[t+16*s.t]='.';if(flag==='castle'){const rf=t>f?f+3:f-4,rt=t>f?f+1:f-1;b[rt]=b[rf];b[rf]='.';}if(piece==='K')c&=~3;if(piece==='k')c&=~12;const rb={119:1,112:2,7:4,0:8};if(piece.toLowerCase()==='r')c&=~(rb[f]||0);if(captured.toLowerCase()==='r')c&=~(rb[t]||0);return {b,t:-s.t,c,ep:piece.toLowerCase()==='p'&&Math.abs(t-f)===32?(t+f)/2:-1,half:piece.toLowerCase()==='p'||captured!=='.'||flag==='ep'?0:s.half+1,full:s.full+(s.t===-1?1:0)};}
function pseudo(s,onlyCapture=false){const out=[];for(let f=0;f<128;f++){if(!on(f)||side(s.b[f])!==s.t)continue;const p=s.b[f].toLowerCase();const add=(t,flag='')=>{if(s.b[t].toLowerCase()==='k')return;if(p==='p'&&(t>>4===0||t>>4===7))for(const q of ['q','r','b','n'])out.push([f,t,q,flag]);else out.push([f,t,'',flag]);};if(p==='p'){const t=f-16*s.t;if(on(t)&&s.b[t]==='.'&&!onlyCapture){add(t);const u=t-16*s.t;if((f>>4)===(s.t===1?6:1)&&s.b[u]==='.')add(u);}for(const d of [-1,1]){const u=t+d;if(!on(u))continue;if(side(s.b[u])===-s.t)add(u);else if(u===s.ep&&(u>>4)===(s.t===1?2:5)&&s.b[u]==='.'&&s.b[u+16*s.t]===(s.t===1?'p':'P'))add(u,'ep');}}else{for(const d of(DIR[p]||DIR.k))for(let t=f+d;on(t);t+=d){if(side(s.b[t])===s.t)break;if(!onlyCapture||s.b[t]!=='.')add(t);if(s.b[t]!=='.'||p==='n'||p==='k')break;}if(p==='k'&&!onlyCapture){const home=s.t===1?116:4,rook=s.t===1?'R':'r',bits=s.t===1?[1,2]:[4,8];if(f===home&&!checked(s)){if((s.c&bits[0])&&s.b[f+3]===rook&&s.b[f+1]==='.'&&s.b[f+2]==='.'&&!attacked(s,f+1,-s.t)&&!attacked(s,f+2,-s.t))add(f+2,'castle');if((s.c&bits[1])&&s.b[f-4]===rook&&s.b[f-1]==='.'&&s.b[f-2]==='.'&&s.b[f-3]==='.'&&!attacked(s,f-1,-s.t)&&!attacked(s,f-2,-s.t))add(f-2,'castle');}}}}
 return out;}
function legal(s,onlyCapture=false){return pseudo(s,onlyCapture).filter(m=>!checked(apply(s,m),s.t));}
function legalEpSquare(s) {
  let ep = -1;
  if (s.ep >= 0 && (s.ep >> 4) === (s.t === 1 ? 2 : 5) && s.b[s.ep] === '.') {
    const victim = s.ep + 16 * s.t;
    if (s.b[victim] === (s.t === 1 ? 'p' : 'P')) {
      for (const from of [victim - 1, victim + 1]) {
        if (on(from) && s.b[from] === (s.t === 1 ? 'P' : 'p') &&
            !checked(apply(s, [from, s.ep, '', 'ep']), s.t)) ep = s.ep;
      }
    }
  }
  return ep;
}
function positionKey(s) {
  return [s.b.join(''), s.t, s.c, legalEpSquare(s)].join('/');
}
function historyCounts(s, past) {
  const counts = new Map();
  const start = Math.max(0, past.length - s.half);
  for (let i = start; i < past.length; i++) {
    const k = positionKey(past[i]);
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  return counts;
}
function insufficientMaterial(s) {
  let knights = 0, bishops = 0, colors = 0;
  for (let i = 0; i < 120; i++) {
    if (!on(i)) continue;
    switch (s.b[i].toLowerCase()) {
      case 'p': case 'r': case 'q': return false;
      case 'n': knights++; break;
      case 'b': bishops++; colors |= 1 << (((i >> 4) + (i & 7)) & 1); break;
    }
  }
  return knights ? knights + bishops <= 1 : colors !== 3;
}
function drawReason(s, counts) {
  if (insufficientMaterial(s)) return 'material tidak cukup';
  if (s.half >= 100) return 'aturan 50 langkah';
  if (s.half >= 4 && counts && counts.get(positionKey(s)) >= 2) return 'pengulangan tiga kali';
  return '';
}
function gameOutcome(s, moves, counts) {
  if (!moves.length) return checked(s) ? (s.t === 1 ? 'Hitam' : 'Putih') + ' menang · skakmat' : 'Remis · pat';
  const reason = drawReason(s, counts);
  return reason ? 'Remis · ' + reason : '';
}
/* Evaluate an exchange on its square. Each recapture removes a piece and
   exposes new rays. Pinned defenders and unsafe king captures are illegal. */
function exchangeGain(position, move) {
  const target = move[1], captured = position.b[target].toLowerCase();
  const gain = (move[3] === 'ep' ? val.p : val[captured] || 0) + (move[2] ? val[move[2]] - val.p : 0);
  if (!gain) return 0;
  const next = apply(position, move);
  let reply = null, cheapest = Infinity;
  for (const candidate of pseudo(next, true)) {
    if (candidate[1] !== target || (candidate[2] && candidate[2] !== 'q')) continue;
    const piece = next.b[candidate[0]].toLowerCase();
    const cost = piece === 'k' ? 20000 : val[piece];
    if (cost < cheapest && !checked(apply(next, candidate), next.t)) {
      reply = candidate;
      cheapest = cost;
    }
  }
  return gain - (reply ? Math.max(0, exchangeGain(next, reply)) : 0);
}
function san(s,m){const [f,t,promo,flag]=m,p=s.b[f].toUpperCase(),capture=s.b[t]!=='.'||flag==='ep';let text='';if(flag==='castle')text=t>f?'O-O':'O-O-O';else{if(p!=='P'){text=p;const other=legal(s).filter(x=>x[0]!==f&&x[1]===t&&s.b[x[0]]===s.b[f]);if(other.length)text+=!other.some(x=>(x[0]&7)===(f&7))?square(f)[0]:!other.some(x=>(x[0]>>4)===(f>>4))?square(f)[1]:square(f);}else if(capture)text=square(f)[0];text+=(capture?'x':'')+square(t)+(promo?'='+promo.toUpperCase():'');}const n=apply(s,m);return text+(checked(n)?legal(n).length?'+':'#':'');}
const val={p:100,n:315,b:330,r:500,q:950,k:0};
function evaluate(s){let score=0;for(let i=0;i<128;i++){if(!on(i))continue;const p=s.b[i];if(p==='.')continue;const typ=p.toLowerCase(),team=side(p),r=team===1?7-(i>>4):i>>4,file=i&7;const center=(3.5-Math.abs(3.5-file))+(3.5-Math.abs(3.5-(i>>4)));let bonus=0;
if(typ==='p')bonus=4*r+center*2;
else if(typ==='n')bonus=center*10;
else if(typ==='b')bonus=center*5;
else if(typ==='q')bonus=center*1;
else if(typ==='k')bonus=-center*6;
score+=team*(val[typ]+bonus);}return score*s.t;}
let nodes=0;const TT=new Map();
function key(s){return s.b.join('')+':'+s.t+':'+s.c+':'+s.ep;}
function ordering(s,m){const victim=s.b[m[1]];const a=s.b[m[0]].toLowerCase();return (victim!=='.'?10000+val[victim.toLowerCase()]*10-val[a]:0)+(m[2]?9000:0);}
function qsearch(s,a,b,depth){nodes++;const inCheck=checked(s);const stand=evaluate(s);if(depth<=0)return stand;if(!inCheck){if(stand>=b)return b;if(stand>a)a=stand;}let moves=legal(s,!inCheck).sort((x,y)=>ordering(s,y)-ordering(s,x));if(!moves.length){if(inCheck)return -30000+depth;return a;}for(const m of moves){let v=-qsearch(apply(s,m),-b,-a,depth-1);if(v>=b)return b;if(v>a)a=v;}return a;}
function search(s,depth,a,b,ply){nodes++;if(s.half>=100)return 0;const h=key(s),cached=TT.get(h);if(cached&&cached.depth>=depth)return cached.score;if(depth===0)return qsearch(s,a,b,4);const moves=legal(s).sort((x,y)=>ordering(s,y)-ordering(s,x));if(moves.length===0)return checked(s)?-30000+ply:0;let best=-32000,bestMove=null;for(const m of moves){const score=-search(apply(s,m),depth-1,-b,-a,ply+1);if(score>best){best=score;bestMove=m;}if(score>a)a=score;if(a>=b)break;}if(TT.size<30000&&bestMove)TT.set(h,{depth,score:best});return best;}
function analyzePosition(s,depth){nodes=0;TT.clear();const moves=legal(s);if(!moves.length)return null;let best=null,score=-32000;for(const m of moves.sort((a,b)=>ordering(s,b)-ordering(s,a))){const n=apply(s,m),cur=-search(n,depth-1,-32000,32000,1);if(cur>score){score=cur;best=m;}}return{move:best,score,nodes,depth};}
