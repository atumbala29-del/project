const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cv-world-test-')),ext=path.join(root,'extension');
 fs.cpSync(path.resolve('dist/chess-vision-chrome'),ext,{recursive:true});
 const url='https://worldchess.com/game/7c50240e-a596-478c-ae89-1d109d00e96c';
 const mp=path.join(ext,'manifest.json'),m=JSON.parse(fs.readFileSync(mp,'utf8'));m.host_permissions=['https://worldchess.com/*'];fs.writeFileSync(mp,JSON.stringify(m));
 const bp=path.join(ext,'background.js'),bg=fs.readFileSync(bp,'utf8');fs.writeFileSync(bp,bg.replace("chrome.tabs.query({active:true,currentWindow:true})","chrome.tabs.query({url:"+JSON.stringify(url)+"})"));
 const ctx=await chromium.launchPersistentContext(path.join(root,'profile'),{channel:'chromium',headless:true,args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--no-sandbox']});
 try{
  await ctx.route(url,r=>r.fulfill({contentType:'text/html',body:`<!doctype html><style>.cg-board{display:block;position:relative;width:480px;height:480px}.cg-piece{position:absolute;width:60px;height:60px;background:#aaa;pointer-events:none}</style><div>Non-rated</div><button id="hint" hidden>Hint</button><button>Undo</button><div class="cg-board" data-cg-type="board"><div id="layer" style="position:absolute;inset:0;transform:rotate(0deg);pointer-events:none"><div id="pieces" style="position:absolute;inset:0"></div></div><div class="cg-titles"><div class="row">abcdefgh</div></div></div><div data-component="GameNotationHorizontal" id="history"></div><button id="next">Next</button><button id="flip">Flip</button><script>
   const root=document.querySelector('#pieces'),seq=['rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R','rnbqkb1r/ppp2ppp/3p1n2/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R'],names={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
   function render(n){const moves=['e4','e5','f3','f6','d4','d6'].slice(0,n?6:4);document.querySelector('#history').innerHTML=moves.map((m,i)=>'<button id="move_'+i+'_horizontal_fixture"><div data-component="Chesspiece"><svg><path d="M0 0L1 1"/></svg></div><div data-component="GameNotationMoveNotation">'+m+'</div></button>').join('');root.replaceChildren();seq[n].split('/').forEach((row,y)=>{let x=0;for(const p of row){if(/[1-8]/.test(p)){x+=Number(p);continue;}const el=document.createElement('div');el.className='cg-piece '+(p===p.toUpperCase()?'w':'b')+p.toLowerCase();el.dataset.cgType='piece';el.dataset.square=String(y*16+x);el.style.transform='translate('+x*60+'px,'+y*60+'px)';root.append(el);x++;}});}
   render(0);document.querySelector('#next').onclick=()=>render(1);document.querySelector('#flip').onclick=()=>{document.querySelector('#layer').style.transform='rotate(180deg)';document.querySelector('.cg-titles .row').innerHTML='hgfedcba'.split('').map(c=>'<span>'+c+'</span>').join('');};
  </script>`}));
  const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:20000}),id=new URL(sw.url()).host;
  const tab=await ctx.newPage();await tab.goto(url);
  const panel=await ctx.newPage();await panel.goto('chrome-extension://'+id+'/review-panel.html');
  await panel.locator('#settingsPanel summary').click();
  await panel.locator('#depth').selectOption('8');await panel.locator('#seconds').selectOption('2');await panel.locator('#threads').selectOption('1');await panel.locator('#hash').selectOption('32');
  await panel.locator('#attach').click();await panel.locator('#status').filter({hasText:'kontrol latihan'}).waitFor({timeout:30000});
  assert.equal(await tab.locator('[data-cv-review-overlay]').count(),0);
  await tab.locator('#hint').evaluate(e=>e.hidden=false);
  await panel.locator('#attach').click();try{await panel.locator('#status').filter({hasText:'Papan terhubung'}).waitFor({timeout:30000});}catch(e){console.error('CONNECT STATUS:',await panel.locator('#status').textContent());console.error('ENGINE:',await panel.locator('#engine').textContent());throw e;}
  await tab.locator('[data-cv-review-overlay] svg').waitFor({state:'attached',timeout:90000});
  await tab.locator('#next').click();
  await panel.locator('#fen').filter({hasText:''}).waitFor({state:'attached'});
  await tab.locator('[data-cv-grade-side="player"]:not([data-cv-grade="pending"]):not([data-cv-grade="unrated"])').waitFor({state:'attached',timeout:90000});
  await tab.locator('#flip').click();
  await panel.locator('#status').filter({hasText:'Hitam di bawah'}).waitFor({timeout:15000});
  await tab.locator('#hint').evaluate(e=>e.hidden=true);
  await tab.locator('[data-cv-review-overlay]').waitFor({state:'detached',timeout:15000});
  console.log('PASS: World Chess 0x88 DOM fixture, rotation, practice gate, real engine and mode exit');
 }finally{await ctx.close();fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1)});
