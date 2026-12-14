import {roster} from './gacha.js';
import {maxLevelFor} from './levels.js';

// 卡牌战斗：职业、角色档案与敌人配置。
export const CLASSES = ['先锋','突击','重装','辅助','特种'];

export const CLASS_INFO = {
  先锋: {type:'驻场', cost:1, hp:72, atk:9, spMax:4, cooldown:1, blurb:'低费回费，出牌节奏的基础'},
  突击: {type:'驻场', cost:3, hp:64, atk:19, spMax:4, cooldown:2, blurb:'高费高伤，负责主要输出'},
  重装: {type:'驻场', cost:3, hp:132, atk:8, spMax:5, cooldown:3, blurb:'承担保护目标的单体压力'},
  辅助: {type:'瞬发', cost:2, hp:52, atk:6, spMax:0, cooldown:1, blurb:'治疗、减冷却与增益'},
  特种: {type:'瞬发', cost:3, hp:58, atk:7, spMax:0, cooldown:1, blurb:'召回休整区角色，调度核心'},
};

const DECK_CLASSES = ['先锋','突击','重装','辅助','突击','特种','重装','先锋','突击','辅助','重装','特种','突击','先锋'];

const CLASS_OVERRIDES = {
  '烬桢': '重装',
  '闲凌': '突击',
  '蔓迪': '辅助',
  '复律': '先锋',
  '云蛛': '突击',
};

export function classFor(item, index) {
  return CLASS_OVERRIDES[item.name] || DECK_CLASSES[index % DECK_CLASSES.length];
}

function scaleFor(stars) {
  return 1 + Math.max(0, stars - 5) * 0.18;
}

function playSkill(cls, stars) {
  const bonus = Math.round((stars - 4) * 2);
  switch (cls) {
    case '先锋': return {name:'共鸣号令', kind:'play', text:`出牌触发：回复 1 点费用，自身攻击 +${bonus||1}`, effect:{type:'cost', amount:1, buff:bonus||1}};
    case '突击': return {name:'突进斩', kind:'play', text:`出牌触发：对最前方敌人造成 ${16+bonus} 点伤害`, effect:{type:'damage', amount:16+bonus}};
    case '重装': return {name:'壁垒展开', kind:'play', text:'出牌触发：治疗自身 24 点，保护目标回复 12 点', effect:{type:'guard', self:24, protection:12}};
    case '辅助': return {name:'和声修复', kind:'play', text:'出牌触发：治疗最需要的友方 26 点，并使其冷却 -1', effect:{type:'heal', amount:26+bonus, cd:1}};
    case '特种': return {name:'战术召回', kind:'play', text:'出牌触发：从休整区召回 1 名冷却完毕的角色到手牌', effect:{type:'recall'}};
    default: return {name:'共鸣', kind:'play', text:'出牌触发：回复 1 点费用', effect:{type:'cost', amount:1}};
  }
}

function autoSkill(cls, stars) {
  const bonus = Math.round((stars - 4) * 2);
  switch (cls) {
    case '先锋': return {name:'冲锋号角', kind:'auto', text:'技力满：回复 2 点费用', effect:{type:'cost', amount:2}};
    case '突击': return {name:'连段回响', kind:'auto', text:`技力满：对最前方敌人造成 ${22+bonus} 点伤害`, effect:{type:'damage', amount:22+bonus}};
    case '重装': return {name:'不落壁垒', kind:'auto', text:'技力满：治疗自身 20 点，保护目标回复 18 点', effect:{type:'guard', self:20, protection:18}};
    default: return {name:'共鸣', kind:'auto', text:'技力满：回复 1 点费用', effect:{type:'cost', amount:1}};
  }
}

function ultimateSkill(cls) {
  switch (cls) {
    case '先锋': return {name:'终律号令', kind:'play', text:'出牌触发：回复 2 点费用，自身攻击 +4', effect:{type:'cost', amount:2, buff:4}};
    case '突击': return {name:'星陨连斩', kind:'play', text:'出牌触发：对最前方敌人造成 40 点伤害', effect:{type:'damage', amount:40}};
    case '重装': return {name:'不动壁垒', kind:'play', text:'出牌触发：治疗自身 30 点，保护目标回复 20 点', effect:{type:'guard', self:30, protection:20}};
    case '辅助': return {name:'共鸣合奏', kind:'play', text:'出牌触发：治疗最需要的友方 34 点，并使其冷却 -1', effect:{type:'heal', amount:34, cd:1}};
    case '特种': return {name:'双生召回', kind:'play', text:'出牌触发：从休整区召回 1 名冷却完毕的角色到手牌', effect:{type:'recall'}};
    default: return {name:'终律', kind:'play', text:'出牌触发：回复 2 点费用', effect:{type:'cost', amount:2}};
  }
}

function skillsFor(cls, stars, index, level, maxLevel) {
  const useAuto = (cls === '突击' || cls === '先锋') && index % 2 === 1;
  const skills = [{...(useAuto ? autoSkill(cls, stars) : playSkill(cls, stars)), unlockLevel:1}];
  if (stars >= 4) {
    skills.push({...(useAuto ? playSkill(cls, stars) : autoSkill(cls, stars)), unlockLevel:Math.ceil(maxLevel / 3)});
  }
  if (stars >= 6) {
    skills.push({...ultimateSkill(cls), unlockLevel:Math.ceil(maxLevel * 2 / 3)});
  }
  return skills;
}

function talentsFor(cls, stars) {
  const first = {
    name: '共鸣体质',
    desc: '生命上限 +10%',
    mod: {hp: .1},
  };
  if (stars < 5) return [first];
  const second = cls === '突击'
    ? {name:'锐意', desc:'攻击 +12%', mod:{atk:.12}}
    : cls === '重装'
      ? {name:'守势', desc:'生命上限 +14%', mod:{hp:.14}}
      : {name:'余响', desc:'攻击 +8%', mod:{atk:.08}};
  return [first, second];
}

export function buildProfile(item, index, progress = {}) {
  const cls = classFor(item, index);
  const info = CLASS_INFO[cls];
  const scale = scaleFor(item.stars);
  const talents = talentsFor(cls, item.stars);
  const maxLevel = maxLevelFor(item);
  const rawLevel = Number(progress.levels?.[item.name]);
  const level = Number.isFinite(rawLevel) && rawLevel >= 1 ? Math.min(maxLevel, Math.floor(rawLevel)) : 1;
  const breakthrough = Math.min(5, Math.max(0, Number(progress.breakthroughs?.[item.name]) || 0));
  const skills = skillsFor(cls, item.stars, index, level, maxLevel);
  let hpRate = 0, atkRate = 0;
  for (const talent of talents) {
    hpRate += talent.mod?.hp || 0;
    atkRate += talent.mod?.atk || 0;
  }
  return {
    name: item.name,
    stars: item.stars,
    role: item.role,
    portrait: item.portrait || (item.theme === 'programming' ? 'java-character.webp' : 'character.webp'),
    limited: !!item.limited,
    cls,
    type: info.type,
    cost: info.cost,
    level,
    breakthrough,
    maxHp: Math.round(info.hp * scale * (1 + hpRate)),
    atk: Math.round(info.atk * scale * (1 + atkRate)),
    def: Math.max(1, Math.round(info.hp / 9 * scale)),
    spMax: info.spMax,
    cooldown: info.cooldown,
    talents,
    skills,
    skill: skills[0],
  };
}

// 优先使用已获得角色，不足 14 人时按星级从高到低补齐，保证测试可玩。
export function buildDeck(collection = {}, progress = {}) {
  const owned = roster.filter(item => collection[item.name]);
  const rest = roster.filter(item => !collection[item.name]).sort((a, b) => b.stars - a.stars);
  return [...owned, ...rest].slice(0, 14).map((item, index) => buildProfile(item, index, progress));
}

export const ENEMIES = [
  {name:'残响·游荡者', kind:'普通', maxHp:120, atk:13, trait:'单体攻击'},
  {name:'残响·守卫', kind:'精英', maxHp:190, atk:17, trait:'群体攻击', aoe:true},
  {name:'残响·主脑', kind:'领袖', maxHp:280, atk:23, trait:'多段攻击', multi:2},
];
