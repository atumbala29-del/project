'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const core=fs.readFileSync('review-dom-core.js');
const sha=crypto.createHash('sha1').update(Buffer.from('blob '+core.length+'\0')).update(core).digest('hex');
assert.equal(sha,'9e1db66cae372e8b8aa9a0ab5c0e3503d4afe26c','URL core must match pinned main blob');
for(const p of ['background.js','review-dom-bridge.js','review-host.js'])assert(!fs.readFileSync(p,'utf8').includes('cvMobileHudRoute('),'No separate mobile URL filter: '+p);
assert(fs.readFileSync('review-dom-bridge.js','utf8').includes('const hudEligible=()=>cvCandidateUrl(location.href)'));
console.log('Mobile URL parity verified against main');
