const fs=require('fs'),assert=require('assert');
(async()=>{const e=(await WebAssembly.instantiate(fs.readFileSync(__dirname+'/assets/kestrel.wasm'),{env:{time_ms:()=>performance.now(),progress:()=>{}}})).instance.exports;e.init_engine();
 const sq=n=>'abcdefgh'[n&7]+(8-(n>>4));const uci=m=>sq(m&127)+sq((m>>7)&127)+({2:'n',3:'b',4:'r',5:'q'}[(m>>14)&7]||'');
 const cases=JSON.parse(fs.readFileSync(__dirname+'/mate_cases.json'));
 function set(s){const b=new TextEncoder().encode(s+'\0');new Uint8Array(e.memory.buffer,e.input_ptr(),b.length).set(b);assert.equal(e.set_fen(),1);}
 for(const c of cases){set(c.fen);const before=e.perft(2);let m=e.think(c.mate===1?10:1000,40);assert.ok(c.answers.includes(uci(m)),c.fen+' '+uci(m));assert.equal(e.result_proof(),c.mate,c.fen);assert.equal(e.perft(2),before,'board integrity');}
 for(const fen of ['7k/5Q2/6K1/8/8/8/8/8 b - - 0 1','7k/6Q1/6K1/8/8/8/8/8 b - - 0 1']){set(fen);assert.equal(e.think(100,10),0);assert.equal(e.result_proof(),0);console.log('terminal',fen,e.result_score());}
 console.log('Verified mate proofs',cases.reduce((a,c)=>(a[c.mate]=(a[c.mate]||0)+1,a),{}));})();
