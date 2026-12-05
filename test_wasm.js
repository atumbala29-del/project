const fs=require('fs'),assert=require('assert');
let cb=[];
(async()=>{
const bytes=fs.readFileSync(__dirname+'/assets/kestrel.wasm');
const inst=(await WebAssembly.instantiate(bytes,{env:{time_ms:()=>performance.now(),progress:(...a)=>cb.push(a)}})).instance;
const e=inst.exports;
const set=s=>{const b=new TextEncoder().encode(s+'\0');new Uint8Array(e.memory.buffer,e.input_ptr(),b.length).set(b);assert.equal(e.set_fen(),1,s);};
e.init_engine();
const start='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
set(start);
for(const [d,w] of [[1,20],[2,400],[3,8902],[4,197281]]) {const got=e.perft(d);console.log('perft',d,got,'expected',w);assert.equal(got,w);}
set('r3k2r/p1ppqpb1/bn2pnp1/2pP4/1p2P3/2N2N2/PPQBBPPP/R3K2R w KQkq - 0 1');
console.log('kiwi perft',1,e.perft(1),2,e.perft(2));
set(start);
let t=performance.now(),m=e.think(1500,40);console.log('search',m,e.result_depth(),e.result_nodes(),e.result_score(),'elapsed',Math.round(performance.now()-t),'ms','progress',cb.length);assert.ok(e.result_depth()>=2);console.log('WASM tests pass');
})();
