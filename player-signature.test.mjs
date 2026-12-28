import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePlayerSignature, playerSignatureLength} from './player.js';
import {initialState, DEFAULT_OPERATOR} from './gacha.js';
import {restoreState} from './economy.js';

test('player signatures survive save restoration without changing progression', () => {
  const state = initialState();
  state.player = {name:'星河图书管理员', avatar:DEFAULT_OPERATOR, experience:780, signature:' 在图书馆里，收藏每一颗星。 '};
  const restored = restoreState(JSON.parse(JSON.stringify(state)), 0);
  assert.equal(restored.player.signature, '在图书馆里，收藏每一颗星。');
  assert.equal(restored.player.name, state.player.name);
  assert.equal(restored.player.avatar, state.player.avatar);
  assert.equal(restored.player.experience, 780);
});

test('single-line signatures enforce 60 weighted units with Chinese counting twice', () => {
  assert.equal(normalizePlayerSignature(null), '');
  assert.equal(normalizePlayerSignature({text:'wrong'}), '');
  assert.equal(normalizePlayerSignature(' a\nb\tc\r '), 'a b c');
  assert.equal(normalizePlayerSignature('a\r\nb\r\nc'), 'a b c');
  assert.equal(normalizePlayerSignature('星'.repeat(31)), '星'.repeat(30));
  assert.equal(normalizePlayerSignature('a'.repeat(61)), 'a'.repeat(60));
  assert.equal(playerSignatureLength('星河abc'), 7);
  assert.equal(normalizePlayerSignature('<b>星河</b>'), '<b>星河</b>');
});
