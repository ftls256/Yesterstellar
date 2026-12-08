import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {initialState,roster} from '../gacha.js';
import {totalRate,productionDetails} from '../economy.js';
const {chromium}=await import(process.env.GACHAMU_PLAYWRIGHT?pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href:'playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.GACHAMU_TEST_URL||'http://localhost:5173');
  const state=initialState(),names=['这是我第二次编曲','这是我第一次编曲','棍母','焰影棍母','滚木'];
  for(const name of names)state.collection[name]=1;
  const seed=async state=>{await page.evaluate(state=>{const data=JSON.stringify(state);localStorage.setItem('gachamu-v1',data);window.dispatchEvent(new StorageEvent('storage',{key:'gachamu-v1',newValue:data}));},state);await page.reload();};
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gachamu-v1')));
  const box=name=>page.locator(`[data-staff="${roster.findIndex(x=>x.name===name)}"]`);
  await seed(state);await page.locator('.lobby-tile[data-lobby-view="farm"]').click();
  assert.equal(await page.locator('.collaboration-card').count(),6);
  await page.locator('#staffing-btn').click();
  await box(names[0]).check();assert.equal(await page.locator('#staff-preview-rate').textContent(),'1,800');
  await box(names[1]).check();
  assert.equal(Number((await page.locator('#staff-preview-rate').textContent()).replaceAll(',','')),totalRate({deployed:names.slice(0,2)}));
  for(const name of names.slice(2))await box(name).check();
  assert.equal(Number((await page.locator('#staff-preview-rate').textContent()).replaceAll(',','')),totalRate({deployed:names}));
  for(const name of names){
   const index=roster.findIndex(x=>x.name===name);
   assert.equal(Number(await page.locator(`[data-effective-rate="${index}"]`).textContent()),productionDetails(name,names).rate);
  }
  assert.equal(await page.locator('.staff-collaboration.is-active').count(),4);
  if(width===390)await page.screenshot({path:join(tmpdir(),'gachamu-collaboration-mobile.png')});
  await page.locator('#staff-dialog .close-button').click();assert.deepEqual((await saved()).deployed,[]);
  await page.locator('#staffing-btn').click();for(const name of names)await box(name).check();
  await page.locator('#save-staff-btn').click();
  assert.equal(await page.locator('.collaboration-card.is-active').count(),2);
  const current=await saved();assert.deepEqual(current.deployed,names);
  assert.equal(Number((await page.locator('#farm-rate').textContent()).replaceAll(',','')),totalRate(current));
  current.farmUpdatedAt=Date.now()-3600000;current.jade=0;current.jadeProduced=0;current.jadeRemainder=0;
  await seed(current);assert.ok((await saved()).jade>=totalRate(current));
  await page.locator('.lobby-tile[data-lobby-view="farm"]').click();await page.locator('#staffing-btn').click();
  await box(names[1]).uncheck();
  assert.equal(Number(await page.locator('[data-effective-rate="0"]').textContent()),1800);
  await page.locator('#save-staff-btn').click();assert.equal(await page.locator('.collaboration-card.is-active').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log(`通过 ${width}px：1,800 最高产速、协作条件与实时预览、取消与保存编组、离线协作收益、移除搭档后解除加成。`);
  await page.close();
 }
}finally{await browser.close();}
