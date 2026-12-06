'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('review-dom-bridge.js','utf8');
const cut=(start,end)=>{const a=src.indexOf(start),b=src.indexOf(end,a+start.length);assert(a>=0&&b>a);return src.slice(a,b);};
const ctx=vm.createContext({
 Date:{now:()=>4000},hudEligible:()=>true,moveJobCurrent:()=>true,
 boardSnapshot:()=>null,autoMoveIssue:'',lastConfirmedAutoMoveKey:'',
 finishAutoMove:()=>{},moveLater:()=>{throw Error('unexpected timer');},
 connection:true,autoMove:{enabled:true},trustedMoving:false,autoMoveJob:null,
 lastAutoMoveKey:'',held:1,deferredRecommendationKey:''
});
vm.runInContext(cut(' function finishAfterPosition(',' // Restore the promotion-menu'),ctx);
vm.runInContext(cut(' function scheduleAutoMove(',' function normalizeSanFigurines('),ctx);
ctx.scheduleAutoMove({}, {from:'e2',to:'e4'}, 'position-1');
assert.equal(ctx.deferredRecommendationKey,'position-1');
assert.match(ctx.autoMoveIssue,/stabil/);
ctx.lastAutoMoveKey='position-1';ctx.deferredRecommendationKey='';
ctx.scheduleAutoMove({}, {from:'e2',to:'e4'}, 'position-1');
assert.equal(ctx.deferredRecommendationKey,'');
let finished=0;ctx.finishAutoMove=()=>finished++;
ctx.finishAfterPosition({key:'position-1'},3000);
assert.equal(finished,1);assert.match(ctx.autoMoveIssue,/tidak dikirim ulang/);
assert.equal(ctx.lastAutoMoveKey,'position-1');
assert.equal(ctx.lastConfirmedAutoMoveKey,'');
ctx.boardSnapshot=()=>({key:'position-2'});
ctx.finishAfterPosition({key:'position-1'},3000);
assert.equal(ctx.lastConfirmedAutoMoveKey,'position-1');assert.equal(ctx.autoMoveIssue,'');
console.log('Practice synchronization regression checks passed');
