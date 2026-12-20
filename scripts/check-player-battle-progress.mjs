import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {initialState, battleRoster, DEFAULT_OPERATOR} from '../gacha.js';
const {chromium} = await import(process.env.GACHAMU_PLAYWRIGHT
  ? pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href : 'playwright');
const browser = await chromium.launch({channel:'msedge',headless:true});
const origin = process.env.GACHAMU_TEST_URL || 'http://localhost:5173';
const errors=[];
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror', error=>errors.push(error.message));
  const save=initialState(); save.player={name:'星河旅人',avatar:DEFAULT_OPERATOR,experience:50}; save.sound=false;
  for(const item of battleRoster){save.collection[item.name]=1;save.levels[item.name]=90;}
  const deckNames=battleRoster.filter(item=>item.template).slice(0,14).map(item=>item.name);
  await page.addInitScript(({save,deckNames})=>{
    if(!localStorage.getItem('gachamu-v1'))localStorage.setItem('gachamu-v1',JSON.stringify(save));
    localStorage.setItem('yesterstellar-battle-deck-v1',JSON.stringify(deckNames));
    localStorage.setItem('gachamu-reduced-motion','1');
  },{save,deckNames});
  // Integration fixture: reduce enemy health to make a real UI battle finish quickly.
  // Battle operations, victory detection, experience persistence and UI are unmodified.
  await page.route('**/battle.js',async route=>{
    const response=await route.fetch();
    const source=await response.text();
    const fixture="import {ENEMY_TYPES as fixtureEnemies} from './battle-data.js'; for(const enemy of Object.values(fixtureEnemies)){enemy.maxHp=1;enemy.def=0;enemy.res=0;enemy.atk=0;}\n";
    await route.fulfill({response,body:fixture+source});
  });
  await page.goto(origin+'/battle.html?stage=normal-1',{referer:origin+'/stages.html'});
  await page.locator('html.page-ready').waitFor();
  await page.locator('#prep-auto').click();
  await page.locator('#prep-start').click();
  await page.locator('#battle-prep').waitFor({state:'hidden'});
  const idle=async()=>{
    try {await page.waitForFunction(()=>{
      const result=document.querySelector('#battle-result');
      if (!result.hidden || document.body.classList.contains('chain-mode')) return true;
      if (document.querySelector('#open-prep').disabled) return false;
      return !document.querySelector('#end-turn').disabled ||
        !!document.querySelector('#hand [data-chain-decline]') || document.querySelectorAll('#hand [data-index]').length>7;
    },null,{timeout:12000});}
    catch(error){console.error('Battle UI state:',await page.evaluate(()=>({
      body:document.body.className,endDisabled:document.querySelector('#end-turn').disabled,
      prepDisabled:document.querySelector('#open-prep').disabled,hand:document.querySelectorAll('#hand [data-index]').length,
      note:document.querySelector('#hand-note').textContent,toast:document.querySelector('.battle-toast')?.textContent,
      recall:!document.querySelector('#recall-picker').hidden,result:!document.querySelector('#battle-result').hidden,
    })),errors);throw error;}
  };
  for(let step=0;step<24 && !await page.locator('#battle-result').isVisible();step++){
    await idle();
    if(await page.locator('#battle-result').isVisible())break;
    if(await page.locator('body').evaluate(node=>node.classList.contains('chain-mode'))){await page.keyboard.press('Escape');continue;}
    const decline=page.locator('#hand [data-chain-decline]');
    if(await decline.count()){await decline.click();continue;}
    const hand=page.locator('#hand [data-index]');
    if(await hand.count()>7 && await page.locator('#end-turn').isDisabled()){
      await hand.first().click();continue;
    }
    const playable=page.locator('#hand [data-index]:not(.is-unplayable)');
    if(await playable.count()){
      await playable.first().click();
      await page.locator('#release-card').click();
    }else await page.locator('#end-turn').click();
  }
  await page.locator('#battle-result').waitFor();
  assert.equal(await page.locator('#result-title').textContent(),'胜利');
  assert.match(await page.locator('#player-experience-reward').textContent(),/玩家经验 \+100.*Lv\.1 → Lv\.2/);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('gachamu-v1')).player.experience),150);
  await page.screenshot({path:'.tmp/player-level-victory.png'});
  await page.locator('.battle-result-continue').click();
  await page.waitForURL('**/stages.html');
  await page.locator('.return-home').click();
  await page.locator('html[data-screen="menu"].page-ready').waitFor();
  assert.equal(await page.locator('.player-level').textContent(),'Lv.2');
  assert.equal(await page.locator('.player-experience').textContent(),'50 / 150 EXP');
  await page.locator('.lobby-tile-primary').click();
  await page.locator('.stage-node').first().click();
  await page.locator('html.page-ready').waitFor();
  await page.locator('#prep-auto').click(); await page.locator('#prep-start').click();
  await page.locator('#battle-prep').waitFor({state:'hidden'});
  await page.locator('.game-topbar .return-home').click();
  await page.locator('#battle-result').waitFor();
  assert.equal(await page.locator('#result-title').textContent(),'失败');
  assert.equal(await page.locator('#player-experience-reward').isVisible(),false);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('gachamu-v1')).player.experience),150);
  assert.deepEqual(errors,[]);
  console.log('通过：真实战斗 UI 胜利发放经验并升级、结算文字、返回大厅等级进度同步、放弃作战不发经验，无页面错误。');
}finally{await browser.close();}
