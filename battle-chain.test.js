import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBattle, playCard, swapCard, discardCards, endTurn, finishOverflow, tauntTarget,
  triggerChain, chainReady, setCarriedSkill, debugSetSkill, activateSkill, skillReady,
  specialDeployReady, retreatCard, debugRecallRest, debugRecallField, debugAddPlay, debugAddCost, debugAddSwap,
  effectiveAtk, effectiveDef, effectiveRes, effectiveCost, entityStatuses,
  HAND_LIMIT, CHAIN_POINT_CAP, CHAIN_PER_TURN_CAP, MARK_CAP, chainCandidates, swapCandidates,
} from './battle-engine.js';
import {buildProfile} from './battle-data.js';
import {roster} from './gacha.js';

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
  skill: {name: '驻场技能', kind: 'resident', spCost: 4, initialSp: 0, spMode: 'auto', text: '', effect: null},
  ...over,
});

const instantCard = (over = {}) => card({
  ...over,
  skill: {name: '瞬发技能', kind: 'instant', cooldown: 0, text: '', effect: null, ...(over.skill || {})},
});

const deckOf = (count = 14, over = {}) => Array.from({length: count}, (_, index) => card({name: `角色${index}`, ...over}));

const enemy = (over = {}) => ({
  name: '木桩', kind: '普通', maxHp: 100, def: 0, res: 0, atk: 0, trait: '单体攻击',
  attacks: [{style: 'single', target: 'taunt', mult: 1, damageType: '物理'}], ...over,
});

const chainCard = chain => card({
  name: '连携手', chain: {
    name: '测试连携', text: '', cost: {points: 1}, conditions: [], effect: {type: 'mark', mark: '战术', amount: 1}, ...chain,
  },
});

const mandyProfile = (skillIndex = 1) => {
  const profile = buildProfile(roster.find(item => item.name === '蔓迪'), 3, {});
  return {...profile, skill: profile.skills[skillIndex], carried: skillIndex};
};

test('连携候选没有两张上限：满足条件的七张瞬发手牌全部可选', () => {
  const chain={name:'候选连携',cost:{fee:1},conditions:[],effect:null};
  const cards=Array.from({length:7},(_,i)=>instantCard({name:'瞬发'+i,chain}));
  const state=createBattle(cards,{enemies:[enemy()],startCost:10});
  assert.equal(chainCandidates(state).hand.length,7);
});

// ---------------------------------------------------------------------------
// 连携技（新规则）
// ---------------------------------------------------------------------------

test('连携技能消耗资源并创造标记；新系统不再有起承终与终结标记', () => {
  const state = createBattle([chainCard()], {enemies: [enemy()]});
  state.chainPoints = 2;
  const result = triggerChain(state, state.hand[0].uid);
  assert.equal(result.ok, true);
  assert.equal(state.chainPoints, 1);
  assert.equal(state.marks['战术'], 1);
  assert.equal(state.chainCount, 1);
  assert.equal(state.chainUsed.has(state.hand[0].uid), true);
  assert.equal('chainSteps' in state, false);
  assert.equal('finisherUsed' in state, false);
});

test('连携技不消耗出牌机会，也不触发出牌时天赋', () => {
  const playTalent = {name: '出牌触发', desc: '', mod: {}, trigger: {on: 'play', effect: {type: 'cost', amount: 1}}};
  const state = createBattle([chainCard({cost: {fee: 1}, talents: [playTalent]})], {enemies: [enemy()], startCost: 5});
  assert.equal(triggerChain(state, state.hand[0].uid).ok, true);
  assert.equal(state.cost, 4, '消耗 1 点费用，不触发返费');
  assert.equal(state.actions.play, 1, '不消耗出牌机会');
});

test('连携技产生的费用返还不得超过其消耗', () => {
  const state = createBattle([chainCard({cost: {fee: 1}, effect: {type: 'cost', amount: 5}})], {enemies: [enemy()], startCost: 5});
  assert.equal(triggerChain(state, state.hand[0].uid).ok, true);
  assert.equal(state.cost, 5, '消耗 1 费只能返还 1 费');
});

test('连携技不回复技力', () => {
  const chain = chainCard({cost: {fee: 1}, effect: {type: 'sp', amount: 1, target: 'self'}});
  chain.skill = {name: '驻场技能', kind: 'resident', spCost: 4, initialSp: 0, spMode: 'auto', text: '', effect: null};
  const state = createBattle([chain], {enemies: [enemy()], startCost: 5});
  const cardInHand = state.hand[0];
  cardInHand.sp = 0;
  cardInHand.spMax = 4;
  assert.equal(triggerChain(state, cardInHand.uid).ok, true);
  assert.equal(cardInHand.sp, 0);
});

test('连携条件需全部满足（hasAlly / allyHurt）', () => {
  const guarded = chainCard({conditions: [{text: '场上至少 2 名角色', requires: 'hasAlly'}], effect: {type: 'points', amount: 1}});
  const state = createBattle([guarded, ...deckOf(13)], {enemies: [enemy()]});
  state.chainPoints = 1;
  assert.equal(triggerChain(state, state.hand[0].uid).ok, false);
  state.battle[0] = state.rest.pop();
  state.battle[1] = state.rest.pop();
  assert.equal(triggerChain(state, state.hand[0].uid).ok, true);

  const healer = chainCard({conditions: [{text: '存在受伤友方', requires: 'allyHurt'}], effect: {type: 'points', amount: 1}});
  const state2 = createBattle([healer], {enemies: [enemy()]});
  state2.chainPoints = 1;
  assert.equal(triggerChain(state2, state2.hand[0].uid).ok, false);
  state2.protection.hp -= 1;
  assert.equal(triggerChain(state2, state2.hand[0].uid).ok, true);
});

test('同一角色每回合只能发动一次连携；冷却 1 回合后再次可发动', () => {
  const state = createBattle([chainCard({cost: {fee: 1}, cooldown: 1})], {enemies: [enemy()], startCost: 10});
  const cardInHand = state.hand[0];
  assert.equal(triggerChain(state, cardInHand.uid).ok, true);
  assert.equal(triggerChain(state, cardInHand.uid).ok, false);
  assert.equal(cardInHand.chainCd, 1);
  endTurn(state);
  assert.equal(cardInHand.chainCd, 0);
  assert.equal(triggerChain(state, cardInHand.uid).ok, true);
});

test('每回合最多发动 3 次连携技；下一回合重置', () => {
  const cards = Array.from({length: 7}, (_, index) => chainCard({name: `连携${index}`, cost: {fee: 1}}));
  const state = createBattle(cards, {enemies: [enemy()], startCost: 20});
  for (const item of [...state.hand].slice(0, 3)) assert.equal(triggerChain(state, item.uid).ok, true);
  assert.equal(state.chainCount, 3);
  assert.equal(triggerChain(state, state.hand[3].uid).ok, false, '第 4 次被每回合上限拒绝');
  endTurn(state);
  assert.equal(state.chainCount, 0);
  assert.equal(triggerChain(state, state.hand[3].uid).ok, true);
});

test('chainCandidates：手牌只取瞬发技能角色，场上只取驻场技能角色', () => {
  const chain = {name: '候选测试', text: '', cost: {fee: 1}, conditions: [], effect: {type: 'mark', mark: '战术', amount: 1}};
  const handInstant = instantCard({name: '手牌瞬发', chain});
  const handResident = card({name: '手牌驻场', chain});
  const fieldResident = card({name: '场上驻场', chain});
  const fieldInstant = instantCard({name: '场上瞬发', chain});
  const state = createBattle([handInstant, handResident, fieldResident, fieldInstant, ...deckOf(10, {skill: {name: '驻场', kind: 'resident', spCost: 4, initialSp: 0, spMode: 'auto', text: '', effect: null}})],
    {enemies: [enemy()], startCost: 10});
  state.battle[0] = state.hand.find(item => item.name === '场上驻场');
  state.battle[1] = state.hand.find(item => item.name === '场上瞬发');
  state.hand = state.hand.filter(item => item.name !== '场上驻场' && item.name !== '场上瞬发');
  const result = chainCandidates(state);
  assert.deepEqual(result.hand.map(item => item.name), ['手牌瞬发']);
  assert.deepEqual(result.field.map(item => item.name), ['场上驻场']);
  state.chainCount = CHAIN_PER_TURN_CAP;
  assert.equal(chainCandidates(state).hand.length + chainCandidates(state).field.length, 0);
});

test('swapCandidates 只返回冷却完毕的同职业后备角色，换牌不会换入冷却中角色', () => {
  const handCard = card({name: '手牌突击', cls: '突击'});
  const cooling = card({name: '冷却突击', cls: '突击', cd: 2});
  const state = createBattle([handCard, cooling], {enemies: [enemy()]});
  const handInState = state.hand.find(item => item.name === '手牌突击');
  const coolingInState = state.hand.find(item => item.name === '冷却突击');
  state.rest.push(coolingInState);
  state.hand = state.hand.filter(item => item !== coolingInState);
  coolingInState.cd = 2;
  assert.deepEqual(swapCandidates(state, handInState), []);
  assert.equal(swapCard(state, handInState.uid).ok, false, '冷却中不能换入');
  coolingInState.cd = 0;
  assert.deepEqual(swapCandidates(state, handInState).map(item => item.name), ['冷却突击']);
  assert.equal(swapCard(state, handInState.uid).ok, true);
  assert.equal(state.hand.some(item => item.name === '冷却突击'), true);
});

test('休整区角色不能发动连携技', () => {
  const state = createBattle([chainCard()], {enemies: [enemy()]});
  const cardInHand = state.hand[0];
  state.chainPoints = 1;
  discardCards(state, [cardInHand.uid]);
  assert.equal(triggerChain(state, cardInHand.uid).ok, false);
});

test('连携点初始为 0，每回合 +1 且不超过上限；标记只保留上限内数量', () => {
  const state = createBattle(deckOf(), {enemies: [enemy()]});
  assert.equal(state.chainPoints, 0);
  endTurn(state);
  assert.equal(state.chainPoints, 1);
  state.chainPoints = CHAIN_POINT_CAP;
  state.marks['战术'] = MARK_CAP;
  endTurn(state);
  assert.equal(state.chainPoints, CHAIN_POINT_CAP);
  assert.equal(state.marks['战术'], MARK_CAP);
  assert.equal(state.chainCount, 0);
});

test('特殊部署不消耗出牌机会，也不产生连携点与标记', () => {
  const specialCard = instantCard({
    name: '特殊部署测试', cost: 1,
    skill: {kind: 'instant', effect: {type: 'mark', mark: '战术', amount: 1}},
    talents: [{name: '部署点数', desc: '', mod: {}, trigger: {on: 'play', effect: {type: 'points', amount: 1}}}],
  });
  const state = createBattle([specialCard], {enemies: [enemy()], startCost: 10});
  state.actions.play = 0;
  state.specialDeploys = [state.hand[0].uid];
  assert.equal(specialDeployReady(state, state.hand[0]), true);
  const points = state.chainPoints;
  const marks = state.marks['战术'];
  assert.equal(playCard(state, state.hand[0].uid, 0, {special: true}).ok, true);
  assert.equal(state.actions.play, 0, '特殊部署不消耗出牌次数');
  assert.equal(state.chainPoints, points);
  assert.equal(state.marks['战术'], marks);
  assert.equal(specialDeployReady(state, state.rest[state.rest.length - 1]), false);
});

// ---------------------------------------------------------------------------
// 蔓迪：档案、天赋、技能与连携
// ---------------------------------------------------------------------------

test('蔓迪档案：六星先锋·指挥员，数值/费用/阵营/三技能，默认携带驻场技能', () => {
  const mandy = buildProfile(roster.find(item => item.name === '蔓迪'), 3, {});
  assert.equal(mandy.cls, '先锋');
  assert.equal(mandy.branch, '指挥员');
  assert.equal(mandy.cost, 4);
  assert.equal(mandy.maxHp, 1030);
  assert.equal(mandy.atk, 415);
  assert.equal(mandy.def, 200);
  assert.equal(mandy.res, 0);
  assert.equal(mandy.faction, '星校教师组');
  assert.deepEqual(mandy.talents.map(item => item.name), ['乐理直觉', '教学经验']);
  assert.deepEqual(mandy.skills.map(item => item.name), ['应急批改', '平行五度', '声部法则']);
  assert.equal(mandy.chain.name, '配器辨识');
  assert.equal(mandy.skill.name, '平行五度');
  assert.equal(mandy.skill.kind, 'resident');
});

test('蔓迪天赋一：费用高于自身的角色费用 -2；手牌费用最高时其他干员攻击 +5%', () => {
  const state = createBattle([
    mandyProfile(), card({name: '高费角色', cost: 5, atk: 20}), card({name: '低费角色', cost: 2, atk: 20}), ...deckOf(11, {cost: 2}),
  ], {enemies: [enemy()]});
  const mandy = state.hand[0];
  const expensive = state.hand.find(item => item.name === '高费角色');
  const cheap = state.hand.find(item => item.name === '低费角色');
  assert.equal(effectiveCost(expensive), 3);
  assert.equal(effectiveCost(mandy), 4);
  assert.equal(effectiveAtk(cheap), 20);

  const state2 = createBattle([mandyProfile(), card({name: '低费角色', cost: 2, atk: 20}), ...deckOf(12, {cost: 2})], {enemies: [enemy()]});
  const mandy2 = state2.hand[0];
  const cheap2 = state2.hand.find(item => item.name === '低费角色');
  assert.equal(effectiveCost(mandy2), 3);
  assert.equal(effectiveAtk(cheap2), 21);
});

test('蔓迪天赋二：手牌费用最低时费用最高的 2 位干员费用 -1', () => {
  const state = createBattle([
    mandyProfile(), card({name: '五费', cost: 5}), card({name: '六费', cost: 6}), ...deckOf(11, {cost: 5}),
  ], {enemies: [enemy()]});
  const mandy = state.hand[0];
  const a = state.hand.find(item => item.name === '五费');
  const b = state.hand.find(item => item.name === '六费');
  assert.equal(effectiveCost(mandy), 4);
  assert.equal(effectiveCost(b), 3);
  assert.equal(effectiveCost(a), 2);
});

test('蔓迪技能三被动：第 1 回合自身费用为 0，下一回合恢复', () => {
  const state = createBattle([mandyProfile(2), ...deckOf(13, {cost: 2})], {enemies: [enemy()], startCost: 5});
  const mandy = state.hand[0];
  assert.equal(effectiveCost(mandy), 0);
  endTurn(state);
  assert.equal(effectiveCost(mandy), 3, '第 2 回合恢复 4 费，且为费用最高时 -1');
});

test('应急批改（瞬发）：打出后立刻触发并进入后备区；手牌驻场角色获得防御/法抗与免费部署效果', () => {
  const resident = card({name: '驻场同伴', cost: 2, def: 100});
  const low = instantCard({name: '低费瞬发', cost: 1});
  const high = instantCard({name: '高费瞬发', cost: 3});
  const state = createBattle([
    mandyProfile(0), resident, low, high, ...deckOf(10, {cost: 2}),
  ], {enemies: [enemy()], startCost: 30});
  const mandy = state.hand.find(item => item.mandy);
  const residentInHand = state.hand.find(item => item.name === '驻场同伴');
  assert.equal(playCard(state, mandy.uid).ok, true);
  assert.equal(state.rest.includes(mandy), true, '瞬发技能角色进入后备区');
  assert.equal(state.battle.filter(Boolean).length, 0);
  assert.equal(effectiveDef(residentInHand), 105);
  assert.equal(effectiveRes(residentInHand), 4);
  assert.equal(state.hand.find(item => item.name === '高费瞬发').deployEffects.some(effect => effect.kind === 'freeDeploy'), true);
  assert.equal(state.hand.find(item => item.name === '低费瞬发').deployEffects.some(effect => effect.kind === 'freeDeploy'), false);

  // 可叠加三次：召回/重置出牌机会后再次打出（瞬发技能冷却手动归零）。
  for (let i = 0; i < 2; i += 1) {
    debugRecallRest(state, mandy.uid);
    mandy.skillCd = 0;
    debugAddPlay(state, 1);
    assert.equal(playCard(state, mandy.uid).ok, true);
  }
  assert.ok(Math.abs(effectiveDef(residentInHand) - 115) < 1e-9, '三次 +5% 叠加');
  assert.equal(effectiveRes(residentInHand), 12);
  debugRecallRest(state, mandy.uid);
  mandy.skillCd = 0;
  debugAddPlay(state, 1);
  playCard(state, mandy.uid);
  assert.ok(Math.abs(effectiveDef(residentInHand) - 115) < 1e-9, '不超过三次');
});

test('平行五度（驻场）：初动2/回转3/冷却5；瞬发手牌攻击+12%；最低费瞬发回手并触发协同攻击', () => {
  const state = createBattle([
    mandyProfile(1), instantCard({name: '低费瞬发', cost: 1, atk: 20}), instantCard({name: '高费瞬发', cost: 2, atk: 20}), ...deckOf(11, {cost: 2}),
  ], {enemies: [enemy({name: '前排', maxHp: 5000}), enemy({name: '后排', maxHp: 5000})], startCost: 20, protectionHp: 6000});
  const mandy = state.hand.find(item => item.mandy);
  const low = state.hand.find(item => item.name === '低费瞬发');
  const high = state.hand.find(item => item.name === '高费瞬发');
  assert.equal(playCard(state, mandy.uid, 0).ok, true);
  const unit = state.battle.find(item => item?.uid === mandy.uid);
  assert.equal(unit.sp, 2);
  assert.equal(unit.spMax, 3);
  state.enemies[1].statuses.push({name: '攻击削弱', stat: 'atk', amount: -5, turns: 2, kind: 'debuff'});
  endTurn(state);
  assert.equal(unit.sp, 3);
  assert.equal(skillReady(state, unit).ready, true);
  assert.equal(activateSkill(state, unit.uid).ok, true);
  assert.equal(unit.skillCd, 5);
  assert.ok(Math.abs(effectiveAtk(low) - 22.4) < 1e-9);
  assert.ok(Math.abs(effectiveAtk(high) - 22.4) < 1e-9);
  assert.equal(low.deployEffects.some(effect => effect.kind === 'parallel'), true);
  assert.equal(high.deployEffects.some(effect => effect.kind === 'parallel'), false);
  debugAddPlay(state, 1);
  const hpBefore = state.enemies[0].hp;
  assert.equal(playCard(state, low.uid).ok, true);
  assert.equal(state.hand.includes(low), true);
  assert.equal(state.enemies[0].hp, hpBefore - 540 * 3);
  assert.equal(state.enemies[0].statuses.some(status => status.name === '攻击削弱' && status.turns === 3), true);
});

test('声部法则（瞬发）：回手、特殊部署、手牌属性提升与衰减', () => {
  const state = createBattle([
    mandyProfile(2), card({name: '高攻', atk: 500, cost: 1}), card({name: '高防', def: 300, cost: 1}),
    card({name: '高法抗', res: 10, cost: 1}), ...deckOf(10, {cost: 1}),
  ], {enemies: [enemy()], startCost: 20});
  const mandy = state.hand.find(item => item.mandy);
  const highAtk = state.hand.find(item => item.name === '高攻');
  const highDef = state.hand.find(item => item.name === '高防');
  const highRes = state.hand.find(item => item.name === '高法抗');
  assert.equal(effectiveCost(mandy), 0, '第 1 回合被动');
  assert.equal(playCard(state, mandy.uid).ok, true);
  assert.equal(state.hand.includes(mandy), true, '首次部署后回到手牌区');
  assert.equal(state.actions.play, 0);
  assert.equal(specialDeployReady(state, mandy), true);
  assert.equal(mandy.deployEffects.length, 0);
  assert.equal(mandy.skillCd, 3);
  assert.equal(mandy.costMods.some(mod => mod.set === 6), true);
  const statusOf = (target, key) => target.statuses.find(status => status.key === key);
  assert.equal(statusOf(highAtk, 'mandy-voice-atk')?.amount, 0.5);
  assert.equal(statusOf(highDef, 'mandy-voice-def')?.amount, 0.5);
  assert.equal(statusOf(highRes, 'mandy-voice-res')?.amount, 5);
  assert.equal(highAtk.deployEffects.some(effect => effect.kind === 'costGainHalf'), true);

  // 特殊部署：不消耗出牌次数，只能蔓迪；技能冷却中也无法再次触发。
  const points = state.chainPoints;
  const marks = state.marks['战术'];
  const other = state.hand.find(item => item.name === '高攻');
  assert.equal(playCard(state, other.uid, 0, {special: true}).ok, false);
  assert.equal(playCard(state, mandy.uid, 0, {special: true}).ok, true);
  assert.equal(state.actions.play, 0);
  assert.equal(state.rest.includes(mandy), true);
  assert.equal(state.chainPoints, points);
  assert.equal(state.marks['战术'], marks);

  // 手牌强化持续 2 回合，逐回合衰减。
  endTurn(state);
  assert.equal(statusOf(highAtk, 'mandy-voice-atk')?.amount, 0.25);
  endTurn(state);
  assert.equal(statusOf(highAtk, 'mandy-voice-atk'), undefined);
});

test('配器辨识：连携点耗尽时可发动；产点/产标记/回费/最高属性角色降费，可叠加', () => {
  const state = createBattle([
    mandyProfile(), card({name: '最高攻', atk: 500, cost: 2}), card({name: '最高防', def: 300, cost: 2}),
    card({name: '最高血', maxHp: 9999, cost: 2}), ...deckOf(10, {cost: 1}),
  ], {enemies: [enemy()], startCost: 5});
  const mandy = state.hand.find(item => item.mandy);
  const atkCard = state.hand.find(item => item.name === '最高攻');
  const defCard = state.hand.find(item => item.name === '最高防');
  const hpCard = state.hand.find(item => item.name === '最高血');
  assert.equal(state.chainPoints, 0, '开局连携点 0，满足「所有连携点耗尽」');
  assert.equal(triggerChain(state, mandy.uid).ok, true);
  assert.equal(state.chainPoints, 1);
  assert.equal(state.marks['战术'], 1);
  assert.equal(state.marks['灵巧'], 1);
  assert.equal(state.marks['星校教师组'], 1);
  assert.equal(state.cost, 6);
  for (const target of [atkCard, defCard, hpCard]) {
    assert.equal(target.costMods.some(mod => mod.id === 'mandy-chain'), true);
  }
  assert.equal(triggerChain(state, mandy.uid).ok, false, '同一回合不能再次发动');
  endTurn(state);
  state.marks['迅捷'] = 1;
  assert.equal(triggerChain(state, mandy.uid).ok, true, '下一回合用迅捷发动');
  assert.equal(atkCard.costMods.filter(mod => mod.id === 'mandy-chain').length, 2);
});

test('配器辨识：有迅捷时优先消耗迅捷，每回合限一次', () => {
  const state = createBattle([mandyProfile(), ...deckOf(12, {cost: 1})], {enemies: [enemy()]});
  const mandy = state.hand.find(item => item.mandy);
  state.chainPoints = 0;
  state.marks['迅捷'] = 1;
  assert.equal(triggerChain(state, mandy.uid).ok, true);
  assert.equal(state.marks['迅捷'], 0);
  assert.equal(state.chainCount, 1);
  assert.equal(mandy.chainCd, 1);
});

test('连携技不会因使用进入休整区，且费用不足/标记不足时被拒绝', () => {
  const finisher = chainCard({cost: {points: 1, fee: 1, marks: {战术: 1}}, effect: {type: 'damage', amount: 500}});
  const state = createBattle([finisher], {enemies: [enemy()], startCost: 0});
  state.chainPoints = 1;
  assert.equal(triggerChain(state, state.hand[0].uid).ok, false);
  state.cost = 10;
  assert.equal(triggerChain(state, state.hand[0].uid).ok, false);
  state.marks['战术'] = 1;
  assert.equal(triggerChain(state, state.hand[0].uid).ok, true);
  assert.equal(state.rest.includes(state.hand[0]), false, '连携不改变角色所在区域');
  assert.equal(state.battle.includes(state.hand[0]), false);
});

test('调试功能可局内切换角色技能；正式战斗中不能切换', () => {
  const skills = [
    {name: '驻场技能', kind: 'resident', spCost: 4, initialSp: 1, text: '', effect: null},
    {name: '瞬发技能', kind: 'instant', text: '', effect: null},
  ];
  const state = createBattle([card({name: '双技能', skills, skill: skills[0], carried: 0})], {enemies: [enemy()], startCost: 5});
  const unit = state.hand[0];
  assert.equal(setCarriedSkill(state, unit.uid, 1).ok, false);
  assert.equal(debugSetSkill(state, unit.uid, 1).ok, true);
  assert.equal(unit.skill.kind, 'instant');
});

test('撤退场上角色进入后备区；调试召回可以把场上角色召回手牌', () => {
  const state = createBattle([card({name: '场上一号', skill: {name: '驻场', kind: 'resident', spCost: 4, initialSp: 0, spMode: 'auto', text: '', effect: null}})], {enemies: [enemy()]});
  playCard(state, state.hand[0].uid, 0);
  const unit = state.battle[0];
  assert.equal(debugRecallField(state, unit.uid).ok, true);
  assert.equal(state.battle[0], null);
  assert.equal(state.hand.includes(unit), true);
});
