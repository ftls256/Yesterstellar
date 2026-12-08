// Remember entering the game independently of the saved roster.
const enteredKey = 'yesterstellar-entered';
const home = document.documentElement.dataset.page === 'home';
let entered = location.hash === '#menu';
try { entered ||= localStorage.getItem(enteredKey) === '1'; } catch {}
function remember(value) {
  entered = value;
  try {
    if (value) localStorage.setItem(enteredKey,'1');
    else localStorage.removeItem(enteredKey);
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
  document.querySelector('#exit').addEventListener('click',()=>{
    remember(false); showHome(); window.scrollTo(0,0);
  });
});
window.addEventListener('pageshow',()=>{
  if (!home) return;
  try { entered = localStorage.getItem(enteredKey) === '1'; } catch {}
  if (location.hash === '#menu') remember(true);
  showHome();
});
window.addEventListener('hashchange',()=>{ if (home) showHome(); });
