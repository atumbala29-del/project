const assert=require('node:assert/strict');
const rec=require('../assets/vision_recognition.js');
function synthetic(kind,color,bg,shift=0){const n=40,out=new Uint8ClampedArray(n*n*4);for(let y=0;y<n;y++)for(let x=0;x<n;x++){const xx=x-shift-20,yy=y-20;let hit=false;if(kind==="p")hit=(xx*xx+(yy+7)**2<25)||(Math.abs(xx)<4&&yy>=-4&&yy<9)||(Math.abs(xx)<9&&yy>=9&&yy<13);if(kind==="b")hit=(Math.abs(xx)+Math.abs(yy+7)<10)||(Math.abs(xx)<5&&yy>=-2&&yy<9)||(Math.abs(xx)<10&&yy>=9&&yy<13);if(kind==="q")hit=(yy>=-13&&yy<-5&&Math.abs(xx)<12&&(Math.abs(xx)%5<3||yy>-9))||(yy>=-5&&yy<9&&Math.abs(xx)<8)||(yy>=9&&yy<13&&Math.abs(xx)<13);const k=(y*n+x)*4;out.set(hit?color:bg,k);out[k+3]=255;}return out;}
const templates=[];for(const k of ['p','b','q'])for(const color of [[238,238,238],[32,32,32]]){const p=color[0]>100?k.toUpperCase():k;templates.push({p,feature:rec.extract(synthetic(k,color,[118,150,85]))});}
let count=0;for(const t of templates)for(const bg of [[118,150,85],[238,238,210],[140,170,180]])for(const shift of [-1,0,1]){const k=t.p.toLowerCase(),color=t.p===k?[32,32,32]:[238,238,238];const v=rec.classify(rec.extract(synthetic(k,color,bg,shift)),templates);assert.equal(v.p,t.p,JSON.stringify(v));count++;}
const blank=synthetic('empty',[30,30,30],[118,150,85]);assert.equal(rec.classify(rec.extract(blank),templates).p,'.');
const tiny=blank.slice();for(let y=18;y<22;y++)for(let x=18;x<22;x++){const j=(y*40+x)*4;tiny.set([20,20,20,255],j);}assert.equal(rec.classify(rec.extract(tiny),templates).uncertain,true);
const mismatch=rec.classify(rec.extract(synthetic('q',[238,238,238],[118,150,85])),templates.filter(t=>t.p!=='Q'));assert.notEqual(mismatch.p,'.');
console.log('PASS: '+count+' synthetic piece/theme/shift cases plus occupancy and mismatch checks');
