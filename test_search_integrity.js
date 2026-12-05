const fs=require('fs');const assert=require('assert');const bin=fs.readFileSync(__dirname+'/assets/kestrel.wasm');let count=0;
(async()=>{let e=(await WebAssembly.instantiate(bin,{env:{time_ms:()=>performance.now(),progress:()=>{count++;}}})).instance.exports;e.init_engine();
function set(fen){let b=new TextEncoder().encode(fen+'\0');new Uint8Array(e.memory.buffer,e.input_ptr(),b.length).set(b);assert.equal(e.set_fen(),1);}
const cases=[['start','rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',8902],['midgame','r3k2r/p1ppqpb1/bn2pnp1/2pP4/1p2P3/2N2N2/PPQBBPPP/R3K2R w KQkq - 0 1',null]];
for (const [name,fen,expected] of cases){set(fen);let before=e.perft(3);if(expected!==null)assert.equal(before,expected);for(let t of [10,80,300]){const m=e.think(t,60);assert(m,'must return a move');assert.equal(e.perft(3),before,`board mutated after search ${name} t=${t}`);console.log(name,t,'depth',e.result_depth(),'nodes',e.result_nodes(),'perft3',before);}}
console.log('INTEGRITY TEST PASSED',count,'completed depth notifications');})();
