/* Targeted regressions for exchange safety, variations and local draw rules. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const assets = path.join(__dirname, '../assets');
const rules = vm.runInNewContext(fs.readFileSync(path.join(assets, 'engine.js'), 'utf8') +
  '\n;({parseFen,toFen,legal,apply,uc,san,checked,gameOutcome,historyCounts,positionKey,exchangeGain})');
const {parseFen,toFen,legal,apply,uc,san,checked,gameOutcome,historyCounts,positionKey,exchangeGain} = rules;
const square = n => 'abcdefgh'[n & 7] + (8 - (n >> 4));
const decode = m => square(m & 127) + square((m >>> 7) & 127) + ({2:'n',3:'b',4:'r',5:'q'}[(m>>>14)&7] || '');
function findMove(s, text) {
  const m = legal(s).find(m => uc(m) === text);
  assert(m, 'Illegal '+text+' in '+toFen(s));
  return m;
}
function walk(fen, moves) {
  let s=parseFen(fen);
  const past=[];
  for (const text of moves) { past.push(s); s=apply(s,findMove(s,text)); }
  return {s,past};
}
(async () => {
  const e=(await WebAssembly.instantiate(fs.readFileSync(path.join(assets,'kestrel.wasm')),
    {env:{time_ms:()=>performance.now(),progress:()=>{}}})).instance.exports;
  e.init_engine();
  function set(s) {
    const bytes=Buffer.from(toFen(s)+'\0');
    new Uint8Array(e.memory.buffer,e.input_ptr(),bytes.length).set(bytes);
    assert.equal(e.set_fen(),1);
  }
  function search(s, past=[], ms=280, depth=30) {
    if (typeof s==='string') s=parseFen(s);
    e.clear_history();
    for (const entry of past) { set(entry); e.add_history(); }
    set(s);
    const result=e.think(ms,depth);
    const move=result?decode(result):null;
    const line=[];
    let node=s;
    for (let i=0;e.line_move(i);i++) {
      const m=findMove(node,decode(e.line_move(i)));
      line.push(san(node,m)); node=apply(node,m);
      assert(i<112);
    }
    if (move) {findMove(s,move);assert.equal(decode(e.line_move(0)),move);}
    return {move,score:e.result_score(),proof:e.result_proof(),line};
  }
  for (const [fen,trap] of [
    ['3rk3/8/8/3p4/8/8/3Q4/6K1 w - - 0 1','d2d5'],
    ['6k1/3q4/8/8/3P4/8/8/3RK3 b - - 0 1','d7d4']]) {
    const s=parseFen(fen);
    assert(exchangeGain(s,findMove(s,trap))<0);
    assert.notEqual(search(s).move,trap);
    if(e.set_book_move) {
      const bad=findMove(s,trap);
      e.set_book_move(bad[0]|(bad[1]<<7));
      assert.notEqual(search(s).move,trap,'A book preference must not override the refutation');
      e.set_book_move(0);
    }
    console.log('Poisoned pawn avoided',trap);
  }
  const sacr='5r1k/6pp/7N/3Q4/8/8/5PPP/6K1 w - - 0 1';
  const forced=search(sacr,[],800);
  assert.equal(forced.move,'d5g8'); assert.equal(forced.proof,2);
  assert.deepEqual(forced.line,['Qg8+','Rxg8','Nf7#']);
  console.log('Queen sacrifice',forced.line.join(' '));
  const pin=parseFen('4k3/4n3/8/3p4/2B5/8/8/4R1K1 w - - 0 1');
  assert.equal(exchangeGain(pin,findMove(pin,'c4d5')),100);
  const pat=parseFen('k7/8/2K5/1Q6/8/8/8/8 w - - 0 1');
  const st=apply(pat,findMove(pat,'b5b6'));
  assert.equal(gameOutcome(st,legal(st),new Map()),'Remis · pat');
  assert.notEqual(search(pat).move,'b5b6');
  const win=walk('6k1/6p1/8/8/8/8/R5P1/6K1 b - - 1 1',
    ['g8h8','a2a1','h8g8','a1a2','g8h8','a2a1','h8g8']);
  assert.equal(historyCounts(win.s,win.past).get(positionKey(apply(win.s,findMove(win.s,'a1a2')))),2);
  const choice=search(win.s,win.past);
  assert.notEqual(choice.move,'a1a2');
  const draw=apply(win.s,findMove(win.s,'a1a2')), past=[...win.past,win.s];
  assert.equal(gameOutcome(draw,legal(draw),historyCounts(draw,past)),'Remis · pengulangan tiga kali');
  assert.equal(search(draw,past).move,null);
  console.log('Winning side avoids third repetition',choice.move);
  const lost=walk('7k/6p1/8/8/8/8/R5P1/6K1 w - - 2 2',
    ['a2a1','h8g8','a1a2','g8h8','a2a1','h8g8','a1a2']);
  const save=search(lost.s,lost.past);
  assert.equal(save.move,'g8h8'); assert.equal(save.score,0);
  console.log('Losing side saves draw',save.move);
  const clock='6k1/8/8/8/8/8/P7/R5K1 w - - ';
  assert.ok(['a2a3','a2a4'].includes(search(clock+'99 80').move));
  assert.equal(search(clock+'100 80').move,null);
  assert.equal(search(clock+'10 80').move!==null,true);
  const lastMate=search('6k1/5ppp/8/8/8/4Q3/5PPP/6K1 w - - 99 80');
  assert.equal(lastMate.move,'e3e8');
  assert.equal(search('4Q1k1/5ppp/8/8/8/8/5PPP/6K1 b - - 100 80').score,-30000);
  for (const [placement,same] of [['k3r3/8/8/3pP3/8/8/8/4K3',true],['k7/8/8/3pP3/8/8/8/4K3',false]]) {
    const ep=parseFen(placement+' w - d6 0 1'), no=parseFen(placement+' w - - 8 5');
    assert.equal(positionKey(ep)===positionKey(no),same);
    assert.equal(search(no,[ep,ep]).move===null,same);
  }
  const rights=parseFen('4k3/8/8/8/8/8/8/4K2R w K - 8 5');
  const noRights=parseFen(toFen(rights).replace(' w K ',' w - '));
  assert.notEqual(positionKey(rights),positionKey(noRights));
  assert(search(noRights,[rights,rights]).move);
  for (const fen of ['8/8/8/4k3/8/8/4K3/3N4 w - - 0 1','4k3/7b/8/8/8/8/8/1B2K3 w - - 0 1']) {
    const s=parseFen(fen);
    assert(gameOutcome(s,legal(s),new Map()).includes('material'));
    assert.equal(search(s).move,null);
  }
  console.log('Stalemate, halfmove boundary, en passant, castling rights and dead material checked.');
})().catch(error=>{console.error(error);process.exitCode=1;});
