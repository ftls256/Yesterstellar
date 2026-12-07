import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeSaveFile, decodeSaveFile, saveFileName } from './save-codec.js';
import { initialState } from './gacha.js';
import { restoreState } from './economy.js';

test('encrypted .yst saves round-trip the full state and last login time', async () => {
  const state = initialState();
  state.total = 42; state.pity = 7; state.collection = { '棍木': 3 };
  state.lastLoginAt = 1700000000000;
  const bytes = await encodeSaveFile(state, 1700000005000);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(new TextDecoder().decode(bytes.subarray(0, 4)), 'YSTR');
  const payload = await decodeSaveFile(bytes);
  assert.equal(payload.exportedAt, 1700000005000);
  assert.equal(payload.lastLoginAt, 1700000000000);
  assert.equal(payload.state.lastLoginAt, 1700000000000);
  assert.equal(payload.state.total, 42);
  assert.deepEqual(payload.state.collection, { '棍木': 3 });
});

test('tampered or foreign files are rejected', async () => {
  const bytes = await encodeSaveFile(initialState());
  bytes[bytes.length - 1] ^= 0xff;
  await assert.rejects(() => decodeSaveFile(bytes), /存档解密失败/);
  await assert.rejects(() => decodeSaveFile(new Uint8Array(64)), /不是 Yesterstellar/);
  await assert.rejects(() => decodeSaveFile(new Uint8Array(0)), /存档文件不完整/);
});

test('save file names use the custom extension and timestamp', () => {
  assert.equal(saveFileName(new Date(2026, 11, 7, 9, 5)), 'Yesterstellar-20261207-0905.yst');
});

test('restoreState keeps the last login time and falls back to the production clock', () => {
  const state = initialState(); state.lastLoginAt = 123456; state.farmUpdatedAt = 120000;
  assert.equal(restoreState(JSON.parse(JSON.stringify(state)), 999).lastLoginAt, 123456);
  const legacy = initialState(); delete legacy.lastLoginAt; legacy.farmUpdatedAt = 120000;
  assert.equal(restoreState(legacy, 999).lastLoginAt, 120000);
});
