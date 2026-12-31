export {drawStudent,studentPose} from './rpg-student.js';

const rect=(ctx,x,y,w,h,color)=>{
  ctx.fillStyle=color;
  ctx.fillRect(x,y,w,h);
};

// The panorama is exactly 2x the map grid. Resample only once, then scroll
// whole pixel columns so fine leaves and window frames never shimmer.
export function makeSchoolBackground(map,image){
  const buffer=document.createElement('canvas');
  buffer.width=map.width;
  buffer.height=map.height;
  const ctx=buffer.getContext('2d');
  ctx.imageSmoothingEnabled=true;
  ctx.drawImage(image,0,0,map.width,map.height);
  return buffer;
}

const foliage=[
  ['#20253c','#284454','#387166','#83aa69','#c5cb6c'],
  ['#232438','#303f44','#677b43','#93af50','#ecda72'],
  ['#2a203e','#323445','#466769','#82b48f','#dbe296'],
];
const blossoms=[
  ['#6e334d','#b95060','#f37b7a','#ffb799','#ffedb3'],
  ['#7b4661','#ba7990','#f1b4b6','#ffded1','#fff8d7'],
  ['#433053','#7b5187','#a67fbc','#d8b5e5','#fbe3f2']
];

// Layer overlapping leaf and petal clusters from the back of the planter to
// the front. The smallest leaves can sway without moving the wooden base.
function cluster(c,x,y,r,colors){
  const [edge,dark,mid,light,tip]=colors;
  rect(c,x-r,y-r+2,r*2+1,r*2-3,edge);
  rect(c,x-r+2,y-r,r*2-3,r*2+1,edge);
  rect(c,x-r+1,y-r+1,2*r-1,2*r-1,dark);
  rect(c,x-r+1,y-r+2,2*r-2,r,mid);
  rect(c,x-r+2,y-r+1,2*r-4,2,light);
  rect(c,x-r+1,y-1,2,2,light);
  rect(c,x-r+2,y-r+1,2,1,tip);
}
export function drawPlanter(c,{x,y,w,h},time){
  const bottom=y+h;
  rect(c,x-5,bottom-6,w+8,8,'#3b17394a');
  rect(c,x+2,bottom-2,w-4,5,'#3b19343a');
  for(const dx of [4,w-12]){
    rect(c,x+dx,bottom-6,8,6,'#291d30');
    rect(c,x+dx+1,bottom-4,4,3,'#774136');
  }
  rect(c,x,y-8,w,h+4,'#281d30');
  rect(c,x+2,y-6,w-4,h+1,'#703835');
  for(let dx=4;dx<w-6;dx+=9){
    rect(c,x+dx,y+1,8,h-9,'#a45236');
    rect(c,x+dx,y+2,2,h-12,'#d17a46');
    rect(c,x+dx+5,y+6,1,6,'#884135');
  }
  for(const dy of [-3,h-10]){
    rect(c,x-1,y+dy,w+2,5,'#392335');
    rect(c,x,y+dy+1,w,2,'#954632');
    rect(c,x,y+dy+1,w,1,'#ea9951');
  }
  for(const dx of [4,w-10]){
    rect(c,x+dx,y,6,h-6,'#302137');
    rect(c,x+dx+1,y,3,h-8,'#535066');
    rect(c,x+dx+2,y+3,2,2,'#e3a960');
    rect(c,x+dx+2,bottom-10,2,2,'#d59352');
  }
  for(let i=0;i<3;i++){
    for(let dx=3;dx<w;dx+=6){
      const k=dx+i*7;
      const sy=y-17+i*8-Math.round(Math.sin(k*1.46)*3);
      const sway=Math.round(Math.sin(time/580+dx/16))*(i===0?1:0);
      cluster(c,x+dx+sway,sy,5+k%3,foliage[k%3]);
    }
  }
  for(const [u,v,col] of [[.09,18,1],[.22,13,0],[.34,21,0],[.44,11,1],
                           [.56,17,2],[.68,12,2],[.76,22,1],[.88,14,0],[.96,9,1]]){
    const xx=x+Math.round(u*w)+Math.round(Math.sin(time/600+u*6));
    for(const [a,b,r] of [[0,-3,4],[-4,0,4],[4,0,4],[0,3,4],[1,-1,3]]){
      cluster(c,xx+a,y-v+b,r,blossoms[col]);
      rect(c,xx+a-1,y-v+b,2,1,'#ffdf8e');
    }
  }
  for(const dx of [6,17,34,53,70,w-9]){
    for(let i=0;i<2+dx%3;i++)cluster(c,x+dx+(i%2?2:0),y+i*3,3,foliage[dx%3]);
  }
}

export function drawAtmosphere(c,cam,width,time){
  // A few drifting petals in the sun, cool fireflies close to the moon.
  for(let i=0;i<32;i++){
    const origin=i*33+15;
    if(origin<cam-20||origin>cam+width+20)continue;
    const phase=time/1000+i*2.4;
    const x=origin+Math.round(6*Math.sin(phase*.7));
    const y=75+i*79%215+Math.round(9*Math.sin(phase*.55));
    const pulse=Math.sin(phase*1.4);
    if(pulse<-.32)continue;
    const color=x<720?'#fff6be':'#fcdefc';
    if(pulse>.91&&i%3===0){
      rect(c,x-2,y,5,1,color);rect(c,x,y-2,1,5,color);
    }else rect(c,x,y,pulse>.6?2:1,1,color);
  }
}
export function drawDestination(c,p,time,interaction){
  const x=Math.round(p.x),y=Math.round(p.y);
  const r=9+Math.round(Math.sin(time/170)*2);
  for(const sign of [-1,1]){
    for(let i=0;i<=r;i++){
      const dy=Math.round((r-i)*.5);
      for(const v of [-1,1]){
        rect(c,x+sign*i,y+v*dy+1,1,1,'#583454');
        rect(c,x+sign*i,y+v*dy,1,1,interaction?'#ffe58c':'#fff7da');
      }
    }
  }
  rect(c,x-1,y-1,3,3,'#fffbd8');
}
