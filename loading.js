import './mobile.js';
// 统一加载遮罩：等页面 DOM、字体、图片和首帧布局都稳定后再淡出。
const LOADER_ID = 'page-loader';
const MAX_WAIT = 12000;
const TRANSITION_MS = 250;
const transitionMs = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : TRANSITION_MS;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

function loaderNode() {
  return document.getElementById(LOADER_ID);
}

function startProgress(node) {
  const bar = node.querySelector('progress');
  if (!bar) return () => {};
  let value = 0.08;
  bar.value = value;
  const timer = setInterval(() => {
    value = Math.min(0.85, value + (0.85 - value) * 0.12);
    bar.value = value;
  }, 120);
  return () => {
    clearInterval(timer);
    bar.value = 1;
  };
}

async function waitForFonts() {
  try { await document.fonts?.ready; } catch {}
}

async function waitForImages() {
  const pending = [...document.images].map(img => new Promise(resolve => {
    if (img.complete) { resolve(); return; }
    const done = () => resolve();
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
    setTimeout(done, 1500);
  }).then(() => (typeof img.decode === 'function'
    ? Promise.race([img.decode().catch(() => {}), sleep(800)])
    : undefined)));
  await Promise.all(pending);
}

function finish(node) {
  if (!node || node.hidden) return;
  node.classList.remove('is-showing','is-entering');
  node.classList.add('is-done');
  node.hidden = true;
  document.querySelector('main')?.removeAttribute('inert');
  document.documentElement.classList.add('page-ready');
}

/** 在所有 UI 渲染与布局完成后调用；重复调用无副作用。 */
export async function revealPage({ minimum = 250 } = {}) {
  const node = loaderNode();
  if (!node || node.dataset.revealed === '1') return;
  node.dataset.revealed = '1';
  const startedAt = performance.now();
  const transition = transitionMs();
  const finishBar = startProgress(node);
  const assetsReady = Promise.all([waitForFonts(), waitForImages()]);
  // Loading screen fades in from black while the page assets finish loading.
  node.classList.remove('is-done','is-entering');
  void node.offsetWidth;
  node.classList.add('is-showing');
  await sleep(transition);
  await assetsReady;
  // 两帧确保样式与尺寸都已落定，再放行交互。
  await nextFrame();
  await nextFrame();
  finishBar();
  await nextFrame();
  const elapsed = performance.now() - startedAt;
  if (elapsed < minimum) await sleep(minimum - elapsed);
  // Loading screen goes back to black, then the page fades in from black.
  node.classList.remove('is-showing');
  await sleep(transition);
  node.classList.add('is-done');
  await sleep(transition);
  finish(node);
}

// 兜底：初始化抛错或卡住时，也不能把用户永久关在加载页。
if (typeof window !== 'undefined') {
  window.setTimeout(() => finish(loaderNode()), MAX_WAIT);
}
/** 页面内过渡：重新显示遮罩并把进度条走满，用于开屏「Touch To Start」进入大厅。 */
export async function playLoading({ duration = 620, onCovered } = {}) {
  const node = loaderNode();
  if (!node) return;
  node.dataset.revealed = '1';
  const transition = transitionMs();
  node.hidden = false;
  node.classList.remove('is-done','is-showing','is-entering');
  node.classList.add('is-entering');
  void node.offsetWidth;
  await nextFrame();
  node.classList.remove('is-entering');
  await sleep(transition);
  if (typeof onCovered === 'function') onCovered();
  await nextFrame();
  node.classList.add('is-showing');
  await sleep(transition);
  const bar = node.querySelector('progress');
  if (bar) bar.value = 0;
  const started = performance.now();
  await new Promise(resolve => {
    const step = now => {
      const progress = Math.min(1, (now - started) / duration);
      if (bar) bar.value = progress;
      if (progress < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
  node.classList.remove('is-showing');
  await sleep(transition);
  node.classList.add('is-done');
  await sleep(transition);
  node.hidden = true;
  node.classList.remove('is-done','is-showing','is-entering');
}

let transitionPromise = null;
let transitionCover;
function coverNode() {
  if (transitionCover) return transitionCover;
  transitionCover = document.createElement('div');
  transitionCover.className = 'page-black-transition';
  transitionCover.setAttribute('popover','manual');
  transitionCover.setAttribute('aria-hidden','true');
  document.body.append(transitionCover);
  return transitionCover;
}

/** 同页场景切换与页面跳转共用四分之一秒淡入、淡出的黑幕。 */
export function blackTransition(change, {navigate = false} = {}) {
  if (transitionPromise) return transitionPromise;
  transitionPromise = (async()=>{
    const cover = coverNode();
    cover.hidden = false;
    cover.style.opacity = '0';
    if (typeof cover.showPopover === 'function') cover.showPopover();
    const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
    const duration = reduced ? 0 : TRANSITION_MS;
    try {
      const enter = cover.animate([{opacity:0},{opacity:1}],{duration,easing:'ease',fill:'forwards'});
      await enter.finished;
      cover.style.opacity='1';enter.cancel();
      await change();
      if (navigate) return;
      await nextFrame();
      const exit = cover.animate([{opacity:1},{opacity:0}],{duration,easing:'ease',fill:'forwards'});
      await exit.finished;
      exit.cancel();
    } finally {
      if (!navigate) {
        cover.hidePopover?.();cover.hidden=true;
        transitionPromise=null;
      }
    }
  })();
  return transitionPromise;
}

document.addEventListener('click',event=>{
  const link = event.target.closest?.('a[href]');
  if (!link || event.defaultPrevented || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.download || (link.target && link.target!=='_self')) return;
  const url = new URL(link.href,location.href);
  if (url.origin!==location.origin || !['http:','https:'].includes(url.protocol)) return;
  if (url.pathname===location.pathname && url.search===location.search) return;
  event.preventDefault();
  blackTransition(()=>location.assign(url.href),{navigate:true});
});
window.addEventListener('pageshow',event=>{
  if (!event.persisted || !transitionCover) return;
  transitionCover.hidePopover?.();transitionCover.hidden=true;transitionPromise=null;
});
