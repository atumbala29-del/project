const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=process.argv[2]||'dist/chess-vision-chrome',read=n=>fs.readFileSync(path.join(dir,n),'utf8'),manifest=JSON.parse(read('manifest.json'));
assert.equal(manifest.manifest_version,3);assert.deepEqual(manifest.permissions,['activeTab','scripting','sidePanel','offscreen','tts']);
// Cold-start shortcuts require declared content scripts, restricted to the
// exact configured origins and candidate practice paths. Runtime gates below
// still reject unsupported URLs and unverified World Chess practice.
assert.deepEqual(manifest.host_permissions,["https://chess.com/*","https://www.chess.com/*","https://worldchess.com/*","https://www.worldchess.com/*","https://lichess.org/*","https://www.lichess.org/*"]);
assert.deepEqual(manifest.content_scripts,[{
 matches:["https://chess.com/*","https://www.chess.com/*","https://worldchess.com/*","https://www.worldchess.com/*","https://lichess.org/*","https://www.lichess.org/*"],
 js:['review-dom-core.js','worldchess-adapter.js','review-dom-bridge.js'],
 run_at:'document_idle',all_frames:false
}]);
assert(!manifest.commands);
const ctx=vm.createContext({URL});vm.runInContext(read('engine.js')+'\n'+read('uci.js'),ctx);
vm.runInContext(`const r=new Map();cvWebInfo('info depth 16 multipv 1 score cp 120 pv e2e4 e7e5',r);cvWebInfo('info depth 16 multipv 2 score cp 50 pv d2d4 d7d5',r);cvWebInfo('info depth 17 score cp 300 lowerbound pv e2e4',r);const a=cvWebComparable(r,null,null);if(a.depth!==16||a.secondScore!==50)throw Error('parse');const b=cvWebComparable(r,new Map(),'d2d4');if(b.playedScore!==50)throw Error('same-depth grade');const p=parseFen('4k3/8/8/8/4q3/8/8/4K3 w - - 0 1');if(!checked(p))throw Error('queen ray');`,ctx);
assert(fs.statSync(path.join(dir,'vendor/stockfish-19-single.wasm')).size>1e6);
assert(!/onclick=|onchange=/.test(read('studio.html')));
console.log('PASS: MV3 permission isolation, UCI same-depth parser, queen attack, package files');

assert(fs.statSync(path.join(dir,'vendor/stockfish-19.wasm')).size>90e6);
assert.equal(manifest.cross_origin_embedder_policy.value,'require-corp');
vm.runInContext("if(cvWebResources({threads:16,hash:512},8,true).threads!==8||cvWebResources({threads:8},8,false).threads!==1)throw Error('resource bounds')",ctx);

vm.runInContext(read('review-dom-core.js'),ctx);
vm.runInContext(`(()=>{if(!cvReviewUrl('https://www.chess.com/analysis')||cvReviewUrl('https://www.chess.com/game/live/123')||cvReviewUrl('https://www.chess.com/analysis/game/live/123')||cvReviewUrl('https://www.chess.com/analysis?game=123')||!cvReviewUrl('https://www.chess.com/play/computer')||cvReviewUrl('https://www.chess.com/play/online')||cvReviewUrl('https://www.chess.com/play/computer?game=123')||cvReviewUrl('https://www.chess.com/puzzles'))throw Error('page gate');
const a=cvDomPlacement([['piece','wk','square-51'],['piece','bk','square-58'],['piece','wp','square-52']]);if(a!=='4k3/8/8/8/8/8/4P3/4K3')throw Error('DOM placement');
if(cvDomPlacement([['wk','square-51'],['bk','square-51']])!==null)throw Error('duplicate');
const tr=cvDomTransition(parseFen(BASE_FEN),'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');if(!tr||uc(tr.move)!=='e2e4'||tr.position.ep!==index('e3'))throw Error('legal transition');})()`,ctx);
assert(!/onclick=|onchange=/.test(read('review-panel.html')));
console.log('PASS: standalone analysis gate, DOM mapping, duplicate rejection and legal transition');

vm.runInContext(`(()=>{const p=parseFen(BASE_FEN),a=legal(p).find(x=>uc(x)==='e2e4'),q=apply(p,a),b=legal(q).find(x=>uc(x)==='e7e5'),end=apply(q,b),target=toFen(end).split(' ')[0];const result=cvDomAdvance(p,target,true);if(!result||result.steps.length!==2||toFen(result.position)!==toFen(end))throw Error('bot two-ply sync');if(cvDomAdvance(p,target,false)!==null)throw Error('analysis single-ply scope');})()`,ctx);

vm.runInContext(`(()=>{for(const url of ['https://www.chess.com/play/computer/Junior-BOT','https://chess.com/play/computer/Junior-BOT','https://www.chess.com/play/computer/Nelson-BOT/'])if(cvReviewMode(url)!=='computer')throw Error('named bot route '+url);for(const url of ['https://www.chess.com/play/online','https://www.chess.com/game/live/123','https://www.chess.com/play/computer/Junior-BOT?game=123','https://www.chess.com/play/computer/Junior-BOT/live','https://www.chess.com.evil.test/play/computer/Junior-BOT'])if(cvReviewUrl(url))throw Error('unsupported route '+url);const classes=[];const p=parseFen('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2');for(let i=0;i<128;i++)if(on(i)&&side(p.b[i]))classes.push(['piece',(side(p.b[i])===1?'w':'b')+p.b[i].toLowerCase(),'square-'+((i&7)+1)+(8-(i>>4))]);const target=cvDomPlacement(classes),r=cvDomAdvance(parseFen(BASE_FEN),target,true);if(!r||toFen(r.position)!==toFen(p))throw Error('named bot screenshot opening e4 e5');})()`,ctx);
console.log('PASS: named bot URLs and exact e4 e5 board reconstruction');

vm.runInContext(`(()=>{for(const url of ['https://www.chess.com/play/computer/hikaru','https://chess.com/play/computer/ChatGPT','https://www.chess.com/play/computer/Chess.Com.','https://www.chess.com/play/computer?bot=duolingo-lily','https://www.chess.com/play/computer/Hikaru_bot'])if(cvReviewMode(url)!=='computer')throw Error('bot route '+url);for(const url of ['https://www.chess.com/play','https://www.chess.com/play/','https://www.chess.com/play/live','https://www.chess.com/play/online','https://www.chess.com/play/computer?bot=junior&game=123','https://www.chess.com/play/computer?bot=junior&bot=other','https://www.chess.com/play/computer/hikaru/live','https://www.chess.com/play/computer?game=123','https://www.chess.com/play/computer#live'])if(cvReviewUrl(url))throw Error('unsupported route '+url);})()`,ctx);
console.log('PASS: bot aliases and bot selector; player routes rejected');

vm.runInContext(`(()=>{for(const host of ['https://www.chess.com','https://chess.com']){for(const route of ['/play/computer?fresh=true','/play/computer?fresh=false','/play/computer/Junior-BOT?fresh=true','/play/computer?fresh=true&bot=Nelson','/play/computer?bot=Nelson&fresh=true'])if(cvReviewMode(host+route)!=='computer')throw Error('fresh route '+route);for(const route of ['/play?fresh=true','/play/online?fresh=true','/game/live/123?fresh=true','/play/computer?fresh=true&game=123','/play/computer?fresh=true&fresh=false','/play/computer?fresh=live'])if(cvReviewUrl(host+route))throw Error('blocked route '+route);}})()`,ctx);
console.log('PASS: exact screenshot fresh=true route, named bots and parameter validation');

vm.runInContext(`(()=>{const sequence=['e4','e5','Nf3','Qf6','Bc4','b5','Bxb5','Ba6','Bxa6','Qb6','Bc4','Qg6'];const target='rn2kbnr/p1pp1ppp/6q1/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R';const r=cvDomRecover(null,target,'computer',[sequence]);if(!r||r.steps.length!==12||r.position.t!==1||r.position.c!==15||r.position.full!==7)throw Error('screenshot recovery');if(cvDomReplay(sequence.slice(0,-1),target))throw Error('stale history accepted');if(cvDomReplay([...sequence,'Qh5'],target))throw Error('mismatch');if(cvDomRecover(null,target,'analysis',[sequence]))throw Error('history scope');const g=sequence.map(x=>x.replace(/^N/,'♘').replace(/^Q/,'♛').replace(/^B/,'♗'));if(!cvDomReplay(g,target))throw Error('figurine SAN');const initial=parseFen(BASE_FEN),one=cvDomRecover(initial,'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR','computer',[]);if(!one||one.position.ep!==index('e3'))throw Error('fallback');})()`,ctx);
console.log('PASS: complete bot game SAN recovery, screenshot position, stale history rejection and fallback');

assert(read('background.js').includes("reasons:['WORKERS']"));assert(read('review-host.js').includes('grade:settings.grade&&gradeMark'));assert(read('review-dom-bridge.js').includes('badge.dataset.cvGrade=g.kind'));assert(!read('review-panel.js').includes('pagehide'));assert(read('review-host.html').includes('review-host.js'));
console.log('PASS: independent offscreen session and on-board grade badge wiring');

assert(read('review-host.js').includes('cvFastRootGrade'));assert(read('review-host.js').includes('rememberGrade(key,g)'));assert(read('review-dom-bridge.js').includes('if(held!==null)return;'));assert(read('uci.js').includes('stopSearch()'));
console.log('PASS: warm engine, cached grades and drag guard wiring');

assert(read('review-host.js').includes('opponentGrade:settings.gradeOpponent&&opponentMark'));assert(read('review-host.js').includes('steps.find(x=>x.before.t===-msg.orientation)'));assert(read('review-dom-bridge.js').includes('badge.dataset.cvGradeSide=side'));assert(read('review-panel.html').includes('id="opponentGrade"'));console.log('PASS: independent opponent grading and overlay wiring');

assert(read('review-host.js').includes('gradeOpponent:false'));assert(read('review-panel.js').includes('gradeOpponent:false'));assert(read('review-host.js').includes('enabled:settings.gradeOpponent'));assert(read('review-host.js').includes('filter(x=>x.enabled&&x.step)'));assert(read('review-panel.html').includes('id="gradeOpponent" type="checkbox">'));console.log('PASS: independent opponent grading setting defaults OFF and excludes disabled engine tasks');

vm.runInContext(`(()=>{const before=parseFen('4k3/8/8/2q5/8/8/3R4/4K3 b - - 0 1'),move=legal(before).find(m=>uc(m)==='c5d5'),p=apply(before,move),step={before,move},grade={kind:'blunder',depth:12};const c=cvDomPunishCaptures(p,1,step,grade);if(!c.some(x=>x.source==='d2'&&x.target==='d5'&&x.gain>=900))throw Error('hanging queen not marked');if(cvDomPunishCaptures(p,1,step,{kind:'good',depth:12}).length||cvDomPunishCaptures(p,1,step,{kind:'blunder',depth:5}).length||cvDomPunishCaptures(p,-1,step,grade).length)throw Error('invalid punish scope');const next=apply(p,legal(p).find(m=>uc(m)==='d2d5'));if(cvDomPunishCaptures(next,1,step,grade).length)throw Error('stale capture');const b=parseFen('4k3/8/2p5/4p3/8/8/3Q4/4K3 b - - 0 1'),m=legal(b).find(m=>uc(m)==='e5e4'),q=apply(b,m);if(cvDomPunishCaptures(q,1,{before:b,move:m},grade).some(x=>x.target==='e4'))throw Error('nonlegal capture');const a=parseFen('4k3/8/2p5/3p4/8/8/3Q4/4K3 w - - 0 1'),prior=parseFen('4k3/3p4/2p5/8/8/8/3Q4/4K3 b - - 0 1'),advance=legal(prior).find(m=>uc(m)==='d7d5'),after=apply(prior,advance);if(cvDomPunishCaptures(after,1,{before:prior,move:advance},grade).some(x=>x.target==='d5'))throw Error('losing queen exchange highlighted');})()`,ctx);
assert(read('review-host.js').includes('settings.gradeOpponent?cvDomPunishCaptures'));
assert(read('review-dom-bridge.js').includes("'capture-target':'#ff9a32'"));
console.log('PASS: legal profitable captures after verified opponent mistakes; stale, shallow and losing exchanges rejected');

vm.runInContext(`(()=>{const u='https://worldchess.com/game/7c50240e-a596-478c-ae89-1d109d00e96c';if(!cvWorldGameRoute(u)||cvReviewUrl(u))throw Error('candidate not direct allowlist');for(const x of ['https://worldchess.com/game','https://worldchess.com/game/123','https://worldchess.com.evil.test/game/7c50240e-a596-478c-ae89-1d109d00e96c',u+'?rated=true',u+'#play'])if(cvCandidateUrl(x))throw Error('invalid world route '+x);})()`,ctx);
assert(read('worldchess-adapter.js').includes("controls.has('hint')&&controls.has('undo')"));assert(read('background.js').includes("const probe=await board(tab.id,'probe')"));console.log('PASS: World Chess candidate route separated from existing allowlist and gated by practice UI');

vm.runInContext(read('worldchess-adapter.js'),ctx);
vm.runInContext(`(()=>{for(const [n,s] of [['0','square-18'],['4','square-58'],['51','square-45'],['85','square-63'],['86','square-73'],['116','square-51'],['119','square-81']])if(cvWorldSquareClass(n)!==s)throw Error('0x88 mapping '+n);for(const n of ['8','15','120','127','128','-1','1.5','01',null])if(cvWorldSquareClass(n)!==null)throw Error('invalid 0x88 '+n);})()`,ctx);
console.log('PASS: World Chess 0x88 board coordinates and invalid square rejection');

assert(!manifest.commands);assert(read('background.js').includes('cvFocusedSender'));assert(read('background.js').includes('chrome.tts.speak'));assert(read('background.js').includes('result?.painted&&epoch===voiceEpoch'));assert(read('review-host.js').includes('hintArrow:true,hintVoice:false'));assert(read('review-host.js').includes('cvDomVoiceMove(position,hint.move,hint.notation)'));assert(read('review-panel.html').includes('<details id="settingsPanel">'));console.log('PASS: compact settings, keyboard commands and gated voice routing');

{
 const spoken=[],stops=[],noopEvent={addListener(){}};
 const mock={runtime:{getURL:n=>'chrome-extension://fixture/'+n,onMessage:noopEvent},commands:{onCommand:noopEvent},action:{onClicked:noopEvent},tabs:{onRemoved:noopEvent,onUpdated:noopEvent,sendMessage:()=>Promise.resolve({ok:true})},tts:{speak:(text,options)=>spoken.push({text,options}),stop:()=>stops.push(true)}};
 const voiceCtx=vm.createContext({chrome:mock,importScripts(){}});
 vm.runInContext(read('background.js'),voiceCtx);
 vm.runInContext(`indonesianVoices=cvIndonesianVoices([{voiceName:'Google Indonesia Male',lang:'id-ID',eventTypes:['end']},{voiceName:'Google Bahasa Indonesia',lang:'id-ID',eventTypes:['end']},{voiceName:'Google UK English Female',lang:'en-GB',gender:'female'},{voiceName:'Microsoft David',lang:'en-US',gender:'male'},{voiceName:'Google UK English Male',lang:'en-GB',remote:true,eventTypes:['end']},{voiceName:'Google Indonesia Female',lang:'id-ID',gender:'female',eventTypes:['end']}]);if(indonesianVoices.map(v=>v.voiceName).join(',')!=='Google Bahasa Indonesia,Google Indonesia Female')throw Error('Indonesian voice filter');if(selectedIndonesianVoice('Google UK English Male').voiceName!=='Google Bahasa Indonesia')throw Error('legacy migration');`,voiceCtx);
 vm.runInContext(`const a={key:'position-a',voice:{from:'h3',to:'h8',piece:'r'}};speakMove(1,a);speakMove(1,a);speakMove(1,a,true);`,voiceCtx);
 assert.equal(spoken.length,1,'repeat while speaking discarded');
 spoken[0].options.onEvent({type:'word'});vm.runInContext('speakMove(1,a,true)',voiceCtx);assert.equal(spoken.length,1,'word event does not unlock');
 spoken[0].options.onEvent({type:'end'});
 vm.runInContext('speakMove(1,a,true)',voiceCtx);assert.equal(spoken.length,2,'repeat after end allowed');
 spoken[0].options.onEvent({type:'end'});vm.runInContext('speakMove(1,a,true)',voiceCtx);assert.equal(spoken.length,2,'stale terminal event ignored');
 spoken[1].options.onEvent({type:'end'});
 vm.runInContext(`speakMove(1,{key:'position-a',voice:{from:'bad',to:'a1'}});stopVoice();speakMove(1,{key:'position-b',voice:{from:'g7',to:'g8',piece:'p',promotion:'q'}});stopVoice();speakMove(1,{key:'position-c',voice:{from:'a2',to:'a4',piece:'p'}});`,voiceCtx);
 assert.deepEqual(spoken.map(x=>x.text),['benteng ha tiga ke ha delapan','benteng ha tiga ke ha delapan','pion ge tujuh ke ge delapan, promosi jadi ratu','pion a dua ke a empat']);
 assert(spoken.every(x=>x.options.lang==='id-ID'&&x.options.voiceName==='Google Bahasa Indonesia'&&x.options.rate===1&&x.options.pitch===1&&x.options.enqueue===false));assert.equal(stops.length,2);
 vm.runInContext(`stopVoice();speakMove(1,{key:'position-d',voiceName:'Google UK English Male',voiceFormat:'detail',voice:{from:'c2',to:'d4',piece:'n',check:'check'}});stopVoice();speakMove(1,{key:'position-e',voiceName:'Google UK English Male',voiceFormat:'coordinates',voice:{from:'a2',to:'a3',piece:'p'}});`,voiceCtx);
 assert.deepEqual(spoken.slice(-2).map(x=>x.text),['kuda ce dua ke de empat, skak','a dua ke a tiga']);
 assert(spoken.slice(-2).every(x=>x.options.voiceName==='Google Bahasa Indonesia'&&x.options.lang==='id-ID'));
 console.log('PASS: legacy English actor resolves to Indonesian voice in both formats');
 console.log('PASS: voice formatting, deduplication, invalid-coordinate rejection and cancellation');
}

assert.equal(read('background.js').split('chrome.tabs.query({active:true,currentWindow:true})').length-1,1,'one shared active-tab resolver for panel and shortcut');

assert(read('review-host.js').includes("voiceRepeatKey:'k:0:control'"));assert(read('review-dom-bridge.js').includes("focusedPage()"));assert(read('background.js').includes("speakMove(id,rec,true)"));assert(read('background.js').includes("board(id,'voice-check'"));console.log('PASS: configurable repeat voice and current-position verification');

assert(read('background.js').includes('if(voiceBusy||repeatPending)'));assert(read('review-dom-bridge.js').includes('if(voiceBusy){repeatArmed=false;'));console.log('PASS: repeat busy lock and no queued replay');

assert(read('background.js').includes('chrome.tts.getVoices()'));assert(read('review-panel.html').includes('id="voiceName"'));console.log('PASS: Google Indonesian voice filtering and migration');

{
 const examples=[
  ['4k3/8/8/8/8/8/P7/4K3 w - - 0 1','a2a3','pion a dua ke a tiga'],
  ['4k3/p7/1P6/8/8/8/8/4K3 b - - 0 1','a7b6','pion a tujuh makan pion be enam'],
  ['4k3/8/8/7b/8/8/8/3QK3 w - - 0 1','d1h5','ratu de satu makan bishop ha lima, skak'],
  ['4k3/8/8/8/8/8/2N5/4K3 w - - 0 1','c2d4','kuda ce dua ke de empat'],
  ['4k3/8/8/2N5/8/8/8/4K3 w - - 0 1','c5d7','kuda ce lima ke de tujuh'],
  ['4k3/8/8/8/8/8/4R3/K7 w - - 0 1','e2e7','benteng e dua ke e tujuh, skak'],
  ['7k/8/5KQ1/8/8/8/8/8 w - - 0 1','g6g7','ratu ge enam ke ge tujuh, skakmat'],
  ['4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1','e1g1','Rokade pendek, raja e satu ke ge satu, benteng ha satu'],
  ['4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1','e1c1','Rokade panjang, raja e satu ke ce satu, benteng a satu'],
  ['r3k2r/8/8/8/8/8/8/4K3 b kq - 0 1','e8c8','Rokade panjang, raja e delapan ke ce delapan, benteng a delapan'],
  ['8/2P5/8/8/8/8/7k/K7 w - - 0 1','c7c8q','pion ce tujuh ke ce delapan, promosi jadi ratu'],
  ['3r4/2P5/8/8/8/8/7k/K7 w - - 0 1','c7d8n','pion ce tujuh makan benteng de delapan, promosi jadi kuda'],
  ['4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1','e5d6','pion e lima makan pion de lima, en passant ke de enam']
 ];
 const noOp={addListener(){}},voiceCtx=vm.createContext({chrome:{commands:{onCommand:noOp},runtime:{onMessage:noOp},action:{onClicked:noOp},tabs:{onRemoved:noOp,onUpdated:noOp}},importScripts(){}});
 vm.runInContext(read('background.js'),voiceCtx);
 for(const [fen,uci,expected] of examples){
  const metadata=vm.runInContext(`(()=>{const p=parseFen(${JSON.stringify(fen)}),m=legal(p).find(x=>uc(x)===${JSON.stringify(uci)});if(!m)throw Error('illegal fixture '+${JSON.stringify(uci)});return cvDomVoiceMove(p,m,san(p,m));})()`,ctx);
  const phrase=vm.runInContext('cvVoicePhrase('+JSON.stringify(metadata)+')',voiceCtx);
  assert.equal(phrase,expected,uci);
 }
 console.log('PASS: contextual voice for quiet moves, captures, checks, mate, both castling sides, promotion and en passant');
}

vm.runInContext(`(()=>{if(cvShortcutEvent({key:'Control',ctrlKey:true},'key')!=='k:0:control'||cvShortcutEvent({key:'q'},'key')!=='k:0:q'||cvShortcutEvent({button:2},'mouse')!=='m:0:2'||cvShortcutEvent({deltaY:-1},'wheel')!=='w:0:u'||cvShortcutNormalize('F8','off')!=='k:0:f8')throw Error('shortcut codec');})()`,ctx);
assert(read('background.js').includes('chrome.windows.get(t.windowId)'));assert(read('review-dom-bridge.js').includes("document.hasFocus()"));console.log('PASS: local shortcut codec and active-window gates');

vm.runInContext(read('review-dom-core.js'),ctx);console.log('PASS: reinjection-safe shared shortcut definitions');

{
 const h=read('review-host.js');
 assert(h.includes("hintMode:'realtime'"));assert(h.includes("finalMode=settings.hintMode==='final'"));assert(h.includes('const progress=finalMode?undefined:r=>publish(r)'));assert(h.includes('if(finalMode){lockedHintKey=lockKey;lockedHint=v;}'));assert(h.includes('if(finalMode&&wantHint&&lockedHint)hint=lockedHint'));assert(h.includes('hintPositionKey(position,snapshot)===lockKey'));
 const start=h.indexOf('    const current=()=>'),end=h.indexOf('    const r=await w.analyze(fen',start);assert(start>=0&&end>start);
 const publishSource=h.slice(start,end);
 for(const mode of ['realtime','adaptive','final']){
  const finalMode=mode==='final',adaptiveMode=mode==='adaptive';
  const published=[],local=vm.createContext({finalMode,adaptiveMode,minHintDepth:12,id:1,serial:1,boardReady:true,position:{},snapshot:{},lockKey:'same',fen:'test',hintPositionKey:()=> 'same',cvHintValidate:(_,r)=>r,showHint:()=>{},paint:()=>{},published});
  vm.runInContext("let lockedHintKey='',lockedHint=null,hint=null;"+publishSource+"\nif(progress){progress({move:'a',depth:8});if(hint)published.push(hint.move);progress({move:'b',depth:12});if(hint)published.push(hint.move);}else if(hint!==null)throw Error('early final');publish({move:'c',depth:16},true);published.push(hint.move);serial++;publish({move:'stale'},true);if(hint.move!=='c')throw Error('stale hint');",local);
  assert.deepEqual(published,finalMode?['c']:adaptiveMode?['b','c']:['a','b','c']);
 }
 console.log('PASS: realtime progress, final-only publication, and stale result rejection');
}

assert(read('review-dom-bridge.js').includes('generation===eventGeneration&&connection'));assert(read('review-host.js').includes('msg.sessionToken!==sessionToken'));console.log('PASS: stale bridge response and event isolation');

{
 assert(manifest.content_scripts.some(s=>s.js.includes('review-dom-bridge.js')&&s.all_frames===false));assert(manifest.content_scripts.every(s=>s.matches.every(p=>manifest.host_permissions.includes(p))));
 const h=read('background.js'),b=read('review-dom-bridge.js'),p=read('review-panel.js');
 assert(h.includes("msg.action==='shortcut-config'"));assert(h.includes("msg.action==='panel-shortcut'"));assert(b.includes("loadShortcuts();"));assert(p.includes("send('panel-shortcut'"));
 const a=h.indexOf('function cvConnectScope('),z=h.indexOf('async function refreshShortcutPages',a);assert(a>=0&&z>a);
 const local=vm.createContext({URL});vm.runInContext(read('review-dom-core.js')+'\n'+h.slice(a,z),local);
 const u='https://www.chess.com/play/computer';
 local.u=u;
 vm.runInContext("if(!cvConnectScope({tabId:null,boundTabId:null},1,u)||!cvConnectScope({tabId:null,boundTabId:1,boundUrl:u},1,u)||!cvConnectScope({tabId:null,boundTabId:2,boundUrl:u},1,u)||!cvConnectScope({tabId:2,boundTabId:2,boundUrl:u},1,u)||cvConnectScope({tabId:1,boundTabId:1,boundUrl:u},1,u)||cvConnectScope({tabId:null},1,'https://lichess.org/abc'))throw Error('initial/bound shortcut scope');",local);
 console.log('PASS: cold connect and active-tab transfer, strict practice scope');
}

vm.runInContext(`(()=>{function target(seq){let p=parseFen(BASE_FEN);for(const s of seq){const m=legal(p).find(m=>cvDomSanToken(san(p,m))===cvDomSanToken(s));if(!m)throw Error('illegal fixture '+s);p=apply(p,m);}return toFen(p).split(' ')[0];}const chess=['f4','d6','Nf3','Bf5'];const world=['e4','c6','g3','d5','Nf3','Nf6'];if(!cvDomReplay(chess,target(chess)))throw Error('Chess.com indexed SAN');if(!cvDomReplay(world.map(s=>s.replace(/^N/,'~')),target(world)))throw Error('World Chess missing figurine');if(cvDomReplay(world.slice(0,-1),target(world)))throw Error('stale history accepted');if(cvDomReplay(['~e4','~c6','~g3','~d5','~f3','~f6'],'8/8/8/8/8/8/8/8'))throw Error('wrong placement accepted');})()`,ctx);
console.log('PASS: indexed history replay, unlabelled figurine resolution and board verification');

vm.runInContext(`if(cvShortcutSite('https://lichess.org/abc')!=='lichess'||cvCandidateUrl('https://lichess.org/abc')||cvShortcutSite('https://chess.com.evil.test/')||cvShortcutSite('https://example.com/')||cvCandidateUrl('https://www.chess.com/play/online'))throw Error('shortcut site versus practice scope');`,ctx);
