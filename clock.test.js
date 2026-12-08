import test from 'node:test';
import assert from 'node:assert/strict';
import {offsetFromDateHeader, syncClock, isSynced, trustedNow, resetClockForTests, clockState, now} from './clock.js';
import {settleProduction} from './economy.js';
import {initialState} from './gacha.js';

const dateResponse = serverTime => ({
  ok: true,
  status: 200,
  headers: {get: name => (name.toLowerCase() === 'date' ? new Date(serverTime).toUTCString() : null)},
});

test('offsetFromDateHeader 取服务器与本机的差值并向下取整到秒', () => {
  const server = Date.parse('Wed, 09 Dec 2026 00:00:00 GMT');
  const started = server - 5700; // 本机比服务器慢 5.7 秒
  const offset = offsetFromDateHeader(new Date(server).toUTCString(), started, started + 200);
  assert.equal(offset, Math.floor((server - (started + 100)) / 1000) * 1000);
  assert.ok(offset >= 5000 && offset < 6000);
});

test('offsetFromDateHeader 对无效响应头返回 null', () => {
  assert.equal(offsetFromDateHeader('', 1, 2), null);
  assert.equal(offsetFromDateHeader('not a date', 1, 2), null);
  assert.equal(offsetFromDateHeader(undefined, 1, 2), null);
});

test('syncClock 成功时以 HEAD index.html 的 Date 头校准', async () => {
  resetClockForTests();
  const server = Date.now() + 4000;
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push([url, options.method]);
    return dateResponse(server);
  };
  assert.equal(await syncClock({fetchImpl}), true);
  assert.equal(isSynced(), true);
  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /^index\.html\?clock=\d+$/);
  assert.equal(calls[0][1], 'HEAD');
  assert.ok(Math.abs(trustedNow() - server) < 60000);
  assert.equal(clockState().synced, true);
});

test('syncClock 首个候选失败时回退到 package.json', async () => {
  resetClockForTests();
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push([url, options.method]);
    if (url.startsWith('index.html')) throw new Error('HEAD 不可用');
    return dateResponse(Date.now() + 3000);
  };
  assert.equal(await syncClock({fetchImpl}), true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1], 'GET');
  assert.match(calls[1][0], /^package\.json\?clock=\d+$/);
});

test('syncClock 全部失败时保持未校准，不信任本机时间', async () => {
  resetClockForTests();
  const fetchImpl = async () => { throw new Error('offline'); };
  assert.equal(await syncClock({fetchImpl}), false);
  assert.equal(isSynced(), false);
  assert.equal(trustedNow(), null);
  assert.match(clockState().error, /offline/);
});

test('校准后修改系统时钟不会改变游戏内时间', async () => {
  resetClockForTests();
  const server = Date.now() + 4000;
  await syncClock({fetchImpl: async () => dateResponse(server)});
  const before = now();
  const realNow = Date.now;
  Date.now = () => realNow() + 86_400_000;
  try {
    assert.ok(Math.abs(now() - before) < 5000);
    assert.ok(Math.abs(trustedNow() - server) < 60000);
  } finally {
    Date.now = realNow;
  }
});

test('已校准的会话在后续重连失败时保持可信', async () => {
  resetClockForTests();
  assert.equal(await syncClock({fetchImpl: async () => dateResponse(Date.now() + 2000)}), true);
  assert.equal(await syncClock({fetchImpl: async () => { throw new Error('offline'); }}), false);
  assert.equal(isSynced(), true);
  assert.ok(trustedNow() !== null);
});

test('未校准时间时不结算离线收益', () => {
  const state = initialState();
  state.deployed = ['这是我第二次编曲'];
  state.collection['这是我第二次编曲'] = 1;
  state.farmUpdatedAt = 1_000_000;
  state.jade = 0;
  assert.equal(settleProduction(state, null), 0);
  assert.equal(state.jade, 0);
  assert.equal(state.farmUpdatedAt, 1_000_000);
  // 提供可信时间后正常结算
  assert.ok(settleProduction(state, 1_000_000 + 3600_000) > 0);
});
