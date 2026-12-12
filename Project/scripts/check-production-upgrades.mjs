import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {initialState,roster,poolProgress} from '../gacha.js';
import {totalRate,productionRate} from '../economy.js';
const {chromium}=await import(process.env.GACHAMU_PLAYWRIGHT?pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href:'playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
const BASE=process.env.GACHAMU_TEST_URL||'http://localhost:5173';
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(BASE);
  const name=(roster.find(item=>item.stars===6)||roster[0]).name,state=initialState(),base=productionRate(name);
  state.sound=false;state.collection[name]=6;state.deployed=[name];poolProgress(state).contracts=1800;
  const rateFor=level=>Math.floor(base*(1+level*.05));
  const seed=async value=>{await page.evaluate(value=>{const data=JSON.stringify(value);localStorage.setItem('gachamu-v1',data);window.dispatchEvent(new StorageEvent('storage',{key:'gachamu-v1',newValue:data}));},value);await page.reload();};
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gachamu-v1')));
  await seed(state);
  // 只有重复获得、没有手动突破时，产能维持基础值。
  assert.equal(totalRate(state),base);
  await page.goto(BASE+'/upgrade.html',{waitUntil:'load'});
  await page.waitForTimeout(900);
  assert.equal(await page.locator('.upgrade-dot').count(),1,'可突破的卡牌应显示红点');
  await page.locator('.upgrade-card').first().click();
  await page.locator('.breakthrough-entry').click();
  for(let level=1;level<=5;level++){
   await page.locator('[data-action="confirm"]').click();
   await page.waitForTimeout(150);
   const current=await saved();
   assert.equal(current.breakthroughs[name],level);
   assert.equal(totalRate(current),rateFor(level),`突破 ${level} 级后的产能`);
  }
  assert.equal(await page.locator('.upgrade-dot').count(),0,'满突破后红点消失');
  await page.goto(BASE+'/recruitment.html#farm',{waitUntil:'load'});
  await page.waitForTimeout(1000);
  assert.match(await page.locator('.deployment-card .production-level').textContent(),/5\/5.*25%.*已满突破/);
  await page.locator('#staffing-btn').click();
  assert.equal(await page.locator('[data-effective-rate="0"]').textContent(),String(rateFor(5)));
  assert.equal(await page.locator('#staff-preview-rate').textContent(),rateFor(5).toLocaleString('zh-CN'));
  await page.locator('#staff-dialog .close-button').click();
  const offline=await saved();offline.farmUpdatedAt=Date.now()-7200000;offline.jade=0;offline.jadeRemainder=0;
  await seed(offline);assert.ok((await saved()).jade>=rateFor(5));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log(`通过 ${width}px：重复获得不加成、红点提示、手动突破 5 级产能 ${base}→${rateFor(5)}、满突破文案与离线收益。`);
  await page.close();
 }
}finally{await browser.close();}
