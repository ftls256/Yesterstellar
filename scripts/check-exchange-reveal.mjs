import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {initialState,CURRENT_POOL,poolProgress} from '../gacha.js';
const {chromium}=await import(process.env.GACHAMU_PLAYWRIGHT?pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href:'playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:width===390?'reduce':'no-preference'});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.GACHAMU_TEST_URL||'http://localhost:5173');
  const state=initialState(),name=CURRENT_POOL.upNames[0];
  state.sound=false;state.total=37;state.pity=12;state.collection[name]=6;
  Object.assign(poolProgress(state),{pulls:37,contracts:900,withoutUp:37});
  await page.evaluate(state=>{const data=JSON.stringify(state);localStorage.setItem('gachamu-v1',data);window.dispatchEvent(new StorageEvent('storage',{key:'gachamu-v1',newValue:data}));},state);
  await page.reload();
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gachamu-v1')));
  await page.locator('.nav-item[data-view="shop"]').click();
  await page.evaluate(()=>{
    window.revealPhases=[];
    new MutationObserver(()=>window.revealPhases.push(document.querySelector('.recruit-scene').dataset.phase)).observe(document.querySelector('.recruit-scene'),{attributes:true,attributeFilter:['data-phase']});
  });
  const confirm=async()=>{await page.locator('[data-exchange="0"]').click();await page.locator('#confirm-exchange-btn').click();};
  const closeResult=()=>page.locator('#result-dialog .result-actions [data-close]').click();
  await confirm();
  if(width===1440){
    await page.locator('.recruit-scene[data-phase="stars"]').waitFor();
    assert.equal(await page.locator('.reveal-stars>span').count(),6);
    assert.equal(await page.locator('.reveal-identity').textContent(),'');
    await page.locator('.recruit-scene[data-phase="silhouette"]').waitFor();
    assert.equal(await page.locator('.reveal-art img').evaluate(e=>getComputedStyle(e).filter),'brightness(0)');
    assert.equal(await page.locator('.reveal-identity').textContent(),'');
  }
  await page.locator('.recruit-scene[data-phase="revealed"]').waitFor();
  assert.equal(await page.locator('.reveal-identity h2').textContent(),name);
  assert.equal(await page.locator('#recruitment-dialog').getAttribute('aria-label'),'契约兑换干员揭晓');
  await page.waitForTimeout(5000);
  assert.equal(await page.locator('.recruit-scene').getAttribute('data-phase'),'revealed');
  assert.equal(await page.locator('#result-dialog').isVisible(),false);
  await page.locator('.reveal-next').click();
  await page.locator('#result-dialog[open]').waitFor();
  assert.deepEqual(await page.evaluate(()=>window.revealPhases),['stars','silhouette','revealed']);
  assert.equal(await page.locator('#again-btn').isVisible(),false);
  assert.match(await page.locator('.result-heading').textContent(),/兑换成功/);
  assert.equal(await page.locator('#result-dialog .result-actions [data-close]').textContent(),'返回商店');
  let current=await saved();
  assert.equal(poolProgress(current).contracts,600);assert.equal(current.collection[name],7);assert.equal(current.advanced,15);
  assert.equal(current.total,37);assert.equal(current.pity,12);assert.equal(poolProgress(current).withoutUp,37);
  await closeResult();assert.equal(await page.locator('#shop-view').isVisible(),true);
  await confirm();await page.locator('.recruit-skip').click();await page.locator('#result-dialog[open]').waitFor();
  current=await saved();assert.equal(poolProgress(current).contracts,300);assert.equal(current.collection[name],8);assert.equal(current.advanced,30);
  await closeResult();
  await confirm();await page.locator('#recruitment-dialog').press('Escape');await page.locator('#result-dialog[open]').waitFor();
  current=await saved();assert.equal(poolProgress(current).contracts,0);assert.equal(current.collection[name],9);assert.equal(current.advanced,45);
  assert.equal(current.total,37);assert.equal(current.pity,12);assert.equal(poolProgress(current).withoutUp,37);
  await closeResult();
  await page.locator('.nav-item[data-view="gacha"]').click();await page.evaluate(()=>{Math.random=()=>.9;});
  await page.locator('[data-pull="1"]').click();assert.equal(await page.locator('.recruit-scene').getAttribute('data-phase'),'sealed');
  await page.locator('.recruit-skip').click();await page.locator('#result-dialog[open]').waitFor();
  assert.equal(await page.locator('#again-btn').isVisible(),true);assert.doesNotMatch(await page.locator('.result-heading').textContent(),/兑换/);
  current=await saved();assert.equal(current.total,38);assert.equal(current.tickets,19);assert.equal(poolProgress(current).contracts,1);
  assert.deepEqual(errors,[]);
  console.log(`通过 ${width}px：兑换揭晓后等待手动确认，确认、跳过、Esc 各只扣费发放一次，随后普通抽卡仍正常。`);
  await context.close();
 }
}finally{await browser.close();}
