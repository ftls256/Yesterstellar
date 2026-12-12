import test from 'node:test';
import assert from 'node:assert/strict';
import {createBattle, playCard, swapCard, discardCards, endTurn, finishOverflow, tauntTarget, aliveEnemies, HAND_LIMIT} from './battle-engine.js';

const card = (over = {}) => ({
  name: '测试角色',
  stars: 4,
  cls: '突击',
  type: '驻场',
  cost: 2,
  maxHp: 60,
  atk: 10,
  spMax: 0,
  cooldown: 2,
  portrait: '',
  role: '测试 / 突击',
  talents: [],
  skill: {name: '测试技能', kind: 'play', text: '', effect: null},
  ...over,
});

const deckOf = (count = 14, over = {}) => Array.from({length: count}, (_, index) => card({name: `角色${index}`, ...over}));

const enemy = (over = {}) => ({name: '木桩', kind: '普通', maxHp: 100, atk: 0, trait: '单体攻击', ...over});

test('开局 7 张手牌、7 张休整、4 个部署位', () => {
  const state = createBattle(deckOf());
  assert.equal(state.hand.length, 7);
  assert.equal(state.rest.length, 7);
  assert.equal(state.battle.length, 4);
  assert.ok(state.battle.every(slot => slot === null));
  assert.equal(state.protection.hp, 140);
  assert.equal(state.cost, 3);
  assert.equal(state.turn, 1);
});

test('出牌消耗费用并占用部署位，本回合只能出一次', () => {
  const state = createBattle(deckOf(), {enemies: [enemy()], startCost: 5});
  const first = state.hand[0];
  assert.equal(playCard(state, first.uid, 0).ok, true);
  assert.equal(state.cost, 3);
  assert.equal(state.battle[0].uid, first.uid);
  assert.equal(state.hand.includes(first), false);
  const second = state.hand[0];
  const result = playCard(state, second.uid, 1);
  assert.equal(result.ok, false);
  assert.match(result.error, /出牌机会/);
});

test('费用不足不能出牌', () => {
  const state = createBattle(deckOf(14, {cost: 3}), {enemies: [enemy()], startCost: 1});
  const result = playCard(state, state.hand[0].uid, 0);
  assert.equal(result.ok, false);
  assert.match(result.error, /费用不足/);
});

test('瞬发角色结算后进入休整区', () => {
  const state = createBattle([card({type: '瞬发', cls: '辅助', cost: 1, skill: {name: '治疗', kind: 'play', text: '', effect: {type: 'heal', amount: 20}}})], {enemies: [enemy()], startCost: 5});
  const unit = state.hand[0];
  state.protection.hp = 100;
  assert.equal(playCard(state, unit.uid, 0).ok, true);
  assert.equal(state.protection.hp, 120);
  assert.ok(state.rest.some(item => item.uid === unit.uid));
  assert.equal(state.battle.every(slot => slot === null), true);
});

test('同职业换牌：弃置手牌并从休整区换入同职业就绪角色', () => {
  const deck = [
    card({name: '手上突击', cls: '突击'}),
    ...Array.from({length: 13}, (_, index) => card({name: `休整${index + 1}`, cls: index === 6 ? '突击' : '辅助'})),
  ];
  const state = createBattle(deck, {enemies: [enemy()]});
  const handCard = state.hand.find(item => item.name === '手上突击');
  const result = swapCard(state, handCard.uid);
  assert.equal(result.ok, true);
  assert.equal(state.actions.swap, false);
  assert.ok(state.hand.some(item => item.name === '休整7'));
  assert.ok(state.rest.some(item => item.uid === handCard.uid));
});

test('没有同职业就绪角色时不能换牌', () => {
  const deck = [
    card({name: '手上突击', cls: '突击'}),
    ...Array.from({length: 13}, () => card({name: '辅助', cls: '辅助', cost: 1})),
  ];
  const state = createBattle(deck, {enemies: [enemy()]});
  const handCard = state.hand.find(item => item.name === '手上突击');
  const result = swapCard(state, handCard.uid);
  assert.equal(result.ok, false);
  assert.match(result.error, /同职业/);
});

test('弃牌不限次数，弃置角色进入休整区且不获得冷却', () => {
  const state = createBattle(deckOf(), {enemies: [enemy()]});
  const ids = state.hand.slice(0, 3).map(item => item.uid);
  assert.equal(discardCards(state, ids).ok, true);
  assert.equal(state.hand.length, 4);
  assert.equal(state.rest.length, 10);
  const moved = state.rest.filter(item => ids.includes(item.uid));
  assert.equal(moved.length, 3);
  assert.ok(moved.every(item => item.cd === 0));
});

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

test('被击倒的角色按自身冷却进入休整区，回合结束冷却减 1', () => {
  const state = createBattle(deckOf(), {enemies: [enemy({name: '攻击者', atk: 500})]});
  const unit = card({name: '前排', cls: '重装', maxHp: 40, hp: 40, cooldown: 2});
  state.battle[0] = unit;
  const result = endTurn(state);
  assert.equal(result.ok, true);
  const fallen = state.rest.find(item => item.uid === unit.uid);
  assert.ok(fallen, '被击倒的角色应进入休整区');
  assert.equal(fallen.cd, 1, '冷却 2，回合结束减 1 后应为 1');
});

test('手牌超过 7 张时进入超限弃牌阶段，弃置角色获得 1.5 倍冷却', () => {
  const state = createBattle(deckOf(), {enemies: [enemy({atk: 0})]});
  state.hand.push(card({name: '多出来1', cooldown: 2}), card({name: '多出来2', cooldown: 3}));
  const result = endTurn(state);
  assert.equal(result.overflow, true);
  assert.equal(state.phase, 'overflow');
  const extra = state.hand.filter(item => item.name.startsWith('多出来'));
  const finish = finishOverflow(state, extra.map(item => item.uid));
  assert.equal(finish.ok, true);
  assert.equal(state.hand.length, HAND_LIMIT);
  const discarded = state.rest.filter(item => item.name.startsWith('多出来'));
  assert.deepEqual(discarded.map(item => item.cd).sort(), [3, 5]);
});

test('敌方全灭即胜利，保护目标归零即失败', () => {
  const winner = createBattle([card({skill: {name: '斩杀', kind: 'play', text: '', effect: {type: 'damage', amount: 50}}})], {enemies: [enemy({maxHp: 10})], startCost: 5});
  playCard(winner, winner.hand[0].uid, 0);
  assert.equal(winner.phase, 'won');
  assert.equal(aliveEnemies(winner).length, 0);

  const loser = createBattle(deckOf(), {enemies: [enemy({atk: 500})], protectionHp: 10});
  loser.battle[0] = null;
  endTurn(loser);
  assert.equal(loser.phase, 'lost');
  assert.equal(loser.protection.hp, 0);
});
