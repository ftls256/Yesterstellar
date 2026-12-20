import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {initialState,battleRoster} from '../gacha.js';
const {chromium}=await import(process.env.GACHAMU_PLAYWRIGHT?pathToFileURL(process.env.GACHAMU_PLAYWRIGHT).href:'playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
const origin=process.env.GACHAMU_TEST_URL||'http://localhost:5173';
const errors=[],records=[];
await mkdir('.tmp',{recursive:true});

async function check(image,label){
  await image.evaluate(async node=>{await node.decode();});
  const result=await image.evaluate(node=>{
    const frame=node.closest('.hand-art,.dossier-art,.prep-art,.prep-team-slot,.upgrade-card');
    if(!frame)throw new Error('Unknown portrait frame');
    const style=getComputedStyle(node), width=node.clientWidth,height=node.clientHeight;
    const fit=style.objectFit==='cover'?Math.max(width/node.naturalWidth,height/node.naturalHeight):Math.min(width/node.naturalWidth,height/node.naturalHeight);
    const position=style.objectPosition.split(' ').map(value=>parseFloat(value)/100);
    const dx=(width-node.naturalWidth*fit)*(position[0]||0),dy=(height-node.naturalHeight*fit)*(position[1]||0);
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(frame.clientWidth);canvas.height=Math.ceil(frame.clientHeight);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    let left=0,top=0,element=node;
    while(element && element!==frame){left+=element.offsetLeft;top+=element.offsetTop;element=element.offsetParent;}
    if(element!==frame)throw new Error('Unexpected portrait offset parent');
    ctx.drawImage(node,left+dx,top+dy,node.naturalWidth*fit,node.naturalHeight*fit);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let first=canvas.height;
    outer:for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++)if(pixels[(y*canvas.width+x)*4+3]>32){first=y;break outer;}
    return {src:node.getAttribute('src'),natural:[node.naturalWidth,node.naturalHeight],frame:[canvas.width,canvas.height],firstInk:first,fit:style.objectFit};
  });
  records.push({label,...result});
  assert.deepEqual(result.natural,label.startsWith('awakened ')?[1024,1536]:[1024,1728]);
  if(!label.startsWith('awakened ')){
    const minimum=Math.max(1,Math.min(4,Math.floor(result.frame[1]*.02)));
    assert.ok(result.firstInk>=minimum && result.firstInk<result.frame[1],`${label}: head/scene touches top edge: ${JSON.stringify(result)}`);
  }
}
try{
  for(const skin of ['default','awakened'])for(const [width,height]of[[1440,900],[1920,1080],[844,390]]){
    const context=await browser.newContext({viewport:{width,height},...(height<500?{isMobile:true,hasTouch:true}:{})});
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
    const save=initialState();save.player.name='星河旅人';save.sound=false;save.collection['超人族']=1;save.levels['超人族']=80;
    const deck=['超人族',...battleRoster.filter(item=>item.template).slice(0,13).map(item=>item.name)];
    for(const name of deck)save.collection[name]=1;
    await page.addInitScript(({save,skin,deck})=>{
      localStorage.setItem('gachamu-v1',JSON.stringify(save));localStorage.setItem('gachamu-reduced-motion','1');
      localStorage.setItem('gachamu-character-skins',JSON.stringify({'超人族':skin}));
      localStorage.setItem('yesterstellar-battle-deck-v1',JSON.stringify(deck));
    },{save,skin,deck});
    await page.goto(origin+'/battle.html?stage=normal-1',{referer:origin+'/stages.html'});
    await page.locator('html.page-ready').waitFor();await page.locator('[data-prep="超人族"]').click();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await check(page.locator('#prep-dossier .dossier-art img'),`${skin} ${width} dossier`);
    if(width===1440 && skin==='awakened')await page.screenshot({path:'.tmp/chaorenzu-redrawn-prep.png'});
    await page.locator('[data-prep-team="opening"]').click();
    await check(page.locator('#prep-team-popup img').first(),`${skin} ${width} team card`);
    await page.locator('[data-prep-team="opening"]').click();
    await page.locator('#prep-start').click();await page.locator('#battle-prep').waitFor({state:'hidden'});
    const card=page.getByRole('button',{name:'选择超人族',exact:true});
    await check(card.locator('.hand-art img'),`${skin} ${width} hand card`);
    if(width===1440){await card.hover();await card.screenshot({path:`.tmp/chaorenzu-${skin}-headroom-card.png`});}
    await page.goto(origin+'/upgrade.html',{referer:origin+'/'});await page.locator('html.page-ready').waitFor();
    await check(page.locator('.upgrade-card img[alt="超人族"]'),`${skin} ${width} training card`);
    await context.close();
  }
  await writeFile('.tmp/chaorenzu-headroom-checks.json',JSON.stringify(records,null,2));
  assert.deepEqual(errors,[]);
  console.log(`Passed: ${records.length} rendered portrait checks across initial/awakened art, dossier, team, hand and training cards at desktop and mobile sizes; default art retains top clearance and the awakened art starts without padded headroom.`);
}finally{await browser.close();}
