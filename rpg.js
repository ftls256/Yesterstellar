import {SCHOOL, distance, findPath, interactionAt} from './rpg-map.js';
import {makeSchoolBackground, drawPlanter, drawStudent, drawDestination, drawAtmosphere} from './rpg-art.js';
import {readFormation,changeFormation,saveFormation,OPENING_LIMIT,DECK_LIMIT} from './rpg-formation.js';
import {battleRoster} from './gacha.js';
import {buildProfile} from './battle-data.js';
import {isReducedMotion} from './motion-preference.js';

const $=id=>document.getElementById(id);
const app=$('rpg-app'), room=$('classroom'), hall=$('corridor'), canvas=$('world'), ctx=canvas.getContext('2d',{alpha:false});
const roomArt=$('classroom-art'), transition=$('transition'), fx=transition.getContext('2d',{alpha:false});
const small=document.createElement('canvas'), smallCtx=small.getContext('2d');
const door=SCHOOL.interactions[0],planter=SCHOOL.obstacles.find(o=>o.kind==='planter');
const corridorArt=$('corridor-art'),leave=$('leave-room');
let background;
function prepareCorridor(){
  if(!corridorArt.naturalWidth){
    leave.firstElementChild.textContent='重新加载';
    leave.disabled=false;
    return;
  }
  background=makeSchoolBackground(SCHOOL,corridorArt);
  leave.firstElementChild.textContent='离开';
  leave.disabled=false;
}
corridorArt.addEventListener('load',prepareCorridor);
corridorArt.addEventListener('error',prepareCorridor);
if(corridorArt.complete)prepareCorridor();
const menu=$('explore-menu'), formation=$('formation-dialog'), doorLabel=$('door-label');
let scene='classroom', changing=false, camera=0, viewWidth=640, frameTime=performance.now();
let player={...SCHOOL.spawn,facing:'down'}, path=[], destination=null, pending=null;
const speed=112, clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
function reduced(){return isReducedMotion()||matchMedia('(prefers-reduced-motion: reduce)').matches;}
function setStatus(message){if($('travel-text').textContent!==message)$('travel-text').textContent=message;}
function resetPlayer(){player={...SCHOOL.spawn,facing:'down'};path=[];destination=null;pending=null;camera=targetCamera();setStatus('点击地面移动 · 点击教室门进入');}
function targetCamera(){return clamp(player.x-viewWidth*.48,0,SCHOOL.width-viewWidth);}
function resize(){
  const rect=app.getBoundingClientRect();viewWidth=clamp(Math.round(rect.width/Math.max(1,rect.height)*SCHOOL.height),1,SCHOOL.width);
  canvas.width=viewWidth;canvas.height=SCHOOL.height;ctx.imageSmoothingEnabled=false;
  transition.width=Math.max(1,Math.round(rect.width));transition.height=Math.max(1,Math.round(rect.height));fx.imageSmoothingEnabled=false;
  camera=targetCamera();if(scene==='corridor')render(performance.now());
}
new ResizeObserver(resize).observe(app);resize();
function updateDoorLabel(){
  const x=door.approach.x-Math.round(camera),visible=x>14&&x<viewWidth-14;
  doorLabel.hidden=!visible;
  if(visible){doorLabel.style.left=`${x/viewWidth*100}%`;doorLabel.style.top=`${(door.hit.y-4)/SCHOOL.height*100}%`;}
}
function render(t){
  const cam=Math.round(camera),quiet=reduced(),ambientTime=quiet?0:t;ctx.imageSmoothingEnabled=false;
  ctx.drawImage(background,cam,0,viewWidth,SCHOOL.height,0,0,viewWidth,SCHOOL.height);
  ctx.save();ctx.translate(-cam,0);
  drawAtmosphere(ctx,cam,viewWidth,ambientTime);
  if(destination)drawDestination(ctx,destination,ambientTime,Boolean(pending));
  const visible=planter.x+planter.w+10>cam&&planter.x-10<cam+viewWidth;
  const behind=player.y<planter.y+planter.h;
  if(visible&&!behind)drawPlanter(ctx,planter,ambientTime);
  drawStudent(ctx,player,t,path.length>0&&!menu.open&&!formation.open&&!changing,quiet);
  if(visible&&behind)drawPlanter(ctx,planter,ambientTime);
  ctx.restore();
  updateDoorLabel();
}
function setScene(next){
  scene=next;app.dataset.scene=next;room.hidden=scene!=='classroom';hall.hidden=scene!=='corridor';
  if(next==='corridor'){resetPlayer();render(performance.now());}else{path=[];destination=null;pending=null;}
}
function paintScene(target,w,h,which){
  target.fillStyle='#20332f';target.fillRect(0,0,w,h);
  if(which==='corridor'){target.drawImage(canvas,0,0,w,h);return;}
  if(roomArt.complete&&roomArt.naturalWidth){const scale=Math.max(w/roomArt.naturalWidth,h/roomArt.naturalHeight),iw=roomArt.naturalWidth*scale,ih=roomArt.naturalHeight*scale;target.drawImage(roomArt,(w-iw)/2,(h-ih)/2,iw,ih);}
}
function transitionTo(next){
  if(changing||scene===next)return;
  changing=true;room.inert=true;hall.inert=true;path=[];destination=null;pending=null;
  if(reduced()){setScene(next);finish();return;}
  transition.hidden=false;const first=scene,start=performance.now(),duration=940;let swapped=false;
  function frame(now){
    const progress=clamp((now-start)/duration,0,1),firstHalf=progress<.5;
    if(!firstHalf&&!swapped){swapped=true;setScene(next);}
    const amount=firstHalf?progress*2:(1-progress)*2;
    const block=Math.max(1,Math.round(1+Math.pow(amount,1.6)*35)),w=transition.width,h=transition.height;
    small.width=Math.max(1,Math.ceil(w/block));small.height=Math.max(1,Math.ceil(h/block));smallCtx.imageSmoothingEnabled=(firstHalf?first:next)==='classroom';
    paintScene(smallCtx,small.width,small.height,firstHalf?first:next);fx.imageSmoothingEnabled=false;fx.drawImage(small,0,0,w,h);
    // A checker of soft-dark tiles closes over the coarse pixels at the midpoint.
    fx.fillStyle=`rgba(16,34,35,${Math.pow(amount,2)*.88})`;fx.fillRect(0,0,w,h);
    const cell=Math.max(12,Math.round(Math.min(w,h)/24));
    fx.fillStyle='#172d2e';for(let y=0;y<h;y+=cell)for(let x=0;x<w;x+=cell){const threshold=((Math.floor(x/cell)*17+Math.floor(y/cell)*29)%23)/23;if(amount>.65+threshold*.33)fx.fillRect(x,y,cell,cell);}
    if(progress<1)requestAnimationFrame(frame);else finish();
  }
  requestAnimationFrame(frame);
  function finish(){transition.hidden=true;changing=false;room.inert=false;hall.inert=false;if(next==='corridor')canvas.focus({preventScroll:true});else $('leave-room').focus({preventScroll:true});}
}
leave.addEventListener('click',()=>{
  if(background)return transitionTo('corridor');
  leave.disabled=true;
  corridorArt.src='assets/rpg/corridor.png';
});
function travelTo(point,interaction=null){
  if(changing||scene!=='corridor'||menu.open||formation.open)return;
  const result=findPath(SCHOOL,player,point,{exact:Boolean(interaction)});
  if(!result){path=[];destination=null;pending=null;setStatus('无法到达这里，请选择其他位置');return;}
  path=result.points;destination=result.destination;pending=interaction;
  setStatus(interaction?`正在前往${interaction.label.replace('返回','')}`:result.exact?'正在移动…':'正在前往最近的可通行位置');
  if(!path.length)arrive();
}
function arrive(){
  destination=null;const interaction=pending;pending=null;
  if(interaction&&distance(player,interaction.approach)<1){transitionTo(interaction.destination);return;}
  setStatus('点击地面移动 · 点击教室门进入');
}
function advance(dt){
  if(!path.length)return;
  let budget=speed*dt;
  while(path.length&&budget>0){
    const target=path[0],dx=target.x-player.x,dy=target.y-player.y,d=Math.hypot(dx,dy);
    if(d>.02)player.facing=Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'up':'down');
    if(d<=budget){player.x=target.x;player.y=target.y;budget-=d;path.shift();}else{player.x+=dx/d*budget;player.y+=dy/d*budget;budget=0;}
  }
  if(!path.length)arrive();
}
function tick(now){
  const dt=Math.min(.05,Math.max(0,(now-frameTime)/1000));frameTime=now;
  if(scene==='corridor'){
    if(!changing&&!menu.open&&!formation.open){advance(dt);camera=reduced()?targetCamera():camera+(targetCamera()-camera)*(1-Math.exp(-dt*8));}
    if(scene==='corridor')render(now);
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
canvas.addEventListener('pointerup',event=>{
  if(!event.isPrimary||event.button!==0)return;
  const box=canvas.getBoundingClientRect();const p={x:Math.round(camera)+(event.clientX-box.left)/box.width*viewWidth,y:(event.clientY-box.top)/box.height*SCHOOL.height};
  const hit=interactionAt(SCHOOL,p);travelTo(hit?hit.approach:p,hit);
});
canvas.addEventListener('pointermove',event=>{
  const box=canvas.getBoundingClientRect(),p={x:Math.round(camera)+(event.clientX-box.left)/box.width*viewWidth,y:(event.clientY-box.top)/box.height*SCHOOL.height};
  canvas.style.cursor=interactionAt(SCHOOL,p)?'pointer':'crosshair';
});
doorLabel.addEventListener('click',()=>travelTo(door.approach,door));
$('menu-button').addEventListener('click',()=>{if(!changing)menu.showModal();});
$('resume-exploration').addEventListener('click',()=>menu.close());
$('reset-position').addEventListener('click',()=>{menu.close();travelTo(door.approach);});
for(const dialog of [menu,formation]){
  dialog.querySelector('[data-close]').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
}
window.addEventListener('keydown',event=>{if(event.key==='Escape'&&scene==='corridor'&&!changing&&!menu.open&&!formation.open){event.preventDefault();menu.showModal();}});

// Only battle roster and formation data are read. The exploration prototype never
// changes resources, the collection, story progression or any other save field.
let profiles=[],draft=[];
function loadOwned(){
  let state={};try{state=JSON.parse(localStorage.getItem('gachamu-v1'))||{};}catch{}
  const collection=state.collection||{},progress={levels:state.levels||{},breakthroughs:state.breakthroughs||{}};
  return battleRoster.flatMap((item,index)=>collection[item.name]>0?[buildProfile(item,index,progress)]:[]);
}
const ownedNames=()=>profiles.map(item=>item.name);
function createCard(item,selected,index){
  const card=document.createElement('article');card.className='formation-card';
  const img=document.createElement('img');img.src=item.portrait;img.alt='';img.loading='lazy';
  const text=document.createElement('div');text.className='card-text';const name=document.createElement('b');name.textContent=item.name;name.title=item.name;const role=document.createElement('small');role.textContent=item.cls||'干员';text.append(name,role);card.append(img,text);
  function action(label,verb,disabled=false,cls=''){
    const button=document.createElement('button');button.type='button';button.textContent=label;button.dataset.action=verb;button.dataset.name=item.name;button.disabled=disabled;button.className=cls;button.setAttribute('aria-label',`${{add:'加入',remove:'移出',up:'前移',down:'后移'}[verb]}${item.name}`);card.append(button);
  }
  if(selected){action('↑','up',index===0,'move-button');action('↓','down',index===draft.length-1,'move-button');action('×','remove',false,'remove-button');}
  else{const assigned=draft.includes(item.name);action(assigned?'已编入':'加入','add',assigned||draft.length>=DECK_LIMIT);}
  return card;
}
function emptyList(container,message){const el=document.createElement('div');el.className='empty-list';el.textContent=message;container.append(el);}
function renderFormation(){
  $('owned-count').textContent=String(profiles.length);$('opening-count').textContent=`${Math.min(draft.length,OPENING_LIMIT)} / ${OPENING_LIMIT}`;$('reserve-count').textContent=`${Math.max(0,draft.length-OPENING_LIMIT)} / ${DECK_LIMIT-OPENING_LIMIT}`;
  const roster=$('roster-list'),opening=$('opening-list'),reserve=$('reserve-list');for(const list of [roster,opening,reserve])list.replaceChildren();
  for(const item of profiles)roster.append(createCard(item,false));
  draft.forEach((name,i)=>{const item=profiles.find(p=>p.name===name);if(item)(i<OPENING_LIMIT?opening:reserve).append(createCard(item,true,i));});
  if(!profiles.length)emptyList(roster,'当前存档暂无可用干员。');
  if(!opening.childElementCount)emptyList(opening,'尚未编入首发干员。');
  if(!reserve.childElementCount)emptyList(reserve,'首发达到 7 人后，后续干员进入后备。');
  $('formation-status').textContent=`已编入 ${draft.length} / ${DECK_LIMIT} 人 · 调整顺序后保存`;
}
$('formation-button').addEventListener('click',()=>{
  if(changing)return;profiles=loadOwned();draft=readFormation(localStorage,ownedNames());renderFormation();formation.showModal();
});
formation.addEventListener('click',event=>{const button=event.target.closest('[data-action]');if(!button)return;draft=changeFormation(draft,button.dataset.name,button.dataset.action,ownedNames());renderFormation();});
$('save-formation').addEventListener('click',()=>{
  try{const allowed=new Set(loadOwned().map(item=>item.name));if(draft.some(name=>!allowed.has(name)))throw new Error('可用干员已变化，请重新打开编队。');saveFormation(localStorage,draft);formation.close();setStatus('战斗编队已保存');}catch(error){$('formation-status').textContent=error.message||'保存失败，请重试';}
});
