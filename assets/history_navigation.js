'use strict';
// Every redo group is tied to its starting FEN and replayed with the legal move generator.
function cvReplayGroup(position,group){
 if(!group||group.start!==toFen(position)||!Array.isArray(group.entries)||group.entries.length<1||group.entries.length>2)return null;
 let p=position;const steps=[];
 for(const old of group.entries){
  if(!old||typeof old.uci!=='string')return null;
  const m=legal(p).find(x=>uc(x)===old.uci);
  if(!m||old.t!==p.t||old.full!==p.full)return null;
  const entry={...old,san:san(p,m)};
  if(entry.grade?.kind==='pending')entry.grade={kind:'unrated',depth:0};
  steps.push({before:p,entry,move:m});p=apply(p,m);
 }
 if(group.end!==toFen(p))return null;
 return {position:p,steps};
}
function cvUndoGroup(position,undo,moves,count){
 if(!Number.isInteger(count)||count<1||count>2||undo.length<count||moves.length<count)return null;
 const before=undo[undo.length-count];
 const group={start:toFen(before),end:toFen(position),entries:moves.slice(-count)};
 if(!cvReplayGroup(before,group))return null;
 undo.splice(-count,count);moves.splice(-count,count);
 return {position:before,group};
}
function cvRestoreRedo(position,saved){
 if(!Array.isArray(saved))return [];
 const valid=[];let p=position;
 for(const group of saved.slice(-500).reverse()){
  const next=cvReplayGroup(p,group);if(!next)break;
  valid.push({start:group.start,end:group.end,entries:next.steps.map(x=>x.entry)});p=next.position;
 }
 return valid.reverse();
}
function cvHistoryPrevious(position,undo,moves){
 const before=undo[undo.length-1],entry=moves[moves.length-1];
 if(!before||!entry)return null;
 const m=legal(before).find(x=>uc(x)===entry.uci);
 return m&&toFen(apply(before,m))===toFen(position)?m.slice():null;
}
