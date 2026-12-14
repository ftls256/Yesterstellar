import './mobile.js';
// 统一加载遮罩：等页面 DOM、字体、图片和首帧布局都稳定后再淡出。
const LOADER_ID = 'page-loader';
const MAX_WAIT = 12000;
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
  node.classList.add('is-done');
  node.hidden = true;
  document.querySelector('main')?.removeAttribute('inert');
  document.documentElement.classList.add('page-ready');
}

/** 在所有 UI 渲染与布局完成后调用；重复调用无副作用。 */
export async function revealPage({ minimum = 260 } = {}) {
  const node = loaderNode();
  if (!node || node.dataset.revealed === '1') return;
  node.dataset.revealed = '1';
  const startedAt = performance.now();
  const finishBar = startProgress(node);
  await waitForFonts();
  await waitForImages();
  // 两帧确保样式与尺寸都已落定，再放行交互。
  await nextFrame();
  await nextFrame();
  finishBar();
  await nextFrame();
  const elapsed = performance.now() - startedAt;
  if (elapsed < minimum) await sleep(minimum - elapsed);
  node.classList.add('is-done');
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    finish(node);
    return;
  }
  await sleep(320);
  finish(node);
}

// 兜底：初始化抛错或卡住时，也不能把用户永久关在加载页。
if (typeof window !== 'undefined') {
  window.setTimeout(() => finish(loaderNode()), MAX_WAIT);
}
/** 页面内过渡：重新显示遮罩并把进度条走满，用于开屏「Touch To Start」进入大厅。 */
export async function playLoading({ duration = 620, cover = 460, onCovered } = {}) {
  const node = loaderNode();
  if (!node) return;
  node.dataset.revealed = '1';
  node.hidden = false;
  node.classList.remove('is-done', 'is-progress', 'is-covering');
  node.classList.add('is-opening');
  void node.offsetWidth;
  node.classList.add('is-covering');
  await sleep(cover);
  if (typeof onCovered === 'function') onCovered();
  await nextFrame();
  node.classList.add('is-progress');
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
  node.classList.add('is-done');
  if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) await sleep(280);
  node.hidden = true;
}
