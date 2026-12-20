import {reducedMotion} from './motion-preference.js';
import {createRoadParallax} from './lobby-road.js';
import {screenTilt,deviceScreenAngle} from './tilt-input.js';

export function installLobbyParallax(menu) {
  const layers = [...menu.querySelectorAll('.lobby-parallax [data-depth]')];
  const images = [...menu.querySelectorAll('.lobby-parallax img')];
  if (!layers.length) return;
  const motion = reducedMotion;
  const mobile = matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints>0;
  const travel = mobile ? 2.15 : 1;
  const detailTravel = mobile ? 1.5 : 1;
  const portrait = menu.querySelector('.lobby-stage');
  const tiles = [...menu.querySelectorAll('.lobby-tile')];
  let playerIdentity = null;
  const poles=menu.querySelector('[data-street-poles]');
  let renderRoad=null;
  let targetX = 0, targetY = 0, x = 0, y = 0, frame = 0, lastTime = 0;
  let tiltEnabled = false, baseline = null, ready = false;
  const clamp = n => Math.max(-1, Math.min(1,n));
  const visible = () => ready && !document.hidden && document.documentElement.dataset.screen === 'menu';
  function paint() {
    for (const layer of layers) {
      const depth = Number(layer.dataset.depth);
      layer.style.transform = `translate3d(${-x * depth * 24 * travel}px, ${-y * depth * 18 * travel}px, 0)`;
    }
    renderRoad?.(-x*14*travel,-y*10*travel);
    // Pole bases stay planted while their tops move relative to the buildings.
    if (poles) {
      const height=poles.clientHeight || 1, dx=-x*8*travel, dy=-y*5*travel;
      poles.style.transform=`matrix(1,0,${-dx/height},${1-dy/height},${dx},${dy})`;
      poles.style.transformOrigin='0 0';
    }
    // Keep menu motion restrained, and independent of button hover transforms.
    const compact = mobile ? detailTravel : menu.clientHeight < 550 ? .65 : 1;
    if (portrait) portrait.style.translate = `${-x * 18 * compact}px ${-y * 12 * compact}px`;
    if (!playerIdentity?.isConnected) playerIdentity = menu.querySelector('.lobby-player-identity');
    if (playerIdentity) playerIdentity.style.translate = `${-x * 6 * compact}px ${-y * 4 * compact}px`;
    tiles.forEach((tile,index)=>{
      const depth = index === 0 ? 1 : .8 + (index % 2) * .1;
      tile.style.translate = `${-x * 12 * depth * compact}px ${-y * 9 * depth * compact}px`;
    });
  }
  function step(now) {
    frame = 0;
    if (!visible() || motion.matches) {reset();return;}
    const elapsed = lastTime ? Math.min(64, now-lastTime) : 16;
    lastTime = now;
    const ease = 1-Math.exp(-elapsed/150);
    x += (targetX-x)*ease; y += (targetY-y)*ease;
    if (Math.abs(targetX-x) + Math.abs(targetY-y) < .001) {x=targetX;y=targetY;}
    else frame = requestAnimationFrame(step);
    paint();
  }
  function move(nextX,nextY) {
    targetX=clamp(nextX); targetY=clamp(nextY);
    if (!frame && visible() && !motion.matches) {lastTime=0;frame=requestAnimationFrame(step);}
  }
  function reset() {
    cancelAnimationFrame(frame);frame=0;lastTime=0;
    targetX=targetY=x=y=0;baseline=null;paint();
  }
  window.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || !visible() || motion.matches) return;
    move(event.clientX/innerWidth*2-1,event.clientY/innerHeight*2-1);
  }, {passive:true});
  document.documentElement.addEventListener('pointerleave', () => move(0,0));
  window.addEventListener('blur', reset);
  window.addEventListener('resize', reset);
  window.addEventListener('gameorientationchange', reset);
  window.addEventListener('orientationchange', reset);
  screen.orientation?.addEventListener('change',reset);
  document.addEventListener('visibilitychange',reset);
  motion.addEventListener('change',reset);
  new MutationObserver(records=>{
    if(records.some(record=>record.attributeName==='data-screen'))reset();
    syncTiltPrompt();
  }).observe(document.documentElement,{attributes:true,attributeFilter:['data-screen','class']});
  window.addEventListener('deviceorientation',event=>{
    if (!mobile || !visible() || motion.matches || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    // An actual sensor sample also confirms an existing browser permission.
    if (!tiltEnabled) {tiltEnabled=true;hideTiltPrompt();}
    const angle=deviceScreenAngle({userAgent:navigator.userAgent,platform:navigator.platform,maxTouchPoints:navigator.maxTouchPoints,
      legacyAngle:window.orientation,screenAngle:screen.orientation?.angle,width:innerWidth,height:innerHeight});
    if(baseline && baseline.angle!==angle)baseline=null;
    const next=screenTilt(event.beta,event.gamma,angle);
    const nextX=next.x,nextY=next.y;
    if (!baseline) {baseline={x:nextX,y:nextY,angle};return;}
    const tiltRange = Math.sin((mobile ? 15 : 25)*Math.PI/180);
    move((nextX-baseline.x)/tiltRange,(nextY-baseline.y)/tiltRange);
  },{passive:true});
  const orientation = window.DeviceOrientationEvent;
  let tiltPrompt=null, promptEntry=false, permissionPending=false;
  let promptAnimation=null, promptGeneration=0;
  function showTiltPrompt() {
    ++promptGeneration;promptAnimation?.cancel();tiltPrompt.hidden=false;
    if(!motion.matches)promptAnimation=tiltPrompt.animate([
      {transform:'translateX(calc(100% + 24px))',opacity:0},
      {transform:'translateX(0)',opacity:1}
    ],{duration:360,easing:'cubic-bezier(.22,.75,.25,1)'});
  }
  function hideTiltPrompt(animate=true) {
    if(!tiltPrompt || tiltPrompt.hidden)return;
    const generation=++promptGeneration;
    const transform=getComputedStyle(tiltPrompt).transform;
    const opacity=getComputedStyle(tiltPrompt).opacity;
    promptAnimation?.cancel();
    if(!animate || motion.matches) {tiltPrompt.hidden=true;return;}
    promptAnimation=tiltPrompt.animate([
      {transform,opacity},
      {transform:'translateX(calc(100% + 24px))',opacity:0}
    ],{duration:280,easing:'cubic-bezier(.4,0,.8,.3)',fill:'forwards'});
    promptAnimation.finished.catch(()=>{}).then(()=>{
      if(generation!==promptGeneration)return;
      tiltPrompt.hidden=true;promptAnimation?.cancel();promptAnimation=null;
    });
  }
  function syncTiltPrompt() {
    if(!mobile)return;
    const inMenu=document.documentElement.dataset.screen==='menu';
    if(!inMenu) {promptEntry=false;hideTiltPrompt(false);return;}
    if(!document.documentElement.classList.contains('page-ready'))return;
    if(tiltEnabled || promptEntry)return;
    promptEntry=true;
    if(!tiltPrompt) {
      tiltPrompt=document.createElement('aside');
      tiltPrompt.className='tilt-permission-prompt';
      tiltPrompt.setAttribute('role','dialog');tiltPrompt.setAttribute('aria-labelledby','tilt-permission-title');
      tiltPrompt.innerHTML='<h2 id="tilt-permission-title">是否授权陀螺仪数据权限？</h2><p>让主界面背景随你移动</p><div><button type="button" data-tilt-later>暂不开启</button><button type="button" data-tilt-enable>开启</button></div><small role="status"></small>';
      // Keep fullscreen's first-tap handler from consuming the permission gesture.
      tiltPrompt.addEventListener('pointerdown',event=>event.stopPropagation());
      menu.append(tiltPrompt);
      tiltPrompt.querySelector('[data-tilt-later]').addEventListener('click',()=>hideTiltPrompt());
      tiltPrompt.querySelector('[data-tilt-enable]').addEventListener('click',async()=>{
        if(permissionPending)return;
        const button=tiltPrompt.querySelector('[data-tilt-enable]');
        const status=tiltPrompt.querySelector('small');
        hideTiltPrompt();
        if(!orientation || !window.isSecureContext) {status.textContent='此浏览器暂不支持，请使用 HTTPS 页面和支持陀螺仪的设备。';return;}
        permissionPending=true;button.disabled=true;
        try {
          // Invoke directly in the click gesture; iOS requires user activation.
          if(typeof orientation.requestPermission==='function') {
            tiltEnabled=await orientation.requestPermission()==='granted';
          } else {
            const permissions=await readSensorPermissions();
            tiltEnabled=!permissions.some(result=>result?.state==='denied');
          }
          reset();
          if(tiltEnabled)hideTiltPrompt();
          else status.textContent='未获得权限，可稍后重试或在浏览器设置中允许动作与方向访问。';
        } catch {status.textContent='未能开启，请检查浏览器的动作与方向权限后重试。';}
        finally {permissionPending=false;button.disabled=false;}
      });
    }
    showTiltPrompt();
  }
  function readSensorPermissions() {
    return Promise.all(['accelerometer','gyroscope'].map(name=>navigator.permissions?.query
      ? navigator.permissions.query({name}).catch(()=>null) : Promise.resolve(null)));
  }
  if(mobile && orientation && window.isSecureContext && typeof orientation.requestPermission!=='function') {
    readSensorPermissions().then(results=>{
      if(results.every(result=>result?.state==='granted')) {
        tiltEnabled=true;hideTiltPrompt();
      }
      for(const result of results)if(result)result.addEventListener('change',()=>{
        tiltEnabled=results.every(item=>item?.state==='granted');reset();
        if(tiltEnabled){hideTiltPrompt();}
        else {promptEntry=false;syncTiltPrompt();}
      });
    });
  }
  window.addEventListener('pageshow',event=>{if(event.persisted)promptEntry=false;syncTiltPrompt();});
  syncTiltPrompt();
  // Keep the complete image as a fallback if a split layer fails to load.
  Promise.all(images.map(image=>image.decode())).then(()=>{
    const road=menu.querySelector('[data-street-road]');
    if (road) renderRoad=createRoadParallax(road);
    ready=true;menu.classList.add('has-parallax');move(0,0);
  }).catch(()=>{});
}
