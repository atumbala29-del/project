/* Chess Vision Mobile V2.3.9: selectable Kestrel and UCI engines; offline board analysis.
 * Board orientation and player color are deliberately independent.
 * Retains original Kestrel WASM and supports Stockfish 19 native UCI on Android.
 */
'use strict';
const $ = id => document.getElementById(id);
let game = parseFen(BASE_FEN);
let boardOrientation = 1;           // 1 = white at bottom, -1 = black at bottom
let humanColor = 1;                 // 1 = play white, -1 = play black, 0 = both sides
let undoStack = [];
let redoStack = [];
let moveList = [];
let selection = -1;
let previousMove = null;
let bestResult = null;
let busy = false;
let autoTimer = null;
let generation = 0;
let editing = false;
let draft = null;
let savedDraft = null;
let editFrom = -1;
let editorTool = 'move';
let paletteColor = 1;
let promotionChoices = null;
let newColor = 1;
let dialogType = '';
let engineWorker = null;
let activeSearch = null;
// Pointer-driven chess dragging. Only actual legal moves can change a game.
let dragGesture = null;
let suppressPointerClickUntil = 0;
let moveAnimation = null;
// Total bot thinking time for the entire match. Human thinking never consumes it.
let botTimeLimit = 30000;              // milliseconds; 0 means unlimited
let botClockLeft = 30000;
let botClockStarted = 0;
let botClockStartWall = 0;
let botClockTicker = null;
let botClockExpired = false;
let activeBudgetMs = 0;
let searchWatchdog = null;
let progressCandidate = null;
let progressDetails = null;
// Keep a real time buffer for transport latency, Android scheduling and fast endgame moves.
const CLOCK_RESERVE_MS = 1250;
const MIN_SEARCH_MS = 45;

// OFFLINE TRAINING OPPONENT ONLY: optional small inaccuracies for practice.
// Default remains optimal search. Never claim this prevents losses or defeats
// another chess service's fair-play checks.
const PRACTICE_KEY = 'chess_vision_v14_training_level';
const PRACTICE_LEVELS = Object.freeze({optimal:0,rare:0.08,moderate:0.15});
let practiceLevel = 'rare';
try {
  const saved = localStorage.getItem(PRACTICE_KEY);
  if (Object.prototype.hasOwnProperty.call(PRACTICE_LEVELS,saved)) practiceLevel=saved;
} catch (_) {}
let practiceInaccuracies = 0;
let pendingTrainingNote = '';
// Three explicit offline modes. Analysis is manual: the engine will NOT
// autonomously move the other side while the Analyze mode is active.
const MODE_KEY = 'chess_vision_v15_mode';
const APP_MODES = Object.freeze({optimal:'Optimal',training:'Training',analyze:'Analyze'});
let appMode='optimal';
let uciAnalysisVisible=false;
function isKestrelMode(mode){return chosenEngine==='kestrel' && appMode===mode;}
function isAnalysisMode(){return isKestrelMode('analyze');}
function canPreviewSuggestions(){return isAnalysisMode() || (chosenEngine!=='kestrel' && uciAnalysisVisible);}
try {const savedMode=localStorage.getItem(MODE_KEY);if(APP_MODES[savedMode])appMode=savedMode;}catch(_){}
let suggestions=[];
let suggestionsPosition='';
let previewedSuggestion=-1;
function modeChanged() {
  if(chosenEngine!=='kestrel')return;
  const next=$('modeChoice').value;
  if(!APP_MODES[next] || appMode===next)return;
  cancelMoveAnimation(true);
  clearAutomatic();
  appMode=next;
  if(next==='training' && practiceLevel==='optimal'){practiceLevel='rare';$('trainingMode').value='rare';}
  try{localStorage.setItem(MODE_KEY,next);}catch(_){}
  selection=-1;
  resetAnalysis();
  writeHint(next==='analyze' ? 'Pilih Ide langkah untuk melihat variasi.' :
    next==='training' ? 'Mode latihan aktif.' :
    'Mode optimal aktif.');
  closeOverlay();refresh();persistGame();
  if(next!=='analyze')scheduleEngine();
}
function trainingModeChanged() {
  const next=$('trainingMode').value;
  if (!Object.prototype.hasOwnProperty.call(PRACTICE_LEVELS,next)) return;
  practiceLevel=next;
  try {localStorage.setItem(PRACTICE_KEY,next);} catch (_) {}
  writeHint(next==='optimal' ? 'Variasi latihan dimatikan.' :
    'Variasi latihan aktif.');
  persistGame();
}

// The tests for alternative training moves are conservative and deliberately
// independent of the native engine's match clock. Only a quiet move close in
// static evaluation to the engine choice can be considered. Every opponent
// reply is checked for an immediate checkmate and significant material loss.
function trainingSafety(position,move) {
  const after=apply(position,move), enemy=legal(after);
  if (!enemy.length) return checked(after) ? {score:30000,terminal:true} : {score:0,terminal:true};
  let worst=Infinity;
  for (const reply of enemy) {
    const next=apply(after,reply);
    let score=evaluate(next); // next.t is our original color.
    // A check can turn into mate. Scan legal escapes only when needed.
    if (checked(next) && !legal(next).length) return {score:-30000,terminal:true};
    if (score<worst) worst=score;
  }
  return {score:worst,terminal:false};
}
function choosePracticeMove(position,engineMove,engineScore,randomValue=Math.random()) {
  if (!isKestrelMode('training') || practiceLevel==='optimal' || PRACTICE_LEVELS[practiceLevel]===0 ||
      randomValue>=PRACTICE_LEVELS[practiceLevel]) return engineMove;
  // Never intentionally play weaker in check, mate threats, an already-lost
  // position, short clock emergencies or early opening-book positions.
  if (checked(position) || moveList.length<14 || moveList.length>84 ||
      Math.abs(engineScore)>=28000 || engineScore < -90 ||
      (botTimeLimit && effectiveBotTime()<CLOCK_RESERVE_MS+2000)) return engineMove;
  const legalMoves=legal(position);
  if (legalMoves.length<4) return engineMove;
  const bestPosition=apply(position,engineMove);
  if (checked(bestPosition)) return engineMove;
  const bestStatic=-evaluate(bestPosition);
  const baseline=trainingSafety(position,engineMove);
  if (baseline.score<=-250 || baseline.score>=29000) return engineMove;
  const earlier = historyCounts(position, undoStack);
  const rootKey = positionKey(position);
  earlier.set(rootKey, (earlier.get(rootKey) || 0) + 1);
  if (drawReason(bestPosition, earlier)) return engineMove;
  const alternatives=[];
  for (const move of legalMoves) {
    if (uc(move)===uc(engineMove) || position.b[move[1]]!=='.' || move[2] || move[3]) continue;
    const after=apply(position,move);
    if (checked(after) || drawReason(after, earlier) || earlier.has(positionKey(after))) continue;
    const score=-evaluate(after), staticLoss=bestStatic-score;
    // Quiet, near-equal options only. This mode is for offline sparring, not
    // intentional tactical blunders or manipulation of competitive play.
    if (staticLoss<5 || staticLoss>20) continue;
    const safety=trainingSafety(position,move);
    if (safety.terminal || safety.score<baseline.score-35 || safety.score < -220) continue;
    alternatives.push({move,loss:staticLoss,defense:safety.score});
  }
  if (!alternatives.length) return engineMove;
  alternatives.sort((a,b)=>a.loss-b.loss || b.defense-a.defense || uc(a.move).localeCompare(uc(b.move)));
  // Tiny positional concession instead of a full blunder, then engine resumes
  // searching normally on the next bot turn to handle the consequences.
  practiceInaccuracies++;
  return alternatives[0].move;
}

// Chess Vision V1.3 local sound effects. No network requests or audio permissions.
// Touch/key interactions unlock Android WebView's audio playback policy.
const SOUND_SETTING_KEY = 'chess_vision_v13_sound';
let soundEnabled = true;
try { soundEnabled = localStorage.getItem(SOUND_SETTING_KEY) !== 'off'; } catch (_) {}
const SOUND_STYLE_KEY = 'chess_vision_v16_sound_style';
const SOUND_PRESETS = Object.freeze({
  thocky: {move:'audio/thocky_move.wav',capture:'audio/thocky_capture.wav'},
  clacky: {move:'audio/clacky_move.wav',capture:'audio/clacky_capture.wav'}
});
let soundStyle = 'thocky';
try { const stored=localStorage.getItem(SOUND_STYLE_KEY); if(SOUND_PRESETS[stored]) soundStyle=stored; } catch (_) {}
const soundSamples = {move:new Audio(),capture:new Audio()};
let soundContext = null;
function applySoundStyle() {
  const preset=SOUND_PRESETS[soundStyle];
  for(const [kind,sample] of Object.entries(soundSamples)) {
    try {sample.pause();sample.currentTime=0;} catch (_) {}
    sample.src=preset[kind];
    sample.preload='auto';
    sample.volume=kind==='capture'?0.85:0.78;
    try {sample.load();} catch (_) {}
  }
}
function soundStyleChanged() {
  const selected=$('soundStyle').value;
  if(!SOUND_PRESETS[selected])return;
  soundStyle=selected;
  try{localStorage.setItem(SOUND_STYLE_KEY,selected);}catch(_){}
  applySoundStyle();
  if(soundEnabled)playMoveSound(false);
}
applySoundStyle();
function unlockSounds() {
  if (!soundEnabled) return;
  try {
    if (!soundContext) {
      const AudioContextType = window.AudioContext || window.webkitAudioContext;
      if (AudioContextType) soundContext = new AudioContextType();
    }
    if (soundContext && soundContext.state === 'suspended') {
      soundContext.resume().catch(() => {});
    }
  } catch (_) { /* Some Android WebViews disable audio output. */ }
}
// Small WebAudio fallback when local file audio cannot start in a given WebView.
function fallbackClickSound(isCapture) {
  if (!soundEnabled || !soundContext || soundContext.state !== 'running') return;
  try {
    const ctx = soundContext, start = ctx.currentTime;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isCapture ? 260 : 500, start);
    osc.frequency.exponentialRampToValueAtTime(isCapture ? 120 : 270, start + (isCapture ? 0.14 : 0.07));
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(isCapture ? 0.16 : 0.085, start + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, start + (isCapture ? 0.14 : 0.07));
    osc.connect(gain).connect(ctx.destination);
    osc.start(start); osc.stop(start + (isCapture ? 0.15 : 0.08));
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  } catch (_) {}
}
function playMoveSound(isCapture) {
  if (!soundEnabled) return;
  const sample = soundSamples[isCapture ? 'capture' : 'move'];
  try {
    sample.pause();
    sample.currentTime = 0;
    const playback = sample.play();
    if (playback && typeof playback.catch === 'function') {
      playback.catch(() => fallbackClickSound(isCapture));
    }
  } catch (_) { fallbackClickSound(isCapture); }
}
function soundChanged() {
  soundEnabled = !!$('soundToggle').checked;
  $('soundState').textContent = soundEnabled ? 'ON' : 'OFF';
  try { localStorage.setItem(SOUND_SETTING_KEY, soundEnabled ? 'on' : 'off'); } catch (_) {}
  if (soundEnabled) unlockSounds();
  else {
    for (const sample of Object.values(soundSamples)) {
      try { sample.pause(); sample.currentTime = 0; } catch (_) {}
    }
  }
}
window.addEventListener('pointerdown', unlockSounds, {capture:true, passive:true});
window.addEventListener('keydown', unlockSounds, {capture:true});


function writeHint(message, isError = false) {
  $('hint').textContent = message;
  $('hint').classList.toggle('error', isError);
}
function clearAutomatic() {
  generation++;
  if (autoTimer !== null) { clearTimeout(autoTimer); autoTimer = null; }
  if (searchWatchdog !== null) { clearTimeout(searchWatchdog); searchWatchdog = null; }
  progressCandidate = null; progressDetails = null;
  // Preserve an idle worker: its transposition table is valuable across turns.
  if (engineWorker && activeSearch) { engineWorker.terminate(); engineWorker = null; }
  settleBotClock();
  activeSearch = null;
  busy = false;
}
function copyPosition(s) {
  return {b:s.b.slice(), t:s.t, c:s.c, ep:s.ep, half:s.half, full:s.full};
}
function resetAnalysis() {
  bestResult = null;
  suggestions=[];suggestionsPosition='';previewedSuggestion=-1;uciAnalysisVisible=false;
  renderSuggestions();
  $('cardTitle').textContent = 'Analisis posisi';
  $('best').textContent = 'Belum dianalisis';
  $('evaluation').textContent = '—';
  $('engineInfo').textContent = cvEngineLabel()+' · analisis '+(thinkTimeMs()/1000)+' detik';
  $('engineLine').textContent = '';
}
function measureBoard() {
  const area = $('boardArea');
  if (!area || !area.clientWidth || !area.clientHeight) return;
  const dimension = Math.floor(Math.min(area.clientWidth - 3, area.clientHeight - 3, 570));
  if (dimension > 0) document.documentElement.style.setProperty('--board-size', dimension + 'px');
}
// GPU-composited board movement. The board is always updated to the real legal
// position first, then a temporary visual sprite travels from source to target.
// This keeps engine state, clock management, and move legality independent of
// graphics scheduling. 60 FPS is the rendering target, not a device guarantee.
function cancelMoveAnimation(runPending = false) {
  const a = moveAnimation;
  if (!a) return;
  moveAnimation = null;
  if (a.rafA) cancelAnimationFrame(a.rafA);
  if (a.rafB) cancelAnimationFrame(a.rafB);
  if (a.timeout) clearTimeout(a.timeout);
  if (a.animations) for (const animation of a.animations) {animation.onfinish=null;animation.cancel();}
  if (a.layer && a.layer.parentNode) a.layer.remove();
  if (a.hidden) a.hidden.forEach(el => el.classList.remove('arrival-hidden'));
  if (runPending && typeof a.done === 'function') a.done();
}
function startPieceAnimation(previous, move, done) {
  cancelMoveAnimation(false);
  if (!previous || !move || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const board = $('board');
  if (!board || !board.clientWidth || !board.clientHeight) return false;
  const moving = previous.b[move[0]];
  if (!moving || moving === '.') return false;
  const legs = [[move[0], move[1], moving]];
  // Castling: animate the king and the rook together, not by teleportation.
  if (move[3] === 'castle') {
    const rookFrom = move[1] > move[0] ? move[0] + 3 : move[0] - 4;
    const rookTo = move[1] > move[0] ? move[0] + 1 : move[0] - 1;
    legs.push([rookFrom, rookTo, previous.b[rookFrom]]);
  }
  const boardRect = board.getBoundingClientRect();
  const positions = legs.map(([from,to,piece]) => {
    const start = board.querySelector('[data-square="' + square(from) + '"]');
    const target = board.querySelector('[data-square="' + square(to) + '"]');
    if (!start || !target) return null;
    const r1 = start.getBoundingClientRect(), r2 = target.getBoundingClientRect();
    return {start,target,piece,
      x:r1.left-boardRect.left,y:r1.top-boardRect.top,
      width:r1.width,height:r1.height,
      dx:r2.left-r1.left,dy:r2.top-r1.top};
  });
  if (positions.some(p => !p)) return false;
  const dist = Math.max(...positions.map(p => Math.hypot(p.dx,p.dy)));
  if (dist < 0.5) return false;
  const squareSize = boardRect.width / 8;
  // A brief lift at mid-flight gives a continuous GPU-composited glide.
  const duration = Math.round(Math.min(320,Math.max(205,182 + 17*dist/Math.max(1,squareSize))));
  const layer = document.createElement('div');
  layer.className = 'piece-animation-layer';
  const hidden = [];
  const sprites = [];
  const shadow = (piece,position,opacity) => {
    const el=document.createElement('span');
    el.className='move-sprite ' + (side(piece)===1?'white':'black');
    renderChessPiece(el,piece);
    el.style.left=position.x+'px';el.style.top=position.y+'px';
    el.style.width=position.width+'px';el.style.height=position.height+'px';
    if (opacity !== undefined) el.style.opacity=String(opacity);
    layer.appendChild(el);
    return el;
  };
  for (const pos of positions) {
    pos.target.classList.add('arrival-hidden');
    hidden.push(pos.target);
    const sprite = shadow(pos.piece,pos);
    sprites.push({sprite,dx:pos.dx,dy:pos.dy});
  }
  // Captured piece remains visible briefly beneath the travelling piece.
  // En passant's removed pawn is on a different square.
  const captureSquare=move[3]==='ep'?move[1]+16*previous.t:move[1];
  const capturePiece=previous.b[captureSquare];
  if(capturePiece && capturePiece!=='.') {
    const sqEl=board.querySelector('[data-square="'+square(captureSquare)+'"]');
    if(sqEl) {
      const r=sqEl.getBoundingClientRect();
      const captured=shadow(capturePiece,{x:r.left-boardRect.left,y:r.top-boardRect.top,width:r.width,height:r.height});
      captured.classList.add('captured-sprite');
    }
  }
  board.appendChild(layer);
  const state={layer,hidden,animations:[],rafA:0,rafB:0,timeout:0,done};
  moveAnimation=state;
  const finish=()=>{
    if(moveAnimation!==state) return;
    cancelMoveAnimation(false);
    if(typeof done==='function') done();
  };
  state.timeout=setTimeout(finish,duration+145);
  if (typeof sprites[0].sprite.animate === 'function') {
    for(const {sprite,dx,dy} of sprites) {
      const effect=sprite.animate([
        {transform:'translate3d(0,0,0) scale(1)',offset:0},
        {transform:'translate3d('+(dx*.43)+'px,'+(dy*.43)+'px,0) scale(1.075)',offset:.43},
        {transform:'translate3d('+dx+'px,'+dy+'px,0) scale(1)',offset:1}
      ],{duration,easing:'cubic-bezier(.2,.76,.22,1)',fill:'forwards'});
      state.animations.push(effect);
    }
    if (state.animations.length) state.animations[0].onfinish=finish;
    const captured=layer.querySelector('.captured-sprite');
    if(captured)state.animations.push(captured.animate([{opacity:1},{opacity:.85,offset:.38},{opacity:0}],{duration,fill:'forwards'}));
  } else {
    sprites[0].sprite.addEventListener('transitionend',ev=>{
      if(ev.propertyName==='transform')finish();
    },{once:true});
    state.rafA=requestAnimationFrame(()=>{
      if(moveAnimation!==state)return;
      state.rafB=requestAnimationFrame(()=>{
        if(moveAnimation!==state)return;
        for(const {sprite,dx,dy} of sprites){
          sprite.style.transition='transform '+duration+'ms cubic-bezier(.2,.76,.22,1)';
          sprite.style.transform='translate3d('+dx+'px,'+dy+'px,0)';
        }
        const captured=layer.querySelector('.captured-sprite');
        if(captured){captured.style.transition='opacity '+duration+'ms ease-out';captured.style.opacity='0';}
      });
    });
  }
  return true;
}


// Drag gestures use pointer coordinates rather than HTML5 drag/drop, which
// browsers and Android WebView handle differently for touch and mouse.
function squareAtPoint(x,y) {
  const board=$('board');
  const rect=board.getBoundingClientRect();
  if (!rect.width||!rect.height||x<rect.left||y<rect.top||x>=rect.right||y>=rect.bottom) return -1;
  const row=Math.min(7,Math.floor((y-rect.top)*8/rect.height));
  const file=Math.min(7,Math.floor((x-rect.left)*8/rect.width));
  const r=boardOrientation===1?row:7-row;
  const f=boardOrientation===1?file:7-file;
  return r*16+f;
}
function dragSquareElement(i) {
  return $('board').querySelector('[data-square="'+square(i)+'"]');
}
function clearDragMarkers(g) {
  if(!g)return;
  for(const i of (g.marked||[])) {
    const el=dragSquareElement(i);
    if(el)el.classList.remove('target','capture','drag-hover-valid','drag-hover-invalid');
  }
  if(g.hover>=0) {
    const el=dragSquareElement(g.hover);
    if(el)el.classList.remove('drag-hover-valid','drag-hover-invalid');
  }
  if(g.sourceCell)g.sourceCell.classList.remove('drag-source-hidden','drag-lifted');
}
function resetDragGesture() {
  const g=dragGesture;
  if(!g)return;
  dragGesture=null;
  clearDragMarkers(g);
  if(g.ghost)g.ghost.remove();
}
function onPiecePointerDown(ev,i) {
  if(dragGesture||moveAnimation||busy||ev.button!==0) return;
  if($('dialogOverlay').classList.contains('show')||$('menuOverlay').classList.contains('show'))return;
  const s=editing?draft:game;
  const piece=s.b[i];
  if(piece==='.')return;
  if(editing) {
    if(editorTool!=='move')return;
  } else {
    if(side(piece)!==s.t||currentOutcome())return;
    if(!isAnalysisMode()&&humanColor!==0&&s.t!==humanColor)return;
    if(chosenEngine==='kestrel'&&!isAnalysisMode()&&botClockExpired&&humanColor!==0&&s.t!==humanColor)return;
  }
  const moves=editing?[]:legal(game).filter(m=>m[0]===i);
  if(!editing&&!moves.length)return;
  const cell=ev.currentTarget;
  dragGesture={pointerId:ev.pointerId,from:i,piece,editing,sourceCell:cell,
    x:ev.clientX,y:ev.clientY,lastX:ev.clientX,lastY:ev.clientY,
    moving:false,ghost:null,moves,marked:[],hover:-1};
  try{cell.setPointerCapture(ev.pointerId);}catch(_){/* window listeners remain a fallback */}
}
function showDragGhost(g) {
  const rect=g.sourceCell.getBoundingClientRect();
  if(!rect.width)return;
  const ghost=document.createElement('span');
  ghost.className='drag-ghost';
  renderChessPiece(ghost,g.piece);
  ghost.style.width=rect.width+'px';
  ghost.style.height=rect.height+'px';
  document.body.appendChild(ghost);
  g.ghost=ghost;
  g.width=rect.width;g.height=rect.height;
  g.sourceCell.classList.add('drag-source-hidden','drag-lifted');
  g.marked=[];
  if(!g.editing) {
    for(const move of g.moves) {
      const i=move[1];
      if(g.marked.includes(i))continue;
      g.marked.push(i);
      const el=dragSquareElement(i);
      if(el)el.classList.add(game.b[i]==='.'?'target':'capture');
    }
  }
  positionDragGhost(g,g.lastX,g.lastY);
}
function positionDragGhost(g,x,y) {
  if(!g.ghost)return;
  // The visual piece rises above the fingertip while its drop square is
  // calculated from the actual pointer, never from the lifted sprite.
  g.ghost.style.transform='translate3d('+(x-g.width/2)+'px,'+(y-g.height*.7)+'px,0) scale(1.12)';
}
function hoverDragSquare(g,dest) {
  if(g.hover===dest)return;
  if(g.hover>=0) {
    const old=dragSquareElement(g.hover);
    if(old)old.classList.remove('drag-hover-valid','drag-hover-invalid');
  }
  g.hover=dest;
  if(dest<0||dest===g.from)return;
  const el=dragSquareElement(dest);
  if(!el)return;
  const valid=g.editing||g.moves.some(m=>m[1]===dest);
  el.classList.add(valid?'drag-hover-valid':'drag-hover-invalid');
}
function onDragPointerMove(ev) {
  const g=dragGesture;
  if(!g||g.pointerId!==ev.pointerId)return;
  g.lastX=ev.clientX;g.lastY=ev.clientY;
  if(!g.moving) {
    if(Math.hypot(ev.clientX-g.x,ev.clientY-g.y)<7)return;
    g.moving=true;
    showDragGhost(g);
  }
  if(ev.cancelable)ev.preventDefault();
  positionDragGhost(g,ev.clientX,ev.clientY);
  hoverDragSquare(g,squareAtPoint(ev.clientX,ev.clientY));
}
function animateDragLanding(ghost,to,done) {
  cancelMoveAnimation(false);
  if(!ghost)return false;
  const target=dragSquareElement(to);
  if(!target||window.matchMedia('(prefers-reduced-motion: reduce)').matches){ghost.remove();return false;}
  const rect=target.getBoundingClientRect();
  if(!rect.width){ghost.remove();return false;}
  const start=ghost.style.transform;
  const end='translate3d('+rect.left+'px,'+rect.top+'px,0) scale(1)';
  target.classList.add('arrival-hidden');
  const state={layer:ghost,hidden:[target],animations:[],rafA:0,rafB:0,timeout:0,done};
  moveAnimation=state;
  const finish=()=>{
    if(moveAnimation!==state)return;
    cancelMoveAnimation(false);
    if(typeof done==='function')done();
  };
  const duration=155;
  state.timeout=setTimeout(finish,duration+110);
  if(typeof ghost.animate==='function'){
    const animation=ghost.animate([{transform:start},{transform:end}],{
      duration,easing:'cubic-bezier(.18,.82,.23,1)',fill:'forwards'});
    state.animations.push(animation);
    animation.onfinish=finish;
  }else{
    ghost.addEventListener('transitionend',finish,{once:true});
    state.rafA=requestAnimationFrame(()=>{
      ghost.style.transition='transform '+duration+'ms cubic-bezier(.18,.82,.23,1)';
      ghost.style.transform=end;
    });
  }
  return true;
}
function snapBackDrag(g) {
  clearDragMarkers(g);
  if(!g.ghost)return;
  const ghost=g.ghost;
  const r=g.sourceCell.getBoundingClientRect();
  const end='translate3d('+r.left+'px,'+r.top+'px,0) scale(1)';
  // Keep the original invisible until the floating sprite has returned.
  g.sourceCell.classList.add('drag-source-hidden');
  const clean=()=>{ghost.remove();g.sourceCell.classList.remove('drag-source-hidden');};
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){clean();return;}
  if(typeof ghost.animate==='function'){
    const animation=ghost.animate([{transform:ghost.style.transform},{transform:end}],{
      duration:160,easing:'cubic-bezier(.2,.8,.24,1)',fill:'forwards'});
    animation.onfinish=clean;
    animation.oncancel=clean;
  }else{
    ghost.style.transition='transform 160ms cubic-bezier(.2,.8,.24,1)';
    requestAnimationFrame(()=>{ghost.style.transform=end;});
    setTimeout(clean,200);
  }
}
function onDragPointerUp(ev) {
  const g=dragGesture;
  if(!g||g.pointerId!==ev.pointerId)return;
  dragGesture=null;
  if(!g.moving)return; // Normal click still selects or moves a piece.
  if(ev.cancelable)ev.preventDefault();
  suppressPointerClickUntil=performance.now()+95;
  const dest=ev.type==='pointercancel'?-1:squareAtPoint(ev.clientX,ev.clientY);
  const moves=g.editing?[]:g.moves.filter(m=>m[1]===dest);
  if(g.editing && dest>=0 && dest!==g.from) {
    const ghost=g.ghost;
    clearDragMarkers(g);
    moveDraftPiece(g.from,dest,ghost);
    return;
  }
  if(!g.editing && moves.length>0) {
    clearDragMarkers(g);
    if(moves.length>1){g.ghost?.remove();showPromotion(moves);return;}
    commitMove(moves[0],false,null,{dragGhost:g.ghost});
    return;
  }
  snapBackDrag(g);
  if(!g.editing&&dest>=0&&dest!==g.from)writeHint('Langkah tidak legal. Bidak kembali ke petak asal.',true);
}
window.addEventListener('pointermove',onDragPointerMove,{passive:false});
window.addEventListener('pointerup',onDragPointerUp,{passive:false});
window.addEventListener('pointercancel',onDragPointerUp,{passive:false});

function effectiveBotTime() {
  if (!botTimeLimit) return Infinity;
  return Math.max(0,botClockLeft-(botClockStarted ? performance.now()-botClockStarted : 0));
}
function fmtClock(ms) {
  if (!Number.isFinite(ms)) return '∞';
  const sec=Math.ceil(Math.max(0,ms)/1000);
  return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
}
function updateBotClock() {
  const remaining=effectiveBotTime();
  const el=$('botClock');
  if (!el) return;
  if(chosenEngine!=='kestrel'){el.textContent='UCI '+(chosenEngine==='stockfish'&&stockfishSearchStyle==='adaptive'&&!stockfishLimit?'≤':'')+(chosenEngine==='stockfish'?stockfishMoveMs/1000:10)+'s / langkah';return;}
  el.textContent='BOT '+fmtClock(remaining);
  el.classList.toggle('urgent',botTimeLimit>0&&remaining<=5000);
  el.classList.toggle('expired',botTimeLimit>0&&remaining<=0);
  el.setAttribute('aria-label','Sisa waktu bot '+fmtClock(remaining));
  if (botTimeLimit>0 && remaining<=0 && botClockStarted) {
    // At deadline the worker is still allowed to return, but the match is flagged.
    el.textContent='BOT 00:00';
  }
}
function settleBotClock() {
  if (botClockStarted) {
    botClockLeft=Math.max(0,botClockLeft-(performance.now()-botClockStarted));
    botClockStarted=0;
    botClockStartWall=0;
  }
  if (botClockTicker!==null) {clearInterval(botClockTicker);botClockTicker=null;}
  if (botTimeLimit && botClockLeft<=0)botClockExpired=true;
  updateBotClock();
}
function allocateBotTime() {
  if (!botTimeLimit) return 6000;
  const left = effectiveBotTime();
  // Never start a slow search with only the emergency reserve remaining.
  const reserve = Math.min(CLOCK_RESERVE_MS, Math.max(35, left * 0.08));
  const usable = left - reserve;
  if (usable < MIN_SEARCH_MS * 2) return 0;
  const movesPlayed = Math.floor(moveList.length / 2);
  const expected = Math.max(10, 38 - movesPlayed);
  let budget = usable / expected * 0.91;
  // Tactical positions deserve a little more time without risking the time bank.
  const moves = legal(game);
  if (checked(game)) budget *= 1.45;
  else if (moves.some(m => game.b[m[1]] !== '.' || m[2] || m[3]==='ep')) budget *= 1.23;
  if(moves.length<=3)budget*=0.80;
  const allotted = Math.floor(Math.min(6000, usable * 0.23, Math.max(MIN_SEARCH_MS, budget)));
  return allotted >= MIN_SEARCH_MS ? allotted : 0;
}

// Opening entries are shared by transpositions. Past choices are recorded only
// when the bot actually plays them, never by previews, searches or undo.
const OPENING_USAGE_KEY = 'chess_vision_openings_v22';
const FIRST_MOVE_NAMES = {e2e4:'Pion raja', d2d4:'Pion menteri', c2c4:'Inggris', g1f3:'Kuda raja'};
let openingUsage = new Map();
try {
  const rows = JSON.parse(localStorage.getItem(OPENING_USAGE_KEY) || '[]');
  if (Array.isArray(rows)) openingUsage = new Map(rows.filter(row =>
    Array.isArray(row) && typeof row[0] === 'string' && Array.isArray(row[1])).slice(-96));
} catch (_) {}

function bookKey(position) {
  const fields = toFen(position).split(' ').slice(0,4);
  if (legalEpSquare(position)<0) fields[3]='-';
  return fields.join(' ');
}
function openingEntry(position) {
  const origin = moveList.length ? undoStack[0] : position;
  if (!origin || moveList.length>26 || toFen(origin)!==BASE_FEN) return null;
  return OPENING_REPERTOIRE[bookKey(position)] || null;
}
function bookChoices(position, moves=legal(position)) {
  const entry = openingEntry(position);
  return entry ? moves.filter(move => entry.moves.includes(uc(move))) : [];
}
function openingBookMove(position) {
  const options=bookChoices(position);
  if (!options.length) return null;
  const recent=openingUsage.get(bookKey(position)) || [];
  const unused=options.filter(move=>!recent.includes(uc(move)));
  if (unused.length) return unused[Math.floor(Math.random()*unused.length)];
  const last=recent[recent.length-1];
  const next=options.length>1 ? options.filter(m=>uc(m)!==last) : options;
  return next[Math.floor(Math.random()*next.length)];
}
function rememberOpening(position, move) {
  const key=bookKey(position), uci=uc(move);
  const previous=openingUsage.get(key)||[];
  const complete=OPENING_REPERTOIRE[key].moves.every(m=>previous.includes(m));
  const recent=complete ? [] : previous.filter(m=>m!==uci);
  openingUsage.delete(key);
  openingUsage.set(key,[...recent,uci]);
  if (openingUsage.size>96) openingUsage.delete(openingUsage.keys().next().value);
  try { localStorage.setItem(OPENING_USAGE_KEY,JSON.stringify([...openingUsage])); } catch (_) {}
}
function renderOpening(canPlay, moves) {
  const panel=$('openingPanel');
  const choices=canPlay?bookChoices(game,moves):[];
  panel.hidden=!choices.length;
  if (!choices.length) return;
  const entry=openingEntry(game);
  $('openingName').textContent=entry.name || '';
  $('openingName').hidden=!entry.name;
  const box=$('openingMoves');
  box.replaceChildren();
  for (const move of choices) {
    const button=document.createElement('button');
    const uci=uc(move);
    button.type='button';
    const notation=document.createElement('strong');
    notation.textContent=san(game,move);
    button.append(notation);
    if (!moveList.length && FIRST_MOVE_NAMES[uci]) {
      const name=document.createElement('span');
      name.textContent=FIRST_MOVE_NAMES[uci];
      button.append(name);
    }
    button.onclick=()=>{
      if (busy || editing || moveAnimation || currentOutcome()) return;
      const current=bookChoices(game).find(m=>uc(m)===uci);
      if (current) commitMove(current);
    };
    box.append(button);
  }
}
function directMates(position) {
  return legal(position).filter(m=>{const next=apply(position,m);return checked(next)&&!legal(next).length;});
}
function chooseEmergencyMove(position) {
  const moves = legal(position);
  const earlier = historyCounts(position, undoStack);
  if (gameOutcome(position, moves, earlier)) return null;
  const mates = directMates(position);
  if (mates.length) return mates[0];
  const book = openingBookMove(position);
  if (book && !moveList.length) return book;
  const rootKey = positionKey(position);
  earlier.set(rootKey, (earlier.get(rootKey) || 0) + 1);
  const rootScore = evaluate(position);
  const drawValue = rootScore > 130 ? -36 : rootScore >= -40 ? -9 : 0;
  let best = moves[0], bestScore = -Infinity;
  for (const move of moves) {
    const child = apply(position, move);
    const replies = legal(child);
    let score = drawValue;
    if (replies.length && !drawReason(child, earlier)) {
      const staticScore = -evaluate(child) + (book && uc(book)===uc(move) ? 12 : 0);
      let bestCapture = 0, drawReply = false, mated = false;
      for (const reply of replies) {
        const next = apply(child, reply);
        if (checked(next) && !legal(next).length) { mated = true; break; }
        if (drawReason(next, earlier)) drawReply = true;
        if (child.b[reply[1]] !== '.' || reply[3] === 'ep' || reply[2]) {
          bestCapture = Math.max(bestCapture, exchangeGain(child, reply));
        }
      }
      score = mated ? -29998 : staticScore - bestCapture;
      if (drawReply) score = Math.min(score, drawValue);
      if (!mated && rootScore >= -40 && earlier.has(positionKey(child))) score -= 20;
    }
    if (score > bestScore) { bestScore = score; best = move; }
  }
  return best;
}
function playEmergencyMove(reason) {
  if (chosenEngine!=='kestrel' || editing || isAnalysisMode() || humanColor === 0 || game.t === humanColor || currentOutcome()) return;
  const started = performance.now();
  const iteration=progressDetails?.fen===toFen(game) ? progressDetails : null;
  let chosen = iteration && legalFromPacked(iteration.move);
  if (!chosen) chosen = chooseEmergencyMove(game);
  if (botTimeLimit) botClockLeft = Math.max(0, botClockLeft-(performance.now()-started));
  busy = false; activeSearch = null;
  if (chosen && (!botTimeLimit || botClockLeft>0)) {
    const report=iteration ? {score:iteration.score,info:'Kedalaman '+iteration.depth+' · '+iteration.nodes.toLocaleString('id-ID')+' posisi · batas waktu'} :
      {info:reason==='search deadline'?'Batas waktu pencarian':'Langkah cepat'};
    commitMove(chosen, true, report);
  } else if (botTimeLimit && botClockLeft<=0) {
    botClockExpired=true;refresh();
  }
  updateBotClock();persistGame();
}

function resetBotClock() {
  settleBotClock();
  botClockLeft=botTimeLimit||0;
  botClockExpired=false;
  updateBotClock();
}
function timeLimitChanged() {
  cancelMoveAnimation();
  const val=Number($('botMatchTime').value);
  if (![0,15000,30000,60000,120000,300000,600000].includes(val)) return;
  clearAutomatic();
  botTimeLimit=val;
  resetBotClock();
  resetAnalysis(); refresh(); persistGame(); scheduleEngine();
  writeHint('Bot time bank set to '+(val?fmtClock(val):'unlimited')+'. Reset for this match.');
}
function refreshBoard() {
  if(dragGesture)resetDragGesture();
  measureBoard();
  const board = $('board');
  const s = editing ? draft : game;
  board.textContent = '';
  const checkedKing = !editing && checked(s) ? s.b.indexOf(s.t===1?'K':'k') : -1;
  const options = !editing && selection >= 0 ? legal(s).filter(m => m[0] === selection) : [];
  const allowDrag=!busy&&!moveAnimation&&!$('dialogOverlay').classList.contains('show')&&!$('menuOverlay').classList.contains('show')&&(editing ? editorTool==='move' : !currentOutcome()&&(isAnalysisMode()||humanColor===0||s.t===humanColor));
  for (let row = 0; row < 8; row++) {
    for (let file = 0; file < 8; file++) {
      const r = boardOrientation === 1 ? row : 7 - row;
      const f = boardOrientation === 1 ? file : 7 - file;
      const i = r * 16 + f, piece = s.b[i];
      const cell = document.createElement('div');
      cell.className = 'sq ' + (((r + f) % 2) ? 'dark' : 'light');
      if (i === checkedKing) cell.classList.add('incheck');
      if (side(piece) === 1) cell.classList.add('white');
      if (side(piece) === -1) cell.classList.add('black');
      if ((editing && editFrom === i) || (!editing && selection === i)) cell.classList.add('selected');
      if (!editing && previousMove) {
        if (previousMove[0] === i) cell.classList.add('lastfrom');
        if (previousMove[1] === i) cell.classList.add('lastto');
      }
      if (!editing && bestResult) {
        if (bestResult.move[0] === i) cell.classList.add('bestfrom');
        if (bestResult.move[1] === i) cell.classList.add('bestto');
      }
      if (!editing && options.some(m => m[1] === i)) cell.classList.add(piece === '.' ? 'target' : 'capture');
      if (editing && editorTool === piece && piece !== '.') cell.classList.add('paint');
      const pieceGlyph = document.createElement('span');
      pieceGlyph.className = 'piece-glyph';
      renderChessPiece(pieceGlyph,piece);
      cell.appendChild(pieceGlyph);
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', square(i) + ' ' + (piece === '.' ? 'empty' : piece));
      cell.dataset.square = square(i);
      cell.onclick = () => {
        if(performance.now()<suppressPointerClickUntil)return;
        tapSquare(i);
      };
      if(allowDrag&&piece!=='.'&&(editing||side(piece)===s.t)) {
        cell.classList.add('drag-ready');
        cell.addEventListener('pointerdown',ev=>onPiecePointerDown(ev,i));
      }
      if (editing && editFrom === i && piece !== '.') {
        const x = document.createElement('button');
        x.type = 'button'; x.className = 'edit-delete';
        x.setAttribute('aria-label','Delete piece on ' + square(i));
        x.title = 'Delete ' + square(i);
        x.textContent = '×';
        x.onclick = ev => { ev.stopPropagation(); eraseDraftSquare(i); };
        cell.appendChild(x);
      }
      if (file === 0) {
        const rankCoord = document.createElement('span');
        rankCoord.className = 'coord rcoord';
        rankCoord.textContent = String(8 - r);
        cell.appendChild(rankCoord);
      }
      if (row === 7) {
        const fileCoord = document.createElement('span');
        fileCoord.className = 'coord fcoord';
        fileCoord.textContent = FILES[f];
        cell.appendChild(fileCoord);
      }
      board.appendChild(cell);
    }
  }
  cvRenderMainGrade();
  cvHintSync();
}
function currentOutcome(moves = legal(game)) {
  return gameOutcome(game, moves, historyCounts(game, undoStack));
}
function refresh() {
  const s = editing ? draft : game;
  const color = s.t === 1 ? 'putih' : 'hitam';
  let turnText = 'Giliran ' + color;
  const state = $('stateTag');
  if (editing) {
    renderOpening(false,[]);
    $('sideDisplay').textContent = 'Editor papan';
    state.textContent = 'Mengedit';
    state.className = 'state-tag edit';
  } else {
    const moves = legal(s);
    const outcome = currentOutcome(moves);
    if (outcome) turnText = outcome;
    else if (checked(s)) turnText += ' · skak';
    $('sideDisplay').textContent = humanColor === 0 ? 'Dua pemain' : humanColor === 1 ? 'Anda · Putih' : 'Anda · Hitam';
    state.textContent = outcome ? 'Selesai' : busy ? 'Berpikir' : isAnalysisMode() ? 'Analisis' : 'Siap';
    state.className = 'state-tag' + (outcome ? ' finished' : busy ? ' wait' : '');
    renderOpening(!outcome && !busy && (isAnalysisMode() || !humanColor || game.t===humanColor),moves);
    $('undoBtn').disabled = !undoStack.length || busy;
    $('redoBtn').disabled = !redoStack.length || busy;
    $('analyzeBtn').disabled = busy || !!outcome;
  }
  $('turn').textContent = turnText;
  $('playerStone').classList.toggle('black', s.t === -1);
  if (!editing && chosenEngine==='kestrel' && state.textContent!=='Selesai' && !isAnalysisMode() && botClockExpired && humanColor!==0 && game.t!==humanColor) {
    state.textContent='Waktu habis'; state.className='state-tag timeout';
  }
  updateBotClock();
  $('app').classList.toggle('editing', editing);
  $('app').classList.toggle('analysis-mode', isAnalysisMode() && !editing);
  cvSyncEngineUi();
  $('modePill').textContent=chosenEngine==='kestrel'?({optimal:'Optimal',training:'Latihan',analyze:'Analisis'})[appMode]:(chosenEngine==='stockfish'?(stockfishLimit?'UCI · ELO':'UCI · Maksimal'):'UCI · Impor');
  $('analyzeBtn').title = isAnalysisMode() ? 'Ide langkah' : 'Analisis';
  $('analyzeBtn').setAttribute('aria-label',$('analyzeBtn').title);
  $('analysisPanel').hidden=!canPreviewSuggestions()||editing;
  $('trainingIntensityRow').hidden=!isKestrelMode('training');
  if (editing) $('editorHint').textContent = editFrom >= 0
    ? 'Pilih tujuan atau hapus bidak dengan ×.'
    : editorTool === 'move' ? 'Pilih bidak, lalu petak tujuan.' : 'Ketuk petak untuk menaruh atau menghapus bidak.';
  refreshBoard();
  requestAnimationFrame(measureBoard);
}
function tapSquare(i) {
  if (moveAnimation) return;
  if (editing) { paintSquare(i); return; }
  if (chosenEngine==='kestrel' && !isAnalysisMode() && botClockExpired && game.t!==humanColor && humanColor!==0) return;
  if (busy || $('dialogOverlay').classList.contains('show') || $('menuOverlay').classList.contains('show')) return;
  const moves = legal(game);
  if (currentOutcome(moves)) return;
  if (!isAnalysisMode() && humanColor !== 0 && game.t !== humanColor) {
    writeHint('Menunggu langkah '+cvEngineLabel()+'.'); return;
  }
  const piece = game.b[i];
  if (side(piece) === game.t) {
    selection = selection === i ? -1 : i;
    refreshBoard();
    return;
  }
  if (selection < 0) return;
  const matching = moves.filter(m => m[0] === selection && m[1] === i);
  if (matching.length > 1) { showPromotion(matching); return; }
  if (matching.length === 1) { commitMove(matching[0]); return; }
  selection = -1;
  writeHint('Langkah tidak legal. Pilih petak yang ditandai.', true);
  refreshBoard();
}
function commitMove(m, fromEngine = false, report = null, options = null) {
  if (currentOutcome()) return;
  const before = copyPosition(game);
  redoStack = []; // A new move replaces the abandoned continuation.
  const notation = san(game, m);
  const theory=openingEntry(game);
  const bookPlayed=fromEngine && theory && theory.moves.includes(uc(m));
  if (bookPlayed) rememberOpening(game,m);
  undoStack.push(before);
  moveList.push({san:notation, uci:uc(m), full:game.full, t:game.t});
  cvOnCommittedMove(moveList[moveList.length-1],before);
  game = apply(game, m);
  selection = -1;
  previousMove = m.slice();
  resetAnalysis();
  if (fromEngine) {
    $('cardTitle').textContent = 'Langkah '+cvEngineLabel();
    $('best').textContent = notation;
    const details=report?.info || 'Langkah terakhir bot';
    const name=bookPlayed && OPENING_REPERTOIRE[bookKey(game)]?.name;
    $('engineInfo').textContent=details + (name ? ' · '+name : '');
    if (Number.isFinite(report?.score)) $('evaluation').textContent = whiteEvaluation(report.score, before.t);
    if (report?.line) $('engineLine').textContent = variationSan(before, report.line);
  }
  writeHint((fromEngine ? cvEngineLabel()+' memainkan ' : 'Anda memainkan ') + notation +
    (fromEngine && pendingTrainingNote ? ' · ' + pendingTrainingNote : ''));
  pendingTrainingNote = '';
  refresh();
  persistGame();
  const captured = before.b[m[1]] !== '.' || m[3] === 'ep';
  const finishMove = () => {
    // Play at the moment the moving piece reaches its destination.
    playMoveSound(captured);
    if (!fromEngine) scheduleEngine();
  };
  const animated=options?.dragGhost ? animateDragLanding(options.dragGhost,m[1],finishMove)
    : startPieceAnimation(before,m,finishMove);
  if(!animated)finishMove();
}
function thinkTimeMs() {
  const selected = Number($('thinkTime').value);
  return [3000,4500,6000].includes(selected) ? selected : 6000;
}
function decodePacked(move) {
  const promo = {2:'n',3:'b',4:'r',5:'q'}[(move >>> 14) & 7] || '';
  return [move & 127, (move >>> 7) & 127, promo];
}
function legalFromPacked(move) {
  if (!move) return null;
  const [f,t,promo] = decodePacked(move);
  return legal(game).find(m => m[0] === f && m[1] === t && m[2] === promo) || null;
}
function variationSan(start, line) {
  const result = [];
  let position = start;
  for (const uci of (line || []).slice(0, 8)) {
    const move = legal(position).find(m => uc(m) === uci);
    if (!move) break;
    const prefix = position.t === 1 ? position.full + '. ' : result.length ? '' : position.full + '… ';
    result.push(prefix + san(position, move));
    position = apply(position, move);
  }
  return result.join('  ');
}
function whiteEvaluation(score, turn) {
  const white = score * turn;
  if (Math.abs(white) > 29000) return (white < 0 ? '−' : '+') + 'M' + Math.ceil((30000 - Math.abs(white)) / 2);
  if (Math.abs(white)>=11800) return white>0 ? '+−' : '−+';
  return (white > 0 ? '+' : '') + (white / 100).toFixed(2);
}
function searchInfo(result) {
  if (result.table) return 'Akhir permainan tiga buah · hasil terhitung persis';
  return 'Kedalaman ' + result.depth + ' · ' + result.nodes.toLocaleString('id-ID') + ' posisi · ' +
    (result.elapsed / 1000).toLocaleString('id-ID', {maximumFractionDigits:2}) + ' dtk' + (result.adaptiveStopped?' · stabil':'');
}
function showEngineResult(result, move) {
  bestResult = {...result, move};
  $('best').textContent = san(game, move) + ' · ' + uc(move);
  $('evaluation').textContent = whiteEvaluation(result.score, game.t);
  $('engineInfo').textContent = searchInfo(result);
  $('engineLine').textContent = variationSan(game, result.line);
}
function analysisCandidatePool(position) {
  return legal(position).map(move => ({uci:uc(move), fen:toFen(apply(position, move))}));
}
const PIECE_ID={p:'Pion',n:'Kuda',b:'Gajah',r:'Benteng',q:'Menteri',k:'Raja'};
// Describe only an actual recapture in the engine line. Compare pawn files
// so a pawn merely advancing on its own file is not called a new passer.
function exchangeConsequence(position,move,line) {
  if (!line || line.length<2 || line[0]!==uc(move)) return '';
  const after=apply(position,move);
  const reply=legal(after).find(r=>uc(r)===line[1]);
  if (!reply || reply[1]!==move[1] || after.b[reply[1]]==='.') return '';
  const result=apply(after,reply);
  function passedFiles(s,color) {
    const files=new Map();
    for (let i=0;i<120;i++) {
      if (!on(i) || s.b[i]!== (color===1?'P':'p')) continue;
      let passed=true;
      for (let row=(i>>4)-color;row>=0 && row<=7 && passed;row-=color) {
        for(let f=Math.max(0,(i&7)-1);f<=Math.min(7,(i&7)+1);f++)
          if(s.b[row*16+f]===(color===1?'p':'P')) {passed=false;break;}
      }
      if (passed) files.set(i&7,i);
    }
    return files;
  }
  for (const color of [position.t,-position.t]) {
    const before=passedFiles(position,color);
    for(const [file,sq] of passedFiles(result,color)) if(!before.has(file))
      return 'Setelah '+san(after,reply)+', pion '+(color===1?'putih':'hitam')+' di '+square(sq)+' menjadi pion bebas.';
  }
  return '';
}
function recommendationReason(position,item) {
  const m=item.move, piece=position.b[m[0]].toLowerCase();
  const after=apply(position,m), captured=position.b[m[1]];
  const thoughts=[];
  if(checked(after)&&!legal(after).length)return "Skakmat dalam satu langkah.";
  if(item.table) return item.score===0?'Dengan permainan terbaik kedua sisi, posisi ini remis.':
    (item.score>0?'Pihak yang melangkah dapat memaksakan kemenangan.':'Lawan dapat memaksakan kemenangan dari posisi ini.');
  if(item.proof>1)return "Skakmat paksa maksimal "+item.proof+" langkah. Seluruh balasan legal lawan dalam pohon pembuktian telah diperiksa.";
  if(m[3]==='castle')thoughts.push('Rokade memindahkan raja dan benteng dalam satu langkah.');
  else if(m[2])thoughts.push('Promosi pion menjadi '+(PIECE_ID[m[2]]||'bidak')+'.');
  else if(captured!=='.'||m[3]==='ep'){
    const gain=exchangeGain(position,m);
    const target=PIECE_ID[captured.toLowerCase()]||'pion';
    thoughts.push(gain>0?'Tangkapan '+target.toLowerCase()+' memberi keuntungan materi dalam pertukaran di petak '+square(m[1])+'.':
      gain<0?'Pertukaran di '+square(m[1])+' mengorbankan materi.':'Pertukaran di '+square(m[1])+' seimbang secara materi.');
    const consequence=exchangeConsequence(position,m,item.line);
    if(consequence)thoughts.push(consequence);
  }
  if(checked(after))thoughts.push('Memberikan skak yang memaksa respons lawan.');
  const file=m[1]&7, rank=8-(m[1]>>4);
  if(piece==='p' && file>=2 && file<=5 && rank>=3 && rank<=6 && !m[2])thoughts.push('Mendukung perebutan ruang di tengah papan.');
  if(['n','b'].includes(piece) && ((m[0]>>4)===(position.t===1?7:0)))thoughts.push('Mengembangkan perwira dari baris awal.');
  if(!thoughts.length)thoughts.push((PIECE_ID[piece]||'Bidak')+' dari '+square(m[0])+' ke '+square(m[1])+'.');
  return thoughts.slice(0,2).join(' ');
}
function renderSuggestions() {
  const container=$('analysisCards');
  if(!container)return;
  container.replaceChildren();
  const note=$('analysisStatus');
  if(!suggestions.length || suggestionsPosition!==toFen(game)) {
    note.textContent=busy && activeSearch==='multi'?'Menghitung variasi…':
      'Pilih Ide langkah untuk menghitung variasi.';
    return;
  }
  note.textContent=suggestions[0].proof?'Skakmat paksa ditemukan.':'Variasi utama dihitung paling dalam. Skor kandidat dilihat dari sisi yang mendapat giliran.';
  suggestions.forEach((item,i)=>{
    const card=document.createElement('div');
    card.className='analysis-card'+(i===previewedSuggestion?' is-preview':'');
    const head=document.createElement('div');head.className='analysis-card-head';
    const name=document.createElement('div');name.className='analysis-move';
    name.textContent=(i===0?'UTAMA · ':'Alternatif '+i+' · ')+san(game,item.move)+'  ('+uc(item.move)+')';
    const rating=document.createElement('span');rating.className='analysis-rating';
    rating.textContent=(item.proof?'Mat '+item.proof:whiteEvaluation(item.score,1))+(item.table?' · Tabel':' · D'+item.depth);
    head.append(name,rating);
    const explanation=document.createElement('p');
    explanation.textContent=recommendationReason(game,item);
    const actions=document.createElement('div');actions.className='analysis-actions';
    const preview=document.createElement('button');preview.type='button';preview.textContent='Lihat di papan';
    preview.onclick=()=>previewSuggestion(i);
    const use=document.createElement('button');use.type='button';use.textContent='Mainkan langkah';use.className='play-analysis';
    use.onclick=()=>playSuggestion(i);
    actions.append(preview,use);card.append(head,explanation);
    if(item.line?.length>1){
      const line=document.createElement('div');line.className='variation';
      line.textContent=variationSan(game,item.line);
      card.append(line);
    }
    card.append(actions);
    container.append(card);
  });
}
function previewSuggestion(i) {
  if(!canPreviewSuggestions()||busy||suggestionsPosition!==toFen(game)||!suggestions[i])return;
  previewedSuggestion=i;
  bestResult={move:suggestions[i].move,score:suggestions[i].score};
  $('best').textContent=san(game,suggestions[i].move)+' · '+uc(suggestions[i].move);
  $('evaluation').textContent=whiteEvaluation(suggestions[i].score,game.t);
  $('engineLine').textContent=variationSan(game,suggestions[i].line);
  refreshBoard();renderSuggestions();
}
function playSuggestion(i) {
  if(!canPreviewSuggestions()||busy||editing||suggestionsPosition!==toFen(game)||!suggestions[i])return;
  const m=legal(game).find(x=>uc(x)===uc(suggestions[i].move));
  if(m)commitMove(m);
}
function getEngineWorker() {
  if (engineWorker) return engineWorker;
  if (chosenEngine!=='kestrel') { engineWorker=cvCreateUciWorker();return engineWorker; }
  if (typeof Worker!=='function' || typeof KESTREL_WORKER_SOURCE!=='string') throw Error('Worker unavailable');
  const url=URL.createObjectURL(new Blob([KESTREL_WORKER_SOURCE],{type:'text/javascript'}));
  try { engineWorker=new Worker(url); }
  finally { URL.revokeObjectURL(url); }
  // Covers a proactive load that fails before any position has been submitted.
  engineWorker.onerror=()=>{ if (!activeSearch && engineWorker) {engineWorker.terminate(); engineWorker=null;} };
  return engineWorker;
}
function startEngineMatchClock() {
  if(!botTimeLimit || botClockStarted)return;
  botClockStarted=performance.now();botClockStartWall=Date.now();
  if(botClockTicker!==null)clearInterval(botClockTicker);
  botClockTicker=setInterval(updateBotClock,100);
}
function startEngineWatchdog(worker,id,ms) {
  if(searchWatchdog!==null)clearTimeout(searchWatchdog);
  searchWatchdog=setTimeout(()=>{
    searchWatchdog=null;
    if(id!==generation || activeSearch!=='auto')return;
    if(chosenEngine!=='kestrel'){
      // Ask the UCI engine for its bestmove rather than replacing its decision.
      try{worker.stopSearch();}catch(e){worker.terminate();engineWorker=null;activeSearch=null;busy=false;writeHint('UCI stop gagal: '+String(e),true);refresh();return;}
      searchWatchdog=setTimeout(()=>{
        searchWatchdog=null;
        if(id!==generation || activeSearch!=='auto')return;
        worker.terminate();engineWorker=null;settleBotClock();
        activeSearch=null;busy=false;
        writeHint('Stockfish tidak mengembalikan bestmove. Tidak ada langkah pengganti.',true);
        $('engineInfo').textContent='UCI timeout · tidak ada fallback';refresh();persistGame();
      },2600);
      return;
    }
    worker.terminate();engineWorker=null;
    settleBotClock();playEmergencyMove('search deadline');
  },ms+Math.min(75,Math.max(20,ms*0.07)));
}
function requestEngine(mode) {
  if (currentOutcome()) { clearAutomatic(); refresh(); return; }
  // Independent rules-level verification: no worker, cache, book, or
  // heuristic may supersede an immediately available mate.
  const mates=chosenEngine==='kestrel'?directMates(game):[];
  if(mates.length){
    if(mode==='auto'){busy=false;activeSearch=null;commitMove(mates[0],true,{score:29999,info:'Skakmat dalam satu langkah.'});return;}
    bestResult={move:mates[0],score:29999};
    if(mode==='multi'){
      suggestions=mates.slice(0,5).map((move,i)=>({move,uci:uc(move),score:29999,depth:1,nodes:0,primary:i===0,proof:1,line:[uc(move)]}));
      suggestionsPosition=toFen(game);previewedSuggestion=0;
    }
    $('best').textContent=san(game,mates[0])+' · '+uc(mates[0]);
    $('evaluation').textContent=whiteEvaluation(29999,game.t);$('engineInfo').textContent='Skakmat dalam satu langkah';
    writeHint('Skakmat langsung ditemukan.');renderSuggestions();refresh();persistGame();return;
  }
  const preferred = mode==='auto' && chosenEngine==='kestrel' ? openingBookMove(game) : null;
  if (mode==='auto' && chosenEngine==='kestrel') {
    const forced=legal(game);
    if(forced.length===1){busy=false;activeSearch=null;commitMove(forced[0],true,{info:'Satu-satunya langkah legal'});return;}
    if (preferred && !moveList.length) {
      busy=false;activeSearch=null;
      commitMove(preferred, true, {info:'Repertoar pembukaan'});
      return;
    }
  }
  if(mode==='auto' && chosenEngine==='stockfish'){
    const forced=legal(game);
    if(forced.length===1){busy=false;activeSearch=null;commitMove(forced[0],true,{info:'Satu-satunya langkah legal'});return;}
  }
  const snapshot = toFen(game);
  progressCandidate=null; progressDetails=null;
  const ms=mode==='auto'?(chosenEngine==='stockfish'?stockfishMoveMs:chosenEngine==='custom'?10000:allocateBotTime()):thinkTimeMs();
  if (mode==='auto' && chosenEngine==='kestrel' && ms<=0) {
    playEmergencyMove('time reserve');return;
  }
  const id = ++generation;
  busy = true;
  activeSearch = mode;
  activeBudgetMs=ms;
  progressCandidate = null; progressDetails = null;
  if (mode==='auto' && botTimeLimit && chosenEngine==='kestrel')startEngineMatchClock();
  $('best').textContent = mode === 'auto' ? cvEngineLabel()+' berpikir…' : mode === 'multi' ? 'Mencari beberapa langkah…' : 'Menghitung…';
  if(mode==='multi')renderSuggestions();
  $('engineInfo').textContent = 'Analisis · '+(ms/1000).toFixed(2)+'s';
  refresh(); persistGame();
  try {
    const worker=getEngineWorker();
    function engineError(message) {
      if (id !== generation) return;
      worker.terminate(); engineWorker = null;
      if (searchWatchdog!==null) {clearTimeout(searchWatchdog);searchWatchdog=null;}
      settleBotClock();
      if (mode==='auto' && chosenEngine==='kestrel') {
        playEmergencyMove('engine fallback');
        writeHint('Pencarian terhenti.',true);
        return;
      }
      activeSearch = null; busy = false;
      persistGame();
      $('best').textContent = 'Mesin tidak tersedia';
      $('engineInfo').textContent = cvEngineLabel()+' gagal dimuat';
      writeHint(message, true); refresh();
    }
    worker.onerror = e => engineError('Engine worker failed: ' + (e.message || 'unknown error'));
    worker.onmessage = ev => {
      const r = ev.data;
      if (id !== generation || (r.id !== undefined && r.id !== id)) return;
      if (r.type === 'ready') {
        if(chosenEngine!=='kestrel' && mode==='auto' && activeSearch==='auto'){
          startEngineWatchdog(worker,id,ms);
        }
        return;
      }
      if (r.type === 'error') { engineError(cvEngineLabel()+' error: ' + r.error); return; }
      if (r.type === 'progress') {
        $('engineInfo').textContent = 'Kedalaman ' + r.depth + ' · ' + r.nodes.toLocaleString() + ' posisi';
        const found = legalFromPacked(r.move);
        if (found) {progressCandidate=r.move;progressDetails={...r,fen:snapshot};$('best').textContent = san(game, found) + ' · dihitung';}
        return;
      }
      if (r.type === 'multiDone' && mode==='multi') {
        if(searchWatchdog!==null){clearTimeout(searchWatchdog);searchWatchdog=null;}
        activeSearch=null;busy=false;settleBotClock();
        if(snapshot!==toFen(game)){refresh();persistGame();return;}
        const allMoves=legal(game);
        const incoming=Array.isArray(r.candidates)?r.candidates:[];
        const list=incoming.map(item=>{
          const move=allMoves.find(m=>uc(m)===item.uci);
          return move ? {...item,move,score:Number(item.score)||0} : null;
        }).filter(Boolean).sort((a,b)=>Number(!!b.primary)-Number(!!a.primary)||b.score-a.score);
        const best=list[0];
        const filtered=best?list.filter((item,i)=>i===0||
          (item.score>=best.score-110 && item.score>-28000)).slice(0,5):[];
        suggestions=filtered;
        suggestionsPosition=snapshot;
        previewedSuggestion=filtered.length?0:-1;
        if(filtered.length) {
          bestResult={move:filtered[0].move,score:filtered[0].score};
          $('best').textContent=san(game,filtered[0].move)+' · '+uc(filtered[0].move);
          $('evaluation').textContent=whiteEvaluation(filtered[0].score,game.t);
          $('engineLine').textContent=variationSan(game,filtered[0].line);
          $('engineInfo').textContent=`${filtered.length} opsi · ${Math.round(r.elapsed||0)} ms`;
          writeHint('Analisis selesai. Pilih rekomendasi di panel bawah.');
        } else {
          writeHint('Tidak ada kandidat legal yang berhasil dievaluasi.',true);
        }
        renderSuggestions();refresh();persistGame();return;
      }
      if (r.type !== 'done') return;
      if (searchWatchdog!==null) {clearTimeout(searchWatchdog);searchWatchdog=null;}
      // Keep the worker alive: reuse previous searches' cached positions.
      activeSearch = null; busy = false;
      settleBotClock();
      if (snapshot !== toFen(game)) { refresh();persistGame();return; }
      if (mode==='auto'&&chosenEngine==='kestrel'&&botClockExpired) {
        writeHint('Waktu engine habis.',true);
        refresh();persistGame();return;
      }
      const found = legalFromPacked(r.move) || (mode==='auto' && chosenEngine==='kestrel' ? (progressCandidate&&legalFromPacked(progressCandidate)) || chooseEmergencyMove(game) : null);
      if (!found) { writeHint('Mesin belum menemukan langkah legal.', true); refresh();persistGame();return; }
      showEngineResult(r, found);
      if (mode === 'auto') {
        const trainingStart=performance.now();
        const chosen=isKestrelMode('training') ? choosePracticeMove(game,found,r.score) : found;
        if (botTimeLimit && chosenEngine==='kestrel') botClockLeft=Math.max(0,botClockLeft-(performance.now()-trainingStart));
        pendingTrainingNote=uc(chosen)!==uc(found) ?
          'Variasi latihan #'+practiceInaccuracies : '';
        commitMove(chosen, true, uc(chosen)===uc(found) ? {...r,info:searchInfo(r)} : {info:'Variasi latihan'});
      }
      else if (mode === 'play') commitMove(found);
      else { writeHint('Langkah utama ditandai pada papan.'); refresh(); }
    };
    // Main-thread watchdog can terminate an overrun search and use its last
    // fully completed iteration. This prevents slow WebView startup from burning
    // the entire match clock.
    if (mode==='auto' && (chosenEngine!=='kestrel' || botTimeLimit) && (chosenEngine==='kestrel' || worker.ready)) {
      startEngineWatchdog(worker,id,ms);
    }
    const history=(game.half>0?undoStack.slice(-Math.min(100,game.half)):[]).map(toFen);
    const moveHistory=moveList.map(m=>m.uci);
    const rootFen=undoStack.length===moveHistory.length && undoStack.length ? toFen(undoStack[0]) : snapshot;
    const context={id,fen:snapshot,ms,history,rootFen,moves:moveHistory,adaptive:mode==='auto'&&chosenEngine==='stockfish'&&stockfishSearchStyle==='adaptive'&&!stockfishLimit&&!checked(game)};
    worker.postMessage(mode==='multi'?{...context,type:'multi',candidates:chosenEngine==='kestrel'?analysisCandidatePool(game):[]}
      :{...context,type:'search',issuedAt:mode==='auto' && botTimeLimit && chosenEngine==='kestrel'?Date.now():0,book:preferred?(preferred[0]|(preferred[1]<<7)):0});
  } catch(e) {
    if (engineWorker) {engineWorker.terminate();engineWorker=null;}
    if (chosenEngine==='stockfish') {
      const status=$('engineImportStatus');if(status)status.textContent='Stockfish tidak dapat dijalankan: '+String(e.message||e).slice(0,160)+'; tidak ada fallback otomatis.';
    }
    activeSearch=null;busy=false;settleBotClock();persistGame();
    if (mode==='auto'&&chosenEngine==='kestrel') {playEmergencyMove('engine unavailable');return;}
    $('best').textContent = 'Mesin tidak tersedia';
    $('engineInfo').textContent = cvEngineLabel()+' gagal dimuat';
    writeHint('Search unavailable: ' + e.message,true);refresh();
  }
}
function scheduleEngine() {
  if (moveAnimation) return;
  clearAutomatic();
  if (redoStack.length || editing || isAnalysisMode() || (chosenEngine==='kestrel'&&botClockExpired) || humanColor === 0 || game.t === humanColor || currentOutcome()) return;
  busy = true;
  $('best').textContent = 'Menyiapkan mesin…';
  refresh();
  autoTimer = setTimeout(() => {autoTimer = null; if (busy && !editing) requestEngine('auto');}, 15);
}
function undoMove() {
  if (editing || busy || !undoStack.length || !moveList.length) return;
  cvCancelGrades();
  cancelMoveAnimation();
  clearAutomatic();
  let count = 1;
  if (!isAnalysisMode() && humanColor !== 0 && game.t===humanColor && undoStack.length >= 2 && moveList.length >= 2) count = 2;
  const result=cvUndoGroup(game,undoStack,moveList,count);
  if(!result)return;
  game=result.position;
  redoStack.push(result.group);
  previousMove=cvHistoryPrevious(game,undoStack,moveList);
  selection=-1;
  resetAnalysis();
  writeHint('Langkah diurungkan.');
  refresh();
  persistGame();
}
function redoMove() {
  if(editing||busy||!redoStack.length)return;
  cancelMoveAnimation();
  clearAutomatic();
  const group=redoStack[redoStack.length-1],replay=cvReplayGroup(game,group);
  if(!replay){redoStack=[];refresh();persistGame();writeHint('Riwayat langkah tidak sesuai dengan posisi.',true);return;}
  redoStack.pop();
  for(const step of replay.steps){
    undoStack.push(step.before);
    moveList.push(step.entry);
    if(cvGradeEnabled&&(!step.entry.grade||step.entry.grade.kind==='unrated'))cvOnCommittedMove(step.entry,step.before);
  }
  game=replay.position;
  previousMove=replay.steps[replay.steps.length-1].move.slice();
  selection=-1;
  resetAnalysis();
  writeHint('Langkah dikembalikan: '+replay.steps.map(x=>x.entry.san).join(' ')+'.');
  refresh();
  persistGame();
  if(!redoStack.length)scheduleEngine();
}
function flipBoard() {
  const wasAnimating=!!moveAnimation;
  cancelMoveAnimation();
  boardOrientation = -boardOrientation;
  refresh();
  if (wasAnimating && !busy) scheduleEngine();
  persistGame();
  writeHint(editing ? 'Papan editor diputar.' : 'Papan diputar.');
}
function openMenu() {
  closeDialog();
  $('menuOverlay').classList.add('show');
}
function closeOverlay() { $('menuOverlay').classList.remove('show'); }
function closeDialog() {
  $('dialogOverlay').classList.remove('show');
  promotionChoices = null;
  dialogType = '';
}
function showDialog(type, html) {
  closeOverlay();
  dialogType = type;
  $('modal').innerHTML = html;
  $('dialogOverlay').classList.add('show');
}
function openNewGame() {
  newColor = humanColor;
  renderNewGameModal();
}
function renderNewGameModal() {
  const sides = [
    [1, 'P', 'Putih', 'Anda mendapat langkah pertama'],
    [-1, 'p', 'Hitam', cvEngineLabel()+' mendapat langkah pertama'],
    [0, 'N', 'Dua pemain', 'Gerakkan kedua sisi secara manual']
  ];
  const choices = sides.map(([color, piece, name, detail]) =>
    `<button class="choice ${newColor===color?'selected':''}" aria-pressed="${newColor===color}" onclick="chooseNewColor(${color})">
       <span class="choice-art">${chessPieceHTML(piece)}</span><span>${name}<small>${detail}</small></span></button>`).join('');
  showDialog('newgame', `<h2>Partai baru</h2><p>Pilih sisi permainan.</p>${choices}
    <div class="modal-actions"><button onclick="closeDialog()">Batal</button><button class="commit" onclick="startNewGame()">Mulai partai</button></div>`);
}
function chooseNewColor(color) {
  newColor = color;
  renderNewGameModal();
}
function startNewGame() {
  cvCancelGrades();
  cvPendingPractice=null;
  cancelMoveAnimation();
  clearAutomatic();
  busy = false;
  editing = false;
  game = parseFen(BASE_FEN);
  humanColor = newColor;
  boardOrientation = humanColor === -1 ? -1 : 1;
  undoStack = [];
  redoStack = [];
  moveList = [];
  selection = -1;
  previousMove = null;
  resetAnalysis();
  resetBotClock();
  practiceInaccuracies=0;
  pendingTrainingNote='';
  closeDialog();
  writeHint(humanColor === -1 ? 'Anda bermain hitam. '+cvEngineLabel()+' membuka partai.' : 'Partai baru dimulai.');
  refresh();
  persistGame();
  scheduleEngine();
}
function analyzeNow() {
  if (moveAnimation || busy || editing || currentOutcome()) return;
  clearAutomatic();
  if(isAnalysisMode()||chosenEngine!=='kestrel'){
    suggestions=[];suggestionsPosition='';previewedSuggestion=-1;
    uciAnalysisVisible=chosenEngine!=='kestrel';
    renderSuggestions();refresh();
    requestEngine('multi');
  } else requestEngine('analysis');
}
function thinkChanged() { resetAnalysis(); refresh();persistGame(); }
function showPromotion(moves) {
  promotionChoices = moves;
  showDialog('promotion', `<h2>Promosi pion</h2><p>Pilih bidak pengganti pion.</p><div class="modal-actions" style="flex-wrap:wrap;justify-content:center">${['q','r','b','n'].map(p=>`<button class="commit" style="font-size:22px" onclick="choosePromotion('${p}')">${chessPieceHTML(game.t===1?p.toUpperCase():p)}</button>`).join('')}</div><div class="modal-actions"><button onclick="closeDialog()">Batal</button></div>`);
  promotionChoices = moves;
}
function choosePromotion(p) {
  const m = promotionChoices && promotionChoices.find(x => x[2] === p);
  closeDialog();
  if (m) commitMove(m);
}
function openEditor() {
  cancelMoveAnimation();
  clearAutomatic();
  busy = false;
  closeOverlay();
  closeDialog();
  if (!editing) {
    editing = true;
    savedDraft = copyPosition(game);
    draft = copyPosition(game);
    editFrom = -1;
    paletteColor = 1;
    editorTool = 'move';
  }
  $('paletteSide').value = paletteColor === 1 ? 'w' : 'b';
  drawPalette();
  writeHint('Pilih bidak untuk memindahkan atau menghapusnya.');
  refresh();
}
function changePalette() {
  paletteColor = $('paletteSide').value === 'w' ? 1 : -1;
  if (editorTool !== 'erase' && editorTool !== 'move') editorTool = paletteColor === 1 ? editorTool.toUpperCase() : editorTool.toLowerCase();
  drawPalette();
}
function setPaint(tool) {
  editorTool = tool;
  editFrom = -1;
  drawPalette();
  refreshBoard();
}
function drawPalette() {
  const palette = $('palette');
  palette.textContent = '';
  const items = ['move', 'erase', ...['k','q','r','b','n','p'].map(p => paletteColor === 1 ? p.toUpperCase() : p)];
  for (const value of items) {
    const b = document.createElement('button');
    b.className = (value === 'erase' || value === 'move' ? 'tool' : paletteColor === 1 ? 'white' : 'black') + (editorTool === value ? ' active' : '');
    if(value==='erase'||value==='move')b.textContent=value==='erase'?'✕':'↔';else renderChessPiece(b,value);
    b.title = value === 'erase' ? 'Kosongkan petak' : value === 'move' ? 'Pindahkan bidak' : 'Place ' + value;
    b.onclick = () => setPaint(value);
    palette.appendChild(b);
  }
  $('moveTool').style.background = editorTool === 'move' ? '#a9813b' : '';
}
function markDraftDirty() {
  draft.ep = -1; draft.half = 0;
  restrictCastling(draft);
  refresh();
}
function eraseDraftSquare(i) {
  if (!editing) return;
  draft.b[i] = '.';
  editFrom = -1;
  markDraftDirty();
  writeHint('Piece on ' + square(i) + ' deleted.');
}
function moveDraftPiece(from,to,dragGhost=null) {
  if (!editing || draft.b[from] === '.') return;
  const before = copyPosition(draft);
  if (from !== to) {draft.b[to] = draft.b[from];draft.b[from] = '.';}
  editFrom = -1;
  markDraftDirty();
  if(from!==to){
    if(dragGhost)animateDragLanding(dragGhost,to,null);
    else startPieceAnimation(before,[from,to,'',''],null);
  }else if(dragGhost)dragGhost.remove();
  writeHint(from === to ? 'Langkah dibatalkan.' : 'Moved ' + square(from) + ' to ' + square(to) + '.');
}
function paintSquare(i) {
  if (moveAnimation) return;
  if (!editing) return;
  if (editorTool === 'move') {
    if (editFrom < 0) {
      if (draft.b[i] === '.') {writeHint('Pilih bidak putih atau hitam.',true);return;}
      editFrom = i;
      writeHint('Selected ' + square(i) + '. Tap any destination, or X to delete.');
      refresh();return;
    }
    moveDraftPiece(editFrom,i);
  } else if (editorTool === 'erase') {
    eraseDraftSquare(i);
  } else {
    draft.b[i] = editorTool;
    editFrom = -1;
    markDraftDirty();
    writeHint('Placed ' + editorTool + ' on ' + square(i) + '.');
  }
}
function restrictCastling(s) {
  if (s.b[index('e1')] !== 'K' || s.b[index('h1')] !== 'R') s.c &= ~1;
  if (s.b[index('e1')] !== 'K' || s.b[index('a1')] !== 'R') s.c &= ~2;
  if (s.b[index('e8')] !== 'k' || s.b[index('h8')] !== 'r') s.c &= ~4;
  if (s.b[index('e8')] !== 'k' || s.b[index('a8')] !== 'r') s.c &= ~8;
}
function clearEditBoard() {
  if (!editing) return;
  cancelMoveAnimation();
  draft.b.fill('.');
  draft.c = 0;
  draft.ep = -1;
  draft.half = 0;
  draft.full = 1;
  editFrom = -1;
  writeHint('Papan dikosongkan. Tempatkan kedua raja.');
  refresh();
}
function openEditOptions() {
  if (!editing) return;
  showDialog('editrules', `<h2>Aturan papan</h2><p>Atur giliran dan hak rokade.</p>
   <label class="label">Giliran</label><select id="editTurn"><option value="w" ${draft.t===1?'selected':''}>Putih</option><option value="b" ${draft.t===-1?'selected':''}>Hitam</option></select>
   <label class="label">Hak rokade</label><div class="castles"><label><input type="checkbox" id="cwk" ${draft.c&1?'checked':''}/>Putih O-O</label><label><input type="checkbox" id="cwq" ${draft.c&2?'checked':''}/>Putih O-O-O</label><label><input type="checkbox" id="cbk" ${draft.c&4?'checked':''}/>Hitam O-O</label><label><input type="checkbox" id="cbq" ${draft.c&8?'checked':''}/>Hitam O-O-O</label></div>
   <div class="modal-actions"><button onclick="closeDialog()">Batal</button><button class="commit" onclick="saveEditOptions()">Simpan</button></div>`);
}
function saveEditOptions() {
  if (!editing) { closeDialog(); return; }
  draft.t = $('editTurn').value === 'w' ? 1 : -1;
  draft.c = ($('cwk').checked?1:0)|($('cwq').checked?2:0)|($('cbk').checked?4:0)|($('cbq').checked?8:0);
  restrictCastling(draft);
  closeDialog();
  writeHint('Aturan papan disimpan.');
  refresh();
}
function validateDraft(s) {
  const pieces = s.b.filter((p,i) => on(i));
  if (pieces.filter(p => p === 'K').length !== 1 || pieces.filter(p => p === 'k').length !== 1) return 'Papan harus memiliki satu raja putih dan satu raja hitam.';
  for (const i of [0,1,2,3,4,5,6,7,112,113,114,115,116,117,118,119]) {
    if (s.b[i].toLowerCase() === 'p') return 'Pion tidak boleh berada di baris 1 atau 8.';
  }
  const w = s.b.indexOf('K'), b = s.b.indexOf('k');
  if (Math.abs((w & 7) - (b & 7)) <= 1 && Math.abs((w >> 4) - (b >> 4)) <= 1) return 'Kedua raja tidak boleh berdampingan.';
  if (checked(s, -s.t)) return 'Giliran tidak valid. Raja pihak yang baru bergerak sedang diskak.';
  return '';
}
let cvPendingPractice=null;
function applyEditor() {
  if (!editing) return;
  cancelMoveAnimation();
  restrictCastling(draft);
  const error = validateDraft(draft);
  if (error) { writeHint(error, true); $('editorHint').textContent = 'Periksa letak raja dan giliran.'; return; }
  clearAutomatic();
  cvCancelGrades();
  game = copyPosition(draft);
  if(cvPendingPractice){humanColor=cvPendingPractice.player;if(humanColor!==0){boardOrientation=humanColor;if(isAnalysisMode()){appMode='optimal';$('modeChoice').value=appMode;try{localStorage.setItem(MODE_KEY,appMode);}catch{}}}cvPendingPractice=null;}
  editing = false;
  draft = null;
  savedDraft = null;
  undoStack = [];
  redoStack = [];
  moveList = [];
  selection = -1;
  previousMove = null;
  resetAnalysis();resetBotClock();
  writeHint('Posisi dari editor diterapkan.');
  refresh();
  persistGame();
  scheduleEngine();
}
function cancelEditor() {
  if (!editing) return;
  if(cvPendingPractice){boardOrientation=cvPendingPractice.previousOrientation;cvPendingPractice=null;}
  cancelMoveAnimation();
  editing = false;
  draft = null;
  savedDraft = null;
  editFrom = -1;
  writeHint('Pengeditan dibatalkan.');
  refresh();
  scheduleEngine();
}
function openFen() {
  showDialog('fen', `<h2>Impor / ekspor FEN</h2><p>FEN memuat posisi, giliran, hak rokade, en passant, dan penghitung langkah.</p><textarea class="fen-field" id="fenField" spellcheck="false"></textarea><div class="modal-actions"><button onclick="copyFen()">Salin</button><button onclick="importFen()" class="commit">Muat FEN</button></div><div class="modal-actions"><button onclick="closeDialog()">Tutup</button></div>`);
  $('fenField').value = toFen(editing ? draft : game);
}
function copyFen() {
  const val = $('fenField').value;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(val).then(() => writeHint('FEN disalin.')).catch(() => writeHint('FEN tersedia di kotak teks.'));
  } else {
    $('fenField').focus(); $('fenField').select();
    writeHint('Pilih teks untuk menyalin FEN.');
  }
}
function importFen() {
  cvPendingPractice=null;
  cancelMoveAnimation();
  try {
    const candidate = parseFen($('fenField').value);
    const error = validateDraft(candidate);
    if (error) throw Error(error);
    clearAutomatic();
    busy = false;
    cvCancelGrades();
    editing = false;
    game = candidate;
    undoStack = [];
    redoStack = [];
    moveList = [];
    selection = -1;
    previousMove = null;
    resetAnalysis();resetBotClock();
    closeDialog();
    writeHint('Posisi FEN dimuat.');
    refresh();
    persistGame();
    scheduleEngine();
  } catch(e) {
    writeHint('FEN error: ' + e.message, true);
  }
}
// Keep game state across activity recreation (such as phone rotation).
const STORAGE_KEY = 'chess_vision_v04_state'; // preserve v0.4 save data
function persistGame() {
  try {
    const data = {fen:toFen(game), appMode, practiceInaccuracies, humanColor, boardOrientation, moveList, previousMove,
      undoStack:undoStack.map(toFen),redoStack:redoStack.slice(-500),botTimeLimit,botClockLeft:botClockStarted?botClockLeft:effectiveBotTime(),
      botClockStartWall:botClockStarted?botClockStartWall:0,botClockExpired};
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch(e) { /* Some WebViews disable local file storage. Play without persistence. */ }
}
function restoreGame() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    const candidate = parseFen(data.fen);
    if (validateDraft(candidate)) return;
    game = candidate;
    if(APP_MODES[data.appMode])appMode=data.appMode;
    if(isKestrelMode('training') && practiceLevel==='optimal')practiceLevel='rare';
    humanColor = [1,-1,0].includes(data.humanColor) ? data.humanColor : 1;
    boardOrientation = [-1,1].includes(data.boardOrientation) ? data.boardOrientation : 1;
    undoStack = Array.isArray(data.undoStack) ? data.undoStack.slice(-500).map(parseFen) : [];
    moveList = Array.isArray(data.moveList) ? data.moveList.slice(-500) : [];
    for(const e of moveList)if(e.grade?.kind==='pending')e.grade={kind:'unrated',depth:0};
    redoStack=cvRestoreRedo(game,data.redoStack);
    previousMove = Array.isArray(data.previousMove) ? data.previousMove : null;
    practiceInaccuracies = Number.isInteger(data.practiceInaccuracies) ? Math.max(0,data.practiceInaccuracies) : 0;
    if ([0,15000,30000,60000,120000,300000,600000].includes(data.botTimeLimit))botTimeLimit=data.botTimeLimit;
    botClockLeft=Number.isFinite(data.botClockLeft)?Math.max(0,data.botClockLeft):botTimeLimit;
    // A suspended Android activity is not an active engine search: never charge its wall time.
    botClockExpired=!!data.botClockExpired||(botTimeLimit>0&&botClockLeft<=0);
  } catch(e) { /* An invalid save must not block the application. */ }
}
// Responsive, one-screen board layout. Orientation never changes the human's color.
restoreGame();
// Only Kestrel is prewarmed; a restored Stockfish selection is initialized lazily.
setTimeout(()=>{ try {if(chosenEngine==='kestrel')getEngineWorker();} catch (_) {} },30);
$('trainingMode').value = practiceLevel;
$('modeChoice').value=appMode;
$('soundToggle').checked = soundEnabled;
$('soundStyle').value = soundStyle;
$('soundState').textContent = soundEnabled ? 'ON' : 'OFF';
$('botMatchTime').value=String(botTimeLimit);
updateBotClock();
window.addEventListener('resize', () => { cancelMoveAnimation(true); measureBoard(); refreshBoard(); });
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { cancelMoveAnimation(true); measureBoard(); refreshBoard(); });
refresh();
if (!isAnalysisMode() && humanColor !== 0 && game.t !== humanColor) scheduleEngine();

cvInitManager();
