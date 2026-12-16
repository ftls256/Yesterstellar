import { rosterData, poolData, DEFAULT_OPERATOR as DEFAULT_OPERATOR_NAME } from './pools.data.js';
import { selectedSkin } from './portraits.js';

export const DEBUG_LEGACY_KEY = 'yesterstellar-debug-legacy-v1';
export function debugLegacyEnabled() {
  try {
    return globalThis.localStorage?.getItem(DEBUG_LEGACY_KEY) === '1';
  } catch {
    return false;
  }
}

// 完整角色库包含旧版全部角色与模板角色；旧版低星默认隐藏，只有调试菜单开启
// 「老版四星五星角色」时才重新进入卡池与界面。模板角色仅存在于战斗与抽卡结果。
export const fullRoster = rosterData;
export const templates = fullRoster.filter(item => item.template === true);
const legacyOn = debugLegacyEnabled();
export const roster = fullRoster.filter(item => {
  if (item.template) return false;
  if (item.stars === 6) return true;
  if (item.name === '小高高') return true;
  // The old default starter stays visible even while other legacy 4/5-stars are hidden.
  if (item.name === DEFAULT_OPERATOR_NAME) return true;
  return legacyOn && (item.stars === 4 || item.stars === 5);
});
export const battleRoster = [...roster, ...templates];
export const drawRoster = battleRoster;
export const POOLS = poolData;
export const CURRENT_POOL = POOLS.find(pool => pool.limited) || POOLS[0];
export const STANDARD_POOL = POOLS.find(pool => !pool.limited) || POOLS[0];
export const activePool = state => POOLS.find(x=>x.id===state.activePoolId)||CURRENT_POOL;
export const operatorPortrait = item => item.portrait || (item.theme==='programming'?'java-character.webp':'character.webp');
// Pool banners may override the artwork shown in their featured operator
// preview strip. This does not affect the full pool roster dialog, which keeps
// using each operator's default portrait.
export function poolPreviewPortrait(item, pool = CURRENT_POOL) {
  const selected = selectedSkin(item.name);
  if (selected === 'awakened' && item.awakenedPortrait) return item.awakenedPortrait;
  if (selected === 'default') return operatorPortrait(item);
  const choice = pool.previewPortraits?.[item.name];
  return choice === 'awakened' && item.awakenedPortrait ? item.awakenedPortrait : operatorPortrait(item);
}
export const poolOperators = (pool = CURRENT_POOL) => roster.filter(x=>pool.operatorNames.includes(x.name));
// 抽卡候选：包含在所有卡池中自动出现的模板角色；界面名单不展示模板。
export const poolDrawOperators = (pool = CURRENT_POOL) => drawRoster.filter(x => x.template || pool.operatorNames.includes(x.name));
export const emptyPoolProgress = () => ({ pulls: 0, withoutUp: 0, withoutUpExact: true, exchanges: 0, pity:0, firstGuarantee:false });
export function poolProgress(state, pool = CURRENT_POOL) {
  state.poolProgress ??= {};
  return state.poolProgress[pool.id] ??= emptyPoolProgress();
}
export const DEFAULT_OPERATOR = DEFAULT_OPERATOR_NAME;
export const initialState = () => ({ total: 0, pity: 0, firstGuarantee: false, collection: { [DEFAULT_OPERATOR]: 1 }, breakthroughs: {}, levels: {}, exchangedTokens: {}, history: [], player: {name:'',avatar:null}, sound: true, economyVersion: 1, tickets: 20, jade: 0, stardust: 0, ordinary: 0, advanced: 0, contracts: 0, deployed: [], farmUpdatedAt: 0, lastLoginAt: 0, jadeRemainder: 0, jadeProduced: 0, shopPurchases: {}, activePoolId:CURRENT_POOL.id, poolProgress: { [CURRENT_POOL.id]: emptyPoolProgress(),[STANDARD_POOL.id]:emptyPoolProgress() }, rewardBackfill: {version:1,ordinary:0,advanced:0,reviewed:0,unrecorded:0,uncertain:0} });
export function acquisitionReward(stars, count) {
  if (count === 1) return {currency:'advanced',amount:1};
  if (stars <= 2) return {currency:'ordinary',amount:1};
  if (stars === 3 || stars === 4) return {currency:'ordinary',amount:stars === 3 ? 5 : 30};
  return {currency:'advanced',amount:stars === 5 ? (count <= 6 ? 5 : 8) : (count <= 6 ? 10 : 15)};
}
export function resetProgress(state, mode) {
  if (mode === 'history') return { ...state, history: [] };
  if (mode === 'all') return { ...initialState(), sound: state.sound, player: {name:state.player?.name || '',avatar:null} };
  throw new Error('未知的重置方式');
}
export const sixRate = pity => Math.min(1, .02 + Math.max(0, pity - 49) * .02);
export const poolPity = (state,pool=activePool(state)) => pool.id===CURRENT_POOL.id?state.pity:poolProgress(state,pool).pity;
export const poolFirstGuarantee = (state,pool=activePool(state)) => pool.id===CURRENT_POOL.id?state.firstGuarantee:poolProgress(state,pool).firstGuarantee;
export function acquireOperator(state, item) {
  const isNew = !state.collection[item.name];
  state.collection[item.name] = (state.collection[item.name] || 0) + 1;
  const reward = acquisitionReward(item.stars,state.collection[item.name]);
  state[reward.currency] = (state[reward.currency] || 0) + reward.amount;
  return { isNew, reward, acquisitionNumber:state.collection[item.name] };
}
export function pull(state, rng = Math.random, pool = CURRENT_POOL) {
  const progress = poolProgress(state,pool);
  const rate = sixRate(poolPity(state,pool));
  const roll = rng();
  // Higher six-star odds proportionally reduce the other three rarities.
  const rest = (1 - rate) / .98;
  let stars = roll < rate ? 6 : roll < rate + .08 * rest ? 5 : roll < rate + .58 * rest ? 4 : 3;
  if (!poolFirstGuarantee(state,pool) && progress.pulls === 9 && stars < 5) stars = 5;
  let item;
  const operators = poolDrawOperators(pool);
  const raritySet = new Set(operators.map(x=>x.stars));
  if (!raritySet.has(stars)) {
    const nearest = [...raritySet].sort((a,b)=>Math.abs(a-stars)-Math.abs(b-stars) || b-a);
    stars = nearest[0];
  }
  const ups = operators.filter(x=>x.stars===6 && pool.upNames.includes(x.name));
  const otherSix = operators.filter(x=>x.stars===6 && !pool.upNames.includes(x.name));
  // 若卡池六星全部为 UP，则六星必定落在 UP 中，避免空候选。
  if (stars === 6 && ups.length && (otherSix.length === 0 || (!pool.limited && pool.upGuarantee && progress.withoutUp>=pool.upGuarantee) || rng() < .5)) item = ups.length === 1 ? ups[0] : ups[Math.floor(rng()*ups.length)];
  else {
    const candidates = operators.filter(x => x.stars === stars && !pool.upNames.includes(x.name));
    item = candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))];
  }
  const {isNew,reward,acquisitionNumber} = acquireOperator(state,item);
  state.total++;
  progress.pity = stars === 6 ? 0 : poolPity(state,pool) + 1;
  if (stars >= 5) progress.firstGuarantee = true;
  if(pool.id===CURRENT_POOL.id){state.pity=progress.pity;if(stars>=5)state.firstGuarantee=true;}
  progress.pulls++;
  if (pool.upNames.includes(item.name)) { progress.withoutUp = 0; progress.withoutUpExact = true; }
  else progress.withoutUp++;
  if (pool.limited || pool.contracts) state.contracts++;
  const result = { ...item, isNew, number: state.total, time: Date.now(), reward, acquisitionNumber, poolId: pool.id, contracts: (pool.limited || pool.contracts) ? 1 : 0 };
  state.history.unshift(result);
  return result;
}
