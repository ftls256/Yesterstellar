import test from 'node:test';
import assert from 'node:assert/strict';
import {createBattle, playCard, endTurn} from './battle-engine.js';
import {ENEMY_TYPES, LEVELS} from './battle-data.js';

const card = (over = {}) => ({
  name: '测试角色', stars: 4, cls: '突击', cost: 1, maxHp: 500, atk: 100, def: 0, res: 0, speed: 1,
  spMax: 0, cooldown: 2, portrait: '', role: '测试', talents: [], skills: [],
  skill: {name: '驻场技能', kind: 'resident', spCost: 4, initialSp: 0, spMode: 'auto', text: '', effect: null},
  ...over,
});
const instantDamage = (amount, damageType = '物理') => card({
  name: '伤害测试', cost: 1,
  skill: {name: '伤害', kind: 'instant', text: '', effect: {type: 'damage', amount, damageType}},
});
const enemy = name => ENEMY_TYPES[name];
const findStatus = (unit, part) => (unit.statuses || []).find(status => status.name.includes(part));

test('敌人基础数值、关卡编成与总计生命符合设计', () => {
  assert.deepEqual(
    ['巡游哨兵', '掷矛手', '群聚虫', '重盾督察', '咒术监工', '召集者', '星校督学·赫连'].map(name => [name, ENEMY_TYPES[name].maxHp, ENEMY_TYPES[name].def, ENEMY_TYPES[name].atk, ENEMY_TYPES[name].res]),
    [
      ['巡游哨兵', 700, 70, 220, 0],
      ['掷矛手', 600, 50, 200, 0],
      ['群聚虫', 520, 40, 160, 0],
      ['重盾督察', 4500, 280, 360, 10],
      ['咒术监工', 3200, 130, 300, 30],
      ['召集者', 3000, 110, 240, 20],
      ['星校督学·赫连', 13000, 320, 520, 25],
    ],
  );
  const totals = LEVELS.map(level => level.enemies.reduce((sum, name) => sum + ENEMY_TYPES[name].maxHp, 0));
  assert.deepEqual(totals, [2520, 2700, 5900, 4320, 4040, 14400]);
  assert.equal(LEVELS.length, 6);
  assert.deepEqual(LEVELS.map(level => level.kind), ['普通关', '普通关', '精英关', '精英关', '精英关', 'Boss关']);
});

test('掷矛手每2回合散射，技能回合替代普攻（第1回合普通，第2回合散射）', () => {
  const state = createBattle([card()], {enemies: [enemy('掷矛手')], protectionHp: 1e9});
  const before = state.protection.hp;
  endTurn(state);
  assert.equal(state.protection.hp, before - 200, '第1回合普通攻击 100%');
  assert.equal(state.log.some(line => line.includes('散射')), false);
  endTurn(state);
  assert.equal(state.protection.hp, before - 500, '第2回合散射 = 200 + 100');
  assert.equal(state.log.some(line => line.includes('发动技能「散射」')), true);
});

test('群聚虫法术多段：第1段遵守嘲讽并按法抗减免，第2段50%溅射保护目标', () => {
  const tank = card({cls: '重装', maxHp: 5000, def: 0, res: 50, atk: 0, cost: 1});
  const state = createBattle([tank], {enemies: [enemy('群聚虫')], startCost: 5, protectionHp: 6000});
  playCard(state, state.hand[0].uid, 0);
  state.rng = () => 0;
  endTurn(state);
  const unit = state.battle[0];
  assert.equal(unit.hp, 5000 - 48, '96 法术 * (1 - 50% 法抗) = 48');
  assert.equal(state.protection.hp, 6000 - 96, '第2段 50% 溅射保护目标');
});

test('重盾督察第2回合盾击，施加防御 -20%，半血后获得 20% 减伤', () => {
  const tank = card({cls: '重装', maxHp: 5000, def: 500, atk: 0, cost: 1});
  const state = createBattle([tank], {enemies: [enemy('重盾督察')], startCost: 5, protectionHp: 1e9});
  playCard(state, state.hand[0].uid, 0);
  endTurn(state);
  assert.equal(state.log.some(line => line.includes('发动技能「盾击」')), false);
  endTurn(state);
  assert.equal(state.log.some(line => line.includes('发动技能「盾击」')), true);
  assert.ok(findStatus(state.battle[0], '盾击破甲'), '防御 -20% 1 回合');

  const heavy = createBattle([instantDamage(1000)], {enemies: [enemy('重盾督察')], startCost: 5, protectionHp: 1e9});
  heavy.enemies[0].hp = 2000; // 低于 50%
  playCard(heavy, heavy.hand[0].uid);
  assert.equal(heavy.enemies[0].hp, 2000 - Math.round((1000 - 140) * .8), '减伤 20%（先算防御）');
});

test('咒术监工第2回合穿透诅咒：法术溅射保护目标并给嘲讽目标施加易伤', () => {
  const tank = card({cls: '重装', maxHp: 5000, def: 0, res: 0, atk: 0, cost: 1});
  const state = createBattle([tank], {enemies: [enemy('咒术监工')], startCost: 5, protectionHp: 1e9});
  playCard(state, state.hand[0].uid, 0);
  endTurn(state);
  endTurn(state);
  assert.equal(state.log.some(line => line.includes('发动技能「穿透诅咒」')), true);
  assert.ok(findStatus(state.battle[0], '易伤'), '易伤 10% 1 回合');
  const before = state.protection.hp;
  // 第3回合是普通攻击（法术单体，目标为保护目标，因为此时没有易伤后的额外结算）
  assert.equal(before, 1e9 - 150, '穿透诅咒第2段保护目标 300 * 50%');
});

test('召集者每3回合召唤群聚虫，最多同时存在2只，召唤回合攻击50%', () => {
  const state = createBattle([card()], {enemies: [enemy('召集者'), enemy('群聚虫')], protectionHp: 1e9});
  endTurn(state);
  endTurn(state);
  assert.equal(state.enemies.length, 2);
  endTurn(state);
  assert.equal(state.enemies.length, 3, '第3回合召唤1只群聚虫');
  assert.equal(state.enemies.filter(item => item.name === '群聚虫').length, 2);
  assert.equal(state.log.some(line => line.includes('发动技能「召集」')), true);
});

test('星校督学·赫连：第1回合普攻、第2回合分卷批改、第3回合课堂点名、第4回合额外召唤', () => {
  const state = createBattle([card()], {
    enemies: [enemy('星校督学·赫连'), enemy('巡游哨兵'), enemy('巡游哨兵')],
    protectionHp: 1e9,
  });
  endTurn(state);
  assert.equal(state.log.some(line => line.includes('发动技能「分卷批改」')), false);
  endTurn(state);
  assert.equal(state.log.some(line => line.includes('发动技能「分卷批改」')), true);
  endTurn(state);
  assert.equal(state.log.some(line => line.includes('发动技能「课堂点名」')), true);
  endTurn(state);
  assert.equal(state.enemies.length, 4, 'Boss额外召唤1只巡游哨兵');
  assert.equal(state.log.some(line => line.includes('召唤了 巡游哨兵')), true);
});

test('Boss 课堂点名给嘲讽目标附加防御 -30% 与迟滞（攻击速度 -10%）', () => {
  const tank = card({cls: '重装', maxHp: 50000, def: 500, atk: 0, cost: 1});
  const state = createBattle([tank], {enemies: [enemy('星校督学·赫连')], startCost: 5, protectionHp: 1e9});
  playCard(state, state.hand[0].uid, 0);
  endTurn(state);
  endTurn(state);
  endTurn(state);
  const target = state.battle[0];
  assert.equal(state.log.some(line => line.includes('发动技能「课堂点名」')), true);
  assert.ok(findStatus(target, '课堂点名'), '防御 -30%');
  assert.ok(findStatus(target, '迟滞'), '迟滞');
  assert.equal(findStatus(target, '迟滞').stat, 'speed');
});

test('Boss 半血后使用紧急复核；每失去25%生命召唤巡游哨兵，最多2只', () => {
  const emergency = createBattle([card()], {enemies: [enemy('星校督学·赫连')], protectionHp: 1e9});
  emergency.enemies[0].hp = 6000;
  emergency.enemies[0].actionCount = 3;
  endTurn(emergency);
  assert.equal(emergency.log.some(line => line.includes('发动技能「紧急复核」')), true);

  const passive = createBattle([instantDamage(4000)], {enemies: [enemy('星校督学·赫连')], protectionHp: 1e9});
  playCard(passive, passive.hand[0].uid);
  assert.equal(passive.enemies.length, 2, '失去约 25% 生命后召唤 1 只');
  assert.equal(passive.enemies[1].name, '巡游哨兵');
});

test('Boss 额外召唤每4回合触发，最多2只', () => {
  const state = createBattle([card()], {
    enemies: [enemy('星校督学·赫连'), enemy('巡游哨兵'), enemy('巡游哨兵')],
    protectionHp: 1e9,
  });
  for (let i = 0; i < 8; i += 1) endTurn(state);
  assert.equal(state.enemies.length, 5, '初始3 + 额外召唤2');
});

test('敌方防御与法抗参与玩家伤害减免', () => {
  const physical = createBattle([instantDamage(1000, '物理')], {enemies: [enemy('咒术监工')], protectionHp: 1e9});
  playCard(physical, physical.hand[0].uid);
  assert.equal(physical.enemies[0].hp, 3200 - (1000 - 65), '物理：1000 - floor(130/2)');

  const arts = createBattle([instantDamage(1000, '法术')], {enemies: [enemy('咒术监工')], protectionHp: 1e9});
  playCard(arts, arts.hand[0].uid);
  assert.equal(arts.enemies[0].hp, 3200 - 700, '法术：1000 * (1 - 30% 法抗)');
});
