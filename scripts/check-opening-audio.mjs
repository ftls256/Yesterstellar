import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {initialState} from '../gacha.js';
const {chromium}=await import(pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href);
const browser=await chromium.launch({channel:'msedge',headless:true});
const origin=process.env.GACHAMU_TEST_URL||'http://localhost:5173';
const errors=[];
async function open({blocked=false,disabled=false,mobile=false}={}){
 const context=await browser.newContext({viewport:mobile?{width:844,height:390}:{width:1440,height:900},...(mobile?{isMobile:true,hasTouch:true}:{})});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 const save=initialState();save.player.name='星河旅人';save.sound=false;
 await page.addInitScript(({save,blocked,disabled})=>{
  if(!localStorage.getItem('gachamu-v1'))localStorage.setItem('gachamu-v1',JSON.stringify(save));
  localStorage.setItem('gachamu-reduced-motion','1');
  if(disabled)localStorage.setItem('gachamu-background-music','0');
  if(blocked){
   const play=HTMLMediaElement.prototype.play;let first=true;
   HTMLMediaElement.prototype.play=function(){if(first){first=false;return Promise.reject(new DOMException('autoplay blocked','NotAllowedError'));}return play.call(this);};
  }
 },{save,blocked,disabled});
 await page.goto(origin);await page.locator('html.page-ready').waitFor();
 return {page,context};
}
async function waitPlaying(page){
 await page.waitForFunction(()=>{const a=document.querySelector('#opening-music');return a&&a.dataset.state==='playing'&&!a.paused&&a.readyState>=2;},null,{timeout:15000});
}
async function silence(page){await page.waitForFunction(()=>document.querySelector('#opening-music').paused,null,{timeout:4000});}
async function saved(page,key){return page.evaluate(key=>localStorage.getItem(key),key);}
try{
 const {page,context}=await open({blocked:true});
 await page.waitForFunction(()=>document.querySelector('#opening-music')?.dataset.state==='blocked');
 assert.equal(await page.locator('audio').count(),1);
 await page.locator('.opening-logo').click();await waitPlaying(page);
 const metadata=await page.locator('#opening-music').evaluate(a=>({duration:a.duration,loop:a.loop,src:a.getAttribute('src'),error:a.error?.code}));
 assert.ok(Number.isFinite(metadata.duration)&&metadata.duration>1,JSON.stringify(metadata));assert.equal(metadata.loop,true);assert.equal(metadata.error,undefined);
 assert.equal(metadata.src,'assets/music/starting_page.mp3');
 const before=await page.locator('#opening-music').evaluate(a=>a.currentTime);await page.waitForTimeout(200);
 assert.ok(await page.locator('#opening-music').evaluate(a=>a.currentTime)>before,'MP3 must decode and advance, not just resolve play()');
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});await silence(page);
 const paused=await page.locator('#opening-music').evaluate(a=>a.currentTime);await page.waitForTimeout(150);
 assert.ok(Math.abs(await page.locator('#opening-music').evaluate(a=>a.currentTime)-paused)<.05);
 await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});await waitPlaying(page);
 await page.locator('#start').click();await page.locator('#page-loader').waitFor({state:'hidden'});await silence(page);
 await page.locator('.settings-button').click();
 assert.equal(await page.locator('#settings-music').isChecked(),true);
 await page.locator('#settings-music-volume').fill('45');assert.equal(await saved(page,'gachamu-music-volume'),'0.45');
 await page.locator('#settings-music').uncheck();assert.equal(await saved(page,'gachamu-background-music'),'0');
 await page.locator('.settings-dialog .settings-close').click();await page.locator('[data-exit]').click();await page.locator('html[data-screen="opening"]').waitFor();await silence(page);
 await page.locator('.opening-logo').click();await page.waitForTimeout(250);await silence(page);
 // Preferences resume only if the music scene is visible, not when enabling from the lobby.
 await page.evaluate(async()=>(await import('./audio.js')).setMusicEnabled(true));await waitPlaying(page);
 await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));await silence(page);
 await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));await waitPlaying(page);
 assert.equal(await page.locator('#opening-music').count(),1);
 await page.locator('#opening-music').evaluate(a=>{a.currentTime=a.duration-.18;});
 await page.waitForTimeout(600);assert.ok(await page.locator('#opening-music').evaluate(a=>a.currentTime)<3,'Audio must loop');
 await page.locator('#start').click();await page.locator('#page-loader').waitFor({state:'hidden'});await silence(page);
 await page.evaluate(async()=>{const a=await import('./audio.js');a.setMusicEnabled(false);a.setMusicEnabled(true);});await page.waitForTimeout(250);await silence(page);
 await page.locator('[data-exit]').click();await page.locator('html[data-screen="opening"]').waitFor();await waitPlaying(page);
 // Disposing a scene player removes listeners and pending fade timers safely.
 const removed=await page.evaluate(async()=>{
  const {BackgroundMusic}=await import('./audio.js');
  const music=new BackgroundMusic({src:'assets/music/starting_page.mp3',id:'temporary-music',fade:1});
  music.setActive(true);music.destroy();return !document.querySelector('#temporary-music');
 });assert.equal(removed,true);
 console.log('MP3 metadata:',metadata);
 await context.close();
 const muted=await open({disabled:true,mobile:true});await muted.page.locator('.opening-logo').tap();await muted.page.waitForTimeout(200);await silence(muted.page);
 await muted.page.evaluate(async()=>(await import('./audio.js')).setMusicEnabled(true));await muted.page.locator('.opening-logo').tap();await waitPlaying(muted.page);await muted.context.close();
 assert.deepEqual(errors,[]);
 console.log('通过：用户MP3真实解码与循环、自动播放拦截后手势解锁、开屏/大厅淡出切换、音乐独立开关与音量保存、后台和页面恢复、无重复播放器与清理、手机触摸播放，无页面错误。');
}finally{await browser.close();}
