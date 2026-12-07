import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {initialState,CURRENT_POOL,poolProgress} from '../gacha.js';
import {totalRate} from '../economy.js';
const {chromium}=await import(process.env.GACHAMU_PLAYWRIGHT?pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href:'playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.GACHAMU_TEST_URL||'http://localhost:5173');
  const name=CURRENT_POOL.upNames[0],state=initialState();state.sound=false;state.collection[name]=1;state.deployed=[name];poolProgress(state).contracts=1800;
  const seed=async value=>{await page.evaluate(value=>{const data=JSON.stringify(value);localStorage.setItem('gachamu-v1',data);window.dispatchEvent(new StorageEvent('storage',{key:'gachamu-v1',newValue:data}));},value);await page.reload();};
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gachamu-v1')));
  await seed(state);await page.locator('.nav-item[data-view="shop"]').click();
  for(let count=2;count<=7;count++){
   await page.locator('[data-exchange="0"]').click();await page.locator('#confirm-exchange-btn').click();
   await page.locator('.recruit-skip').click();await page.locator('#result-dialog[open]').waitFor();
   const content=await page.locator('#result-content').textContent();
   if(count<=6)assert.match(content,new RegExp(`工坊产能提升.*${count}/6`));else assert.doesNotMatch(content,/工坊产能提升/);
   const current=await saved();assert.equal(current.collection[name],count);
   assert.equal(totalRate(current),[1800,1890,1980,2070,2160,2250,2250][count-1]);
   assert.equal(current.total,0);
   await page.locator('#result-dialog .result-actions [data-close]').click();
  }
  await page.locator('.nav-item[data-view="farm"]').click();
  assert.match(await page.locator('.deployment-card .production-level').textContent(),/6\/6.*25%.*已满级/);
  await page.locator('#staffing-btn').click();assert.equal(await page.locator('[data-effective-rate="0"]').textContent(),'2250');
  assert.equal(await page.locator('#staff-preview-rate').textContent(),'2,250');
  await page.locator('#staff-dialog .close-button').click();
  const offline=await saved();offline.farmUpdatedAt=Date.now()-3600000;offline.jade=0;offline.jadeRemainder=0;
  await seed(offline);assert.ok((await saved()).jade>=2250);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log(`通过 ${width}px：第 2—6 次逐级升级、兑换结算提示、第 7 次封顶、满级部署显示、刷新保留与离线收益。`);
  await page.close();
 }
}finally{await browser.close();}
