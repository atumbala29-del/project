/* Short time-control comparison. Run from any directory with Node.js. */
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const dir = path.join(__dirname, '..');
const rules = vm.runInNewContext(fs.readFileSync(path.join(dir,'assets/engine.js'),'utf8') +
  '\n;({parseFen,legal,gameOutcome,historyCounts,apply,uc,toFen,BASE_FEN})');
const {parseFen, legal, gameOutcome, historyCounts, apply, uc, toFen, BASE_FEN} = rules;
const openings = [
  'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6',
  'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6',
  'c2c4 e7e5 b1c3 g8f6 g2g3 d7d5',
  'g1f3 d7d5 c2c4 e7e6 g2g3 g8f6'
];
function uci(move) {
  const square = s => 'abcdefgh'[s & 7] + (8 - (s >> 4));
  return square(move & 127) + square((move >>> 7) & 127) + ({2:'n',3:'b',4:'r',5:'q'}[(move >>> 14) & 7] || '');
}
async function engine(file) {
  const {instance} = await WebAssembly.instantiate(fs.readFileSync(path.join(dir,file)), {
    env:{time_ms:()=>performance.now(), progress:()=>{}}
  });
  instance.exports.init_engine();
  return instance.exports;
}
function position(engine, board) {
  const bytes = Buffer.from(toFen(board)+'\0');
  new Uint8Array(engine.memory.buffer, engine.input_ptr(), bytes.length).set(bytes);
  if (!engine.set_fen()) throw Error(toFen(board));
}
async function game(opening, newSide) {
  const latest = await engine('assets/kestrel.wasm');
  const previous = await engine('tests/reference/kestrel_v21.wasm');
  let board = parseFen(BASE_FEN);
  const past = [];
  function play(move) {
    if (!move) throw Error('Illegal move in '+toFen(board));
    past.push(board);
    board = apply(board, move);
  }
  for (const text of opening.split(' ')) play(legal(board).find(m => uc(m) === text));
  let result = '';
  for (let i=0; i<170; i++) {
    const moves = legal(board);
    result = gameOutcome(board, moves, historyCounts(board, past));
    if (result) break;
    const bot = board.t === newSide ? latest : previous;
    bot.clear_history();
    for (const earlier of past.slice(Math.max(0, past.length - board.half))) {
      position(bot, earlier); bot.add_history();
    }
    position(bot, board);
    const text = uci(bot.think(95,40));
    play(moves.find(m => uc(m) === text));
  }
  result ||= gameOutcome(board, legal(board), historyCounts(board, past)) || 'cutoff';
  console.log(JSON.stringify({opening, v22:newSide===1?'white':'black', plies:past.length, result, fen:toFen(board)}));
}
(async () => {
  for (const line of openings) for (const color of [1,-1]) await game(line,color);
})().catch(error => {console.error(error);process.exitCode=1;});
