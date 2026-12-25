// Three.js world-building, independent of combat rules and card UI.
// Every object is modeled geometry; canvas textures only supply surface detail.
export const BATTLE_ENVIRONMENTS = Object.freeze({
  'old-town': {name:'旧城 · 午后街角',family:'street',seed:71,sky:0x9faeac,fog:0xb1bdb5,fogNear:22,fogFar:60,
    sun:0xffe8b8,sunIntensity:2.65,ambient:2.25,ground:0x92958a,wall:[0x98a99a,0xb7a68f,0xa4b0a9,0x9a9b8a],trim:0x3a5b55,accent:0xcabb8c,weather:'leaves'},
  'blue-hour': {name:'旧城 · 雨后蓝调',family:'street',seed:93,sky:0x253c51,fog:0x3b5361,fogNear:21,fogFar:57,
    sun:0xc1d6f4,sunIntensity:1.25,ambient:1.75,ground:0x45545b,wall:[0x647b80,0x6e7481,0x7f8082,0x68817e],trim:0x2d454f,accent:0xc7a57d,weather:'rain',night:true},
  'glass-arcade': {name:'交会处 · 玻璃回廊',family:'arcade',seed:114,sky:0x8caaa9,fog:0xa3bcb5,fogNear:24,fogFar:64,
    sun:0xe3f3de,sunIntensity:2.4,ambient:2.3,ground:0x91a5a0,wall:[0x829b96,0x9eaaa0,0xb2b3a4],trim:0x365d5c,accent:0xbb9a66,weather:'motes'},
  'violet-arcade': {name:'交会处 · 暮色长廊',family:'arcade',seed:139,sky:0x45445d,fog:0x625d75,fogNear:22,fogFar:58,
    sun:0xf0d6d9,sunIntensity:1.55,ambient:1.9,ground:0x747c87,wall:[0x7d7e98,0x96909a,0x8d9d9b],trim:0x414b61,accent:0xd5ad86,weather:'motes',night:true},
  'school-garden': {name:'星校 · 银杏中庭',family:'school',seed:164,sky:0xb6c5ba,fog:0xc2cdbd,fogNear:25,fogFar:66,
    sun:0xffedc7,sunIntensity:2.7,ambient:2.2,ground:0xaaa895,wall:[0xbeb699,0xb1b9aa,0xc6c0aa],trim:0x4d6b5f,accent:0xd1aa66,weather:'leaves'},
  'school-nocturne': {name:'星校 · 夜钟广场',family:'school',seed:197,sky:0x263446,fog:0x384d5a,fogNear:24,fogFar:64,
    sun:0xb8d3eb,sunIntensity:1.4,ambient:1.7,ground:0x62777a,wall:[0x7c9293,0x8b9896,0x8b9398],trim:0x344c5d,accent:0xd9b989,weather:'motes',night:true},
});
export function environmentForLevel(level) {return BATTLE_ENVIRONMENTS[level?.environment] || BATTLE_ENVIRONMENTS['old-town'];}
const TAU=Math.PI*2;
function seeded(seed) {return ()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}

export function createBattleEnvironment(THREE,scene,{compact=false}={}) {
  let world=null,currentId='',theme=null,disposed=false,time=0;
  let materials=new Set(),geometries=new Set(),textures=new Set(),batches=new Map(),motions=[],particles=null;
  let savedBackground=scene.background,savedFog=scene.fog;
  const rngState={random:seeded(1)};
  const random=()=>rngState.random();
  const matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion(),euler=new THREE.Euler(),position=new THREE.Vector3(),scale=new THREE.Vector3();
  const stats={};
  function material(color,extra={}) {
    const value=new THREE.MeshStandardMaterial({color,roughness:.87,metalness:.04,...extra});materials.add(value);return value;
  }
  function basic(color,extra={}) {const value=new THREE.MeshBasicMaterial({color,...extra});materials.add(value);return value;}
  let geometry;
  function shape(kind,mat,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0) {
    const key=`${kind}:${mat.uuid}`;
    if(!batches.has(key))batches.set(key,{geometry:geometry[kind],material:mat,matrices:[]});
    position.set(x,y,z);scale.set(sx,sy,sz);euler.set(rx,ry,rz);rotation.setFromEuler(euler);
    matrix.compose(position,rotation,scale);batches.get(key).matrices.push(matrix.clone());
  }
  const box=(mat,x,y,z,w,h,d,ry=0)=>shape('box',mat,x,y,z,w,h,d,0,ry);
  const cylinder=(mat,x,y,z,r,h,ry=0)=>shape('cylinder',mat,x,y,z,r,h,r,0,ry);
  const sphere=(mat,x,y,z,xr,yr= xr,zr=xr)=>shape('sphere',mat,x,y,z,xr,yr,zr);
  function beam(mat,a,b,width=.1,depth=width) {
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),direction=end.clone().sub(start);
    rotation.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.clone().normalize());
    position.copy(start).add(end).multiplyScalar(.5);scale.set(width,direction.length(),depth);
    matrix.compose(position,rotation,scale);
    const key=`box:${mat.uuid}`;if(!batches.has(key))batches.set(key,{geometry:geometry.box,material:mat,matrices:[]});
    batches.get(key).matrices.push(matrix.clone());
  }
  function canvasTexture(w,h,draw) {
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    draw(canvas.getContext('2d'),w,h);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;textures.add(texture);return texture;
  }
  function surfaceTexture(kind) {
    return canvasTexture(512,512,(ctx,w,h)=>{
      ctx.fillStyle=kind==='plaster'?'#c1bdae':kind==='asphalt'?'#868d8c':'#b3b8af';ctx.fillRect(0,0,w,h);
      for(let i=0;i<16000;i++) {
        const shade=Math.floor(60+random()*170);ctx.fillStyle=`rgba(${shade},${shade},${shade},${.035+random()*.09})`;
        ctx.fillRect(random()*w,random()*h,1+random()*3,1+random()*3);
      }
      if(kind==='tiles') {
        ctx.strokeStyle='#5d71635c';ctx.lineWidth=2;
        for(let y=0;y<=h;y+=64){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();
          const offset=y%128===0?0:64;
          for(let x=offset;x<=w;x+=128){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y+64);ctx.stroke();}}
        ctx.strokeStyle='#e4e4d54d';ctx.lineWidth=1;ctx.strokeRect(1,1,w-2,h-2);
      }
      if(kind==='asphalt') {
        ctx.strokeStyle='#505c5c42';ctx.lineWidth=1;
        for(let i=0;i<10;i++){let x=random()*w,y=random()*h;ctx.beginPath();ctx.moveTo(x,y);
          for(let j=0;j<5;j++){x+=random()*40-20;y+=random()*30;ctx.lineTo(x,y);}ctx.stroke();}
      }
    });
  }
  let palette;
  function sign(text,subtitle,w,h,x,y,z,ry=0,color='#d9dfc7') {
    const map=canvasTexture(512,160,(ctx)=>{
      ctx.fillStyle=theme.night?'#233e43':'#38584e';ctx.fillRect(0,0,512,160);
      ctx.strokeStyle='#a8ba9677';ctx.lineWidth=3;ctx.strokeRect(9,9,494,142);
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;
      ctx.font='500 58px "Microsoft YaHei",sans-serif';ctx.fillText(text,256,67);
      ctx.globalAlpha=.65;ctx.font='18px Georgia,serif';ctx.fillText(subtitle,256,121);
    });
    const mat=basic(0xffffff,{map,toneMapped:false});
    shape('plane',mat,x,y,z,w,h,1,0,ry);
  }
  function arc(mat,cx,cy,cz,radius,rise,width=.15,depth=.18,ry=0) {
    const segments=compact?14:22;
    const point=angle=>[cx+Math.cos(angle)*radius*Math.cos(ry),cy+Math.sin(angle)*rise,cz-Math.cos(angle)*radius*Math.sin(ry)];
    for(let i=0;i<segments;i++)beam(mat,point(i/segments*Math.PI),point((i+1)/segments*Math.PI),width,depth);
  }
  function floor() {
    const texture=surfaceTexture(theme.family==='street'?'asphalt':'tiles');
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(theme.family==='street'?9:8,12);
    const ground=material(theme.ground,{map:texture,roughness:theme.night ? .46 : .88,metalness:theme.night?.12:.02});
    box(ground,0,-.095,-8,76,.16,88);
    const path=palette.stone;
    if(theme.family==='street') {
      box(path,-9,-.015,-9,3.6,.15,54);box(path,9,-.015,-9,3.6,.15,54);
      for(const side of [-1,1]){
        box(palette.kerb,side*7.15,.02,-10,.19,.17,56);
        box(palette.dark,side*6.94,-.001,-10,.08,.012,56);
        for(let z=-27;z<8;z+=3)for(let k=0;k<7;k++)box(palette.metal,side*6.86,.005,z+k*.085,.28,.018,.034);
      }
      if(currentId==='blue-hour') {
        for(const x of [-.92,.92]){box(palette.rail,x,-.003,-13,.046,.03,65);box(palette.dark,x+.055,-.006,-13,.04,.02,65);}
        for(let z=-18;z<8;z+=2.1)box(palette.paint,0,-.007,z,.12,.012,.85);
      } else {
        // A worn pedestrian crossing is a street feature, not a tactical grid.
        for(let x=-5.7;x<6;x+=1.25)box(palette.paint,x,.001,-8.9,.58,.012,1.5);
      }
    } else {
      box(palette.inlay,-6.8,-.007,-9,.10,.012,52);box(palette.inlay,6.8,-.007,-9,.10,.012,52);
      for(let z=-27;z<10;z+=3.2){box(palette.inlay,0,-.008,z,13.6,.01,.045);}
      if(theme.family==='school') {
        shape('torus',palette.inlay,0,.002,-1.5,5.9,5.9,5.9,Math.PI/2);
        shape('torus',palette.inlay,0,.001,-1.5,6.15,6.15,6.15,Math.PI/2);
        for(let i=0;i<8;i++){const angle=i*TAU/8;box(palette.inlay,Math.sin(angle)*5.7,.008,-1.5+Math.cos(angle)*5.7,.12,.012,.65,-angle);}
      }
    }
  }
  function lamp(x,z,height=4.3) {
    cylinder(palette.metal,x,.14,z,.19,.28);cylinder(palette.metal,x,height/2,z,.065,height);
    box(palette.metal,x,height-.15,z,.18,.08,.75);
    box(palette.metal,x,height-.46,z+.28,.48,.12,.48);
    box(palette.lamp,x,height-.26,z+.28,.32,.34,.32);
    shape('cone',palette.metal,x,height+.02,z+.28,.39,.23,.39);
    cylinder(palette.metal,x,height+.19,z+.28,.04,.16);
    // Soft modeled light pool, no expensive per-lamp realtime shadow light.
    if(theme.night)shape('circle',palette.lightPool,x,.006,z+.22,1.15,1.15,1, -Math.PI/2);
  }
  function bench(x,z,ry=0) {
    const local=(lx,ly,lz,mat,w,h,d)=>box(mat,x+lx*Math.cos(ry)+lz*Math.sin(ry),ly,z-lx*Math.sin(ry)+lz*Math.cos(ry),w,h,d,ry);
    for(let i=0;i<4;i++)local(0,.57,-.25+i*.16,palette.wood,2.0,.075,.12);
    for(let i=0;i<3;i++)local(0,.88+i*.17,-.37,palette.wood,2.0,.11,.08);
    for(const side of [-1,1]){local(side*.72,.29,0,palette.metal,.08,.55,.62);local(side*.72,.88,-.4,palette.metal,.07,.85,.07);}
  }
  function planter(x,z,tree=false) {
    box(palette.planter,x,.25,z,1.5,.5,1.5);box(palette.soil,x,.51,z,1.27,.04,1.27);
    if(!tree) {
      for(let i=0;i<5;i++)sphere(i%2?palette.leaf:palette.leafLight,x+(random()-.5)*.8,.68+random()*.3,z+(random()-.5)*.8,.45,.33,.4);
      return;
    }
    cylinder(palette.wood,x,1.78,z,.15,2.6);beam(palette.wood,[x,2.2,z],[x+.75,3.25,z-.2],.14);
    for(let i=0;i<(compact?4:7);i++) {
      const angle=i*2.4;
      sphere(i%3?palette.leaf:palette.leafLight,x+Math.cos(angle)*.63,3.25+Math.sin(i*1.6)*.5,z+Math.sin(angle)*.6,.95,.65,.83);
    }
    const branch=new THREE.Mesh(geometry.sphere,palette.leafLight);branch.scale.set(.82,.48,.65);branch.position.set(x+.55,3.7,z+.45);world.add(branch);
    motions.push({kind:'canopy',node:branch,base:branch.position.clone(),phase:random()*TAU});
  }
  function facade(x,z,w,h,depth,color,index,ry=0,{shop=true}={}) {
    const wall=palette.walls[color%palette.walls.length];
    const place=(lx,ly,lz,mat,a,b,c)=>box(mat,x+lx*Math.cos(ry)+lz*Math.sin(ry),ly,z-lx*Math.sin(ry)+lz*Math.cos(ry),a,b,c,ry);
    const front=depth/2;
    place(0,h/2,0,wall,w,h,depth);place(0,.4,front+.07,palette.stone,w,.8,.18);
    place(0,h-.12,0,palette.trim,w+.28,.24,depth+.2);
    place(0,h+.12,0,palette.roof,w+.52,.26,depth+.43);
    place(0,2.5,front+.11,palette.stone,w+.08,.16,.22);
    for(const lx of [-w/2+.18,w/2-.18])place(lx,h/2,front+.09,palette.stone,.19,h,.16);
    const columns=Math.max(2,Math.floor(w/1.55));
    for(let floor=3.25;floor<h-.6;floor+=1.8)for(let col=0;col<columns;col++){
      const lx=-w/2+(col+.5)*w/columns;
      place(lx,floor,front+.13,palette.trim,.86,1.2,.10);
      place(lx,floor,front+.195,(index+col+Math.floor(floor))%3===0?palette.windowLit:palette.window,.67,1.02,.025);
      place(lx,floor,front+.23,palette.frame,.032,1.05,.05);place(lx,floor,front+.23,palette.frame,.70,.035,.05);
      place(lx,floor-.65,front+.19,palette.stone,1.02,.1,.26);
    }
    if(shop){
      place(0,1.29,front+.15,palette.dark,w-.62,2.08,.1);
      for(const lx of [-w*.28,w*.28]){
        place(lx,1.2,front+.22,palette.storeGlass,w*.28,1.65,.035);
        for(let shelf=.6;shelf<1.8;shelf+=.42){place(lx,shelf,front+.24,palette.wood,w*.26,.035,.08);
          for(let book=0;book<4;book++)place(lx-w*.095+book*w*.055,shelf+.11,front+.26,book%2?palette.clay:palette.paper,w*.03,.18,.06);}
      }
      place(0,1.1,front+.27,palette.trim,.68,2.1,.14);place(0,1.17,front+.36,palette.windowLit,.48,1.55,.025);
      place(.23,1.06,front+.4,palette.brass,.04,.14,.04);
      for(let stripe=0;stripe<8;stripe++){
        const lx=-w*.47+(stripe+.5)*w*.94/8;
        // Sloped striped awning: tangible canopy with individual hanging trim.
        const mat=stripe%2?palette.canvas:palette.canvasLight;
        const nx=x+lx*Math.cos(ry)+(front+.65)*Math.sin(ry),nz=z-lx*Math.sin(ry)+(front+.65)*Math.cos(ry);
        shape('box',mat,nx,2.61,nz,w*.94/8,.055,1.2,-.17,ry);
        place(lx,2.44,front+1.2,mat,w*.94/8,.22,.045);
      }
    } else {
      place(0,1.3,front+.1,palette.trim,1.35,2.6,.15);place(0,1.24,front+.2,palette.wood,1.13,2.4,.08);
      for(const lx of [-.27,.27])place(lx,1.65,front+.26,palette.storeGlass,.4,1.1,.04);
    }
    return {x:x+(front+.28)*Math.sin(ry),z:z+(front+.28)*Math.cos(ry),ry};
  }
  function street() {
    const shops=[['昨日书店','YESTER · BOOKS'],['回声咖啡','ECHO COFFEE'],['旧街邮局','OLD TOWN POST'],['雨巷花房','RAINY LANE']];
    for(let i=0;i<4;i++){
      const x=(i-1.5)*5.8,h=[7.6,9.2,8.4,7.2][i];
      const face=facade(x,-18,5.6,h,5,i,i);
      sign(...shops[i],4.2,.88,face.x,3.0,face.z+.03);
    }
    for(const side of [-1,1])for(let i=0;i<3;i++){
      const z=-10.3-i*5.7,ry=-side*Math.PI/2;
      const face=facade(side*12.35,z,5.45,6.2+i*.85,5,(i+(side>0?2:0))%4,i+2,ry);
      if(i<2)sign(i?'旧时照相':'街角杂货',i?'FILM & MEMORY':'CORNER STORE',3.5,.72,face.x,2.99,face.z,ry);
    }
    for(const side of [-1,1]){
      for(const z of [-11,-3.4,3.8])lamp(side*7.9,z);
      planter(side*9,-5,true);planter(side*8.8,1.1,false);
      bench(side*9.1,-1.8,-side*Math.PI/2);
      // Window flower boxes and a low bicycle rack imply an inhabited street.
      for(let i=0;i<4;i++){
        const x=side*8.8,z=-13+i*.32;
        arc(palette.metal,x,.42,z,.23,.35,.035,.035,Math.PI/2);
      }
    }
    // Remote rooflines, chimneys and cable lines deepen the street without a backdrop image.
    for(let i=0;i<9;i++){
      const h=7+random()*7;
      box(palette.distant,(i-4)*5.9,h/2,-29-random()*7,5.4,h,6);
      box(palette.roof,(i-4)*5.9,h+.18,-29-random()*5,5.7,.3,6.2);
      cylinder(palette.distant,(i-4)*5.9+1.3,h+.65,-29,.22,1.4);
    }
    for(let cable=0;cable<2;cable++){
      let previous=[-11,7.2,-12-cable*7];
      for(let i=1;i<=18;i++){
        const t=i/18,next=[-11+t*22,7.2-Math.sin(t*Math.PI)*1.5,-12-cable*7];beam(palette.wire,previous,next,.018,.018);previous=next;
      }
    }
    // A small shop pennant sways, far outside the playable circle.
    flag(-8.8,3.15,-9.1,palette.canvas);
  }
  function flag(x,y,z,mat) {
    beam(palette.metal,[x,y+.7,z],[x+.7,y+.7,z],.045);
    const cloth=new THREE.Mesh(new THREE.PlaneGeometry(.68,.9,4,5),mat);
    cloth.position.set(x+.35,y+.2,z);cloth.material.side=THREE.DoubleSide;
    world.add(cloth);geometries.add(cloth.geometry);motions.push({kind:'cloth',node:cloth,base:cloth.position.clone(),phase:random()*TAU});
  }
  function arcade() {
    for(const side of [-1,1]){
      box(palette.stone,side*9,-.015,-10,3.8,.12,52);
      for(let i=0;i<6;i++){
        const z=2-i*4.3;
        cylinder(palette.stone,side*8.1,1.95,z,.21,3.9);cylinder(palette.trim,side*8.1,.2,z,.35,.4);
        box(palette.trim,side*8.1,3.95,z,.6,.22,.6);
        box(palette.trim,side*10.6,4.55,z,.14,.14,4.35);
        beam(palette.trim,[side*8.1,4,z],[side*11.15,5.35,z],.12,.12);
        shape('box',palette.glass,side*9.55,4.67,z-1.9,3.35,.035,4.1,0,0,side*.40);
        if(i<5)arc(palette.trim,side*8.1,2.75,z-2.15,2.15,1.4,.11,.12,Math.PI/2);
      }
      for(let i=0;i<3;i++)facade(side*13,-8-i*7,6.7,6.3,4.3,i,i,-side*Math.PI/2,{shop:i%2===0});
      for(const z of [-9.8,-1.5]){planter(side*8.9,z,z<-5);lamp(side*7.5,z+2,3.8);}
      bench(side*9,-5.5,-side*Math.PI/2);
    }
    // A full, connected glass arch frames the vanishing point, not the units.
    for(const x of [-7.4,7.4]){box(palette.stone,x,2.5,-14.2,.65,5,.65);box(palette.trim,x,5.1,-14.2,.85,.25,.9);}
    for(const z of [-14.2,-16.6,-19])arc(palette.trim,0,5.1,z,7.4,3.25,.16,.20);
    for(let i=0;i<=12;i++){
      const angle=i/12*Math.PI;
      beam(palette.trim,[Math.cos(angle)*7.4,5.1+Math.sin(angle)*3.25,-14.2],[Math.cos(angle)*7.4,5.1+Math.sin(angle)*3.25,-19],.075,.075);
    }
    for(let i=0;i<12;i++){
      const a=i/12*Math.PI,b=(i+1)/12*Math.PI;
      const path=new THREE.BufferGeometry();
      const x1=Math.cos(a)*7.4,y1=5.1+Math.sin(a)*3.25,x2=Math.cos(b)*7.4,y2=5.1+Math.sin(b)*3.25;
      path.setAttribute('position',new THREE.Float32BufferAttribute([x1,y1,-14.2,x2,y2,-14.2,x1,y1,-19,x2,y2,-14.2,x2,y2,-19,x1,y1,-19],3));
      path.computeVertexNormals();geometries.add(path);world.add(new THREE.Mesh(path,palette.glass));
    }
    sign('交 会 回 廊','THE CONFLUENCE',4.2,.9,0,4.5,-18.8);
    // Rear stairs and landing lead into the arcade, beyond the enemy positions.
    for(let i=0;i<6;i++)box(palette.stone,0,.1+i*.12,-20-i*.4,7,.20+i*.24,.4);
    for(const side of [-1,1])for(let i=0;i<6;i++)beam(palette.trim,[side*3.7,.1+i*.12,-20-i*.4],[side*3.7,1.05+i*.12,-20-i*.4],.05);
    for(const side of [-1,1])beam(palette.brass,[side*3.7,1.1,-19.8],[side*3.7,1.8,-22.2],.055);
    facade(0,-28,18,8.5,5,1,3,0,{shop:false});
    flag(8,3.1,-10,palette.canvas);
  }
  function school() {
    const main=facade(0,-20,18.2,8.5,5,0,1,0,{shop:false});
    sign('星 校','STELLAR ACADEMY',3.8,.9,main.x,3.8,main.z+.05);
    // Clock tower and a real clock face: hands are articulated geometry.
    box(palette.walls[1],0,8.5,-21.8,3.9,5.7,4.0);
    box(palette.trim,0,11.4,-21.8,4.35,.22,4.4);
    shape('cone',palette.roof,0,12.1,-21.8,3.15,1.65,3.15,0,Math.PI/4);
    const dialMat=basic(0xe2dcc2,{map:canvasTexture(256,256,(ctx)=>{
      ctx.fillStyle='#e2dcc2';ctx.fillRect(0,0,256,256);ctx.strokeStyle='#476458';ctx.lineWidth=5;
      ctx.beginPath();ctx.arc(128,128,112,0,TAU);ctx.stroke();
      for(let i=0;i<12;i++){const a=i*TAU/12;ctx.beginPath();ctx.moveTo(128+Math.sin(a)*91,128-Math.cos(a)*91);ctx.lineTo(128+Math.sin(a)*103,128-Math.cos(a)*103);ctx.stroke();}
    })});
    shape('circle',dialMat,0,9.15,-19.77,1.03,1.03,1);
    const clock=new THREE.Group();clock.position.set(0,9.15,-19.72);world.add(clock);
    for(const [length,width,angle]of[[.62,.075,.8],[.83,.045,-.5]]){
      const pivot=new THREE.Group(),hand=new THREE.Mesh(geometry.box,palette.trim);
      hand.scale.set(width,length,.035);hand.position.y=length*.33;pivot.add(hand);pivot.rotation.z=angle;clock.add(pivot);
      motions.push({kind:'clock',node:pivot,phase:angle,speed:length<.7?.0006:.007});
    }
    for(const side of [-1,1]){
      for(let i=0;i<3;i++)facade(side*13.2,-8-i*6,5.8,6.7,4.5,i+1,i,-side*Math.PI/2,{shop:false});
      for(const z of [-8.5,-1.5,5.3])planter(side*9.3,z,true);
      for(const z of [-5.8,2.2]){lamp(side*7.7,z,4.25);bench(side*9.3,z,-side*Math.PI/2);}
      box(palette.stone,side*9,.15,-13.5,3.5,.3,3.2);
      for(let i=0;i<5;i++)sphere(palette.leaf,side*9+(random()-.5)*2,.65,-13.5+(random()-.5)*2,.66,.5,.65);
    }
    // Repeating campus arcades in the rear courtyard.
    for(let i=0;i<6;i++){
      const x=(i-2.5)*3.1;
      box(palette.stone,x,1.75,-15.3,.24,3.5,.3);
      if(i<5)arc(palette.stone,x+1.55,2.35,-15.3,1.55,1.18,.21,.27);
    }
    box(palette.stone,0,3.64,-15.3,16,.25,.55);
    for(let x=-7.7;x<8;x+=.6){box(palette.trim,x,4.25,-15.3,.045,1,.045);}
    box(palette.trim,0,4.75,-15.3,16,.08,.08);
    // Pennants belong to the school facade, not the combat area.
    for(const side of [-1,1])flag(side*5.9,4.1,-17.1,palette.canvas);
  }
  function particlesForScene() {
    const rain=theme.weather==='rain',leaves=theme.weather==='leaves';
    const count=compact?(rain?90:24):(rain?180:48),positions=new Float32Array(count*(rain?6:3));
    const origins=[];
    for(let i=0;i<count;i++)origins.push({x:(random()-.5)*34,y:random()*12,z:-25+random()*33,phase:random()*TAU,speed:.25+random()*.55});
    const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.BufferAttribute(positions,3));geometries.add(geom);
    let node;
    if(rain){
      const mat=new THREE.LineBasicMaterial({color:0xc0d3d6,transparent:true,opacity:.25,depthWrite:false});materials.add(mat);node=new THREE.LineSegments(geom,mat);
    }else{
      const leafMap=canvasTexture(32,32,ctx=>{
        ctx.clearRect(0,0,32,32);ctx.fillStyle=leaves?'#e6cd8a':'#e5efcf';ctx.beginPath();ctx.ellipse(16,16,leaves?6:4,leaves?10:4,.5,0,TAU);ctx.fill();
      });
      const mat=new THREE.PointsMaterial({color:leaves?0xd7be7d:0xd9e6cc,map:leafMap,size:leaves?.19:.075,transparent:true,opacity:leaves?.75:.45,depthWrite:false,alphaTest:.04});materials.add(mat);node=new THREE.Points(geom,mat);
    }
    node.name=`environment-${theme.weather}`;world.add(node);particles={node,positions,origins,rain,leaves};
    updateParticles(0);
  }
  function updateParticles(t) {
    if(!particles)return;
    const {positions,origins,rain,leaves,node}=particles;
    for(let i=0;i<origins.length;i++){
      const p=origins[i],speed=rain?7:leaves?.6:.12;
      const y=((p.y-t*speed*p.speed)%12+12)%12;
      const x=p.x+Math.sin(t*.36+p.phase)*(rain?.1:.7);
      const offset=i*(rain?6:3);positions[offset]=x;positions[offset+1]=y;positions[offset+2]=p.z+Math.cos(t*.23+p.phase)*.3;
      if(rain){positions[offset+3]=x-.09;positions[offset+4]=y+.48;positions[offset+5]=positions[offset+2];}
    }
    node.geometry.attributes.position.needsUpdate=true;
  }
  function flushBatches() {
    for(const batch of batches.values()){
      const mesh=new THREE.InstancedMesh(batch.geometry,batch.material,batch.matrices.length);
      batch.matrices.forEach((transform,index)=>mesh.setMatrixAt(index,transform));
      mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.castShadow=!batch.material.transparent && !batch.material.isMeshBasicMaterial;
      mesh.receiveShadow=!batch.material.isMeshBasicMaterial;mesh.name='environment-static-batch';world.add(mesh);
    }
    stats.staticBatches=batches.size;
    stats.instances=[...batches.values()].reduce((sum,batch)=>sum+batch.matrices.length,0);
    batches.clear();
  }
  function clear() {
    if(world){scene.remove(world);world.traverse(node=>{if(node.isInstancedMesh)node.dispose();if(node.isLight && node.shadow)node.shadow.dispose();});}
    for(const resource of geometries)resource.dispose();for(const resource of materials)resource.dispose();for(const resource of textures)resource.dispose();
    world=null;materials=new Set();geometries=new Set();textures=new Set();batches=new Map();motions=[];particles=null;time=0;
  }
  function setLevel(level) {
    if(disposed)return;
    const next=BATTLE_ENVIRONMENTS[level?.environment]?level.environment:'old-town';
    if(currentId===next && world)return;
    clear();currentId=next;theme=BATTLE_ENVIRONMENTS[next];rngState.random=seeded(theme.seed);
    world=new THREE.Group();world.name=`battle-environment:${next}`;
    geometry={box:new THREE.BoxGeometry(1,1,1),cylinder:new THREE.CylinderGeometry(1,1,1,compact?8:12),
      cone:new THREE.ConeGeometry(1,1,4),sphere:new THREE.IcosahedronGeometry(1,compact?0:1),
      plane:new THREE.PlaneGeometry(1,1),circle:new THREE.CircleGeometry(1,compact?24:40),torus:new THREE.TorusGeometry(1,.004,4,compact?48:80)};
    Object.values(geometry).forEach(item=>geometries.add(item));
    const plaster=surfaceTexture('plaster');plaster.wrapS=plaster.wrapT=THREE.RepeatWrapping;plaster.repeat.set(2,2);
    palette={
      walls:theme.wall.map(color=>material(color,{map:plaster})),trim:material(theme.trim),
      stone:material(theme.night?0x7d8d8d:0xb5b9a7),kerb:material(theme.night?0x74837e:0xbbbdac),
      dark:material(0x293a3b),metal:material(0x354c4d,{metalness:.48,roughness:.57}),
      roof:material(theme.night?0x354a5a:0x5a6d65),wood:material(0x685c48),brass:material(theme.accent,{metalness:.5,roughness:.5}),
      leaf:material(theme.family==='school'?0x868a53:0x536e57),leafLight:material(theme.family==='school'?0xb0a668:0x718b66),
      soil:material(0x424a3c),planter:material(theme.night?0x636e72:0xa39c88),
      window:material(theme.night?0x344956:0x517570,{metalness:.3,roughness:.32}),
      windowLit:material(0xc5bb88,{emissive:0xffcf8b,emissiveIntensity:theme.night?.45:.12,roughness:.38}),
      storeGlass:material(theme.night?0x475c57:0x4d726a,{metalness:.35,roughness:.22}),
      glass:material(theme.night?0x8faab4:0xa1c7c3,{transparent:true,opacity:compact?.16:.23,side:THREE.DoubleSide,depthWrite:false,roughness:.24,metalness:.1}),
      frame:material(0xadc0ac),canvas:material(theme.family==='school'?0x566f65:0x587b72),canvasLight:material(0xc5c6a7),
      lamp:material(0xffe4ab,{emissive:0xffc77d,emissiveIntensity:theme.night?1.1:.28}),
      lightPool:basic(0xeac994,{transparent:true,opacity:.08,depthWrite:false}),
      rail:material(0x9eaca7,{metalness:.8,roughness:.35}),paint:material(0xc0baa1),inlay:material(theme.accent,{roughness:.72}),
      wire:material(0x354b4c),distant:material(theme.night?0x3e5260:0x889d98),clay:material(0x9d7e68),paper:material(0xb4b58e),
    };
    scene.background=new THREE.Color(theme.sky);scene.fog=new THREE.Fog(theme.fog,theme.fogNear,theme.fogFar);
    const hemisphere=new THREE.HemisphereLight(theme.night?0x9eb7d6:0xdcebd6,theme.night?0x34443d:0x777b64,theme.ambient);world.add(hemisphere);
    const sun=new THREE.DirectionalLight(theme.sun,theme.sunIntensity);sun.position.set(-9,16,7);sun.castShadow=true;
    sun.shadow.mapSize.set(compact?512:1024,compact?512:1024);Object.assign(sun.shadow.camera,{left:-17,right:17,top:20,bottom:-18,near:1,far:65});
    sun.shadow.bias=-.0004;sun.shadow.normalBias=.035;sun.target.position.set(0,0,-6);world.add(sun,sun.target);
    if(theme.night){const fill=new THREE.PointLight(0xffd4a0,32,24,2);fill.position.set(-7.4,3,-7);world.add(fill);}
    floor();if(theme.family==='street')street();else if(theme.family==='arcade')arcade();else school();
    particlesForScene();flushBatches();scene.add(world);
    world.userData={environment:next,family:theme.family,name:theme.name};
    stats.id=next;stats.family=theme.family;stats.name=theme.name;stats.weather=theme.weather;stats.dynamicObjects=motions.length+1;
    stats.elapsed=0;stats.compact=compact;stats.shadowSize=compact?512:1024;
    return stats;
  }
  function update(delta,{active=true,reducedMotion=false}={}) {
    if(!world || !active || reducedMotion)return;
    time+=Math.min(Math.max(delta,0),.05);
    for(const motion of motions){
      if(motion.kind==='canopy'){motion.node.rotation.z=Math.sin(time*.7+motion.phase)*.025;motion.node.position.x=motion.base.x+Math.sin(time*.55+motion.phase)*.045;}
      if(motion.kind==='cloth'){motion.node.rotation.y=Math.sin(time*1.15+motion.phase)*.14;motion.node.rotation.x=Math.sin(time*.8+motion.phase)*.035;}
      if(motion.kind==='clock')motion.node.rotation.z=motion.phase-time*motion.speed;
    }
    updateParticles(time);
    if(theme.night)palette.lamp.emissiveIntensity=1.08+Math.sin(time*.65)*.025;
    stats.elapsed=time;
  }
  return {setLevel,update,get stats(){return {...stats};},get theme(){return theme;},
    dispose(){if(disposed)return;clear();disposed=true;currentId='';scene.background=savedBackground;scene.fog=savedFog;}};
}
