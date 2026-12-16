import test from 'node:test';
import assert from 'node:assert/strict';
import {roster, fullRoster} from './gacha.js';
import {MAX_LEVELS, maxLevelFor, levelCost, levelUpCost, levelFor, isAwakened} from './levels.js';

test('max level rises with rarity', () => {
  assert.deepEqual(MAX_LEVELS, {3:60, 4:70, 5:80, 6:90});
  const six = roster.find(item=>item.stars===6);
  const five = fullRoster.find(item=>item.stars===5);
  assert.ok(maxLevelFor(six) > maxLevelFor(five));
});

test('level costs grow monotonically', () => {
  for (const stars of [3,4,5,6]) {
    for (let level=2; level<maxLevelFor({stars}); level++) {
      assert.ok(levelCost(stars, level) > levelCost(stars, level-1));
    }
  }
});

test('six-star one-to-max costs just under two million', () => {
  const total = levelUpCost(6, 1, 90);
  assert.ok(total < 2_000_000, `total ${total}`);
  assert.ok(total > 1_500_000, `total ${total}`);
});

test('levels default to one and clamp to max', () => {
  const item = fullRoster.find(x=>x.stars===5);
  assert.equal(levelFor({levels:{}}, item), 1);
  assert.equal(levelFor({levels:{[item.name]:999}}, item), 80);
  assert.equal(isAwakened({levels:{[item.name]:80}}, {...item, awakenedPortrait:'x'}), true);
});
