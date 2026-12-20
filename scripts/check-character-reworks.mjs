import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {initialState,battleRoster} from '../gacha.js';
const {chromium}=await import(process.env.GACHAMU_PLAYWRIGHT?pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href:'playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
const origin=process.env.GACHAMU_TEST_URL||'http://localhost:5173';
const errors=[],failures=[];
await mkdir('.tmp',{recursive:true});
const deck=['超人族','复律','烬桢',...battleRoster.filter(item=>item.template).slice(0,11).map(item=>item.name)];
async function open({attack=0,fulvSkill=0,jinzhenSkill=0,mobile=false}={}){
  const context=await browser.newContext({viewport:mobile?{width:844,height:390}:{width:1440,height:900},...(mobile?{isMobile:true,hasTouch:true}:{})});
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  page.on('response',response=>{if(response.status()>=400 && /chaorenzu|character-rework|battle-character/.test(response.url()))failures.push(response.url());});
  const save=initialState();save.player.name='星河旅人';save.sound=false;
  for(const item of battleRoster)save.collection[item.name]=1;
  await page.addInitScript(({save,deck})=>{
    localStorage.setItem('gachamu-v1',JSON.stringify(save));localStorage.setItem('yesterstellar-battle-deck-v1',JSON.stringify(deck));
    localStorage.setItem('gachamu-reduced-motion','1');
  },{save,deck});
  // Training fixture changes only enemy health/attacks. All role rules, costs,
  // skill charge, turn limits, controls and state transitions remain real.
  await page.route('**/battle.js',async route=>{
    const response=await route.fetch(),source=await response.text();
    const fixture=`import {ENEMY_TYPES as fixtureEnemies,LEVELS as fixtureLevels} from './battle-data.js';
for(const enemy of Object.values(fixtureEnemies)){enemy.maxHp=100000;enemy.atk=${attack};enemy.def=0;enemy.res=0;enemy.skills=[];enemy.extraSummon=null;enemy.passive=null;enemy.attacks=[{style:'single',target:'taunt',mult:1,damageType:'物理'}];}
fixtureLevels.find(stage=>stage.id==='normal-1').enemies=['巡游哨兵'];\n`;
    await route.fulfill({response,body:fixture+source});
  });
  await page.goto(origin+'/battle.html?stage=normal-1',{referer:origin+'/stages.html'});
  await page.locator('html.page-ready').waitFor();
  for(const [name,index]of[['超人族',1],['复律',fulvSkill],['烬桢',jinzhenSkill]]){
    await page.locator(`[data-prep="${name}"]`).click();
    await page.locator(`[data-prep-skill="${index}"]`).click();
  }
  await page.locator('#prep-start').click();await page.locator('#battle-prep').waitFor({state:'hidden'});
  await idle(page);
  return {page,context};
}
async function idle(page){
  await page.waitForFunction(()=>document.body.classList.contains('chain-mode') || !document.querySelector('#open-prep').disabled || !document.querySelector('#battle-result').hidden,null,{timeout:20000});
  if(await page.locator('body').evaluate(node=>node.classList.contains('chain-mode'))){await page.locator('[data-chain-decline]').click();}
  assert.equal(await page.locator('#battle-result').isVisible(),false,'Training battle should remain active');
}
async function closePreview(page){const panel=page.locator('#operator-inspector');if(await panel.isVisible()){await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});}}
async function showHand(page){if(await page.locator('#hand-toggle').getAttribute('aria-expanded')==='false')await page.locator('#hand-toggle').click();}
async function play(page,name){
  await idle(page);await closePreview(page);await showHand(page);
  const card=page.getByRole('button',{name:'选择'+name,exact:true});await card.click();
  assert.equal(await page.locator('#release-card').isEnabled(),true,`${name} must be playable`);
  await page.locator('#release-card').click();await idle(page);
}
async function turn(page){await closePreview(page);await page.locator('#end-turn').click();await idle(page);}
async function inspect(page,name){await closePreview(page);if(await page.locator('#hand-toggle').getAttribute('aria-expanded')==='true')await page.locator('#hand-toggle').click();await page.getByRole('button',{name:'查看'+name,exact:true}).click();}
async function standby(page){await closePreview(page);await page.getByRole('button',{name:'查看超人族待机单位',exact:true}).click();}
try{
  const {page,context}=await open();
  await play(page,'执旗手');assert.match(await page.locator('#hand-note').textContent(),/出牌 0/);
  const chao=page.getByRole('button',{name:'选择超人族',exact:true});
  assert.equal(await chao.evaluate(node=>node.classList.contains('is-unplayable')),false,'Standby deployment must be usable after the play action is spent');
  await play(page,'超人族');
  assert.equal(await page.locator('#standby-deployments').isVisible(),true);
  assert.equal(await page.locator('#deploy-count').textContent(),'1 / 4');
  assert.match(await page.locator('#hand-note').textContent(),/出牌 0/);
  await standby(page);assert.match(await page.locator('#preview-skill-meta').textContent(),/待机.*不占部署位/);
  assert.equal(await page.locator('[data-skill-activate]').isDisabled(),true);
  for(const name of ['策士','指挥员','冲锋手']){await turn(page);await play(page,name);}
  await turn(page);assert.equal(await page.locator('#deploy-count').textContent(),'4 / 4');
  await standby(page);assert.match(await page.locator('[data-skill-activate]').textContent(),/部署位不足/);
  assert.equal(await page.locator('[data-skill-activate]').isDisabled(),true);
  await inspect(page,'执旗手');await page.locator('[data-retreat]').click();await idle(page);
  await standby(page);assert.equal(await page.locator('[data-skill-activate]').isEnabled(),true);
  await page.locator('[data-skill-activate]').click();await idle(page);
  assert.equal(await page.locator('#standby-deployments').isVisible(),false);assert.equal(await page.locator('#deploy-count').textContent(),'4 / 4');
  const before=Number(await page.locator('#battle-cost').textContent());
  await showHand(page);await page.getByRole('button',{name:'选择复律',exact:true}).click();await page.locator('#swap-card').click();await idle(page);
  assert.equal(Number(await page.locator('#battle-cost').textContent()),before+2);
  for(let count=0;count<3;count++)await turn(page);
  assert.equal(await page.locator('#standby-deployments').isVisible(),true);assert.equal(await page.locator('#deploy-count').textContent(),'3 / 4');
  await page.screenshot({path:'.tmp/chaorenzu-standby.png'});
  const images=await page.evaluate(async()=>Promise.all(['assets/characters/chaorenzu.webp','assets/characters/chaorenzu_awakened.webp','assets/avatars/chaorenzu.webp'].map(async src=>{
    const image=new Image();image.src=src;await image.decode();return [image.naturalWidth,image.naturalHeight];
  })));
  assert.deepEqual(images,[[1024,1728],[1024,1536],[512,512]]);
  await context.close();

  const ward=await open({attack:600,fulvSkill:1});
  await ward.page.locator('#debug-toggle').click();await ward.page.locator('#debug-cost-amount').fill('6');
  await ward.page.locator('#debug-add-cost').click();await idle(ward.page);await ward.page.locator('#debug-close').click();
  await play(ward.page,'复律');await turn(ward.page);await turn(ward.page);
  await inspect(ward.page,'复律');assert.equal(await ward.page.locator('#preview-skill-name').textContent(),'五度鸣奏曲');
  assert.equal(await ward.page.locator('[data-skill-activate]').isEnabled(),true);
  await ward.page.locator('[data-skill-activate]').click();await idle(ward.page);await turn(ward.page);
  assert.equal(await ward.page.locator('#shared-shield').isVisible(),true);assert.match(await ward.page.locator('#shared-shield').textContent(),/400/);
  await inspect(ward.page,'复律');assert.match(await ward.page.locator('#preview-health-text').textContent(),/2050/);
  await closePreview(ward.page);await ward.page.screenshot({path:'.tmp/fulv-shared-shield.png'});
  await turn(ward.page);assert.match(await ward.page.locator('#shared-shield').textContent(),/350/);
  await ward.context.close();

  const support=await open({jinzhenSkill:0,mobile:true});await turn(support.page);await play(support.page,'烬桢');
  await inspect(support.page,'烬桢');assert.equal(await support.page.locator('#preview-role').textContent(),'辅助 · 护佑者');
  assert.equal(await support.page.locator('#preview-skill-name').textContent(),'余烬');assert.match(await support.page.locator('#preview-skill-meta').textContent(),/被动.*自动开启/);
  assert.equal(await support.page.locator('.unit-sp.is-active:not(.is-empty)').count(),1);
  await support.page.screenshot({path:'.tmp/jinzhen-passive-mobile.png'});
  await support.context.close();
  assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);
  console.log('通过：超人族无出牌次数部署、满格待机与开技限制、腾位开技、换牌回费和结束归位；复律共享盾与主题曲；烬桢手机被动技能；两张立绘及头像加载，无页面错误。');
}finally{await browser.close();}
