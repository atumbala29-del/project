const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cv-host-test-')),ext=path.join(root,'extension'),profile=path.join(root,'profile');
 fs.cpSync(path.resolve('dist/chess-vision-chrome'),ext,{recursive:true});
 // Test-only permissions and tab targeting for a local, intercepted computer-board fixture.
 // Neither change is included in the distributed extension.
 const mp=path.join(ext,'manifest.json'),m=JSON.parse(fs.readFileSync(mp,'utf8'));m.host_permissions=['https://www.chess.com/*','https://lichess.org/*'];fs.writeFileSync(mp,JSON.stringify(m));
 const bp=path.join(ext,'background.js'),bg=fs.readFileSync(bp,'utf8');fs.writeFileSync(bp,bg.replace("chrome.tabs.query({active:true,currentWindow:true})","chrome.tabs.query({url:'https://www.chess.com/play/computer'})"));
 const ctx=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:false,args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--no-sandbox']});
 try{
  await ctx.route('https://www.chess.com/play/computer*',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><style>wc-chess-board{display:block;position:relative;width:480px;height:480px;background:#eee}.piece{position:absolute;width:12.5%;height:12.5%;background:#ccc}</style><wc-chess-board></wc-chess-board><button id="next">Next</button><script>
  const root=document.querySelector('wc-chess-board');
  const seq=['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR','rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR','r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R'];
  let n=0;function render(){root.replaceChildren();seq[n].split('/').forEach((row,y)=>{let x=0;for(const p of row){if(/[1-8]/.test(p)){x+=Number(p);continue;}const e=document.createElement('div');e.className='piece '+(p===p.toUpperCase()?'w':'b')+p.toLowerCase()+' square-'+(x+1)+(8-y);e.style.left=x*12.5+'%';e.style.top=y*12.5+'%';root.append(e);x++;}});}render();document.getElementById('next').onclick=()=>{if(n<2)n++;render();};
  </script>`}));
  const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:20000}),id=new URL(sw.url()).host;
  const tab=await ctx.newPage();await tab.goto('https://www.chess.com/play/computer');
  const panel=await ctx.newPage();await panel.goto('chrome-extension://'+id+'/review-panel.html');
  await panel.locator('#settingsPanel summary').click();
  assert.equal(await panel.locator('#hintMode').inputValue(),'realtime');
  await panel.locator('#hintMode').selectOption('final');
  await panel.locator('#depth').selectOption('8');await panel.locator('#seconds').selectOption('2');await panel.locator('#threads').selectOption('1');await panel.locator('#hash').selectOption('32');
  assert.equal(await panel.locator('#gradeOpponent').isChecked(),false,'opponent grading defaults OFF');
  await panel.locator('#gradeOpponent').check();
  await panel.locator('#connectKey').click();await panel.locator('#capturePad').press('F7');
  assert.equal(await panel.locator('#connectKey').textContent(),'F7');
  await panel.evaluate(async()=>{const settings=JSON.parse(localStorage.getItem('cv-review-panel-settings'));const r=await chrome.runtime.sendMessage({target:'cv-bg',action:'settings',settings});if(!r?.ok)throw Error('shortcut settings not acknowledged');});
  await tab.bringToFront();await tab.waitForFunction(()=>document.hasFocus()&&document.visibilityState==='visible');await tab.keyboard.press('F7');
  try{await panel.locator('#status').filter({hasText:'Papan terhubung'}).waitFor({timeout:30000});}catch(e){console.error('CONNECT STATUS:',await panel.locator('#status').textContent());console.error('ENGINE:',await panel.locator('#engine').textContent());throw e;}
  await tab.locator('[data-cv-review-overlay] svg').waitFor({state:'attached',timeout:90000});
  const firstArrow=await tab.locator('[data-cv-review-overlay] svg path').getAttribute('d');
  assert.equal(await panel.locator('#hintVoice').isChecked(),false);
  assert.equal(await panel.locator('#voiceRepeatKey').textContent(),'Ctrl');
  await panel.locator('#voiceRepeatKey').click();await panel.locator('#capturePad').press('F8');assert.equal(await panel.locator('#voiceRepeatKey').textContent(),'F8');
  await panel.locator('#voiceRepeatKey').click();await panel.locator('#capturePad').press('Control');assert.equal(await panel.locator('#voiceRepeatKey').textContent(),'Ctrl');
  assert.equal(await panel.locator('#connectKey').textContent(),'F7');
  await panel.locator('#disconnectKey').click();await panel.locator('#capturePad').press('F6');assert.equal(await panel.locator('#disconnectKey').textContent(),'F6');
  await panel.locator('#voiceFormat').selectOption('coordinates');await panel.locator('#voiceFormat').selectOption('detail');
  await panel.locator('#hintArrow').uncheck();await tab.locator('[data-cv-review-overlay] svg').waitFor({state:'detached',timeout:15000});
  await panel.locator('#hintArrow').check();await tab.locator('[data-cv-review-overlay] svg').waitFor({state:'attached',timeout:90000});
  assert.equal(await tab.locator('[data-cv-review-overlay] svg path').getAttribute('d'),firstArrow,'same-position hint remains locked across settings changes');
  await panel.locator('#hintMode').selectOption('adaptive');
  await panel.locator('#analysisPanel summary').click();
  await panel.locator('#suggestion').filter({hasText:/Terbaik|Brilian/}).waitFor({timeout:90000});
  await panel.locator('#hintMode').selectOption('realtime');
  await panel.locator('#suggestion').filter({hasText:/Terbaik|Brilian/}).waitFor({timeout:90000});
  await panel.locator('#disconnect').click();await tab.locator('[data-cv-review-overlay]').waitFor({state:'detached',timeout:15000});
  await panel.close();
  await tab.bringToFront();await tab.keyboard.press('F7');await tab.locator('[data-cv-review-overlay] svg').waitFor({state:'attached',timeout:90000});await tab.keyboard.press('F6');await tab.locator('[data-cv-review-overlay]').waitFor({state:'detached',timeout:15000});
  await tab.keyboard.press('F7');await tab.locator('[data-cv-review-overlay] svg').waitFor({state:'attached',timeout:90000});
  // Switch to an already-loaded practice tab; disconnect from Lichess without refresh.
  const second=await ctx.newPage();await second.goto('https://www.chess.com/play/computer?fresh=true');await second.bringToFront();await second.waitForFunction(()=>document.hasFocus());
  await second.keyboard.press('F7');await second.locator('[data-cv-review-overlay] svg').waitFor({state:'attached',timeout:90000});await tab.locator('[data-cv-review-overlay]').waitFor({state:'detached',timeout:15000});
  await ctx.route('https://lichess.org/analysis',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Offline archive fixture</title>'}));
  const archive=await ctx.newPage();await archive.goto('https://lichess.org/analysis');await archive.bringToFront();await archive.waitForFunction(()=>document.hasFocus());await archive.keyboard.press('F6');await second.locator('[data-cv-review-overlay]').waitFor({state:'detached',timeout:15000});
  await archive.close();await second.close();await tab.bringToFront();await tab.waitForFunction(()=>document.hasFocus());await tab.keyboard.press('F7');await tab.locator('[data-cv-review-overlay] svg').waitFor({state:'attached',timeout:90000});
  const pawn=tab.locator('.piece.wp.square-52');const rect=await pawn.boundingBox();
  await tab.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await tab.mouse.down();
  await pawn.evaluate(e=>e.classList.add('dragging'));await tab.waitForTimeout(1400);
  assert.equal(await tab.locator('[data-cv-review-overlay] svg').count(),1,'hint remains during held piece');
  await pawn.evaluate(e=>e.classList.remove('dragging'));await tab.mouse.up();
  await tab.locator('#next').click();
  await tab.locator('[data-cv-grade-side="player"]:not([data-cv-grade="pending"]):not([data-cv-grade="unrated"])').waitFor({state:'attached',timeout:90000});
  await tab.locator('[data-cv-grade-side="opponent"]:not([data-cv-grade="pending"]):not([data-cv-grade="unrated"])').waitFor({state:'attached',timeout:90000});
  await tab.locator('[data-cv-review-overlay] svg').waitFor({state:'attached',timeout:90000});
  await tab.locator('#next').click();
  await tab.locator('[data-cv-grade-side="player"]:not([data-cv-grade="pending"]):not([data-cv-grade="unrated"])').waitFor({state:'attached',timeout:90000});
  await tab.locator('[data-cv-grade-side="opponent"]:not([data-cv-grade="pending"]):not([data-cv-grade="unrated"])').waitFor({state:'attached',timeout:90000});
  const reopened=await ctx.newPage();await reopened.goto('chrome-extension://'+id+'/review-panel.html');
  await reopened.locator('#analysisPanel summary').click();await reopened.locator('#settingsPanel summary').click();
  await reopened.locator('#lastGrade').filter({hasText:'Nf3'}).waitFor({timeout:30000});
  await reopened.locator('#opponentGrade').filter({hasText:'Nc6'}).waitFor({timeout:30000});
  assert.equal(await reopened.locator('#gradeOpponent').isChecked(),true,'opponent setting persists');
  assert.equal(await reopened.locator('#hintMode').inputValue(),'realtime','hint mode persists');
  await reopened.locator('#gradeOpponent').uncheck();
  await tab.locator('[data-cv-grade-side="opponent"]').waitFor({state:'detached',timeout:15000});
  await tab.locator('[data-cv-grade-side="player"]').waitFor({state:'attached',timeout:15000});
  await reopened.locator('#opponentGrade').filter({hasText:/^$/}).waitFor({state:'attached',timeout:15000});
  await reopened.locator('#grade').uncheck();
  await reopened.locator('#gradeOpponent').check();
  await tab.locator('[data-cv-grade-side="opponent"]').waitFor({state:'attached',timeout:15000});
  await tab.locator('[data-cv-grade-side="player"]').waitFor({state:'detached',timeout:15000});
  await reopened.locator('#disconnect').click();await tab.locator('[data-cv-review-overlay]').waitFor({state:'detached',timeout:15000});
  console.log('PASS: real offscreen worker, board hint, two post-close move badges, independent persisted grading toggles and explicit disconnect');
 }finally{await ctx.close();fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1)});
