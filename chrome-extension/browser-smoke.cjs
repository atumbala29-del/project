const {chromium}=require('playwright'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const ext=path.resolve('dist/chess-vision-chrome'),profile=fs.mkdtempSync(path.join(os.tmpdir(),'cv-chrome-'));
 const context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--no-sandbox']});
 try{
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:20000});
  const id=new URL(worker.url()).host,page=await context.newPage(),errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR:',e.message);});
  page.on('console',m=>{if(m.type()==='error')console.error('BROWSER:',m.text());});
  await page.addInitScript(()=>{try{localStorage.setItem('cv-studio-settings',JSON.stringify({depth:8,seconds:2,threads:2,hash:128}));}catch{}});
  await page.goto('chrome-extension://'+id+'/studio.html');
  // Extension CSP forbids string evaluation. Use DOM locators, not waitForFunction.
  await page.locator('#board .sq').nth(63).waitFor({state:'attached',timeout:30000});
  assert.equal(await page.locator('#board .sq').count(),64);
  await page.locator('#engineState').filter({hasText:/Stockfish 19.*2 thread/}).waitFor({state:'visible',timeout:90000});
  await page.locator('#hint').filter({hasText:'Kedalaman'}).waitFor({state:'visible',timeout:90000});
  assert(!(await page.locator('#engineState').textContent()).includes('browser tidak mendukung'));

  await page.locator('#hintToggle').uncheck();await page.locator('#gradeToggle').uncheck();
  await page.locator('#board [data-square=e2]').click();await page.locator('#board [data-square=e4]').click();
  assert((await page.locator('#fen').inputValue()).includes('4P3'));
  await page.locator('#undo').click();assert((await page.locator('#fen').inputValue()).startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'));
  await page.locator('#redo').click();assert((await page.locator('#fen').inputValue()).includes('4P3'));
  // Exact supplied Lichess history structure, including 25 plies and a selected node.
  const sans=['e4','e5','d4','exd4','c3','Qe7','cxd4','Qxe4+','Be3','Nf6','Nc3','Bb4','Nf3','Ng4','Qd3','Qxd3','Bxd3','Nxe3','fxe3','c6','O-O','O-O','Ng5','h6','Nge4'];
  const history='<i5d><div class="col1-moves"><app>'+sans.map((s,i)=>(i%2===0?'<qzm>'+Math.floor(i/2+1)+'</qzm>':'')+'<z7yx'+(i===24?' class="a1t"':'')+'>'+s+'</z7yx>').join('')+'<div class="result-wrap"><p class="result">1-0</p><p class="status">Black ran out of time • Putih menang</p></div></app></div></i5d>';
  await page.locator('summary').filter({hasText:'Impor history Lichess'}).click();
  await page.locator('#lichessHtml').fill(history);
  await page.locator('#lichessImport').click();
  await page.locator('#notice').filter({hasText:'PGN selesai diimpor'}).waitFor({timeout:15000});
  const imported=await page.locator('#fen').inputValue();
  assert(imported.endsWith(' b - - 1 13')||/ b - - \d+ 13$/.test(imported),'replay final metadata');
  await page.locator('#undo').click();assert.notEqual(await page.locator('#fen').inputValue(),imported);
  await page.locator('#redo').click();assert.equal(await page.locator('#fen').inputValue(),imported);
  await page.locator('#lichessHtml').fill(history.replace(/<div class="result-wrap">.*?<\/div>/,''));
  await page.locator('#lichessImport').click();
  await page.locator('#notice').filter({hasText:'belum memiliki hasil akhir'}).waitFor({timeout:15000});
  assert.equal(await page.locator('#fen').inputValue(),imported,'invalid import must not mutate position');
  await page.locator('#lichessHtml').fill(history.replace('<qzm>3</qzm>','<qzm>4</qzm>'));
  await page.locator('#lichessImport').click();
  await page.locator('#notice').filter({hasText:'tidak berurutan'}).waitFor({timeout:15000});
  assert.equal(await page.locator('#fen').inputValue(),imported);
  // World Chess supplied six-ply example; abbreviated SVG path fixtures.
  const pawnW='M10.46 7.38c.12-.07.19-.2 0-.32a2.35 2.35 0 0 1-.77-1.59';
  const pawnB='M10.3 8.26c-.54-.43-.72-1-.72-1.63A2.6 2.6 0 0 1 12.12 4';
  const queen='M4.15 5.65c.27.03.52.15.7.35.2.2.31.46.33.73a1.23 1.23 0 0 1-.54.93';
  const knight='M20.77 22 7.63 22a5.2 5.2 0 0 1 .63-3.08c.85-1.62 2.8-2.5 2.91-4.82';
  const world='<div data-component="GameNotationTable">'+[['e4',pawnW],['c5',pawnB],['h5',queen],['e6',pawnB],['e5',queen],['c6',knight]].map(([san,d],i)=>'<button id="move_'+i+'_table_fixture"><div data-component="Chesspiece"><svg><path d="'+d+'"/></svg></div><div data-component="GameNotationMoveNotation">'+san+'</div></button><div>00:10</div>').join('')+'<div data-component="GameNotationTableResult"><div data-ix="result"><div class="_table_result_score_fixture">0—1</div></div></div></div>';
  await page.locator('summary').filter({hasText:'Impor history World Chess'}).click();
  await page.locator('#worldHtml').fill(world);
  await page.locator('#worldImport').click();
  await page.locator('#notice').filter({hasText:'PGN selesai diimpor'}).waitFor({timeout:15000});
  const worldFen=await page.locator('#fen').inputValue();
  assert.equal(worldFen,'r1bqkbnr/pp1p1ppp/2n1p3/2p1Q3/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 4');
  await page.locator('#undo').click();assert.notEqual(await page.locator('#fen').inputValue(),worldFen);
  await page.locator('#redo').click();assert.equal(await page.locator('#fen').inputValue(),worldFen);
  await page.locator('#worldHtml').fill(world.replace('data-component="GameNotationTableResult"','data-component="Other"'));
  await page.locator('#worldImport').click();
  await page.locator('#notice').filter({hasText:'belum memiliki hasil akhir'}).waitFor({timeout:15000});
  assert.equal(await page.locator('#fen').inputValue(),worldFen);
  await page.locator('#worldHtml').fill(world.replace('move_2_table_fixture','move_8_table_fixture'));
  await page.locator('#worldImport').click();
  await page.locator('#notice').filter({hasText:'tidak berurutan'}).waitFor({timeout:15000});
  assert.equal(await page.locator('#fen').inputValue(),worldFen);
  // Local Auto Move is explicit, legal, bottom-side only and independent of the hint toggle.
  assert.equal(await page.locator('#autoMoveToggle').isChecked(),false);
  await page.locator('#reset').click();const start=await page.locator('#fen').inputValue();
  await page.locator('#autoMoveToggle').check();
  await page.locator('#turn').filter({hasText:'Giliran Hitam'}).waitFor({timeout:90000});
  assert.notEqual(await page.locator('#fen').inputValue(),start);
  assert.equal(await page.locator('#history .hist-row').count(),1);
  await page.locator('#autoMoveStatus').filter({hasText:'Menunggu langkah sisi lawan'}).waitFor();
  await page.locator('#undo').click();assert.equal(await page.locator('#autoMoveToggle').isChecked(),false);assert.equal(await page.locator('#fen').inputValue(),start);
  await page.locator('#autoMoveToggle').check();await page.locator('#autoMoveToggle').uncheck();
  assert.equal(await page.locator('#fen').inputValue(),start);
  // Opponent engine plays only after a manual local move.
  await page.locator('#autoMoveSide').selectOption('opponent');await page.locator('#autoMoveToggle').check();
  assert.equal(await page.locator('#fen').inputValue(),start);
  await page.locator('#board [data-square=e2]').click();await page.locator('#board [data-square=e4]').click();
  await page.locator('#history .hist-row').nth(1).waitFor({timeout:90000});
  assert.equal(await page.locator('#history .hist-row').count(),2);assert.match(await page.locator('#fen').inputValue(),/ w /);
  await page.locator('#autoMoveToggle').uncheck();
  assert.deepEqual(errors,[]);
  console.log('PASS: extension loaded, WASM hint, legal move, undo and redo');
 }catch(e){const page=context.pages().at(-1);if(page){console.error('ENGINE:',await page.locator('#engineState').textContent({timeout:3000}).catch(()=>''));console.error('NOTICE:',await page.locator('#notice').textContent({timeout:3000}).catch(()=>''));console.error('HINT:',await page.locator('#hint').textContent({timeout:3000}).catch(()=>''));}throw e;}finally{await context.close();fs.rmSync(profile,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exit(1)});
