import {ENEMIES, ENEMY_TYPES} from './battle-data.js';
import {createCharacterRules} from './battle-character-rules.js';

// ============================================================================
// 卡牌战斗引擎 · 规则实现
// 规则来源：卡牌战斗规则正文 + 连携技体系规则 + 职业分支设计 + 标记统计。
// 本文件只负责状态与结算，不依赖 DOM；界面层在 battle.js。
// ============================================================================

export const MAX_COST = 10;
export const HAND_LIMIT = 7;
export const BATTLE_SLOTS = 4;
export const CHAIN_POINT_CAP = 3;   // 连携点上限
export const CHAIN_PER_TURN_CAP = 3; // 每回合可发动的连携技次数上限
export const MARK_CAP = 3;          // 每种连携标记上限
export const MARK_NAMES = ['战术', '迅捷', '灵巧', '星校教师组', '治愈', '坚守'];

const alive = list => list.filter(item => item && item.hp > 0);

function log(state, text) {
  state.log.push(text);
  if (state.log.length > 60) state.log.shift();
}

function emit(state, event) {
  state.events.push(event);
}

function pick(list, rng) {
  if (!list.length) return null;
  return list[Math.floor(rng() * list.length)];
}

export function allCards(state) {
  const cards = [...state.hand, ...state.rest, ...state.battle.filter(Boolean), ...(state.standby || [])];
  if (state.resolvingCard && !cards.includes(state.resolvingCard)) cards.push(state.resolvingCard);
  return cards;
}

// 模板角色没有技能，但按驻场基础单位部署。
const isResidentCard = card => card?.skill?.kind === 'resident' || card?.basic === true;

export function findMandy(state) {
  return allCards(state).find(card => card && card.mandy === true) || null;
}

// ---------------------------------------------------------------------------
// 基础查询
// ---------------------------------------------------------------------------

export function battleUnits(state) {
  return [...state.battle.filter(Boolean), ...(state.standby || [])];
}

export function aliveEnemies(state) {
  return state.enemies.filter(enemy => enemy.hp > 0);
}

export const isStandbyCard = card => !!card?.skill?.passive?.standbyWhenIdle && !card.skillActive;
export const consumesPlayAction = card => !card?.skill?.passive?.noPlayCount;
export const targetableUnits = state => battleUnits(state).filter(unit => unit.hp > 0 && !isStandbyCard(unit));
function removeDeployment(state, card) {
  const slot = state.battle.indexOf(card);
  if (slot >= 0) state.battle[slot] = null;
  const standby = (state.standby || []).indexOf(card);
  if (standby >= 0) state.standby.splice(standby, 1);
  return slot;
}
export function tauntTarget(state) {
  const marked = targetableUnits(state).filter(unit => unit.hp > 0 && hasStatusFlag(unit, 'targetUp'));
  if (marked.length) return {unit: pick(marked, state.rng)};
  const tanks = targetableUnits(state).filter(unit => unit.cls === '重装' && unit.hp > 0);
  if (tanks.length) return {unit: pick(tanks, state.rng)};
  if (state.protection.hp > 0) return {protection: true};
  const available = targetableUnits(state).filter(unit => unit.hp > 0);
  const hidden = available.filter(unit => !hasStatusFlag(unit, 'targetDown'));
  const unit = pick(hidden.length ? hidden : available, state.rng);
  return unit ? {unit} : null;
}

export function findCard(state, uid) {
  const inHand = state.hand.find(card => card.uid === uid);
  if (inHand) return {zone: 'hand', card: inHand};
  const inRest = state.rest.find(card => card.uid === uid);
  if (inRest) return {zone: 'rest', card: inRest};
  const inBattle = state.battle.find(card => card && card.uid === uid);
  if (inBattle) return {zone: 'battle', card: inBattle};
  const inStandby = (state.standby || []).find(card => card.uid === uid);
  if (inStandby) return {zone: 'battle', card: inStandby};
  return {zone: null, card: null};
}

function targetKey(target) {
  if (!target) return null;
  if (target.protection) return {protection: true};
  return {unit: target.unit.uid};
}

// ---------------------------------------------------------------------------
// 状态（增益/减益）与数值
// ---------------------------------------------------------------------------

export function entityStatuses(entity) {
  if (!entity) return [];
  return entity.statuses || (entity.statuses = []);
}

// 有效数值 =（基础值 + 全部同名固定加成）×（1 + 全部同名百分比加成）。
export function effectiveStat(entity, stat) {
  if (!entity) return 0;
  let flat = 0;
  let pct = 0;
  for (const status of entityStatuses(entity)) {
    if (status.stat !== stat) continue;
    if (status.mode === 'pct') pct += status.amount || 0;
    else flat += status.amount || 0;
  }
  const base = (Number(entity[stat]) || 0) + flat;
  return Math.max(0, base * (1 + pct));
}

export const effectiveAtk = entity => effectiveStat(entity, 'atk');
export const effectiveDef = entity => effectiveStat(entity, 'def');
export const effectiveRes = entity => effectiveStat(entity, 'res');

// 攻击速度：基础为 1；迟滞等状态以百分比降低。用于每回合普攻的充能。
export function effectiveSpeed(entity) {
  if (!entity) return 1;
  let flat = 0;
  let pct = 0;
  for (const status of entityStatuses(entity)) {
    if (status.stat !== 'speed') continue;
    if (status.mode === 'pct') pct += status.amount || 0;
    else flat += status.amount || 0;
  }
  return Math.max(0, ((Number(entity.speed ?? 1)) + flat) * (1 + pct));
}

function hasStatusFlag(entity, flag) {
  return entityStatuses(entity).some(status => status.flag === flag);
}
function removeStatusesBySource(entity, source) {
  const list = entityStatuses(entity);
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i].source === source) list.splice(i, 1);
  }
}
function shieldTotal(entity) {
  return entityStatuses(entity).filter(status => status.flag === 'shield').reduce((sum, status) => sum + (status.amount || 0), 0);
}
function vulnerability(entity, damageType) {
  let total = 0;
  for (const status of entityStatuses(entity)) {
    if (status.flag !== 'vulnerable') continue;
    if (status.damageType && damageType && status.damageType !== damageType) continue;
    total += status.ratio || status.amount || 0;
  }
  return total;
}

// 受到伤害：物理按防御减半抵消，法术按法抗百分比减免，混合取两者平均；易伤再乘算。
function incomingDamage(entity, raw, damageType = '物理') {
  if (raw <= 0) return 0;
  const def = entity?.def != null ? effectiveDef(entity) : 0;
  const res = entity?.res != null ? effectiveRes(entity) : 0;
  let value;
  if (damageType === '法术') value = raw * (1 - Math.min(95, res) / 100);
  else if (damageType === '混合') {
    const physical = raw - Math.floor(def / 2);
    const arts = raw * (1 - Math.min(95, res) / 100);
    value = (physical + arts) / 2;
  } else value = raw - Math.floor(def / 2);
  value *= (1 + vulnerability(entity, damageType)) * CHARACTER_RULES.friendlyDamageMultiplier(entity);
  return Math.max(1, Math.round(value));
}

// 玩家对敌人造成伤害时的防御/法抗减免与减伤被动。
function mitigateAgainstEnemy(enemy, raw, damageType = '物理') {
  if (raw <= 0) return 0;
  const def = effectiveDef(enemy);
  const res = effectiveRes(enemy);
  let value;
  if (damageType === '法术') value = raw * (1 - Math.min(95, res) / 100);
  else if (damageType === '混合') {
    const physical = raw - Math.floor(def / 2);
    const arts = raw * (1 - Math.min(95, res) / 100);
    value = (physical + arts) / 2;
  } else value = raw - Math.floor(def / 2);
  const fortify = enemy?.passive?.fortify;
  if (fortify && enemy.hp < enemy.maxHp * (fortify.hpBelow ?? .5)) {
    value *= 1 - (fortify.reduction ?? 0);
  }
  value *= (1 + vulnerability(enemy, damageType)) * CHARACTER_RULES.enemyDamageMultiplier(enemy, damageType);
  return Math.max(1, Math.round(value));
}

// 添加一条可叠加的状态（手牌增益、限时百分比等）。mode 默认 flat。
function addStatStatus(card, spec) {
  if (!card) return null;
  const list = entityStatuses(card);
  const source = spec.source || 'skill';
  if (spec.key) {
    const existing = list.find(status => status.key === spec.key && status.source === source);
    if (existing) {
      if ((existing.stacks || 1) < (spec.maxStacks || 1)) existing.stacks = (existing.stacks || 1) + 1;
      existing.amount = (existing.unitAmount ?? 0) * (existing.stacks || 1);
      if (Number.isFinite(spec.turns)) existing.turns = Math.max(existing.turns ?? 0, spec.turns);
      if (spec.decay) existing.decay = true;
      return existing;
    }
  }
  const entry = {
    key: spec.key,
    name: spec.name,
    stat: spec.stat,
    mode: spec.mode || 'flat',
    unitAmount: spec.unitAmount ?? spec.amount ?? 0,
    stacks: 1,
    maxStacks: spec.maxStacks || 1,
    amount: spec.unitAmount ?? spec.amount ?? 0,
    turns: Number.isFinite(spec.turns) ? spec.turns : null,
    decay: !!spec.decay,
    source,
  };
  list.push(entry);
  return entry;
}

// ---------------------------------------------------------------------------
// 费用修正与部署特效
// ---------------------------------------------------------------------------

export function costOf(card, {ignoreAura = false} = {}) {
  if (!card) return 0;
  const mods = card.costMods || [];
  let base = Number(card.cost) || 0;
  let sum = Number(card.skill?.passive?.deployCost) || 0;
  for (const mod of mods) {
    if (ignoreAura && String(mod.source || '').startsWith('aura')) continue;
    if (mod.set != null) base = mod.set;
  }
  for (const mod of mods) {
    if (ignoreAura && String(mod.source || '').startsWith('aura')) continue;
    if (mod.amount) sum += mod.amount;
  }
  return Math.max(0, base + sum);
}

export const effectiveCost = card => costOf(card);

const hasFreeDeploy = card => (card?.deployEffects || []).some(effect => effect.kind === 'freeDeploy');

// 实际支付费用：部署特效「部署时不消耗费用」会把费用归零。
export function playCost(card) {
  if (hasFreeDeploy(card)) return 0;
  return costOf(card);
}

export function specialDeployReady(state, card) {
  return !!card && state.phase === 'player' && (state.specialDeploys || []).includes(card.uid);
}

function addCost(state, amount) {
  const gain = Math.max(0, Math.round(amount));
  if (!gain) return 0;
  const before = state.cost;
  state.cost = Math.min(MAX_COST, state.cost + gain);
  const actual = state.cost - before;
  log(state, `获得 ${actual} 点部署费用。`);
  emit(state, {type: 'cost', amount: actual});
  return actual;
}

// 手牌区费用最高/最低的角色，使用修正后的费用（忽略光环，避免循环依赖）。
function extremeByCost(cards, state, mode) {
  let best = null;
  for (const card of cards) {
    const value = costOf(card, {ignoreAura: true});
    if (!best) { best = card; continue; }
    const bestValue = costOf(best, {ignoreAura: true});
    if (mode === 'max' ? value > bestValue : value < bestValue) best = card;
  }
  return best;
}

function mandySpecialEffect(state, source) {
  const mandy = findMandy(state);
  if (!mandy) return;
  const targets = new Set([mandy]);
  const top = extremeByCost(state.hand, state, 'max');
  if (top) targets.add(top);
  for (const card of targets) {
    if ((card.deployEffects || []).some(effect => effect.kind === 'talent1Gain')) continue;
    card.deployEffects = [...(card.deployEffects || []), {
      kind: 'talent1Gain', amount: 2, id: 'talent1-gain', source: 'talent1',
    }];
  }
  log(state, `天赋「乐理直觉」触发：${[...targets].map(card => card.name).join('、')} 获得下一次部署回费。`);
  emit(state, {type: 'special', source, unit: mandy.uid, targets: [...targets].map(card => card.uid)});
}

// 把蔓迪的天赋光环（手牌区/费用比较/第一回合费用）重新写到卡牌上。
// 光环使用 source: 'aura:...'，每次刷新时先移除旧的光环，再按当前状态重建。
export function refreshAuras(state) {
  const cards = allCards(state);
  for (const card of cards) {
    if ((card.costMods || []).some(mod => String(mod.source || '').startsWith('aura'))) {
      card.costMods = card.costMods.filter(mod => !String(mod.source || '').startsWith('aura'));
    }
    if ((card.statuses || []).some(status => String(status.source || '').startsWith('aura'))) {
      card.statuses = card.statuses.filter(status => !String(status.source || '').startsWith('aura'));
    }
  }
  CHARACTER_RULES.refreshAuras(state);
  const mandy = mandyCard(state);
  if (!mandy) return;
  const zone = state.hand.includes(mandy) ? 'hand'
    : state.battle.includes(mandy) ? 'battle'
      : state.rest.includes(mandy) ? 'rest' : 'none';
  const mandyCost = auraCost(state, mandy);
  for (const card of cards) {
    if (card === mandy) continue;
    if (auraCost(state, card) > mandyCost) {
      card.costMods = card.costMods || [];
      card.costMods.push({id: 'aura:talent1-cost', amount: -2, source: 'aura:talent1'});
    }
  }
  if (zone === 'hand') {
    const costs = new Map(state.hand.map(card => [card, auraCost(state, card)]));
    const values = [...costs.values()];
    const highest = Math.max(...values);
    const lowest = Math.min(...values);
    const isHighest = mandyCost >= highest;
    const isLowest = mandyCost <= lowest;
    if (isHighest) {
      // 天赋一：自身为手牌区费用最高时，所有其他干员攻击力 +5%。
      for (const card of cards) {
        if (card === mandy) continue;
        addStatStatus(card, {
          key: 'aura:talent1-atk', name: '乐理直觉·攻击 +5%', stat: 'atk', mode: 'pct',
          unitAmount: 0.05, maxStacks: 1, source: 'aura:talent1',
        });
      }
      // 天赋二：自身费用 -1。
      mandy.costMods.push({id: 'aura:talent2-self', amount: -1, source: 'aura:talent2'});
    }
    if (isLowest && state.hand.length > 1) {
      // 天赋二：手牌区费用最高的 2 位干员费用 -1。
      const ranked = [...state.hand].sort((a, b) => costs.get(b) - costs.get(a)).slice(0, 2);
      for (const card of ranked) {
        card.costMods.push({id: 'aura:talent2-top', amount: -1, source: 'aura:talent2'});
      }
    }
  }
  // 技能三被动：第 1 回合自身费用为 0。
  if (state.turn === 1 && mandy.skill?.passive?.turn1CostZero) {
    mandy.costMods.push({id: 'aura:skill3-passive', set: 0, source: 'aura:skill3'});
  }
}

function mandyCard(state) {
  return allCards(state).find(card => card && card.mandy === true) || null;
}

// 用于费用比较的基础费用（忽略光环，但计入技能三的第一回合被动）。
function auraCost(state, card) {
  let value = costOf(card, {ignoreAura: true});
  if (card.mandy === true && state.turn === 1 && card.skill?.passive?.turn1CostZero) value = 0;
  return value;
}

// ---------------------------------------------------------------------------
// 胜负与伤害
// ---------------------------------------------------------------------------

function checkEnd(state) {
  if (state.phase === 'won' || state.phase === 'lost') return;
  if (state.protection.hp <= 0) {
    state.protection.hp = 0;
    state.phase = 'lost';
    log(state, '保护目标被击败，战斗失败。');
    return;
  }
  if (!aliveEnemies(state).length) {
    state.phase = 'won';
    log(state, '敌方全灭，战斗胜利。');
  }
}

function dodgeChance(entity, damageType) {
  let chance = 0;
  for (const status of entityStatuses(entity)) {
    if (status.flag !== 'dodge') continue;
    if (status.dodgeType && status.dodgeType !== 'all' && status.dodgeType !== damageType) continue;
    chance += status.ratio || 0;
  }
  return Math.min(1, chance);
}
function triggerWeaponCounter(state, unit, attacker) {
  if (!attacker || unit.hp <= 0 || !state.enemies.includes(attacker) || attacker.hp <= 0) return;
  const status = entityStatuses(unit).find(entry => entry.flag === 'counter');
  if (!status) return;
  const amount = Math.max(1, Math.round(effectiveAtk(unit) * (status.ratio ?? 1.1)));
  log(state, `${unit.name} 反击 ${attacker.name}，造成 ${amount} 点攻击力 110% 的攻击。`);
  emit(state, {type: 'counter', unit: unit.uid, target: attacker.uid, amount});
  damageEnemy(state, attacker, amount, {source: 'counter', dealer: unit, damageType: '物理'});
  checkEnd(state);
}
function xianlingLoopLostHp(state, unit, lost) {
  if (!(unit.skillActive?.script === 'xianlingLoop') || lost <= 0) return;
  unit.hpLossTracked = (unit.hpLossTracked || 0) + lost;
  const threshold = Math.max(1, (unit.hpLossMax || unit.maxHp) * .4);
  while (unit.hpLossTracked >= threshold) {
    unit.hpLossTracked -= threshold;
    log(state, `${unit.name} 失去 40% 生命值上限，触发「循环遍历」召回。`);
    recallReady(state, 1, {source: 'skill'});
  }
}
function xiaogaogaoDamage(state, dealer, damage, ctx) {
  if (!dealer || dealer.name !== '小高高' || damage <= 0) return;
  const shields = entityStatuses(dealer).filter(status => status.flag === 'shield');
  if (shields.length < 3) {
    state.shieldSeq = (state.shieldSeq || 0) + 1;
    entityStatuses(dealer).push({
      key: `xgg-shield-${state.shieldSeq}`, flag: 'shield', name: '游戏热情·护盾',
      amount: Math.round(damage * .5), turns: 3, kind: 'buff', source: 'talent',
    });
    log(state, `天赋「游戏热情」：获得 ${Math.round(damage * .5)} 点护盾。`);
    emit(state, {type: 'shield', target: {unit: dealer.uid}, amount: Math.round(damage * .5)});
  }
  if (!ctx.skipXggCost) addCost(state, 1);
}

function damageEnemy(state, enemy, amount, ctx = {}) {
  if (!enemy || enemy.hp <= 0 || amount <= 0) return;
  const final = mitigateAgainstEnemy(enemy, amount, ctx.damageType || '物理');
  const previousHp = enemy.hp;
  enemy.hp = Math.max(0, enemy.hp - final);
  log(state, `对 ${enemy.name} 造成 ${final} 点伤害。`);
  emit(state, {type: 'hit', target: {enemy: enemy.uid}, amount: final});
  if (ctx.dealer?.name === '小高高') xiaogaogaoDamage(state, ctx.dealer, final, ctx);
  if (enemy.hp === 0) {
    log(state, `${enemy.name} 被击败。`);
    emit(state, {type: 'enemyDown', enemy: enemy.uid});
  } else {
    // Boss 被动：每失去一定比例生命值召唤增援（不占用本回合行动）。
    const summonOnLoss = enemy.passive?.summonOnHpLoss;
    if (summonOnLoss) {
      const step = summonOnLoss.step || .25;
      const levels = Math.floor((enemy.maxHp - enemy.hp) / (enemy.maxHp * step));
      const previous = enemy.passiveSummonLevels || 0;
      const max = summonOnLoss.max ?? 2;
      let count = enemy.passiveSummonCount || 0;
      for (let i = previous; i < levels && count < max; i += 1) {
        const spawned = spawnEnemy(state, summonOnLoss.summon, {summoner: enemy});
        if (!spawned) break;
        count += 1;
      }
      enemy.passiveSummonLevels = levels;
      enemy.passiveSummonCount = count;
    }
  }
  // 天赋「造成伤害」触发：仅技能来源（瞬发/驻场技能），连携、普攻与反弹不触发；
  // 且发动者必须仍处于战斗区或手牌区。
  const dealer = ctx.dealer;
  if (ctx.source === 'skill' && dealer
      && (ctx.dealerActive || state.battle.includes(dealer) || state.hand.includes(dealer))) {
    runTalentTriggers(state, dealer, 'damageDealt', {});
  }
  CHARACTER_RULES.afterEnemyDamage(state, enemy, previousHp - enemy.hp, ctx);
  return final;
}

function defeatUnit(state, unit) {
  if (unit.skillActive) endActiveSkill(state, unit, {silent: true});
  removeDeployment(state, unit);
  unit.hp = 0;
  unit.sp = 0;
  unit.cd = Math.max(0, unit.cooldown || 0);
  state.rest.push(unit);
  log(state, `${unit.name} 被击倒，冷却 ${unit.cd} 回合。`);
  emit(state, {type: 'defeat', unit: unit.uid});
  refreshAuras(state);
}

function damageUnit(state, unit, amount, attacker, damageType = '物理', options = {}) {
  if (!unit || amount <= 0 || unit.hp <= 0) return;
  if (!options.shared && dodgeChance(unit, damageType) > 0 && state.rng() < dodgeChance(unit, damageType)) {
    log(state, `${unit.name} 闪避了 ${attacker?.name || '攻击'}。`);
    emit(state, {type:'dodge',target:{unit:unit.uid},name:unit.name});
    triggerWeaponCounter(state, unit, attacker); return;
  }
  let remaining = CHARACTER_RULES.beforeUnitDamage(state, unit, amount, attacker, damageType, options);
  for (const shield of entityStatuses(unit).filter(status => status.flag === 'shield' && (status.amount || 0) > 0)) {
    if (remaining <= 0) break;
    const absorbed = Math.min(remaining, shield.amount || 0);
    shield.amount -= absorbed; remaining -= absorbed;
    emit(state, {type:'shieldAbsorb',target:{unit:unit.uid},amount:absorbed});
  }
  for (let index=entityStatuses(unit).length-1;index>=0;index--) {
    const status=entityStatuses(unit)[index];
    if(status.flag==='shield' && status.amount<=0)entityStatuses(unit).splice(index,1);
  }
  if (remaining <= 0) {if(!options.shared)triggerWeaponCounter(state,unit,attacker);return;}
  const beforeHp=unit.hp; unit.hp=Math.max(0,unit.hp-remaining); const lost=beforeHp-unit.hp;
  log(state, `${unit.name} 受到 ${remaining} 点伤害。`);
  emit(state,{type:'hit',target:{unit:unit.uid},amount:remaining});
  const reflect=entityStatuses(unit).find(status=>status.flag==='reflect');
  if(!options.shared && attacker?.hp>0 && reflect)
    damageEnemy(state,attacker,Math.max(1,Math.round(remaining*(reflect.ratio??.5))),{source:'reflect'});
  CHARACTER_RULES.afterUnitDamage(state,unit,lost,attacker,damageType,options);
  xianlingLoopLostHp(state,unit,lost);
  if(unit.hp<=0){defeatUnit(state,unit);return;}
  if(options.shared)return;
  triggerWeaponCounter(state,unit,attacker);
  if(unit.spMax>0 && unit.skill?.kind==='resident' && ['hit','both'].includes(unit.skill.spMode)) {
    const before=unit.sp||0;unit.sp=Math.min(unit.spMax,before+1);
    if(unit.sp>before)emit(state,{type:'sp',target:{unit:unit.uid},amount:unit.sp-before});
  }
  runTalentTriggers(state,unit,'hit',{damage:remaining,attacker});
}

function healUnit(state, unit, amount, ctx = {}) {
  if (!unit || unit.hp <= 0 || amount <= 0) return 0;
  const targetWasLow=unit.hp<unit.maxHp*.5;
  amount=Math.max(0,Math.round(amount*CHARACTER_RULES.healingMultiplier(state,unit,ctx)));
  const before=unit.hp;unit.hp=Math.min(unit.maxHp,unit.hp+amount);const healed=unit.hp-before;
  if(healed>0){
    log(state,`${unit.name} 回复 ${healed} 点。`);
    emit(state,{type:'heal',target:{unit:unit.uid},amount:healed});
    CHARACTER_RULES.afterHeal(state,unit,healed,{...ctx,targetWasLow});
  }
  return healed;
}

function damageProtection(state, amount, attacker = null) {
  if (amount <= 0 || state.protection.hp <= 0) return;
  state.protection.hp=Math.max(0,state.protection.hp-amount);
  log(state,`保护目标受到 ${amount} 点伤害。`);
  emit(state,{type:'hit',target:{protection:true},amount});
  CHARACTER_RULES.protectionHit(state,attacker);
}
function applyEnemyHit(state,target,enemy,raw,damageType='物理') {
  const routed=CHARACTER_RULES.redirectEnemyTarget(state,target);
  try {
    if(routed.target.protection)damageProtection(state,raw,enemy);
    else if(routed.target.unit?.hp>0 && !isStandbyCard(routed.target.unit))
      damageUnit(state,routed.target.unit,incomingDamage(routed.target.unit,raw,damageType),enemy,damageType);
  } finally {routed.cleanup();}
  checkEnd(state);
}

function healProtection(state, amount) {
  if (amount <= 0) return;
  const before = state.protection.hp;
  state.protection.hp = Math.min(state.protection.maxHp, state.protection.hp + amount);
  const healed = state.protection.hp - before;
  if (healed > 0) {
    log(state, `保护目标回复 ${healed} 点。`);
    emit(state, {type: 'heal', target: {protection: true}, amount: healed});
  }
}

// 治疗「最需要的」目标：按生命比例从低到高，保护目标同样参与。
function healLowest(state, amount, count = 1) {
  const candidates = [];
  if (state.protection.hp > 0 && state.protection.hp < state.protection.maxHp) {
    candidates.push({protection: true, ratio: state.protection.hp / state.protection.maxHp});
  }
  for (const unit of battleUnits(state)) {
    if (unit.hp > 0 && unit.hp < unit.maxHp) candidates.push({unit, ratio: unit.hp / unit.maxHp});
  }
  if (!candidates.length) return;
  candidates.sort((a, b) => a.ratio - b.ratio);
  for (const target of candidates.slice(0, count)) {
    if (target.protection) healProtection(state, amount);
    else healUnit(state, target.unit, amount);
  }
}

function reduceCooldowns(state, amount = 1) {
  let changed = 0;
  for (const card of state.rest) {
    if (card.cd > 0) {
      card.cd = Math.max(0, card.cd - amount);
      changed++;
    }
  }
  if (changed) log(state, `${changed} 名休整区角色冷却 -${amount}。`);
  returnAutoReturnCards(state);
}

function xianlingPresent(state) {
  return allCards(state).some(card => card?.name === '闲凌' && (card.talents || []).some(talent => talent.script === 'xianlingSystem'));
}
function xianlingSystemActive(state) {
  return xianlingPresent(state);
}
function xianlingSystemBuff(state, card) {
  if (!xianlingSystemActive(state) || !card) return;
  if (!state.xianlingAllTalent && card.faction !== '星校教师组') return;
  addStatStatus(card, {
    key: 'xianling-system-atk', name: '系统开发·攻击 +10%', stat: 'atk', mode: 'pct',
    unitAmount: .1, maxStacks: 3, turns: 5, source: 'talent',
  });
  log(state, `天赋「系统开发」：${card.name} 攻击力 +10%（最多 3 层）。`);
  emit(state, {type: 'buff', target: {unit: card.uid}, name: '系统开发·攻击 +10%'});
}
function recallCardToHand(state, card, options = {}) {
  if (!card) return false;
  const index = state.rest.indexOf(card);
  if (index < 0) return false;
  state.rest.splice(index, 1);
  card.cd = 0;
  state.hand.push(card);
  log(state, `召回 ${card.name} 到手牌。`);
  emit(state, {type: 'recall', unit: card.uid, name: card.name, source: options.source || 'recall'});
  if (state.xianlingSourceMarking && !entityStatuses(card).some(status => status.flag === 'xianlingSource')) {
    entityStatuses(card).push({
      key: 'xianling-source', flag: 'xianlingSource', name: '源码分析',
      turns: null, kind: 'buff', source: 'skill',
    });
  }
  if (options.grantPrecise && !(card.deployEffects || []).some(effect => effect.kind === 'xianlingPrecise')) {
    card.deployEffects = [...(card.deployEffects || []), {kind: 'xianlingPrecise', id: 'xianling-precise'}];
  }
  // 系统开发：所有星校教师组被召回时额外召回一名星校教师组角色；每次被召回叠加攻击。
  const depth = options.depth || 0;
  const system = xianlingSystemActive(state);
  if (system) {
    const affected = state.xianlingAllTalent || card.faction === '星校教师组';
    if (affected) {
      xianlingSystemBuff(state, card);
      if (depth < 20) {
        const extra = state.rest.filter(entry => (entry.cd || 0) === 0 && entry.faction === '星校教师组');
        if (extra.length) {
          recallCardToHand(state, pick(extra, state.rng), {
            ...options,
            grantPrecise: false,
            depth: depth + 1,
            source: 'talent',
          });
        }
      }
    }
  }
  return true;
}
function recallReady(state, count = 1, options = {}) {
  let recalled = 0;
  for (let i = 0; i < count; i += 1) {
    const ready = state.rest.filter(card => (card.cd || 0) === 0);
    const card = pick(ready, state.rng);
    if (!card) break;
    if (recallCardToHand(state, card, options)) recalled += 1;
  }
  return recalled;
}
function recallWithCooldown(state, maxCd = 2) {
  const cooling = state.rest.filter(card => (card.cd || 0) > 0 && (card.cd || 0) <= maxCd);
  const fallback = state.rest.filter(card => (card.cd || 0) <= maxCd);
  const pool = cooling.length ? cooling : fallback;
  const card = pick(pool, state.rng);
  if (!card) return false;
  return recallCardToHand(state, card, {source: 'skill'});
}
function returnAutoReturnCards(state) {
  for (const card of [...state.rest]) {
    if (!card.xianlingAutoReturn || (card.cd || 0) > 0) continue;
    const index = state.rest.indexOf(card);
    if (index < 0) continue;
    state.rest.splice(index, 1);
    state.hand.push(card);
    log(state, `${card.name} 冷却结束，立刻回到手牌区。`);
    emit(state, {type: 'recall', unit: card.uid, name: card.name, source: 'cooldown'});
  }
}
function xianlingPreciseTurnStart(state) {
  if (state.turn % 3 !== 0 || !xianlingPresent(state)) return;
  const ready = state.rest.filter(card => (card.cd || 0) === 0);
  if (!ready.length) {
    log(state, '天赋「精确计算」：休整区没有可召回的角色。');
    return;
  }
  const card = pick(ready, state.rng);
  log(state, `天赋「精确计算」：随机召回 ${card.name}。`);
  recallCardToHand(state, card, {grantPrecise: true, source: 'talent'});
}
function recallFromRest(state, count = 1) {
  const recalled = recallReady(state, count, {source: 'recall'});
  if (!recalled) log(state, '休整区没有可召回的角色。');
}

// ---------------------------------------------------------------------------
// 天赋触发
// ---------------------------------------------------------------------------

function talentTriggers(card, on) {
  return (card?.talents || []).filter(talent => {
    const events = Array.isArray(talent.trigger?.on) ? talent.trigger.on : [talent.trigger?.on];
    return events.includes(on) && talent.trigger?.effect;
  });
}

function runTalentTriggers(state, card, on, ctx = {}) {
  for (const talent of talentTriggers(card, on)) {
    log(state, `天赋触发：${talent.name}。`);
    applyEffect(state, card, talent.trigger.effect, {...ctx, source: 'talent'});
  }
}

// ---------------------------------------------------------------------------
// 效果结算
// ---------------------------------------------------------------------------

function applyEffect(state, card, effect, ctx = {}) {
  if (!effect) return;
  if (effect.type === 'multi') {
    for (const sub of effect.effects || []) applyEffect(state, card, sub, ctx);
    return;
  }
  switch (effect.type) {
    case 'cost': {
      let gain = effect.amount || 0;
      // 连携技产生的费用返还不得超过其费用消耗（每条连携单独计算预算）。
      if (ctx.feeBudget) {
        gain = Math.min(gain, ctx.feeBudget.remaining);
        ctx.feeBudget.remaining -= gain;
      }
      if (gain > 0) {
        state.cost = Math.min(MAX_COST, state.cost + gain);
        log(state, `费用 +${gain}。`);
        emit(state, {type: 'cost', amount: gain});
      }
      if (effect.buff) card.atk += effect.buff;
      break;
    }
    case 'costSet':
      card.costMods = card.costMods || [];
      card.costMods.push({id: `cost-set-${state.turn}`, set: effect.amount, source: effect.source || 'skill'});
      log(state, `${card.name} 的部署费用变为 ${effect.amount}。`);
      emit(state, {type: 'costSet', unit: card.uid, amount: effect.amount});
      break;
    case 'damage': {
      const amount = (effect.amount || 0)
        + Math.round(effectiveAtk(card) * (effect.atkScale || 0))
        + (effect.bonus || 0);
      const enemies = aliveEnemies(state);
      if (!enemies.length) break;
      if (effect.target === 'random') {
        const enemy = pick(enemies, state.rng);
        damageEnemy(state, enemy, amount, {...ctx, dealer: card, damageType: effect.damageType});
      } else {
        damageEnemy(state, enemies[0], amount, {...ctx, dealer: card, damageType: effect.damageType});
      }
      break;
    }
    case 'heal': {
      const amount = (effect.amount || 0) + Math.round(effectiveAtk(card) * (effect.atkScale || 0));
      if (effect.target === 'self') healUnit(state, card, amount);
      else if (effect.target === 'protection') healProtection(state, amount);
      else if (effect.target === 'all') {
        for (const unit of battleUnits(state)) healUnit(state, unit, amount);
      } else if (effect.target === 'lowest2') healLowest(state, amount, 2);
      else healLowest(state, amount, 1);
      if (effect.cd) reduceCooldowns(state, effect.cd);
      break;
    }
    case 'guard':
      if (effect.self) healUnit(state, card, effect.self);
      if (effect.protection) healProtection(state, effect.protection);
      if (effect.all) for (const unit of battleUnits(state)) healUnit(state, unit, effect.all);
      break;
    case 'recall':
      recallFromRest(state, effect.count || 1);
      break;
    case 'buff': {
      // 手牌增益为永久成长；战场增益为限时状态。
      if (effect.target === 'hand') {
        for (const handCard of state.hand) handCard[effect.stat] = (handCard[effect.stat] || 0) + (effect.amount || 0);
        log(state, `手牌角色${effect.stat === 'atk' ? '攻击' : '防御'} +${effect.amount || 0}。`);
        emit(state, {type: 'buff', target: 'hand', stat: effect.stat, amount: effect.amount || 0});
        break;
      }
      const units = effect.target === 'field' ? battleUnits(state) : [card];
      for (const unit of units) {
        if (!unit || unit.hp <= 0) continue;
        entityStatuses(unit).push({
          name: effect.name || (effect.stat === 'atk' ? '攻击提升' : effect.stat === 'def' ? '防御提升' : '强化'),
          stat: effect.stat,
          mode: effect.mode || 'flat',
          amount: effect.amount || 0,
          turns: effect.turns ?? null,
          flag: effect.flag,
          ratio: effect.ratio,
        });
        log(state, `${unit.name} 获得「${effect.name || '强化'}」。`);
      }
      emit(state, {type: 'buff', target: effect.target, stat: effect.stat, amount: effect.amount || 0});
      break;
    }
    case 'debuff': {
      const enemies = effect.target === 'all' ? aliveEnemies(state) : aliveEnemies(state).slice(0, 1);
      for (const enemy of enemies) {
        entityStatuses(enemy).push({
          name: effect.name || (effect.stat === 'atk' ? '攻击削弱' : '防御削弱'),
          stat: effect.stat,
          mode: effect.mode || 'flat',
          amount: -(effect.amount || 0),
          turns: effect.turns || 2,
          kind: 'debuff',
        });
        log(state, `${enemy.name} 被削弱：${effect.stat === 'atk' ? '攻击' : '防御'} -${effect.amount || 0}。`);
      }
      emit(state, {type: 'debuff', stat: effect.stat, amount: effect.amount || 0});
      break;
    }
    case 'reflect': {
      const attacker = ctx.attacker;
      const raw = ctx.damage || 0;
      if (raw > 0 && attacker && attacker.hp > 0) {
        const bounced = Math.max(1, Math.round(raw * (effect.ratio ?? .5)));
        damageEnemy(state, attacker, bounced, {source: 'reflect'});
      }
      break;
    }
    case 'action':
      if (effect.play) {
        state.actions.play = (state.actions.play || 0) + effect.play;
        log(state, '本回合获得额外出牌机会。');
      }
      if (effect.swap) {
        state.actions.swap = (state.actions.swap || 0) + effect.swap;
        log(state, '本回合获得额外换牌机会。');
      }
      emit(state, {type: 'action', play: effect.play || 0, swap: effect.swap || 0});
      break;
    case 'sp': {
      // 连携技不回复技力（规则：连携技不回复技力）。
      if (ctx.source === 'chain') break;
      const units = effect.target === 'field' ? battleUnits(state) : [card];
      for (const unit of units) {
        if (!unit || unit.hp <= 0 || !unit.spMax) continue;
        unit.sp = Math.min(unit.spMax, unit.sp + (effect.amount || 1));
        log(state, `${unit.name} 技力 +${effect.amount || 1}。`);
      }
      emit(state, {type: 'sp', amount: effect.amount || 1});
      break;
    }
    case 'mark':
      // 特殊部署不产生连携点与连携标记。
      if (ctx.specialDeploy) break;
      addMark(state, effect.mark, effect.amount || 1);
      break;
    case 'points':
      if (ctx.specialDeploy) break;
      state.chainPoints = Math.min(CHAIN_POINT_CAP, state.chainPoints + (effect.amount || 1));
      log(state, `连携点 +${effect.amount || 1}。`);
      emit(state, {type: 'points', amount: effect.amount || 1});
      break;
    case 'script':
      if (effect.script && MANDY_SCRIPTS[effect.script]) MANDY_SCRIPTS[effect.script](state, card, ctx);
      break;
    default:
      break;
  }
}

function addMark(state, mark, amount = 1) {
  if (!state.marks || !(mark in state.marks)) return;
  state.marks[mark] = Math.min(MARK_CAP, state.marks[mark] + amount);
  log(state, `获得「${mark}」标记 +${amount}。`);
  emit(state, {type: 'mark', mark, amount});
}

// ---------------------------------------------------------------------------
// 自动触发技能
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 敌人行动与技能
// ---------------------------------------------------------------------------

// 敌人攻击模型：attacks 数组逐段结算。
//   {style:'single', target:'taunt'|'protection', mult, damageType}
//   {style:'splash', target:'protection', mult, damageType}
//   {style:'aoe', mult, protectionMult}        全部角色 + 保护目标
//   {style:'aoeUnits', mult}                   仅全部角色
//   {style:'split', protection:.5, mult}       一半保护目标，一半随机其他角色
//   {style:'randomOther', mult}                随机其他角色（排除当前嘲讽目标）
// 兼容旧数据：aoe:true → 群体攻击；multi:N → N 段嘲讽单体。
function normalizeEnemy(enemy, index) {
  const attacks = enemy.attacks?.length ? enemy.attacks
    : enemy.aoe ? [{style: 'aoe', mult: .6, protectionMult: .5}]
      : enemy.multi ? Array.from({length: enemy.multi}, () => ({style: 'single', target: 'taunt', mult: .6}))
        : [{style: 'single', target: 'taunt', mult: 1}];
  return {
    ...enemy,
    uid: enemy.uid || `enemy-${index}`,
    hp: enemy.maxHp,
    def: enemy.def ?? 0,
    res: enemy.res ?? 0,
    statuses: enemy.statuses || [],
    attacks,
    actionCount: enemy.actionCount ?? 0,
    summonedTurn: enemy.summonedTurn ?? null,
    passiveSummonLevels: enemy.passiveSummonLevels ?? 0,
    passiveSummonCount: enemy.passiveSummonCount ?? 0,
    extraSummonCount: enemy.extraSummonCount ?? 0,
  };
}

function spawnEnemy(state, name, {summoner = null} = {}) {
  const template = ENEMY_TYPES[name];
  if (!template) return null;
  const index = state.enemySeq ?? state.enemies.length;
  state.enemySeq = index + 1;
  const enemy = normalizeEnemy(template, index);
  enemy.summonedTurn = state.turn;
  enemy.actionCount = 0;
  enemy.passiveSummonLevels = 0;
  enemy.passiveSummonCount = 0;
  enemy.extraSummonCount = 0;
  state.enemies.push(enemy);
  log(state, `${summoner?.name || '敌人'} 召唤了 ${enemy.name}。`);
  emit(state, {type: 'summon', enemy: enemy.uid, name: enemy.name, by: summoner?.uid || null});
  return enemy;
}

function chooseEnemySkill(enemy) {
  for (const skill of enemy.skills || []) {
    const start = skill.startTurn ?? 1;
    const interval = skill.interval ?? 1;
    if ((enemy.actionCount || 0) < start) continue;
    if (interval > 0 && (enemy.actionCount - start) % interval !== 0) continue;
    if (skill.hpBelow != null && enemy.hp > enemy.maxHp * skill.hpBelow) continue;
    return skill;
  }
  return null;
}

function randomUnitExcluding(state, excludeUid) {
  const pool = targetableUnits(state).filter(unit => unit.hp > 0 && unit.uid !== excludeUid);
  return pool.length ? pick(pool, state.rng) : null;
}

function applyEnemyDebuffs(state, debuffs, target) {
  for (const debuff of debuffs) {
    if ((debuff.target || 'taunt') !== 'taunt') continue;
    if (!target || target.protection) continue;
    const unit = target.unit;
    if (unit.hp <= 0) continue;
    const turns = (debuff.turns ?? 1) + 1;
    if (debuff.flag === 'vulnerable') {
      entityStatuses(unit).push({
        name: debuff.name || '易伤',
        flag: 'vulnerable',
        ratio: debuff.ratio ?? .1,
        turns,
        kind: 'debuff',
      });
    } else {
      entityStatuses(unit).push({
        name: debuff.name || '削弱',
        stat: debuff.stat,
        mode: debuff.mode || 'flat',
        amount: debuff.amount || 0,
        turns,
        kind: 'debuff',
      });
    }
    log(state, `${unit.name} 受到「${debuff.name || '异常效果'}」。`);
    emit(state, {type: 'debuff', target: {unit: unit.uid}, name: debuff.name || '异常效果'});
  }
}

function enemyExecuteAttack(state, enemy, attack) {
  const baseAtk = effectiveAtk(enemy);
  const raw = Math.round(baseAtk * (attack.mult ?? 1));
  if (raw <= 0) return;
  const damageType = attack.damageType || '物理';
  const style = attack.style || 'single';

  if (style === 'aoe') {
    log(state, `${enemy.name} 发动群体攻击。`);
    const targets = targetableUnits(state).map(unit => ({unit}));
    emit(state, {type: 'enemyAttack', enemy: enemy.uid, style: 'aoe', targets: [...targets.map(targetKey), {protection: true}]});
    for (const unit of [...targetableUnits(state)]) {
      if (unit.hp > 0) applyEnemyHit(state, {unit}, enemy, raw, damageType);
      if (state.phase !== 'enemy') return;
    }
    applyEnemyHit(state, {protection:true}, enemy, Math.round(baseAtk * (attack.protectionMult ?? .5)), damageType);
    return;
  }
  if (style === 'aoeUnits') {
    log(state, `${enemy.name} 发动群体攻击（角色）。`);
    emit(state, {type: 'enemyAttack', enemy: enemy.uid, style: 'aoeUnits', targets: targetableUnits(state).map(unit => targetKey({unit}))});
    for (const unit of [...targetableUnits(state)]) {
      if (unit.hp <= 0) continue;
      applyEnemyHit(state, {unit}, enemy, raw, damageType);
      if (state.phase !== 'enemy') return;
    }
    return;
  }
  if (style === 'splash' || (style === 'single' && attack.target === 'protection')) {
    log(state, `${enemy.name} 发动溅射攻击，命中保护目标。`);
    emit(state, {type: 'enemyAttack', enemy: enemy.uid, style: 'splash', targets: [{protection: true}]});
    applyEnemyHit(state, {protection:true}, enemy, raw, damageType);
    return;
  }
  if (style === 'split') {
    if (state.rng() < (attack.protection ?? .5)) {
      log(state, `${enemy.name} 的第 2 段溅射保护目标。`);
      emit(state, {type: 'enemyAttack', enemy: enemy.uid, style: 'splash', targets: [{protection: true}]});
      applyEnemyHit(state, {protection:true}, enemy, raw, damageType);
    } else {
      const excluded = tauntTarget(state)?.unit?.uid;
      const unit = randomUnitExcluding(state, excluded);
      if (!unit) {
        applyEnemyHit(state, {protection:true}, enemy, raw, damageType);
        emit(state, {type: 'enemyAttack', enemy: enemy.uid, style: 'splash', targets: [{protection: true}]});
      } else {
        log(state, `${enemy.name} 的第 2 段随机命中 ${unit.name}。`);
        emit(state, {type: 'enemyAttack', enemy: enemy.uid, style: 'random', targets: [{unit: unit.uid}]});
        applyEnemyHit(state, {unit}, enemy, raw, damageType);
      }
    }
    return;
  }
  if (style === 'randomOther') {
    const excluded = tauntTarget(state)?.unit?.uid;
    let unit = randomUnitExcluding(state, excluded);
    if (!unit) {
      const pool = targetableUnits(state).filter(item => item.hp > 0);
      unit = pool.length ? pick(pool, state.rng) : null;
    }
    if (!unit) return;
    log(state, `${enemy.name} 的随机段命中 ${unit.name}。`);
    emit(state, {type: 'enemyAttack', enemy: enemy.uid, style: 'random', targets: [{unit: unit.uid}]});
    applyEnemyHit(state, {unit}, enemy, raw, damageType);
    return;
  }
  // 默认：单体遵守嘲讽。
  const target = tauntTarget(state);
  if (!target) return;
  log(state, `${enemy.name} 发动单体攻击。`);
  emit(state, {type: 'enemyAttack', enemy: enemy.uid, style: 'single', targets: [targetKey(target)]});
  if (target.protection) applyEnemyHit(state, {protection:true}, enemy, raw, damageType);
  else applyEnemyHit(state, target, enemy, raw, damageType);
}

function enemyAct(state, enemy) {
  if (enemy.hp <= 0) return;
  // 本回合被召唤的增援下回合才开始行动。
  if (enemy.summonedTurn === state.turn) return;
  enemy.actionCount = (enemy.actionCount || 0) + 1;
  const extra = enemy.extraSummon;
  if (extra && (enemy.extraSummonCount || 0) < (extra.max ?? 2)) {
    const start = extra.startTurn ?? 1;
    const interval = extra.interval ?? 4;
    if (enemy.actionCount >= start && (enemy.actionCount - start) % interval === 0) {
      if (spawnEnemy(state, extra.summon, {summoner: enemy})) {
        enemy.extraSummonCount = (enemy.extraSummonCount || 0) + 1;
      }
    }
  }
  const skill = chooseEnemySkill(enemy);
  if (skill) {
    log(state, `${enemy.name} 发动技能「${skill.name}」。`);
    emit(state, {type: 'enemySkill', enemy: enemy.uid, name: skill.name});
  }
  if (skill?.summon) {
    const config = skill.summon;
    const alive = state.enemies.filter(item => item.hp > 0 && item.name === config.name).length;
    if (alive < (config.maxAlive ?? 2)) spawnEnemy(state, config.name, {summoner: enemy});
  }
  const debuffTarget = skill?.debuffs?.length ? tauntTarget(state) : null;
  const attacks = skill?.attacks?.length ? skill.attacks : enemy.attacks;
  for (const attack of attacks) {
    if (state.phase !== 'enemy' || enemy.hp <= 0) break;
    enemyExecuteAttack(state, enemy, attack);
    if (state.phase === 'won' || state.phase === 'lost') break;
  }
  if (state.phase === 'enemy' && skill?.debuffs?.length && enemy.hp > 0) {
    applyEnemyDebuffs(state, skill.debuffs, debuffTarget);
  }
}

// ---------------------------------------------------------------------------
// 战斗创建
// ---------------------------------------------------------------------------

export function createBattle(deck, {enemies = ENEMIES, protectionHp = 6000, startCost = 3, rng = Math.random} = {}) {
  const cards = deck.map((profile, index) => {
    const skill = profile.skill || profile.skills?.[0] || null;
    const resident = skill?.kind === 'resident' || profile.basic === true;
    const spMax = profile.basic || skill?.passive?.autoActivate ? 0 : (resident ? Math.max(1, skill.spCost ?? profile.spMax ?? 4) : 0);
    return {
      ...profile,
      uid: `card-${index}`,
      hp: profile.maxHp,
      maxHp: profile.maxHp,
      baseMaxHp: profile.maxHp,
      atk: profile.atk,
      def: profile.def ?? 0,
      res: profile.res ?? 0,
      speed: profile.speed ?? 1,
      cost: profile.cost,
      baseCost: profile.cost,
      baseSpMax: profile.spMax ?? 0,
      spMax,
      sp: profile.basic ? 0 : (resident ? Math.min(spMax, skill.initialSp ?? 0) : 0),
      attackCharge: 0,
      cd: 0,
      skillCd: 0,
      skillCds: {},
      chainCd: 0,
      statuses: [],
      costMods: [],
      deployEffects: [],
      carried: profile.carried ?? 0,
      skillActive: null,
      basic: !!profile.basic,
      mandy: !!profile.mandy,
      faction: profile.faction || null,
    };
  });
  const state = {
    turn: 1,
    cost: startCost,
    phase: 'player',
    actions: {play: 1, swap: 1},
    handLimit: HAND_LIMIT,
    hand: cards.slice(0, HAND_LIMIT),
    rest: cards.slice(HAND_LIMIT),
    battle: Array.from({length: BATTLE_SLOTS}, () => null),
    standby: [],
    protection: {hp: protectionHp, maxHp: protectionHp},
    enemies: enemies.map(normalizeEnemy),
    enemySeq: enemies.length,
    // 连携资源与回合内计数：开局连携点为 0。
    chainPoints: 0,
    marks: Object.fromEntries(MARK_NAMES.map(name => [name, 0])),
    chainCount: 0,
    chainUsed: new Set(),
    xianlingAllTalent: false,
    xianlingSourceMarking: false,
    pendingRecall: null,
    specialDeploys: [],
    resolvingCard: null,
    log: ['战斗开始。把 7 张手牌打出，守住保护目标。'],
    events: [],
    overflow: false,
    rng,
  };
  refreshAuras(state);
  return state;
}

// ---------------------------------------------------------------------------
// 部署特效（一次性）：部署时回费 / 回手 / 协同攻击
// ---------------------------------------------------------------------------

function bounceCard(state, card) {
  if (card.skillActive) endActiveSkill(state, card, {silent: true});
  removeDeployment(state, card);
  const restIndex = state.rest.indexOf(card);
  if (restIndex >= 0) state.rest.splice(restIndex, 1);
  if (!state.hand.includes(card)) state.hand.push(card);
  card.hp = card.maxHp;
  card.sp = 0;
  log(state, `${card.name} 回到手牌区。`);
  emit(state, {type: 'bounce', unit: card.uid, name: card.name});
}

function applyDeployEffects(state, card) {
  const effects = [...(card.deployEffects || [])];
  if (!effects.length) return;
  card.deployEffects = [];
  for (const effect of effects) {
    switch (effect.kind) {
      case 'talent1Gain':
        addCost(state, effect.amount || 2);
        log(state, `天赋「乐理直觉」：${card.name} 部署时获得 ${effect.amount || 2} 点费用。`);
        emit(state, {type: 'deployEffect', unit: card.uid, kind: 'talent1Gain', amount: effect.amount || 2});
        break;
      case 'costGainHalf': {
        const amount = Math.floor((Number(card.cost) || 0) / 2);
        addCost(state, amount);
        log(state, `${card.name} 部署时获得自身费用 50% 的费用。`);
        emit(state, {type: 'deployEffect', unit: card.uid, kind: 'costGainHalf', amount});
        break;
      }
      case 'bounce':
        bounceCard(state, card);
        break;
      case 'parallel': {
        bounceCard(state, card);
        const mandy = findMandy(state);
        if (mandy) runCoStrike(state, mandy, effect);
        break;
      }
      case 'xianlingPrecise': {
        if (state.rng() < .5) {
          const ready = state.rest.filter(target => (target.cd || 0) === 0);
          const target = pick(ready, state.rng);
          if (target) {
            log(state, `天赋「精确计算」：${card.name} 部署触发，召回 ${target.name}。`);
            recallCardToHand(state, target, {grantPrecise: false, source: 'talent'});
          } else {
            log(state, '天赋「精确计算」：休整区没有可召回的角色。');
          }
        } else {
          log(state, `天赋「精确计算」：${card.name} 部署时未触发。`);
        }
        break;
      }
      default:
        break;
    }
  }
}

function runCoStrike(state, mandy, effect) {
  const times = effect.times || 3;
  let lastTarget = null;
  for (let i = 0; i < times; i += 1) {
    const target = aliveEnemies(state)[0];
    if (!target) break;
    emit(state, {type: 'coStrike', unit: mandy.uid, hit: i + 1, total: times, target: target.uid});
    const amount = Math.round(effectiveAtk(mandy) * (effect.scale || 1.3));
    damageEnemy(state, target, amount, {source: 'skill', dealer: mandy});
    lastTarget = target;
  }
  if (lastTarget && lastTarget.hp > 0 && effect.copyStatuses) {
    const copied = [];
    for (const enemy of state.enemies) {
      for (const status of entityStatuses(enemy)) {
        if (status.kind !== 'debuff' && !((status.amount || 0) < 0)) continue;
        if (copied.some(item => item.name === status.name && item.stat === status.stat)) continue;
        copied.push({...status, turns: effect.copyStatuses, decay: false, source: 'coStrike'});
      }
    }
    if (copied.length) {
      entityStatuses(lastTarget).push(...copied);
      log(state, `「平行五度」末段命中：${lastTarget.name} 获得场上所有敌人的异常效果（${effect.copyStatuses} 回合）。`);
      emit(state, {type: 'statusCopy', target: lastTarget.uid, count: copied.length});
    }
  }
}

// ---------------------------------------------------------------------------
// 出牌 / 换牌 / 弃牌
// ---------------------------------------------------------------------------

function activeSkillSource(card) {
  return 'active:' + (card?.skillActive?.script || card?.skillActive?.name || '');
}
function endActiveSkill(state, card, {manual = false, silent = false} = {}) {
  if (!card?.skillActive) return false;
  const active = card.skillActive;
  removeStatusesBySource(card, 'active:' + (active.script || ''));
  if (active.script === 'xianlingLoop') {
    CHARACTER_RULES.setMaxHpModifier(card, 'xianling-loop', null);
    if (state.handLimit === 10) state.handLimit = HAND_LIMIT;
    card.hpLossTracked = 0;
    card.hpLossMax = 0;
  }
  card.skillActive = null;
  CHARACTER_RULES.skillEnd(state, card, active);
  if(card.skill?.passive?.cooldownAfterEnd){
    card.skillCd=card.skill.cooldown||0;card.skillCds??={};card.skillCds[card.carried??0]=card.skillCd;
  }
  if(card.hp>0 && card.skill?.passive?.standbyWhenIdle && state.battle.includes(card)){
    removeDeployment(state,card);state.standby.push(card);
  }
  if (!silent) {
    log(state, `${card.name} 的「${active.name}」${manual ? '手动关闭' : '结束'}。`);
    emit(state, {type: 'skillEnd', unit: card.uid, name: active.name, manual});
  }
  return true;
}
export function closeActiveSkill(state, uid) {
  if (state.phase !== 'player') return {ok: false, error: '当前不是你的行动阶段'};
  const found = findCard(state, uid);
  if (!found.card) return {ok: false, error: '找不到该角色'};
  if (!found.card.skillActive) return {ok: false, error: '当前没有持续中的技能'};
  if (!found.card.skillActive.manualClose) return {ok: false, error: '该技能无法手动关闭'};
  endActiveSkill(state, found.card, {manual: true});
  refreshAuras(state);
  return {ok: true};
}

function fireInstantSkill(state, card, ctx = {}) {
  const skill = card.skill;
  if (!skill || skill.kind !== 'instant') return false;
  if ((card.skillCd || 0) > 0) {
    log(state, `${card.name} 的「${skill.name}」冷却中，本次出牌不触发瞬发技能。`);
    return false;
  }
  card.skillCd = skill.cooldown || 0;
  card.skillCds = card.skillCds || {};
  card.skillCds[card.carried ?? 0] = card.skillCd;
  log(state, `${card.name} 触发瞬发技能「${skill.name}」。`);
  emit(state, {type: 'skill', unit: card.uid, name: skill.name, active: true, kind: 'instant'});
  applyXianlingSourceDebuff(state, card);
  applyEffect(state, card, skill.effect, {...ctx, source: 'skill', dealer: card, dealerActive: true});
  return true;
}

export function playCard(state, uid, slot = 0, options = {}) {
  refreshAuras(state);
  if (state.phase !== 'player') return {ok: false, error: '当前不是你的行动阶段'};
  const special = !!options.special;
  const index = state.hand.findIndex(card => card.uid === uid);
  if (index < 0) return {ok: false, error: '这张牌不在手牌区'};
  const card = state.hand[index];
  if (!special && consumesPlayAction(card) && (state.actions.play || 0) <= 0) return {ok:false,error:'本回合的出牌机会已经用完'};
  const standby = isStandbyCard(card);
  const price = playCost(card);
  if (state.cost < price) return {ok: false, error: '费用不足'};
  const skill = card.skill || null;
  const resident = skill?.kind === 'resident' || card.basic === true;
  if (special) {
    if (!(state.specialDeploys || []).includes(uid)) return {ok: false, error: '当前没有可用的特殊部署'};
    if (resident && !standby && (slot < 0 || slot >= BATTLE_SLOTS || state.battle[slot])) {
      return {ok: false, error: '没有可用的部署位置'};
    }
  } else if (resident && !standby) {
    if (slot < 0 || slot >= BATTLE_SLOTS) return {ok: false, error: '部署位置无效'};
    if (state.battle[slot]) return {ok: false, error: '该位置已经被占用'};
  }
  state.cost -= price;
  // 「部署时不消耗费用」在支付时消耗。
  if (hasFreeDeploy(card)) card.deployEffects = (card.deployEffects || []).filter(effect => effect.kind !== 'freeDeploy');
  if (special) state.specialDeploys = state.specialDeploys.filter(item => item !== uid);
  else if (consumesPlayAction(card)) state.actions.play = (state.actions.play || 0) - 1;
  state.hand.splice(index, 1);
  emit(state, {type: 'play', card: card.uid, name: card.name, slot: resident && !standby ? slot : -1, kind: resident ? 'resident' : 'instant', special});
  const ctx = {specialDeploy: special};
  if (resident) {
    card.hp = card.maxHp;
    card.spMax = card.basic || skill?.passive?.autoActivate ? 0 : Math.max(1, skill?.spCost ?? card.baseSpMax ?? 4);
    card.sp = card.basic ? 0 : Math.min(card.spMax, skill?.initialSp ?? 0);
    card.attackCharge = 0;
    if(standby)state.standby.push(card);else state.battle[slot] = card;
    log(state, `${card.name} 部署到第 ${slot + 1} 格${card.basic ? '（基础单位）' : `（驻场技能，技力 ${card.sp}/${card.spMax}）`}。`);
    if (card.hp > 0) runTalentTriggers(state, card, 'play', ctx);
    applyDeployEffects(state, card);
    if (card.hp <= 0) defeatUnit(state, card);
    else if (skill?.passive?.autoActivate && battleUnits(state).includes(card)) activateSkill(state,card.uid,{automatic:true});
  } else {
    log(state, `${card.name} 打出（瞬发技能），结算后进入后备区域。`);
    card.hp = card.maxHp;
    card.sp = 0;
    card.spMax = 0;
    state.resolvingCard = card;
    try {
      fireInstantSkill(state, card, ctx);
      runTalentTriggers(state, card, 'play', ctx);
      applyDeployEffects(state, card);
    } finally {
      state.resolvingCard = null;
    }
    if (!state.hand.includes(card) && !state.battle.includes(card)) {
      card.cd = Math.max(0, card.cooldown || 0);
      state.rest.push(card);
      emit(state, {type: 'toRest', unit: card.uid, name: card.name, reason: 'instant'});
      log(state, `${card.name} 进入后备区域。`);
    }
  }
  checkEnd(state);
  refreshAuras(state);
  return {ok: true};
}

export function swapCard(state, uid) {
  refreshAuras(state);
  if (state.phase !== 'player') return {ok: false, error: '当前不是你的行动阶段'};
  if ((state.actions.swap || 0) <= 0) return {ok: false, error: '本回合的换牌机会已经用完'};
  const index = state.hand.findIndex(card => card.uid === uid);
  if (index < 0) return {ok: false, error: '这张牌不在手牌区'};
  const card = state.hand[index];
  const candidates = swapCandidates(state, card);
  if (!candidates.length) return {ok: false, error: '休整区没有可召回的角色'};
  state.hand.splice(index, 1);
  card.cd = Math.max(0, card.cooldown || 0);
  state.rest.push(card);
  const incoming = pick(candidates, state.rng);
  state.rest.splice(state.rest.indexOf(incoming), 1);
  state.hand.push(incoming);
  state.actions.swap = (state.actions.swap || 0) - 1;
  log(state, `弃置 ${card.name}，从休整区换入 ${incoming.name}。`);
  runTalentTriggers(state, card, 'swapOut', {});
  CHARACTER_RULES.handOperation(state,'swap',card);
  refreshAuras(state);
  return {ok: true};
}

export function discardCards(state, uids = []) {
  refreshAuras(state);
  if (state.phase !== 'player') return {ok: false, error: '当前不是你的行动阶段'};
  const cards = state.hand.filter(card => uids.includes(card.uid));
  if (!cards.length) return {ok: false, error: '没有选择要弃置的牌'};
  for (const card of cards) {
    state.hand.splice(state.hand.indexOf(card), 1);
    card.cd = Math.max(0, card.cooldown || 0);
    state.rest.push(card);
    log(state, `弃置 ${card.name} 进入休整区。`);
    runTalentTriggers(state, card, 'discard', {});
    CHARACTER_RULES.handOperation(state,'discard',card);
  }
  refreshAuras(state);
  return {ok: true};
}

// ---------------------------------------------------------------------------
// 技能携带、开关与主动技能
// ---------------------------------------------------------------------------

export function setCarriedSkill(state, uid, index, {force = false} = {}) {
  if (!force) return {ok: false, error: '战斗中不能切换角色技能，请在战前整备中选择'};
  const found = findCard(state, uid);
  if (!found.card) return {ok: false, error: '找不到该角色'};
  const {card} = found;
  const skills = card.skills?.length ? card.skills : [card.skill].filter(Boolean);
  if (!Number.isInteger(index) || index < 0 || index >= skills.length) {
    return {ok: false, error: '技能序号无效'};
  }
  const skill = skills[index];
  if (card.skillActive) endActiveSkill(state, card, {silent: true});
  card.skillCds = card.skillCds || {};
  card.skillCds[card.carried ?? 0] = card.skillCd || 0;
  card.skill = skill;
  card.carried = index;
  card.skillCd = card.skillCds[index] || 0;
  if (skill.kind === 'resident') {
    card.spMax = skill.passive?.autoActivate ? 0 : Math.max(1, skill.spCost ?? card.baseSpMax ?? 4);
    card.sp = Math.min(card.spMax, skill.initialSp ?? 0);
  } else {
    card.spMax = 0;
    card.sp = 0;
  }
  if ((state.standby || []).includes(card) && !isStandbyCard(card)) {
    removeDeployment(state,card);state.hand.push(card);
    emit(state,{type:'bounce',unit:card.uid,name:card.name});
  } else if (state.battle.includes(card) && isStandbyCard(card)) {
    removeDeployment(state,card);state.standby.push(card);
  }
  log(state, `${card.name} 改携技能：${skill.name}。`);
  emit(state, {type: 'carry', unit: card.uid, name: skill.name});
  refreshAuras(state);
  if (battleUnits(state).includes(card) && skill.passive?.autoActivate && !card.skillActive && !(card.skillCd > 0))
    activateSkill(state,card.uid,{automatic:true});
  return {ok: true};
}

export function skillReady(state, card) {
  const reasons = [];
  if (!card?.skill) return {ready: false, reasons: ['没有技能']};
  if (card.skillActive) return {ready: false, reasons: [`技能持续中（还需 ${card.skillActive.turns} 回合）`]};
  if (card.skill.kind !== 'resident') return {ready: false, reasons: ['瞬发技能在出牌时自动发动']};
  if (card.skill.passive?.autoActivate) return {ready:false,reasons:['被动技能自动发动']};
  if ((state.standby||[]).includes(card) && !state.battle.some(unit=>!unit)) reasons.push('部署位不足，无法开启技能');
  const found = findCard(state, card.uid);
  if (found.zone !== 'battle') reasons.push('驻场技能需要先部署');
  if ((card.skillCd || 0) > 0) reasons.push(`技能冷却中（还需 ${card.skillCd} 回合）`);
  if ((card.spMax || 0) > 0 && (card.sp || 0) < card.spMax) reasons.push(`技力不足（${card.sp || 0}/${card.spMax}）`);
  return {ready: reasons.length === 0, reasons};
}

// 驻场技能：部署后由玩家在技能回转完成时手动开启；不消耗出牌机会。
export function activateSkill(state, uid, options = {}) {
  refreshAuras(state);
  if (state.phase !== 'player') return {ok: false, error: '当前不是你的行动阶段'};
  const found = findCard(state, uid);
  if (!found.card) return {ok: false, error: '找不到该角色'};
  const {card, zone} = found;
  const skill = card.skill;
  if (!skill || skill.kind !== 'resident') {
    return {ok: false, error: '该角色携带的是瞬发技能，出牌时自动发动'};
  }
  if (card.skillActive) return {ok: false, error: `技能持续中（还需 ${card.skillActive.turns} 回合）`};
  if (zone !== 'battle') return {ok: false, error: '驻场技能需要先部署'};
  if (skill.passive?.autoActivate && !options.automatic) return {ok:false,error:'被动技能自动发动'};
  if ((state.standby||[]).includes(card) && !state.battle.some(unit=>!unit)) return {ok:false,error:'部署位不足，无法开启技能'};
  if ((card.skillCd || 0) > 0) return {ok: false, error: `技能冷却中（还需 ${card.skillCd} 回合）`};
  if ((card.spMax || 0) > 0 && (card.sp || 0) < card.spMax) {
    return {ok: false, error: `技力不足（${card.sp || 0}/${card.spMax}）`};
  }
  if((state.standby||[]).includes(card)){
    const slot=state.battle.findIndex(unit=>!unit);removeDeployment(state,card);state.battle[slot]=card;
  }
  card.sp = 0;
  card.skillCd = skill.passive?.cooldownAfterEnd ? 0 : skill.cooldown || 0;
  card.skillCds = card.skillCds || {};
  card.skillCds[card.carried ?? 0] = card.skillCd;
  if (skill.sustained) {
    card.skillActive = { name: skill.name, turns: skill.duration ?? 1, manualClose: !!skill.manualClose, script: skill.effect?.script || skill.name };
  }
  log(state, `${card.name} 开启技能「${skill.name}」。`);
  emit(state, {type: 'skill', unit: card.uid, name: skill.name, active: true, kind: 'resident'});
  applyXianlingSourceDebuff(state, card);
  applyEffect(state, card, skill.effect, {source: 'skill', dealer: card});
  refreshAuras(state);
  checkEnd(state);
  return {ok: true};
}

// ---------------------------------------------------------------------------
// 连携技
// ---------------------------------------------------------------------------

// 连携条件（battle-data.js 中以 requires 引用，界面据此高亮）。
export const CHAIN_CONDITIONS = {
  allyBelowHalf: state => battleUnits(state).some(unit=>unit.hp>0 && unit.hp<unit.maxHp*.5),
  hasAlly: state => battleUnits(state).length >= 2,
  allyHurt: state => state.protection.hp < state.protection.maxHp
    || battleUnits(state).some(unit => unit.hp < unit.maxHp),
  hasFieldResident: state => battleUnits(state).length >= 1,
  handBelow2: state => state.hand.length < 2,
};

function chainCostOptions(chain) {
  const cost = chain?.cost;
  if (Array.isArray(cost)) return cost.length ? cost : [{}];
  return [cost || {}];
}

function optionFailure(state, option) {
  if (option.when === 'chainPointsEmpty' && state.chainPoints !== 0) return '需要耗尽全部连携点';
  if (option.requires) {
    const check = CHAIN_CONDITIONS[option.requires];
    if (check && !check(state)) return option.unmet || '触发条件未满足';
  }
  if ((option.points || 0) > state.chainPoints) return '连携点不足';
  if ((option.fee || 0) > state.cost) return '费用不足';
  for (const [mark, need] of Object.entries(option.marks || {})) {
    if ((state.marks?.[mark] || 0) < need) return `「${mark}」标记不足`;
  }
  return null;
}

export function chainReady(state, card) {
  const reasons = [];
  const conditions = [];
  const options = [];
  if (!card?.chain) return {ready: false, reasons: ['没有连携技'], conditions, options, option: null};
  const chain = card.chain;
  if (state.phase !== 'player') reasons.push('当前不是你的行动阶段');
  const found = findCard(state, card.uid);
  if (!found.card) reasons.push('该角色不在战场或手牌区');
  else if (found.zone === 'rest') reasons.push('休整区角色不能发动连携技');
  else if ((card.cd || 0) > 0) reasons.push('冷却中的角色不能发动连携技');
  if (state.chainUsed.has(card.uid)) reasons.push('该角色本回合已发动过连携技');
  if ((card.chainCd || 0) > 0) reasons.push(`连携冷却中（还需 ${card.chainCd} 回合）`);
  if (state.chainCount >= CHAIN_PER_TURN_CAP) reasons.push(`本回合连携次数已达上限（${CHAIN_PER_TURN_CAP} 次）`);
  if (state.pendingRecall) reasons.push('请先选择要召回的休整区角色');
  for (const condition of chain.conditions || []) {
    const check = CHAIN_CONDITIONS[condition.requires];
    const met = check ? check(state) : true;
    conditions.push({text: condition.text, met});
    if (!met) reasons.push(`条件未满足：${condition.text}`);
  }
  let chosen = null;
  let firstFailure = null;
  for (const option of chainCostOptions(chain)) {
    const failure = optionFailure(state, option);
    options.push({option, failure});
    if (!failure && !chosen) chosen = option;
    if (failure && !firstFailure) firstFailure = failure;
  }
  if (!chosen) reasons.push(firstFailure || '连携资源不足');
  return {ready: reasons.length === 0 && !!chosen, reasons, conditions, options, option: chosen};
}

// 新连携流程：一张牌被打出后，分别收集手牌中的瞬发技能角色与场上的驻场技能角色。
export function chainCandidates(state) {
  const hand = [];
  const field = [];
  if (state.phase !== 'player' || state.pendingRecall) return {hand, field};
  for (const card of state.hand) {
    if (card.skill?.kind !== 'instant') continue;
    if (chainReady(state, card).ready) hand.push(card);
  }
  for (const card of battleUnits(state)) {
    if (!card || card.skill?.kind !== 'resident') continue;
    if (chainReady(state, card).ready) field.push(card);
  }
  return {hand, field};
}

export function resolvePendingRecall(state, uid) {
  const pending = state.pendingRecall;
  if (!pending) return {ok: false, error: '当前没有待选择的召回'};
  if (!pending.uids.includes(uid)) return {ok: false, error: '该角色不在本次可召回名单中'};
  const card = state.rest.find(item => item.uid === uid);
  if (!card) return {ok: false, error: '该角色已不在休整区'};
  state.pendingRecall = null;
  recallCardToHand(state, card, {source: pending.source || 'chain'});
  refreshAuras(state);
  return {ok: true};
}
export function skipPendingRecall(state) {
  if (!state.pendingRecall) return {ok: false, error: '当前没有待选择的召回'};
  state.pendingRecall = null;
  return {ok: true};
}

// 换牌从休整区所有已经冷却完毕的角色中随机选择。
export function swapCandidates(state, card) {
  if (!card) return [];
  return state.rest.filter(item => (item.cd || 0) === 0);
}

export function triggerChain(state, uid) {
  refreshAuras(state);
  const found = findCard(state, uid);
  if (!found.card) return {ok: false, error: '找不到该角色'};
  const card = found.card;
  const ready = chainReady(state, card);
  if (!ready.ready) return {ok: false, error: ready.reasons[0] || '当前无法发动连携技'};
  const chain = card.chain;
  const option = ready.option || {};
  state.chainPoints -= option.points || 0;
  state.cost -= option.fee || 0;
  for (const [mark, need] of Object.entries(option.marks || {})) state.marks[mark] -= need;
  card.chainCd = chain.cooldown || 0;
  log(state, `${card.name} 发动连携技「${chain.name}」。`);
  emit(state, {type: 'chain', unit: card.uid, name: chain.name});
  // 连携技不是出牌：不触发出牌触发、天赋返费、技力回复与部署触发，
  // 也不改变角色所在区域（除非其文本明确写明召回等效果）。
  // 只有消耗了费用的连携才受「费用返还不得超过消耗」的限制；
  // 零费连携的「获得费用」属于收益，不受返还上限约束。
  applyEffect(state, card, chain.effect, {
    source: 'chain', dealer: card, feeBudget: option.fee ? {remaining: option.fee} : null,
  });
  state.chainCount += 1;
  state.chainUsed.add(card.uid);
  refreshAuras(state);
  checkEnd(state);
  return {ok: true};
}

// ---------------------------------------------------------------------------
// 回合流程
// ---------------------------------------------------------------------------

function tickStatusList(entity) {
  const statuses = entityStatuses(entity);
  for (let i = statuses.length - 1; i >= 0; i -= 1) {
    const status = statuses[i];
    if (!Number.isFinite(status.turns)) continue;
    status.turns -= 1;
    if (status.decay) {
      status.unitAmount = (status.unitAmount ?? status.amount ?? 0) * 0.5;
      status.amount = status.unitAmount * (status.stacks || 1);
    }
    if (status.turns <= 0) statuses.splice(i, 1);
  }
}

function tickCardTimers(state) {
  for (const card of allCards(state)) {
    tickStatusList(card);
    if (!Number.isFinite(card.cd)) card.cd = 0;
    if (card.cd > 0) card.cd -= 1;
    if (card.skillCds && card.carried in card.skillCds) {
      for (const key of Object.keys(card.skillCds)) {
        if (Number.isFinite(card.skillCds[key]) && card.skillCds[key] > 0) card.skillCds[key] -= 1;
      }
      card.skillCd = card.skillCds[card.carried];
    } else if (card.skillCd > 0) {
      card.skillCd -= 1;
    }
    if (card.chainCd > 0) card.chainCd -= 1;
    if (card.skillActive) {
      const active = card.skillActive;
      if (active.script === 'xianlingLoop' && state.hand.length > 8) active.turns += 2;
      active.turns -= 1;
      if (active.turns <= 0) endActiveSkill(state, card, {expired: true});
    }
    for (let i = (card.costMods || []).length - 1; i >= 0; i -= 1) {
      const mod = card.costMods[i];
      if (!Number.isFinite(mod.turns)) continue;
      mod.turns -= 1;
      if (mod.turns <= 0) card.costMods.splice(i, 1);
    }
  }
  for (const enemy of state.enemies) tickStatusList(enemy);
}

function finishTurn(state) {
  tickCardTimers(state);
  returnAutoReturnCards(state);
}

function beginTurn(state) {
  state.turn += 1;
  state.cost = Math.min(MAX_COST, state.cost + 1);
  state.actions = {play: 1, swap: 1};
  state.phase = 'player';
  state.chainPoints = Math.min(CHAIN_POINT_CAP, state.chainPoints + 1);
  state.chainCount = 0;
  state.chainUsed.clear();
  refreshAuras(state);
  log(state, `第 ${state.turn} 回合开始，费用 +1，连携点 +1。`);
  emit(state, {type: 'turn', turn: state.turn});
  xianlingPreciseTurnStart(state);
  // 自动回复型驻场技能：回合开始 +1 技力；受击回复型不加。
  for (const unit of battleUnits(state)) {
    if (unit.skill?.kind !== 'resident' || !unit.spMax) continue;
    if (unit.skill.spMode !== 'auto' && unit.skill.spMode !== 'both') continue;
    const before = unit.sp || 0;
    unit.sp = Math.min(unit.spMax, before + 1);
    if (unit.sp > before) emit(state, {type: 'sp', target: {unit: unit.uid}, amount: unit.sp - before});
  }
  for (const unit of battleUnits(state)) runTalentTriggers(state, unit, 'turnStart', {});
  CHARACTER_RULES.turnStart(state);
  refreshAuras(state);
  checkEnd(state);
}

function xiaogaogaoNetworkAttack(state, unit) {
  const targets = aliveEnemies(state).slice(0, 2);
  for (const target of targets) {
    if (!target || target.hp <= 0) continue;
    const double = state.rng() < .4;
    const damageType = state.rng() < .2 ? '法术' : '物理';
    let hits = 0;
    for (let i = 0; i < (double ? 2 : 1); i += 1) {
      if (target.hp <= 0) break;
      emit(state, {type: 'basic', unit: unit.uid, target: target.uid, name: unit.name});
      damageEnemy(state, target, effectiveAtk(unit), {source: 'basic', dealer: unit, damageType, skipXggCost: true});
      hits += 1;
    }
    if (hits > 0) addCost(state, hits === 2 ? 3 : 1);
  }
  checkEnd(state);
}

// 每名已部署的驻场角色每回合可普攻 1 次；迟滞会降低其攻击速度（用充能体现）。
function playerBasicAttacks(state) {
  for (const unit of [...battleUnits(state)]) {
    if (unit.hp <= 0 || !isResidentCard(unit) || isStandbyCard(unit)) continue;
    unit.attackCharge = (unit.attackCharge || 0) + effectiveSpeed(unit);
    if (unit.attackCharge < 1) continue;
    unit.attackCharge -= 1;
    if (CHARACTER_RULES.basicAttack(state, unit)) {checkEnd(state);if(state.phase==='won')break;continue;}
    if (unit.skillActive?.script === 'xiaogaogaoNetwork') {
      log(state, `${unit.name} 同时攻击 2 个目标。`);
      xiaogaogaoNetworkAttack(state, unit);
      if (state.phase === 'won') break;
      continue;
    }
    const target = aliveEnemies(state)[0];
    if (!target) break;
    log(state, `${unit.name} 进行普攻。`);
    emit(state, {type: 'basic', unit: unit.uid, target: target.uid, name: unit.name});
    damageEnemy(state, target, effectiveAtk(unit), {source: 'basic', dealer: unit, damageType: '物理'});
    checkEnd(state);
    if (state.phase === 'won') break;
  }
}

export function endTurn(state) {
  if (state.phase !== 'player') return {ok: false, error: '当前不是你的行动阶段'};
  if (state.pendingRecall) return {ok: false, error: '请先选择要召回的休整区角色'};
  // 结回合：先结算已部署角色的普攻，再进入敌方行动。
  playerBasicAttacks(state);
  if (state.phase === 'won') return {ok: true};
  state.phase = 'enemy';
  log(state, '敌方行动。');
  emit(state, {type: 'phase', phase: 'enemy'});
  for (const enemy of aliveEnemies(state)) {
    if (state.phase !== 'enemy') break;
    enemyAct(state, enemy);
  }
  checkEnd(state);
  if (state.phase === 'won' || state.phase === 'lost') return {ok: true};
  finishTurn(state);
  const handLimit = state.handLimit ?? HAND_LIMIT;
  if (state.hand.length > handLimit) {
    state.phase = 'overflow';
    state.overflow = true;
    log(state, `手牌超过 ${handLimit} 张，需要弃置 ${state.hand.length - handLimit} 张。`);
    return {ok: true, overflow: true};
  }
  beginTurn(state);
  return {ok: true};
}

export function retreatCard(state, uid) {
  refreshAuras(state);
  if (state.phase !== 'player') return {ok: false, error: '当前不是你的行动阶段'};
  const found = findCard(state, uid);
  if (!found.card) return {ok: false, error: '找不到该角色'};
  if (found.zone !== 'battle') return {ok: false, error: '只有已部署的角色可以撤退'};
  const card = found.card;
  if (card.skillActive) endActiveSkill(state, card, {silent: true});
  const slot = removeDeployment(state, card);
  card.hp = Math.max(1, card.hp);
  card.sp = 0;
  card.attackCharge = 0;
  card.cd = Math.max(0, card.cooldown || 0);
  state.rest.push(card);
  log(state, `${card.name} 主动撤退，进入后备区域（冷却 ${card.cd} 回合）。`);
  emit(state, {type: 'retreat', unit: card.uid, name: card.name, slot});
  refreshAuras(state);
  return {ok: true};
}

// 调试功能：只用于战斗演武场的测试操作。
export function debugAddPlay(state, count = 1) {
  state.actions.play = Math.max(0, (state.actions.play || 0) + Math.max(0, Math.floor(count)));
  log(state, `调试：本回合出牌次数 +${count}。`);
  emit(state, {type: 'debug', action: 'play', amount: count});
  return {ok: true};
}

export function debugAddSwap(state, count = 1) {
  state.actions.swap = Math.max(0, (state.actions.swap || 0) + Math.max(0, Math.floor(count)));
  log(state, `调试：本回合换牌次数 +${count}。`);
  emit(state, {type: 'debug', action: 'swap', amount: count});
  return {ok: true};
}

export function debugAddCost(state, amount = 1) {
  const value = Math.floor(Number(amount));
  if (!Number.isFinite(value) || value === 0) return {ok: false, error: '请输入有效的费用数量'};
  state.cost = Math.max(0, state.cost + value);
  log(state, `调试：费用 ${value > 0 ? '+' : ''}${value}。`);
  emit(state, {type: 'cost', amount: value, debug: true});
  return {ok: true};
}

export function debugRecallRest(state, uid) {
  const index = state.rest.findIndex(card => card.uid === uid);
  if (index < 0) return {ok: false, error: '该角色不在后备区域'};
  const [card] = state.rest.splice(index, 1);
  card.cd = 0;
  state.hand.push(card);
  log(state, `调试：召回 ${card.name} 到手牌区。`);
  emit(state, {type: 'recall', unit: card.uid, name: card.name, source: 'debug'});
  refreshAuras(state);
  return {ok: true};
}

export function debugRecallField(state, uid) {
  const card = battleUnits(state).find(item => item?.uid === uid);
  if (!card) return {ok: false, error: '该角色不在场上'};
  if (card.skillActive) endActiveSkill(state, card, {silent: true});
  const slot = removeDeployment(state, card);
  card.hp = card.maxHp;
  card.sp = 0;
  card.attackCharge = 0;
  card.cd = 0;
  state.hand.push(card);
  log(state, `调试：召回场上角色 ${card.name} 到手牌区。`);
  emit(state, {type: 'recall', unit: card.uid, name: card.name, source: 'debug-field'});
  refreshAuras(state);
  return {ok: true};
}

export function debugSetSkill(state, uid, index) {
  return setCarriedSkill(state, uid, index, {force: true});
}

export function finishOverflow(state, uids = []) {
  if (state.phase !== 'overflow') return {ok: false, error: '当前不需要处理手牌超限'};
  const cards = state.hand.filter(card => uids.includes(card.uid));
  const handLimit = state.handLimit ?? HAND_LIMIT;
  if (state.hand.length - cards.length > handLimit) {
    return {ok: false, error: `还需要弃置 ${state.hand.length - cards.length - handLimit} 张`};
  }
  for (const card of cards) {
    state.hand.splice(state.hand.indexOf(card), 1);
    card.cd = Math.ceil(Math.max(0, card.cooldown || 0) * 1.5);
    state.rest.push(card);
    log(state, `超限弃置 ${card.name}，冷却 ${card.cd} 回合。`);
    runTalentTriggers(state,card,'discard',{overflow:true});
    CHARACTER_RULES.handOperation(state,'discard',card);
  }
  state.overflow = false;
  refreshAuras(state);
  beginTurn(state);
  return {ok: true};
}

// ---------------------------------------------------------------------------
// 蔓迪专属技能效果（数据中以 effect.type = 'script' 引用）
// ---------------------------------------------------------------------------

function mandyEmergency(state, card) {
  // 手牌区所有驻场型干员：防御 +5%（可叠 3 次）、法抗 +4（可叠 3 次）。
  const buffed = state.hand.filter(item => item.skill?.kind === 'resident');
  for (const target of buffed) {
    addStatStatus(target, {
      key: 'mandy-emergency-def', name: '应急批改·防御 +5%', stat: 'def', mode: 'pct',
      unitAmount: 0.05, maxStacks: 3, source: 'skill',
    });
    addStatStatus(target, {
      key: 'mandy-emergency-res', name: '应急批改·法抗 +4', stat: 'res', mode: 'flat',
      unitAmount: 4, maxStacks: 3, source: 'skill',
    });
  }
  if (buffed.length) emit(state, {type: 'handBuff', targets: buffed.map(item => item.uid), label: '应急批改：手牌驻场角色防御/法抗提升'});
  // 费用最高的一名瞬发型角色：下一次部署不消耗费用。
  const instants = state.hand.filter(item => item.skill?.kind === 'instant');
  const highest = extremeByCost(instants, state, 'max');
  if (highest) {
    highest.deployEffects = [...(highest.deployEffects || []), {kind: 'freeDeploy', id: 'emergency-free'}];
    log(state, `${highest.name} 获得效果：下一次部署不消耗费用。`);
    emit(state, {type: 'handBuff', targets: [highest.uid], label: '应急批改：' + highest.name + ' 下一次部署免费'});
  }
  mandySpecialEffect(state, '应急批改');
}

function mandyParallel(state, card) {
  // 手牌区所有瞬发型干员攻击 +12%（不可叠加）。
  const buffed = state.hand.filter(item => item.skill?.kind === 'instant');
  for (const target of buffed) {
    addStatStatus(target, {
      key: 'mandy-parallel-atk', name: '平行五度·攻击 +12%', stat: 'atk', mode: 'pct',
      unitAmount: 0.12, maxStacks: 1, source: 'skill',
    });
  }
  if (buffed.length) emit(state, {type: 'handBuff', targets: buffed.map(item => item.uid), label: '平行五度：手牌瞬发角色攻击 +12%'});
  const instants = state.hand.filter(item => item.skill?.kind === 'instant');
  const lowest = extremeByCost(instants, state, 'min');
  if (lowest) {
    lowest.deployEffects = [...(lowest.deployEffects || []), {
      kind: 'parallel', id: 'parallel', times: 3, scale: 1.3, copyStatuses: 3,
    }];
    log(state, `${lowest.name} 获得效果：部署后回到手牌区，蔓迪发动 3 次协同攻击。`);
    emit(state, {type: 'handBuff', targets: [lowest.uid], label: '平行五度：' + lowest.name + ' 部署后回手 + 协同攻击'});
  }
  mandySpecialEffect(state, '平行五度');
}

function mandyVoice(state, card) {
  // 主动：获得 2 点费用，自身费用变为 6。
  addCost(state, 2);
  card.costMods = card.costMods || [];
  card.costMods.push({id: 'voice-cost', set: 6, source: 'skill'});
  // 第一次部署后立刻回到手牌区。
  if (!(card.deployEffects || []).some(effect => effect.kind === 'bounce')) {
    card.deployEffects = [...(card.deployEffects || []), {kind: 'bounce', id: 'voice-bounce'}];
  }
  // 获得一次不消耗出牌次数的特殊部署（只能部署蔓迪）。
  state.specialDeploys = [...(state.specialDeploys || []), card.uid];
  log(state, '蔓迪获得一次不消耗出牌次数的特殊部署。');
  // 手牌区：攻击/防御/法抗大于自身的角色分别获得对应强化（持续 2，逐回合衰减）。
  const mandyAtk = effectiveAtk(card);
  const mandyDef = effectiveDef(card);
  const mandyRes = effectiveRes(card);
  const buffed = [];
  for (const target of state.hand) {
    if (target === card) continue;
    let affected = false;
    if (effectiveAtk(target) > mandyAtk) {
      addStatStatus(target, {key: 'mandy-voice-atk', name: '声部法则·攻击 +50%', stat: 'atk', mode: 'pct', unitAmount: 0.5, maxStacks: 1, turns: 2, decay: true, source: 'skill'});
      affected = true;
    }
    if (effectiveDef(target) > mandyDef) {
      addStatStatus(target, {key: 'mandy-voice-def', name: '声部法则·防御 +50%', stat: 'def', mode: 'pct', unitAmount: 0.5, maxStacks: 1, turns: 2, decay: true, source: 'skill'});
      affected = true;
    }
    if (effectiveRes(target) > mandyRes) {
      addStatStatus(target, {key: 'mandy-voice-res', name: '声部法则·法抗 +5', stat: 'res', mode: 'flat', unitAmount: 5, maxStacks: 1, turns: 2, decay: true, source: 'skill'});
      affected = true;
    }
    if (affected) {
      buffed.push(target);
      target.deployEffects = [...(target.deployEffects || []), {kind: 'costGainHalf', id: 'voice-half', source: 'skill'}];
    }
  }
  if (buffed.length) emit(state, {type: 'handBuff', targets: buffed.map(item => item.uid), label: '声部法则：手牌角色属性提升 + 部署回费'});
  mandySpecialEffect(state, '声部法则');
}

function mandyChain(state, card) {
  // 手牌区域内攻击力最高、防御力最高、生命值最高的角色：部署费用 -1（3 回合，可叠加）。
  const hand = state.hand;
  const pickMax = (getter) => {
    let best = null;
    for (const target of hand) {
      if (!best || getter(target) > getter(best)) best = target;
    }
    return best;
  };
  const targets = [
    pickMax(target => effectiveAtk(target)),
    pickMax(target => effectiveDef(target)),
    pickMax(target => target.maxHp),
  ].filter(Boolean);
  const unique = [...new Set(targets)];
  for (const target of unique) {
    target.costMods = target.costMods || [];
    target.costMods.push({id: 'mandy-chain', amount: -1, turns: 3, source: 'skill'});
  }
  for (const target of unique) {
    log(state, `「配器辨识」：${target.name} 部署费用 -1（3 回合）。`);
    emit(state, {type: 'costMod', unit: target.uid, amount: -1});
  }
  mandySpecialEffect(state, '配器辨识');
}

function xianlingEnumeration(state, card) {
  recallReady(state, 1, {source: 'skill'});
  const source = activeSkillSource(card);
  entityStatuses(card).push(
    {key: 'xianling-enum-dodge', name: '枚举法·双闪避', flag: 'dodge', dodgeType: 'all', ratio: .2, turns: null, kind: 'buff', source},
    {key: 'xianling-enum-conceal', name: '枚举法·不易成为目标', flag: 'targetDown', turns: null, kind: 'buff', source},
  );
  log(state, `${card.name} 获得 20% 物理与法术闪避，且不易成为敌人目标。`);
  emit(state, {type: 'buff', target: {unit: card.uid}, name: '枚举法·双闪避'});
}
function xianlingLoop(state, card) {
  CHARACTER_RULES.setMaxHpModifier(card, 'xianling-loop', {pct:2.5});
  const source = activeSkillSource(card);
  addStatStatus(card, {
    key: 'xianling-loop-def', name: '循环遍历·防御 +100%', stat: 'def', mode: 'pct',
    unitAmount: 1, maxStacks: 1, turns: null, source,
  });
  entityStatuses(card).push(
    {key: 'xianling-loop-dodge', name: '循环遍历·物理闪避', flag: 'dodge', dodgeType: '物理', ratio: .8, turns: null, kind: 'buff', source},
    {key: 'xianling-loop-target', name: '循环遍历·吸引攻击', flag: 'targetUp', turns: null, kind: 'buff', source},
    {key: 'xianling-loop-counter', name: '循环遍历·反击', flag: 'counter', ratio: 1.1, turns: null, kind: 'buff', source},
  );
  card.hpLossTracked = 0;
  card.hpLossMax = card.maxHp;
  state.handLimit = 10;
  log(state, `${card.name} 生命上限提升至 ${card.maxHp}，防御 +100%，获得 80% 物理闪避与反击。`);
  emit(state, {type: 'buff', target: {unit: card.uid}, name: '循环遍历'});
}
function applyXianlingSourceDebuff(state, card) {
  if (!card || !entityStatuses(card).some(status => status.flag === 'xianlingSource')) return;
  const target = aliveEnemies(state)[0];
  if (!target) return;
  entityStatuses(target).push(
    {name: '源码分析·物理脆弱', flag: 'vulnerable', ratio: .1, damageType: '物理', turns: 2, kind: 'debuff', source: 'skill'},
    {name: '源码分析·法抗 -5', stat: 'res', mode: 'flat', amount: -5, turns: 2, kind: 'debuff', source: 'skill'},
  );
  log(state, `${card.name} 的「源码分析」使 ${target.name} 获得 10% 物理脆弱与法抗 -5。`);
  emit(state, {type: 'debuff', target: {enemy: target.uid}, name: '源码分析'});
}
function xianlingSource(state, card) {
  state.xianlingAllTalent = true;
  card.xianlingAutoReturn = true;
  state.xianlingSourceMarking = true;
  try {
    recallReady(state, 2, {source: 'skill'});
    recallWithCooldown(state, 2);
    const extra = Math.min(2, Math.floor(aliveEnemies(state).length / 3));
    recallReady(state, extra, {source: 'skill'});
  } finally {
    state.xianlingSourceMarking = false;
  }
  log(state, `${card.name} 发动「源码分析」，天赋二的对象变为所有角色。`);
  emit(state, {type: 'buff', target: {unit: card.uid}, name: '源码分析'});
}
function xianlingChain(state, card) {
  if (state.hand.length < 3) {
    recallReady(state, 2, {source: 'chain'});
  } else {
    const ready = state.rest.filter(entry => (entry.cd || 0) === 0);
    if (ready.length) state.pendingRecall = {kind: 'xianlingChain', source: 'chain', uids: ready.map(entry => entry.uid)};
  }
  if (card.skill?.kind === 'resident' && card.spMax > 0) {
    card.sp = Math.min(card.spMax, (card.sp || 0) + 1);
    log(state, `${card.name} 携带驻场技能，技力 +1。`);
    emit(state, {type: 'sp', target: {unit: card.uid}, amount: 1});
  }
}
function xiaogaogaoBurst(state, card) {
  const hit = (scale, damageType) => {
    const target = aliveEnemies(state)[0];
    if (!target) return;
    damageEnemy(state, target, Math.round(effectiveAtk(card) * scale), {
      source: 'skill', dealer: card, damageType, dealerActive: true,
    });
  };
  for (let i = 0; i < 3; i += 1) hit(.23, '物理');
  hit(.06, '法术');
  log(state, `${card.name} 发动「方块爆破」。`);
  emit(state, {type: 'skill', unit: card.uid, name: '方块爆破', active: true, kind: 'instant'});
}
function xiaogaogaoNetwork(state, card) {
  addStatStatus(card, {
    key: 'xgg-network-atk', name: '网络连锁·攻击 +45%', stat: 'atk', mode: 'pct',
    unitAmount: .45, maxStacks: 1, turns: null, source: activeSkillSource(card),
  });
  log(state, `${card.name} 进入「网络连锁」：可同时攻击 2 个目标。`);
  emit(state, {type: 'buff', target: {unit: card.uid}, name: '网络连锁·攻击 +45%'});
}
function xiaogaogaoChain(state, card) {
  const gain = 2 + (state.rng() < .5 ? 1 : 0);
  addCost(state, gain);
  log(state, `${card.name} 的「服务器宣传」获得 ${gain} 点费用。`);
}

const CHARACTER_RULES = createCharacterRules({allCards,battleUnits,aliveEnemies,effectiveAtk,effectiveDef,entityStatuses,
  addStatStatus,removeStatusesBySource,addCost,damageEnemy,damageUnit,healUnit,activateSkill,runTalentTriggers,emit,log});
const MANDY_SCRIPTS = {
  ...CHARACTER_RULES.scripts,
  mandyEmergency,
  mandyParallel,
  mandyVoice,
  mandyChain,
  xianlingEnumeration,
  xianlingLoop,
  xianlingSource,
  xianlingChain,
  xiaogaogaoBurst,
  xiaogaogaoNetwork,
  xiaogaogaoChain,
};
