'use strict';
/* Post-move feedback. Never executes or recommends moves in external games. */
function cvOpportunityMaterial(p,team){
 const weights={p:100,n:300,b:300,r:500,q:900,k:0};
 let total=0;for(const piece of p.b)if(piece!=='.')total+=side(piece)*team*(weights[piece.toLowerCase()]||0);
 return total;
}
function cvOpportunityReplay(root,line,expected){
 let pos=root,items=[],material=cvOpportunityMaterial(root,root.t),settled=false;
 const tokens=typeof line==='string'?line.trim().split(/\s+/).slice(0,10):[];
 if(tokens[0]!==expected)return {san:[],net:0,settled:false};
 for(const token of tokens){
  const m=legal(pos).find(x=>uc(x)===token);if(!m)break;
  items.push(san(pos,m));pos=apply(pos,m);
  // Avoid claiming a material win after the first half of an exchange.
  if(items.length%2===0){material=cvOpportunityMaterial(pos,root.t);settled=true;}
  if(!legal(pos).length){material=cvOpportunityMaterial(pos,root.t);settled=true;break;}
 }
 return {san:items,net:material-cvOpportunityMaterial(root,root.t),settled};
}
function cvDetectOpportunity(root,played,best,r){
 if(!played||!best||uc(played)===uc(best)||!Number.isFinite(r.bestScore)||!Number.isFinite(r.playedScore))return null;
 const loss=r.bestScore-r.playedScore,b=r.bestScore,p=r.playedScore;
 const mateBest=b>29000,matePlayed=p>29000;
 const bestAfter=apply(root,best),immediate=checked(bestAfter)&&!legal(bestAfter).length;
 const ideal=cvOpportunityReplay(root,r.bestLine,uc(best)),actual=cvOpportunityReplay(root,r.playedLine,uc(played));
 // Exact immediate mate does not depend on search depth. Other claims require a useful search.
 if(!immediate&&r.depth<8)return null;
 let type='',title='',reason='',priority='Sedang';
 if((immediate||mateBest)&&!matePlayed){
  type='mate';title='Skakmat terlewat';priority='Kritis';reason=immediate?'Ada skakmat dalam satu langkah.':'Stockfish menemukan jalur skakmat paksa yang tidak dipertahankan.';
 }else if(p< -29000&&b>= -29000){
  type='defense';title='Kesempatan bertahan terlewat';priority='Kritis';reason='Alternatif menghindari skakmat paksa yang muncul setelah langkah aktual.';
 }else if(!mateBest&&p>=-29000&&loss>=100&&b>=100&&p<=50){
  type='advantage';title='Kesempatan unggul terlewat';priority=loss>=200?'Tinggi':'Sedang';reason='Alternatif memberi keunggulan yang tidak diperoleh lewat langkah aktual.';
 }else if(loss>=90&&ideal.settled&&actual.settled&&ideal.net>=100&&ideal.net-actual.net>=100&&!mateBest){
  type='material';title='Kesempatan material terlewat';priority=loss>=200?'Tinggi':'Sedang';reason='Pada variasi engine, alternatif menghasilkan perolehan material bersih yang lebih besar.';
 }else if(loss>=90&&b>=-60&&p<=-100){
  type='rescue';title='Kesempatan menyelamatkan posisi';priority=loss>=200?'Tinggi':'Sedang';reason='Alternatif mempertahankan posisi yang lebih dekat ke seimbang.';
 }else if(!mateBest&&p>=-29000&&loss>=75&&b>=70){
  type='increase';title='Kesempatan memperbesar keunggulan';priority=loss>=200?'Tinggi':'Sedang';reason='Alternatif mempertahankan atau meningkatkan keuntungan posisi dengan lebih baik.';
 }else return null;
 const unique=Number.isFinite(r.secondScore)&&b-r.secondScore>=75;
 return {type,title,reason,priority,best:uc(best),bestSan:san(root,best),playedSan:san(root,played),bestScore:b,playedScore:p,loss,depth:r.depth,unique,line:ideal.san,review:typeof cvBuildOpportunityReview==='function'?cvBuildOpportunityReview(root,best,r.bestLine):null,material:ideal.settled&&actual.settled?ideal.net-actual.net:null};
}
function cvOpportunityText(o){if(!o)return '';return o.title+' · Prioritas '+o.priority+' · '+o.bestSan;}
function cvOpportunityBlock(o){
 if(!o)return null;
 const box=document.createElement('div');box.className='cv-opportunity';
 const head=document.createElement('strong'),reason=document.createElement('small'),compare=document.createElement('small');
 head.textContent='⊙ '+o.title+' · Prioritas '+o.priority;
 reason.textContent=o.reason+(o.unique?' Alternatif ini jauh lebih kuat dari kandidat kedua.':'');
 compare.textContent='Dimainkan: '+o.playedSan+' ('+cvGradeScore(o.playedScore)+') · Seharusnya: '+o.bestSan+' ('+cvGradeScore(o.bestScore)+')';
 box.append(head,reason,compare);
 if(o.type==='material'&&o.material>0){const m=document.createElement('small');m.textContent='Selisih material dalam variasi: '+(o.material/100).toFixed(1)+' pion ekuivalen.';box.append(m);}
 if(o.review){const info=cvOpportunityCaptureSummary(o.review);if(info){const target=document.createElement('small');target.textContent=info;box.append(target);}const open=document.createElement('button');open.type='button';open.className='cv-review-open';open.textContent='Lihat di papan';open.onclick=()=>cvOpenOpportunityReview(o);box.append(open);}
 if(o.line.length){const line=document.createElement('small');line.textContent='Variasi: '+o.line.join(' ');box.append(line);}
 return box;
}
