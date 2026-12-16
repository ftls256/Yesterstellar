// 每次打开根地址都从开屏界面开始；只有显式带 #menu 的链接才直接进入主界面。
const home = document.documentElement.dataset.page === 'home';
let hasSave = false;
try { hasSave = Boolean(localStorage.getItem('gachamu-v1')); } catch {}
if (!home && !hasSave) location.replace('index.html');
let entered = home && hasSave && location.hash === '#menu';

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

window.addEventListener('pageshow',()=>{
  if (!home) return;
  entered = location.hash === '#menu';
  showHome();
});

window.addEventListener('hashchange',()=>{
  if (!home) return;
  entered = location.hash === '#menu';
  showHome();
});
