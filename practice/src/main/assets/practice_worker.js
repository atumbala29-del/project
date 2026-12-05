'use strict';
importScripts('engine.js');
self.onmessage=e=>{try{const position=parseFen(e.data.fen);const result=analyzePosition(position,3);self.postMessage({move:result?.move?uc(result.move):null});}catch(e){self.postMessage({move:null});}};
