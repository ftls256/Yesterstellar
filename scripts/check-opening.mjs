import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import {initialState,roster} from '../gacha.js';
const { chromium } = await import(process.env.GACHAMU_PLAYWRIGHT ? pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href : 'playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const origin = process.env.GACHAMU_TEST_URL || 'http://localhost:5173';
try {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.locator('[data-lobby-view="gacha"]').click();
  await page.locator('#sound-btn').click();
  await page.locator('[data-pull="10"]').click();
  const handle = await page.locator('.seal-handle').boundingBox();
  const scene = await page.locator('.recruit-scene').boundingBox();
  await page.mouse.move(handle.x + handle.width/2, handle.y+handle.height/2);
  await page.mouse.down();
  await page.mouse.move(scene.width/2, handle.y+handle.height/2+scene.height*.7, { steps: 20 });
  await page.mouse.up();
  await page.locator('.recruit-scene[data-phase="deck"]').waitFor({timeout:3000});
  assert.equal(await page.locator('.card-back').count(),10);
  await page.locator('.card-back').last().click();
  const revealed = [];
  for (let i=0;i<10;i++) {
    await page.locator('.recruit-scene[data-phase="revealed"]').waitFor();
    revealed.push(await page.locator('.reveal-identity h2').textContent());
    if(i<9) await page.locator('.reveal-next').click();
  }
  await page.waitForTimeout(5000);
  assert.equal(await page.locator('.recruit-scene').getAttribute('data-phase'),'revealed');
  assert.equal(await page.locator('#result-dialog').isVisible(),false);
  await page.locator('.reveal-next').click();
  await page.locator('#result-dialog[open]').waitFor();
  assert.equal(await page.locator('.result-card').count(),10);
  assert.deepEqual(await page.locator('.result-card h3').allTextContents(),revealed);
  const saved = () => page.evaluate(()=>{const state=JSON.parse(localStorage.getItem('gachamu-v1'));delete state.farmUpdatedAt;return state;});
  const original = await saved();
  assert.equal(original.total,10); assert.equal(original.history.length,10);
  await page.locator('#result-dialog [data-close]').first().click();
  await page.locator('[data-view="history"]').click();
  await page.locator('#reset-records-btn').click();
  await page.getByRole('button',{name:'取消，保留数据'}).click();
  assert.deepEqual(await saved(),original);
  await page.locator('#reset-records-btn').click();
  await page.locator('#reset-form button[type="submit"]').click();
  assert.deepEqual(await saved(),{...original,history:[]});
  assert.equal(await page.locator('.history-row').count(),0);
  await page.reload();
  await page.locator('[data-lobby-view="gacha"]').click();
  assert.deepEqual(await saved(),{...original,history:[]});
  await page.locator('[data-pull="1"]').click();
  await page.locator('.recruit-skip').click();
  await page.locator('#result-dialog[open]').waitFor();
  const resumed=await saved(); assert.equal(resumed.total,11); assert.equal(resumed.history[0].number,11);
  await page.locator('#result-dialog [data-close]').first().click();
  await page.locator('[data-view="history"]').click();
  await page.locator('#reset-records-btn').click();
  await page.locator('input[value="all"]').check();
  await page.getByRole('button',{name:'取消，保留数据'}).click();
  assert.deepEqual(await saved(),resumed);
  await page.locator('#reset-records-btn').click();
  await page.locator('input[value="all"]').check();
  await page.locator('#reset-form button[type="submit"]').click();
  const fresh={...initialState(),sound:false};delete fresh.farmUpdatedAt;
  assert.deepEqual(await saved(),fresh);
  await page.reload(); assert.equal(await page.locator('#pity-count').textContent(),'0');
  await page.locator('[data-lobby-view="collection"]').click();
  assert.equal(await page.locator('.collection-card').count(),roster.length);
  for(const [rarity,count] of [3,4,5].map(n=>[n,roster.filter(x=>x.stars===n).length])) {
    await page.locator(`[data-filter="${rarity}"]`).click();
    assert.equal(await page.locator('.collection-card').count(),count);
  }
  assert.deepEqual(errors,[]);
  console.log('通过：真实下拉开启 → 十张牌逐张揭晓 → 结算；取消重置、仅清历史、全部重置与刷新存档；全干员图鉴。');
  await context.close();

  for(const rarity of [3,4,5,6]) {
    const mobile = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const phone = await mobile.newPage();
    const mobileErrors=[]; phone.on('pageerror',error=>mobileErrors.push(error.message));
    await phone.addInitScript(({rarity})=>{
      localStorage.setItem('gachamu-v1',JSON.stringify({total:0,pity:rarity===6?98:0,firstGuarantee:false,collection:{},history:[],sound:false}));
      Math.random=()=>({3:.9,4:.3,5:.05,6:.5})[rarity];
    },{rarity});
    await phone.goto(origin);
    await phone.locator('[data-lobby-view="gacha"]').tap();
    await phone.locator('[data-pull="1"]').click();
    await phone.locator('.seal-handle').press('Enter');
    await phone.locator('.recruit-scene[data-phase="deck"]').waitFor({timeout:4000});
    assert.equal(await phone.locator('.recruit-scene').getAttribute('data-highest'),String(rarity));
    assert.equal(await phone.locator('.card-back').count(),1);
    await phone.locator('.card-back').tap();
    await phone.locator('.recruit-scene[data-phase="revealed"]').waitFor();
    assert.equal(await phone.locator('.reveal-stars>span').count(),rarity);
    if(rarity===3){
      await phone.waitForTimeout(5000);
      assert.equal(await phone.locator('.recruit-scene').getAttribute('data-phase'),'revealed');
      assert.equal(await phone.locator('#result-dialog').isVisible(),false);
    }
    await phone.locator('.reveal-next').tap();
    await phone.locator('#result-dialog[open]').waitFor();
    assert.equal((await phone.locator('.single-result .stars').textContent()).length,rarity);
    assert.deepEqual(mobileErrors,[]);
    console.log(`通过：手机端 ${rarity} 星开启 → 单卡揭晓 → 手动确认结算，无页面错误。`);
    await mobile.close();
  }
} finally { await browser.close(); }
