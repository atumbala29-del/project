const assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm');
const manager=fs.readFileSync('assets/engine_manager.js','utf8');
const end=manager.indexOf('const CV_ALLOWED_ELO_MIN');
assert(end>0);
function boot(saved){
  const values=new Map(Object.entries(saved)), writes=[];
  const context=vm.createContext({localStorage:{
    getItem:key=>values.get(key)??null,
    setItem:(key,value)=>{values.set(key,String(value));writes.push([key,String(value)]);}
  }});
  const state=vm.runInContext(manager.slice(0,end)+'\n({chosenEngine,stockfishLimit,stockfishElo,stockfishSearchStyle,stockfishMoveMs,stockfishThreads,stockfishHashMb})',context);
  return {state,writes};
}
const stockfish={chessvision_v23_engine:'stockfish',chessvision_v23_limit:'1',chessvision_v23_elo:'2800',chessvision_v239_sf_search_style:'fixed',chessvision_v238_sf_think_ms:'5000',chessvision_v238_sf_threads:'3',chessvision_v238_sf_hash_mb:'256'};
for(let i=0;i<3;i++){
  const {state,writes}=boot(stockfish);
  assert.equal(state.chosenEngine,'stockfish');assert.equal(state.stockfishLimit,true);
  assert.equal(state.stockfishElo,2800);assert.equal(state.stockfishSearchStyle,'fixed');
  assert.equal(state.stockfishMoveMs,5000);assert.equal(state.stockfishThreads,3);assert.equal(state.stockfishHashMb,256);
  assert.equal(writes.length,0);
}
for(const choice of ['kestrel','custom','invalid']){
  const {state,writes}=boot({chessvision_v23_engine:choice});
  assert.equal(state.chosenEngine,choice==='invalid'?'kestrel':choice);
  assert.equal(writes.length,0);
}
assert.equal(boot({}).state.chosenEngine,'kestrel');
const app=fs.readFileSync('assets/app.js','utf8');
assert(app.includes("if(chosenEngine==='kestrel')getEngineWorker()"));
console.log('PASS: last engine and UCI preferences survive restart; restored Stockfish remains lazy');
