import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {initialState,battleRoster} from '../gacha.js';
import {LEVELS} from '../battle-data.js';
import {BATTLE_ENVIRONMENTS} from '../battle-environment.js';
const {chromium}=await import(process.env.GACHAMU_PLAYWRIGHT?pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href:'playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
const origin=process.env.GACHAMU_TEST_URL||'http://localhost:5173';
const errors=[],records=[];
await mkdir('.tmp/battle-environments',{recursive:true});
async function open(stageId,{mobile=false,reduced=false}={}) {
 const context=await browser.newContext({viewport:mobile?{width:844,height:390}:{width:1440,height:900},...(mobile?{isMobile:true,hasTouch:true,deviceScaleFactor:2}:{})});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error' && !message.text().includes('favicon'))errors.push(message.text());});
 const state=initialState();state.player.name='星河旅人';state.sound=false;
 const deck=battleRoster.filter(card=>card.template).slice(0,14).map(card=>card.name);
 for(const name of deck)state.collection[name]=1;
 await page.addInitScript(({state,deck,reduced})=>{
  localStorage.setItem('gachamu-v1',JSON.stringify(state));localStorage.setItem('yesterstellar-battle-deck-v1',JSON.stringify(deck));
  localStorage.setItem('gachamu-reduced-motion',reduced?'1':'0');
 },{state,deck,reduced});
 await page.goto(`${origin}/battle.html?stage=${stageId}`,{referer:origin+'/stages.html'});
 await page.locator('html.page-ready').waitFor();
 await page.locator('#stage-loading.is-done').waitFor({state:'attached'});
 assert.equal(await page.locator('#battle-stage').getAttribute('data-environment-playing'),'false');
 await page.locator('#prep-start').click();await page.locator('#battle-prep').waitFor({state:'hidden'});
 await page.waitForFunction(()=>document.querySelector('#battle-stage').dataset.sceneTriangles>100);
 return {context,page};
}
async function observe(page) {
 return page.locator('#battle-stage').evaluate(node=>({...node.dataset,canvas:[document.querySelector('#battle-canvas').width,document.querySelector('#battle-canvas').height]}));
}
try {
 assert.equal(new Set(LEVELS.map(level=>level.environment)).size,6);
 for(const level of LEVELS){
  const {page,context}=await open(level.id);
  await page.waitForFunction(()=>document.querySelector('#battle-stage').dataset.environmentPlaying==='true');
  await page.waitForTimeout(950);
  const info=await observe(page);records.push({stage:level.id,...info});
  assert.equal(info.environment,level.environment);assert.equal(info.environmentFamily,BATTLE_ENVIRONMENTS[level.environment].family);
  assert.ok(Number(info.environmentInstances)>450,JSON.stringify(info));assert.ok(Number(info.environmentBatches)<70,JSON.stringify(info));
  assert.ok(Number(info.sceneDrawCalls)<150,JSON.stringify(info));assert.ok(Number(info.sceneTriangles)<300000,JSON.stringify(info));
  assert.match(await page.locator('#battle-canvas').getAttribute('aria-label'),new RegExp(level.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  await page.locator('#reserve-toggle').click();await page.locator('#hand-toggle').click();
  await page.waitForTimeout(250);
  await page.screenshot({path:`.tmp/battle-environments/${level.id}.png`});
  await context.close();
 }
 const {page,context}=await open('normal-1');
 const t0=Number((await observe(page)).environmentTime);await page.waitForTimeout(900);
 assert.ok(Number((await observe(page)).environmentTime)>t0,'The environment must animate during battle');
 await page.evaluate(async()=>(await import('./motion-preference.js')).setReducedMotion(true));
 await page.waitForFunction(()=>document.querySelector('#battle-stage').dataset.environmentPlaying==='false');
 await page.waitForTimeout(850);const paused=Number((await observe(page)).environmentTime);await page.waitForTimeout(850);
 assert.equal(Number((await observe(page)).environmentTime),paused,'Reduced motion freezes environment dynamics');
 await page.evaluate(async()=>(await import('./motion-preference.js')).setReducedMotion(false));
 await page.waitForTimeout(900);assert.ok(Number((await observe(page)).environmentTime)>paused);
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
 await page.waitForTimeout(850);const hidden=Number((await observe(page)).environmentTime);await page.waitForTimeout(850);assert.equal(Number((await observe(page)).environmentTime),hidden);
 await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
 await page.waitForTimeout(900);assert.ok(Number((await observe(page)).environmentTime)>hidden);
 // Check ordinary card controls, deployment and end-turn with the new environment.
 await page.getByRole('button',{name:'选择执旗手',exact:true}).click();await page.locator('#release-card').click();
 await page.waitForFunction(()=>!document.querySelector('#open-prep').disabled);assert.match(await page.locator('#deploy-count').textContent(),/^1/);
 await page.locator('#end-turn').click();await page.waitForFunction(()=>!document.querySelector('#open-prep').disabled);
 await page.locator('#open-prep').click();await page.locator('#battle-prep').waitFor({state:'visible'});
 await page.waitForTimeout(900);const prep=Number((await observe(page)).environmentTime);await page.waitForTimeout(900);assert.equal(Number((await observe(page)).environmentTime),prep);
 // Re-entering the same stage must not accumulate new model batches.
 const before=await observe(page);await page.locator('#prep-start').click();await page.locator('#battle-prep').waitFor({state:'hidden'});
 await page.waitForTimeout(900);const after=await observe(page);assert.equal(after.environmentInstances,before.environmentInstances);assert.equal(after.environmentBatches,before.environmentBatches);
 // Isolated scene lifecycle test verifies actual disposal and all six model sets.
 const lifecycle=await page.evaluate(async()=>{
  const THREE=await import('three'),{createBattleEnvironment,BATTLE_ENVIRONMENTS}=await import('./battle-environment.js');
  const scene=new THREE.Scene(),builder=createBattleEnvironment(THREE,scene,{compact:true});
  let disposedGeometry=0,disposedMaterial=0,disposedTexture=0;
  const result=[];
  for(const [id,theme]of Object.entries(BATTLE_ENVIRONMENTS)){
   builder.setLevel({environment:id});
   const world=scene.children.find(child=>child.name.startsWith('battle-environment:'));
   const geometries=new Set(),materials=new Set(),textures=new Set();
   world.traverse(node=>{if(node.geometry)geometries.add(node.geometry);if(node.material){for(const mat of Array.isArray(node.material)?node.material:[node.material]){materials.add(mat);if(mat.map)textures.add(mat.map);}}});
   for(const geometry of geometries)geometry.addEventListener('dispose',()=>disposedGeometry++);
   for(const material of materials)material.addEventListener('dispose',()=>disposedMaterial++);
   for(const texture of textures)texture.addEventListener('dispose',()=>disposedTexture++);
   let propIntrusions=0;
   const transform=new THREE.Matrix4(),point=new THREE.Vector3(),size=new THREE.Vector3(),turn=new THREE.Quaternion();
   world.traverse(node=>{
    if(!node.isInstancedMesh)return;
    for(let index=0;index<node.count;index++){
     node.getMatrixAt(index,transform);transform.decompose(point,turn,size);
     if(point.y>.35 && point.y<5 && Math.hypot(point.x,point.z)<6.8)propIntrusions++;
    }
   });
   const count=scene.children.length;builder.setLevel({environment:id});
   if(scene.children.length!==count)throw new Error('Same-stage environment duplicates geometry');
   const particle=world.children.find(node=>node.name.startsWith('environment-')&&node.geometry?.attributes.position);
   const p=particle.geometry.attributes.position.array,old=Array.from(p.slice(0,6));
   builder.update(.05,{active:true});const changed=old.some((value,index)=>value!==p[index]);
   const still=Array.from(p.slice(0,6));builder.update(.05,{active:true,reducedMotion:true});
   result.push({id,family:theme.family,...builder.stats,propIntrusions,particlesMove:changed,reducedPauses:still.every((value,index)=>value===p[index])});
  }
  builder.dispose();builder.dispose();
  return {result,disposedGeometry,disposedMaterial,disposedTexture,children:scene.children.length};
 });
 assert.equal(lifecycle.children,0);assert.ok(lifecycle.disposedGeometry>40&&lifecycle.disposedMaterial>100&&lifecycle.disposedTexture>10);
 assert.ok(lifecycle.result.every(item=>item.particlesMove&&item.reducedPauses&&item.propIntrusions===0),JSON.stringify(lifecycle.result));
 await context.close();
 const mobile=await open('elite-1',{mobile:true});await mobile.page.waitForTimeout(950);
 const mobileInfo=await observe(mobile.page);records.push({stage:'mobile-elite-1',...mobileInfo});
 assert.equal(mobileInfo.environmentQuality,'compact');assert.ok(mobileInfo.canvas[0]<=1100);
 await mobile.page.locator('#reserve-toggle').click();await mobile.page.locator('#hand-toggle').click();
 await mobile.page.screenshot({path:'.tmp/battle-environments/mobile.png'});await mobile.context.close();
 await writeFile('.tmp/battle-environments/results.json',JSON.stringify({records,lifecycle,errors},null,2));
 assert.deepEqual(errors,[]);
 console.log('通过：六个关卡六种场景、真实建模与实例化预算、动态环境/后台/整备/减少动态效果、资源释放、正常部署和回合操作、移动端紧凑质量，无页面错误。');
}finally{await browser.close();}
