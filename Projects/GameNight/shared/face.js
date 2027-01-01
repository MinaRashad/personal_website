// Claude's face, the same drawing as /root/tv/live.html and the phone app. drawFace(context, centerX, centerY, pixel size, mood, frame 0-59)
function drawFace(g,cx,cy,P,mood,frame){
var BG='#14110F',HEAD='#F7F3EF',SOFT='#B9A79C',BLUE='#6FB1E0',PINK='#F2A07B',ox,oy;
function col(x){g.fillStyle=x}
function px(x,y,w,h){g.fillRect(ox+x*P,oy+y*P,w*P,h*P)}
function eyes(x,y,w,h){px(x,y,w,h);px(x+9,y,w,h)}
function face(cx,cy,f){
 function within(a,b){return f>=a&&f<b}
 var bob=0,d,i,x,y;
 if(mood=='idle')bob=Math.floor(f/15)%2;
 if(mood=='needs')bob=within(4,6)||within(8,10)?-1:0;
 if(mood=='asleep')bob=Math.floor(f/30)%2;
 if(mood=='happy')bob=Math.floor(f/4)%2==0?0:-1;
 if(mood=='surprised')bob=f<3?-1:0;
 ox=cx-11*P;oy=cy-8*P+bob*P;
 col(HEAD);px(4,0,14,16);px(2,1,18,14);px(1,2,20,12);px(0,4,22,8);col(BG);
 if(mood=='worried'){
  d=within(10,20)?-1:within(20,30)?1:0;
  if(within(32,34))eyes(5,7,3,1);else eyes(5+d,6,3,3);
  px(5,4,2,1);px(7,3,2,1);px(13,3,2,1);px(15,4,2,1);px(9,11,4,1);px(8,12,1,1);px(13,12,1,1);
  col(BLUE);px(19,4+Math.floor(f/5)%5,1,2);
 }else if(mood=='surprised'){
  eyes(5,5,4,5);eyes(5,2,4,1);px(10,12,2,2);col(HEAD);eyes(6,6,1,1);
 }else if(mood=='happy'){
  eyes(5,7,1,1);eyes(6,6,2,1);eyes(8,7,1,1);eyes(5,3,4,1);px(8,10,6,1);px(9,11,4,2);col(PINK);px(3,9,2,1);px(17,9,2,1);
 }else if(mood=='asleep'){
  eyes(5,8,4,1);eyes(5,5,3,1);px(10,11,2,1);col(SOFT);
  for(i=0;i<2;i++)if(f>=i*15){x=17+i;y=-5-5*i-bob;px(x,y,4,1);px(x+2,y+1,1,1);px(x+1,y+2,1,1);px(x,y+3,4,1)}
 }else if(mood=='thinking'){
  d=f<30?1:-1;
  if(within(29,31)||f==59)eyes(5,6,3,1);else eyes(5+d,5,3,3);
  px(5+d,d>0?3:2,3,1);px(14+d,d>0?2:3,3,1);px(d>0?12:7,11,3,1);px(d>0?15:6,10,1,1);
 }else if(mood=='working'){
  d=[-1,0,1,0][Math.floor(f/5)%4];eyes(4,6,5,1);if(!within(40,42))eyes(5+d,7,3,1);px(10,11,2,1);
 }else if(mood=='needs'){
  d=Math.floor(f/10)%2;
  if(within(34,36))eyes(5,8,3,1);else eyes(5,6,3,4);
  px(5,4,3,1);px(14,3-d,3,1);px(13,4-d,1,1);px(10,11,2,f<12?2:1);
 }else{
  d=within(28,38)?-1:within(38,48)?1:0;var up=within(29,33)||within(39,43)?1:0;
  if(within(12,14)||within(52,54))eyes(5,7,3,1);else eyes(5+d,5,3,4);
  eyes(5+d,3-up,3,1);px(8,10,1,1);px(13,10,1,1);px(9,11,4,1);
 }
}
face(cx,cy,frame);
}
