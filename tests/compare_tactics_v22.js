/* Paired first-move test. Both versions receive the same position and time.
   The puzzle's published first move is the reference, not a measured Elo. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const cases=require('./tactical_positions.json');
const budget=Number(process.env.TIME_MS||700);
const versions=['reference/kestrel_v21.wasm','../assets/kestrel.wasm'];
const square=s=>'abcdefgh'[s&7]+(8-(s>>4));
const uci=m=>square(m&127)+square((m>>7)&127)+({2:'n',3:'b',4:'r',5:'q'}[(m>>14)&7]||'');
async function load(file){
 return WebAssembly.compile(fs.readFileSync(path.resolve(__dirname,file)));
}
(async()=>{
 const modules=await Promise.all(versions.map(load));
 const totals=[0,0],themes={};
 for(const [i,puzzle] of cases.entries()){
  const picks=[];
  // Alternate execution order. Reset caches and search history for independent positions.
  for(const j of (i%2?[1,0]:[0,1])){
   const e=(await WebAssembly.instantiate(modules[j],{env:{time_ms:()=>performance.now(),progress:()=>{}}})).exports;
   e.init_engine();e.clear_history();
   const fen=Buffer.from(puzzle.fen+'\0');
   new Uint8Array(e.memory.buffer,e.input_ptr(),fen.length).set(fen);
   assert.equal(e.set_fen(),1);
   const move=e.think(budget,60);assert(move);
   picks[j]=uci(move);
   const hits=themes[puzzle.theme] ||= [0,0,0];
   if(picks[j]===puzzle.best){totals[j]++;hits[j]++;}
  }
  themes[puzzle.theme][2]++;
  console.log(puzzle.id,puzzle.theme,puzzle.best,...picks);
 }
 console.log(JSON.stringify({puzzles:cases.length,timeMs:budget,v21:totals[0],v22:totals[1],themes}));
})().catch(error=>{console.error(error);process.exitCode=1;});
