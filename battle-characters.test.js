import test from 'node:test';
import assert from 'node:assert/strict';
import {battleRoster} from './gacha.js';
import {buildProfile, buildDeck} from './battle-data.js';
import {
  createBattle, playCard, endTurn, retreatCard, discardCards, swapCard, activateSkill, closeActiveSkill,
  triggerChain, chainCandidates, resolvePendingRecall, skillReady, entityStatuses, effectiveAtk,
  swapCandidates, HAND_LIMIT,
} from './battle-engine.js';

const def = name => {
  const index = battleRoster.findIndex(item => item.name === name);
  return buildProfile(battleRoster[index], index, {});
};
const enemy = (over = {}) => ({
  name: '木桩', maxHp: 100000, def: 0, res: 0, atk: 0,
  attacks: [{style: 'single', target: 'taunt', mult: 1, damageType: '物理'}], ...over,
});
const filler = names => names.map(def);
const deckWith = (card, restNames = []) => [card, ...filler(restNames)];
const setSkill = (profile, index) => {
  profile.skill = profile.skills[index];
  profile.carried = index;
  return profile;
};

test('模板角色没有技能与天赋，但可以部署到场上进行基础攻击', () => {
  const template = def('执旗手');
  assert.equal(template.basic, true);
  assert.equal(template.skills.length, 0);
  assert.equal(template.talents.length, 0);
  assert.equal(template.chain, null);
  const state = createBattle([template, ...filler(['术士','近卫','守护者','护佑者','调度者','情报官','炼金师'])], {enemies: [enemy()], startCost: 1});
  const card = state.hand[0];
  assert.equal(playCard(state, card.uid, 0).ok, true);
  assert.equal(state.battle[0].uid, card.uid);
  assert.equal(state.battle[0].spMax, 0);
  endTurn(state);
  assert.ok(state.enemies[0].hp < enemy().maxHp);
});

test('角色回到后备区的所有途径都会获得再部署冷却，并在回合结束时递减', () => {
  const resident = def('执旗手');
  const instant = setSkill(def('小高高'), 0);
  const state = createBattle([resident, instant, ...filler(['术士','近卫','守护者','护佑者','调度者','情报官','炼金师','铁卫','削弱者','吟游者','执旗手','策士','指挥员','冲锋手'])], {enemies: [enemy()]});
  const r = state.hand[0];
  playCard(state, r.uid, 0);
  retreatCard(state, r.uid);
  assert.equal(r.cd, r.cooldown);
  const state2 = createBattle([instant, ...filler(['术士','近卫','守护者','护佑者','调度者','情报官','炼金师'])], {enemies: [enemy()], startCost: 2});
  const i = state2.hand[0];
  playCard(state2, i.uid, 0);
  assert.equal(i.cd, i.cooldown);
  assert.equal(state2.rest.includes(i), true);
  const discardState = createBattle(filler(['执旗手','术士','近卫','守护者','护佑者','调度者','情报官','炼金师']), {enemies: [enemy()]});
  const d = discardState.hand[0];
  discardCards(discardState, [d.uid]);
  assert.equal(d.cd, d.cooldown);
});

test('小高高：方块爆破四次伤害、游戏热情回费与护盾叠加', () => {
  const xgg = setSkill(def('小高高'), 0);
  const state = createBattle([xgg, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者'])], {enemies: [enemy()], startCost: 2});
  const card = state.hand[0];
  assert.equal(playCard(state, card.uid, 0).ok, true);
  assert.equal(state.enemies[0].hp, 100000 - Math.round(700 * .23) * 3 - Math.round(700 * .06));
  assert.equal(state.cost, 4, '四次伤害各回 1 点费用');
  const shields = entityStatuses(card).filter(status => status.flag === 'shield');
  assert.equal(shields.length, 3, '护盾最多叠加 3 层');
  assert.equal(state.rest.includes(card), true);
  assert.equal(card.cd, card.cooldown);
});

test('小高高：网络连锁提供双目标攻击、双倍攻击回费与自动结束', () => {
  const xgg = setSkill(def('小高高'), 1);
  const state = createBattle([xgg, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者'])], {
    enemies: [enemy(), enemy({name: '木桩二'})], startCost: 2, rng: () => 0,
  });
  const card = state.hand[0];
  playCard(state, card.uid, 0);
  card.sp = card.spMax;
  assert.equal(activateSkill(state, card.uid).ok, true);
  assert.equal(Math.round(effectiveAtk(card)), Math.round(700 * 1.45));
  endTurn(state);
  assert.ok(state.enemies[0].hp < 100000 && state.enemies[1].hp < 100000, '同时攻击两个目标');
  assert.equal(state.cost, 7, '双目标各触发一次双倍伤害，各获得 3 费；回合开始再 +1');
  endTurn(state); endTurn(state);
  assert.equal(card.skillActive, null);
  assert.equal(Math.round(effectiveAtk(card)), 700);
});

test('闲凌：数值、职业分支与专属技能组符合重做设定', () => {
  const xianling = def('闲凌');
  assert.equal(xianling.cls, '特种');
  assert.equal(xianling.branch, '调度者');
  assert.equal(xianling.faction, '星校教师组');
  assert.equal(xianling.cost, 7);
  assert.equal(xianling.maxHp, 850);
  assert.equal(xianling.atk, 430);
  assert.equal(xianling.def, 100);
  assert.equal(xianling.res, 0);
  assert.deepEqual(xianling.skills.map(skill => skill.name), ['枚举法', '循环遍历', '源码分析']);
  assert.deepEqual(xianling.talents.map(talent => talent.name), ['精确计算', '系统开发']);
  assert.equal(xianling.chain.name, '引用');
});

test('闲凌：枚举法召回可召回角色并获得闪避与隐蔽，持续 2 回合', () => {
  const xianling = def('闲凌');
  const state = createBattle([xianling, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者'])], {enemies: [enemy()], startCost: 7});
  const card = state.hand[0];
  playCard(state, card.uid, 0);
  card.sp = card.spMax;
  assert.equal(activateSkill(state, card.uid).ok, true);
  assert.equal(state.hand.some(unit => unit.name === '术战者'), true);
  const statuses = entityStatuses(card);
  assert.ok(statuses.some(status => status.flag === 'dodge' && status.ratio === .2));
  assert.ok(statuses.some(status => status.flag === 'targetDown'));
  assert.equal(card.skillActive.turns, 2);
  endTurn(state); endTurn(state);
  assert.equal(card.skillActive, null);
  assert.equal(entityStatuses(card).some(status => status.flag === 'dodge'), false);
});

test('闲凌：循环遍历改变生命/防御/闪避/仇恨，可手动关闭并恢复', () => {
  const xianling = setSkill(def('闲凌'), 1);
  const state = createBattle([xianling, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者'])], {enemies: [enemy()], startCost: 7});
  const card = state.hand[0];
  playCard(state, card.uid, 0);
  card.sp = card.spMax;
  assert.equal(activateSkill(state, card.uid).ok, true);
  assert.equal(card.maxHp, Math.round(850 * 3.5));
  assert.equal(state.handLimit, 10);
  assert.ok(entityStatuses(card).some(status => status.flag === 'targetUp'));
  assert.ok(entityStatuses(card).some(status => status.flag === 'dodge' && status.ratio === .8));
  assert.ok(entityStatuses(card).some(status => status.flag === 'counter'));
  assert.equal(closeActiveSkill(state, card.uid).ok, true);
  assert.equal(card.maxHp, 850);
  assert.equal(state.handLimit, HAND_LIMIT);
  assert.equal(entityStatuses(card).some(status => status.flag === 'targetUp'), false);
});

test('闲凌：循环遍历受到攻击时反击，并按失去 40% 生命上限召回角色', () => {
  const xianling = setSkill(def('闲凌'), 1);
  const state = createBattle([xianling, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者'])], {
    enemies: [enemy({atk: 2000})], startCost: 7, rng: () => .99,
  });
  const card = state.hand[0];
  playCard(state, card.uid, 0);
  card.sp = card.spMax;
  activateSkill(state, card.uid);
  const beforeHand = state.hand.length;
  const beforeEnemyHp = state.enemies[0].hp;
  endTurn(state);
  assert.ok(state.enemies[0].hp < beforeEnemyHp, '受到攻击后反击');
  assert.ok(state.hand.length > beforeHand, '失去 40% 生命上限后召回');
  assert.ok(card.hp < card.maxHp);
});

test('闲凌：源码分析切换天赋目标、标记被召回角色并设置冷却结束回手', () => {
  const xianling = setSkill(def('闲凌'), 2);
  const mandy = def('蔓迪');
  const state = createBattle([xianling, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者']), mandy], {
    enemies: [enemy()], startCost: 7, rng: () => 0,
  });
  const card = state.hand[0];
  assert.equal(playCard(state, card.uid, 0).ok, true);
  assert.equal(state.xianlingAllTalent, true);
  assert.equal(card.xianlingAutoReturn, true);
  assert.ok(state.hand.some(unit => unit.name === '蔓迪'));
  const recalled = state.hand.find(unit => unit.name === '蔓迪');
  assert.ok(entityStatuses(recalled).some(status => status.flag === 'xianlingSource'));
  assert.ok(entityStatuses(recalled).some(status => status.key === 'xianling-system-atk'));
});

test('闲凌：精确计算在第 3 回合召回并赋予部署时 50% 再召回效果', () => {
  const xianling = def('闲凌');
  const state = createBattle([xianling, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者','守护者','铁卫','护佑者','削弱者','吟游者','调度者'])], {
    enemies: [enemy()], startCost: 3, rng: () => .1,
  });
  endTurn(state);
  endTurn(state);
  assert.equal(state.turn, 3);
  const recalled = state.hand.find(unit => (unit.deployEffects || []).some(effect => effect.kind === 'xianlingPrecise'));
  assert.ok(recalled);
  state.cost = 20;
  state.actions.play = 10;
  const beforeHand = state.hand.length;
  const beforeRest = state.rest.length;
  assert.equal(playCard(state, recalled.uid, 0).ok, true);
  assert.equal(state.hand.length, beforeHand - 1 + 1, '部署时再次召回一名角色');
  assert.equal(state.rest.length, beforeRest - 1, '再召回使后备区减少一名');
  assert.equal((recalled.deployEffects || []).some(effect => effect.kind === 'xianlingPrecise'), false);
});

test('闲凌：引用连携在手牌 ≥3 时进入主动召回选择，并消耗对应标记', () => {
  const xianling = def('闲凌');
  const state = createBattle([xianling, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者'])], {enemies: [enemy()], startCost: 7});
  state.marks['迅捷'] = 1;
  const card = state.hand[0];
  assert.equal(triggerChain(state, card.uid).ok, true);
  assert.equal(state.pendingRecall.kind, 'xianlingChain');
  assert.equal(state.chainPoints, 1);
  assert.equal(state.marks['战术'], 1);
  assert.equal(state.marks['迅捷'], 1);
  assert.equal(state.marks['星校教师组'], 1);
  assert.equal(chainCandidates(state).hand.length, 0);
  const uid = state.pendingRecall.uids[0];
  assert.equal(resolvePendingRecall(state, uid).ok, true);
  assert.equal(state.pendingRecall, null);
  assert.equal(state.hand.some(unit => unit.uid === uid), true);
});

test('小高高：服务器宣传消耗迅捷、产生连携点与战术，并回复 2 或 3 点费用', () => {
  const xgg = def('小高高');
  const state = createBattle([xgg, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者'])], {enemies: [enemy()], startCost: 2, rng: () => .1});
  state.marks['迅捷'] = 1;
  const before = state.cost;
  const result = triggerChain(state, state.hand[0].uid);
  assert.equal(result.ok, true);
  assert.equal(state.marks['迅捷'], 0);
  assert.equal(state.chainPoints, 1);
  assert.equal(state.marks['战术'], 1);
  assert.equal(state.cost, before + 3);
});

test('小高高：游戏热情护盾会实际吸收敌人伤害', () => {
  const xgg = setSkill(def('小高高'), 1);
  const state = createBattle([xgg, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者'])], {
    enemies: [enemy({atk: 500, attacks: [{style: 'aoeUnits', mult: 1, damageType: '物理'}]})], startCost: 2, rng: () => .99,
  });
  const card = state.hand[0];
  playCard(state, card.uid, 0);
  card.sp = card.spMax;
  activateSkill(state, card.uid);
  endTurn(state);
  assert.equal(card.hp, card.maxHp, '护盾吸收全部伤害');
  assert.ok(entityStatuses(card).some(status => status.flag === 'shield' && status.amount > 0));
});

test('闲凌：循环遍历的 80% 物理闪避可在闪避时仍触发反击', () => {
  const xianling = setSkill(def('闲凌'), 1);
  const state = createBattle([xianling, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者'])], {
    enemies: [enemy({atk: 2000})], startCost: 7, rng: () => 0,
  });
  const card = state.hand[0];
  playCard(state, card.uid, 0);
  card.sp = card.spMax;
  activateSkill(state, card.uid);
  const hp = card.hp;
  const enemyHp = state.enemies[0].hp;
  endTurn(state);
  assert.equal(card.hp, hp, '物理攻击被闪避');
  assert.ok(state.enemies[0].hp < enemyHp, '闪避后仍反击');
});

test('闲凌：循环遍历期间手牌上限 10，手牌大于 8 时延长 2 回合', () => {
  const xianling = setSkill(def('闲凌'), 1);
  const state = createBattle([xianling, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者','守护者','铁卫','护佑者','削弱者','吟游者','调度者'])], {enemies: [enemy()], startCost: 7});
  const card = state.hand[0];
  playCard(state, card.uid, 0);
  card.sp = card.spMax;
  activateSkill(state, card.uid);
  // 将手牌补到 9 张，验证技能期间不会按 7 张上限触发超限。
  while (state.hand.length < 9 && state.rest.length) state.hand.push(state.rest.shift());
  const before = card.skillActive.turns;
  endTurn(state);
  assert.equal(state.phase, 'player', '手牌未超过 10，不应进入超限');
  assert.equal(card.skillActive.turns, before + 1);
  assert.equal(state.handLimit, 10);
});

test('闲凌：系统开发会让星校教师组召回触发额外星校召回与攻击力叠加', () => {
  const custom = def('执旗手');
  custom.basic = false;
  custom.skill = {name: '测试召回', kind: 'instant', cooldown: 0, text: '', effect: {type: 'recall', count: 1}};
  const mandy = def('蔓迪');
  const xianling = def('闲凌');
  // 手牌 7 张；后备区顺序 [蔓迪, 闲凌]。只召回一名时，先召回蔓迪，
  // 系统开发应随即额外召回同为星校教师组的闲凌。
  const state = createBattle([custom, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士']), mandy, xianling], {
    enemies: [enemy()], startCost: 2, rng: () => 0,
  });
  const card = state.hand[0];
  assert.equal(playCard(state, card.uid, 0).ok, true);
  assert.ok(state.hand.some(unit => unit.name === '蔓迪'));
  assert.ok(state.hand.some(unit => unit.name === '闲凌'));
  for (const name of ['蔓迪', '闲凌']) {
    const unit = state.hand.find(item => item.name === name);
    assert.ok(entityStatuses(unit).some(status => status.key === 'xianling-system-atk'));
  }
});

test('闲凌：源码分析标记的角色发动技能时会对目标施加物理脆弱与法抗 -5', () => {
  const xianling = setSkill(def('闲凌'), 2);
  const mandy = def('蔓迪');
  const state = createBattle([xianling, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士']), mandy], {
    enemies: [enemy()], startCost: 7, rng: () => 0,
  });
  const x = state.hand[0];
  playCard(state, x.uid, 0);
  const recalledMandy = state.hand.find(unit => unit.name === '蔓迪');
  assert.ok(entityStatuses(recalledMandy).some(status => status.flag === 'xianlingSource'));
  state.cost = 20;
  state.actions.play = 10;
  const slot = state.battle.findIndex(unit => !unit);
  assert.equal(playCard(state, recalledMandy.uid, slot).ok, true);
  recalledMandy.sp = recalledMandy.spMax;
  assert.equal(activateSkill(state, recalledMandy.uid).ok, true);
  const statuses = entityStatuses(state.enemies[0]);
  assert.ok(statuses.some(status => status.flag === 'vulnerable' && status.damageType === '物理' && status.ratio === .1));
  assert.ok(statuses.some(status => status.stat === 'res' && status.mode === 'flat' && status.amount === -5));
});

test('闲凌：源码分析后冷却结束会立刻回到手牌区', () => {
  const xianling = setSkill(def('闲凌'), 2);
  const state = createBattle([xianling, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士'])], {enemies: [enemy()], startCost: 7});
  const card = state.hand[0];
  playCard(state, card.uid, 0);
  assert.equal(state.rest.includes(card), true);
  assert.equal(card.xianlingAutoReturn, true);
  endTurn(state);
  assert.equal(state.rest.includes(card), false);
  assert.equal(state.hand.includes(card), true);
});

test('闲凌：引用连携在携带驻场技能时为己方追加 1 点技力', () => {
  const xianling = def('闲凌');
  const state = createBattle([xianling, ...filler(['执旗手','策士','指挥员','冲锋手','近卫','术士','术战者'])], {enemies: [enemy()], startCost: 7});
  const card = state.hand[0];
  playCard(state, card.uid, 0);
  state.marks['迅捷'] = 1;
  const before = card.sp || 0;
  assert.equal(triggerChain(state, card.uid).ok, true);
  assert.equal(card.sp, before + 1);
});
