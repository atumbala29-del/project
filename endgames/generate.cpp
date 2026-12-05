// Generate exact theoretical wins and distance to the next forced pawn move or mate.
// Square 0 is a1. The side with material is White. Files e-h mirror to a-d.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <queue>
#include <stdexcept>
#include <vector>

enum Kind { Pawn, Rook, Queen };
struct Position { int king, defender, man, turn; }; // 0 = attacker, 1 = defender
struct Edge { int target; bool pawnMove; };
constexpr int draw = -1, winningPromotion = -2;
std::array<std::vector<uint8_t>,3> tables;
const int direction[][2]={{1,0},{-1,0},{0,1},{0,-1},{1,1},{1,-1},{-1,1},{-1,-1}};

int indexOf(Kind kind, Position p) {
    if ((p.man&7)>3) {p.man^=7;p.king^=7;p.defender^=7;}
    int slot=((p.man>>3)-(kind==Pawn))*4+(p.man&7);
    return ((slot*64+p.king)*64+p.defender)*2+p.turn;
}
Position decode(Kind kind,int id) {
    int turn=id%2; id/=2;
    int defender=id%64; id/=64;
    int king=id%64; int slot=id/64;
    return {king,defender,(slot/4+(kind==Pawn))*8+slot%4,turn};
}
bool on(int x,int y) {return x>=0&&x<8&&y>=0&&y<8;}
bool touching(int a,int b) {return std::abs((a&7)-(b&7))<=1&&std::abs((a>>3)-(b>>3))<=1;}
bool attacks(Kind kind,int man,int target,int king) {
    int dx=(target&7)-(man&7),dy=(target>>3)-(man>>3);
    if(kind==Pawn)return std::abs(dx)==1&&dy==1;
    if(!dx&&!dy)return false;
    if(dx&&dy&&(kind!=Queen||std::abs(dx)!=std::abs(dy)))return false;
    int step=(dx>0)-(dx<0)+8*((dy>0)-(dy<0));
    for(int q=man+step;q!=target;q+=step)if(q==king)return false;
    return true;
}
bool legal(Kind kind,Position p) {
    return p.king!=p.man&&p.defender!=p.man&&!touching(p.king,p.defender)&&
           (p.turn||!attacks(kind,p.man,p.defender,p.king));
}
std::vector<Edge> successors(Kind kind,Position p) {
    std::vector<Edge> out;
    int from=p.turn?p.defender:p.king;
    for(auto &d:direction) {
        int x=(from&7)+d[0],y=(from>>3)+d[1],q=y*8+x;
        if(!on(x,y)||touching(q,p.turn?p.king:p.defender))continue;
        if(p.turn) {
            if(q==p.man)out.push_back({draw,false});
            else if(!attacks(kind,p.man,q,p.king))out.push_back({indexOf(kind,{p.king,q,p.man,0}),false});
        } else if(q!=p.man)out.push_back({indexOf(kind,{q,p.defender,p.man,1}),false});
    }
    if(p.turn)return out;
    if(kind==Pawn) {
        for(int steps=1;steps<=((p.man>>3)==1?2:1);steps++) {
            int q=p.man+8*steps;
            if(q==p.king||q==p.defender)break;
            Position child={p.king,p.defender,q,1};
            if((q>>3)==7) {
                // A minor promotion cannot win here. Either heavy promotion may win.
                bool win=tables[Rook][indexOf(Rook,child)]||tables[Queen][indexOf(Queen,child)];
                out.push_back({win?winningPromotion:draw,true});
            } else out.push_back({indexOf(kind,child),true});
        }
    } else for(int dir=0;dir<(kind==Rook?4:8);dir++) {
        int x=p.man&7,y=p.man>>3;
        for(x+=direction[dir][0],y+=direction[dir][1];on(x,y);x+=direction[dir][0],y+=direction[dir][1]) {
            int q=y*8+x;
            if(q==p.king||q==p.defender)break;
            out.push_back({indexOf(kind,{p.king,p.defender,q,1}),false});
        }
    }
    return out;
}
void solve(Kind kind) {
    int size=(kind==Pawn?24:32)*64*64*2;
    std::vector<std::vector<int>> predecessors(size);
    std::vector<uint8_t> degree(size),mate(size),winningExternal(size);
    std::vector<std::vector<int>> pushes(kind==Pawn?size:0);
    for(int i=0;i<size;i++) {
        Position p=decode(kind,i);
        if(!legal(kind,p))continue;
        auto next=successors(kind,p);
        degree[i]=static_cast<uint8_t>(next.size());
        mate[i]=p.turn&&next.empty()&&attacks(kind,p.man,p.defender,p.king);
        for(Edge e:next) {
            if(e.target==winningPromotion)winningExternal[i]=1;
            if(e.target<0)continue;
            predecessors[e.target].push_back(i);
            if(e.pawnMove)pushes[i].push_back(e.target);
        }
    }
    int passes=kind==Pawn?2:1;
    for(int pass=0;pass<passes;pass++) {
        // Process nearest wins first. Attackers need one win; defenders need every reply to lose.
        using Item=std::pair<int,int>;
        std::priority_queue<Item,std::vector<Item>,std::greater<Item>> queue;
        std::vector<uint8_t> distance(size),remaining=degree;
        for(int i=0;i<size;i++){
            bool zeroing=winningExternal[i];
            if(pass)for(int child:pushes[i])zeroing|=tables[kind][child]!=0;
            if(mate[i]||zeroing){distance[i]=mate[i]?1:2;queue.push({distance[i],i});}
        }
        while(!queue.empty()){
            auto [d,child]=queue.top();queue.pop();
            for(int parent:predecessors[child]){
                if(distance[parent])continue;
                if((parent&1)&&--remaining[parent])continue;
                if(d>=250)throw std::runtime_error("distance overflow");
                distance[parent]=d+1;
                queue.push({d+1,parent});
            }
        }
        if(pass)for(int i=0;i<size;i++)
            if(bool(tables[kind][i])!=bool(distance[i]))throw std::runtime_error("WDL mismatch");
        tables[kind]=std::move(distance);
    }
    std::cerr<<"kind "<<kind<<", wins "<<std::count_if(tables[kind].begin(),tables[kind].end(),[](int x){return x>0;})
             <<", max plies "<<int(*std::max_element(tables[kind].begin(),tables[kind].end()))-1<<"\n";
}
int main(int argc,char **argv){
    if(argc!=2){std::cerr<<"Usage: generate three_men.inc\n";return 2;}
    solve(Rook);solve(Queen);solve(Pawn);
    std::ofstream out(argv[1]);
    if(!out)return 1;
    out<<"/* Generated by endgames/generate.cpp. Zero is draw, nonzero is DTZ + 1. */\n";
    for(int k=0;k<3;k++){
        out<<"static const unsigned char "<<std::array<const char*,3>{"kpkTable","krkTable","kqkTable"}[k]<<"[] = {\n";
        int n=0;
        for(uint8_t d:tables[k]){out<<int(d)<<',';if(++n%64==0)out<<'\n';}
        out<<"};\n";
    }
    return !out;
}
