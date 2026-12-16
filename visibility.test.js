import test from 'node:test';
import assert from 'node:assert/strict';

test('默认隐藏其他旧版低星：雷奇&雷迪与小高高可见且雷奇&雷迪为默认拥有，模板只存在于战斗和抽卡结果', async () => {
  delete globalThis.localStorage;
  const g = await import('./gacha.js?visibility=default');
  assert.equal(g.DEFAULT_OPERATOR, '雷奇&雷迪');
  assert.deepEqual(g.roster.map(item => item.name), ['复律', '烬桢', '闲凌', '蔓迪', '云蛛', '小高高', '雷奇&雷迪']);
  assert.deepEqual(g.initialState().collection, { '雷奇&雷迪': 1 });
  assert.equal(g.roster.some(item => item.name === '雷奇&雷迪'), true);
  for (const hidden of ['棍木', '滚木', '闪身步', '许馨元的琴房志异']) {
    assert.equal(g.roster.some(item => item.name === hidden), false, `${hidden} 应隐藏`);
  }
  assert.equal(g.roster.some(item => item.template), false, '模板不在普通名册中');
  assert.equal(g.templates.length, 15);
  assert.equal(g.templates.every(item => item.stars === 4), true);
  assert.equal(g.battleRoster.length, 7 + 15);
  assert.equal(g.poolOperators(g.CURRENT_POOL).length, 6);
  assert.equal(g.poolDrawOperators(g.CURRENT_POOL).filter(item => item.stars === 4).length, 15);
  assert.equal(g.poolDrawOperators(g.CURRENT_POOL).some(item => item.stars === 3), false);
});

test('开启老版四星五星角色后，旧版四星与五星重新出现，但旧版三星仍隐藏', async () => {
  const map = new Map([['yesterstellar-debug-legacy-v1', '1']]);
  globalThis.localStorage = {
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
  };
  try {
    const g = await import('./gacha.js?visibility=legacy');
    assert.equal(g.roster.some(item => item.name === '闪身步'), true);
    assert.equal(g.roster.some(item => item.name === '棍木·终场安可'), true);
    assert.equal(g.roster.some(item => item.name === '棍木'), false, '旧版三星保持隐藏');
    assert.equal(g.roster.some(item => item.template), false, '模板仍不在普通名册中');
    assert.equal(g.battleRoster.some(item => item.name === '棍木'), false);
    assert.equal(g.poolDrawOperators(g.CURRENT_POOL).some(item => item.name === '闪身步'), true);
    assert.equal(g.poolDrawOperators(g.CURRENT_POOL).some(item => item.name === '棍木'), false);
  } finally {
    delete globalThis.localStorage;
  }
});
