// 战斗引擎平衡自检：用默认编队/默认技能跑各关卡模拟战斗。
// 运行：node scripts/sim-battle.mjs
import {buildDeck, LEVELS, ENEMY_TYPES} from '../battle-data.js';
import {
  createBattle, playCard, swapCard, discardCards, endTurn, finishOverflow,
  activateSkill, skillReady, specialDeployReady, effectiveCost,
} from '../battle-engine.js';

function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function priority(card) {
  if (card.mandy) return 0;
  if (card.cls === '重装') return 1;
  if (card.cls === '突击') return 2;
  if (card.cls === '先锋') return 3;
  return 4;
}

function autoplay(seed, level) {
  const state = createBattle(buildDeck({}, {}), {
    enemies: level.enemies.map(name => ENEMY_TYPES[name]),
    startCost: 4,
    protectionHp: 6000,
    rng: lcg(seed),
  });
  let guard = 0;
  while (!['won', 'lost'].includes(state.phase) && state.turn <= 50 && guard < 1500) {
    guard += 1;
    if (state.phase === 'player') {
      // 手动开启已就绪的驻场技能。
      for (const unit of [...state.battle.filter(Boolean)]) {
        if (skillReady(state, unit).ready) activateSkill(state, unit.uid);
      }
      // 优先部署驻场角色，形成战线并开始普攻。
      while ((state.actions.play || 0) > 0) {
        const residents = state.hand.filter(card => card.skill?.kind === 'resident'
          && effectiveCost(card) <= state.cost && state.battle.some(unit => !unit));
        if (!residents.length) break;
        const pick = residents.sort((a, b) => priority(a) - priority(b) || effectiveCost(a) - effectiveCost(b))[0];
        const slot = state.battle.findIndex(unit => !unit);
        if (!playCard(state, pick.uid, slot).ok) break;
      }
      // 还有出牌机会时，打出瞬发技能角色。
      while ((state.actions.play || 0) > 0) {
        const instants = state.hand.filter(card => card.skill?.kind !== 'resident' && effectiveCost(card) <= state.cost);
        if (!instants.length) break;
        const pick = instants.sort((a, b) => effectiveCost(a) - effectiveCost(b))[0];
        if (!playCard(state, pick.uid, 0).ok) break;
      }
      // 特殊部署（如技能效果给出的免费部署）。
      for (const card of [...state.hand]) {
        if (!specialDeployReady(state, card) || effectiveCost(card) > state.cost) continue;
        const resident = card.skill?.kind === 'resident';
        const slot = state.battle.findIndex(unit => !unit);
        if (resident && slot < 0) continue;
        playCard(state, card.uid, resident ? slot : 0, {special: true});
      }
      endTurn(state);
    } else if (state.phase === 'overflow') {
      const extra = state.hand.length - 7;
      finishOverflow(state, state.hand.slice(0, Math.max(0, extra)).map(card => card.uid));
    }
  }
  return {result: state.phase, turns: state.turn};
}

const RUNS = 50;
const totals = {won: 0, lost: 0, stalemate: 0};
console.log('=== 默认编队（首发 7 / 后备 7，默认技能）模拟 ===');
for (const level of LEVELS) {
  const counts = {won: 0, lost: 0, stalemate: 0};
  const turns = [];
  for (let seed = 1; seed <= RUNS; seed += 1) {
    const {result, turns: t} = autoplay(seed, level);
    counts[result] += 1;
    turns.push(t);
  }
  totals.won += counts.won; totals.lost += counts.lost; totals.stalemate += counts.stalemate;
  const avg = (turns.reduce((sum, value) => sum + value, 0) / turns.length).toFixed(1);
  console.log(`${level.kind} ${level.name.padEnd(10)} 胜 ${String(counts.won).padStart(2)} / 负 ${String(counts.lost).padStart(2)} / 僵局 ${counts.stalemate} · 平均 ${avg} 回合`);
}
console.log(`\n总计：胜 ${totals.won} · 负 ${totals.lost} · 僵局 ${totals.stalemate}`);
if (totals.stalemate > 0) { console.error('存在僵局，请检查数值。'); process.exit(1); }
console.log('自检完成。');
