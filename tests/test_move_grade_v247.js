const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const engine=fs.readFileSync('assets/engine.js','utf8'),core=fs.readFileSync('assets/move_grade_core.js','utf8'),ctx=vm.createContext({});vm.runInContext(engine+'\n'+core,ctx);
const call=x=>vm.runInContext('cvGradeCategory('+JSON.stringify(x)+')',ctx),base={loss:0,played:0,best:0,depth:3};
for(const [x,expected] of [[{loss:0},'best'],[{loss:20},'excellent'],[{loss:40,played:100,best:140},'good'],[{loss:70,played:0,best:70},'interesting'],[{loss:100},'inaccuracy'],[{loss:180},'mistake'],[{loss:300},'blunder'],[{sacrifice:300,unique:true,verifiedSacrifice:true,played:50,best:50},'brilliant'],[{depth:2,sacrifice:300,unique:true,verifiedSacrifice:true},'best'],[{forced:true},'forced'],[{missedMate:true},'blunder']])assert.equal(call({...base,...x}),expected);
const mate=vm.runInContext("cvGradePosition('7k/5Q2/6K1/8/8/8/8/8 w - - 0 1','f7g7',1600)",ctx);assert.equal(mate.kind,'best');assert(mate.isMate);assert(mate.depth>=1);
const black=vm.runInContext("cvGradePosition('8/8/8/8/8/6k1/5q2/7K b - - 0 1','f2g2',1600)",ctx);assert.equal(black.kind,'best');assert.equal(black.side,-1);
const wk=vm.createContext({});vm.runInContext(fs.readFileSync('assets/move_grade_worker_bundle.js','utf8'),wk);assert(vm.runInContext('CV_MOVE_GRADE_WORKER',wk).startsWith(engine+'\n'+core));
console.log('PASS: category thresholds, conservative brilliant, both-color mate, offline worker bundle');
