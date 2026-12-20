// 每次进入或刷新游戏都强制从开屏界面开始；只有从游戏内返回大厅才直接进入大厅。
try {
  document.documentElement.dataset.reducedMotion = localStorage.getItem('gachamu-reduced-motion') === '1' ? 'true' : 'false';
} catch {
  document.documentElement.dataset.reducedMotion = 'false';
}
const home = document.documentElement.dataset.page === 'home';
const navigationType = performance.getEntriesByType?.('navigation')?.[0]?.type || (performance.navigation?.type === 1 ? 'reload' : '');
const reloading = navigationType === 'reload';
let hasSave = false;
try { hasSave = Boolean(localStorage.getItem('gachamu-v1')); } catch {}
let cameFromGame = false;
try { cameFromGame = Boolean(document.referrer) && new URL(document.referrer).origin === location.origin; } catch {}
if (!home && (reloading || !hasSave || !cameFromGame)) location.replace('index.html');
let entered = false;
if (home) {
  const url = new URL(location.href);
  if (url.searchParams.get('return') === '1') {
    if (!reloading) entered = true;
    url.searchParams.delete('return');
    history.replaceState(null, '', url.pathname + url.search + (entered ? '#menu' : ''));
  }
}

function showHome() {
  if (!entered) document.documentElement.classList.remove('is-entering');
  document.documentElement.dataset.screen = entered ? 'menu' : 'opening';
  const hash = entered ? '#menu' : '';
  if (location.hash !== hash) history.replaceState(null,'',location.pathname + location.search + hash);
}

if (home) showHome();

document.addEventListener('DOMContentLoaded',()=>{
  if (!home) return;
  document.querySelector('#start').addEventListener('click',event=>{
    event.preventDefault();
    const enter = ()=>{ entered = true; showHome(); window.scrollTo(0,0); };
    if (typeof window.__startTransition === 'function') window.__startTransition(enter);
    else enter();
  });
  const exitFade = document.createElement('div');
  exitFade.className = 'exit-fade';
  document.body.append(exitFade);
  document.querySelectorAll('[data-exit]').forEach(button=>button.addEventListener('click',()=>{
    if (exitFade.classList.contains('is-active')) return;
    exitFade.classList.add('is-active');
    setTimeout(()=>{
      entered = false;
      showHome();
      window.scrollTo(0,0);
      requestAnimationFrame(()=>requestAnimationFrame(()=>exitFade.classList.remove('is-active')));
    },250);
  }));
});

let firstPageShow = true;
window.addEventListener('pageshow',()=>{
  if (!home) return;
  if (firstPageShow) { firstPageShow = false; return; }
  entered = false;
  showHome();
});

window.addEventListener('hashchange',()=>{
  if (!home) return;
  entered = false;
  showHome();
});
