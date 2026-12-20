// Player account progression is independent of operator/card levels.
export const MAX_PLAYER_LEVEL = 100;
export const PLAYER_BATTLE_EXPERIENCE = Object.freeze({'普通关': 100, '精英关': 180, 'Boss关': 300});
export const playerLevelCost = level => level >= MAX_PLAYER_LEVEL ? 0 : 100 + 50 * Math.max(0, level - 1);
export const MAX_PLAYER_EXPERIENCE = 100 * (MAX_PLAYER_LEVEL - 1) + 25 * (MAX_PLAYER_LEVEL - 1) * (MAX_PLAYER_LEVEL - 2);

export function normalizePlayerExperience(value) {
  return Number.isSafeInteger(value) && value >= 0 ? Math.min(value, MAX_PLAYER_EXPERIENCE) : 0;
}

export function playerProgress(player) {
  const totalExperience = normalizePlayerExperience(player?.experience);
  let level = 1, experience = totalExperience;
  while (level < MAX_PLAYER_LEVEL && experience >= playerLevelCost(level)) {
    experience -= playerLevelCost(level);
    level++;
  }
  const required = playerLevelCost(level);
  return {level, experience, required, totalExperience, maxed: level === MAX_PLAYER_LEVEL,
    ratio: required ? experience / required : 1};
}

export function addPlayerExperience(state, amount) {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new TypeError('玩家经验必须是非负整数');
  state.player ??= {name: '', avatar: null, experience: 0};
  const before = playerProgress(state.player);
  const gained = Math.min(amount, MAX_PLAYER_EXPERIENCE - before.totalExperience);
  state.player.experience = before.totalExperience + gained;
  const after = playerProgress(state.player);
  return {...after, gained, previousLevel: before.level, levelsGained: after.level - before.level};
}

export function battleExperienceFor(stage) {
  return stage?.id ? PLAYER_BATTLE_EXPERIENCE[stage.kind] || 0 : 0;
}
