'use strict';
(()=>{
 if(globalThis.cvHostKeepAliveReady)return;
 globalThis.cvHostKeepAliveReady=true;
 if(navigator.locks?.request){
  navigator.locks.request('cv-stockfish-host-lock',()=>new Promise(()=>{})).catch(()=>{});
 }
 let audioStarted=false;
 const startSilentAudio=()=>{
  if(audioStarted)return;
  try{
   const Ctx=window.AudioContext||window.webkitAudioContext;
   if(!Ctx)return;
   const ctx=new Ctx();
   const osc=ctx.createOscillator();
   const gain=ctx.createGain();
   gain.gain.value=0;
   osc.frequency.value=1;
   osc.connect(gain);
   gain.connect(ctx.destination);
   osc.start();
   if(ctx.state==='suspended')ctx.resume().catch(()=>{});
   audioStarted=true;
  }catch{}
 };
 startSilentAudio();
 ['pointerdown','keydown','touchstart'].forEach(ev=>window.addEventListener(ev,startSilentAudio,{passive:true}));
 setInterval(()=>{
  if(!audioStarted)startSilentAudio();
 },5000);
})();