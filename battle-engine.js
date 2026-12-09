import {ENEMIES} from './battle-data.js';

const MAX_COST = 10;
const HAND_LIMIT = 7;
const BATTLE_SLOTS = 4;

const alive = list => list.filter(item => item && item.hp > 0);

function log(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.shift();
}

function emit(state, event) {
  state.events.push(event);
}

function pick(list, rng) {
  if (!list.length) return null;
  return list[Math.floor(rng() * list.length)];
}

export function battleUnits(state) {
  return state.battle.filter(Boolean);
}

export function aliveEnemies(state) {
  return state.enemies.filter(enemy => enemy.hp > 0);
}

export function tauntTarget(state) {
  const tanks = battleUnits(state).filter(unit => unit.cls === '重装' && unit.hp > 0);
  if (tanks.length) return {unit: pick(tanks, state.rng)};
  if (state.protection.hp > 0) return {protection: true};
  const others = battleUnits(state).filter(unit => unit.hp > 0);
  const unit = pick(others, state.rng);
  return unit ? {unit} : null;
}

function targetKey(target) {
  if (!target) return null;
  if (target.protection) return {protection: true};
  return {unit: target.unit.uid};
}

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

function damageEnemy(state, enemy, amount) {
  if (!enemy || enemy.hp <= 0) return;
  enemy.hp = Math.max(0, enemy.hp - amount);
  log(state, `对 ${enemy.name} 造成 ${amount} 点伤害。`);
  emit(state, {type: 'hit', target: {enemy: enemy.uid}, amount});
  if (enemy.hp === 0) {
    log(state, `${enemy.name} 被击败。`);
    emit(state, {type: 'enemyDown', enemy: enemy.uid});
  }
}

function defeatUnit(state, unit) {
  const slot = state.battle.indexOf(unit);
  if (slot >= 0) state.battle[slot] = null;
  unit.hp = 0;
  unit.sp = 0;
  unit.cd = Math.max(0, unit.cooldown);
  state.rest.push(unit);
  log(state, `${unit.name} 被击倒，冷却 ${unit.cd} 回合。`);
  emit(state, {type: 'defeat', unit: unit.uid});
}

function damageUnit(state, unit, amount) {
  unit.hp -= amount;
  log(state, `${unit.name} 受到 ${amount} 点伤害。`);
  emit(state, {type: 'hit', target: {unit: unit.uid}, amount});
  if (unit.hp <= 0) {
    defeatUnit(state, unit);
    return;
  }
  if (unit.spMax > 0) {
    unit.sp = Math.min(unit.spMax, unit.sp + 1);
    fireAuto(state, unit);
  }
}

function healUnit(state, unit, amount) {
  const before = unit.hp;
  unit.hp = Math.min(unit.maxHp, unit.hp + amount);
  const healed = unit.hp - before;
  if (healed > 0) {
    log(state, `${unit.name} 回复 ${healed} 点。`);
    emit(state, {type: 'heal', target: {unit: unit.uid}, amount: healed});
  }
}

function damageProtection(state, amount) {
  state.protection.hp = Math.max(0, state.protection.hp - amount);
  log(state, `保护目标受到 ${amount} 点伤害。`);
  emit(state, {type: 'hit', target: {protection: true}, amount});
}

function healProtection(state, amount) {
  const before = state.protection.hp;
  state.protection.hp = Math.min(state.protection.maxHp, state.protection.hp + amount);
  const healed = state.protection.hp - before;
  if (healed > 0) {
    log(state, `保护目标回复 ${healed} 点。`);
    emit(state, {type: 'heal', target: {protection: true}, amount: healed});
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
}

function recallFromRest(state) {
  const ready = state.rest.filter(card => (card.cd || 0) === 0);
  const card = pick(ready, state.rng);
  if (!card) {
    log(state, '休整区没有可召回的角色。');
    return;
  }
  state.rest.splice(state.rest.indexOf(card), 1);
  state.hand.push(card);
  log(state, `召回 ${card.name} 到手牌。`);
  emit(state, {type: 'recall', unit: card.uid});
}

function healLowest(state, amount) {
  const candidates = [];
  if (state.protection.hp > 0) candidates.push({protection: true, ratio: state.protection.hp / state.protection.maxHp});
  for (const unit of battleUnits(state)) candidates.push({unit, ratio: unit.hp / unit.maxHp});
  if (!candidates.length) return;
  candidates.sort((a, b) => a.ratio - b.ratio);
  const target = candidates[0];
  if (target.protection) healProtection(state, amount);
  else healUnit(state, target.unit, amount);
}

function applyEffect(state, card, effect) {
  if (!effect) return;
  switch (effect.type) {
    case 'cost':
      state.cost = Math.min(MAX_COST, state.cost + effect.amount);
      log(state, `费用 +${effect.amount}。`);
      emit(state, {type: 'cost', amount: effect.amount});
      if (effect.buff) card.atk += effect.buff;
      break;
    case 'damage': {
      const enemy = aliveEnemies(state)[0];
      if (enemy) damageEnemy(state, enemy, effect.amount);
      break;
    }
    case 'guard':
      if (effect.self) healUnit(state, card, effect.self);
      if (effect.protection) healProtection(state, effect.protection);
      break;
    case 'heal':
      healLowest(state, effect.amount);
      if (effect.cd) reduceCooldowns(state, effect.cd);
      break;
    case 'recall':
      recallFromRest(state);
      break;
    default:
      break;
  }
}

function fireAuto(state, card) {
  if (!card.spMax || card.skill?.kind !== 'auto') return;
  if (card.sp < card.spMax) return;
  card.sp = 0;
  log(state, `${card.name} 发动 ${card.skill.name}。`);
  emit(state, {type: 'auto', unit: card.uid, name: card.skill.name});
  applyEffect(state, card, card.skill.effect);
}

function enemyAttack(state, enemy) {
  if (enemy.aoe) {
    log(state, `${enemy.name} 发动群体攻击。`);
    const targets = battleUnits(state).map(unit => ({unit}));
    emit(state, {type: 'enemyAttack', enemy: enemy.uid, style: 'aoe', targets: [...targets.map(targetKey), {protection: true}]});
    for (const unit of battleUnits(state)) {
      if (unit.hp > 0) damageUnit(state, unit, Math.round(enemy.atk * .6));
    }
    damageProtection(state, Math.round(enemy.atk * .5));
    return;
  }
  if (enemy.multi) {
    for (let i = 0; i < enemy.multi; i++) {
      if (state.phase === 'lost') return;
      const target = tauntTarget(state);
      if (!target) return;
      log(state, `${enemy.name} 发动多段攻击。`);
      emit(state, {type: 'enemyAttack', enemy: enemy.uid, style: 'multi', targets: [targetKey(target)]});
      if (target.protection) damageProtection(state, Math.round(enemy.atk * .6));
      else damageUnit(state, target.unit, Math.round(enemy.atk * .6));
    }
    return;
  }
  const target = tauntTarget(state);
  if (!target) return;
  log(state, `${enemy.name} 发动单体攻击。`);
  emit(state, {type: 'enemyAttack', enemy: enemy.uid, style: 'single', targets: [targetKey(target)]});
  if (target.protection) damageProtection(state, enemy.atk);
  else damageUnit(state, target.unit, enemy.atk);
}

export function createBattle(deck, {enemies = ENEMIES, protectionHp = 140, startCost = 3, rng = Math.random} = {}) {
  const cards = deck.map((profile, index) => ({
    ...profile,
    uid: `card-${index}`,
    hp: profile.maxHp,
    maxHp: profile.maxHp,
    sp: 0,
    cd: 0,
  }));
  return {
    turn: 1,
    cost: startCost,
    phase: 'player',
    actions: {play: true, swap: true},
    hand: cards.slice(0, HAND_LIMIT),
    rest: cards.slice(HAND_LIMIT),
    battle: Array.from({length: BATTLE_SLOTS}, () => null),
    protection: {hp: protectionHp, maxHp: protectionHp},
    enemies: enemies.map((enemy, index) => ({...enemy, uid: `enemy-${index}`, hp: enemy.maxHp})),
    log: ['战斗开始。把 7 张手牌打出，守住保护目标。'],
    events: [],
    overflow: false,
    rng,
  };
}

export function playCard(state, uid, slot = 0) {
  if (state.phase !== 'player') return {ok: false, error: '当前不是你的行动阶段'};
  if (!state.actions.play) return {ok: false, error: '本回合的出牌机会已经用完'};
  const index = state.hand.findIndex(card => card.uid === uid);
  if (index < 0) return {ok: false, error: '这张牌不在手牌区'};
  const card = state.hand[index];
  if (state.cost < card.cost) return {ok: false, error: '费用不足'};
  if (card.type === '驻场') {
    if (slot < 0 || slot >= BATTLE_SLOTS) return {ok: false, error: '部署位置无效'};
    if (state.battle[slot]) return {ok: false, error: '该位置已经被占用'};
  }
  state.cost -= card.cost;
  state.hand.splice(index, 1);
  state.actions.play = false;
  emit(state, {type: 'play', card: card.uid, name: card.name, slot, kind: card.type});
  if (card.type === '驻场') {
    card.hp = card.maxHp;
    card.sp = 0;
    state.battle[slot] = card;
    log(state, `${card.name} 进入战斗区（第 ${slot + 1} 格）。`);
    if (card.skill?.kind === 'play') {
      log(state, `${card.name} 发动 ${card.skill.name}。`);
      emit(state, {type: 'skill', unit: card.uid, name: card.skill.name});
      applyEffect(state, card, card.skill.effect);
    }
    if (card.hp <= 0) defeatUnit(state, card);
  } else {
    log(state, `${card.name} 打出并立即结算。`);
    if (card.skill?.kind === 'play') {
      log(state, `${card.name} 发动 ${card.skill.name}。`);
      emit(state, {type: 'skill', unit: card.uid, name: card.skill.name});
      applyEffect(state, card, card.skill.effect);
    }
    card.cd = 0;
    state.rest.push(card);
  }
  checkEnd(state);
  return {ok: true};
}

export function swapCard(state, uid) {
  if (state.phase !== 'player') return {ok: false, error: '当前不是你的行动阶段'};
  if (!state.actions.swap) return {ok: false, error: '本回合的换牌机会已经用完'};
  const index = state.hand.findIndex(card => card.uid === uid);
  if (index < 0) return {ok: false, error: '这张牌不在手牌区'};
  const card = state.hand[index];
  const candidates = state.rest.filter(item => item.cls === card.cls && (item.cd || 0) === 0);
  if (!candidates.length) return {ok: false, error: '休整区没有可换的同职业角色'};
  state.hand.splice(index, 1);
  card.cd = 0;
  state.rest.push(card);
  const incoming = pick(candidates, state.rng);
  state.rest.splice(state.rest.indexOf(incoming), 1);
  state.hand.push(incoming);
  state.actions.swap = false;
  log(state, `弃置 ${card.name}，从休整区换入 ${incoming.name}。`);
  return {ok: true};
}

export function discardCards(state, uids = []) {
  if (state.phase !== 'player') return {ok: false, error: '当前不是你的行动阶段'};
  const cards = state.hand.filter(card => uids.includes(card.uid));
  if (!cards.length) return {ok: false, error: '没有选择要弃置的牌'};
  for (const card of cards) {
    state.hand.splice(state.hand.indexOf(card), 1);
    card.cd = 0;
    state.rest.push(card);
    log(state, `弃置 ${card.name} 进入休整区。`);
  }
  return {ok: true};
}

function finishTurn(state) {
  reduceCooldowns(state, 1);
}

function beginTurn(state) {
  state.turn += 1;
  state.cost = Math.min(MAX_COST, state.cost + 1);
  state.actions = {play: true, swap: true};
  state.phase = 'player';
  log(state, `第 ${state.turn} 回合开始，费用 +1。`);
  emit(state, {type: 'turn', turn: state.turn});
  for (const unit of battleUnits(state)) {
    if (unit.spMax > 0) {
      unit.sp = Math.min(unit.spMax, unit.sp + 1);
      fireAuto(state, unit);
    }
  }
  checkEnd(state);
}

export function endTurn(state) {
  if (state.phase !== 'player') return {ok: false, error: '当前不是你的行动阶段'};
  state.phase = 'enemy';
  log(state, '敌方行动。');
  emit(state, {type: 'phase', phase: 'enemy'});
  for (const enemy of aliveEnemies(state)) {
    if (state.phase === 'lost') break;
    enemyAttack(state, enemy);
    checkEnd(state);
    if (state.phase !== 'enemy' && state.phase !== 'player') break;
  }
  checkEnd(state);
  if (state.phase === 'won' || state.phase === 'lost') return {ok: true};
  finishTurn(state);
  if (state.hand.length > HAND_LIMIT) {
    state.phase = 'overflow';
    state.overflow = true;
    log(state, `手牌超过 ${HAND_LIMIT} 张，需要弃置 ${state.hand.length - HAND_LIMIT} 张。`);
    return {ok: true, overflow: true};
  }
  beginTurn(state);
  return {ok: true};
}

export function finishOverflow(state, uids = []) {
  if (state.phase !== 'overflow') return {ok: false, error: '当前不需要处理手牌超限'};
  const cards = state.hand.filter(card => uids.includes(card.uid));
  if (state.hand.length - cards.length > HAND_LIMIT) {
    return {ok: false, error: `还需要弃置 ${state.hand.length - cards.length - HAND_LIMIT} 张`};
  }
  for (const card of cards) {
    state.hand.splice(state.hand.indexOf(card), 1);
    card.cd = Math.ceil(Math.max(0, card.cooldown) * 1.5);
    state.rest.push(card);
    log(state, `超限弃置 ${card.name}，冷却 ${card.cd} 回合。`);
  }
  state.overflow = false;
  beginTurn(state);
  return {ok: true};
}

export {MAX_COST, HAND_LIMIT, BATTLE_SLOTS};
