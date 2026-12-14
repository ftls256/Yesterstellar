import {operatorPortrait} from './gacha.js';

export const MAX_LEVELS = {3:60, 4:70, 5:80, 6:90};
const BASE_COST = {3:800, 4:1000, 5:1500, 6:2000};
const GROWTH = {3:2, 4:3, 5:5, 6:7};

export const maxLevelFor = item => MAX_LEVELS[item?.stars] || 60;

export function levelFor(state, item) {
  const max = maxLevelFor(item);
  const value = Number(state?.levels?.[item.name]);
  return Number.isInteger(value) ? Math.min(max, Math.max(1, value)) : 1;
}

export function levelCost(stars, level) {
  const base = BASE_COST[stars] || BASE_COST[3];
  const growth = GROWTH[stars] || GROWTH[3];
  return Math.round(base + growth * Math.max(0, level - 1) ** 2);
}

export function levelUpCost(stars, from, to) {
  let total = 0;
  for (let level = Math.max(1, from); level < to; level++) total += levelCost(stars, level);
  return total;
}

export function isMaxLevel(state, item) {
  return levelFor(state, item) >= maxLevelFor(item);
}

export function romanBreakthrough(value) {
  const count = Math.max(0, Math.min(5, Number(value) || 0));
  return ['∅', 'I', 'II', 'III', 'IV', 'V'][count];
}

export function isAwakened(state, item) {
  return Boolean(item?.awakenedPortrait) && isMaxLevel(state, item);
}

const MAX_LEVEL_PRODUCTION = {3:15, 4:25, 5:35, 6:45};

export function levelProductionBonus(state, item) {
  const level = levelFor(state, item);
  const max = maxLevelFor(item);
  if (level <= 1 || max <= 1) return 0;
  const cap = MAX_LEVEL_PRODUCTION[item.stars] || MAX_LEVEL_PRODUCTION[3];
  return cap * (level - 1) / (max - 1);
}

const SKIN_STORE = 'gachamu-character-skins';

export function selectedSkin(name) {
  try {
    const map = JSON.parse(localStorage.getItem(SKIN_STORE) || '{}');
    return map[name] === 'default' || map[name] === 'awakened' ? map[name] : null;
  } catch { return null; }
}

export function setSelectedSkin(name, variant) {
  if (variant !== 'default' && variant !== 'awakened') return;
  try {
    const map = JSON.parse(localStorage.getItem(SKIN_STORE) || '{}');
    map[name] = variant;
    localStorage.setItem(SKIN_STORE, JSON.stringify(map));
  } catch {}
}

export function displayPortrait(state, item) {
  const selected = selectedSkin(item.name);
  if (selected === 'awakened' && isAwakened(state, item)) return item.awakenedPortrait;
  if (selected === 'default') return operatorPortrait(item);
  return isAwakened(state, item) ? item.awakenedPortrait : operatorPortrait(item);
}
