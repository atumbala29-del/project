/* Offline Kestrel worker. Python embeds the compiled engine at build time. */
'use strict';
let job = 0;
let silent = false;
const bytes = Uint8Array.from(atob('__WASM_DATA__'), c => c.charCodeAt(0));
const encoder = new TextEncoder();
const ready = WebAssembly.instantiate(bytes, {env: {
  time_ms: () => performance.now(),
  progress: (depth, score, nodes, move) => {
    if (!silent) self.postMessage({type:'progress', id:job, depth, score, nodes, move});
  }
}}).then(({instance}) => {
  instance.exports.init_engine();
  self.postMessage({type:'ready'});
  return instance.exports;
});

function loadFen(engine, fen) {
  if (typeof fen !== 'string') return false;
  const data = encoder.encode(fen + '\0');
  if (data.length > 240) return false;
  new Uint8Array(engine.memory.buffer, engine.input_ptr(), data.length).set(data);
  return Boolean(engine.set_fen());
}

function moveText(move) {
  const square = n => 'abcdefgh'[n & 7] + (8 - (n >> 4));
  const promotion = ['', '', 'n', 'b', 'r', 'q'][(move >>> 14) & 7] || '';
  return square(move & 127) + square((move >>> 7) & 127) + promotion;
}

function readResult(engine) {
  const line = [];
  for (let i = 0; i < 10; i++) {
    const move = engine.line_move(i);
    if (!move) break;
    line.push(moveText(move));
  }
  return {score:engine.result_score(), depth:engine.result_depth(), nodes:engine.result_nodes(),
    seldepth:engine.result_seldepth(), proof:engine.result_proof(), table:Boolean(engine.result_table()), line};
}

self.onmessage = async ({data}) => {
  if (data.type !== 'search' && data.type !== 'multi') return;
  const id = data.id;
  try {
    const engine = await ready;
    job = id;
    engine.clear_history();
    for (const past of (data.history || []).slice(-100)) {
      if (loadFen(engine, past)) engine.add_history();
    }
    if (!loadFen(engine, data.fen)) throw Error('FEN tidak valid.');
    const start = performance.now();
    const elapsed = () => Math.round(performance.now() - start);
    const multi = data.type === 'multi';
    // Leave transport headroom after a cold WebView start. The phone's match
    // clock has already been running since this job was posted by the board.
    const startup = data.issuedAt ? Math.max(0, Date.now()-data.issuedAt) : 0;
    const headroom = data.issuedAt ? Math.min(45, Math.floor(data.ms*0.08)) : 0;
    const budget = multi ? Math.max(3000, Math.min(6000, data.ms || 6000)) : Math.max(10,data.ms-startup-headroom);
    engine.set_book_move(multi ? 0 : (data.book || 0));
    const move = engine.think(multi ? Math.floor(budget * 0.68) : budget, 60);
    const primary = readResult(engine);
    if (!multi) {
      self.postMessage({type:'done', id, move, ...primary, elapsed:elapsed()});
      return;
    }
    const results = [];
    if (move) results.push({uci:moveText(move), ...primary, primary:true});
    if (move && !primary.proof) {
      const candidates = new Map(data.candidates.map(c => [c.uci, c]));
      candidates.delete(results[0].uci);
      const others = [];
      for (let i = 0; others.length < 4; i++) {
        const ranked = engine.ranked_move(i);
        if (!ranked) break;
        const uci = moveText(ranked);
        if (candidates.has(uci)) {
          others.push(candidates.get(uci));
          candidates.delete(uci);
        }
      }
      others.push(...Array.from(candidates.values()).slice(0, 4 - others.length));
      engine.add_history();
      silent = true;
      for (const [i, candidate] of others.entries()) {
        const remaining = budget - elapsed() - 35;
        if (remaining < 55) break;
        if (!loadFen(engine, candidate.fen)) continue;
        engine.think(Math.floor(remaining / (others.length - i)), 36);
        const child = readResult(engine);
        const score = -child.score - (Math.abs(child.score) > 29000 ? Math.sign(-child.score) : 0);
        results.push({uci:candidate.uci, score, depth:child.depth, nodes:child.nodes,
          line:[candidate.uci, ...child.line], table:child.table, primary:false});
      }
    }
    self.postMessage({type:'multiDone', id, candidates:results, elapsed:elapsed()});
  } catch (error) {
    self.postMessage({type:'error', id, error:String(error.message || error)});
  } finally {
    silent = false;
  }
};
