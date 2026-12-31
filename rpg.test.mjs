import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SCHOOL,findPath,lineClear,walkable,interactionAt,distance} from './rpg-map.js';
import {readFormation,changeFormation,saveFormation,BATTLE_DECK_KEY} from './rpg-formation.js';
import {battleRoster} from './gacha.js';

function assertRoute(map,start,result){
  assert.ok(result);let p=start;
  for(const q of result.points){assert.ok(walkable(map,q));assert.ok(lineClear(map,p,q),`Collision between ${JSON.stringify(p)} and ${JSON.stringify(q)}`);p=q;}
  assert.deepEqual(p,result.destination);
}
test('direct walking, obstacle avoidance, and exact door arrival',()=>{
  const direct={x:340,y:240};assert.deepEqual(findPath(SCHOOL,SCHOOL.spawn,direct).points,[direct]);
  const start={x:650,y:244},goal={x:900,y:244};assert.equal(lineClear(SCHOOL,start,goal),false);
  const route=findPath(SCHOOL,start,goal);assertRoute(SCHOOL,start,route);assert.equal(route.exact,true);assert.ok(route.points.length>1);assert.deepEqual(route.destination,goal);
  const door=SCHOOL.interactions[0];assert.equal(interactionAt(SCHOOL,{x:177,y:115}),door);
  const back=findPath(SCHOOL,{x:1320,y:250},door.approach,{exact:true});assertRoute(SCHOOL,{x:1320,y:250},back);assert.equal(back.exact,true);assert.deepEqual(back.destination,door.approach);
});
test('blocked targets snap to reachable ground; inaccessible exact interactions are rejected',()=>{
  const blocked={x:770,y:245};const route=findPath(SCHOOL,SCHOOL.spawn,blocked);assertRoute(SCHOOL,SCHOOL.spawn,route);assert.equal(route.exact,false);assert.ok(distance(route.destination,blocked)<35);
  assert.equal(findPath(SCHOOL,SCHOOL.spawn,blocked,{exact:true}),null);
  const split={width:100,height:80,tile:5,radius:2,bounds:{left:0,right:100,top:0,bottom:80},obstacles:[{x:46,y:0,w:8,h:80}],interactions:[]};
  const start={x:20,y:40},target={x:80,y:40};assert.equal(findPath(split,start,target,{exact:true}),null);const nearest=findPath(split,start,target);assertRoute(split,start,nearest);assert.ok(nearest.destination.x<46);
});
test('a broad sweep of school routes never crosses inflated obstacles',()=>{
  const starts=[SCHOOL.spawn,{x:650,y:225},{x:1000,y:285},{x:177,y:180}];
  for(const start of starts)for(let x=49;x<1400;x+=151)for(let y=167;y<320;y+=39){const goal={x,y};const result=findPath(SCHOOL,start,goal);assertRoute(SCHOOL,start,result);if(walkable(SCHOOL,goal))assert.equal(result.exact,true);}
});
function storageMock(){const records=new Map();return {getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,String(v)),removeItem:k=>records.delete(k)};}
test('formation is ordered, unique, ownership-limited, and compatible with battle storage',()=>{
  const store=storageMock(),owned=Array.from({length:16},(_,i)=>`operator-${i}`);let deck=readFormation(store,owned);assert.deepEqual(deck,owned.slice(0,14));
  assert.equal(changeFormation(deck,owned[14],'add',owned),deck);assert.equal(changeFormation(deck,'unowned','add',owned),deck);
  deck=changeFormation(deck,owned[6],'down',owned);assert.equal(deck[6],owned[7]);assert.equal(deck[7],owned[6]);
  deck=changeFormation(deck,owned[3],'remove',owned);deck=changeFormation(deck,owned[14],'add',owned);assert.equal(deck.length,14);
  saveFormation(store,deck);assert.deepEqual(JSON.parse(store.getItem(BATTLE_DECK_KEY)),deck);assert.deepEqual(readFormation(store,owned),deck);
  store.setItem(BATTLE_DECK_KEY,JSON.stringify([owned[2],owned[2],'unowned']));assert.deepEqual(readFormation(store,owned),[owned[2]]);
  saveFormation(store,[]);assert.deepEqual(readFormation(store,owned),[]);
});

// Exercise the real page module with a lightweight DOM/canvas adapter: this runs
// scene state, animation frames, pointer travel, menu pausing and persistence
// even on CI runners where launching a browser or binding a port is restricted.
class Element {
  constructor(tag='div'){this.tagName=tag;this.listeners={};this.children=[];this.dataset={};this.style={};this.hidden=false;this.open=false;this.width=1280;this.height=720;this.complete=true;this.naturalWidth=1672;this.naturalHeight=941;}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
  removeEventListener(){}
  emit(type,event={}){for(const fn of this.listeners[type]??[])fn({target:this,...event});}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=[...children];}
  get childElementCount(){return this.children.length;}
  setAttribute(name,value){this[name]=value;}
  getBoundingClientRect(){return {left:0,top:0,right:1280,bottom:720,width:1280,height:720};}
  getContext(){return new Proxy({},{get:(o,key)=>o[key]??(()=>{}),set:(o,k,v)=>(o[k]=v,true)});}
  focus(){} showModal(){this.open=true;} close(){this.open=false;this.emit('close');}
  querySelector(){return this.closeButton??=new Element('button');}
  closest(selector){return selector==='[data-action]'&&this.dataset.action?this:null;}
}
test('page flow: animated entry, click-to-walk, canceled interaction, menu pause, formation save, return door',async()=>{
  const html=await readFile(new URL('./rpg.html',import.meta.url),'utf8');const cheat=await readFile(new URL('./cheat.js',import.meta.url),'utf8');
  assert.match(cheat,/href="rpg.html">进入测试版RPG场景/);assert.equal((html.match(/href="index.html\?return=1"/g)||[]).length,2);
  const ids=new Map([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));const $=id=>ids.get(id);
  $('corridor').hidden=true;$('transition').hidden=true;$('rpg-app').dataset.scene='classroom';
  const store=storageMock(),names=battleRoster.slice(0,8).map(x=>x.name);store.setItem('gachamu-v1',JSON.stringify({collection:Object.fromEntries(names.map(n=>[n,1]))}));
  const frames=[];let time=performance.now();let reduced=false;
  globalThis.localStorage=store;globalThis.document={documentElement:new Element('html'),getElementById:$,createElement:tag=>new Element(tag)};globalThis.window=new Element('window');globalThis.matchMedia=()=>({matches:reduced});globalThis.ResizeObserver=class{observe(){}};globalThis.requestAnimationFrame=fn=>{frames.push(fn);return frames.length;};
  function advance(ms){for(let i=0;i<ms;i+=20){time+=20;const pending=frames.splice(0);for(const cb of pending)cb(time);}}
  const click=(id,event={})=>$(id).emit('click',event);
  const point=(x,y)=>$('world').emit('pointerup',{isPrimary:true,button:0,clientX:x*2,clientY:y*2});
  try{
    await import('./rpg.js');
    click('leave-room');assert.equal($('transition').hidden,false);advance(1200);assert.equal($('rpg-app').dataset.scene,'corridor');assert.equal($('transition').hidden,true);
    // Interact with the door then redirect on the way: the old action must not fire.
    click('door-label');advance(250);point(500,250);advance(400);assert.equal($('rpg-app').dataset.scene,'corridor');
    click('menu-button');assert.equal($('explore-menu').open,true);const before=$('mini-player').style.left;advance(500);assert.equal($('mini-player').style.left,before);click('resume-exploration');advance(3500);assert.notEqual($('mini-player').style.left,before);assert.equal($('rpg-app').dataset.scene,'corridor');
    // The formation drawer changes only the battle deck and not the current save.
    const originalSave=store.getItem('gachamu-v1');click('formation-button');assert.equal($('formation-dialog').open,true);assert.equal($('opening-count').textContent,'7 / 7');assert.equal($('reserve-count').textContent,'1 / 7');
    const lastOpening=$('opening-list').children[6],down=lastOpening.children.find(child=>child.dataset.action==='down');$('formation-dialog').emit('click',{target:down});assert.equal(store.getItem(BATTLE_DECK_KEY),null);click('save-formation');assert.equal($('formation-dialog').open,false);const saved=JSON.parse(store.getItem(BATTLE_DECK_KEY));assert.equal(saved[6],names[7]);assert.equal(saved[7],names[6]);assert.equal(store.getItem('gachamu-v1'),originalSave);
    click('menu-button');click('reset-position');advance(5000);assert.equal($('rpg-app').dataset.scene,'corridor');assert.equal($('door-label').hidden,false);
    // Use the actual map-door hit rectangle (touch/mouse share pointerup).
    const cam=Math.round(parseFloat($('mini-camera').style.left)*SCHOOL.width/100);point(SCHOOL.interactions[0].approach.x-cam,115);advance(1200);assert.equal($('rpg-app').dataset.scene,'classroom');assert.equal($('corridor').hidden,true);
    reduced=true;click('leave-room');assert.equal($('rpg-app').dataset.scene,'corridor');assert.equal($('transition').hidden,true);
    click('door-label');advance(2500);assert.equal($('rpg-app').dataset.scene,'classroom');
  }finally{for(const k of ['localStorage','document','window','matchMedia','ResizeObserver','requestAnimationFrame'])delete globalThis[k];}
});
