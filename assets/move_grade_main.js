'use strict';
let cvGradeEnabled=true;try{cvGradeEnabled=localStorage.getItem('cv-move-grade-enabled')!=='0';}catch{}
const cvMainGradeQueue=cvGradeQueue((entry,result)=>{if(!moveList.includes(entry))return;entry.grade=result;cvRenderMainGrade();if(typeof cvTacSync==='function')cvTacSync();persistGame();});
function cvGradeSettingsChanged(){cvGradeSave($('cvGradeDepth'),$('cvGradeTime'));if(typeof cvHintSync==='function')cvHintSync();}
function cvGradeToggleChanged(){cvGradeEnabled=$('cvGradeToggle').checked;try{localStorage.setItem('cv-move-grade-enabled',cvGradeEnabled?'1':'0');}catch{}if(!cvGradeEnabled){cvCancelGrades();persistGame();}cvRenderMainGrade();}
function cvOnCommittedMove(entry,before){if(!cvGradeEnabled)return;entry.grade={kind:'pending'};cvMainGradeQueue.add(entry,toFen(before),entry.uci);}
function cvCancelGrades(){cvMainGradeQueue.clear();for(const e of moveList)if(e.grade?.kind==='pending')e.grade={kind:'unrated',depth:0};}
function cvRenderMainGrade(){
 const panel=$('cvGradePanel'),board=$('board');if(!panel||!board)return;
 const toggle=$('cvGradeToggle');if(toggle)toggle.checked=cvGradeEnabled;cvGradeSetup($('cvGradeDepth'),$('cvGradeTime'));
 const latest=moveList[moveList.length-1],lastHuman=humanColor?moveList.slice().reverse().find(e=>e.t===humanColor):latest;
 cvGradeRender(panel,board,latest,cvGradeEnabled&&!editing?(lastHuman||latest):null,previousMove?square(previousMove[1]):null,cvOpenGradeHistory);
}
function cvOpenGradeHistory(){showDialog('movegrade','<h2>Analisis langkah</h2><p>Penilaian Stockfish 19 dari sisi pemain yang bergerak. Brilian adalah estimasi pengorbanan taktis, bukan label resmi Chess.com. Kesempatan terlewat ditampilkan terpisah dari kualitas langkah, dengan alternatif dan variasi Stockfish. Ketuk Lihat di papan untuk meninjau posisi sebelum langkah dimainkan.</p><div id="cvGradeHistoryBody"></div><div class="modal-actions"><button onclick="closeDialog()">Tutup</button></div>');$('cvGradeHistoryBody').appendChild(cvGradeHistory(moveList));}
