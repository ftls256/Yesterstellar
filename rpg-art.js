// Original pixel-art environment. All geometry is in the same world coordinate
// space as rpg-map.js; the low-resolution buffer is scaled without smoothing.
const rect=(c,x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));};
function poly(c,points,color){c.fillStyle=color;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(Math.round(x),Math.round(y)):c.moveTo(Math.round(x),Math.round(y)));c.closePath();c.fill();}
const pattern = (x,y) => ((Math.imul(x+81, 374761393)^Math.imul(y+235,668265263))>>>0)%101;
function windowUnit(c,x,y,w=104){
  rect(c,x-4,y-4,w+8,67,'#b4a99a');rect(c,x-2,y-2,w+4,65,'#777d76');rect(c,x,y,w,61,'#334e51');
  rect(c,x+3,y+3,w-6,54,'#a8d0c7');rect(c,x+3,y+3,w-6,17,'#c8e6d9');
  // Distant school wing and layered foliage through the glass.
  rect(c,x+10,y+25,w-18,25,'#e1d7b8');rect(c,x+10,y+23,w-18,3,'#9aab9a');
  for(let i=15;i<w-13;i+=16){rect(c,x+i,y+30,8,12,'#769a9c');rect(c,x+i+1,y+31,6,2,'#bfd6ce');}
  // Layered, stepped tree canopies, not repeating stripes.
  for(let i=5;i<w-5;i+=14){
    const h=13+pattern(x+i,y)%15,top=y+56-h,ww=Math.min(16,w-i-3);
    rect(c,x+i+Math.floor(ww/2),y+40,2,16,'#819077');
    rect(c,x+i,top+5,ww,h-5,'#72977a');rect(c,x+i+2,top+2,Math.max(2,ww-4),h-3,'#8bad82');
    rect(c,x+i+4,top,Math.max(2,ww-8),4,'#a5bb8a');
    for(let j=0;j<5;j++)rect(c,x+i+pattern(i+j,x)%Math.max(1,ww-1),top+4+pattern(x,j+i)%Math.max(1,h-5),2,2,j%2?'#bbca99':'#60886e');
  }
  for(let i=0;i<=2;i++){const px=x+Math.round(w*i/2);rect(c,px,y,3,61,'#3c5c57');rect(c,px+3,y+1,1,59,'#aabdb0');}
  rect(c,x,y+24,w,2,'#496b63');rect(c,x,y+26,w,1,'#c4dac3');
  for(let i=12;i<w-14;i+=47){poly(c,[[x+i,y+4],[x+i+8,y+4],[x+i+32,y+56],[x+i+24,y+56]],'#f5fcdf44');}
  rect(c,x-5,y+61,w+10,4,'#e3d4b7');rect(c,x-5,y+65,w+10,3,'#a0947d');
}
function door(c,x,y,active){
  rect(c,x-3,y-3,72,84,'#978a75');rect(c,x,y,66,81,'#354a47');
  rect(c,x+3,y+3,60,77,active?'#587972':'#8b795b');
  for(let i=0;i<2;i++){const a=x+5+i*28;rect(c,a,y+6,26,70,active?'#829b83':'#b69c73');rect(c,a+2,y+9,22,31,'#354c49');rect(c,a+4,y+11,18,27,'#b8cfc0');rect(c,a+4,y+11,18,7,'#d9e6d0');rect(c,a+4,y+30,18,8,'#768d84');rect(c,a+12,y+9,2,31,'#4e695f');rect(c,a+3,y+27,20,2,'#506b61');rect(c,a+2,y+46,22,27,active?'#627f70':'#a38b65');rect(c,a+3,y+46,20,1,'#c9c3a1');rect(c,a+(i?3:19),y+44,3,9,'#e3d5ac');rect(c,a+(i?4:20),y+45,1,5,'#fff0be');}
  rect(c,x,y+78,66,3,'#29433f');rect(c,x-3,y+81,72,3,'#b0b39c');
  rect(c,x+17,y-13,33,8,active?'#476b5b':'#aaa28a');rect(c,x+19,y-11,29,4,active?'#cfe6b4':'#e0d9ba');
  if(active){rect(c,x-1,y+1,2,76,'#d2e8a7');rect(c,x+65,y+1,2,76,'#d2e8a7');}
}
function notice(c,x,y){rect(c,x-2,y-2,66,43,'#a79577');rect(c,x,y,62,39,'#a88058');rect(c,x+2,y+2,58,35,'#ccad82');for(let i=0;i<5;i++){let xx=x+4+i*11,yy=y+4+pattern(i,x)%7;rect(c,xx,yy,9,17,['#e9e2be','#e7d6af','#c8d9cb'][i%3]);rect(c,xx+3,yy-1,2,2,'#8c7960');for(let j=0;j<4;j++)rect(c,xx+1,yy+4+j*3,6-(j%2),1,'#969788');}rect(c,x+4,y+30,44,3,'#b9956b');}
export function makeSchoolBackground(map){
  const c=document.createElement('canvas');c.width=map.width;c.height=map.height;const g=c.getContext('2d');
  rect(g,0,0,map.width,360,'#bcb29b');rect(g,0,0,map.width,33,'#354a48');rect(g,0,33,map.width,7,'#5f7771');rect(g,0,40,map.width,4,'#e1d7bd');
  rect(g,0,44,map.width,71,'#e2d6bc');rect(g,0,115,map.width,44,'#79958b');rect(g,0,115,map.width,3,'#9fb4a2');rect(g,0,153,map.width,6,'#465f59');
  for(let x=0;x<map.width;x+=32){rect(g,x,41,2,73,'#d6cab2');if(x%128===0)rect(g,x,118,2,34,'#6f8a80');}
  // Tiled terrazzo floor; each row has a different shade and subtle speckling.
  for(let y=159;y<322;y+=20){for(let x=-((y/20|0)%2)*24;x<map.width;x+=48){let p=pattern(x,y),h=Math.min(20,322-y);rect(g,x,y,48,h,['#c9c4ac','#c6c1a9','#cdc8ae','#c3c1aa'][p%4]);rect(g,x,y,48,1,'#aaa99a');rect(g,x,y,1,h,'#aeae9f');rect(g,x+1,y+1,46,1,'#d9d4ba');for(let j=0;j<7;j++){let xx=x+3+pattern(x+j*7,y)%42,yy=y+3+pattern(y+j*5,x)%15;if(yy<322)rect(g,xx,yy,1+(j%3===0),1,j%2?'#b8b6a1':'#dcd5be');}}}
  rect(g,0,159,map.width,3,'#9caa99');rect(g,0,162,map.width,4,'#b3b6a0');
  for(const x of [27,237,498,854,1010,1234])windowUnit(g,x,64,x===498?51:104);
  // Sun paths are pixel-stepped, projected into the corridor rather than floating over the walls.
  for(const x of [27,237,498,854,1010,1234]){
    for(let yy=161;yy<303;yy++){let shift=Math.round((yy-161)*.68),fade=1-(yy-161)/166;
      for(let j=0;j<2;j++)rect(g,x+12+j*49+shift,yy,42,1,`rgba(255,240,178,${(.21*fade).toFixed(3)})`);
      if((yy-161)%44<2)rect(g,x+12+shift,yy,91,1,'#aaa78d35');
    }
  }
  door(g,144,75,true);door(g,683,75,false);door(g,1300,75,false);notice(g,349,72);notice(g,1170,72);
  for(const x of [0,221,424,775,988,1215,1416]){rect(g,x,42,12,117,'#c4bca7');rect(g,x,42,3,117,'#eee3c6');rect(g,x+10,42,2,117,'#9d9d8b');rect(g,x,115,12,38,'#879b8f');rect(g,x+10,115,2,38,'#657d73');rect(g,x,153,12,6,'#536960');}
  // Wall clock, classroom-number plate and fire-safety cabinet are scenery only.
  for(const x of [457,967]){rect(g,x,68,24,24,'#a99980');rect(g,x+2,66,20,28,'#777f76');rect(g,x,70,24,20,'#777f76');rect(g,x+3,69,18,22,'#e8e0c5');rect(g,x+1,73,22,14,'#e8e0c5');rect(g,x+11,71,2,3,'#68796e');rect(g,x+11,87,2,3,'#68796e');rect(g,x+3,79,3,2,'#68796e');rect(g,x+18,79,3,2,'#68796e');rect(g,x+11,76,2,6,'#43524f');rect(g,x+12,81,5,2,'#43524f');}
  for(const x of [527,1057]){rect(g,x,123,18,26,'#73887f');rect(g,x+1,124,16,24,'#a36b58');rect(g,x+3,126,12,20,'#cb8d6e');rect(g,x+5,129,8,6,'#e2c8aa');rect(g,x+7,137,4,7,'#9b534d');rect(g,x+13,136,2,5,'#eee3c7');}
  for(let yy=159;yy<172;yy++)rect(g,0,yy,map.width,1,`rgba(48,73,65,${((172-yy)*.009).toFixed(3)})`);
  for(let yy=305;yy<322;yy++)rect(g,0,yy,map.width,1,`rgba(46,67,62,${((yy-305)*.008).toFixed(3)})`);
  // Ceiling beams / lights and subtle long wall shadow.
  for(let x=88;x<map.width;x+=240){rect(g,x,17,86,10,'#223a3b');rect(g,x+2,18,82,6,'#a5b5a6');rect(g,x+5,19,76,3,'#e2dfbb');rect(g,x+5,25,76,2,'#99a78c');}
  rect(g,0,0,map.width,8,'#273e3e');rect(g,0,8,map.width,2,'#6c8277');
  // Low foreground railing frames the traversable floor without hiding feet.
  rect(g,0,322,map.width,5,'#988c72');rect(g,0,327,map.width,9,'#4a665d');rect(g,0,327,map.width,2,'#a2b3a0');rect(g,0,336,map.width,24,'#374e49');
  for(let x=0;x<map.width;x+=38){rect(g,x,333,3,27,'#829c8b');rect(g,x+3,333,2,27,'#223f3c');}
  rect(g,0,350,map.width,4,'#617d70');rect(g,0,354,map.width,6,'#2d4944');
  return c;
}
export function drawFurniture(c,o){const {x,y,w,h,kind}=o;const bottom=y+h;
  rect(c,x-3,bottom-3,w+12,5,'#354b3960');
  if(kind==='plant'){
    rect(c,x+4,y+7,w-8,14,'#875f49');rect(c,x+5,y+8,w-10,12,'#bd8e63');rect(c,x+4,y+7,w-8,3,'#e2b384');rect(c,x+6,y+19,w-12,3,'#654f43');
    rect(c,x+10,y-15,3,24,'#526b4f');for(const [dx,dy,a,b,col] of [[1,-12,8,10,'#688153'],[13,-20,10,12,'#8aab62'],[-2,-23,10,12,'#547d57'],[4,-28,10,13,'#a5b96e'],[13,-8,11,9,'#4b7757'],[2,-11,12,8,'#799c5a']]){rect(c,x+dx+1,y+dy,a-2,b,col);rect(c,x+dx,y+dy+2,a,b-4,col);rect(c,x+dx+2,y+dy+1,Math.max(1,a-5),2,'#c3d08d');rect(c,x+dx+Math.floor(a/2),y+dy+3,1,Math.max(1,b-4),'#577b55');}
  }else if(kind==='lockers'){
    rect(c,x,y-35,w,h+35,'#465f5e');rect(c,x+2,y-33,w-4,5,'#8ea49a');
    for(let dx=4;dx<w-5;dx+=20){rect(c,x+dx,y-28,18,h+22,'#78938a');rect(c,x+dx,y-28,1,h+22,'#acc0a9');rect(c,x+dx+2,y-23,14,2,'#526f67');rect(c,x+dx+2,y-19,14,2,'#526f67');rect(c,x+dx+13,y+2,2,6,'#dcd5bb');rect(c,x+dx+4,y-12,9,6,'#b6c4ad');}
    rect(c,x,y+h-4,w,4,'#344c49');
  }else{
    const island=kind==='island';rect(c,x+4,bottom-13,6,11,'#3b5350');rect(c,x+w-10,bottom-13,6,11,'#3b5350');
    rect(c,x,y+(island?0:-12),w,island?18:19,'#896c4f');rect(c,x+1,y+(island?0:-12),w-2,3,'#d9bb86');
    for(let i=0;i<(island?4:3);i++)rect(c,x+2,y+(island?3:-9)+i*4,w-4,3,i%2?'#b89568':'#caa776');
    rect(c,x,y+h-15,w,8,'#9a7955');rect(c,x+1,y+h-15,w-2,2,'#e5c48b');rect(c,x,y+h-7,w,2,'#624f3d');
    if(island){rect(c,x+49,y-2,22,20,'#526d59');rect(c,x+51,y-4,18,4,'#afc184');for(let i=0;i<4;i++){rect(c,x+51+i*4,y-13-pattern(i,x)%7,6,14,'#789c63');rect(c,x+52+i*4,y-15-pattern(i,x)%7,3,5,'#b6cc7d');}}
  }
}
// Four-direction original student sprite, with two stride poses and idle.
// Anchor is the sole of the feet; shading blocks are deliberately integer aligned.
export function drawStudent(c,p,time,moving){
  const x=Math.round(p.x),y=Math.round(p.y),phase=moving?Math.floor(time/115)%4:0;
  const stride=moving?(phase===1?2:phase===3?-2:0):0, bob=moving&&phase%2?1:0, side=p.facing==='left'||p.facing==='right',back=p.facing==='up';
  const outline='#273c44',hair='#3b414a',skin='#e9bfa0',light='#f5d2ac',uniform='#536c80',shade='#3b5367',shirt='#e5e9d8';
  rect(c,x-8,y-2,16,3,'#354d4560');rect(c,x-5,y+1,10,1,'#354d4535');
  c.save();c.translate(x,y-bob);if(p.facing==='left')c.scale(-1,1);
  if(side){
    rect(c,-3,-12,5,10+stride,outline);rect(c,-2,-12,3,8+stride,shade);rect(c,-4,-3+stride,7,3,outline);
    rect(c,1,-12,5,10-stride,outline);rect(c,2,-11,3,8-stride,uniform);rect(c,1,-3-stride,7,3,outline);
    rect(c,-7,-25,6,14,outline);rect(c,-6,-24,4,12,'#715d49');rect(c,-5,-24,3,2,'#bd986a');
    rect(c,-3,-25,9,15,outline);rect(c,-2,-24,7,11,uniform);rect(c,2,-23,2,8,shirt);rect(c,4,-23,1,6,'#9c5f57');
    rect(c,-2,-22,4,10,shade);rect(c,-1,-13,3,3,skin);
    rect(c,-6,-36,13,13,outline);rect(c,-5,-35,11,11,hair);rect(c,-4,-35,8,2,'#65626a');rect(c,-3,-32,9,8,skin);rect(c,4,-31,3,5,light);rect(c,-5,-34,5,10,hair);rect(c,-1,-34,5,4,hair);rect(c,4,-30,1,2,outline);rect(c,1,-25,4,2,skin);
  }else{
    rect(c,-6,-13,5,10+stride,outline);rect(c,-5,-12,3,8+stride,shade);rect(c,-7,-3+stride,6,3,outline);rect(c,-6,-3+stride,4,1,'#71817c');
    rect(c,1,-13,5,10-stride,outline);rect(c,2,-12,3,8-stride,uniform);rect(c,1,-3-stride,6,3,outline);rect(c,2,-3-stride,4,1,'#71817c');
    rect(c,-7,-25,14,14,outline);rect(c,-6,-24,12,11,uniform);rect(c,-5,-24,2,9,'#8298a0');rect(c,4,-24,2,9,shade);
    rect(c,-10,-23,3,10,outline);rect(c,7,-23,3,10,outline);rect(c,-9,-22,2,7,uniform);rect(c,7,-22,2,7,uniform);rect(c,-9,-15,2,2,skin);rect(c,7,-15,2,2,skin);
    if(back){rect(c,-5,-23,10,11,'#514f45');rect(c,-4,-22,8,9,'#957756');rect(c,-3,-20,6,2,'#c5a077');rect(c,-3,-15,6,1,'#665645');}else{rect(c,-3,-24,6,9,shirt);rect(c,-1,-22,2,7,'#b16e60');rect(c,-4,-24,3,3,'#fcf4df');rect(c,1,-24,3,3,'#fcf4df');}
    rect(c,-7,-36,14,12,outline);rect(c,-6,-36,12,11,hair);rect(c,-4,-37,8,2,hair);rect(c,-5,-35,9,2,'#68656b');
    if(!back){rect(c,-6,-31,12,7,skin);rect(c,-4,-31,8,6,light);rect(c,-5,-32,3,3,hair);rect(c,2,-33,4,4,hair);rect(c,-3,-29,1,2,outline);rect(c,3,-29,1,2,outline);rect(c,-1,-25,3,1,'#ce927b');}else rect(c,-4,-27,8,2,'#535461');
    rect(c,-2,-24,4,2,skin);
  }
  c.restore();
}
export function drawDestination(c,p,t,interaction){
  const k=interaction?'#e6efae':'#436a5a',r=5+Math.floor((Math.sin(t/150)+1)*2);const x=Math.round(p.x),y=Math.round(p.y);
  rect(c,x-r,y-1,3,2,k);rect(c,x+r-2,y-1,3,2,k);rect(c,x-1,y-r/2,2,2,k);rect(c,x-1,y+r/2,2,2,k);rect(c,x,y,1,1,'#fffee2');
}
