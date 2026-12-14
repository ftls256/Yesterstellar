// Orientation lock requires a user gesture/fullscreen on many mobile browsers.
const touchDevice = matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints > 0;
if (touchDevice) {
  const gate = document.createElement('dialog');
  gate.className = 'landscape-gate';
  gate.setAttribute('aria-labelledby', 'landscape-title');
  gate.innerHTML = '<div class="landscape-symbol" aria-hidden="true">▯ ↻ ▭</div><h2 id="landscape-title">横屏进入昨日星河</h2><p>请将设备横向放置，获得完整的游戏画面。</p><button type="button">横屏进入游戏</button><small>若浏览器不支持自动旋转，请手动旋转设备并关闭系统方向锁定。</small>';
  document.body.append(gate);
  const sync = () => {
    const portrait = matchMedia('(orientation:portrait)').matches;
    if (portrait && !gate.open) gate.showModal();
    else if (!portrait && gate.open) gate.close();
    document.documentElement.classList.toggle('needs-landscape', portrait);
    window.dispatchEvent(new Event('gameorientationchange'));
  };
  let locking = false;
  async function lockLandscape(fullscreen = false) {
    if (locking) return;
    locking = true;
    try {
      if (fullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
      await screen.orientation?.lock?.('landscape');
    } catch {
      // The orientation gate remains visible until the device is horizontal.
    } finally { locking = false; sync(); }
  }
  gate.addEventListener('cancel', event => event.preventDefault());
  gate.querySelector('button').addEventListener('click', () => lockLandscape(true));
  document.addEventListener('pointerdown', () => lockLandscape(true), {once:true});
  window.addEventListener('resize', sync);
  window.addEventListener('pageshow', () => { sync(); lockLandscape(); });
  document.addEventListener('fullscreenchange', sync);
  sync();
  lockLandscape();
}
