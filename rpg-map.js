// World coordinates are low-resolution pixels. Collision uses the student's feet,
// not the sprite's entire silhouette, so walking behind furniture is possible.
export const SCHOOL = {
  width: 1440, height: 360, tile: 8, radius: 6,
  bounds: {left: 20, top: 159, right: 1420, bottom: 320},
  spawn: {x: 218, y: 222},
  obstacles: [
    {id:'plant-west', kind:'plant', x:57,y:166,w:24,h:22},
    {id:'bench-west', kind:'bench', x:393,y:172,w:91,h:24},
    {id:'locker-bank',kind:'lockers',x:560,y:158,w:108,h:27},
    {id:'bench-island',kind:'island',x:720,y:228,w:118,h:32},
    {id:'plant-east',kind:'plant',x:942,y:166,w:24,h:22},
    {id:'bench-east',kind:'bench',x:1105,y:172,w:91,h:24},
    {id:'plant-end',kind:'plant',x:1364,y:166,w:24,h:22},
  ],
  interactions: [
    {id:'classroom', label:'返回教室', kind:'door', hit:{x:144,y:80,w:66,h:84}, approach:{x:177,y:180}, destination:'classroom'},
  ],
};
export const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
export function walkable(map, p) {
  const {bounds:b, radius:r} = map;
  return p.x >= b.left+r && p.x <= b.right-r && p.y >= b.top+r && p.y <= b.bottom-r &&
    !map.obstacles.some(o => p.x > o.x-r && p.x < o.x+o.w+r && p.y > o.y-r && p.y < o.y+o.h+r);
}
// Exact segment vs inflated obstacle, rather than sampling between grid points.
export function lineClear(map, a, b) {
  if (!walkable(map,a) || !walkable(map,b)) return false;
  const dx=b.x-a.x,dy=b.y-a.y,r=map.radius;
  for (const o of map.obstacles) {
    let lo=0,hi=1;
    for (const [start,delta,min,max] of [[a.x,dx,o.x-r,o.x+o.w+r],[a.y,dy,o.y-r,o.y+o.h+r]]) {
      if (!delta) { if (start<=min || start>=max) {lo=1;hi=0;break;} continue; }
      const t1=(min-start)/delta,t2=(max-start)/delta;
      lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));
      if (lo>=hi) break;
    }
    if (lo<hi) return false;
  }
  return true;
}
export function interactionAt(map,p) {
  return map.interactions.find(({hit:h})=>p.x>=h.x&&p.x<=h.x+h.w&&p.y>=h.y&&p.y<=h.y+h.h) || null;
}
// A* with 8-neighbour movement, inflated colliders, and no corner cutting.
// When the clicked position is blocked/unreachable, choose the closest reachable
// point in the explored component; an interaction must reach its exact anchor.
export function findPath(map,start,target,{exact=false}={}) {
  if (!walkable(map,start)) return null;
  if (lineClear(map,start,target)) return {points:[{...target}],destination:{...target},exact:true};
  const size=map.tile,cols=Math.ceil(map.width/size),rows=Math.ceil(map.height/size),n=cols*rows;
  const pos=id=>({x:id%cols*size+size/2,y:Math.floor(id/cols)*size+size/2});
  const g=new Float64Array(n).fill(Infinity),parent=new Int32Array(n).fill(-1),closed=new Uint8Array(n);
  const open=[];
  const push=(id,cost,from)=>{if(cost<g[id]){g[id]=cost;parent[id]=from;open.push({id,cost,f:cost+distance(pos(id),target)});}};
  const sx=Math.floor(start.x/size),sy=Math.floor(start.y/size);
  for(let y=Math.max(0,sy-2);y<=Math.min(rows-1,sy+2);y++) for(let x=Math.max(0,sx-2);x<=Math.min(cols-1,sx+2);x++) {
    const id=y*cols+x,q=pos(id);if(lineClear(map,start,q)) push(id,distance(start,q),-1);
  }
  let best=-1, bestDistance=Infinity, reached=false;
  while(open.length){
    let min=0;for(let i=1;i<open.length;i++)if(open[i].f<open[min].f)min=i;
    const {id,cost}=open[min];open[min]=open.at(-1);open.pop();
    if(closed[id]||cost!==g[id])continue;closed[id]=1;
    const q=pos(id),d=distance(q,target);
    if(d<bestDistance){best=id;bestDistance=d;}
    if(lineClear(map,q,target)){best=id;reached=true;break;}
    const x=id%cols,y=Math.floor(id/cols);
    for(let vy=-1;vy<=1;vy++)for(let vx=-1;vx<=1;vx++){
      if(!vx&&!vy)continue;
      const nx=x+vx,ny=y+vy;if(nx<0||nx>=cols||ny<0||ny>=rows)continue;
      const next=ny*cols+nx;if(closed[next])continue;
      if(lineClear(map,q,pos(next)))push(next,cost+size*Math.hypot(vx,vy),id);
    }
  }
  if(best<0 || (exact&&!reached))return null;
  const raw=[];for(let id=best;id>=0;id=parent[id])raw.push(pos(id));raw.reverse();
  if(reached)raw.push({...target});
  // Remove redundant grid corners without allowing the student through furniture.
  const points=[];let at=start;
  for(let i=0;i<raw.length;){let j=raw.length-1;while(j>i&&!lineClear(map,at,raw[j]))j--;if(distance(at,raw[j])>.01){points.push(raw[j]);at=raw[j];}i=j+1;}
  return {points,destination:{...at},exact:reached};
}
