#!/usr/bin/env python3
"""One-time V2.3.9 migration from the reproducible V2.3.8 source."""
from pathlib import Path
def edit(path, pairs):
    p=Path(path); s=p.read_text()
    for a,b in pairs:
        if s.count(a)!=1: raise RuntimeError(f"{path}: expected unique anchor: {a[:100]!r}, found {s.count(a)}")
        s=s.replace(a,b,1)
    p.write_text(s)
manager='assets/engine_manager.js'
edit(manager,[
("const CV_SF_HASH_KEY='chessvision_v238_sf_hash_mb';","const CV_SF_HASH_KEY='chessvision_v238_sf_hash_mb';\nconst CV_SF_STYLE_KEY='chessvision_v239_sf_search_style';\nlet stockfishSearchStyle='adaptive';"),
("  const think=Number(localStorage.getItem(CV_SF_THINK_KEY));","  if(localStorage.getItem(CV_SF_STYLE_KEY)==='fixed')stockfishSearchStyle='fixed';\n  const think=Number(localStorage.getItem(CV_SF_THINK_KEY));"),
("class CvUciAdapter {",'''// A conservative early-stop policy. This does not replace Stockfish's search.
function cvAdaptiveStable(samples,budget,elapsed){
  if(samples.length<4||elapsed<Math.max(850,Math.min(3000,Math.floor(budget*.22))))return false;
  const tail=samples.slice(-4),last=tail[3];
  if(last.depth<18||last.nodes<100000||last.depth-tail[0].depth<3)return false;
  if(tail.some((p,i)=>!p.exact||p.mate||p.uci!==last.uci||Math.abs(p.score)>=29000||(i>0&&p.depth!==tail[i-1].depth+1)))return false;
  return Math.max(...tail.map(p=>p.score))-Math.min(...tail.map(p=>p.score))<=20;
}
class CvUciAdapter {'''),
("this.lines=new Map();this.bestInfo=null;this.started=0;","this.lines=new Map();this.bestInfo=null;this.started=0;\n    this.stability=[];this.stopRequested=false;this.adaptiveStopped=false;"),
("primary:multipv===1,elapsed:Date.now()-this.started};","primary:multipv===1,elapsed:Date.now()-this.started,exact:!(/\\b(?:upperbound|lowerbound)\\b/.test(line)),mate:!!mate};"),
("""this.emit({type:'progress',id:this.job.id,depth:data.depth,nodes:data.nodes,score:data.score,move:cvPackMove(data.uci)});
      }""","""this.emit({type:'progress',id:this.job.id,depth:data.depth,nodes:data.nodes,score:data.score,move:cvPackMove(data.uci)});
        // Only unrestricted Stockfish automatic play may stop early; never manual MultiPV.
        if(this.job && this.type==='stockfish' && this.job.adaptive && !stockfishLimit && !this.stopRequested){
          const prev=this.stability[this.stability.length-1];
          if(!data.exact||data.mate||!cvPackMove(data.uci))this.stability=[];
          else if(!prev||data.depth>prev.depth){this.stability.push(data);if(this.stability.length>4)this.stability.shift();}
          else if(data.depth===prev.depth)this.stability[this.stability.length-1]=data;
          else this.stability=[];
          if(cvAdaptiveStable(this.stability,this.job.ms,data.elapsed)){
            this.adaptiveStopped=true;this.stopSearch();
          }
        }
      }"""),
("depth:top.depth,nodes:top.nodes,line:top.line,elapsed});","depth:top.depth,nodes:top.nodes,line:top.line,elapsed,adaptiveStopped:this.adaptiveStopped});"),
("if(!this.stopped && this.job)this.transport.send('stop');","if(!this.stopped && this.job && !this.stopRequested){this.stopRequested=true;this.transport.send('stop');}"),
("this.job=task;this.lines.clear();this.bestInfo=null;this.started=Date.now();","this.job=task;this.lines.clear();this.bestInfo=null;this.started=Date.now();\n      this.stability=[];this.stopRequested=false;this.adaptiveStopped=false;"),
("  const think=$('stockfishThinkMs');if(think)think.value=String(stockfishMoveMs);","  const style=$('stockfishSearchStyle');if(style)style.value=stockfishSearchStyle;\n  const think=$('stockfishThinkMs');if(think)think.value=String(stockfishMoveMs);\n  const timeLabel=$('stockfishTimeLabel');if(timeLabel)timeLabel.textContent=stockfishSearchStyle==='adaptive'?'Maksimum per langkah':'Waktu per langkah';"),
("+' · '+(stockfishMoveMs/1000)+' dtk/langkah · '+stockfishThreads+'T / '+stockfishHashMb+'MB'","+' · '+(stockfishSearchStyle==='adaptive'?'≤':'')+(stockfishMoveMs/1000)+' dtk · '+stockfishThreads+'T / '+stockfishHashMb+'MB'"),
("function cvResourceChanged(){","""function cvSearchStyleChanged(){
  const v=$('stockfishSearchStyle').value;
  if(!['adaptive','fixed'].includes(v))return;
  stockfishSearchStyle=v;
  try{localStorage.setItem(CV_SF_STYLE_KEY,v);}catch(_){}
  cvSyncEngineUi();if(typeof refresh==='function')refresh();persistGame();
}
function cvResourceChanged(){"""),
])
edit('assets/app.js',[
("Chess Vision Mobile V2.3.8:","Chess Vision Mobile V2.3.9:"),
("if(chosenEngine!=='kestrel'){el.textContent='UCI '+(chosenEngine==='stockfish'?stockfishMoveMs/1000:10)+'s / langkah';return;}","if(chosenEngine!=='kestrel'){el.textContent='UCI '+(chosenEngine==='stockfish'&&stockfishSearchStyle==='adaptive'&&!stockfishLimit?'≤':'')+(chosenEngine==='stockfish'?stockfishMoveMs/1000:10)+'s / langkah';return;}"),
("  const snapshot = toFen(game);\n  progressCandidate=null; progressDetails=null;","""  if(mode==='auto' && chosenEngine==='stockfish'){
    const forced=legal(game);
    if(forced.length===1){busy=false;activeSearch=null;commitMove(forced[0],true,{info:'Satu-satunya langkah legal'});return;}
  }
  const snapshot = toFen(game);
  progressCandidate=null; progressDetails=null;"""),
("const context={id,fen:snapshot,ms,history,rootFen,moves:moveHistory};","const context={id,fen:snapshot,ms,history,rootFen,moves:moveHistory,adaptive:mode==='auto'&&chosenEngine==='stockfish'&&stockfishSearchStyle==='adaptive'&&!stockfishLimit&&!checked(game)};"),
("(result.elapsed / 1000).toLocaleString('id-ID', {maximumFractionDigits:2}) + ' dtk';","(result.elapsed / 1000).toLocaleString('id-ID', {maximumFractionDigits:2}) + ' dtk' + (result.adaptiveStopped?' · stabil':'');"),
])
dark_css='''/* V2.3.9 Graphite / muted eucalyptus. Board remains clearly legible. */
:root{color-scheme:dark;--paper:#171e1c;--card:#222c28;--ink:#e3e9e4;--muted:#a4b3aa;--line:#3a4942;--pine:#a6cdb5;--deep:#202f28;--gold:#e2bf83;--light:#c6cbbd;--dark:#718d7b;}
html,body,#app{background:var(--paper);color:var(--ink)}
.top{background:#1b2420;border-color:var(--line)}
.brand-mark{background:#31483d}.wordmark i{color:#9ec3aa}.brand-subtitle{color:#a2b5a8}
.newbtn,.icon-button{background:#26332d;border-color:#465950;color:var(--ink)}
.newbtn:active,.icon-button:active{background:#35483d}
.player-stone,.choice .choice-art{background-color:#9da99d;border-color:#55685c}
.mode-pill{color:#b8d5c1}.meta-rule{border-color:#53675c}
.state-tag{background:#263b30;color:#b1d9bf;border-color:#42634f}
.state-tag.wait,.state-tag.edit{background:#423727;color:#edcc94;border-color:#715c3d}
.state-tag.finished,.state-tag.timeout{background:#482d2a;color:#f0b4a8;border-color:#7b5148}
.engine-profile{background:var(--card);border-color:var(--line)}
.profile-overline,.engine-profile-meta{color:#a7bbb0}.profile-config{color:var(--ink);border-color:var(--line)}
.engine-led{background:#8bc4a0;box-shadow:0 0 0 3px #304c3b}.uci-engine .engine-led{background:#d6b27a;box-shadow:0 0 0 3px #493e2d}
.board-area{border-color:#52675c;background:#263b30;box-shadow:none}
.board{box-shadow:none}.sq.light{background:var(--light)}.sq.dark{background:var(--dark)}
.sq.light .coord{color:#344f40}.sq.dark .coord{color:#182b21}
.sq.lastfrom{background:#a5a367;box-shadow:inset 0 0 0 2px #7d8052}.sq.lastto{background:#c4ad68;box-shadow:inset 0 0 0 3px #877040}
.sq.selected,.sq.paint{background:#97bc9e;box-shadow:inset 0 0 0 3px #284d3c,inset 0 0 0 5px #d3e3cf}
.clock-wrap{background:#26332c;border-color:var(--line)}.clock-chip.urgent{color:#edc18b}.clock-chip.expired,.ticker .move.error{color:#f0a99a}
.quick button,.drawer>button,.drawer select,.editbar select,.modal select,.modal input,.fen-field,.import-controls select{background:var(--card);border-color:var(--line);color:var(--ink)}
.quick .primary,.analysis-actions .play-analysis,.editbar .ok,.modal-actions .commit,.drawer>.note{background:#a2c5aa;border-color:#a2c5aa;color:#17271d}
.quick button:active:not(:disabled){background:#36483e}.quick .primary:active:not(:disabled){background:#87ad92;color:#14231a}
.engine{background:#202e28;border-color:#3e5547;color:var(--ink)}.small-label{color:#b5c5b8}.engine .info{color:#b4c3b8}
.eval-box{border-color:#42564a}.eval{color:#e3c58c}.engine-line:not(:empty){border-color:#43564a;color:#dce8de}
.opening-panel,.analysis-card,.editor-tools,.modal{background:var(--card);border-color:var(--line)}
.opening-moves button,.variation,.analysis-rating{background:#2c3a32;border-color:#465b4d;color:#d1e4d6}
.opening-moves button:active{background:#384c3e}.analysis-card.is-preview{border-color:#86ac93;box-shadow:inset 3px 0 #86ac93}
.drawer{background:#1d2722;box-shadow:-12px 0 38px #080e0a88}.drawer section,.mode-setting-group section,.settings-eyebrow{color:#adc2b3}
.drawer .close{color:var(--ink)}.engine-settings{background:#25332b;border-color:#40564a}
.resource-summary{border-color:#46594c;color:#c3d5c7}.engine-settings p{color:#afc0b4}
.elo-control input,select,textarea,input{accent-color:#a2c5aa}
.palette button,.import-tools button,.import-image-btn{background:#33483b;color:var(--ink);border-color:#53695a}
.palette .active,.import-tools button.active,.choice.selected{background:#526c57;color:#f0f4ee;outline-color:#b5d0b8;border-color:#9dc2a4}
.choice.selected{box-shadow:inset 3px 0 #9dc2a4}.import-message{color:#e1bd83}
.overlay{background:#0a120ed9}.sound-slider{background:#56675e}.sound-switch input:checked+.sound-slider{background:#6c9f7f}
button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline-color:#d9ba7b}
'''
edit('assets/index.html',[
('<meta name="theme-color" content="#f3f5f0">','<meta name="theme-color" content="#171e1c">'),
('<title>Chess Vision Mobile V2.3.8</title>','<title>Chess Vision Mobile V2.3.9</title>'),
('</style>',dark_css+'\n</style>'),
('<label class="line">Waktu per langkah <select id="stockfishThinkMs" onchange="cvResourceChanged()">','''<label class="line">Strategi pencarian <select id="stockfishSearchStyle" onchange="cvSearchStyleChanged()"><option value="adaptive" selected>Adaptive</option><option value="fixed">Fixed time</option></select></label>
      <label class="line"><span id="stockfishTimeLabel">Maksimum per langkah</span> <select id="stockfishThinkMs" onchange="cvResourceChanged()">'''),
('Waktu di atas berlaku <b>per langkah</b>, bukan untuk seluruh partai.','Adaptive dapat selesai lebih awal jika langkah dan evaluasi stabil pada beberapa kedalaman. Posisi skak, taktik tidak stabil, mode ELO, dan analisis manual tetap memakai anggaran pencarian penuh. Fixed time mempertahankan waktu per langkah.'),
('Stockfish menghitung dengan waktu per langkahnya sendiri.','Stockfish memiliki anggaran per langkah sendiri; Adaptive memakai waktu tersebut sebagai batas maksimum.'),
])
edit('app/build.gradle',[('versionCode 38','versionCode 39'),("versionName '2.3.8'","versionName '2.3.9'")])
edit('app/src/main/AndroidManifest.xml',[('Chess Vision 2.3.8','Chess Vision 2.3.9'),('@android:style/Theme.Material.Light.NoActionBar','@android:style/Theme.Material.NoActionBar')])
edit('app/src/main/java/com/chessvision/mobile/v23/MainActivity.java',[
('        super.onCreate(state);','        super.onCreate(state);\n        getWindow().setStatusBarColor(0xff171e1c);\n        getWindow().setNavigationBarColor(0xff171e1c);'),
("&& !!document.getElementById('engineProfileName');","&& !!document.getElementById('engineProfileName') && !!document.getElementById('stockfishSearchStyle') && typeof cvAdaptiveStable==='function';"),
('CV_UI_V238_SETTINGS_PASS=','CV_UI_V239_SETTINGS_PASS='),
])
edit('scripts/emulator_smoke.sh',[('CV_UI_V238_SETTINGS_PASS=true','CV_UI_V239_SETTINGS_PASS=true'),('PASS: V2.3.8 UI/settings','PASS: V2.3.9 UI/settings')])
# Preserve the prior assertions, except where intentional version/marker changes occurred.
edit('tests/test_uci_contract_v238.py',[('CV_UI_V238_SETTINGS_PASS=','CV_UI_V239_SETTINGS_PASS='),('versionCode 38','versionCode 39')])
Path('tests/test_adaptive_v239.js').write_text('''const fs=require("fs"),vm=require("vm"),assert=require("assert");
const src=fs.readFileSync("assets/engine_manager.js","utf8");
const start=src.indexOf("function cvAdaptiveStable("),end=src.indexOf("class CvUciAdapter",start);
const ctx={};vm.createContext(ctx);vm.runInContext(src.slice(start,end),ctx);
const samples=[15,16,17,18].map((depth,i)=>({depth,nodes:150000+i*10000,uci:"e2e4",score:32+i,exact:true,mate:false}));
const check=(s,t)=>ctx.cvAdaptiveStable(s,5000,t);
assert(check(samples,1300));assert(!check(samples,500));assert(!check(samples.slice(1),4000));
assert(!check(samples.map((p,i)=>({...p,depth:15+i%2})),4000));
assert(!check(samples.map((p,i)=>({...p,uci:i===1?"d2d4":p.uci})),4000));
assert(!check(samples.map((p,i)=>({...p,score:i===2?120:p.score})),4000));
assert(!check(samples.map((p,i)=>({...p,exact:i!==2})),4000));
assert(!check(samples.map(p=>({...p,mate:true})),4000));
assert(!check(samples.map(p=>({...p,nodes:9999})),4000));
const app=fs.readFileSync("assets/app.js","utf8"),html=fs.readFileSync("assets/index.html","utf8");
assert(app.includes("stockfishSearchStyle==='adaptive'&&!stockfishLimit&&!checked(game)"));
assert(src.includes("this.stopRequested=true;this.transport.send('stop')"));
assert(src.includes("go movetime '+budget"));
assert(html.includes('id="stockfishSearchStyle"'));assert(html.includes('color-scheme:dark'));
console.log("PASS V2.3.9 adaptive policy, conservative stability, stop guard, fixed ceiling, dark UI");
''')
Path('.gitignore').write_text('''# Local and generated build artifacts
.gradle/
**/build/
app/src/main/jniLibs/
local.properties
**/__pycache__/
*.pyc
*.apk
*.jks
*.keystore
stockfish_src/src/*.o
stockfish_src/src/stockfish
stockfish_src/src/*.nnue
''')
with Path('CHANGELOG.md').open('a') as f:f.write('\n## V2.3.9\n- Adaptive Stockfish search with exact-score / PV stability, fixed-time alternative, forced legal move shortcut, dark graphite UI. Maximum remains a ceiling; no engine fallback or synthetic move.\n')
print('V2.3.9 source migration complete')
