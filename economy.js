import {normalizePlayer} from './player.js';
import { roster, fullRoster, initialState, pull, acquisitionReward, CURRENT_POOL, STANDARD_POOL, activePool, poolOperators, poolProgress, emptyPoolProgress, acquireOperator, DEFAULT_OPERATOR } from './gacha.js';
import { backfillRewards } from './reward-backfill.js';
import { trustedNow } from './clock.js';
import { maxLevelFor, levelProductionBonus } from './levels.js';

const HOUR = 3600000;
const integer = value => Number.isSafeInteger(value) && value >= 0;
export function productionRate(name) {
  const item = fullRoster.find(x => x.name === name);
  if (!item) return 0;
  if(item.productionBase)return item.productionBase;
  const index = fullRoster.filter(x => x.stars === item.stars).findIndex(x => x.name === name);
  if (name === '复律') return 1800;
  if (item.stars === 6) return 900 + (index - 1) * 40;
  if (item.stars === 5) return 480 + index * 10;
  if (item.stars === 4) return 220 + index * 4;
  return Math.ceil((90 + index * 2) * 1.12);
}
export const collaborations = [
  {name:'再奏同频',members:['复律','烬桢'],bonus:15},
  {name:'琴房合奏',members:['蔓迪','许馨元的琴房志异'],bonus:18},
  {name:'原木回响',members:['棍木','滚木'],bonus:25},
  {name:'双声编译',members:['闲凌','蔓迪'],bonus:20},
].filter(rule => rule.members.every(name => roster.some(item => item.name === name)));
export function productionDetails(name, deployed = [], collection = {}, breakthroughs = {}, levels = {}) {
  const base = productionRate(name);
  const item = fullRoster.find(x => x.name === name);
  // 产量加成由「手动突破」与角色等级共同决定，两者按百分比相加。
  const level = Math.min(5, Math.max(0, Number(breakthroughs?.[name]) || 0));
  const upgradeBonus = level * 5;
  const levelBonus = item ? levelProductionBonus({levels}, item) : 0;
  const active = collaborations.filter(rule=>rule.members.includes(name) && rule.members.every(member=>deployed.includes(member)));
  const bonus = Math.min(25,active.reduce((sum,rule)=>sum+rule.bonus,0));
  return {base,level,upgradeBonus,levelBonus,bonus,active,rate:Math.floor(base*(100+upgradeBonus+levelBonus)*(100+bonus)/10000)};
}
export const totalRate = state => state.deployed.reduce((sum,name) => sum + productionDetails(name,state.deployed,state.collection,state.breakthroughs,state.levels).rate, 0);
// 干员改名后兼容旧存档中的名字。
const LEGACY_NAMES = { '这是我第二次编曲': '复律', '焰影棍母': '烬桢', '袁茗茏': '闲凌', '许馨元': '蔓迪' };
function migrateSavedNames(saved) {
  if (!saved || typeof saved !== 'object') return saved;
  const migrateKeys = source => {
    if (!source || typeof source !== 'object' || Array.isArray(source)) return source;
    const result = {};
    for (const [key, value] of Object.entries(source)) {
      const name = LEGACY_NAMES[key] || key;
      result[name] = (result[name] || 0) + (Number(value) || 0);
    }
    return result;
  };
  return {
    ...saved,
    collection: migrateKeys(saved.collection),
    breakthroughs: migrateKeys(saved.breakthroughs),
    exchangedTokens: migrateKeys(saved.exchangedTokens),
    deployed: Array.isArray(saved.deployed) ? saved.deployed.map(name => LEGACY_NAMES[name] || name) : saved.deployed,
    history: Array.isArray(saved.history) ? saved.history.map(item => item && LEGACY_NAMES[item.name] ? { ...item, name: LEGACY_NAMES[item.name] } : item) : saved.history,
  };
}
export function restoreState(saved, now = Date.now()) {
  const state = initialState();
  saved = migrateSavedNames(saved);
  if (!saved || !integer(saved.total) || !integer(saved.pity) || saved.pity > 98 || !saved.collection || typeof saved.collection !== 'object' || Array.isArray(saved.collection) || !Array.isArray(saved.history)) return state;
  Object.assign(state, saved);
  state.collection = Object.fromEntries(fullRoster.filter(x => integer(saved.collection[x.name]) && saved.collection[x.name] > 0).map(x=>[x.name,saved.collection[x.name]]));
  if (!state.collection[DEFAULT_OPERATOR]) state.collection[DEFAULT_OPERATOR] = 1;
  state.player = normalizePlayer(saved.player,state.collection);
  state.sound = typeof saved.sound === 'boolean' ? saved.sound : true;
  const legacyContracts = saved.poolProgress && typeof saved.poolProgress === 'object' && !Array.isArray(saved.poolProgress)
    ? Object.values(saved.poolProgress).reduce((sum,value)=>sum + (integer(value?.contracts) ? value.contracts : 0),0)
    : 0;
  state.contracts = integer(saved.contracts) ? saved.contracts : (saved.poolProgress ? legacyContracts : (integer(saved.total) ? saved.total : 0));
  state.levels = {};
  for (const item of fullRoster) {
    const level = saved.levels?.[item.name];
    state.levels[item.name] = integer(level) ? Math.min(maxLevelFor(item), Math.max(1, level)) : 1;
  }
  state.breakthroughs = {};
  state.exchangedTokens = {};
  for (const item of fullRoster) {
    const duplicates = Math.max(0, (state.collection[item.name] || 0) - 1);
    const level = saved.breakthroughs?.[item.name];
    state.breakthroughs[item.name] = integer(level) ? Math.min(5, duplicates, level) : 0;
    const exchanged = saved.exchangedTokens?.[item.name];
    state.exchangedTokens[item.name] = state.breakthroughs[item.name] === 5 && integer(exchanged) ? Math.min(duplicates - 5, exchanged) : 0;
  }
  state.shopPurchases = {};
  if (saved.shopPurchases && typeof saved.shopPurchases === 'object' && !Array.isArray(saved.shopPurchases)) {
    for (const [id, count] of Object.entries(saved.shopPurchases)) {
      if (integer(count) && count > 0) state.shopPurchases[id] = count;
    }
  }
  state.history = saved.history.filter(x=>fullRoster.some(item=>item.name===x.name));
  state.poolProgress = {};
  if (saved.poolProgress && typeof saved.poolProgress === 'object' && !Array.isArray(saved.poolProgress)) {
    for (const [id, value] of Object.entries(saved.poolProgress)) {
      if (!value || typeof value !== 'object') continue;
      const progress = emptyPoolProgress();
      for(const key of ['pulls','withoutUp','exchanges','pity']) if(integer(value[key]))progress[key]=value[key];
      progress.pity=Math.min(98,progress.pity);progress.firstGuarantee=Boolean(value.firstGuarantee);
      progress.withoutUpExact = value.withoutUpExact !== false;
      state.poolProgress[id] = progress;
    }
  }
  poolProgress(state,STANDARD_POOL);
  state.activePoolId=activePool(state).id;
  if (!saved.poolProgress?.[CURRENT_POOL.id]) {
    const progress = poolProgress(state);
    // Previous versions had only this limited pool, so historical draws qualify.
    progress.pulls = saved.total;
    const recentUp = state.history.findIndex(x=>CURRENT_POOL.upNames.includes(x.name));
    const everUp = CURRENT_POOL.upNames.some(name=>state.collection[name]);
    progress.withoutUp = recentUp >= 0 ? recentUp : everUp ? state.history.length : saved.total;
    progress.withoutUpExact = recentUp >= 0 || !everUp || state.history.length >= saved.total;
  }
  poolProgress(state).pity=state.pity;poolProgress(state).firstGuarantee=state.firstGuarantee;
  if (saved.economyVersion !== 1) {
    state.tickets = 20; state.jade = 0; state.ordinary = 0; state.advanced = 0;
    state.deployed = []; state.farmUpdatedAt = now; state.jadeRemainder = 0; state.jadeProduced = 0;
    for (const item of fullRoster) {
      if (item.name === DEFAULT_OPERATOR) continue;
      const count = state.collection[item.name] || 0;
      for(const [number,amount] of [[1,Math.min(1,count)],[2,Math.min(5,Math.max(0,count-1))],[7,Math.max(0,count-6)]]) {
        const reward=acquisitionReward(item.stars,number);
        state[reward.currency]+=amount*reward.amount;
      }
    }
  }
  for (const key of ['tickets','jade','stardust','ordinary','advanced','jadeProduced','contracts']) if (!integer(state[key])) state[key] = initialState()[key];
  state.jadeRemainder = integer(state.jadeRemainder) && state.jadeRemainder < HOUR ? state.jadeRemainder : 0;
  state.farmUpdatedAt = integer(state.farmUpdatedAt) ? state.farmUpdatedAt : now;
  state.lastLoginAt = integer(saved.lastLoginAt) ? saved.lastLoginAt : (state.farmUpdatedAt || now);
  state.deployed = [...new Set(Array.isArray(state.deployed) ? state.deployed : [])].filter(name=>state.collection[name] && roster.some(item => item.name === name)).slice(0,5);
  state.economyVersion = 1;
  if(saved.economyVersion===1 && saved.rewardBackfill?.version!==1){state.rewardBackfill=null;backfillRewards(state,now);}
  else if(saved.rewardBackfill?.version!==1)state.rewardBackfill=initialState().rewardBackfill;
  return state;
}
export function settleProduction(state, time = trustedNow()) {
  // 时间未与服务器校准时不结算离线收益，避免改本机时钟刷玉。
  if (time === null) return 0;
  const now = time;
  if (!state.farmUpdatedAt) { state.farmUpdatedAt = now; return 0; }
  if (now <= state.farmUpdatedAt) return 0;
  const work = state.jadeRemainder + (now - state.farmUpdatedAt) * totalRate(state);
  const earned = Math.floor(work / HOUR);
  state.jadeRemainder = work % HOUR;
  state.jade += earned; state.jadeProduced += earned; state.farmUpdatedAt = now;
  return earned;
}
export function deploy(state, names, time = trustedNow()) {
  if (!Array.isArray(names) || names.length > 5 || new Set(names).size !== names.length || names.some(name=>!roster.some(x=>x.name===name) || !state.collection[name])) throw new Error('请选择最多 5 名不同的已获得干员');
  settleProduction(state, time);
  state.deployed = [...names];
}
export function drawCost(state, count) {
  if (![1,10].includes(count)) throw new Error('寻访次数无效');
  const tickets = Math.min(state.tickets, count);
  return {tickets,jade:(count-tickets)*600};
}
export function paidDraw(state, count, rng = Math.random, time = trustedNow(), pool = activePool(state)) {
  settleProduction(state, time);
  const cost = drawCost(state, count);
  if (state.jade < cost.jade) throw new Error(`资源不足，还需 ${(cost.jade-state.jade).toLocaleString('zh-CN')} 合成玉；可前往共鸣工坊或凭证商店`);
  state.tickets -= cost.tickets; state.jade -= cost.jade;
  return Array.from({length:count},()=>pull(state,rng,pool));
}
export function exchangeSixStarBatch(state, name, pool = CURRENT_POOL, time = trustedNow(), quantity = 1) {
  if (!pool.limited && !pool.contracts) throw new Error('该卡池不使用寻访数据契约');
  const item=poolOperators(pool).find(x=>x.name===name && x.stars===6);
  if(!item)throw new Error('只能兑换本卡池内的六星干员');
  if(!Number.isInteger(quantity) || quantity<1) throw new Error('兑换数量无效');
  const progress=poolProgress(state,pool);
  const cost=300*quantity;
  if(state.contracts<cost)throw new Error(`寻访数据契约不足，需要 ${cost} 份`);
  settleProduction(state,time);
  state.contracts-=cost;progress.exchanges+=quantity;
  const results=[];
  for(let i=0;i<quantity;i++) results.push({...item,...acquireOperator(state,item)});
  return results;
}
export function exchangeSixStar(state, name, pool = CURRENT_POOL, time = trustedNow(), quantity = 1) {
  return exchangeSixStarBatch(state,name,pool,time,quantity)[0];
}
export const shopOffers = [
  {id:'ordinary',name:'寻访凭证',currency:'ordinary',cost:450,tickets:1,label:'普通凭证'},
  {id:'advanced',name:'寻访凭证',currency:'advanced',cost:10,tickets:1,label:'高级凭证'},
  {id:'advanced-ten',name:'寻访凭证 ×10',currency:'advanced',cost:50,tickets:10,limit:1,label:'高级凭证'},
];
export function remainingLimit(state, offer) {
  if (!offer?.limit) return Infinity;
  const used = state.shopPurchases?.[offer.id] || 0;
  return Math.max(0, offer.limit - used);
}
export function purchase(state, id, quantity = 1) {
  const offer = shopOffers.find(x=>x.id===id);
  if (!offer || !Number.isInteger(quantity) || quantity < 1) throw new Error('兑换数量无效');
  if (quantity > remainingLimit(state, offer)) throw new Error('超过限购数量');
  const cost = offer.cost * quantity;
  if (state[offer.currency] < cost) throw new Error(`${offer.label}不足`);
  state[offer.currency] -= cost;
  state.tickets += (offer.tickets || 1) * quantity;
  if (offer.limit) {
    state.shopPurchases = state.shopPurchases || {};
    state.shopPurchases[offer.id] = (state.shopPurchases[offer.id] || 0) + quantity;
  }
}
