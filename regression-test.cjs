'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=__dirname;
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const engine=read('engine.js'),core=read('review-dom-core.js'),bg=read('background.js'),host=read('review-host.js');
const block=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert(i>=0&&j>i);return s.slice(i,j);};
for(const name of fs.readdirSync(root).filter(x=>x.endsWith('.js')))new Function(read(name));
const routes=new Function(core+'\nreturn ['+
 "'https://www.chess.com/play/computer','https://www.chess.com/play/computer/Junior-BOT?fresh=true','https://www.chess.com/play/online','https://www.chess.com/game/live/123','https://www.chess.com/analysis/game/live/123','https://lichess.org/abcdefgh','https://lichess.org/analysis','https://www.chess.com/play/computer?bot=a&bot=b'"+
 '].map(cvCandidateUrl);')();
assert.deepEqual(routes,[true,true,false,false,false,false,true,false]);
const rules=new Function(engine+'\n'+core+
 '\nfunction perft(p,d){if(!d)return 1;return legal(p).reduce((n,m)=>n+perft(apply(p,m),d-1),0);}' +
 '\nconst base=parseFen(BASE_FEN),seq="e4 e5 Nf3 Nf6 Nxe5 Qe7 d4 Nxe4 Bd3 d5 O-O Bf5 f3 Nd6 Bxf5 Nxf5 g4 Nd6 Re1 Qh4".split(" ");' +
 '\nlet p=base;for(const t of seq){const m=legal(p).find(x=>cvDomSanToken(san(p,x))===t);if(!m)throw Error(t);p=apply(p,m);}' +
 '\nconst target=toFen(p).split(" ")[0],compact=seq.map(t=>t==="Re1"?cvDomFigurineToken("e1","R"):t);' +
 '\nconst replay=cvDomReplay(compact,target),cycle=["Nf3","Nf6","Ng1","Ng8"],repeat=cvDomRecover(null,BASE_FEN.split(" ")[0],"computer",[[...cycle,...cycle]]);' +
 '\nreturn {perft:[1,2,3].map(d=>perft(base,d)),fen:replay&&toFen(replay.position),reject:!cvDomReplay(compact.slice(0,-1),target),draw:drawReason(repeat.position,historyCounts(repeat.position,repeat.steps.map(s=>s.before)))};')();
assert.deepEqual(rules.perft,[20,400,8902]);
assert.equal(rules.fen,'rn2kb1r/ppp2ppp/3n4/3pN3/3P2Pq/5P2/PPP4P/RNBQR1K1 w kq - 3 11');
assert.equal(rules.reject,true);
assert.equal(rules.draw,'pengulangan tiga kali');
const dynamic=new Function(core+
 "\nconst maxThreads=8,navigator={userAgent:'Desktop'},userBaseSettings={depth:40,seconds:60,hint:true,threads:5,hash:512},autoMoveState={enabled:false,dynamicTimer:true,dynamicThreshold:30},settings={...userBaseSettings};function resetHintLock(){}\n"+
 block(bg,'function resolveDynamicHostSettings(','function sessionAction(')+block(host,'function applySettings(','function state(')+
 "\nreturn [20,45,90].map(t=>{applySettings(resolveDynamicHostSettings(t).settings);return [settings.depth,settings.seconds]});")();
assert.deepEqual(dynamic,[[8,1],[10,2],[40,60]]);
const manifest=JSON.parse(read('manifest.json'));
assert.equal(manifest.cross_origin_embedder_policy.value,'require-corp');
assert.equal(manifest.cross_origin_opener_policy.value,'same-origin');
assert.equal(manifest.side_panel.default_path,'review-panel.html');
assert(!manifest.action.default_popup);
const resources=new Function(read('uci.js')+'\nreturn [cvWebResources({threads:5,hash:512},8,true),cvWebResources({threads:5,hash:512},8,false)];')();
assert.equal(resources[0].threads,5);
assert.equal(resources[1].threads,1);
console.log('PASS: syntax, practice routes, chess rules, FEN replay, repetition, dynamic timer, manifest, and thread configuration');
console.log('Browser integration and actual WASM execution are not covered by this test.');
