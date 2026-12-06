'use strict';
// Allow any route under chess.com, worldchess.com, and lichess.org.
function cvReviewMode(url){
 try{
  const u=new URL(url);
  return /^\/analysis\b/i.test(u.pathname)?'review':'computer';
 }catch{return 'computer';}
}
function cvReviewUrl(url){
 try{
  const u=new URL(url);
  return u.protocol==='https:'&&/^(?:(?:www|m)\.)?chess\.com$/i.test(u.hostname)&&/^\/(?:game\/(?:live\/|daily\/|computer\/)?\d+|play\/(?:online|computer)|analysis\/game\/)/i.test(u.pathname);
 }catch{return false;}
}
function cvWorldGameRoute(url){
 try{
  const u=new URL(url);
  return u.protocol==='https:'&&/(?:^|\.)worldchess\.com$/.test(u.hostname)&&!u.username&&!u.password;
 }catch{return false;}
}
function cvLichessRoute(url){
 try{
  const u=new URL(url);
  return u.protocol==='https:'&&/(?:^|\.)lichess\.org$/.test(u.hostname)&&!u.username&&!u.password;
 }catch{return false;}
}
function cvCandidateUrl(url){
 try{
  const u=new URL(url);
  if(u.protocol!=='https:')return false;
  if(/^(?:www\.)?lichess\.org$/i.test(u.hostname))return /^\/[a-zA-Z0-9]{8,12}(?:\/(?:white|black))?\/?$/.test(u.pathname)||/^\/(?:analysis|training|practice)\b/i.test(u.pathname);
  if(/^(?:www\.)?worldchess\.com$/i.test(u.hostname))return /^\/game\//i.test(u.pathname);
  if(/^(?:(?:www|m)\.)?chess\.com$/i.test(u.hostname))return /^\/(?:game\/(?:live\/|daily\/|computer\/)?\d+|play\/(?:online|computer)|analysis\/game\/)/i.test(u.pathname);
  return false;
 }catch{return false;}
}
function cvShortcutSite(url){
 try{
  const u=new URL(url);
  return u.protocol==='https:'&&/^(?:(?:www|m)\.)?(?:chess\.com|worldchess\.com|lichess\.org)$/i.test(u.hostname);
 }catch{return false;}
}
function cvDomPlacement(classes){
 const b=Array(64).fill('.');let n=0;
 for(const tokens of classes){
  const t=Array.from(tokens),piece=t.filter(x=>/^[wb][kqrbnp]$/.test(x)),sq=t.filter(x=>/^square-[1-8][1-8]$/.test(x));
  if(piece.length!==1||sq.length!==1)return null;
  const file=Number(sq[0].slice(-2,-1))-1,rank=Number(sq[0].slice(-1)),i=(8-rank)*8+file;
  if(b[i]!=='.')return null;
  b[i]=piece[0][0]==='w'?piece[0][1].toUpperCase():piece[0][1];n++;
 }
 if(n<2||n>32||b.filter(x=>x==='K').length!==1||b.filter(x=>x==='k').length!==1)return null;
 const rows=[];for(let r=0;r<8;r++){let row='',empty=0;for(let c=0;c<8;c++){const p=b[r*8+c];if(p==='.')empty++;else{if(empty)row+=empty;empty=0;row+=p;}}if(empty)row+=empty;rows.push(row);}
 return rows.join('/');
}
function cvDomTransition(previous,placement){
 if(!previous)return null;
 const moves=legal(previous).filter(m=>toFen(apply(previous,m)).split(' ')[0]===placement);
 if(moves.length!==1)return null;
 return {before:previous,move:moves[0],position:apply(previous,moves[0])};
}

// Recover missed snapshots only through legal continuations. Search at most
// three plies, with a fixed work budget; ambiguous or unfinished searches fail closed.
function cvDomAdvance(previous,target,allowTwo){
 if(!previous)return null;
 const direct=cvDomTransition(previous,target);
 if(direct)return {...direct,steps:[direct]};
 if(!allowTwo)return null;
 let work=0;
 for(const depth of [2,3]){
  let found=null,ambiguous=false,exhausted=false;
  function visit(p,steps,remaining){
   if(ambiguous||exhausted)return;
   for(const m of legal(p)){
    if(++work>60000){exhausted=true;return;}
    const position=apply(p,m),step={before:p,move:m,position};
    if(remaining===1){
     if(toFen(position).split(' ')[0]!==target)continue;
     if(found){ambiguous=true;return;}
     found={...step,steps:[...steps,step]};
    }else visit(position,[...steps,step],remaining-1);
    if(ambiguous||exhausted)return;
   }
  }
  visit(previous,[],depth);
  if(ambiguous||exhausted)return null;
  if(found)return found;
 }
 return null;
}

// Restore exact metadata from a complete legal SAN sequence, never from placement alone.
function cvDomSanToken(value){
 const glyph={'♔':'K','♚':'K','♕':'Q','♛':'Q','♖':'R','♜':'R','♗':'B','♝':'B','♘':'N','♞':'N','♙':'','♟':''};
 return String(value||'').replace(/[♔♚♕♛♖♜♗♝♘♞♙♟]/g,c=>glyph[c]).replace(/[\uFE0E\uFE0F\u200B\u00A0]/g,'').replace(/\s+/g,'').replace(/^\d+\.{1,3}/,'').replace(/0/g,'O').replace(/[+#?!]+$/,'');
}
// Distinguish an ordinary back-rank piece move from an incomplete promotion.
function cvDomFigurineToken(raw,role){
 const token=cvDomSanToken(raw);
 if(!token)return null;
 if(/^O-O(?:-O)?$/.test(token)||/^[KQRBN]/.test(token)||token.includes('=')){
  return /=$/.test(token)&&/^[QRBN]$/.test(role||'')?token+role:token;
 }
 if(role==='P')return /^(?:[a-h]x|x)?[a-h][18]$/.test(token)?'~'+token:token;
 if(role==='~')return '~'+token;
 if(/^[KQRBN]$/.test(role||'')){
  const marked=role+token;
  return /^[QRBN]$/.test(role)&&/^(?:[a-h]x|x)?[a-h][18]$/.test(token)?'~'+marked:marked;
 }
 return token;
}
function cvDomHistoryTokenValid(raw){
 if(typeof raw!=='string')return false;
 const token=cvDomSanToken(raw.replace(/^~/,''));
 return /^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)$/.test(token);
}
// A tilde denotes a move with an unlabelled figurine or a potentially ambiguous promotion.
// Never invent its piece: search legal matches with a strict branching budget.
function cvDomReplay(tokens,target,start=null,budget=null){
 if(!Array.isArray(tokens)||!tokens.length||tokens.length>600)return null;
 let states=[{position:start||parseFen(BASE_FEN),steps:[]}],work=0;
 for(const raw of tokens){
  if(typeof raw!=='string')return null;
  const unknown=raw.startsWith('~'),token=cvDomSanToken(unknown?raw.slice(1):raw);
  if(!/^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)$/.test(token))return null;
  const next=[];
  for(const st of states){
   const p=st.position;
   for(const m of legal(p)){
    if(++work>60000||(budget&&--budget.remaining<0))return null;
    // SAN preserves capture, origin disambiguation, promotion and castling.
    const s=cvDomSanToken(san(p,m));
    // Figurine notation may omit the origin file for pawn captures (xc3).
    // Resolve only through legal pawn captures, then require a unique board match.
    const compactPawn=/^x[a-h][1-8](?:=[QRBN])?$/.test(token)&&/^[a-h]x/.test(s)&&s.slice(1)===token;
    const promotion=s.match(/^((?:[a-h]x)?[a-h][18])=([QRBN])$/);
    let compactPromotion=false;
    if(unknown&&promotion){
     const base=promotion[1],short=base.replace(/^[a-h](?=x)/,'');
     const role=/^[QRBN]/.test(token)?token[0]:'';
     const candidate=role?token.slice(1):token;
     compactPromotion=(!role||role===promotion[2])&&(candidate===base||candidate===short);
    }
    if(s!==token&&!compactPawn&&!compactPromotion&&(!unknown||s.replace(/^[KQRBN]/,'')!==token))continue;
    const position=apply(p,m);
    next.push({position,steps:[...st.steps,{before:p,move:m,position}]});
    if(next.length>64)return null;
   }
  }
  if(!next.length)return null;
  states=next;
 }
 const matches=states.filter(st=>toFen(st.position).split(' ')[0]===target);
 return matches.length===1?matches[0]:null;
}
// A verified checkpoint can bridge missing earlier history. Replay candidate
// suffixes from that exact FEN, not from an invented board or move counter.
function cvDomResumeHistory(previous,target,histories){
 if(!previous||!Array.isArray(histories))return null;
 const budget={remaining:60000},seen=new Set();
 let found=null;
 for(const tokens of histories.slice(0,8)){
  if(!Array.isArray(tokens)||!tokens.length||tokens.length>600)continue;
  // The absolute ply index covers long complete lists with a damaged prefix.
  // Short trailing windows cover lists truncated by the website.
  const ply=(previous.full-1)*2+(previous.t===-1?1:0);
  const starts=new Set();
  if(ply>=0&&ply<tokens.length)starts.add(ply);
  for(let n=1;n<=Math.min(24,tokens.length);n++)starts.add(tokens.length-n);
  for(const start of starts){
   const tail=tokens.slice(start);
   if(!tail.every(cvDomHistoryTokenValid))continue;
   const key=tail.join(' ');
   if(seen.has(key))continue;
   seen.add(key);
   const replay=cvDomReplay(tail,target,previous,budget);
   if(budget.remaining<0)return null;
   if(!replay)continue;
   if(found&&(toFen(found.position)!==toFen(replay.position)||found.steps.map(x=>uc(x.move)).join(' ')!==replay.steps.map(x=>uc(x.move)).join(' ')))return null;
   found=replay;
  }
 }
 return found;
}
function cvDomRecover(previous,target,mode,histories){
 if(Array.isArray(histories)){
  let found=null;
  for(const tokens of histories.slice(0,8)){
   const replay=cvDomReplay(tokens,target);if(!replay)continue;
   if(found&&(toFen(found.position)!==toFen(replay.position)||found.steps.map(x=>uc(x.move)).join(' ')!==replay.steps.map(x=>uc(x.move)).join(' ')))return null;
   found=replay;
  }
  if(found)return found;
 }
 if(previous&&toFen(previous).split(' ')[0]===target)return {position:previous,steps:[]};
 if(previous){
  const resumed=cvDomResumeHistory(previous,target,histories);
  if(resumed)return resumed;
 }
 if(target===BASE_FEN.split(' ')[0])return {position:parseFen(BASE_FEN),steps:[]};
 return cvDomAdvance(previous||parseFen(BASE_FEN),target,mode==='computer');
}

// Immediate legal captures after a verified opponent mistake. The local exchange
// estimate is a filter, not a guarantee of a win or a replacement for Stockfish.
function cvDomPunishCaptures(p,team,step,grade){
 if(!p||p.t!==team||!step||step.before.t!==-team||!grade||grade.depth<8||!['mistake','blunder'].includes(grade.kind))return [];
 if(toFen(apply(step.before,step.move))!==toFen(p))return [];
 const bestByTarget=new Map();
 for(const m of legal(p,true)){
  const target=m[3]==='ep'?m[1]+16*team:m[1];
  if(side(p.b[target])!==-team||p.b[target].toLowerCase()==='k')continue;
  const gain=exchangeGain(p,m);
  if(gain<100)continue;
  const previous=bestByTarget.get(target);
  if(!previous||gain>previous.gain)bestByTarget.set(target,{source:square(m[0]),target:square(target),attacker:p.b[m[0]],victim:p.b[target],gain,notation:san(p,m),uci:uc(m)});
 }
 return [...bestByTarget.values()].sort((a,b)=>b.gain-a.gain).slice(0,3);
}

// Voice semantics are derived from a verified legal move, not from coordinates alone.
// SAN is supplied by cvHintValidate; its suffix is the result of applying that move.
function cvDomVoiceMove(position,move,notation){
 if(!position||!Array.isArray(move))return null;
 const [f,t,promotion,flag]=move;
 const piece=position.b[f]?.toLowerCase(),victimIndex=flag==='ep'?t+16*position.t:t;
 const victim=position.b[victimIndex]?.toLowerCase();
 if(!/^[pnbrqk]$/.test(piece||'')||!on(f)||!on(t)||!victim)return null;
 const result={from:square(f),to:square(t),piece,promotion:promotion||'',capture:victim==='.'?null:{piece:victim,square:square(victimIndex)},castle:flag==='castle'?{side:t>f?'short':'long',rook:square(t>f?f+3:f-4)}:null,enPassant:flag==='ep',check:notation?.endsWith('#')?'mate':notation?.endsWith('+')?'check':''};
 return result;
}

// Shared page-local shortcut codec.
var CV_SHORTCUT_DEFAULTS={connectKey:'k:6:c',disconnectKey:'k:6:d',voiceRepeatKey:'k:0:control'};
function cvShortcutValid(v){return typeof v==='string'&&(v==='off'||/^k:(?:[0-9]|1[0-5]):[^\r\n]{1,40}$/.test(v)||/^m:(?:[0-9]|1[0-5]):[0-4]$/.test(v)||/^w:(?:[0-9]|1[0-5]):[udlr]$/.test(v));}
function cvShortcutNormalize(v,fallback){if(cvShortcutValid(v))return v;if(typeof v==='string'&&/^(Control|F8|F9)$/.test(v))return 'k:0:'+v.toLowerCase();return fallback;}
function cvShortcutSettings(s){const out={};for(const k of Object.keys(CV_SHORTCUT_DEFAULTS)){const v=cvShortcutNormalize(s?.[k],CV_SHORTCUT_DEFAULTS[k]);out[k]=v!=='off'&&Object.values(out).includes(v)?'off':v;}return out;}
function cvShortcutModifiers(e){return (e.ctrlKey?1:0)|(e.altKey?2:0)|(e.shiftKey?4:0)|(e.metaKey?8:0);}
function cvShortcutEvent(e,type){
 let m=cvShortcutModifiers(e);
 if(type==='key'){const k=String(e.key||'').toLowerCase();if(!k||['unidentified','dead','process'].includes(k))return null;const bit={control:1,alt:2,shift:4,meta:8}[k]||0;const v='k:'+(m&~bit)+':'+k;return cvShortcutValid(v)?v:null;}
 if(type==='mouse'&&Number.isInteger(e.button)&&e.button>=0&&e.button<=4)return 'm:'+m+':'+e.button;
 if(type==='wheel'){const x=e.deltaX||0,y=e.deltaY||0;if(!x&&!y)return null;return 'w:'+m+':'+(Math.abs(y)>=Math.abs(x)?(y<0?'u':'d'):(x<0?'l':'r'));}
 return null;
}
function cvShortcutLabel(v){if(!cvShortcutValid(v)||v==='off')return 'Nonaktif';const [type,m,...rest]=v.split(':'),key=rest.join(':'),mods=[['Ctrl',1],['Alt',2],['Shift',4],['Meta',8]].filter(x=>Number(m)&x[1]).map(x=>x[0]);const name=type==='m'?['Klik kiri','Klik tengah','Klik kanan','Mouse Back','Mouse Forward'][Number(key)]:type==='w'?{u:'Scroll atas',d:'Scroll bawah',l:'Scroll kiri',r:'Scroll kanan'}[key]:({control:'Ctrl',alt:'Alt',shift:'Shift',meta:'Meta',' ':'Space'}[key]||key.toUpperCase());return [...mods,name].join(' + ');}

// Floating controls are limited to explicit practice pages. No live or rated game IDs.
function cvMobileHudRoute(url){
 try{
  const u=new URL(url);
  if(u.protocol!=='https:'||u.username||u.password)return false;
  if(/^(?:(?:www|m)\.)?chess\.com$/i.test(u.hostname))return /^\/play\/computer(?:\/[a-z0-9._-]+)?\/?$/i.test(u.pathname);
  if(/^(?:www\.)?worldchess\.com$/i.test(u.hostname))return /^\/game\//i.test(u.pathname);
  if(/^(?:www\.)?lichess\.org$/i.test(u.hostname))return /^\/practice(?:\/|$)/i.test(u.pathname);
  return false;
 }catch{return false;}
}
