import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, DEFAULT_OPERATOR, resetProgress} from './gacha.js';
import {restoreState} from './economy.js';
import {playerProgress, addPlayerExperience, normalizePlayerExperience, MAX_PLAYER_EXPERIENCE} from './player-progression.js';
import {createBattleExperienceSettlement} from './battle-player-progress.js';
import {buildDeck, LEVELS, ENEMY_TYPES} from './battle-data.js';
import {createBattle, playCard, endTurn, finishOverflow, effectiveCost} from './battle-engine.js';

const ordinary = LEVELS.find(stage => stage.kind === '普通关');
const elite = LEVELS.find(stage => stage.kind === '精英关');
function saveWithExperience(experience = 0) {
  const state = initialState();
  state.player = {name: '星河旅人', avatar: DEFAULT_OPERATOR, experience};
  return state;
}
function memoryStorage(state) {
  let value = JSON.stringify(state), writes = 0;
  return {getItem: () => value, setItem(key, next) {value = next; writes++;},
    read: () => JSON.parse(value), get writes() {return writes;}};
}

test('old saves gain a zero-experience player without changing name, avatar or cards', () => {
  const old = saveWithExperience(); delete old.player.experience;
  const restored = restoreState(old, 100000);
  assert.deepEqual(restored.player, {name: '星河旅人', avatar: DEFAULT_OPERATOR, experience: 0});
  assert.deepEqual(restored.collection, old.collection);
  assert.equal(playerProgress(restored.player).level, 1);
  assert.equal(playerProgress(restored.player).required, 100);
});

test('level boundaries retain overflow and allow multiple levels in one reward', () => {
  for (const [total, level, current, required] of [[0,1,0,100],[99,1,99,100],[100,2,0,150],[249,2,149,150],[250,3,0,200],[300,3,50,200]]) {
    const result = playerProgress({experience: total});
    assert.deepEqual([result.level,result.experience,result.required], [level,current,required]);
  }
  const state = saveWithExperience();
  const result = addPlayerExperience(state, 300);
  assert.equal(result.levelsGained, 2);
  assert.equal(result.experience, 50);
  assert.equal(state.player.name, '星河旅人');
  assert.equal(state.player.avatar, DEFAULT_OPERATOR);
});

test('maximum level saturates safely and invalid input cannot poison progression', () => {
  const state = saveWithExperience();
  const result = addPlayerExperience(state, Number.MAX_SAFE_INTEGER);
  assert.equal(result.level, 100); assert.equal(result.ratio, 1); assert.equal(result.required, 0);
  assert.equal(state.player.experience, MAX_PLAYER_EXPERIENCE);
  assert.equal(addPlayerExperience(state, 300).gained, 0);
  for (const value of [-1, .5, NaN, Infinity, '100', null]) assert.equal(normalizePlayerExperience(value), 0);
  for (const value of [-1, .5, Infinity]) assert.throws(() => addPlayerExperience(state, value));
});

test('experience survives restore/history reset, while full reset starts a new player level', () => {
  const state = restoreState(saveWithExperience(275), 100000);
  assert.deepEqual([playerProgress(state.player).level,playerProgress(state.player).experience], [3,25]);
  assert.equal(resetProgress(state, 'history').player.experience, 275);
  const reset = resetProgress(state, 'all');
  assert.equal(reset.player.name, state.player.name);
  assert.equal(reset.player.experience, 0);
});

test('victory rewards are saved once per battle; losses and unsupported stages earn nothing', () => {
  const state = saveWithExperience(65); state.jade = 1234;
  const storage = memoryStorage(state), settle = createBattleExperienceSettlement(storage);
  assert.equal(settle({phase:'lost'}, ordinary), null);
  assert.equal(settle({phase:'player'}, ordinary), null);
  assert.equal(settle({phase:'won'}, {id:'unknown',kind:'unknown'}), null);
  assert.equal(storage.writes, 0);
  const battle = {phase:'won'};
  const result = settle(battle, ordinary);
  assert.equal(result.gained, 100); assert.equal(result.level, 2); assert.equal(result.experience, 65);
  assert.equal(settle(battle, ordinary), result); assert.equal(storage.writes, 1);
  assert.equal(storage.read().jade, 1234);

  const latest = storage.read(); latest.player.name = '新的旅人'; latest.jade = 4321;
  storage.setItem('gachamu-v1', JSON.stringify(latest));
  settle({phase:'won'}, elite);
  assert.equal(storage.read().player.name, '新的旅人');
  assert.equal(storage.read().jade, 4321);
  assert.equal(storage.read().player.experience, 345);
});

test('a failed write remains retryable without double credit', () => {
  const storage = memoryStorage(saveWithExperience());
  let fail = true;
  const settle = createBattleExperienceSettlement({getItem: storage.getItem, setItem(key, value) {
    if (fail) throw new Error('storage unavailable');
    storage.setItem(key, value);
  }});
  const battle = {phase:'won'};
  assert.throws(() => settle(battle, ordinary));
  assert.equal(storage.read().player.experience, 0);
  fail = false;
  settle(battle, ordinary); settle(battle, ordinary);
  assert.equal(storage.read().player.experience, 100);
});

test('an actual engine victory can award player experience', () => {
  const battle = createBattle(buildDeck({}, {}), {startCost: 99, protectionHp: 6000, rng: () => .4,
    enemies: [{...ENEMY_TYPES['巡游哨兵'], maxHp: 1, def: 0, atk: 0, res: 0}]});
  let guard = 0;
  while (!['won','lost'].includes(battle.phase) && guard++ < 100) {
    if (battle.phase === 'overflow') finishOverflow(battle, battle.hand.slice(0, Math.max(0,battle.hand.length-7)).map(card=>card.uid));
    else if (battle.phase === 'player') {
      const slot = battle.battle.findIndex(unit => !unit);
      const card = battle.hand.find(card => effectiveCost(card) <= battle.cost && (card.skill?.kind !== 'resident' || slot >= 0));
      if (card && battle.actions.play > 0) playCard(battle, card.uid, Math.max(0,slot));
      if (battle.phase === 'player') endTurn(battle);
    }
  }
  assert.equal(battle.phase, 'won');
  const storage = memoryStorage(saveWithExperience());
  createBattleExperienceSettlement(storage)(battle, ordinary);
  assert.equal(playerProgress(storage.read().player).level, 2);
});
