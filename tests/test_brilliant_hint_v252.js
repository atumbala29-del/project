const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({});
vm.runInContext(['assets/engine.js','assets/opportunity_review.js','assets/missed_opportunity.js','assets/bottom_move_hint.js'].map(p=>fs.readFileSync(p,'utf8')).join('\n'),ctx);
const run=(fen,r)=>vm.runInContext('cvHintValidate('+JSON.stringify(fen)+','+JSON.stringify(r)+')',ctx);
// Synthetic engine scores exercise the rule, not claims of actual chess strength.
// White bishop sacrifices on h7; king takes, white plays Ng5+.
const fen='rnbq1rk1/ppp2ppp/4pn2/3p4/3P4/3BPN2/PPP2PPP/RNBQK2R w KQ - 0 1';
const r={best:'d3h7',bestScore:160,secondScore:20,secondMove:'e1g1',depth:16,bestLine:'d3h7 g8h7 f3g5'};
const candidate=run(fen,r);assert(candidate&&candidate.brilliant);assert.equal(candidate.brilliant.square,'h7');assert(candidate.brilliant.loss>=200);
for(const change of [{depth:8},{secondScore:140},{secondMove:'d3h7'},{bestLine:'d3h7 f6h7'},{bestScore:-30},{bestLine:'d3h7 g8h7'}]){const x=run(fen,{...r,...change});assert(x&&!x.brilliant);}
const ordinary=run('4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1',{best:'c3d5',bestScore:350,secondScore:0,secondMove:'e1f1',depth:16,bestLine:'c3d5 e8f8 d5c7'});assert(ordinary&&!ordinary.brilliant);
const host=fs.readFileSync('shared/src/main/java/com/chessvision/analysis/MoveAnalysisHost.java','utf8');assert(host.includes('restrict?1:2')&&host.includes('result.put("secondScore",second.score)'));
console.log('PASS: conservative brilliant suggestion, rejects shallow/tied/invalid/incomplete/losing/ordinary captures');
