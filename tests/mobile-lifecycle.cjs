'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const bg=fs.readFileSync('background.js','utf8'),host=fs.readFileSync('review-host.js','utf8'),panel=fs.readFileSync('review-panel.js','utf8'),hud=fs.readFileSync('mobile-hud.js','utf8');
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert(i>=0&&j>i);return s.slice(i,j);}
let mode='ok',late;
const chrome={runtime:{lastError:null},tabs:{sendMessage(id,msg,cb){if(mode==='ok')cb({ok:true});else if(mode==='late')late=cb;else if(mode==='throw')throw Error('disconnected');}}};
const ctx=vm.createContext({chrome,setTimeout,clearTimeout});
vm.runInContext(cut(bg,'function board(','async function activeTab('),ctx);
vm.runInContext(cut(bg,'function matchingSession(','async function restoreSession('),ctx);
const tab={id:2,url:'https://example.test/practice'},st={ok:true,tabId:2,boundUrl:tab.url,sessionToken:'token-a'},live={ok:true,connected:true,url:tab.url,sessionToken:'token-a'};
assert(ctx.matchingSession(st,live,tab));
assert(!ctx.matchingSession(st,{...live,sessionToken:'token-b'},tab));
assert(!ctx.matchingSession(st,{...live,connected:false},tab));
assert(!ctx.matchingSession(st,live,{...tab,url:'https://example.test/new'}));
assert(!ctx.matchingSession(st,live,null));
assert(bg.includes("if(!opened?.ok){activeSession=null;"));
assert(!cut(bg,'// State poll is read-only.', "if(msg.action==='panel-shortcut')").includes('autoMoveState.maxDelay='));
assert(host.includes("'cv-mobile-host-effective-settings'")&&!host.includes("'cv-review-panel-settings'"));
assert(panel.includes("subAction:'state'}"));
assert(hud.includes("window.addEventListener('pageshow',resume)"));
(async()=>{
 assert((await ctx.board(1,'state',{},30)).ok);
 mode='late';const timeout=await ctx.board(1,'state',{},10);assert(timeout.timedOut);late({ok:true});assert(!timeout.ok);
 mode='throw';assert.match((await ctx.board(1,'state',{},30)).error,/disconnected/);
 console.log('Mobile lifecycle, session identity, messaging and preference checks passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
