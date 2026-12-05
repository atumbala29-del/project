const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync('assets/vision_review_v241.js','utf8');
const begin=code.indexOf('function cvReviewIndex('),end=code.indexOf('openImageImport=function()',begin);
const renderer=code.slice(code.indexOf('rotateImportReview=function()'),code.indexOf('const cvOldUseImagePosition='));
function elem(){return {children:[],style:{},dataset:{},attrs:{},checked:true,set textContent(v){this.children=[];},setAttribute(k,v){this.attrs[k]=v;},appendChild(c){this.children.push(c);}}}
const nodes={reviewBoard:elem(),reviewPalette:elem(),cvReviewConfirmed:elem(),cvReviewOrientation:elem()};
const ctx=vm.createContext({importData:{review:Array.from({length:64},(_,i)=>({p:i===0?'r':i===63?'R':'.',uncertain:i===63})),previewOrientation:1,selected:-1,paint:'move'},$:id=>nodes[id],document:{createElement:elem},IMG_TYPES:'KQRBNPkqrbnp',square:i=>'abcdefgh'[i&7]+(8-(i>>4)),renderChessPiece:(b,p)=>{b.piece=p;},localStorage:{getItem:()=>null,setItem:()=>{}},cvOrientationKey:'test',drawImageReview:null,rotateImportReview:null});
vm.runInContext(code.slice(begin,end)+renderer,ctx);
const original=JSON.stringify(ctx.importData.review);
for(const side of [1,-1]){ctx.importData.previewOrientation=side;ctx.drawImageReview();assert.equal(nodes.reviewBoard.children.length,64);assert.equal(nodes.reviewBoard.children[0].dataset.square,side===1?'a8':'h1');assert.equal(nodes.reviewBoard.children[63].dataset.square,side===1?'h1':'a8');assert.equal(nodes.reviewBoard.children[0].piece,side===1?'r':'R');for(let i=0;i<64;i++)assert.equal(ctx.cvReviewIndex(ctx.cvReviewIndex(i,side),side),i);}
ctx.rotateImportReview();assert.equal(JSON.stringify(ctx.importData.review),original);ctx.rotateImportReview();assert.equal(JSON.stringify(ctx.importData.review),original);
nodes.reviewBoard.children[0].onclick();assert.equal(ctx.importData.selected,63);nodes.reviewPalette.children[0].onclick();assert.equal(ctx.importData.review[63].p,'.');assert.equal(ctx.importData.review[0].p,'r');
const app=fs.readFileSync('assets/app.js','utf8');assert(app.includes('humanColor=cvPendingPractice.player'));assert(app.includes('tapSquare(i);'));assert(app.includes('if (matching.length === 1) { commitMove(matching[0]); return; }'));
console.log('PASS: 128 orientation round-trips, preview corners, rotation immutability, black-side correction, internal practice source contract');
