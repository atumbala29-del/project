const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({});vm.runInContext(['assets/engine.js','assets/history_navigation.js'].map(p=>fs.readFileSync(p,'utf8')).join('\n'),ctx);
vm.runInContext(`
let p=parseFen(BASE_FEN),u=[],m=[],r=[];
function play(uci){const x=legal(p).find(x=>uc(x)===uci);if(!x)throw Error(uci);u.push(p);m.push({uci,t:p.t,full:p.full,san:san(p,x),grade:{kind:'best'}});p=apply(p,x);}
play('e2e4');play('e7e5');play('g1f3');play('b8c6');
const end=toFen(p);
let a=cvUndoGroup(p,u,m,2);p=a.position;r.push(a.group);
a=cvUndoGroup(p,u,m,2);p=a.position;r.push(a.group);
if(toFen(p)!==BASE_FEN||m.length!==0||u.length!==0)throw Error('undo');
r=cvRestoreRedo(p,JSON.parse(JSON.stringify(r)));
if(r.length!==2)throw Error('restore');
while(r.length){const q=cvReplayGroup(p,r.pop());for(const s of q.steps){u.push(s.before);m.push(s.entry);}p=q.position;}
if(toFen(p)!==end||m.length!==4||u.length!==4||m[3].grade.kind!=='best')throw Error('redo');
if(uc(cvHistoryPrevious(p,u,m))!=='b8c6')throw Error('last move');
a=cvUndoGroup(p,u,m,1);p=a.position;
if(cvReplayGroup(parseFen(BASE_FEN),a.group)!==null)throw Error('wrong position');
if(cvRestoreRedo(p,[{...a.group,end:BASE_FEN}]).length!==0)throw Error('corrupt save');
for(const [fen,uci] of [['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1','e5d6'],['4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1','e1g1'],['4k3/P7/8/8/8/8/8/4K3 w - - 0 1','a7a8q']]){
 p=parseFen(fen);u=[];m=[];play(uci);const expected=toFen(p);a=cvUndoGroup(p,u,m,1);if(toFen(cvReplayGroup(a.position,a.group).position)!==expected)throw Error('special move');
}
`,ctx);
const html=fs.readFileSync('assets/index.html','utf8'),app=fs.readFileSync('assets/app.js','utf8');
for(const id of ['undoBtn','redoBtn','analyzeBtn','flipBtn'])assert(html.includes('id="'+id+'"'));
assert(!html.includes('id="analyzeLabel"'));assert(app.includes('redoStack=cvRestoreRedo(game,data.redoStack)'));
assert(app.includes('redoStack = []; // A new move'));
console.log('PASS: paired and single undo/redo, save restore, legal replay, special moves, toolbar contract');
