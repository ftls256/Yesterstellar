import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {initialState, DEFAULT_OPERATOR} from '../gacha.js';
const {chromium}=await import(pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href);
const browser=await chromium.launch({channel:'msedge',headless:true});
const save=initialState();save.player={name:'星河图书管理员',avatar:DEFAULT_OPERATOR,experience:780};
await mkdir('.tmp/player-personalization',{recursive:true});
try{
  const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(save=>{
    if(!localStorage.getItem('gachamu-v1'))localStorage.setItem('gachamu-v1',JSON.stringify(save));
    localStorage.setItem('gachamu-reduced-motion','0');localStorage.setItem('gachamu-background-music','0');
    window.__profileAnimations=[];const animate=Element.prototype.animate;
    Element.prototype.animate=function(frames,options){
      if(this.matches?.('.personalization-screen,.personalization-avatar-panel'))window.__profileAnimations.push({target:this.className,frames,options});
      return animate.call(this,frames,options);
    };
  },save);
  await page.goto((process.env.GACHAMU_TEST_URL||'http://localhost:5173')+'/?return=1#menu');
  await page.locator('#page-loader').waitFor({state:'hidden'});
  const profile=page.locator('.personalization-screen'),identity=page.locator('.lobby-player-identity'),panel=page.locator('.personalization-avatar-panel'),discard=page.locator('.personalization-discard');
  const name=profile.locator('.personalization-name'),signature=profile.locator('.personalization-signature'),gear=profile.locator('.personalization-gear'),avatar=profile.locator('.personalization-avatar'),close=profile.locator('.personalization-close');
  const waitRipple=()=>page.waitForFunction(()=>getComputedStyle(document.querySelector('.personalization-screen')).clipPath==='none');
  const open=async()=>{await identity.click();await profile.waitFor({state:'visible'});await waitRipple();};
  const closePanel=async()=>{await panel.locator('.settings-close').click();await panel.waitFor({state:'hidden'});};
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gachamu-v1')).player);
  // Seek all tracks together to check the actual clipped dialog, not just the animation arguments.
  const sampleRipple=async(entering)=>{
    const samples=await profile.evaluate((node,entering)=>{
      const trigger=document.querySelector('.lobby-player-identity'),box=trigger.getBoundingClientRect();
      const x=Math.round(box.right-10),y=Math.round(box.top+10);
      if(entering)trigger.dispatchEvent(new MouseEvent('click',{clientX:x,clientY:y,detail:1}));
      else node.querySelector('.personalization-close').click();
      const tracks=node.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().duration===500);
      for(const a of tracks)a.pause();
      const frames=[0,150,330,500].map(time=>{
        for(const a of tracks)a.currentTime=time;
        const opacity=selector=>Number(getComputedStyle(node.querySelector(selector)).opacity);
        return {radius:parseFloat(getComputedStyle(node).clipPath.slice(7)),rings:Number(getComputedStyle(node,'::after').opacity),
          avatar:opacity('.personalization-avatar'),name:opacity('h1'),signature:opacity('.personalization-signature'),growth:opacity('.personalization-growth')};
      });
      for(const a of tracks)a.currentTime=entering?150:350;
      return {frames,origin:[parseFloat(node.style.getPropertyValue('--ripple-x')),parseFloat(node.style.getPropertyValue('--ripple-y'))],
        x,y,farthest:Math.hypot(x,innerHeight-y),backdrop:getComputedStyle(node,'::backdrop').backgroundColor};
    },entering);
    const [start,early,late,end]=entering?samples.frames:samples.frames.reverse();
    assert.equal(start.radius,0);assert.ok(early.radius>0&&early.radius<late.radius&&late.radius<end.radius);
    assert.equal(samples.backdrop,'rgba(0, 0, 0, 0)');assert.ok(early.rings>0&&end.rings===0);
    if(entering){
      assert.deepEqual(samples.origin,[samples.x,samples.y]);assert.ok(end.radius>=samples.farthest);
      assert.ok(late.avatar>late.name&&late.name>late.signature&&late.signature>late.growth);
      assert.equal(end.growth,1);
    }
    await page.screenshot({path:`.tmp/player-personalization/ripple-${entering?'in':'out'}.png`});
    await profile.evaluate(node=>node.getAnimations({subtree:true}).filter(a=>a.playState==='paused').forEach(a=>a.play()));
  };
  await identity.waitFor();await sampleRipple(true);await waitRipple();
  await sampleRipple(false);await profile.waitFor({state:'hidden'});
  assert.equal(await identity.evaluate(node=>{
    node.click();document.querySelector('.personalization-close').click();
    return document.querySelector('.personalization-screen').open;
  }),false,'Closing before the first frame must not flash the full profile');
  await profile.evaluate(node=>{
    document.querySelector('.lobby-player-identity').click();
    const tracks=node.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().duration===500);
    for(const a of tracks)a.currentTime=180;
    const before=getComputedStyle(node).clipPath;
    node.querySelector('.personalization-close').click();
    if(!node.open||getComputedStyle(node).clipPath!==before)throw Error('Interrupted entry must reverse in place');
  });
  await profile.waitFor({state:'hidden'});
  await open();
  assert.equal(await profile.locator('[role=status]').count(),0);
  assert.equal(await signature.evaluate(node=>node.tagName),'INPUT');
  assert.equal(await name.getAttribute('maxlength'),'15');
  const font=await name.evaluate(node=>getComputedStyle(node).fontSize);
  await gear.click();assert.equal(await gear.getAttribute('aria-label'),'保存个人资料');assert.equal(await gear.locator('circle').count(),0);
  assert.ok((await profile.locator('.personalization-wrench').boundingBox()).width<=24);
  await name.fill('短');await name.press('Enter');assert.equal((await saved()).name,save.player.name);
  await gear.click();assert.equal(await name.evaluate(node=>node.validity.customError),true);
  const longName='星河图书馆里读书的十五字旅人名',multiline='收藏每一颗星，在图书馆里';
  await name.fill(longName);await name.press('End');await name.pressSequentially('额外字符');assert.equal(await name.inputValue(),longName);
  assert.equal(await name.evaluate(node=>getComputedStyle(node).fontSize),font);
  assert.ok(await name.evaluate(node=>Math.abs(node.getBoundingClientRect().width/parseFloat(getComputedStyle(node).fontSize)-15)<.05));
  await signature.fill('星'.repeat(30));await signature.press('End');await signature.pressSequentially('extra');
  assert.equal((await signature.inputValue()).length,30,'Thirty Chinese characters exhaust weighted cap');
  await signature.fill('a'.repeat(60));await signature.press('End');await signature.pressSequentially('extra');
  assert.equal((await signature.inputValue()).length,60);
  await signature.fill('星河'+'a'.repeat(56));await signature.press('End');await signature.pressSequentially('x');
  assert.equal(await signature.inputValue(),'星河'+'a'.repeat(56));
  await signature.press('Enter');assert.ok(!(await signature.inputValue()).includes('\n'));
  await signature.fill(multiline);
  await avatar.click();
  const blurSamples=await panel.evaluate(node=>{
    const animation=node.getAnimations({subtree:true}).find(item=>item.effect.getKeyframes().some(frame=>'backdropFilter' in frame));
    if(!animation)return [];
    animation.pause();
    const samples=[0,125,250].map(time=>{animation.currentTime=time;return parseFloat(getComputedStyle(node,'::backdrop').backdropFilter.match(/[\d.]+/)?.[0]||'0');});
    animation.play();return samples;
  });
  assert.ok(blurSamples.length===3&&blurSamples[0]<blurSamples[1]&&blurSamples[1]<blurSamples[2],JSON.stringify(blurSamples));
  await panel.locator('[data-avatar-index="-1"]').click();await closePanel();
  assert.equal(await avatar.locator('.default-user').count(),1);assert.equal(await identity.locator('.default-user').count(),0);
  assert.deepEqual(await saved(),save.player,'No field saves before checkmark');
  await close.click();await discard.waitFor({state:'visible'});assert.equal(await discard.locator('h2').textContent(),'本次修改暂未保存，是否退出？');
  await discard.locator('[data-keep]').click();assert.equal(await signature.inputValue(),multiline);
  await close.click();await discard.locator('[data-discard]').click();await profile.waitFor({state:'hidden'});assert.deepEqual(await saved(),save.player);
  await open();assert.equal(await name.inputValue(),save.player.name);assert.equal(await signature.inputValue(),'');
  await gear.click();await name.fill(longName);await signature.fill(multiline);await avatar.click();await panel.locator('[data-avatar-index="-1"]').click();await closePanel();await gear.click();
  assert.deepEqual(await saved(),{...save.player,name:longName,avatar:null,signature:multiline});
  assert.equal(await identity.locator('.player-name').textContent(),longName);
  await close.click();await profile.waitFor({state:'hidden'});assert.equal(await discard.isVisible(),false);
  await page.reload();await page.locator('#page-loader').waitFor({state:'hidden'});
  if(await page.locator('#start').isVisible()){await page.locator('#start').click();await page.locator('#page-loader').waitFor({state:'hidden'});}
  await open();assert.equal(await name.inputValue(),longName);assert.equal(await signature.inputValue(),multiline);assert.equal(await avatar.locator('.default-user').count(),1);
  await gear.click();await avatar.click();await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});assert.equal(await profile.isVisible(),true);await gear.click();
  for(const[width,height]of[[1920,1080],[1280,720],[844,390],[667,375],[390,844]]){
    await page.setViewportSize({width,height});
    await gear.click();await signature.fill('星河'.repeat(15));
    const layout=await profile.evaluate(node=>{
      const field=node.querySelector('.personalization-name'),bounds=node.getBoundingClientRect(),growth=node.querySelector('.personalization-growth').getBoundingClientRect(),signature=node.querySelector('.personalization-signature').getBoundingClientRect();
      const sig=node.querySelector('.personalization-signature'),size=parseFloat(getComputedStyle(sig).fontSize);
      if(Math.abs(size*2-parseFloat(getComputedStyle(field).fontSize))>.01)throw Error('Signature must be half the name font size');
      if(Math.abs(signature.width-size*30)>1)throw Error('Signature underline must span 30 Chinese characters');
      return{fullscreen:Math.abs(bounds.width-innerWidth)<1&&Math.abs(bounds.height-innerHeight)<1,noOverflow:node.scrollWidth<=node.clientWidth+1,nameFits:field.scrollWidth<=field.clientWidth+1,growthBelow:growth.top>=signature.bottom};
    });
    assert.deepEqual(layout,{fullscreen:true,noOverflow:true,nameFits:true,growthBelow:true},`${width}x${height}`);
    await page.screenshot({path:`.tmp/player-personalization/${width}x${height}.png`});
    assert.equal((await signature.inputValue()).length,30);
    await avatar.click();await closePanel();await signature.fill(multiline);await gear.click();
  }
  await page.setViewportSize({width:1440,height:900});await gear.click();await name.fill(save.player.name);
  await page.screenshot({path:'.tmp/player-personalization/editing.png'});
  await avatar.click();await panel.evaluate(async node=>Promise.all(node.getAnimations().map(animation=>animation.finished)));
  await page.screenshot({path:'.tmp/player-personalization/avatar-panel.png'});await closePanel();await gear.click();
  await page.evaluate(()=>document.activeElement?.blur());await page.screenshot({path:'.tmp/player-personalization/preview.png'});
  await page.keyboard.press('Escape');await profile.waitFor({state:'hidden'});
  const animations=await page.evaluate(()=>window.__profileAnimations);
  assert.ok(animations.some(item=>item.target.includes('avatar-panel')&&item.frames.at(-1).transform==='translateX(100%)'));
  assert.ok(animations.every(item=>item.options.duration===(item.target.includes('avatar-panel')?250:500)));
  const waves=animations.filter(item=>item.frames[0].clipPath);
  assert.ok(waves.some(item=>item.options.direction==='normal')&&waves.some(item=>item.options.direction==='reverse'));
  const backdrops=animations.filter(item=>item.options.pseudoElement==='::backdrop');
  assert.ok(backdrops.some(item=>item.frames[0].backdropFilter==='blur(0px)'&&item.frames.at(-1).backdropFilter==='blur(3px)'));
  assert.ok(backdrops.some(item=>item.frames.at(-1).backdropFilter==='blur(0px)'));
  await page.evaluate(async()=>{(await import('./motion-preference.js')).setReducedMotion(true);});
  const count=await page.evaluate(()=>window.__profileAnimations.length);
  await open();await gear.click();await avatar.click();await closePanel();await close.click();await profile.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.__profileAnimations.length),count);assert.deepEqual(errors,[]);
  await context.close();
  console.log('通过：单行签名60加权字符/中文占2、半号字体/30字下划线、500ms 涟漪进退场与快速关闭、√保存和退出确认、头像渐变模糊、五种视口及减少动态效果，无页面错误。');
}finally{await browser.close();}
