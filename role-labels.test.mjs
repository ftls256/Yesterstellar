import test from 'node:test';
import assert from 'node:assert/strict';
import {battleRoster} from './gacha.js';
import {buildProfile,roleLabelFor} from './battle-data.js';

test('profession labels match all actual battle profiles including templates',()=>{
  battleRoster.forEach((item,index)=>{
    const profile=buildProfile(item,index,{});
    assert.equal(roleLabelFor(item),`${profile.cls}·${profile.branch}`,item.name);
    assert.equal(roleLabelFor({...item,role:'过时的主题 / 标签'}),roleLabelFor(item),`snapshot ${item.name}`);
    assert.equal(roleLabelFor(item.name),roleLabelFor(item));
  });
});
test('new and reworked characters use their real professions',()=>{
  for(const [name,label] of [['复律','重装·铁卫'],['烬桢','辅助·护佑者'],['超人族','先锋·策士'],['闲凌','特种·调度者'],['蔓迪','先锋·指挥员']])
    assert.equal(roleLabelFor(name),label);
});
