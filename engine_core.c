/*
 * Chess Vision Kestrel 2.2, original portable C chess engine.
 * Independent implementation. No Stockfish code, binaries or neural nets.
 * Standalone WebAssembly for offline Android WebView/desktop browsers.
 * Board 0x88, incremental Zobrist, PVS, null move, LMR, qsearch,
 * 2^20-entry bound-aware TT, tactical SEE, countermoves, and phase-sensitive pawn/king/endgame knowledge.
 */
#include <stdint.h>
#include <stddef.h>
#include "endgames/three_men.inc"
void *memset(void *p,int c,size_t n){volatile unsigned char *b=p;while(n--)*b++=(unsigned char)c;return p;}

__attribute__((import_module("env"),import_name("time_ms")))
extern double time_ms(void);
__attribute__((import_module("env"),import_name("progress")))
extern void progress(int depth,int score,int nodes,int move);

enum {P=1,N=2,B=3,R=4,Q=5,K=6};
enum {EP_FLAG=1,CASTLE_FLAG=2,DOUBLE_FLAG=4};
enum {EXACT=0,LOWER=1,UPPER=2};
#define M(f,t,p,flags) ((f)|((t)<<7)|((p)<<14)|((flags)<<17))
#define FROM(m) ((m)&127)
#define TO(m) (((m)>>7)&127)
#define PROM(m) (((m)>>14)&7)
#define FLAGS(m) (((m)>>17)&7)
#define ABS(x) ((x)<0?-(x):(x))
#define MIN(a,b) ((a)<(b)?(a):(b))
#define MAX(a,b) ((a)>(b)?(a):(b))
#define INF 32000
#define MATE 30000
#define MAXPLY 112
#define TT_SIZE (1<<20)
#define EVAL_SIZE (1<<17)

typedef struct {uint64_t key;int score;int move;short depth;unsigned char flag;unsigned char age;} TTEntry;
typedef struct {int move[256];int score[256];int count;} Movelist;
typedef struct {int captured,castle,ep,half,kingw,kingb;uint64_t hash,trail;} Undo;
static TTEntry tt[TT_SIZE];
typedef struct { uint64_t key; int score; } EvalEntry;
static EvalEntry evalTable[EVAL_SIZE];
static int board[128];
static int stm=1,castle=15,ep=-1,half=0,kingw=116,kingb=4;
static uint64_t hash=0,zpiece[12][128],zcastle[16],zep[8],zturn;
static uint64_t path[MAXPLY], prior[100];
/* Sum of reversible predecessor keys, including real game history. The TT
   uses it and the halfmove clock so that a different draw history cannot
   supply a cutoff for this search. */
static uint64_t trail;
static int majorPawns, knights, bishops[2];
static int pv[MAXPLY][MAXPLY], pvLength[MAXPLY], bestLine[MAXPLY], bestLineLength;
static int rankedMoves[256], rankedCount;
static int priorCount=0;
static int killers[MAXPLY][2],history[2][128][128],countermoves[2][128][128],lastmoves[MAXPLY];
static int age=1,stop=0,allnodes=0,seldepth=0;
static double deadline=0;
static int bestMove=0,bestScore=0,bestDepth=0,bestProof=0;
static int preferredBookMove, bestTable;
static int proofNodes=0,proofStopped=0;
static double proofDeadline=0;
static int vals[7]={0,100,330,345,525,1000,20000};
static int dirN[8]={-33,-31,-18,-14,14,18,31,33};
static int dirB[4]={-17,-15,15,17};
static int dirR[4]={-16,-1,1,16};
static int dirK[8]={-17,-16,-15,-1,1,15,16,17};
static uint64_t seed=0xD19AE673FC044A29ULL;
static uint64_t rnd64(){seed^=seed>>12;seed^=seed<<25;seed^=seed>>27;return seed*2685821657736338717ULL;}
static int ison(int i){return !(i&0x88)&&i>=0&&i<128;}
static int pcindex(int p){return p>0?p-1:6-p-1;}
static void hashx(int p,int i){if(p)hash^=zpiece[pcindex(p)][i];}
static int attacksOn(const int *board,int sq,int by){
  int n=sq+16*by;
  if(ison(n-1)&&board[n-1]==by*P)return 1;
  if(ison(n+1)&&board[n+1]==by*P)return 1;
  for(int j=0;j<8;j++){int t=sq+dirN[j];if(ison(t)&&board[t]==by*N)return 1;}
  for(int j=0;j<8;j++){int t=sq+dirK[j];if(ison(t)&&board[t]==by*K)return 1;}
  for(int j=0;j<4;j++){
    int t=sq+dirB[j];while(ison(t)) {int x=board[t];if(x){if(x==by*B||x==by*Q)return 1;break;}t+=dirB[j];}
    t=sq+dirR[j];while(ison(t)){int x=board[t];if(x){if(x==by*R||x==by*Q)return 1;break;}t+=dirR[j];}
  }
  return 0;
}
static int attacks(int sq,int by){return attacksOn(board,sq,by);}
static int incheck(){return attacks(stm==1?kingw:kingb,-stm);}

/* An unusable en passant right changes neither legal moves nor repetition
   identity. Try at most two captures, including discovered checks on the king. */
static int legalEp(int square){
 if(!ison(square) || (square>>4)!=(stm==1?2:5) || board[square])return -1;
 int victim=square+16*stm,king=stm==1?kingw:kingb;
 if(board[victim]!=-stm*P)return -1;
 for(int d=-1;d<=1;d+=2){
  int from=victim+d;
  if(!ison(from)||board[from]!=stm*P)continue;
  board[from]=board[victim]=0;board[square]=stm*P;
  int safe=!attacks(king,-stm);
  board[square]=0;board[victim]=-stm*P;board[from]=stm*P;
  if(safe)return square;
 }
 return -1;
}
static void countPiece(int piece,int square,int delta){
 switch(ABS(piece)){
  case P: case R: case Q: majorPawns+=delta;break;
  case N: knights+=delta;break;
  case B: bishops[((square>>4)+(square&7))&1]+=delta;break;
 }
}
static int deadMaterial(void){
 if(majorPawns)return 0;
 return knights ? knights+bishops[0]+bishops[1]<=1 : !bishops[0]||!bishops[1];
}
static void add(Movelist *l,int f,int t,int promotion,int flags,int captures){
 if(l->count>=256)return;
 if(captures && !board[t] && !(flags&EP_FLAG)&&!promotion)return;
 int m=M(f,t,promotion,flags);
 l->move[l->count]=m;l->score[l->count]=0;l->count++;
}
static void pawnmove(Movelist*l,int f,int t,int flags,int captures){
 if((t>>4)==0||(t>>4)==7){add(l,f,t,Q,flags,captures);add(l,f,t,N,flags,captures);add(l,f,t,R,flags,captures);add(l,f,t,B,flags,captures);}
 else add(l,f,t,0,flags,captures);
}
static void generate(Movelist*l,int captures){
 l->count=0;
 for(int f=0;f<128;f++) {if(f&0x88){f+=7;continue;}int p=board[f];if(p*stm<=0)continue;int typ=ABS(p);
  if(typ==P){int t=f-16*stm;
    if(ison(t)&&!board[t]){if(!captures || (t>>4)==0 || (t>>4)==7){pawnmove(l,f,t,0,captures);if(!captures&&(f>>4)==(stm==1?6:1)&&!board[t-16*stm])add(l,f,t-16*stm,0,DOUBLE_FLAG,0);}}
    for(int d=-1;d<=1;d+=2){t=f-16*stm+d;if(!ison(t))continue;if(board[t]*stm<0&&ABS(board[t])!=K)pawnmove(l,f,t,0,captures);else if(t==ep && board[t]==0 && board[t+16*stm]==-stm*P)pawnmove(l,f,t,EP_FLAG,captures);}
    continue;
  }
  if(typ==N||typ==K){int*n=typ==N?dirN:dirK;for(int j=0;j<8;j++){int t=f+n[j];if(ison(t)&&board[t]*stm<=0&&ABS(board[t])!=K)add(l,f,t,0,0,captures);} }
  else {int *dirs=typ==B?dirB:typ==R?dirR:dirK;int nd=typ==Q?8:4;
    for(int j=0;j<nd;j++){int d=dirs[j];for(int t=f+d;ison(t);t+=d){if(board[t]*stm>0)break;if(ABS(board[t])==K)break;add(l,f,t,0,0,captures);if(board[t])break;}}}
  if(typ==K&&!captures){int home=stm==1?116:4;
    if(f==home&&!incheck()){
      if((castle&(stm==1?1:4)) && board[f+3]==stm*R && !board[f+1]&&!board[f+2]&&!attacks(f+1,-stm)&&!attacks(f+2,-stm))add(l,f,f+2,0,CASTLE_FLAG,0);
      if((castle&(stm==1?2:8)) && board[f-4]==stm*R && !board[f-1]&&!board[f-2]&&!board[f-3]&&!attacks(f-1,-stm)&&!attacks(f-2,-stm))add(l,f,f-2,0,CASTLE_FLAG,0);
    }
  }
 }
}
static void undo(int m,Undo*u){
 int f=FROM(m),t=TO(m),flags=FLAGS(m);
 stm=-stm;
 int p=board[t];if(PROM(m))p=stm*P;
 board[f]=p;board[t]=u->captured;
 if(flags&EP_FLAG){board[t+16*stm]=-stm*P;board[t]=0;}
 if(flags&CASTLE_FLAG){int rf=t>f?f+3:f-4,rt=t>f?f+1:f-1;board[rf]=board[rt];board[rt]=0;}
 if(u->captured)countPiece(u->captured,t,1);
 if(flags&EP_FLAG)majorPawns++;
 if(PROM(m)){countPiece(PROM(m),t,-1);majorPawns++;}
 castle=u->castle;ep=u->ep;half=u->half;kingw=u->kingw;kingb=u->kingb;hash=u->hash;trail=u->trail;
}
static int make(int m,Undo*u){
 int f=FROM(m),t=TO(m),pr=PROM(m),flags=FLAGS(m),p=board[f],cap=board[t];
 u->captured=cap;u->castle=castle;u->ep=ep;u->half=half;u->kingw=kingw;u->kingb=kingb;u->hash=hash;u->trail=trail;
 if(cap)countPiece(cap,t,-1);
 if(flags&EP_FLAG)majorPawns--;
 if(pr){majorPawns--;countPiece(pr,t,1);}
 hash^=zcastle[castle];if(ep!=-1)hash^=zep[ep&7];
 hashx(p,f);hashx(cap,t);board[f]=0;board[t]=pr?stm*pr:p;hashx(board[t],t);
 if(flags&EP_FLAG){int c=t+16*stm;hashx(board[c],c);board[c]=0;}
 if(flags&CASTLE_FLAG){int rf=t>f?f+3:f-4,rt=t>f?f+1:f-1;hashx(board[rf],rf);board[rt]=board[rf];board[rf]=0;hashx(board[rt],rt);}
 if(ABS(p)==K){if(stm==1){castle&=~3;kingw=t;}else {castle&=~12;kingb=t;}}
 if(f==119||t==119)castle&=~1;if(f==112||t==112)castle&=~2;
 if(f==7||t==7)castle&=~4;if(f==0||t==0)castle&=~8;
 ep=(flags&DOUBLE_FLAG)?(f+t)/2:-1;
 half=(ABS(p)==P||cap||(flags&EP_FLAG))?0:half+1;
 trail=half?trail+u->hash:0;
 hash^=zcastle[castle];stm=-stm;hash^=zturn;
 if(ep!=-1){ep=legalEp(ep);if(ep!=-1)hash^=zep[ep&7];}
 if(attacks(stm==-1?kingw:kingb,stm)){undo(m,u);return 0;}
 return 1;
}
static void makenull(Undo*u){u->ep=ep;u->half=half;u->hash=hash;u->trail=trail;if(ep!=-1)hash^=zep[ep&7];ep=-1;half=0;trail=0;stm=-stm;hash^=zturn;}
static void undonull(Undo*u){stm=-stm;ep=u->ep;half=u->half;hash=u->hash;trail=u->trail;}
static int haveNonPawns(){for(int i=0;i<128;i++){if(i&0x88){i+=7;continue;}int p=board[i]*stm;if(p>=N&&p<=Q)return 1;}return 0;}
/* Exact three-man endings. Distances are to a winning zeroing move or mate.
   The tables use a1=0, with the stronger side playing toward rank eight. */
#define ENDGAME_WIN 12000
#define NO_ENDGAME 32001
static int otherPieces(void){return majorPawns+knights+bishops[0]+bishops[1];}
static int canonicalSquare(int square,int color){
 return ((7-(square>>4))*8+(square&7))^(color<0?56:0);
}
static int endgameScore(int ply){
 if(majorPawns!=1 || knights || bishops[0] || bishops[1] || castle)return NO_ENDGAME;
 int square=0;
 while(square<128){
  if(square&0x88){square+=8;continue;}
  if(board[square] && ABS(board[square])!=K)break;
  square++;
 }
 if(square==128)return NO_ENDGAME;
 int color=board[square]>0?1:-1,type=ABS(board[square]);
 int man=canonicalSquare(square,color), king=canonicalSquare(color>0?kingw:kingb,color);
 int defender=canonicalSquare(color>0?kingb:kingw,color);
 if((man&7)>3){man^=7;king^=7;defender^=7;}
 int rank=(man>>3)-(type==P);
 if(rank<0 || (type==P && rank>5))return NO_ENDGAME;
 int slot=rank*4+(man&7),weakTurn=stm!=color;
 int id=((slot*64+king)*64+defender)*2+weakTurn;
 const unsigned char *table=type==P?kpkTable:type==R?krkTable:kqkTable;
 int encoded=table[id];
 if(encoded==1)return -MATE+ply;
 if(!encoded || half+encoded-1>100)return 0;
 return (weakTurn?-1:1)*(ENDGAME_WIN-(encoded-1));
}
static int kd(int a,int b){return ABS((a>>4)-(b>>4))+ABS((a&7)-(b&7));}

/* Original tapered handcrafted evaluator: development, piece mobility, pawn structure,
 * safe king shelter, passed pawn races and endgame activity. No external engine data. */
/* Pseudo-attack map, used only for positional evaluation. */
static void markAttack(unsigned char a[2][128],unsigned char low[2][128],int c,int x,int typ){
 if(!ison(x))return; a[c][x]++; if(!low[c][x]||typ<low[c][x])low[c][x]=typ;
}
static int evaluate(){
 EvalEntry *cached=&evalTable[hash&(EVAL_SIZE-1)];
 if(cached->key==hash)return cached->score;
 int mg=0,eg=0,phase=0,pawns[2][8]={{0}},bishopColors[2]={0},locked[2][2]={{0}};
 unsigned char attack[2][128]={{0}},least[2][128]={{0}};
 int count[2][7]={{0}},frontMin[2][8],frontMax[2][8],kingSq[2]={kingw,kingb};
 
 for(int c=0;c<2;c++)for(int f=0;f<8;f++){frontMin[c][f]=8;frontMax[c][f]=-1;}
 for(int i=0;i<128;i++){if(i&0x88){i+=7;continue;}int p=board[i];if(!p)continue;
  int s=p>0?1:-1,c=p>0?0:1,t=ABS(p),row=i>>4,rank=s==1?7-row:row,col=i&7;
  count[c][t]++;
  if(t==B)bishopColors[c]|=1<<((row+col)&1);
  if(t==P && col>=2 && col<=5 && ison(i-16*s) && board[i-16*s]==-s*P)
   locked[c][(row+col)&1]++;
  if(t==P){markAttack(attack,least,c,i-16*s-1,t);markAttack(attack,least,c,i-16*s+1,t);}
  else {int *dirs=t==N?dirN:t==B?dirB:t==R?dirR:dirK;int n=(t==B||t==R)?4:8;
    for(int d=0;d<n;d++)for(int x=i+dirs[d];ison(x);x+=dirs[d]){markAttack(attack,least,c,x,t);if(t==N||t==K||board[x])break;}}
  int center=7-(ABS(7-2*col)+ABS(7-2*row))/2;
  int base=vals[t],a=0,b=0;
  if(t==P){pawns[c][col]++;frontMin[c][col]=MIN(frontMin[c][col],row);frontMax[c][col]=MAX(frontMax[c][col],row);a=rank*6+center*3;b=rank*11+center*2;}
  if(t==N){a=center*12-(rank==0?15:0);b=center*9;phase+=1;}
  if(t==B){a=center*7+rank*2;b=center*6;phase+=1;}
  if(t==R){a=rank*2+(rank==6?22:0);b=rank*4;phase+=2;}
  if(t==Q){a=center*2;b=center*4;phase+=4;}
  if(t==K){a=-center*12+(rank==0?22:0);b=center*13;}
  mg+=s*(base+a);eg+=s*(base+b);
 }
 if(!count[0][P]&&!count[1][P]&&!count[0][R]&&!count[1][R]&&!count[0][Q]&&!count[1][Q] &&
    count[0][N]+count[1][N]+count[0][B]+count[1][B]<=1)return 0;
 for(int c=0;c<2;c++){
  int s=c==0?1:-1,enemy=1-c;
  if(bishopColors[c]==3){
   int open=16-count[0][P]-count[1][P];
   mg+=s*(30+2*open);eg+=s*(38+2*open);
  }
  int home=c==0?112:0;
  if(count[c][Q] && board[home+3]!=s*Q){
   int undeveloped=(board[home+1]==s*N)+(board[home+6]==s*N)+
                   (board[home+2]==s*B)+(board[home+5]==s*B);
   if(undeveloped>=2)mg-=s*(undeveloped-1)*13;
  }
  for(int f=0;f<8;f++){
   if(pawns[c][f]>1){mg-=s*19*(pawns[c][f]-1);eg-=s*26*(pawns[c][f]-1);}
   if(pawns[c][f]&&!((f>0)?pawns[c][f-1]:0)&&!((f<7)?pawns[c][f+1]:0)) {mg-=s*17;eg-=s*19;}
   /* Pawn islands can be defended only with piece resources. */
   if(pawns[c][f] && (f==0 || !pawns[c][f-1])){mg-=s*4;eg-=s*6;}
  }
  /* Exposed king files and pawn shelter become critical while queens are present. */
  int k=kingSq[c],kf=k&7,shelter=0,exposed=0;
  for(int f=MAX(0,kf-1);f<=MIN(7,kf+1);f++){
   if(!pawns[c][f])exposed+=1;
   int near=0;
   for(int ahead=1;ahead<=2;ahead++){
    int sq=k+(c==0?-16:16)*ahead+(f-kf);
    if(ison(sq)&&board[sq]==s*P){near=(ahead==1?16:9);break;}
   }
   shelter+=near;
  }
  if(count[enemy][Q]>0 || count[enemy][R]>=2){
    mg+=s*(shelter-15*exposed);
    /* Penalize an unsafe king ring, without treating every pseudo-attack as mate. */
    int ringAttacks=0;
    for(int d=0;d<8;d++){int x=k+dirK[d];if(ison(x)&&attack[enemy][x])ringAttacks++;}
    int pressure=(count[enemy][Q]>0?5:2)+(count[enemy][R]>0?2:0);
    mg-=s*MIN(65,ringAttacks*pressure);
    int coordination=0, holes=0;
    for(int d=0;d<8;d++){int x=k+dirK[d];if(!ison(x))continue;
      if(attack[enemy][x]>1)coordination+=MIN(3,attack[enemy][x]-1);
      if(attack[enemy][x] && !attack[c][x])holes++;}
    mg-=s*MIN(52,coordination*5+holes*6);
  }
  if(!count[c][Q]&&!count[enemy][Q])eg+=s*(7-ABS(3-kf))*4;
 }
 for(int i=0;i<128;i++){if(i&0x88){i+=7;continue;}int p=board[i];if(!p)continue;
  int c=p>0?0:1,enemy=1-c,s=c==0?1:-1,t=ABS(p),f=i&7,r=i>>4,adv=c==0?7-r:r;
  if(t!=K && attack[enemy][i]){
    int cheaper=least[enemy][i] && least[enemy][i]<t;
    int risk=(!attack[c][i]? (t==P?6:20) : cheaper ? (t==Q?17:10):0);
    mg-=s*risk;eg-=s*(risk/2);
  }
  if(t==B){
    int obstruction=locked[c][(r+f)&1];
    mg-=s*9*obstruction;eg-=s*6*obstruction;
  }
  if(t==R){
    if(!pawns[c][f]){mg+=s*(pawns[enemy][f]?17:32);eg+=s*(pawns[enemy][f]?14:24);}
    if((c==0&&r==1)||(c==1&&r==6)){mg+=s*14;eg+=s*26;}
  }
  if(t==P){
    int passed=1;
    for(int ff=MAX(0,f-1);ff<=MIN(7,f+1);ff++){
     if(c==0){if(frontMin[enemy][ff]<r)passed=0;}
     else {if(frontMax[enemy][ff]>r)passed=0;}
    }
    int connected=0;
    for(int d=-1;d<=1;d+=2){
     int peer=i+d,base=i+16*s+d;
     if((ison(peer)&&board[peer]==s*P)||(ison(base)&&board[base]==s*P))connected=1;
    }
    if(!passed && !connected && adv>=1 && adv<=4){
      int stop=i-16*s;
      int adjacent=0,support=0;
      for(int ff=MAX(0,f-1);ff<=MIN(7,f+1);ff++)if(ff!=f&&pawns[c][ff]){
       adjacent=1;
       if(c==0?frontMax[c][ff]>=r:frontMin[c][ff]<=r)support=1;
      }
      if(adjacent&&!support&&ison(stop)&&least[enemy][stop]==P){
       int openFile=pawns[enemy][f]==0;
       mg-=s*(10+openFile*10);eg-=s*(9+openFile*6);
      }
    }
    if(passed){
      /* A rook has influence from behind only if its ray reaches the pawn. */
      for(int rear=i+16*s;ison(rear);rear+=16*s)if(board[rear]){
       if(ABS(board[rear])==R){
        int bonus=6+3*adv, rookSide=board[rear]>0?1:-1;
        mg+=rookSide*(bonus/2);eg+=rookSide*bonus;
       }
       break;
      }
      int front=i-16*s;
      int mgPass=adv*adv*2+adv*2,egPass=adv*adv*5+adv*3;
      if(ison(front) && (board[front] || (attack[enemy][front]&&!attack[c][front]))){
       mgPass/=2;egPass/=2;
      }
      if(attack[enemy][i]&&!attack[c][i]){mgPass/=2;egPass/=2;}
      mg+=s*mgPass;eg+=s*egPass;
      if(connected){mg+=s*(adv+4);eg+=s*(adv*3+5);}
    }
    if(connected){mg+=s*5;eg+=s*6;}
    /* Pawn chains: actual pawn defenders (not simply adjacent files).
       Prefer a robust base to a pawn on an isolated file. */
    int protectedPawn=0;
    for(int d=-1;d<=1;d+=2){int from=i+16*s+d;if(ison(from)&&board[from]==s*P)protectedPawn++;}
    if(protectedPawn){mg+=s*(6+3*MIN(2,protectedPawn));eg+=s*(9+3*MIN(2,protectedPawn));}
    /* Free passed pawns gain urgency in the endgame, particularly when
       their king escorts them and the opponent's king is distant. */
    if(passed&&adv>=3){
      int front=i-16*s;
      if(ison(front)&&!board[front]){
       int ownDist=kd(i,kingSq[c]),enemyDist=kd(i,kingSq[enemy]);
       int lead=MAX(-7,MIN(7,enemyDist-ownDist));
       eg+=s*lead*(adv>=5?7:3);
      }
    }
  }
  if(t==N||t==B||t==R||t==Q){
    int mobility=0;
    if(t==N){for(int k=0;k<8;k++){int x=i+dirN[k];if(ison(x)&&board[x]*s<=0&&least[enemy][x]!=P)mobility++;}}
    else {
      int*dirs=t==B?dirB:t==R?dirR:dirK,n=t==Q?8:4;
      for(int k=0;k<n;k++)for(int x=i+dirs[k];ison(x);x+=dirs[k]){
       if(board[x]*s>0)break;if(least[enemy][x]!=P)mobility++;if(board[x])break;
      }
    }
    int baseline=t==N?4:t==B?6:t==R?7:13;
    int bonus=t==N?6:t==B?5:t==R?2:1;
    mg+=s*(mobility-baseline)*bonus;eg+=s*(mobility-baseline)*(bonus>2?bonus-1:bonus);
    if((t==N||t==B)&&adv==0){mg-=s*12;}
    /* Cheap forcing threats: lower-valued pawn/knight attacks on heavy
       pieces. Full ray tracing on every evaluated node was too costly at
       short mobile time controls, and is handled by search instead. */
    if(t==R||t==Q){
      int pawnThreat=0,knightThreat=0;
      for(int d=-1;d<=1;d+=2){int x=i-16*s+d;if(ison(x)&&board[x]==-s*P)pawnThreat=1;}
      if(!pawnThreat)for(int d=0;d<8;d++){int x=i+dirN[d];if(ison(x)&&board[x]==-s*N){knightThreat=1;break;}}
      if(pawnThreat||knightThreat){mg-=s*(t==Q?35:18);eg-=s*(t==Q?20:10);}
    }
    /* A knight outpost is not truly stable when enemy pawns on adjacent
       files can advance to dislodge it. */
    if(t==N&&adv>=3&&adv<=5){
      int supported=0;for(int d=-1;d<=1;d+=2){int from=i+16*s+d;if(ison(from)&&board[from]==s*P)supported=1;}
      if(supported){
        int challenge=0;
        for(int d=-1;d<=1;d+=2){
         int ff=f+d;if(ff<0||ff>7)continue;
         if(c==0 && frontMin[enemy][ff]<r)challenge=1;
         if(c==1 && frontMax[enemy][ff]>r)challenge=1;
        }
        mg+=s*(challenge?4:33);eg+=s*(challenge?2:21);
      }
    }
    /* Tactical stability: an immediately pawn-attacked piece is vulnerable. */
    if(t!=P){
      int pawnThreat=0;
      for(int d=-1;d<=1;d+=2){int from=i-16*s+d;if(ison(from)&&board[from]==-s*P)pawnThreat=1;}
      if(pawnThreat){int defensive=0;
        for(int d=-1;d<=1;d+=2){int from=i+16*s+d;if(ison(from)&&board[from]==s*P)defensive=1;}
        int risk=t==N?18:t==B?18:t==R?25:36;
        mg-=s*(defensive?risk/3:risk);eg-=s*(defensive?risk/4:risk);
      }
    }
  }
 }
 /* Convert clear material advantages in nearly pawnless endings: bring
    the winning king forward and restrict the opponent king. Avoid doing
    this in middlegames, where king safety dominates. */
 for(int c=0;c<2;c++){
  int enemy=1-c,s=c==0?1:-1;
  int own=count[c][Q]*vals[Q]+count[c][R]*vals[R]+count[c][B]*vals[B]+count[c][N]*vals[N]+count[c][P]*vals[P];
  int opp=count[enemy][Q]*vals[Q]+count[enemy][R]*vals[R]+count[enemy][B]*vals[B]+count[enemy][N]*vals[N]+count[enemy][P]*vals[P];
  if(own-opp>=450 && count[enemy][P]<=2 && phase<=9){
   int ek=kingSq[enemy],edge=MIN(MIN(ek&7,7-(ek&7)),MIN(ek>>4,7-(ek>>4)));
   eg+=s*((3-edge)*10+(14-kd(kingSq[c],ek))*4);
  }
 }
 if(phase>24)phase=24;
 int score=((mg*phase+eg*(24-phase))/24)*stm+9; /* side-to-move tempo */
 cached->key=hash;cached->score=score;
 return score;
}
static int ttScore(int s,int ply){return s>MATE-150?s-ply:s< -MATE+150?s+ply:s;}
static int putScore(int s,int ply){return s>MATE-150?s+ply:s< -MATE+150?s-ply:s;}
static int see(int m);
static int haslegal(void);
/* path excludes the current node. Prior and search ancestors contribute to
   the same count, bounded by the last pawn move or capture. */
static int previousMatches(int ply){
 int count=0,first=MAX(0,ply-half);
 for(int i=ply-2;i>=first;i-=2)if(path[i]==hash)count++;
 int limit=MIN(priorCount,MAX(0,half-ply));
 for(int i=priorCount-limit;i<priorCount;i++)if(prior[i]==hash)count++;
 return count;
}
static int drawAt(int ply){
 return half>=100 || deadMaterial() || (half>=4 && previousMatches(ply)>=2);
}
static void recordLine(int ply,int move){
 pv[ply][0]=move;
 int count=MIN(pvLength[ply+1],MAXPLY-ply-1);
 for(int i=0;i<count;i++)pv[ply][i+1]=pv[ply+1][i];
 pvLength[ply]=count+1;
}
static int qsearch(int alpha,int beta,int ply,int qply){
 pvLength[ply]=0;
 allnodes++;if((allnodes&255)==0&&time_ms()>=deadline)stop=1;if(stop)return 0;
 if(ply>seldepth)seldepth=ply;if(ply>=MAXPLY-1)return evaluate();
 int ch=incheck();
 if(drawAt(ply))return ch&&!haslegal()?-MATE+ply:0;
 int table=endgameScore(ply);
 if(table!=NO_ENDGAME)return table;
 if(!ch && !haslegal())return 0;
 int stand=evaluate();
 // The first reply to a forcing exchange can be an intermediate check.
 int quietChecks=!ch && qply<=1 && beta-alpha>1;
 if(!ch){if(stand>=beta)return stand;if(stand>alpha)alpha=stand;}
 if(ply>=MAXPLY-12)return ch?stand:alpha;
 Movelist ml;generate(&ml,!(ch||quietChecks));int legalmoves=0;
 for(int z=0;z<ml.count;z++){
  int m=ml.move[z],victim=FLAGS(m)&EP_FLAG?P:ABS(board[TO(m)]),attacker=ABS(board[FROM(m)]);
  ml.score[z]=(victim?2000+vals[victim]*12-vals[attacker]:0)+(PROM(m)?vals[PROM(m)]*10:0);
  if(victim && vals[attacker]>vals[victim] && see(m)<0)ml.score[z]-=15000;
 }
 for(int i=0;i<ml.count;i++){int top=i;for(int j=i+1;j<ml.count;j++)if(ml.score[j]>ml.score[top])top=j;
 int t=ml.move[i];ml.move[i]=ml.move[top];ml.move[top]=t;t=ml.score[i];ml.score[i]=ml.score[top];ml.score[top]=t;
 int m=ml.move[i];
 int victim=board[TO(m)];
 int deltaPrune=otherPieces()>7 && !ch && !PROM(m) && !(FLAGS(m)&EP_FLAG) && victim && stand+vals[ABS(victim)]+190<alpha;
 /* SEE prevents a quiet-leaf search from chasing obviously losing captures. */
 /* Quiescence must still examine sacrifices that lead to forcing tactics. */
 int quiet=!victim&&!PROM(m)&&!(FLAGS(m)&EP_FLAG);
 Undo u;if(!make(m,&u))continue;if(!ch && (deltaPrune||quiet) && !incheck()){undo(m,&u);continue;}
 legalmoves++;path[ply+1]=hash;int v=-qsearch(-beta,-alpha,ply+1,qply+1);undo(m,&u);if(stop)return 0;
 if(v>alpha){recordLine(ply,m);if(v>=beta)return v;alpha=v;}
 }
 if(ch&&!legalmoves)return -MATE+ply;
 return alpha;
}
/* Pure handcrafted static exchange evaluation. Capture trees are analyzed without
 * a full recursive game search; useful for avoiding expensive losing captures. */
static int exchangeLegal(int *b,int from,int to,int side){
 int captured=b[to],piece=b[from],king=side==1?kingw:kingb;
 b[to]=piece;b[from]=0;
 int safe=!attacksOn(b,ABS(piece)==K?to:king,-side);
 b[from]=piece;b[to]=captured;
 return safe;
}
static int leastAttacker(int *b,int target,int side){
 for(int d=-1;d<=1;d+=2){
  int from=target+16*side+d;
  if(ison(from)&&b[from]==side*P&&exchangeLegal(b,from,target,side))return from;
 }
 for(int i=0;i<8;i++){
  int from=target+dirN[i];
  if(ison(from)&&b[from]==side*N&&exchangeLegal(b,from,target,side))return from;
 }
 int cheapest=K+1,best=-1;
 for(int i=0;i<8;i++){
  int d=dirK[i],from=target+d;
  while(ison(from)&&!b[from])from+=d;
  if(!ison(from))continue;
  int piece=b[from]*side,diagonal=(ABS(d)==15||ABS(d)==17);
  if(piece<=0||piece>=cheapest)continue;
  if(piece!=Q && piece!=(diagonal?B:R) && !(piece==K && from==target+d))continue;
  if(exchangeLegal(b,from,target,side)){cheapest=piece;best=from;}
 }
 return best;
}
static int see(int m){
 int f=FROM(m),t=TO(m),flags=FLAGS(m),promotion=PROM(m),side=stm;
 int gain[32],b[128],victim=board[t],onSquare=promotion?promotion:ABS(board[f]);
 if(flags&EP_FLAG)victim=-stm*P;
 if(!victim&&!promotion)return 0;
 for(int i=0;i<128;i++)b[i]=board[i];
 gain[0]=vals[ABS(victim)]+(promotion?vals[promotion]-vals[P]:0);
 b[t]=stm*onSquare;b[f]=0;
 if(flags&EP_FLAG)b[t+16*stm]=0;
 int depth=0;side=-side;
 while(depth<28){
  int attacker=leastAttacker(b,t,side);
  if(attacker<0)break;
  depth++;
  gain[depth]=vals[onSquare]-gain[depth-1];
  onSquare=ABS(b[attacker]);
  if(onSquare==P&&((t>>4)==0||(t>>4)==7)){gain[depth]+=vals[Q]-vals[P];onSquare=Q;}
  b[t]=side*onSquare;b[attacker]=0;side=-side;
  if(onSquare==K)break;
 }
 while(depth>0){depth--;gain[depth]=-MAX(-gain[depth],gain[depth+1]);}
 return gain[0];
}
__attribute__((export_name("clear_history"))) void clear_history(){priorCount=0;}
__attribute__((export_name("add_history"))) void add_history(){
 if(priorCount==100){for(int i=1;i<100;i++)prior[i-1]=prior[i];priorCount--;}
 prior[priorCount++]=hash;
}
static int moveorder(int m,int tmove,int ply){
 if(m==tmove)return 2000000;
 int cap=board[TO(m)];if(FLAGS(m)&EP_FLAG)cap=P;
 if(PROM(m))return 1300000+vals[PROM(m)]*10;
 if(cap){
   int exchange=vals[ABS(cap)]>=vals[ABS(board[FROM(m)])]?0:see(m);
   if(exchange < 0)return 600000+MAX(-500,exchange)*8;
   return 1000000+vals[ABS(cap)]*20-vals[ABS(board[FROM(m)])]*2;
 }
 if(m==killers[ply][0])return 900000;
 if(m==killers[ply][1])return 880000;
 if(ply>0&&lastmoves[ply] && m==countermoves[stm==1?0:1][FROM(lastmoves[ply])][TO(lastmoves[ply])])return 860000;
 return history[stm==1?0:1][FROM(m)][TO(m)];
}
static int threatensHeavy(int move,int type,int mover){
 int from=TO(move);
 if(type==P){
  for(int d=-1;d<=1;d+=2){int sq=from-16*mover+d;
   if(ison(sq)&&(board[sq]==-mover*R||board[sq]==-mover*Q))return 1;}
 }else if(type==N){
  for(int i=0;i<8;i++){int sq=from+dirN[i];
   if(ison(sq)&&(board[sq]==-mover*R||board[sq]==-mover*Q))return 1;}
 }else if(type==B || type==R){
  const int *dirs=type==B?dirB:dirR;
  for(int i=0;i<4;i++){int sq=from+dirs[i];while(ison(sq)&&!board[sq])sq+=dirs[i];
   if(ison(sq)&&(board[sq]==-mover*Q || (type==B && board[sq]==-mover*R)))return 1;}
 }
 return 0;
}
static int search(int depth,int alpha,int beta,int ply,int nullallowed){
 pvLength[ply]=0;
 allnodes++;if((allnodes&255)==0&&time_ms()>=deadline)stop=1;if(stop)return 0;
 if(ply>seldepth)seldepth=ply;
 if(ply>=MAXPLY-1)return evaluate();
 if(depth<=0)return qsearch(alpha,beta,ply,0);
 int ch=incheck();
 if(drawAt(ply))return ch&&!haslegal()?-MATE+ply:0;
 int table=endgameScore(ply);
 if(table!=NO_ENDGAME)return table;
 if(ch&&depth<MAXPLY-7)depth++;
 /* Mate-distance pruning: discard mathematically impossible score windows. */
 alpha=MAX(alpha,-MATE+ply);beta=MIN(beta,MATE-ply-1);
 if(alpha>=beta)return alpha;
 int pvNode=(beta-alpha)>1;
 int staticEval=-INF;
 if(!ch && !pvNode && depth<=3){
   staticEval=evaluate();
   /* Conservative reverse-futility pruning outside king-check lines. */
   if(otherPieces()>7 && ABS(beta)<ENDGAME_WIN-100 && staticEval-175*depth>=beta && haveNonPawns() && haslegal())return staticEval;
 }
 int oldAlpha=alpha, tmove=0;
 uint64_t key=hash^(trail<<17|trail>>47)^((uint64_t)half*0x9e3779b97f4a7c15ULL);
 TTEntry *e=&tt[key&(TT_SIZE-1)];
 if(e->key==key){
  tmove=e->move;
  if(!pvNode&&e->depth>=depth){
   int s=ttScore(e->score,ply);
   if(e->flag==EXACT||(e->flag==LOWER&&s>=beta)||(e->flag==UPPER&&s<=alpha))return s;
  }
 }
 if(!ch&&!pvNode&&nullallowed&&depth>=3&&otherPieces()>7&&half+depth<98&&ABS(beta)<ENDGAME_WIN-100&&haveNonPawns()&&evaluate()>=beta+30&&haslegal()){Undo u;makenull(&u);path[ply+1]=hash;int r=2+depth/4;int v=-search(depth-1-r,-beta,-beta+1,ply+1,0);undonull(&u);if(stop)return 0;if(v>=beta&&v<MATE-150)return v;}
 Movelist ml;generate(&ml,0);
 for(int j=0;j<ml.count;j++)ml.score[j]=moveorder(ml.move[j],tmove,ply);
 int best=-INF,bmove=0,legalmoves=0;
 for(int j=0;j<ml.count;j++){
  int top=j;for(int k=j+1;k<ml.count;k++)if(ml.score[k]>ml.score[top])top=k;
  int tmp=ml.move[j];ml.move[j]=ml.move[top];ml.move[top]=tmp;tmp=ml.score[j];ml.score[j]=ml.score[top];ml.score[top]=tmp;
  int m=ml.move[j],quiet=!board[TO(m)]&&!PROM(m)&&!(FLAGS(m)&EP_FLAG);
  int piece=ABS(board[FROM(m)]);
  int attackedHeavy=quiet && piece>=R && piece<=Q && attacks(FROM(m),-stm);
  int advancedPawn=piece==P && (stm==1?(TO(m)>>4)<=2:(TO(m)>>4)>=5);
  Undo u;if(!make(m,&u))continue;legalmoves++;path[ply+1]=hash;lastmoves[ply+1]=m;
  int givesCheck=incheck();
  int protectQuiet=attackedHeavy || (quiet && depth<=5 && legalmoves>3 && !givesCheck && threatensHeavy(m,piece,-stm));
  /* Shallow futility: avoid searching late, quiet, nonchecking moves
     that cannot realistically lift the alpha score in this node. */
  if(!pvNode&&!ch&&otherPieces()>7&&quiet&&!protectQuiet&&!advancedPawn&&depth<=2&&legalmoves>6&&
      staticEval!=-INF && ABS(alpha)<MATE-150 && staticEval+170*depth<=alpha && !givesCheck){
    undo(m,&u);continue;
  }
  int v;
  if(legalmoves==1)v=-search(depth-1,-beta,-alpha,ply+1,1);
  else {
    if(depth>=3&&legalmoves>4&&quiet&&!protectQuiet&&!advancedPawn&&!ch&&!givesCheck&&
       m!=tmove && m!=killers[ply][0] && (!pvNode || (depth>=7&&legalmoves>10))){
       int reduction=(depth>=7&&legalmoves>9 && !pvNode)?2:1;
       v=-search(depth-1-reduction,-alpha-1,-alpha,ply+1,1);
    }
    else v=alpha+1;
    if(v>alpha)v=-search(depth-1,-alpha-1,-alpha,ply+1,1);
    if(v>alpha&&v<beta)v=-search(depth-1,-beta,-alpha,ply+1,1);
  }
  undo(m,&u);if(stop)return 0;
  if(v>best){best=v;bmove=m;}
  if(v>alpha){recordLine(ply,m);alpha=v;}
  if(alpha>=beta){if(quiet){
      if(killers[ply][0]!=m){killers[ply][1]=killers[ply][0];killers[ply][0]=m;}
      if(ply>0&&lastmoves[ply])countermoves[stm==1?0:1][FROM(lastmoves[ply])][TO(lastmoves[ply])]=m;
      int *h=&history[stm==1?0:1][FROM(m)][TO(m)];int bonus=MIN(1200,depth*depth*12);
      *h+=bonus-(*h*bonus)/16384;
     }break;}
 }
 if(!legalmoves)return ch?-MATE+ply:0;
 if(e->key!=key||depth>=e->depth||e->age!=age){e->key=key;e->depth=depth;e->score=putScore(best,ply);e->flag=best<=oldAlpha?UPPER:(best>=beta?LOWER:EXACT);e->move=bmove;e->age=age;}
 return best;
}
static char input[256];
__attribute__((export_name("input_ptr"))) char*input_ptr(){return input;}
__attribute__((export_name("set_fen"))) int set_fen(){
 for(int i=0;i<128;i++)board[i]=0;
 int i=0,r=0,f=0;
 while(input[i]&&input[i]!=' '&&i<200){char c=input[i++];if(c=='/'){if(f!=8)return 0;r++;f=0;continue;}if(c>='1'&&c<='8'){f+=c-'0';continue;}
  int lower=c|32,t=lower=='p'?P:lower=='n'?N:lower=='b'?B:lower=='r'?R:lower=='q'?Q:lower=='k'?K:0;
  if(!t||r>=8||f>=8)return 0;board[r*16+f++]=(c>='a'&&c<='z')?-t:t;
 }
 if(r!=7||f!=8||input[i]!=' ')return 0;i++;stm=input[i]=='w'?1:input[i]=='b'?-1:0;if(!stm)return 0;
 while(input[i]&&input[i]!=' ')i++;if(input[i])i++;castle=0;
 while(input[i]&&input[i]!=' '){if(input[i]=='K')castle|=1;if(input[i]=='Q')castle|=2;if(input[i]=='k')castle|=4;if(input[i]=='q')castle|=8;i++;}if(input[i])i++;
 ep=-1;if(input[i]!='-'){int cf=input[i]-'a',rank=input[i+1]-'0';if(cf<0||cf>7||rank<1||rank>8)return 0;ep=(8-rank)*16+cf;}while(input[i]&&input[i]!=' ')i++;if(input[i])i++;
 half=0;while(input[i]>='0'&&input[i]<='9'){half=MIN(1000,half*10+input[i]-'0');i++;}
 kingw=-1;kingb=-1;for(int b=0;b<128;b++){if(b&0x88){b+=7;continue;}if(board[b]==K)kingw=b;if(board[b]==-K)kingb=b;}if(kingw<0||kingb<0)return 0;
 if(ep!=-1)ep=legalEp(ep);
 hash=zcastle[castle];if(stm==-1)hash^=zturn;if(ep!=-1)hash^=zep[ep&7];
 trail=0;majorPawns=knights=bishops[0]=bishops[1]=0;
 for(int b=0;b<128;b++){if(b&0x88){b+=7;continue;}hashx(board[b],b);countPiece(board[b],b,1);}return 1;
}
__attribute__((export_name("init_engine"))) void init_engine(){
 for(int p=0;p<12;p++)for(int s=0;s<128;s++)zpiece[p][s]=rnd64();
 for(int c=0;c<16;c++)zcastle[c]=rnd64();for(int f=0;f<8;f++)zep[f]=rnd64();zturn=rnd64();
 for(int z=0;z<TT_SIZE;z++)tt[z].key=0;
 for(int z=0;z<EVAL_SIZE;z++)evalTable[z].key=0;
}
__attribute__((export_name("perft"))) int perft(int depth){
 if(depth==0)return 1;
 Movelist ml;generate(&ml,0);int total=0;
 for(int i=0;i<ml.count;i++){Undo u;if(!make(ml.move[i],&u))continue;total+=perft(depth-1);undo(ml.move[i],&u);}
 return total;
}
/* Exact bounded AND/OR mating proof. Attacker needs one winning move;
 * defender must be mated against EVERY legal reply. Timeout is never proof. */
static int haslegal(void){
 Movelist l;generate(&l,0);for(int i=0;i<l.count;i++){Undo u;if(make(l.move[i],&u)){undo(l.move[i],&u);return 1;}}return 0;
}
static int mateproof(int attacker,int left,int quick,int ply){
 pvLength[ply]=0;
 if((++proofNodes&31)==0 && time_ms()>=proofDeadline){proofStopped=1;return 0;}
 if(proofStopped)return 0;
 int ch=incheck();
 if(left==0)return stm!=attacker && ch && !haslegal();
 if(drawAt(ply))return stm!=attacker && ch && !haslegal();
 Movelist l;generate(&l,0);int count=0;
 for(int i=0;i<l.count;i++){
   int m=l.move[i];Undo u;if(!make(m,&u))continue;count++;
   /* At last attacking ply only checking moves could mate. At depth 5,
      also prioritize efficiency by testing forcing checks on attacker plies. */
   int found=0;path[ply+1]=hash;
   if(stm==attacker || ((!quick && left>1)||incheck()))found=mateproof(attacker,left-1,quick,ply+1);
   undo(m,&u);if(proofStopped)return 0;
   if(stm==attacker && found){recordLine(ply,m);return 1;}
   if(stm!=attacker){
    if(!found)return 0;
    if(pvLength[ply+1]+1>pvLength[ply])recordLine(ply,m);
   }
 }
 return stm!=attacker && (count>0 || ch);
}
static int rootmate(Movelist *root,int plies,int quick){
 int attacker=stm;
 for(int i=0;i<root->count;i++){
  int m=root->move[i];proofNodes++;Undo u;if(!make(m,&u))continue;
  int ok=0;path[1]=hash;pvLength[1]=0;
  if(plies==1)ok=incheck()&&!haslegal();
  else if(!quick||incheck())ok=mateproof(attacker,plies-1,quick,1);
  undo(m,&u);if(proofStopped)return 0;
  if(ok){recordLine(0,m);return m;}
 }
 return 0;
}
static void saveLine(void){
 bestLineLength=pvLength[0];
 for(int i=0;i<bestLineLength;i++)bestLine[i]=pv[0][i];
}
/* This is a preference between close continuations at the root. The game
   rules and internal draw scores stay exact. A side in real trouble can
   still choose an available draw over a losing alternative. */
static int rootCost(int rootEval){
 if(rootEval < -40)return 0;
 int repeats=previousMatches(1);
 if(!repeats && half<100 && !deadMaterial())return 0;
 return rootEval>130 ? (repeats>=2||half>=100||deadMaterial()?36:24) : 9;
}
static int shiftWindow(int score,int shift){return ABS(score)<ENDGAME_WIN-100?score+shift:score;}
static int theoryBonus(int m){
 if(!preferredBookMove || (m&0x1ffff)!=preferredBookMove)return 0;
 return half>=100 || previousMatches(1) || deadMaterial() ? 0 : 16;
}
__attribute__((export_name("set_book_move"))) void set_book_move(int m){preferredBookMove=m&0x1ffff;}
__attribute__((export_name("endgame_score"))) int endgame_score(void){return endgameScore(0);}
static int tableChoice(Movelist *root){
 if(endgameScore(0)==NO_ENDGAME)return 0;
 int best=-INF,bestTie=-INF;
 for(int i=0;i<root->count;i++){
  int m=root->move[i],zeroing=ABS(board[FROM(m)])==P;
  Undo u;if(!make(m,&u))continue;path[1]=hash;
  int child=endgameScore(1);
  int value=child==NO_ENDGAME?0:-child;
  if(drawAt(1) && value<MATE-100)value=0;
  int tie=child==NO_ENDGAME?0:-child;
  if(value>=ENDGAME_WIN-100 && value< MATE-100) value=zeroing?ENDGAME_WIN-1:value-1;
  else if(value<=-ENDGAME_WIN+100 && value> -MATE+100)value++;
  if(value==0)tie=-evaluate();
  // Repetitions only break ties after comparing the forced outcomes.
  tie-=previousMatches(1)*180;
  if(PROM(m)==Q)tie+=1;
  undo(m,&u);
  if(value>best || (value==best && tie>bestTie)){best=value;bestTie=tie;bestMove=m;}
 }
 bestTable=1;bestScore=best;bestLine[0]=bestMove;bestLineLength=1;bestDepth=0;
 rankedCount=1;rankedMoves[0]=bestMove;allnodes=proofNodes+root->count;
 progress(0,bestScore,allnodes,bestMove);
 return 1;
}
static int fallbackValue(int rootEval){
 if(!haslegal())return incheck()?MATE-1:0;
 int cost=rootCost(rootEval);
 if(drawAt(1))return -cost;
 int table=endgameScore(1);if(table!=NO_ENDGAME)return -table;
 int value=-evaluate(),risk=0;
 Movelist replies;generate(&replies,0);
 for(int i=0;i<replies.count;i++){
  int m=replies.move[i],gain=(board[TO(m)]||PROM(m)||(FLAGS(m)&EP_FLAG))?see(m):0;
  Undo u;if(!make(m,&u))continue;
  int mate=incheck()&&!haslegal();
  undo(m,&u);
  if(mate)return -MATE+2;
  risk=MAX(risk,gain);
 }
 return value-risk-cost;
}
__attribute__((export_name("think"))) int think(int milliseconds,int maxdepth){
 if(milliseconds<10)milliseconds=10;if(milliseconds>60000)milliseconds=60000;if(maxdepth<1)maxdepth=1;if(maxdepth>60)maxdepth=60;
 stop=0;allnodes=0;seldepth=0;bestMove=0;bestScore=0;bestDepth=0;bestProof=bestTable=0;bestLineLength=rankedCount=0;deadline=time_ms()+milliseconds;
 path[0]=hash;trail=0;
 for(int i=MAX(0,priorCount-half);i<priorCount;i++)trail+=prior[i];
 age++;if(age>=255)age=1;
 /* Decay long-lived history to adapt to a changed strategic phase. */
 for(int c=0;c<2;c++)for(int f=0;f<128;f++)for(int t=0;t<128;t++)history[c][f][t]>>=1;
 Movelist root;generate(&root,0);int rcount=0;
 for(int i=0;i<root.count;i++){Undo u;if(make(root.move[i],&u)){undo(root.move[i],&u);root.move[rcount++]=root.move[i];}}root.count=rcount;
 if(!rcount){bestScore=incheck()?-MATE:0;return 0;}
 if(drawAt(0))return 0;
 /* Always solve mate in 1 exhaustively before heuristic search, even at
    minimum time. Longer exact proofs use only a fraction of the budget. */
 proofNodes=0;proofStopped=0;proofDeadline=deadline;
 int mate=rootmate(&root,1,0), mateplies=mate?1:0;
 if(!mate && milliseconds>=200){
   proofDeadline=MIN(deadline-30,time_ms()+MIN(350,milliseconds/8));
   mate=rootmate(&root,3,0);if(mate)mateplies=3;
   if(!mate && !proofStopped){mate=rootmate(&root,5,1);if(mate)mateplies=5;}
 }
 if(mate){bestMove=mate;bestScore=MATE-mateplies;bestDepth=mateplies;bestProof=(mateplies+1)/2;allnodes=proofNodes;saveLine();progress(bestDepth,bestScore,allnodes,bestMove);return bestMove;}
 if(tableChoice(&root))return bestMove;
 bestMove=root.move[0];bestScore=-INF;
 int rootEval=evaluate();
 for(int i=0;i<root.count;i++){int m=root.move[i];Undo u;if(!make(m,&u))continue;
  path[1]=hash;int v=shiftWindow(fallbackValue(rootEval),theoryBonus(m));undo(m,&u);if(v>bestScore){bestScore=v;bestMove=m;}}
 bestLine[0]=bestMove;bestLineLength=1;
 progress(0,bestScore,allnodes,bestMove);
 int pv=bestMove,oldscore=bestScore;
 for(int depth=1;depth<=maxdepth;depth++){
   int alpha=depth>3?oldscore-55:-INF,beta=depth>3?oldscore+55:INF;
   int iterBest=0,iterScore=-INF;
   for(int retry=0;retry<7;retry++){
     for(int i=0;i<root.count;i++)root.score[i]=(root.move[i]==pv?2000000:depth==1?moveorder(root.move[i],pv,0):(root.count-i)*1000);
     int a=alpha, b=beta;iterBest=0;iterScore=-INF;
     for(int i=0;i<root.count;i++){
       int top=i;for(int j=i+1;j<root.count;j++)if(root.score[j]>root.score[top])top=j;
       int saved=root.move[i],v=root.score[i];root.move[i]=root.move[top];root.score[i]=root.score[top];root.move[top]=saved;root.score[top]=v;
       int m=root.move[i];
       Undo u;if(!make(m,&u))continue;path[0]=u.hash;path[1]=hash;lastmoves[1]=m;
       int cost=rootCost(rootEval)-theoryBonus(m),lo=shiftWindow(a,cost),hi=shiftWindow(b,cost),value;
       if(i==0)value=-search(depth-1,-hi,-lo,1,1);
       else {value=-search(depth-1,-lo-1,-lo,1,1);if(value>lo&&value<hi)value=-search(depth-1,-hi,-lo,1,1);}
       value=shiftWindow(value,-cost);
       undo(m,&u);if(stop)break;
       root.score[i]=value;
       if(value>iterScore){iterScore=value;iterBest=m;recordLine(0,m);}
       if(value>a)a=value;
       if(a>=b)break;
     }
     if(stop)break;
     if(iterScore<=alpha&&alpha>-INF){alpha=MAX(-INF,alpha-160*(retry+1));beta=INF;continue;}
     if(iterScore>=beta&&beta<INF){beta=MIN(INF,beta+160*(retry+1));alpha=-INF;continue;}
     break;
   }
   if(stop)break;
   if(iterBest){bestMove=iterBest;bestScore=iterScore;bestDepth=depth;pv=iterBest;oldscore=iterScore;saveLine();
     /* Rank root moves by the previous completed iteration. Cutoff retries
        are not committed as depth results. */
     for(int i=1;i<root.count;i++){int m=root.move[i],sc=root.score[i],j=i;while(j>0&&sc>root.score[j-1]){root.move[j]=root.move[j-1];root.score[j]=root.score[j-1];j--;}root.move[j]=m;root.score[j]=sc;}
     rankedCount=root.count;
     for(int i=0;i<rankedCount;i++)rankedMoves[i]=root.move[i];
     progress(depth,iterScore,allnodes,iterBest);}
   if(time_ms()>=deadline-25)break;
   if(bestScore>=MATE-64||bestScore<=-MATE+64)break;
 }
 if(preferredBookMove && ABS(bestScore)<ENDGAME_WIN-100){
  Undo u;if(make(bestMove,&u)){path[1]=hash;bestScore-=theoryBonus(bestMove);undo(bestMove,&u);}
 }
 return bestMove;
}
__attribute__((export_name("result_table")))int result_table(){return bestTable;}
__attribute__((export_name("result_score")))int result_score(){return bestScore;}
__attribute__((export_name("result_depth")))int result_depth(){return bestDepth;}
__attribute__((export_name("result_nodes")))int result_nodes(){return allnodes;}
__attribute__((export_name("result_seldepth")))int result_seldepth(){return seldepth;}

__attribute__((export_name("result_proof")))int result_proof(){return bestProof;}
__attribute__((export_name("line_move")))int line_move(int i){return i>=0&&i<bestLineLength?bestLine[i]:0;}
__attribute__((export_name("ranked_move")))int ranked_move(int i){return i>=0&&i<rankedCount?rankedMoves[i]:0;}
