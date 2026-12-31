// One atlas unit is a pair of world pixels. All poses share the sole at (12, 34).
// Lines start at the left edge of a 24-column cell; never centre individual rows.
const ink = {
  '#':'#211d36', d:'#332947', h:'#43385c', m:'#60517c', l:'#897393',
  s:'#df907d', f:'#ffdbac', b:'#f5a187', e:'#462944', w:'#fff5d6',
  r:'#ac3549', R:'#ee5949', g:'#ffca55', G:'#fff0a2',
  n:'#283454', a:'#3e5378', t:'#6884a0', c:'#e8ae72', u:'#b86a4c',
  p:'#8e4441', y:'#e19242', v:'#784051'
};

const front = [
  '..........####..........',
  '........##hhhd###.......',
  '......##mmhhhhhhh#......',
  '.....#mmhhhhhhhhhhd#....',
  '....#mmhhhhhhhhhhhhd#...',
  '...#hmhhmmmhhhhhmmhhd#..',
  '...#hhmllmhmmhhmmllhd#..',
  '..#dhhmhmhhhhhhhhmhhhd#.',
  '..#dhhhhhhdhhhhdhhhghd#.',
  '..#dhhhdhhdhhhhdhhgGgh#.',
  '..#dhhhdhdshhhdshhdghd#.',
  '..#dhhdddsfhhdffsdhhhd#.',
  '..#dhhdsfffddffffsdhhd#.',
  '..#dhhdfffffffffffdhhd#.',
  '..#dddff###ffff###fddd#.',
  '..#dsdff#w#ffff#w#fdsd#.',
  '..#dsdff#eeffffee#fdsd#.',
  '..#dddfbbffffffffbbddd#.',
  '.#dhhddfffffffffffddhhd#',
  '.#ddhd#ssfffeefffs#dhdd#',
  '..##d#..##ssssss##.#d##.',
  '....#.....######....#...'
];
const back = [
  '..........####..........',
  '.......###hhhm##........',
  '......#hhhhhhhmm##......',
  '....##hhhhhhhhhhmm#.....',
  '...#dhhhhhhhhhhhhmm#....',
  '..#dhhmmhhhhhhmmhhmh#...',
  '..#dhmllmmhhmmhmmllh#...',
  '.#dhhhhmhhhhhhhhmmhhd#..',
  '.#dhhhhhhhhhhhhhhhhhd#..',
  '.#dhhhhhhhhhhhhhhhhhd#..',
  '.#dhhhhhhhhhhhhhhhhhd#..',
  '.#dhhhhhhhhhhhhhhhhhd#..',
  '.#dhhhhhhhhhhhhhhhhhd#..',
  '.#dhhhhhhhhhhhhhhhhhd#..',
  '.#ddhhhhhhhhhhhhhhhdd#..',
  '.#ddhhhdhhhhhhdhhhhdd#..',
  '.#ddhhhdhhhhhhdhhhhdd#..',
  '.#dddhhddhhhhddhhhddd#..',
  '#dhhddhdddhhdddhhddhhd#.',
  '#ddhdddddhdhhdhddddhdd#.',
  '.##d##ddd#dddd#ddd##d#..',
  '...#..###.####.###..#...'
];
const profile = [
  '..........####..........',
  '.......###hhhm###.......',
  '.....##mmhhhhhhhm#......',
  '....#mmhhhhhhhhhhm#.....',
  '...#hmhhhhhhhhhhhhm#....',
  '..#dhhhmmmhhhhhhmmhh#...',
  '..#dhmmllmmhhhmmlmmhd#..',
  '.#dhhhhhmmhhhhhhhmmhd#..',
  '.#dhhhhhhhhhghhhhhhhhd#.',
  '.#dhhhhhhhhgGghhhhhhd#..',
  '.#dhhhhhhhhhghhdhhhd#...',
  '.#dhhhhhhhhhhhdsdhhs#...',
  '.#dhhhhhhhhhhdsffdds#...',
  '.#dhhhhhhddhhdffffff#...',
  '.#ddhhhhdsdhhdfff##f#...',
  '.#ddhhhdsfdhdfff#w#f#...',
  '.#ddhhhdsfdhdfff#eef#...',
  '.#ddhhhhdddhdfbbffff#...',
  '#dhhdhhhhhddffffffff#...',
  '#ddhddhhddd#ssffffs#....',
  '.##d##ddd##..#sss##.....',
  '...#..###.....###.......'
];

// The neckline is underneath the chin. Sleeves overlap the torso at the shoulder.
const jacket = [
  '.......##########.......',
  '......#unwwsswwnu#......',
  '......#unawwwwwnu#......',
  '......#wnnaRRannw#......',
  '......#wwnarRanww#......',
  '......#wwwwrrwwww#......',
  '......#cccccccccc#......',
  '......#naanaanaan#......',
  '.....#naanaanaanan#.....',
  '.....##############.....'
];
const bookbag = [
  '.......##########.......',
  '......#ucwwwwwwcu#......',
  '......#pppppppppp#......',
  '.....#pcyyyyyyyyup#.....',
  '.....#pyyyyyyyyyup#.....',
  '.....#puuuugguuuup#.....',
  '.....#pyyyyggyyyup#.....',
  '.....#puuuuuuuuuup#.....',
  '.....#nppppppppppn#.....',
  '.....##############.....'
];
const sideJacket = [
  '.......#########........',
  '......#upcwwwawn#.......',
  '.....#yypwwwawnw#.......',
  '....#cyypcwwwanwr#......',
  '....#yyupcwwwwwwr#......',
  '....#uyupcwwwwww#.......',
  '....#uyupccccccc#.......',
  '.....#ppnananaaan#......',
  '......#nnanaaanaan#.....',
  '......############......'
];
const sleeve=['..###.','.#cww#','#cwww#','#cwww#','#cccw#','.####.','.#sf#.','..##..'];
const armSide=['.###.','#cww#','#cww#','#cww#','#ccw#','#nnn#','#sf#.', '.##..'];
const sock=['.###.','.#aw#','.#nw#','.#nn#','##dd#','#mmh#','#####'];
const shoe=['.###..','.#na#.','.#na#.','.#nn#.','.#dd#.','.#hm##','.#####'];
const frames = [
  // lateral stride, rise of body, lift of left and right foot in front view
  [0,1,1,0],[2,0,2,0],[3,0,1,0],[0,1,0,1],[-2,0,0,2],[-3,0,0,1]
];
export function studentPose(time,moving,reduced=false){
  const phase=moving?Math.floor(time/83)%frames.length:0;
  const [stride,bob,left,right]=moving?frames[phase]:[0,0,0,0];
  return {phase,stride,bob,left,right,blink:!moving&&!reduced&&time%3700>3540};
}
function stamp(ctx,rows,x,y,mirror=false){
  for(let i=0;i<rows.length;i++){
    const row=rows[i];
    for(let j=0;j<row.length;){
      const token=row[j];let end=j+1;
      while(row[end]===token)end++;
      if(token!=='.'){
        ctx.fillStyle=ink[token];
        ctx.fillRect(x+(mirror?row.length-end:j),y+i,end-j,1);
      }
      j=end;
    }
  }
}
export function drawStudent(ctx,player,time,moving,reduced=false){
  const pose=studentPose(time,moving,reduced);
  const {stride,bob,left,right,blink}=pose;
  const side=player.facing==='left'||player.facing==='right', up=player.facing==='up';
  const x=Math.round(player.x),y=Math.round(player.y);
  ctx.fillStyle='#311c4938';ctx.fillRect(x-16,y-5,32,6);ctx.fillRect(x-12,y-7,24,2);
  ctx.fillStyle='#311c4945';ctx.fillRect(x-11,y-4,22,4);
  ctx.save();ctx.translate(x,y);ctx.scale(player.facing==='left'?-2:2,2);ctx.translate(-12,-34);
  // Feet stay grounded on the contact frames. The coat covers the hip joints.
  if(side){
    for(const sign of [-1,1]){
      const swing=sign*stride, lift=swing<0&&Math.abs(swing)===2?2:0;
      const dx=9+swing+(stride===0?sign*2:Math.sign(swing));
      stamp(ctx,shoe,dx,27-lift);
      ctx.fillStyle=ink['#'];ctx.fillRect(Math.min(9,dx)+1,27-bob,3+Math.abs(9-dx),2);
    }
    stamp(ctx,sideJacket,0,19-bob);
    stamp(ctx,armSide,10-Math.sign(stride)*Math.min(2,Math.abs(stride)),21-bob);
    stamp(ctx,profile,0,-bob);
  }else{
    stamp(ctx,sock,7,27-(up?right:left));
    stamp(ctx,sock,12,27-(up?left:right),true);
    stamp(ctx,sleeve,2,21-bob-right);
    stamp(ctx,sleeve,16,21-bob-left,true);
    stamp(ctx,up?bookbag:jacket,0,19-bob);
    stamp(ctx,up?back:front,0,-bob);
  }
  if(blink&&!up){
    for(const eye of side?[16]:[8,15]){
      ctx.fillStyle=ink.f;ctx.fillRect(eye,14,3,3);
      ctx.fillStyle=ink.e;ctx.fillRect(eye,16,3,1);
    }
  }
  ctx.restore();
}
