import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {initialState,battleRoster} from '../gacha.js';
import {buildProfile} from '../battle-data.js';
const {chromium}=await import(pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href);
const browser=await chromium.launch({channel:'msedge',headless:true});
const origin=process.env.GACHAMU_TEST_URL||'http://localhost:5173';
const KEY='yesterstellar-battle-skills-v1',errors=[];
try{
 const context=await browser.newContext({viewport:{width:1280,height:720}}),page=await context.newPage();
 page.on('pageerror',error=>errors.push(error.message));
 const save=initialState();save.player.name='星河旅人';save.sound=false;
 for(const item of battleRoster)save.collection[item.name]=1;
 await page.addInitScript(save=>{
  if(!localStorage.getItem('gachamu-v1')){
   localStorage.setItem('gachamu-v1',JSON.stringify(save));
   localStorage.setItem('yesterstellar-battle-deck-v1',JSON.stringify(['超人族','复律','烬桢']));
  }
  localStorage.setItem('gachamu-reduced-motion','1');
 },save);
 async function visit(stage='normal-1'){
  await page.goto(origin+'/battle.html?stage='+stage,{referer:origin+'/stages.html'});
  await page.locator('html.page-ready').waitFor();await page.locator('#battle-prep').waitFor();
 }
 async function chosen(name,index){
  await page.locator(`[data-prep="${name}"]`).click();
  assert.equal(await page.locator(`[data-prep-skill="${index}"]`).getAttribute('aria-pressed'),'true',name);
 }
 await visit();
 for(const name of ['超人族','复律','烬桢']){
  const item=battleRoster.find(item=>item.name===name),profile=buildProfile(item,battleRoster.indexOf(item),{});
  await chosen(name,profile.carried);
 }
 for(const [name,index]of[['超人族',0],['复律',2],['烬桢',1]]){
  await page.locator(`[data-prep="${name}"]`).click();await page.locator(`[data-prep-skill="${index}"]`).click();
 }
 assert.deepEqual(await page.evaluate(KEY=>JSON.parse(localStorage.getItem(KEY)),KEY),{'超人族':0,'复律':2,'烬桢':1});
 // Refresh follows the existing mandatory opening rule; return to the battle
 // through an authorized same-origin navigation and check preferences remain.
 await page.reload();await page.locator('html.page-ready').waitFor();await visit('elite-2');
 for(const [name,index]of[['超人族',0],['复律',2],['烬桢',1]])await chosen(name,index);
 await page.locator('#prep-clear').click();await page.locator('#prep-auto').click();
 await chosen('超人族',0);await chosen('复律',2);await chosen('烬桢',1);
 // Changing the selected team is independent of per-character skill memory.
 await page.evaluate(()=>localStorage.setItem('yesterstellar-battle-deck-v1',JSON.stringify(['超人族','复律','烬桢'])));
 await visit('normal-2');await page.locator('#prep-start').click();await page.locator('#battle-prep').waitFor({state:'hidden'});
 for(const [name,skill]of[['超人族','谎言'],['复律','移动编排'],['烬桢','木质化']]){
  await page.getByRole('button',{name:'选择'+name,exact:true}).click();
  assert.equal(await page.locator('#preview-skill-name').textContent(),skill);
  await page.keyboard.press('Escape');await page.locator('#operator-inspector').waitFor({state:'hidden'});
 }
 await page.locator('#open-prep').click();await page.locator('#battle-prep').waitFor();
 await chosen('复律',2);await page.locator('[data-prep-skill="1"]').click();await visit();await chosen('复律',1);
 for(const corrupted of ['{bad json','[]',JSON.stringify({'超人族':99,'复律':null,'烬桢':'2'})]){
  await page.evaluate(({KEY,corrupted})=>localStorage.setItem(KEY,corrupted),{KEY,corrupted});await visit();
  for(const name of ['超人族','复律','烬桢']){
   const item=battleRoster.find(item=>item.name===name),profile=buildProfile(item,battleRoster.indexOf(item),{});await chosen(name,profile.carried);
  }
 }
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('gachamu-v1')).collection),save.collection);
 assert.deepEqual(errors,[]);await context.close();
 console.log('通过：旧编队默认兼容、点击立即保存、刷新/换关恢复、清空重组保留、实际战斗携带上次技能、再次修改覆盖记忆、损坏索引安全回退，收藏不变，无页面错误。');
}finally{await browser.close();}
