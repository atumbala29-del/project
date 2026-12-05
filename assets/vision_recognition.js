const CVRecognition = (function recognitionFactory(){
 const median=a=>{const b=a.slice().sort((x,y)=>x-y);return b.length?b[Math.floor(b.length/2)]:0;};
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
 const mean=a=>a.reduce((x,y)=>x+y,0)/Math.max(1,a.length);
 function extract(rgba,n=40){
  const at=(x,y)=>{let i=4*(y*n+x);return [rgba[i],rgba[i+1],rgba[i+2]]};
  const samples=[];for(let y=2;y<n-2;y+=3)for(let x=2;x<n-2;x+=3)if((x<n*.2||x>=n*.8)&&(y<n*.2||y>=n*.8))samples.push(at(x,y));
  let bg=samples[0],votes=-1;
  for(const p of samples){const v=samples.filter(q=>dist(p,q)<26).length;if(v>votes){votes=v;bg=p;}}
  const group=samples.filter(p=>dist(p,bg)<26);bg=[0,1,2].map(i=>median(group.map(p=>p[i])));
  const threshold=Math.max(20,Math.min(43,median(group.map(p=>dist(p,bg)))*3+18));
  const raw=Array(n*n).fill(0),l=Array(n*n).fill(0);
  for(let y=2;y<n-2;y++)for(let x=2;x<n-2;x++){const p=at(x,y),i=y*n+x;raw[i]=dist(p,bg)>threshold?1:0;l[i]=(p[0]*.2126+p[1]*.7152+p[2]*.0722)/255;}
  const seen=new Uint8Array(n*n),components=[];
  for(let i=0;i<raw.length;i++){if(!raw[i]||seen[i])continue;let q=[i],central=0;seen[i]=1;for(let k=0;k<q.length;k++){const j=q[k],x=j%n,y=Math.floor(j/n);if(x>=n*.2&&x<n*.8&&y>=n*.12&&y<n*.88)central++;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const xx=x+dx,yy=y+dy,z=yy*n+xx;if(xx>=0&&xx<n&&yy>=0&&yy<n&&raw[z]&&!seen[z]){seen[z]=1;q.push(z);}}}components.push({q,central});}
  const mask=Array(n*n).fill(0);
  for(const c of components)if(c.q.length>=4&&c.central>=3)for(const j of c.q)mask[j]=1;
  const pix=[];let minX=n,minY=n,maxX=-1,maxY=-1;
  for(let i=0;i<mask.length;i++)if(mask[i]){let x=i%n,y=Math.floor(i/n);pix.push(i);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  const count=pix.length,w=Math.max(1,maxX-minX+1),h=Math.max(1,maxY-minY+1);
  const occupancy=count<10?'empty':count<34||w<5||h<7?'ambiguous':'occupied';
  const norm=[],rows=[],cols=[];for(let y=0;y<24;y++)for(let x=0;x<24;x++){const xx=minX+Math.min(w-1,Math.floor((x+.5)*w/24)),yy=minY+Math.min(h-1,Math.floor((y+.5)*h/24));norm.push(count?mask[yy*n+xx]:0);}
  for(let j=0;j<12;j++){let row=0,col=0;for(let k=0;k<24;k++)for(let z=0;z<2;z++){row+=norm[(2*j+z)*24+k];col+=norm[k*24+2*j+z];}rows.push(row/48);cols.push(col/48);}
  const interior=pix.filter(i=>mask[i-1]&&mask[i+1]&&mask[i-n]&&mask[i+n]).map(i=>l[i]);const light=(interior.length>=8?interior:pix.map(i=>l[i])).sort((a,b)=>a-b);
  const tones=[.25,.5,.75].map(t=>light[Math.floor(t*Math.max(0,light.length-1))]||0);
  return {v:241,n,mask,norm,rows,cols,tones,count,occupancy,aspect:w/h,fill:count/(w*h),w:w/n,h:h/n,bg};
 }
 function iou(a,b){let inter=0,union=0;for(let i=0;i<a.length;i++){if(a[i]||b[i])union++;if(a[i]&&b[i])inter++;}return union?1-inter/union:0;}
 function aligned(a,b){let best=1,n=a.n;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){let inter=0;for(let y=2;y<n-2;y++)for(let x=2;x<n-2;x++)if(a.mask[y*n+x]&&b.mask[(y+dy)*n+x+dx])inter++;const union=a.count+b.count-inter;best=Math.min(best,union?1-inter/union:0);}return best;}
 function distance(a,b){
  if(!a||!b||a.v!==241||b.v!==241)return 99;
  const profile=mean(a.rows.map((v,i)=>Math.abs(v-b.rows[i])).concat(a.cols.map((v,i)=>Math.abs(v-b.cols[i]))));
  const tone=mean(a.tones.map((v,i)=>Math.abs(v-b.tones[i])));
  const shape=.42*iou(a.norm,b.norm)+.23*aligned(a,b)+.20*profile+.08*Math.min(1,Math.abs(Math.log(a.aspect/b.aspect)))+.07*Math.abs(a.fill-b.fill);
  return shape+.48*tone+.10*(Math.abs(a.w-b.w)+Math.abs(a.h-b.h));
 }
 function classify(a,templates){
  if(a.occupancy==='empty')return {p:'.',uncertain:false,confidence:null,occupancy:'empty'};
  if(a.occupancy==='ambiguous')return {p:'.',uncertain:true,confidence:null,occupancy:'ambiguous'};
  const scores={};
  for(const t of templates){if(t.feature?.v!==241||t.feature.occupancy!=='occupied')continue;let score=distance(a,t.feature);if(t.calibrated)score=Math.max(0,score-.025);scores[t.p]=Math.min(scores[t.p]??Infinity,score);}
  const ranked=Object.keys(scores).sort((x,y)=>scores[x]-scores[y]);if(!ranked.length)return {p:'.',uncertain:true,confidence:null,occupancy:'occupied'};
  const p=ranked[0],score=scores[p],margin=ranked.length>1?scores[ranked[1]]-score:0;
  return {p,uncertain:score>.24||margin<.045,confidence:null,score,margin,occupancy:'occupied',alternatives:ranked.slice(0,3)};
 }
 return {extract,distance,classify};
})();
if(typeof module!=='undefined')module.exports=CVRecognition;
