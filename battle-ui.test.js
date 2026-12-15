import test from 'node:test';
import assert from 'node:assert/strict';
import {unitBarsMarkup, changedHandFields} from './battle-ui.js';

test('生命与技力分别显示比例，3 点技力分为 3 份',()=>{
  const html=unitBarsMarkup({hp:50,maxHp:100,sp:2,spMax:3});
  assert.match(html,/width:50%/);
  assert.match(html,/width:66\.666/);
  assert.equal((html.match(/<i style=/g)||[]).length,2);
  assert.match(html,/aria-label="生命值"/);
  assert.match(html,/aria-label="技力"/);
});
test('技能发动时使用红色状态，零技力及越界数值不产生无效进度',()=>{
  assert.match(unitBarsMarkup({hp:100,maxHp:100,sp:0,spMax:3},true),/unit-sp is-active/);
  const html=unitBarsMarkup({hp:999,maxHp:100,sp:0,spMax:0});
  assert.match(html,/width:100%/);
  assert.match(html,/unit-sp is-empty/);
  assert.doesNotMatch(html,/NaN|Infinity/);
});

test('手牌变化按角色收集：移除的角色不残留，新进手牌不继承旧角色的闪光',()=>{
  const before=new Map([['deployed',{cost:3,def:100}],['kept',{cost:3,def:100}],['same',{cost:1,def:60}]]);
  const after=new Map([['kept',{cost:0,def:110}],['same',{cost:1,def:60}],['recalled',{cost:2,def:80}]]);
  const changes=changedHandFields(before,after);
  assert.equal(changes.length,1);
  assert.equal(changes[0].uid,'kept');
  assert.deepEqual(changes[0].fields,['cost','def']);
  assert.equal(changes[0].old.cost,3);
  assert.equal(changes[0].next.cost,0);
});
