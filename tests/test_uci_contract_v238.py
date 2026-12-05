"""Dependency-free guardrails suitable for GitHub Actions before Android build."""
from pathlib import Path
r=Path(__file__).resolve().parents[1]
a=(r/'assets/app.js').read_text()
m=(r/'assets/engine_manager.js').read_text()
h=(r/'assets/index.html').read_text()
java=(r/'app/src/main/java/com/chessvision/mobile/v23/MainActivity.java').read_text()
assert "function isKestrelMode(mode){return chosenEngine==='kestrel' && appMode===mode;}" in a
assert "chosen=isKestrelMode('training') ? choosePracticeMove" in a
assert "const mates=chosenEngine==='kestrel'?directMates(game):[]" in a
assert "mode==='auto'?(chosenEngine==='stockfish'?stockfishMoveMs" in a
assert "if (mode==='auto' && chosenEngine==='kestrel' && ms<=0)" in a
assert "const found = legalFromPacked(r.move) || (mode==='auto' && chosenEngine==='kestrel'" in a
assert "uciAnalysisVisible=chosenEngine!=='kestrel'" in a
assert "worker.stopSearch();" in a
assert "this.setOption('Hash',stockfishHashMb);" in m
assert "this.setOption('Threads',stockfishThreads);" in m
assert "this.setOption('MultiPV',multi?5:1);" in m
assert "this.setOption('UCI_LimitStrength',stockfishLimit?'true':'false');" in m
assert "this.transport.send('position fen '+(hasHistory?task.rootFen:task.fen)" in m
assert "position fen '+task.fen" not in m
assert "this.setOption('Hash',32)" not in m
assert "chosenEngine='kestrel'" not in m[m.index('  fail(error){'):m.index('  receive(chunk){')]
assert 'id="stockfishThinkMs"' in h and 'id="stockfishThreads"' in h and 'id="stockfishHash"' in h
assert 'id="kestrelModeSection"' in h
assert 'CV_UI_V239_SETTINGS_PASS=' in java
assert "versionCode 56" in (r/'app/build.gradle').read_text()
print('PASS: 21 UCI isolation/resource/GUI/Android source contract checks')
