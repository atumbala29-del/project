'use strict';
function cvOpenExternalPractice(){
 closeOverlay();
 showDialog('externalpractice','<h2>Papan latihan pendamping</h2><p>Jalankan posisi saat ini pada aplikasi pendamping offline. Engine latihan akan memainkan sisi yang dipilih; Anda memainkan sisi lawan. Tidak mengontrol aplikasi pertandingan pihak ketiga.</p><label>Sisi engine <select id="cvExternalSide"><option value="1">Putih</option><option value="-1">Hitam</option></select></label><div class="modal-actions"><button onclick="closeDialog()">Batal</button><button class="commit" onclick="cvLaunchExternalPractice()">Mulai</button></div><p id="cvExternalStatus" role="status"></p>');
 $('cvExternalSide').value=String(humanColor===-1?-1:1);
}
function cvLaunchExternalPractice(){
 const side=Number($('cvExternalSide').value);
 const pos=editing?draft:game;
 const error=validateDraft(pos);
 if(error){$('cvExternalStatus').textContent=error;return;}
 const response=cvGradeNative('CV_OPEN_PRACTICE_BOARD',JSON.stringify({fen:toFen(pos),side}));
 if(response==='OK'){closeDialog();}else $('cvExternalStatus').textContent=response||'Aplikasi pendamping belum tersedia.';
}
