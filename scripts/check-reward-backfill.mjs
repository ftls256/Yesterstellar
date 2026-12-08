import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {initialState,roster} from '../gacha.js';
const {chromium}=await import(process.env.GACHAMU_PLAYWRIGHT?pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href:'playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const state=initialState(),item=roster.find(x=>x.stars===4);
  delete state.rewardBackfill;state.total=8;state.firstGuarantee=true;
  state.collection[item.name]=8;state.advanced=2;state.sound=false;
  state.history=Array.from({length:8},(_,i)=>({name:item.name,stars:4,number:i+1,isNew:i===0,reward:i>=6?{currency:'advanced',amount:1}:null})).reverse();
  await page.addInitScript(state=>{
    if(!sessionStorage.getItem('backfill-test-seeded')){
      localStorage.setItem('gachamu-v1',JSON.stringify(state));sessionStorage.setItem('backfill-test-seeded','yes');
    }
  },state);
  await page.goto(process.env.GACHAMU_TEST_URL||'http://localhost:5173');
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gachamu-v1')));
  let current=await saved();assert.equal(current.ordinary,210);assert.equal(current.advanced,3);
  assert.equal(current.rewardBackfill.ordinary,210);assert.equal(current.rewardBackfill.advanced,1);
  assert.equal(current.collection[item.name],8);assert.equal(current.total,8);
  await page.locator('[data-lobby-view="shop"]').click();
  assert.equal(await page.locator('#reward-backfill-notice').isVisible(),true);
  assert.match(await page.locator('#reward-backfill-details').textContent(),/普通凭证 210、高级凭证 1/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const receipt=current.rewardBackfill;
  for(let i=0;i<2;i++)await page.reload();
  current=await saved();assert.equal(current.ordinary,210);assert.equal(current.advanced,3);assert.deepEqual(current.rewardBackfill,receipt);
  await page.locator('[data-lobby-view="gacha"]').click();
  await page.evaluate(()=>{const rolls=[.3,0];Math.random=()=>rolls.shift()??.5;});
  await page.locator('[data-pull="1"]').click();await page.locator('.recruit-skip').click();
  await page.locator('#result-dialog[open]').waitFor();
  current=await saved();assert.equal(current.ordinary,240);assert.equal(current.advanced,3);
  await page.locator('#result-dialog [data-close]').first().click();
  await page.locator('.nav-item[data-view="history"]').click();await page.locator('#reset-records-btn').click();
  await page.locator('#reset-form button[type="submit"]').click();await page.reload();
  current=await saved();assert.equal(current.ordinary,240);assert.equal(current.advanced,3);assert.deepEqual(current.rewardBackfill,receipt);
  assert.deepEqual(errors,[]);
  console.log(`通过 ${width}px：旧档案自动补差额、保留原凭证、显示补发明细、重复刷新及清空历史不重复领取、新抽取继续正常奖励。`);
  await page.close();
 }
}finally{await browser.close();}
