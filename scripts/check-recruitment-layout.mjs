import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {initialState} from '../gacha.js';
const {chromium}=await import(process.env.GACHAMU_PLAYWRIGHT?pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href:'playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
const origin=process.env.GACHAMU_TEST_URL||'http://localhost:5173';
const errors=[],checks=[];
await mkdir('.tmp',{recursive:true});
async function open(mobile=false){
 const context=await browser.newContext({viewport:{width:1440,height:900},...(mobile?{viewport:{width:844,height:390},isMobile:true,hasTouch:true}:{})});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 const state=initialState();state.player.name='星河旅人';state.sound=false;state.tickets=100;state.jade=100000;
 await page.addInitScript(state=>{if(!localStorage.getItem('gachamu-v1'))localStorage.setItem('gachamu-v1',JSON.stringify(state));localStorage.setItem('gachamu-reduced-motion','1');},state);
 await page.goto(origin+'/recruitment.html',{referer:origin+'/'});await page.locator('html.page-ready').waitFor();
 return {page,context};
}
async function layout(page){
 const result=await page.evaluate(()=>{
  const box=selector=>document.querySelector(selector).getBoundingClientRect();
  const banner=box('.banner'),stage=box('.pool-stage'),position=box('.pool-position');
  const actions=box('.pool-draw-actions'),pity=box('.pity-overlay'),heading=box('.banner-top');
  const inside=(a,b)=>a.left>=b.left-.5&&a.right<=b.right+.5&&a.top>=b.top-.5&&a.bottom<=b.bottom+.5;
  const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  const cards=[...document.querySelectorAll('[data-encounter]')].map(node=>node.getBoundingClientRect());
  const small=innerHeight<=600&&innerWidth>innerHeight;
  const copyBottom=Math.max(...[...document.querySelectorAll('.hero-copy>*')].filter(node=>node.getBoundingClientRect().height>0).map(node=>node.getBoundingClientRect().bottom));
   return {size:[innerWidth,innerHeight],frame:banner.toJSON(),cardSizes:cards.map(card=>[card.width,card.height]),
   margins:banner.left>10&&innerWidth-banner.right>10&&banner.top>0,
   bannerTall:banner.height>stage.height*.95,actionsInside:inside(actions,banner),
   actionsOnRight:banner.right-actions.right<30,actionsOnBottom:banner.bottom-actions.bottom<24, cardsAbovePity:cards.every(card=>card.bottom<=pity.top-6), cardsOnLeft:Math.abs(cards[0].left-pity.left)<5,
   cardsInside:cards.every(card=>inside(card,banner)),cardsShort:cards.every(card=>card.height<banner.height*.64), cardsBelowCopy:cards.every(card=>card.top>=copyBottom+6),
   controlsClear:cards.every(card=>!overlap(card,actions)&&!overlap(card,pity))&&!overlap(actions,heading),
   footerBelow:position.top>=banner.bottom&&position.bottom<=innerHeight+1,
   footerOnly:[...document.querySelector('#gacha-view').children].every(node=>node.matches('.pool-stage,.pool-position')),
   noOldControls:!document.querySelector('.recruitment-actions,#preview-grid,#all-roster-btn'),
   oneSquare:document.querySelectorAll('.pool-position-dot').length===1&&document.querySelector('.pool-position-dot').classList.contains('is-selected'),
   squareSize:[box('.pool-position-dot').width,box('.pool-position-dot').height],
   filled:getComputedStyle(document.querySelector('.pool-position-dot')).backgroundColor,
   overflow:document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight,
   title:document.title,containers:['html','body','.app-shell','.app-shell>main','#gacha-view'].map(selector=>{
    const node=document.querySelector(selector),style=getComputedStyle(node);return {selector,height:node.getBoundingClientRect().height,cssHeight:style.height,minHeight:style.minHeight,flex:style.flex,boxSizing:style.boxSizing};
   })};
 });checks.push(result);
 for(const field of ['margins','bannerTall','actionsInside','actionsOnRight','actionsOnBottom','cardsAbovePity','cardsOnLeft','cardsInside','cardsShort','cardsBelowCopy','controlsClear','footerBelow','footerOnly','noOldControls','oneSquare'])assert.equal(result[field],true,`${field}: ${JSON.stringify(result)}`);
 assert.equal(result.squareSize[0],result.squareSize[1]);assert.notEqual(result.filled,'rgba(0, 0, 0, 0)');assert.equal(result.overflow,false);
 assert.equal(result.title,'昨日星河 YesterStellar');
}
async function draw(page,count,total){
 await page.locator(`[data-pull="${count}"]`).click();await page.locator('#draw-confirm-dialog').waitFor();await page.locator('#draw-confirm-accept').click();await page.locator('#recruitment-dialog').waitFor();
 await page.locator('.recruit-skip').click();await page.locator('#result-dialog').waitFor();await page.waitForTimeout(700);
 await page.locator('#result-dialog').click({position:{x:12,y:12}});await page.locator('#reward-dialog').waitFor();
 await page.locator('#reward-back').click();await page.locator('#reward-dialog').waitFor({state:'hidden'});
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('gachamu-v1')));
 assert.equal(saved.total,total);assert.equal(saved.tickets,100-total);assert.equal(saved.history.length,total);
 assert.equal(await page.locator('[data-pull]').count(),2);
}
try{
 const {page,context}=await open();await layout(page);
 for(let index=0;index<5;index++){
  await page.locator('[data-encounter]').nth(index).click();await page.locator('#pool-dialog').waitFor();
  assert.equal(await page.locator('#pool-dialog h2').textContent(),'本期相逢');assert.equal(await page.locator('#pool-dialog .pool-operator').count(),5);
  await page.locator('#pool-dialog [data-close]').click();
 }
 await page.locator('[data-encounter]').first().focus();await page.keyboard.press('Enter');await page.locator('#pool-dialog').waitFor();await page.keyboard.press('Escape');
 await page.locator('#rules-btn').click();await page.locator('#rules-dialog').waitFor();await page.locator('#rules-dialog [data-close]').click();
 await page.screenshot({path:'.tmp/recruitment-banner-desktop.png'});
 await draw(page,1,1);await draw(page,10,11);
 await page.locator('#history-btn').click();await page.locator('#history-dialog').waitFor();assert.match(await page.locator('#history-summary').textContent(),/11/);await page.locator('#history-dialog [data-close]').click();
 for(const [width,height]of[[1920,1080],[1280,720],[1024,600],[768,1024],[390,844],[320,568],[844,390],[667,375],[568,320]]){
  await page.setViewportSize({width,height});await page.waitForFunction(()=>Math.abs(document.body.getBoundingClientRect().height-innerHeight)<2);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await layout(page);
 }
 await context.close();
 const mobile=await open(true);await layout(mobile.page);
 await mobile.page.locator('[data-encounter]').first().tap();await mobile.page.locator('#pool-dialog').waitFor();await mobile.page.locator('#pool-dialog [data-close]').tap();
 await mobile.page.screenshot({path:'.tmp/recruitment-banner-mobile.png'});
 await mobile.context.close();
 await writeFile('.tmp/recruitment-banner-layout.json',JSON.stringify(checks,null,2));
 assert.deepEqual(errors,[]);
 console.log('通过：大图保留边距、角色短卡尺寸、角色点击和键盘打开本期相逢、右下单抽十连正常扣费与入账、底部唯一实心方框、九档窗口与触屏布局，无页面错误。');
}finally{await browser.close();}
