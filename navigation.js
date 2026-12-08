// Remember the chosen home screen independently of the saved roster.
const enteredKey = 'yesterstellar-entered';
const home = document.documentElement.dataset.page === 'home';
let entered = true;
try { entered = location.hash === '#menu' || localStorage.getItem(enteredKey) !== '0'; } catch {}
function remember(value) {
  entered = value;
  try {
    localStorage.setItem(enteredKey,value ? '1' : '0');
  } catch {}
}
function showHome() {
  document.documentElement.dataset.screen = entered ? 'menu' : 'opening';
  const hash = entered ? '#menu' : '';
  if (location.hash !== hash) history.replaceState(null,'',location.pathname + location.search + hash);
}
if (home) showHome();
else remember(true);
document.addEventListener('DOMContentLoaded',()=>{
  if (!home) return;
  document.querySelector('#start').addEventListener('click',event=>{
    event.preventDefault();
    remember(true); showHome(); window.scrollTo(0,0);
  });
  document.querySelectorAll('[data-exit]').forEach(button=>button.addEventListener('click',()=>{
    remember(false); showHome(); window.scrollTo(0,0);
  }));
});
window.addEventListener('pageshow',()=>{
  if (!home) return;
  try { entered = localStorage.getItem(enteredKey) !== '0'; } catch {}
  if (location.hash === '#menu') remember(true);
  showHome();
});
window.addEventListener('hashchange',()=>{ if (home) showHome(); });
