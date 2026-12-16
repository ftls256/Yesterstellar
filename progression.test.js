import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, roster, fullRoster, acquireOperator, acquisitionReward, resetProgress} from './gacha.js';
import {restoreState} from './economy.js';
import {breakthrough, breakthroughCount, tokenCount, exchangeTokens, tokenReward, tokenExchangePlan, exchangeAllTokens} from './progression.js';

test('six acquisitions support exactly five manual breakthroughs, later copies can be exchanged once', () => {
  const state = initialState(), item = roster[0];
  acquireOperator(state,item);
  assert.throws(()=>breakthrough(state,item.name));
  for(let i=0;i<5;i++) { acquireOperator(state,item); breakthrough(state,item.name); }
  assert.equal(breakthroughCount(state,item.name),5);
  assert.equal(tokenCount(state,item.name),0);
  assert.throws(()=>breakthrough(state,item.name));
  assert.throws(()=>exchangeTokens(state,item));
  acquireOperator(state,item);
  const balance = state.advanced;
  exchangeTokens(state,item);
  assert.equal(state.advanced,balance+10);
  assert.equal(state.collection[item.name],7);
  assert.equal(tokenCount(state,item.name),0);
  assert.throws(()=>exchangeTokens(state,item));
  const restored=restoreState(JSON.parse(JSON.stringify(state)));
  assert.equal(tokenCount(restored,item.name),0);
  assert.equal(breakthroughCount(restored,item.name),5);
  assert.equal(breakthroughCount(resetProgress(restored,'history'),item.name),5);
  assert.equal(breakthroughCount(resetProgress(restored,'all'),item.name),0);
});
test('legacy copies become tokens and exchanges require five completed breakthroughs',()=>{
  const state=initialState(),item=roster[1];
  state.collection[item.name]=9;
  delete state.breakthroughs;delete state.exchangedTokens;
  const restored=restoreState(state);
  assert.equal(tokenCount(restored,item.name),8);
  assert.equal(breakthroughCount(restored,item.name),0);
  assert.throws(()=>exchangeTokens(restored,item));
  for(let i=0;i<5;i++)breakthrough(restored,item.name);
  assert.throws(()=>exchangeTokens(restored,item,4));
  exchangeTokens(restored,item,3);
  assert.equal(tokenCount(restored,item.name),0);
});
test('token conversion rates and low rarity acquisition rewards match all six tiers',()=>{
  assert.deepEqual([1,2,3,4,5,6].map(tokenReward),[
    {currency:'ordinary',amount:1},{currency:'ordinary',amount:1},{currency:'ordinary',amount:5},
    {currency:'advanced',amount:1},{currency:'advanced',amount:5},{currency:'advanced',amount:10},
  ]);
  for(const stars of [1,2]) {
    assert.deepEqual(acquisitionReward(stars,1),{currency:'advanced',amount:1});
    for(const count of [2,6,7,100])assert.deepEqual(acquisitionReward(stars,count),{currency:'ordinary',amount:1});
  }
});
test('restore clamps invalid progression to earned copies',()=>{
  const state=initialState(),name=roster[0].name;
  state.collection[name]=3;state.breakthroughs[name]=99;state.exchangedTokens[name]=999;
  const restored=restoreState(state);
  assert.equal(restored.breakthroughs[name],2);
  assert.equal(restored.exchangedTokens[name],0);
  assert.equal(tokenCount(restored,name),0);
});

test('bulk exchange consumes every eligible token only after an unchanged preview',()=>{
  const state=initialState();
  const items=[fullRoster.find(x=>x.stars===6),fullRoster.find(x=>x.stars===4),fullRoster.find(x=>x.stars===3)];
  for(const item of items) {state.collection[item.name]=9;state.breakthroughs[item.name]=5;}
  const unready=fullRoster.find(x=>x.stars===5);
  state.collection[unready.name]=10;
  const plan=tokenExchangePlan(state,fullRoster);
  assert.equal(plan.length,3);
  assert.equal(state.ordinary,0);
  assert.equal(state.advanced,0);
  const changed=structuredClone(state);
  changed.collection[items[0].name]++;
  const before=JSON.stringify(changed);
  assert.throws(()=>exchangeAllTokens(changed,fullRoster,plan),/已变化/);
  assert.equal(JSON.stringify(changed),before);
  assert.deepEqual(exchangeAllTokens(state,fullRoster,plan),{ordinary:15,advanced:33});
  for(const item of items)assert.equal(tokenCount(state,item.name),0);
  assert.equal(tokenCount(state,unready.name),9);
  assert.throws(()=>exchangeAllTokens(state,fullRoster,plan));
  const restored=restoreState(JSON.parse(JSON.stringify(state)));
  assert.equal(tokenExchangePlan(restored,fullRoster).length,0);
});
