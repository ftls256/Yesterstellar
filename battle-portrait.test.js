import test from 'node:test';
import assert from 'node:assert/strict';
import {roster, CURRENT_POOL, poolPreviewPortrait} from './gacha.js';
import {buildDeck, buildProfile} from './battle-data.js';
import {createBattle, playCard} from './battle-engine.js';
import {displayPortrait, maxLevelFor, setSelectedSkin} from './levels.js';

test('战斗卡面跟随立绘选择，手牌、休整与部署保留相同立绘', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const storage = new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>storage.get(key) ?? null,
    setItem:(key,value)=>storage.set(key,value)
  }});
  try {
    const item = roster.find(x=>x.name==='复律');
    assert.ok(item.awakenedPortrait);
    const progress = {levels:{[item.name]:maxLevelFor(item)}};
    setSelectedSkin(item.name,'awakened');
    assert.equal(poolPreviewPortrait(item,CURRENT_POOL),item.awakenedPortrait);
    const deck = buildDeck({[item.name]:1},progress);
    assert.equal(deck[0].portrait,item.awakenedPortrait);
    assert.equal(deck[0].portrait,displayPortrait(progress,item));
    const battle = createBattle(deck);
    assert.equal(battle.hand[0].portrait,item.awakenedPortrait);
    const result = playCard(battle,battle.hand[0].uid,0);
    assert.equal(result.ok,true);
    assert.equal(battle.battle[0].portrait,item.awakenedPortrait);
    const restBattle = createBattle([...deck.slice(1,8),deck[0],...deck.slice(8)]);
    assert.equal(restBattle.rest.find(x=>x.name===item.name).portrait,item.awakenedPortrait);
    setSelectedSkin(item.name,'default');
    assert.equal(buildProfile(item,0,progress).portrait,item.portrait);
    assert.equal(poolPreviewPortrait(item,CURRENT_POOL),item.portrait, '全局立绘会覆盖卡池大图的默认配置');
    setSelectedSkin(item.name,'awakened');
    assert.equal(buildProfile(item,0,{levels:{[item.name]:1}}).portrait,item.portrait);
    storage.clear();
    assert.equal(buildProfile(item,0,progress).portrait,displayPortrait(progress,item));
  } finally {
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete globalThis.localStorage;
  }
});
