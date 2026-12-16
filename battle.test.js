import test from 'node:test';
import assert from 'node:assert/strict';
import {buildDeck, buildProfile} from './battle-data.js';
import {roster, battleRoster} from './gacha.js';
import {
  createBattle, playCard, swapCard, discardCards, endTurn, finishOverflow, tauntTarget, aliveEnemies,
  activateSkill, skillReady, retreatCard, setCarriedSkill, debugSetSkill,
  debugAddPlay, debugAddCost, debugRecallRest, debugRecallField, debugAddSwap,
  HAND_LIMIT,
} from './battle-engine.js';

const card = (over = {}) => ({
  name: '测试角色',
  stars: 4,
  cls: '突击',
  cost: 2,
  maxHp: 60,
  atk: 10,
  def: 0,
  res: 0,
  speed: 1,
  spMax: 0,
  cooldown: 2,
  portrait: '',
  role: '测试 / 突击',
  talents: [],
  skills: [],
  skill: {name: '测试技能', kind: 'resident', spCost: 4, initialSp: 0, spMode: 'auto', text: '', effect: null},
  ...over,
});

const instantCard = (over = {}) => card({
  ...over,
  skill: {name: '测试瞬发', kind: 'instant', cooldown: 0, text: '', effect: null, ...(over.skill || {})},
});

const deckOf = (count = 14, over = {}) => Array.from({length: count}, (_, index) => card({name: `角色${index}`, ...over}));

const enemy = (over = {}) => ({
  name: '木桩', kind: '普通', maxHp: 100, def: 0, res: 0, atk: 0, trait: '单体攻击',
  attacks: [{style: 'single', target: 'taunt', mult: 1, damageType: '物理'}],
  ...over,
});

test('开局 7 张手牌、7 张后备、4 个部署位、保护目标 6000、连携点 0', () => {
  const state = createBattle(deckOf(), {enemies: [enemy()]});
  assert.equal(state.hand.length, 7);
  assert.equal(state.rest.length, 7);
  assert.equal(state.battle.length, 4);
  assert.ok(state.battle.every(slot => slot === null));
  assert.equal(state.protection.hp, 6000);
  assert.equal(state.cost, 3);
  assert.equal(state.turn, 1);
  assert.equal(state.chainPoints, 0);
  assert.deepEqual(state.actions, {play: 1, swap: 1});
});

test('驻场技能角色出牌后部署到场上，消耗费用与出牌次数，本回合只能出一次', () => {
  const state = createBattle(deckOf(), {enemies: [enemy()], startCost: 5});
  const first = state.hand[0];
  assert.equal(playCard(state, first.uid, 0).ok, true);
  assert.equal(state.cost, 3);
  assert.equal(state.battle[0].uid, first.uid);
  assert.equal(state.hand.includes(first), false);
  assert.equal(state.actions.play, 0);
  const second = state.hand[0];
  const result = playCard(state, second.uid, 1);
  assert.equal(result.ok, false);
  assert.match(result.error, /出牌机会/);
});

test('费用不足不能出牌，出牌按钮/引擎都拒绝', () => {
  const state = createBattle(deckOf(14, {cost: 3}), {enemies: [enemy()], startCost: 1});
  const result = playCard(state, state.hand[0].uid, 0);
  assert.equal(result.ok, false);
  assert.match(result.error, /费用不足/);
});

test('瞬发技能角色：出牌→立即发动技能→立刻进入后备区，不占用部署位', () => {
  const state = createBattle([
    instantCard({name: '瞬发测试', cost: 2, skill: {kind: 'instant', effect: {type: 'cost', amount: 1}}}),
    ...deckOf(13),
  ], {enemies: [enemy()], startCost: 5});
  const unit = state.hand[0];
  assert.equal(playCard(state, unit.uid, 0).ok, true);
  assert.equal(state.cost, 4, '5 - 2 + 1');
  assert.equal(state.actions.play, 0);
  assert.equal(state.battle.filter(Boolean).length, 0, '不占用部署位');
  assert.equal(state.rest.includes(unit), true, '立刻进入后备区');
  assert.equal(state.hand.includes(unit), false);
});

test('瞬发角色即使场上 4 个部署位都被占用也可打出', () => {
  const state = createBattle([
    instantCard({name: '瞬发测试', cost: 1}),
    ...deckOf(13, {skill: {name: '驻场', kind: 'resident', spCost: 4, initialSp: 0, spMode: 'auto', text: '', effect: null}}),
  ], {enemies: [enemy()], startCost: 10});
  for (let i = 0; i < 4; i += 1) state.battle[i] = state.rest.pop();
  assert.equal(playCard(state, state.hand[0].uid, 0).ok, true);
});

test('驻场角色部署后需要等待技力回转，由玩家手动开启技能；不会自动发动', () => {
  const state = createBattle([card({
    name: '驻场测试', cost: 2,
    skill: {name: '驻场技能', kind: 'resident', spCost: 3, initialSp: 2, spMode: 'auto', text: '', effect: {type: 'cost', amount: 1}},
  })], {enemies: [enemy()], startCost: 5});
  const unit = state.hand[0];
  assert.equal(playCard(state, unit.uid, 0).ok, true);
  const deployed = state.battle[0];
  assert.equal(deployed.sp, 2, '初动 2');
  assert.equal(deployed.spMax, 3, '回转 3');
  assert.deepEqual(skillReady(state, deployed), {ready: false, reasons: ['技力不足（2/3）']});
  assert.equal(activateSkill(state, deployed.uid).ok, false);
  // 刚部署的这一回合结束后，下一个回合开始才 +1 技力。
  endTurn(state);
  assert.equal(deployed.sp, 3);
  assert.equal(skillReady(state, deployed).ready, true);
  assert.equal(activateSkill(state, deployed.uid).ok, true);
  assert.equal(deployed.sp, 0);
  assert.equal(state.cost, 5, '5 - 2 + 回合 +1 + 技能 +1');
});

test('受击回复与自动回复是不同模式：多段受击只给受击回复型技能充能', () => {
  const hitState = createBattle([card({
    name: '受击坦克', cls: '重装', maxHp: 500, def: 0, atk: 0,
    skill: {name: '受击技能', kind: 'resident', spCost: 4, initialSp: 0, spMode: 'hit', text: '', effect: null},
  })], {
    enemies: [enemy({atk: 10, attacks: [
      {style: 'single', target: 'taunt', mult: 1, damageType: '物理'},
      {style: 'single', target: 'taunt', mult: 1, damageType: '物理'},
    ]})],
  });
  playCard(hitState, hitState.hand[0].uid, 0);
  endTurn(hitState);
  assert.equal(hitState.battle[0].sp, 2, '两段受击 +2，不受自动回复影响');

  const autoState = createBattle([card({
    name: '自动坦克', cls: '重装', maxHp: 500, def: 0, atk: 0,
    skill: {name: '自动技能', kind: 'resident', spCost: 4, initialSp: 0, spMode: 'auto', text: '', effect: null},
  })], {
    enemies: [enemy({atk: 10, attacks: [
      {style: 'single', target: 'taunt', mult: 1, damageType: '物理'},
      {style: 'single', target: 'taunt', mult: 1, damageType: '物理'},
    ]})],
  });
  playCard(autoState, autoState.hand[0].uid, 0);
  endTurn(autoState);
  assert.equal(autoState.battle[0].sp, 1, '自动回复型只在回合开始 +1');
});

test('驻场角色每回合普攻 1 次，普攻按物理防御结算', () => {
  const state = createBattle([card({name: '普攻手', cost: 1, atk: 100, skill: {name: '驻场', kind: 'resident', spCost: 4, initialSp: 0, spMode: 'auto', text: '', effect: null}})], {
    enemies: [enemy({maxHp: 1000, def: 20})],
    protectionHp: 6000,
  });
  playCard(state, state.hand[0].uid, 0);
  endTurn(state);
  assert.equal(state.enemies[0].hp, 1000 - 90, '100 - floor(20/2) = 90');
  endTurn(state);
  assert.equal(state.enemies[0].hp, 1000 - 180);
});

test('迟滞（攻击速度 -10%）用普攻充能体现：首回合不出手，第二回合出手一次', () => {
  const state = createBattle([card({name: '迟滞测试', cost: 1, atk: 100, skill: {name: '驻场', kind: 'resident', spCost: 4, initialSp: 0, spMode: 'auto', text: '', effect: null}})], {
    enemies: [enemy({maxHp: 1000, def: 0})],
  });
  playCard(state, state.hand[0].uid, 0);
  const unit = state.battle[0];
  unit.statuses.push({name: '迟滞', stat: 'speed', mode: 'pct', amount: -.1, turns: 2});
  endTurn(state);
  assert.equal(state.enemies[0].hp, 1000, '0.9 充能不足 1，不普攻');
  endTurn(state);
  assert.equal(state.enemies[0].hp, 900, '第二次充能到 1.8，普攻 1 次');
});

test('瞬发角色被打出后不占用场上技能开启；驻场角色可以在角色详情中开启技能并撤退', () => {
  const state = createBattle([card({
    name: '可撤退', cost: 1,
    skill: {name: '驻场技能', kind: 'resident', spCost: 2, initialSp: 2, spMode: 'auto', text: '', effect: null},
  })], {enemies: [enemy()]});
  playCard(state, state.hand[0].uid, 0);
  const unit = state.battle[0];
  assert.equal(skillReady(state, unit).ready, true);
  assert.equal(retreatCard(state, unit.uid).ok, true);
  assert.equal(state.battle[0], null);
  assert.equal(state.rest.includes(unit), true);
  assert.equal(unit.cd, 2);
  assert.equal(retreatCard(state, unit.uid).ok, false, '后备区角色不能再次撤退');
});

test('战斗中技能已锁定；调试功能可以在局内切换所有角色的技能', () => {
  const skills = [
    {name: '驻场技能', kind: 'resident', spCost: 4, initialSp: 1, text: '', effect: null},
    {name: '瞬发技能', kind: 'instant', text: '', effect: null},
  ];
  const state = createBattle([card({name: '双技能', skills, skill: skills[0], carried: 0})], {enemies: [enemy()], startCost: 5});
  const unit = state.hand[0];
  assert.equal(setCarriedSkill(state, unit.uid, 1).ok, false, '战斗中不能切换');
  assert.equal(debugSetSkill(state, unit.uid, 1).ok, true, '调试功能可以切换');
  assert.equal(unit.skill.kind, 'instant');
  playCard(state, unit.uid, 0);
  assert.equal(state.battle.every(slot => slot === null), true);
  assert.equal(state.rest.includes(unit), true);
});

test('转阶段、冷却、手牌超限和胜负基础流程保持可用', () => {
  const state = createBattle(deckOf(), {enemies: [enemy({atk: 0})]});
  assert.equal(endTurn(state).ok, true);
  assert.equal(state.turn, 2);
  state.hand.push(card({name: '多出来', cooldown: 2}));
  const result = endTurn(state);
  assert.equal(result.overflow, true);
  const finish = finishOverflow(state, [state.hand.find(c => c.name === '多出来').uid]);
  assert.equal(finish.ok, true);
  assert.equal(state.hand.length, HAND_LIMIT);
  assert.equal(state.rest.find(c => c.name === '多出来').cd, 3, '超限弃置 1.5 倍冷却');
});

test('敌方全灭即胜利，保护目标归零即失败', () => {
  const winner = createBattle([callSkillCard()], {enemies: [enemy({maxHp: 10})], startCost: 5});
  playCard(winner, winner.hand[0].uid, 0);
  assert.equal(winner.phase, 'won');
  assert.equal(aliveEnemies(winner).length, 0);

  const loser = createBattle(deckOf(), {enemies: [enemy({atk: 500})], protectionHp: 10});
  endTurn(loser);
  assert.equal(loser.phase, 'lost');
  assert.equal(loser.protection.hp, 0);
});

function callSkillCard() {
  return instantCard({cost: 1, skill: {kind: 'instant', effect: {type: 'damage', amount: 50}}});
}

test('嘲讽顺序：重装优先，其次是保护目标，最后才是其他角色', () => {
  const state = createBattle(deckOf(), {enemies: [enemy()]});
  state.battle[0] = card({name: '突击', cls: '突击', hp: 60});
  state.battle[1] = card({name: '重装', cls: '重装', hp: 120});
  state.rng = () => 0;
  assert.equal(tauntTarget(state).unit.name, '重装');
  state.battle[1] = null;
  assert.equal(tauntTarget(state).protection, true);
  state.protection.hp = 0;
  assert.equal(tauntTarget(state).unit.name, '突击');
});

test('调试功能：增加出牌/换牌次数、自由费用、召回后备区与场上角色', () => {
  const state = createBattle(deckOf(), {enemies: [enemy()], startCost: 3});
  assert.equal(debugAddPlay(state, 2).ok, true);
  assert.equal(state.actions.play, 3);
  assert.equal(debugAddSwap(state, 1).ok, true);
  assert.equal(state.actions.swap, 2);
  debugAddCost(state, 20);
  assert.equal(state.cost, 23, '调试费用不受常规 10 费上限限制');
  const restCard = state.rest[0];
  assert.equal(debugRecallRest(state, restCard.uid).ok, true);
  assert.equal(state.hand.includes(restCard), true);
  const first = state.hand[0];
  state.battle[0] = first;
  state.battle[0].hp = 1;
  assert.equal(debugRecallField(state, first.uid).ok, true);
  assert.equal(state.battle[0], null);
  assert.equal(state.hand.includes(first), true);
});


test('编队可从完整角色库指定任意角色，职业分支不随卡组位置漂移', () => {
  const picks = ['小高高', '执旗手', '术士'];
  const profiles = buildDeck({}, {}, picks);
  assert.deepEqual(profiles.map(item => item.name), picks);
  for (const profile of profiles) {
    const index = battleRoster.findIndex(item => item.name === profile.name);
    const reference = buildProfile(battleRoster[index], index, {});
    assert.equal(profile.cls, reference.cls);
    assert.equal(profile.branch, reference.branch);
  }
  assert.equal(buildDeck({}, {}, ['不存在的角色', '执旗手']).length, 1);
  assert.equal(buildDeck({}, {}).length, 14);
});
