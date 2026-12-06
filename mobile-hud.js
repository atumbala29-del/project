'use strict';
// Self-contained floating controls. All actions still pass through the existing practice session.
(()=>{
 if(globalThis.cvMountMobileHud)return;
 const icons={
  toggle:'<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="8" stroke-dasharray="3 3"/>',
  play:'<path d="M8 5v14l12-7z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M8 5v14M16 5v14" stroke-width="3.5"/>',
  run:'<circle cx="16" cy="4" r="2" fill="currentColor" stroke="none"/><path d="m9 8 4-1 3 4 4 1M13 7l-3 7 5 3 1 4M10 14l-4 4H2"/>',
  minimize:'<path d="M6 12h12"/>'
 };
 globalThis.cvMountMobileHud=function({eligible,state,action}){
  let host=null,root=null,open=false,busy=false,note='',last='';
  const css=`
   :host{all:initial;position:fixed!important;right:max(12px,env(safe-area-inset-right))!important;bottom:max(76px,calc(env(safe-area-inset-bottom) + 12px))!important;z-index:2147483647!important;color:#eaf2ee;font:13px system-ui,sans-serif!important}
   *{box-sizing:border-box}button{font:inherit;color:inherit;appearance:none;background:#27382e;border:1px solid #516c5b;border-radius:12px;width:44px;height:44px;padding:0;display:grid;place-items:center;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
   button svg{width:23px;height:23px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
   button[data-on=true]{color:#cbffdf;background:#17653e;border-color:#55bf83}button[data-warning=true]{color:#ffe2a8;background:#65491b;border-color:#ddab55}button:disabled{opacity:.45;cursor:default}button:focus-visible{outline:2px solid #a0f4c0;outline-offset:2px}
   .bar{display:flex;gap:5px;align-items:center;background:#17271e;padding:5px;border:1px solid #4d6b59;border-radius:16px;box-shadow:0 3px 15px #0007}
   .dot{border-radius:50%;width:44px;height:44px;box-shadow:0 3px 12px #0007}
   .notice{max-width:176px;overflow-wrap:anywhere;background:#17271e;color:#f0d5a2;padding:7px;margin-bottom:5px;border-radius:8px;font-size:11px}
   [hidden]{display:none!important}
  `;
  function button(name,label,klass=''){
   const b=document.createElement('button');b.type='button';b.className=klass;b.setAttribute('aria-label',label);b.title=label;
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML=icons[name];b.append(svg);return b;
  }
  let toggle,bar,play,run,mini,notice;
  function render(){
   if(!host)return;
   const s=state(),connected=!!s.connected,automatic=connected&&!!s.automatic;
   const issue=String(s.issue||''),message=note||issue||(automatic?s.phase||'':'');
   const key=[open,busy,connected,automatic,message,issue].join('|');if(key===last)return;last=key;
   toggle.hidden=open;toggle.dataset.on=String(connected);toggle.setAttribute('aria-expanded',String(open));
   bar.hidden=!open;play.disabled=busy;run.disabled=busy||!connected;mini.disabled=busy;
   play.dataset.on=String(connected);play.dataset.warning=String(!!issue);run.dataset.on=String(automatic);run.dataset.warning=String(!!issue);toggle.dataset.warning=String(!!issue);
   play.setAttribute('aria-pressed',String(connected));run.setAttribute('aria-pressed',String(automatic));
   play.title=connected?'Disconnect':'Connect';play.setAttribute('aria-label',play.title);
   run.title=automatic?'Stop Auto Move':'Start Auto Move';run.setAttribute('aria-label',run.title);
   play.firstChild.innerHTML=icons[connected?'pause':'play'];
   notice.textContent=message;notice.hidden=!open||!message;
  }
  async function invoke(kind,e){
   if(!e.isTrusted||busy||!eligible())return;
   busy=true;note='';render();
   try{
    let deadline;
    const response=await Promise.race([action(kind),new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('Respons belum diterima. Periksa status sesi; jangan ulangi input.')),90000);})]).finally(()=>clearTimeout(deadline));
    if(!response?.ok)throw Error(response?.error||'Aksi gagal.');
   }catch(err){note=String(err?.message||err).slice(0,180);}
   finally{busy=false;render();}
  }
  function mount(){
   if(host?.isConnected)return;
   host=document.createElement('div');host.id='cv-mobile-hud';root=host.attachShadow({mode:'closed'});
   try{const sheet=new CSSStyleSheet();sheet.replaceSync(css);root.adoptedStyleSheets=[sheet];}catch{const st=document.createElement('style');st.textContent=css;root.append(st);}
   notice=document.createElement('div');notice.className='notice';notice.setAttribute('role','status');notice.hidden=true;
   toggle=button('toggle','Buka kontrol Chess Vision','dot');bar=document.createElement('div');bar.className='bar';bar.hidden=true;
   play=button('play','Connect');run=button('run','Start Auto Move');mini=button('minimize','Minimize');
   toggle.addEventListener('click',e=>{if(e.isTrusted){open=true;render();}});
   mini.addEventListener('click',e=>{if(e.isTrusted){open=false;render();}});
   play.addEventListener('click',e=>invoke('connect',e));run.addEventListener('click',e=>invoke('auto',e));
   for(const event of ['click','pointerdown','pointerup','touchstart','touchend','keydown','keyup'])root.addEventListener(event,e=>e.stopPropagation());
   bar.append(play,run,mini);root.append(notice,toggle,bar);document.documentElement.append(host);last='';render();
  }
  function refresh(){
   if(document.hidden)return;
   if(eligible()){mount();render();}
   else if(host){host.remove();host=null;open=false;note='';last='';}
  }
  let timer=null;
  function resume(){refresh();if(timer===null)timer=setInterval(refresh,600);}
  function suspend(){if(timer!==null)clearInterval(timer);timer=null;host?.remove();host=null;}
  resume();
  window.addEventListener('pagehide',suspend);
  window.addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume();});
  return refresh;
 };
})();
