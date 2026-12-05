"""Browser regression: Stockfish UCI is isolated from Kestrel training and match clock."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
HTML=(ROOT/'assets/index.html').read_text()
for name in ['engine.js','openings.js','worker_bundle.js','image_import.js','engine_manager.js','app.js']:
    HTML=HTML.replace('<script src="'+name+'"></script>','<script>'+ (ROOT/'assets'/name).read_text()+'</script>')

with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':412,'height':915})
    errors=[]
    page.on('pageerror', lambda err:errors.append(str(err)))
    page.set_content(HTML,wait_until='domcontentloaded')
    page.wait_for_selector('.sq')
    page.evaluate('''() => {
      window.uciCalls=[];window.uciQueue=[];window.uciMoveCount=0;
      window.prompt = cmd => {
        window.uciCalls.push(cmd);
        if(cmd==='CV_START'||cmd==='CV_STOP')return 'OK';
        if(cmd==='CV_SEND:uci'){window.uciQueue.push('id name Stockfish 19\\nuciok\\n');return 'OK';}
        if(cmd==='CV_SEND:isready'){window.uciQueue.push('readyok\\n');return 'OK';}
        if(cmd.startsWith('CV_SEND:go movetime')){
          const uci=window.uciMoveCount++===0?'e2e4':'g1f3';
          window.uciQueue.push('info depth 18 score cp 35 nodes 123456 pv '+uci+'\\n'+'bestmove '+uci+'\\n');
          return 'OK';
        }
        if(cmd.startsWith('CV_SEND:'))return 'OK';
        if(cmd==='CV_POLL')return window.uciQueue.shift()||'';
        return 'ERR:unexpected';
      };
      appMode='training';practiceLevel='moderate';
      botClockLeft=0;botClockExpired=true;
      $('engineChoice').value='stockfish';cvEngineChanged();
      humanColor=-1; scheduleEngine();
    }''')
    page.wait_for_function("window.uciMoveCount===1 && moveList.length===1",timeout=12000)
    page.wait_for_timeout(500)
    status=page.evaluate('''() => ({uciCalls:window.uciCalls,fen:toFen(game),last:moveList[0].uci,
      mode:appMode,trainingCount:practiceInaccuracies,busy,clock:botClockLeft,
      isKestrelMode:isKestrelMode('training'),hidden:$('kestrelModeSection').hidden,
      time:stockfishMoveMs,hash:stockfishHashMb,threads:stockfishThreads})''')
    assert status['last']=='e2e4',status
    assert status['mode']=='training' and not status['isKestrelMode'] and status['hidden'],status
    assert status['trainingCount']==0,status
    assert any(x=='CV_SEND:setoption name UCI_LimitStrength value false' for x in status['uciCalls']),status
    assert any(x=='CV_SEND:setoption name MultiPV value 1' for x in status['uciCalls']),status
    assert any(x=='CV_SEND:setoption name Hash value 128' for x in status['uciCalls']),status
    assert any(x=='CV_SEND:setoption name Threads value 2' for x in status['uciCalls']),status
    assert any(x=='CV_SEND:go movetime 14550' for x in status['uciCalls']),status
    assert status['clock']==30000 or status['clock']==0,status
    # Second search retains same adapter and transposition table. Position includes move history.
    page.evaluate("() => { const m=legal(game).find(x=>uc(x)==='e7e5');commitMove(m); }")
    page.wait_for_function("window.uciMoveCount===2 && moveList.length===3",timeout=12000)
    commands=page.evaluate('''() => window.uciCalls''')
    assert sum('setoption name Hash value' in c for c in commands)==1,commands
    assert sum('setoption name Threads value' in c for c in commands)==1,commands
    assert any('position fen rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1 moves e2e4 e7e5' in c for c in commands),commands
    assert any(c=='CV_SEND:go movetime 14550' for c in commands),commands
    # Changing to Kestrel restores its own training mode without altering UCI settings.
    page.evaluate("() => {$('engineChoice').value='kestrel';cvEngineChanged();}")
    assert not page.locator('#kestrelModeSection').get_attribute('hidden')
    assert page.locator('#stockfishSettings').get_attribute('hidden') is not None
    assert page.locator('#modePill').inner_text()=='Latihan'
    assert not errors,errors
    browser.close()
print('PASS V2.3.8 UCI isolation, dedicated 15s/move, single MultiPV, persistent Hash, FEN history')
