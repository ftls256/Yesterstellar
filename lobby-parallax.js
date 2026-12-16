import {createRoadParallax} from './lobby-road.js';

export function installLobbyParallax(menu) {
  const layers = [...menu.querySelectorAll('.lobby-parallax [data-depth]')];
  const images = [...menu.querySelectorAll('.lobby-parallax img')];
  if (!layers.length) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints>0;
  const travel = mobile ? 1.4 : 1;
  const tiltButton = menu.querySelector('.lobby-tilt');
  const portrait = menu.querySelector('.lobby-stage');
  const tiles = [...menu.querySelectorAll('.lobby-tile')];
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
    const compact = mobile ? travel : menu.clientHeight < 550 ? .65 : 1;
    if (portrait) portrait.style.translate = `${-x * 18 * compact}px ${-y * 12 * compact}px`;
    tiles.forEach((tile,index)=>{
      const depth = index === 0 ? 1 : .8 + (index % 2) * .1;
      tile.style.translate = `${-x * 12 * depth * compact}px ${-y * 9 * depth * compact}px`;
    });
  }
  function step(now) {
    frame = 0;
    if (!visible() || motion.matches) return;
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
    if (event.pointerType !== 'mouse' || motion.matches) return;
    move(event.clientX/innerWidth*2-1,event.clientY/innerHeight*2-1);
  }, {passive:true});
  document.documentElement.addEventListener('pointerleave', () => move(0,0));
  window.addEventListener('blur', reset);
  window.addEventListener('resize', reset);
  window.addEventListener('gameorientationchange', reset);
  document.addEventListener('visibilitychange',reset);
  motion.addEventListener('change',reset);
  new MutationObserver(reset).observe(document.documentElement,{attributes:true,attributeFilter:['data-screen']});
  window.addEventListener('deviceorientation',event=>{
    if (!tiltEnabled || !visible() || motion.matches || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    // Rotate device axes into the current portrait/landscape screen coordinates.
    const angle = (screen.orientation?.angle ?? window.orientation ?? 0)*Math.PI/180;
    const nextX=event.gamma*Math.cos(angle)+event.beta*Math.sin(angle);
    const nextY=event.beta*Math.cos(angle)-event.gamma*Math.sin(angle);
    if (!baseline) {baseline={x:nextX,y:nextY};return;}
    const delta = (a,b) => ((a-b+540)%360)-180;
    const tiltRange = mobile ? 15 : 25;
    move(delta(nextX,baseline.x)/tiltRange,delta(nextY,baseline.y)/tiltRange);
  },{passive:true});
  const orientation = window.DeviceOrientationEvent;
  if (mobile && orientation && window.isSecureContext) {
    if (typeof orientation.requestPermission === 'function' && tiltButton) {
      tiltButton.hidden=false;
      tiltButton.addEventListener('click',async()=>{
        try {
          tiltEnabled=await orientation.requestPermission() === 'granted';
          reset();
          tiltButton.setAttribute('aria-pressed',String(tiltEnabled));
          tiltButton.title=tiltEnabled ? '倾斜视差已开启' : '未允许倾斜视差，可再次点击开启';
        } catch {tiltEnabled=false;}
      });
    } else tiltEnabled=true;
  }
  // Keep the complete image as a fallback if a split layer fails to load.
  Promise.all(images.map(image=>image.decode())).then(()=>{
    const road=menu.querySelector('[data-street-road]');
    if (road) renderRoad=createRoadParallax(road);
    ready=true;menu.classList.add('has-parallax');move(0,0);
  }).catch(()=>{});
}
