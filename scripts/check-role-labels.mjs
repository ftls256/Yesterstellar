import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
import {initialState,roster} from '../gacha.js';
import {roleLabelFor} from '../battle-data.js';
const {chromium}=await import(pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href);
const browser=await chromium.launch({channel:'msedge',headless:true});
const origin=process.env.GACHAMU_TEST_URL||'http://localhost:5173';
const expected=Object.fromEntries(roster.map(item=>[item.name,roleLabelFor(item)]));
const errors=[];
await mkdir('.tmp',{recursive:true});
try{
 const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage();
 page.on('pageerror',error=>errors.push(error.message));
 const save=initialState();save.player.name='星河旅人';save.sound=false;save.tickets=100;
 for(const item of roster)save.collection[item.name]=1;
 await page.addInitScript(save=>{
  if(!localStorage.getItem('gachamu-v1'))localStorage.setItem('gachamu-v1',JSON.stringify(save));
  localStorage.setItem('gachamu-reduced-motion','1');
 },save);
 // Fix only the random source, to exercise actual reveal and results for the
 // reworked operator whose old label was unrelated to its class.
 await page.route('**/app.js',async route=>{
  const response=await route.fetch();await route.fulfill({response,body:'Math.random=()=>0;\n'+await response.text()});
 });
 await page.goto(origin+'/recruitment.html',{referer:origin+'/'});await page.locator('html.page-ready').waitFor();
 for(const card of await page.locator('[data-encounter]').all()){
  const name=await card.getAttribute('data-encounter');assert.equal(await card.locator('.pair-caption small').textContent(),expected[name]);
 }
 await page.locator('[data-encounter]').first().click();await page.locator('#pool-dialog').waitFor();
 await page.locator('[data-pool-filter="0"]').click();
 for(const card of await page.locator('#pool-list .pool-operator').all()){
  const name=await card.locator('h3').textContent();assert.ok((await card.locator('.operator-info p').textContent()).startsWith(expected[name]));
 }
 await page.locator('#pool-dialog [data-close]').click();
 await page.locator('[data-pull="1"]').click();await page.locator('#draw-confirm-accept').click();
 await page.locator('#recruitment-dialog').waitFor();
 await page.locator('.seal-handle').focus();await page.keyboard.press('Enter');
 await page.locator('.card-back').first().click();
 await page.waitForFunction(()=>document.querySelector('.recruit-scene').dataset.phase==='revealed');
 assert.equal(await page.locator('.reveal-identity h2').textContent(),'复律');
 assert.equal(await page.locator('.reveal-identity p').textContent(),'重装·铁卫');
 await page.locator('.recruit-skip').click();await page.locator('#result-dialog').waitFor();
 assert.equal(await page.locator('.single-result h2+p').textContent(),'重装·铁卫');
 await page.waitForTimeout(450);await page.locator('#result-dialog').click({position:{x:12,y:12}});await page.locator('#reward-back').click();
 await page.locator('[data-pull="10"]').click();await page.locator('#draw-confirm-accept').click();await page.locator('#recruitment-dialog').waitFor();
 await page.locator('.recruit-skip').click();await page.locator('#result-dialog').waitFor();
 assert.equal(await page.locator('.result-role').count(),10);
 assert.ok((await page.locator('.result-role').allTextContents()).every(label=>label==='重装·铁卫'));
 await page.goto(origin+'/upgrade.html',{referer:origin+'/recruitment.html'});await page.locator('html.page-ready').waitFor();
 assert.equal(await page.locator('.upgrade-card .card-class-label').count(),roster.length);
 for(const card of await page.locator('.upgrade-card').all()){
  const index=Number(await card.getAttribute('data-character'));
  assert.equal(await card.locator('.card-class-label').textContent(),expected[roster[index].name]);
 }
 for(const [width,height] of [[1440,900],[1024,600],[844,390],[568,320],[390,844]]){
  await page.setViewportSize({width,height});await page.waitForFunction(()=>Math.abs(document.body.getBoundingClientRect().height-innerHeight)<2);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const result=await page.locator('.upgrade-card').evaluateAll(cards=>cards.map(card=>{
   const label=card.querySelector('.card-class-label'),l=label.getBoundingClientRect(),r=card.getBoundingClientRect();
   return {inside:l.left>=r.left&&l.top>=r.top&&l.right<=r.right&&l.bottom<=r.bottom,
     complete:label.scrollWidth<=label.clientWidth+1,top:l.top-r.top,left:l.left-r.left};
  }));
  assert.ok(result.every(item=>item.inside&&item.complete&&item.top<12&&item.left<12),JSON.stringify({width,height,result}));
  if(width===1440)await page.screenshot({path:'.tmp/upgrade-profession-labels.png'});
  if(width===844)await page.screenshot({path:'.tmp/upgrade-profession-labels-mobile.png'});
 }
 assert.deepEqual(errors,[]);await context.close();
 console.log('通过：卡池展示、全部名单、实际抽卡揭晓、单抽/十连结算均显示真实职业分支；提升页全部卡牌左上角职业标签与战斗一致，五档窗口标签完整且不越框，无页面错误。');
}finally{await browser.close();}
