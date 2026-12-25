import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {initialState} from '../gacha.js';
import {recruitmentCostLabel} from '../recruitment-confirmation.js';
const {chromium}=await import(pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href);
const browser=await chromium.launch({channel:'msedge',headless:true});
const origin=process.env.GACHAMU_TEST_URL||'http://localhost:5173';
const errors=[];
assert.equal(recruitmentCostLabel({tickets:3,jade:4200}),'3寻访凭证、4200合成玉');
async function open(tickets,jade,mobile=false){
 const context=await browser.newContext({viewport:mobile?{width:844,height:390}:{width:1440,height:900},...(mobile?{isMobile:true,hasTouch:true}:{})});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 const state=initialState();state.player.name='星河旅人';state.sound=false;state.tickets=tickets;state.jade=jade;state.deployed=[];
 await page.addInitScript(state=>{localStorage.setItem('gachamu-v1',JSON.stringify(state));localStorage.setItem('gachamu-reduced-motion','1');},state);
 await page.goto(origin+'/recruitment.html',{referer:origin+'/'});await page.locator('html.page-ready').waitFor();
 return {context,page};
}
async function balance(page){return page.evaluate(()=>{const s=JSON.parse(localStorage.getItem('gachamu-v1'));return [s.tickets,s.jade,s.total];});}
try{
 for(const [tickets,jade,count,label]of[[10,0,10,'10寻访凭证'],[0,6000,10,'6000合成玉'],[3,5000,10,'3寻访凭证、4200合成玉'],[1,0,1,'1寻访凭证'],[0,600,1,'600合成玉']]){
  const {page,context}=await open(tickets,jade,tickets===3);
  assert.equal((await page.locator('[data-pull="1"]').textContent()).trim(),'寻访一次');
  assert.equal((await page.locator('[data-pull="10"]').textContent()).trim(),'寻访十次');
  assert.equal(await page.locator('.pool-draw-actions i,.pool-draw-actions small').count(),0);
  const before=await balance(page);
  await page.locator(`[data-pull="${count}"]`).click();await page.locator('#draw-confirm-dialog').waitFor();
  assert.equal(await page.locator('#draw-confirm-question').textContent(),`是否消耗${label}进行${count}次寻访？`);
  assert.deepEqual(await balance(page),before);assert.equal(await page.locator('#recruitment-dialog').isVisible(),false);
  await page.locator('#draw-confirm-cancel').click();assert.deepEqual(await balance(page),before);
  await page.locator(`[data-pull="${count}"]`).click();await page.keyboard.press('Escape');assert.deepEqual(await balance(page),before);
  await page.locator(`[data-pull="${count}"]`).click();await page.locator('#draw-confirm-accept').click();await page.locator('#recruitment-dialog').waitFor();
  assert.deepEqual(await balance(page),[Math.max(0,tickets-count),jade-Math.max(0,count-tickets)*600,count]);
  await context.close();
 }
 const {page,context}=await open(3,5000);
 // A module fixture models a cross-tab balance change without accessing application internals.
 const quoteChanges=await page.evaluate(async()=>{
  const {RecruitmentConfirmation}=await import('./recruitment-confirmation.js');
  const state=JSON.parse(localStorage.getItem('gachamu-v1'));let calls=0;
  document.querySelector('#draw-confirm-dialog').remove();
  const ui=new RecruitmentConfirmation({getState:()=>state,onConfirm:()=>calls++});
  ui.request(10);state.tickets=2;ui.accept.click();
  const changed={calls,question:ui.question.textContent,notice:ui.status.textContent};
  ui.accept.click();ui.accept.click();
  const once=calls;
  await new Promise(resolve=>setTimeout(resolve,0));
  state.tickets=0;state.jade=0;ui.request(10);
  return {changed,once,disabled:ui.accept.disabled,status:ui.status.textContent};
 });
 assert.equal(quoteChanges.changed.calls,0);assert.match(quoteChanges.changed.question,/2寻访凭证、4800合成玉/);assert.match(quoteChanges.changed.notice,/再次确认/);
 assert.equal(quoteChanges.once,1);assert.equal(quoteChanges.disabled,true);assert.match(quoteChanges.status,/6000/);
 await context.close();
 const lobby=await open(10,0);
 await lobby.page.goto(origin+'/?return=1#menu',{referer:origin+'/recruitment.html'});await lobby.page.locator('html.page-ready').waitFor();
 const entry=lobby.page.locator('#start');
 if(await entry.isVisible())await entry.click();
 await lobby.page.locator('.lobby-player-identity').waitFor();
 for(const [width,height]of[[1440,900],[390,844],[844,390]]){
  await lobby.page.setViewportSize({width,height});await lobby.page.waitForTimeout(200);
  const bar=await lobby.page.evaluate(()=>{
   const p=document.querySelector('.lobby-player-identity'),b=p.querySelector('.player-experience-bar');
   const a=p.getBoundingClientRect(),r=b.getBoundingClientRect(),s=getComputedStyle(b);
   return {width:a.width,barWidth:r.width,gap:r.bottom-a.bottom,left:r.left-a.left,radius:getComputedStyle(p).borderBottomLeftRadius,shadow:s.boxShadow,lowerRadius:s.borderBottomLeftRadius};
  });
  assert.ok(Math.abs(bar.width-bar.barWidth)<1,JSON.stringify(bar));assert.ok(Math.abs(bar.gap-5)<1,JSON.stringify(bar));
  assert.ok(Math.abs(bar.left)<1,JSON.stringify(bar));assert.notEqual(bar.shadow,'none');assert.equal(bar.lowerRadius,bar.radius);
 }
 await lobby.context.close();assert.deepEqual(errors,[]);
 console.log('通过：纯凭证、纯合成玉、混合消耗，取消/Escape不扣费，材料变更重新确认、防重复扣费与不足禁用；经验条全宽无缝衔接、圆角阴影及桌面手机布局。');
}finally{await browser.close();}
