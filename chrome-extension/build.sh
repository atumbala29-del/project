#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=dist/chess-vision-chrome
rm -rf "$out"
mkdir -p "$out/vendor"
cp chrome-extension/{manifest.json,background.js,studio.html,studio.css,studio.js,uci.js,review-panel.html,review-panel.css,review-panel.js,review-host.html,review-host.js,review-dom-core.js,worldchess-adapter.js,review-dom-bridge.js,README.md} "$out/"
cp assets/{engine.js,vision_recognition.js,move_grade_core.js,opportunity_review.js,missed_opportunity.js,move_grade_ui.js,bottom_move_hint.js,tactical_intelligence.js,history_navigation.js,move_grade.css} "$out/"
# Original Android rules omitted queen from DIR; fix the browser copy only.
python3 - "$out/engine.js" <<'PY'
import pathlib,sys
p=pathlib.Path(sys.argv[1]);s=p.read_text();old='const DIR={n:'
assert old in s
p.write_text(s.replace(old,'const DIR={q:[-17,-16,-15,-1,1,15,16,17],n:',1))
PY
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
npm pack --pack-destination "$tmp" stockfish@19.0.1
tar -xzf "$tmp/stockfish-19.0.1.tgz" -C "$tmp"
for flavor in stockfish-19 stockfish-19-single; do
  for ext in js wasm; do
    file=$(find "$tmp/package" -type f -name "$flavor.$ext" -print -quit)
    test -n "$file"
    cp "$file" "$out/vendor/"
  done
done
cp "$tmp/package/package.json" "$out/vendor/stockfish-package.json"
license=$(find "$tmp/package" -maxdepth 2 -type f \( -iname 'copying*' -o -iname 'license*' \) -print -quit)
test -n "$license"
cp "$license" "$out/vendor/Stockfish-COPYING.txt"
npm view stockfish@19.0.1 gitHead repository dist --json > "$out/vendor/stockfish-source.json"
rm -rf "$tmp/package"
npm pack --pack-destination "$tmp" chess.js@1.4.0
tar -xzf "$tmp/chess.js-1.4.0.tgz" -C "$tmp"
cp "$tmp/package/dist/esm/chess.js" "$out/vendor/chess.js"
cp "$tmp/package/LICENSE" "$out/vendor/chess.js-LICENSE"
# Bundle piece art from Android data URIs if available; review also has Unicode fallback.
node - "$out" <<'JS'
const fs=require('fs'),vm=require('vm'),path=require('path');
const source=fs.readFileSync('assets/image_import.js','utf8'),start=source.indexOf('const PIECE_PNGS='),end=source.indexOf('};',start)+1;
if(start>=0&&end>start){const data=vm.runInNewContext(source.slice(start,end)+';PIECE_PNGS');fs.mkdirSync(path.join(process.argv[2],'pieces'),{recursive:true});for(const [name,uri] of Object.entries(data))if(/^[wb][kqrbnp]$/.test(name)&&uri.startsWith('data:image/png;base64,'))fs.writeFileSync(path.join(process.argv[2],'pieces',name+'.png'),Buffer.from(uri.split(',')[1],'base64'));}
JS
for js in "$out"/*.js; do node --check "$js"; done
