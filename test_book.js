// Verify the actual mobile opening index with the independent UI move generator.
'use strict';
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,'assets',name),'utf8');
const context=vm.createContext({});
vm.runInContext(read('engine.js')+'\n'+read('openings.js')+'\nglobalThis.data={OPENING_REPERTOIRE,parseFen,legal,uc,BASE_FEN,apply,toFen,legalEpSquare,square};',context);
const {OPENING_REPERTOIRE,parseFen,legal,uc,BASE_FEN,apply,toFen,legalEpSquare,square}=context.data;
function key(position){
 const fields=toFen(position).split(' ').slice(0,4), ep=legalEpSquare(position);
 fields[3]=ep<0?'-':square(ep);
 return fields.join(' ');
}
const start=key(parseFen(BASE_FEN));
assert.deepEqual([...OPENING_REPERTOIRE[start].moves].sort(),['c2c4','d2d4','e2e4','g1f3']);
const visited=new Set(),queue=[start];
let count=0;
while(queue.length){
 const fen=queue.pop();
 if(visited.has(fen)) continue;
 visited.add(fen);
 const entry=OPENING_REPERTOIRE[fen];
 assert(entry,fen);
 const position=parseFen(fen+' 0 1');
 const moves=legal(position);
 for(const text of entry.moves){
  const move=moves.find(m=>uc(m)===text);
  assert(move,fen+' '+text);
  queue.push(key(apply(position,move)));
  count++;
 }
}
assert.equal(visited.size,Object.keys(OPENING_REPERTOIRE).length);
console.log(visited.size,'reachable positions and',count,'legal opening moves.');
