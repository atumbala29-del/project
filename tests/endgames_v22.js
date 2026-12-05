'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const samples=require('./three_men_samples.json');
const duels=require('./liquidations.json');
const trades=require('./rook_trades.json');
const square=s=>'abcdefgh'[s&7]+(8-(s>>4));
const uci=m=>square(m&127)+square((m>>7)&127)+({2:'n',3:'b',4:'r',5:'q'}[(m>>14)&7]||'');
async function load(file){
 const e=(await WebAssembly.instantiate(fs.readFileSync(path.join(__dirname,file)),{env:{time_ms:()=>performance.now(),progress:()=>{}}})).instance.exports;
 e.init_engine();return e;
}
function set(e,fen){
 const bytes=Buffer.from(fen+'\0');new Uint8Array(e.memory.buffer,e.input_ptr(),bytes.length).set(bytes);
 assert.equal(e.set_fen(),1);
}
(async()=>{
 const latest=await load('../assets/kestrel.wasm'),old=await load('reference/kestrel_v21.wasm');
 for(const p of samples){
  set(latest,p.fen);assert.equal(latest.endgame_score(),p.score,p.fen);
  const move=latest.think(10,20);assert(move,p.fen);
  if(p.score>=0)assert.equal(Math.sign(latest.result_score()),Math.sign(p.score),p.fen);
  assert.equal(latest.endgame_score(),p.score,'Search modified '+p.fen);
 }
 for(const [title,positions] of [['Pawn duels',duels],['Rook exchanges',trades]]){
  const totals=[0,0],drawnTrades=[0,0];
  for(const [i,p] of positions.entries()){
   const moves=[];
   for(const [j,e] of [old,latest].entries()){
    set(e,p.fen);
    const m=uci(e.think(Number(process.env.TIME_MS||300),40));moves.push(m);
    totals[j]+=Number(p.winning.includes(m));
    drawnTrades[j]+=Number(Array.isArray(p.capture)?p.capture.includes(m):m===p.capture);
   }
   console.log(title,i+1,p.fen,'reference',p.winning.join(','),'V2.1/V2.2',moves.join('/'));
  }
  if(title==='Rook exchanges')assert.equal(drawnTrades[1],0,'The tested losing liquidation must be avoided');
  console.log(JSON.stringify({title,positions:positions.length,timeMs:Number(process.env.TIME_MS||300),winningMoves:totals,drawnCaptures:drawnTrades}));
 }
 console.log('Exact probes',samples.length);
})().catch(error=>{console.error(error);process.exitCode=1;});
