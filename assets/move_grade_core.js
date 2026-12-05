'use strict';
/* Compare all legal moves at the same completed search depth. */
function cvGradeCategory(x){
 if(x.forced)return 'forced';
 if(x.missedMate)return 'blunder';
 if(x.depth>=3&&x.sacrifice>=200&&x.loss<=15&&x.played>=0&&x.best<2500&&x.unique&&x.verifiedSacrifice)return 'brilliant';
 if(x.isMate||x.loss<=10)return 'best';
 if(x.loss<=25)return 'excellent';
 if(x.loss<=85&&Math.abs(x.played)<=45&&x.best>=x.played+30)return 'interesting';
 if(x.loss<=55)return 'good';
 if(x.loss<=110)return 'inaccuracy';
 if(x.loss<=240)return 'mistake';
 return 'blunder';
}
function cvGradePosition(fen,uci,budget=1300){
 const root=parseFen(fen),moves=legal(root),playedMove=moves.find(m=>uc(m)===uci);
 if(!playedMove)throw Error('Illegal move');
 const deadline=Date.now()+Math.max(250,Math.min(2000,budget)),TIME={};let visits=0;
 function clock(){if((++visits&31)===0&&Date.now()>deadline)throw TIME;}
 function node(s,depth,alpha,beta,ply,qleft){
  clock();const check=checked(s),all=legal(s);
  if(!all.length)return check?-30000+ply:0;
  if(s.half>=100)return 0;
  let best=-32000,candidates=all;
  if(depth<=0){const stand=evaluate(s);if(qleft<=0)return stand;if(!check){if(stand>=beta)return stand;alpha=Math.max(alpha,stand);best=stand;candidates=all.filter(m=>s.b[m[1]]!=='.'||m[2]||m[3]==='ep');}if(!candidates.length)return stand;}
  for(const m of candidates.sort((a,b)=>ordering(s,b)-ordering(s,a))){
   const value=-node(apply(s,m),Math.max(0,depth-1),-beta,-alpha,ply+1,depth<=0?qleft-1:qleft);
   best=Math.max(best,value);alpha=Math.max(alpha,value);if(alpha>=beta)break;
  }return best;
 }
 let scores=null,completed=0,ordered=moves.slice().sort((a,b)=>ordering(root,b)-ordering(root,a));
 for(let depth=1;depth<=3;depth++){
  try{const next=[];for(const m of ordered){if(Date.now()>deadline)throw TIME;next.push({m,value:-node(apply(root,m),depth-1,-32000,32000,1,2)});}
   next.sort((a,b)=>b.value-a.value||uc(a.m).localeCompare(uc(b.m)));scores=next;completed=depth;ordered=next.map(x=>x.m);
  }catch(e){if(e!==TIME)throw e;break;}
 }
 if(!scores)return {kind:'unrated',depth:0};
 const top=scores[0],actual=scores.find(v=>uc(v.m)===uci),after=apply(root,playedMove),loss=Math.max(0,top.value-actual.value);
 const isMate=checked(after)&&!legal(after).length,missedMate=top.value>=29999&&actual.value<29000;
 let sacrifice=0,verifiedSacrifice=false;
 if(completed>=3&&loss<=15&&moves.length>1&&actual.value>=0&&top.value<2500){
  try{const moved=after.b[playedMove[1]].toLowerCase(),gain=val[root.b[playedMove[1]].toLowerCase()]||0;
   if('nbrq'.includes(moved)&&!playedMove[2])for(const reply of legal(after).filter(m=>m[1]===playedMove[1])){
    if(Date.now()>deadline)throw TIME;const net=exchangeGain(after,reply)-gain;if(net<200)continue;
    const replyScore=node(apply(after,reply),1,-32000,32000,2,2);
    if(replyScore>=0&&Math.abs(replyScore-actual.value)<=80){sacrifice=Math.max(sacrifice,net);verifiedSacrifice=true;}
   }
  }catch(e){if(e!==TIME)throw e;}
 }
 const unique=scores.length>1&&top.value-scores[1].value>=35;
 const kind=cvGradeCategory({forced:moves.length===1,isMate,missedMate,depth:completed,sacrifice,verifiedSacrifice,unique,loss,played:actual.value,best:top.value});
 return {kind,depth:completed,loss,bestScore:top.value,playedScore:actual.value,best:uc(top.m),bestSan:san(root,top.m),playedSan:san(root,playedMove),side:root.t,sacrifice,isMate,missedMate};
}
