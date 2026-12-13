import {GameTopbar} from './topbar.js';
import {initialState} from './gacha.js';
import {restoreState} from './economy.js';
import {syncClock, trustedNow} from './clock.js';
import {revealPage} from './loading.js';

await syncClock();
let state = initialState();
try {
  state = restoreState(JSON.parse(localStorage.getItem('gachamu-v1')), trustedNow() ?? 0);
} catch {}
const topbar = new GameTopbar({getState:()=>state});
topbar.update();
revealPage();
