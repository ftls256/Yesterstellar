import {normalizePlayer} from './player.js';
import {addPlayerExperience, battleExperienceFor} from './player-progression.js';

// One settlement per battle instance. Read the latest save at victory so the
// reward cannot overwrite a newer avatar, name, inventory or currency balance.
export function createBattleExperienceSettlement(storage) {
  const settled = new WeakMap();
  return function settleBattleExperience(battle, stage) {
    if (!battle || battle.phase !== 'won') return null;
    if (settled.has(battle)) return settled.get(battle);
    const amount = battleExperienceFor(stage);
    if (!amount) return null;
    const store = storage || globalThis.localStorage;
    const saved = JSON.parse(store.getItem('gachamu-v1') || 'null');
    if (!saved || !Number.isSafeInteger(saved.total) || !saved.collection ||
        typeof saved.collection !== 'object' || Array.isArray(saved.collection) || !Array.isArray(saved.history)) {
      throw new Error('没有可用存档，玩家经验未保存');
    }
    saved.player = normalizePlayer(saved.player, saved.collection);
    const result = addPlayerExperience(saved, amount);
    store.setItem('gachamu-v1', JSON.stringify(saved));
    settled.set(battle, result);
    return result;
  };
}
