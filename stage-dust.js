import {reducedMotion} from './motion-preference.js';
// Soft ambient dust, independent of the horizontally panned stage route.
// Transform/opacity animations run in CSS; no per-frame JavaScript is needed.
export function installStageDust(map) {
  if (!map) return () => {};
  const root = document.documentElement;
  const motion = reducedMotion;
  const layer = document.createElement('div');
  layer.className = 'stage-dust';
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.active = 'false';
  // Panning uses the map's first child, so keep #stage-route first.
  map.append(layer);
  let away = false;

  function createMote(index) {
    const mote = document.createElement('span');
    const near = index % 4 === 0;
    mote.className = 'stage-dust-mote';
    const duration = (near ? 12 : 17) + Math.random() * 10;
    const properties = {
      '--dust-x': `${3 + Math.random() * 94}%`,
      '--dust-y': `${3 + Math.random() * 94}%`,
      '--dust-size': `${(near ? 4.5 : 1.8) + Math.random() * (near ? 3.5 : 2.4)}px`,
      '--dust-drift-x': `${(Math.random() - .5) * (near ? 190 : 120)}px`,
      '--dust-drift-y': `${(Math.random() - .5) * (near ? 140 : 90)}px`,
      '--dust-sway': `${(Math.random() - .5) * 55}px`,
      '--dust-duration': `${duration}s`,
      // Start every mote in the visible part of its cycle, already spread out.
      '--dust-delay': `${-(.18 + Math.random() * .58) * duration}s`,
      '--dust-opacity': `${(near ? .5 : .3) + Math.random() * .2}`,
      '--dust-softness': near ? '.65px' : '.2px',
      '--dust-angle': `${Math.random() * 180}deg`,
      '--dust-color': index % 3 === 0 ? '#e4d8bf' : '#d1d9d5',
    };
    for (const [name, value] of Object.entries(properties)) mote.style.setProperty(name, value);
    return mote;
  }

  function resize() {
    const width = map.clientWidth, height = map.clientHeight;
    if (!width || !height || motion.matches) return;
    const count = Math.max(48, Math.min(144, Math.round(width * height / 10000)));
    while (layer.childElementCount > count) layer.lastElementChild.remove();
    while (layer.childElementCount < count) layer.append(createMote(layer.childElementCount));
  }

  function sync() {
    const active = !away && !document.hidden && !motion.matches &&
      root.dataset.page === 'stages' && root.classList.contains('page-ready');
    if (active) resize();
    layer.dataset.active = String(active);
  }
  function suspend() { away = true; sync(); }
  function resume() { away = false; sync(); }

  const observer = new MutationObserver(sync);
  observer.observe(root, {attributes: true, attributeFilter: ['data-page', 'class']});
  const sizeObserver = new ResizeObserver(resize);
  sizeObserver.observe(map);
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', sync);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', resume);
  // Prepopulate while loading; CSS holds the visible motes until the page is ready.
  resize();
  sync();

  return () => {
    observer.disconnect();
    sizeObserver.disconnect();
    document.removeEventListener('visibilitychange', sync);
    motion.removeEventListener('change', sync);
    window.removeEventListener('pagehide', suspend);
    window.removeEventListener('pageshow', resume);
    layer.remove();
  };
}
