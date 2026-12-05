/* Offline still-image review only. No live capture or external control. */
'use strict';
imageFeatures=function(canvas,crop,r,f){const c=imgCanvas(RES,RES),g=c.getContext('2d',{willReadFrequently:true}),z=crop.s/8;g.drawImage(canvas,crop.x+f*z,crop.y+r*z,z,z,0,0,RES,RES);return CVRecognition.extract(g.getImageData(0,0,RES,RES).data,RES);};
compareFeature=CVRecognition.distance;
classifyFeature=CVRecognition.classify;
let cvProfiles=[];
const cvProfileKey='cv-image-profiles-v241';
calibration=null;
try{const data=JSON.parse(localStorage.getItem(cvProfileKey)||'[]');if(Array.isArray(data))cvProfiles=data.filter(v=>typeof v.name==='string'&&Array.isArray(v.templates)&&v.templates.length===32&&v.templates.every(x=>IMG_TYPES.includes(x.p)&&x.feature?.v===241&&x.feature.mask?.length===1600)).slice(-4);calibration=cvProfiles.find(v=>v.name===localStorage.getItem('cv-image-active-v241'))?.templates||null;}catch{}
function cvRefreshProfiles(){const el=$('cvVisionProfile');if(!el)return;el.textContent='';for(const name of ['',...cvProfiles.map(v=>v.name)]){const o=document.createElement('option');o.value=name;o.textContent=name||'Built-in templates';el.appendChild(o);}el.value=cvProfiles.find(v=>v.templates===calibration)?.name||'';}
function cvSelectProfile(){const n=$('cvVisionProfile').value;calibration=cvProfiles.find(v=>v.name===n)?.templates||null;try{localStorage.setItem('cv-image-active-v241',n);}catch{}}
function cvSaveProfile(t){const name=($('cvVisionName').value||'Default theme').trim().slice(0,48)||'Default theme';cvProfiles=cvProfiles.filter(v=>v.name!==name);cvProfiles.push({name,templates:t});cvProfiles=cvProfiles.slice(-4);calibration=t;try{localStorage.setItem(cvProfileKey,JSON.stringify(cvProfiles));localStorage.setItem('cv-image-active-v241',name);}catch{imageInfo('Tema tersedia untuk sesi ini; penyimpanan penuh.');}cvRefreshProfiles();}
const cvOldOpenImageImport=openImageImport;
const cvOrientationKey='cv-image-orientation-v242';
function cvReviewIndex(visual,orientation){return orientation===-1?63-visual:visual;}
function cvSavedOrientation(){try{const v=Number(localStorage.getItem(cvOrientationKey));return v===-1||v===1?String(v):'';}catch{return '';}}
function cvSaveOrientation(v){try{localStorage.setItem(cvOrientationKey,String(v));}catch{}}
function cvReviewSide(){return importData?.previewOrientation===-1?-1:1;}

openImageImport=function(){cvOldOpenImageImport();const info=$('importInfo');const controls=document.createElement('div');controls.className='import-controls';controls.innerHTML='<select id="cvVisionProfile" aria-label="Tema bidak" onchange="cvSelectProfile()"></select><input id="cvVisionName" maxlength="48" value="Default theme" aria-label="Nama tema kalibrasi">';info.before(controls);cvRefreshProfiles();const orientation=$('imageOrientation');orientation.insertBefore(new Option('Pilih orientasi papan',''),orientation.firstChild);orientation.value=cvSavedOrientation();orientation.onchange=()=>{if(orientation.value)cvSaveOrientation(Number(orientation.value));if(importData?.review){importData.review=null;$('imageReview').hidden=true;$('cvReviewConfirmed').checked=false;imageInfo('Orientasi sumber berubah. Tekan Detect board kembali.');}};const turn=$('reviewTurn');turn.insertBefore(new Option('Pilih giliran',''),turn.firstChild);turn.value='';const verify=document.createElement('label');verify.style.display='block';verify.style.fontSize='12px';verify.innerHTML='<input type="checkbox" id="cvReviewConfirmed"> Saya sudah memeriksa 64 petak, warna dan giliran.';$('reviewPalette').after(verify);const mode=document.createElement('div');mode.className='import-controls';mode.innerHTML='<label for="cvPracticeSide">Gunakan posisi untuk</label><select id="cvPracticeSide"><option value="0">Review / dua pemain manual</option><option value="1">Latihan offline sebagai putih</option><option value="-1">Latihan offline sebagai hitam</option></select>';verify.after(mode);const side=$('cvPracticeSide');side.onchange=()=>{verify.querySelector('input').checked=false;};const caption=document.createElement('p');caption.id='cvReviewOrientation';caption.className='import-message';$('reviewBoard').before(caption);info.textContent='Untuk tema baru, kalibrasi menggunakan screenshot posisi awal lengkap. Pilih orientasi, periksa crop dan koreksi semua hasil sebelum mengimpor posisi offline.';};
scanBoardImage=async function(){const d=importData,serial=importSerial;if(!d?.canvas)return;const orientation=$('imageOrientation').value;if(!orientation){imageInfo('Pilih warna di bawah terlebih dahulu.');return;}const turn=Number(orientation),btn=$('scanButton');cvSaveOrientation(turn);btn.disabled=true;try{
 if(d.cal){const t=[],start=parseFen(BASE_FEN);for(let r=0;r<8;r++)for(let f=0;f<8;f++){const i=turn===1?r*16+f:(7-r)*16+(7-f),p=start.b[i],feature=imageFeatures(d.canvas,d.crop,r,f);if(p!=='.'){if(feature.occupancy!=='occupied')throw Error('Petak awal '+square(i)+' tidak terdeteksi; periksa crop dan tema.');t.push({p,feature});}else if(feature.occupancy==='occupied')throw Error('Kalibrasi memerlukan posisi awal lengkap tanpa highlight atau popup.');}cvSaveProfile(t);imageInfo('Kalibrasi tersimpan. Pilih screenshot posisi lain dengan tema yang sama.');return;}
 const builtin=await builtinTemplates();if(serial!==importSerial||!$('reviewBoard')||$('imageOrientation').value!==orientation)return;const t=calibration?[...calibration.map(v=>({...v,calibrated:true})),...builtin]:builtin;d.review=Array(64);d.sourceOrientation=turn;d.previewOrientation=turn;for(let r=0;r<8;r++)for(let f=0;f<8;f++){const j=cvReviewIndex(r*8+f,turn);d.review[j]=classifyFeature(imageFeatures(d.canvas,d.crop,r,f),t);}d.selected=-1;d.paint='move';$('cvReviewConfirmed').checked=false;$('reviewTurn').value='';$('cvPracticeSide').value='0';$('imageReview').hidden=false;drawImageReview();const uncertain=d.review.filter(v=>v.uncertain).length;const kings=d.review.filter(v=>v.p==='K').length===1&&d.review.filter(v=>v.p==='k').length===1;imageInfo('Deteksi selesai: '+uncertain+' petak perlu diperiksa.'+(kings?'':' Jumlah raja tidak valid; koreksi sebelum impor.')+' Pilih giliran dan periksa seluruh papan.');$('imageReview').scrollIntoView({block:'nearest'});
 }catch(e){imageInfo('Deteksi gagal: '+e.message);}finally{if(btn.isConnected)btn.disabled=false;}};
rotateImportReview=function(){const d=importData;if(!d?.review)return;d.previewOrientation=-cvReviewSide();d.selected=-1;drawImageReview();};
drawImageReview=function(){
 const d=importData;if(!d?.review)return;
 const board=$('reviewBoard');board.textContent='';
 const verified=$('cvReviewConfirmed');if(verified)verified.checked=false;
 const orientation=cvReviewSide(),caption=$('cvReviewOrientation');
 if(caption)caption.textContent=orientation===1?'Preview: White at bottom':'Preview: Black at bottom';
 for(let visual=0;visual<64;visual++){
  const i=cvReviewIndex(visual,orientation),o=d.review[i],b=document.createElement('button');
  b.type='button';b.className='import-cell'+(o.uncertain?' uncertain':'')+(d.selected===i?' selected':'');
  b.style.background=((Math.floor(visual/8)+visual%8)%2===0?'#eeeed2':'#769656');
  const name=square(Math.floor(i/8)*16+i%8);
  b.dataset.square=name;b.setAttribute('aria-label',name+' '+o.p+(o.uncertain?' uncertain':''));
  if(o.uncertain)b.title='Periksa '+(o.alternatives?.join(' / ')||'kotak ambigu');
  renderChessPiece(b,o.p);
  b.onclick=()=>{if(d.paint==='move'){d.selected=i;}else{d.review[i]={p:d.paint,uncertain:false};d.selected=i;}drawImageReview();};
  board.appendChild(b);
 }
 const pal=$('reviewPalette');pal.textContent='';
 for(const p of ['.','move',...IMG_TYPES]){
  const b=document.createElement('button');b.type='button';b.className=d.paint===p?'active':'';
  if(p==='.')b.textContent='X';else if(p==='move')b.textContent='Select';else renderChessPiece(b,p);
  b.onclick=()=>{if(p!=='move'&&d.selected>=0){d.review[d.selected]={p,uncertain:false};d.paint='move';}else d.paint=p;drawImageReview();};pal.appendChild(b);
 }
};
const cvOldUseImagePosition=useImagePosition;
useImagePosition=function(){
 if(!editing||!importData?.review)return;
 if(!$('cvReviewConfirmed')?.checked||!$('reviewTurn')?.value){imageInfo('Konfirmasi semua petak dan pilih giliran sebelum impor.');return;}
 if(importData.review.some(v=>v.uncertain)){imageInfo('Koreksi semua petak oranye dengan memilih bidak yang benar atau X.');return;}
 const next=copyPosition(draft);next.b.fill('.');for(let i=0;i<64;i++)next.b[(i>>3)*16+(i&7)]=importData.review[i].p;
 next.t=Number($('reviewTurn').value);next.c=0;next.ep=-1;next.half=0;next.full=1;
 const error=validateDraft(next);if(error){imageInfo(error);return;}
 const player=Number($('cvPracticeSide').value);
 cvPendingPractice={player,previousOrientation:cvPendingPractice?.previousOrientation??boardOrientation};
 boardOrientation=player===0?cvReviewSide():player;
 cvOldUseImagePosition();
 writeHint('Posisi siap. Periksa Rules lalu Apply untuk '+(player===0?'review manual.':'latihan offline melawan engine.'));
};

/* Local, user-directed backup of calibration profiles, not game data. */
function cvValidateBackup(raw){
 const b=JSON.parse(raw);
 if(!b||b.format!=='cv-vision-backup-v1'||!Array.isArray(b.profiles)||b.profiles.length>4)throw Error('Format backup tidak valid.');
 const names=new Set();
 const numeric=(a,n,min,max)=>Array.isArray(a)&&a.length===n&&a.every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max);
 for(const v of b.profiles){
  if(typeof v.name!=='string'||!v.name.trim()||v.name.length>48||names.has(v.name)||!Array.isArray(v.templates)||v.templates.length!==32)throw Error('Profil tidak valid.');
  names.add(v.name);
  const counts={};for(const x of v.templates){
   const q=x.feature;if(typeof x.p!=='string'||x.p.length!==1||!IMG_TYPES.includes(x.p)||!q||q.v!==241||q.n!==40||q.occupancy!=='occupied'||!numeric(q.mask,1600,0,1)||!numeric(q.norm,576,0,1)||!numeric(q.rows,12,0,1)||!numeric(q.cols,12,0,1)||!numeric(q.tones,3,0,1)||!numeric(q.bg,3,0,255)||!Number.isInteger(q.count)||q.count<34||q.count>1600||!Number.isFinite(q.aspect)||q.aspect<=0||!Number.isFinite(q.fill)||q.fill<=0||q.fill>1||!Number.isFinite(q.w)||q.w<=0||q.w>1||!Number.isFinite(q.h)||q.h<=0||q.h>1)throw Error('Data template rusak atau tidak kompatibel.');
   counts[x.p]=(counts[x.p]||0)+1;
  }
  for(const c of IMG_TYPES){const k=c.toLowerCase(),expected=k==='p'?8:k==='k'||k==='q'?1:2;if(counts[c]!==expected)throw Error('Jumlah template bidak tidak lengkap.');}
 }
 return b;
}
function cvOpenCalibrationBackup(){
 showDialog('visionbackup','<h2>Backup / Restore Vision</h2><p>Backup lokal profil kalibrasi. Simpan teks di penyimpanan pribadi. Restore mengganti profil Vision yang ada, bukan data partai.</p><textarea id="cvBackupText" class="fen-field" spellcheck="false" rows="8"></textarea><p id="cvBackupStatus"></p><div class="modal-actions"><button onclick="cvCopyBackup()">Salin</button><button class="commit" onclick="cvRestoreBackup()">Restore</button></div><div class="modal-actions"><button onclick="closeDialog()">Tutup</button></div>');
 $('cvBackupText').value=JSON.stringify({format:'cv-vision-backup-v1',profiles:cvProfiles,active:cvProfiles.find(v=>v.templates===calibration)?.name||'',orientation:cvSavedOrientation()});
}
async function cvCopyBackup(){
 const box=$('cvBackupText');box.focus();box.select();
 try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(box.value);$('cvBackupStatus').textContent='Backup disalin.';return;}if(document.execCommand('copy')){$('cvBackupStatus').textContent='Backup disalin.';return;}}catch{}
 $('cvBackupStatus').textContent='Teks dipilih. Gunakan menu Salin Android.';
}
function cvRestoreBackup(){
 const status=$('cvBackupStatus');try{
 const raw=$('cvBackupText').value;if(raw.length>2000000)throw Error('Ukuran backup terlalu besar.');
 const b=cvValidateBackup(raw);if(!confirm('Ganti profil kalibrasi yang ada dengan backup ini?'))return;
 const active=b.profiles.find(v=>v.name===b.active);
 localStorage.setItem(cvProfileKey,JSON.stringify(b.profiles));localStorage.setItem('cv-image-active-v241',active?.name||'');
 cvProfiles=b.profiles;calibration=active?.templates||null;
 if(['1','-1'].includes(String(b.orientation)))cvSaveOrientation(Number(b.orientation));
 status.textContent='Restore berhasil: '+cvProfiles.length+' profil.';
 }catch(e){status.textContent='Restore gagal: '+e.message;}
}
