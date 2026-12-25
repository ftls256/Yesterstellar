import {battleRoster} from './gacha.js';
import {maxLevelFor, displayPortrait} from './levels.js';
import {CHARACTER_REWORKS} from './character-reworks.data.js';

// ============================================================================
// 卡牌战斗数据源：职业、分支、天赋、技能、连携技与敌人配置。
// 职业分支设计：
//   先锋 VAN：执旗手（持续恢复技力）、策士（手牌操作回费）、指挥员（手牌增益）、冲锋手（伤害回费）
//   突击 STR：近卫（物理）、术士（法术）、术战者（混伤·低攻）
//   重装 DEF：守护者（治疗）、铁卫（高防·反弹）
//   辅助 SUP：护佑者（群体治疗）、削弱者（削弱敌方）、吟游者（增益友方）
//   特种 SPE：调度者（召回）、情报官（扩展出牌/换牌）、炼金师（换牌/弃牌触发）
// 标记统计：战术（辅助与输出）、迅捷（先锋效果类）、灵巧（特种）、星校教师组（阵营类）。
// ============================================================================

export const CLASSES = ['先锋','突击','重装','辅助','特种'];

export const CLASS_INFO = {
  先锋: {cost:1, hp:1000, atk:420, def:180, res:0, spMax:4, cooldown:1, blurb:'低费回费，部署节奏的基础'},
  突击: {cost:3, hp:850, atk:900, def:110, res:0, spMax:4, cooldown:2, blurb:'高费高伤，负责主要输出'},
  重装: {cost:3, hp:2200, atk:220, def:480, res:10, spMax:5, cooldown:3, blurb:'承担保护目标的单体压力'},
  辅助: {cost:2, hp:900, atk:260, def:100, res:10, spMax:0, cooldown:1, blurb:'治疗、减冷却与增益'},
  特种: {cost:3, hp:850, atk:240, def:90, res:5, spMax:0, cooldown:1, blurb:'召回休整区角色，调度核心'},
};

export const BRANCH_INFO = {
  执旗手: '持续为全队恢复技力',
  策士: '通过手牌操作回复费用',
  指挥员: '对手牌区域角色施加增益',
  冲锋手: '通过造成伤害回复费用',
  近卫: '物理伤害输出',
  术士: '法术伤害输出',
  术战者: '混伤输出，攻击力较低',
  守护者: '治疗我方单位与保护目标',
  铁卫: '高防御，反弹敌人伤害',
  护佑者: '治疗多个我方单位',
  削弱者: '削弱敌方单位',
  吟游者: '为我方单位提供增益',
  调度者: '召回休整区冷却完毕的角色',
  情报官: '增加出牌与换牌机会',
  炼金师: '换牌、弃牌时触发特殊效果',
};

export const BRANCH_PATTERN = {
  先锋: ['执旗手','策士','指挥员','冲锋手'],
  突击: ['近卫','术士','术战者','近卫'],
  重装: ['守护者','铁卫','守护者'],
  辅助: ['护佑者','削弱者','护佑者'],
  特种: ['调度者','情报官','炼金师'],
};

export const BRANCH_OVERRIDES = {
  复律: '铁卫',
  烬桢: '护佑者',
  超人族: '策士',
  闲凌: '调度者',
  蔓迪: '指挥员',
  云蛛: '近卫',
  '空指针实习生': '炼金师',
  闪身步: '情报官',
  '许馨元的琴房志异': '吟游者',
  滚木: '铁卫',
  '芯片微光': '护佑者',
  '咖啡因补给站': '护佑者',
};

const DECK_CLASSES = ['先锋','突击','重装','辅助','突击','特种','重装','先锋','突击','辅助','重装','特种','突击','先锋'];

const CLASS_OVERRIDES = {
  '烬桢': '辅助',
  '闲凌': '特种',
  '蔓迪': '先锋',
  '复律': '重装',
  '超人族': '先锋',
  '云蛛': '突击',
};

// 分支所属职业：分支覆盖（BRANCH_OVERRIDES）决定职业，避免「重装·吟游者」这类错配。
const CLASS_OF_BRANCH = {
  执旗手: '先锋', 策士: '先锋', 指挥员: '先锋', 冲锋手: '先锋',
  近卫: '突击', 术士: '突击', 术战者: '突击',
  守护者: '重装', 铁卫: '重装',
  护佑者: '辅助', 削弱者: '辅助', 吟游者: '辅助',
  调度者: '特种', 情报官: '特种', 炼金师: '特种',
};

export function classFor(item, index) {
  const branch = BRANCH_OVERRIDES[item.name];
  if (branch && CLASS_OF_BRANCH[branch]) return CLASS_OF_BRANCH[branch];
  return CLASS_OVERRIDES[item.name] || DECK_CLASSES[index % DECK_CLASSES.length];
}

export function branchFor(item, index) {
  const override = BRANCH_OVERRIDES[item.name];
  if (override) return override;
  const cls = classFor(item, index);
  let ordinal = -1;
  for (let j = 0; j <= index; j += 1) {
    if (DECK_CLASSES[j % DECK_CLASSES.length] === cls) ordinal += 1;
  }
  const pattern = BRANCH_PATTERN[cls] || ['执旗手'];
  return pattern[Math.max(0, ordinal) % pattern.length];
}

export function roleLabelFor(item) {
  const name = typeof item === 'string' ? item : item?.name;
  const index = battleRoster.findIndex(entry => entry.name === name);
  const current = index >= 0 ? battleRoster[index] : item;
  if (!current || typeof current !== 'object') return '职业待确认';
  const override = CHARACTER_DATA[current.name];
  const cls = current.template ? current.cls : (override?.cls || classFor(current, Math.max(0,index)));
  const branch = current.template ? current.branch : (override?.branch || branchFor(current, Math.max(0,index)));
  return `${cls}·${branch}`;
}

// ---------------------------------------------------------------------------
// 通用模板
// ---------------------------------------------------------------------------

const scaleFor = stars => 1 + Math.max(0, stars - 5) * 0.18;
const bonus = stars => Math.round((stars - 4) * 45);
const atkBonus = stars => Math.max(20, bonus(stars));

const hpTalent = (rate = .1) => ({name: '共鸣体质', desc: `生命上限 +${Math.round(rate * 100)}%`, mod: {hp: rate}});
const atkTalent = (name = '锐意', rate = .12) => ({name, desc: `攻击 +${Math.round(rate * 100)}%`, mod: {atk: rate}});
const hpBigTalent = (name = '守势', rate = .14) => ({name, desc: `生命上限 +${Math.round(rate * 100)}%`, mod: {hp: rate}});

function triggeredTalent(name, desc, on, effect) {
  return {name, desc, mod: {}, trigger: {on, effect}};
}

// ---------------------------------------------------------------------------
// 分支数据
// ---------------------------------------------------------------------------

const BRANCH_DATA = {
  // ================= 先锋 VAN =================
  执旗手: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(triggeredTalent(
        '旗语常鸣', '回合开始时，场上所有友方技力 +1',
        'turnStart', {type: 'sp', amount: 1, target: 'field'}));
      return base;
    },
    skills(stars, maxLevel) {
      const list = [
        {name: '共鸣号令', kind: 'instant', text: `瞬发：回复 1 点费用，自身攻击 +${atkBonus(stars)}`, effect: {type: 'cost', amount: 1, buff: atkBonus(stars)}, unlockLevel: 1},
        {name: '冲锋号角', kind: 'resident', text: '驻场·技力满：回复 2 点费用', effect: {type: 'cost', amount: 2}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '终律号令', kind: 'instant', text: '瞬发：回复 2 点费用，自身攻击 +160', effect: {type: 'cost', amount: 2, buff: 160}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '旗语·列阵', text: '消耗 1 连携点：获得「迅捷」标记 +1。',
      cost: {points: 1},
      cooldown: 1,
      conditions: [],
      effect: {type: 'mark', mark: '迅捷', amount: 1},
    },
  },
  策士: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(triggeredTalent(
        '谋定后动', '该角色因换牌进入休整区时，回复 1 点费用',
        'swapOut', {type: 'cost', amount: 1}));
      return base;
    },
    skills(stars, maxLevel) {
      const list = [
        {name: '声东击西', kind: 'instant', text: `瞬发：回复 1 点费用，自身攻击 +${atkBonus(stars)}`, effect: {type: 'cost', amount: 1, buff: atkBonus(stars)}, unlockLevel: 1},
        {name: '运筹帷幄', kind: 'resident', text: '驻场·技力满：回复 2 点费用', effect: {type: 'cost', amount: 2}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '终律号令', kind: 'instant', text: '瞬发：回复 2 点费用，自身攻击 +160', effect: {type: 'cost', amount: 2, buff: 160}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '策应·转守为攻', text: '消耗 1 连携点与 2 点费用：回复 2 点费用，获得「迅捷」标记 +1。',
      cost: {points: 1, fee: 2},
      cooldown: 1,
      effect: {type: 'multi', effects: [{type: 'cost', amount: 2}, {type: 'mark', mark: '迅捷', amount: 1}]},
    },
  },
  指挥员: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(triggeredTalent(
        '令行禁止', '部署时，手牌中所有角色攻击 +40',
        'play', {type: 'buff', stat: 'atk', amount: 40, target: 'hand'}));
      return base;
    },
    skills(stars, maxLevel) {
      const list = [
        {name: '战地指令', kind: 'instant', text: '瞬发：手牌中所有角色攻击 +80', effect: {type: 'buff', stat: 'atk', amount: 80, target: 'hand'}, unlockLevel: 1},
        {name: '协同指令', kind: 'resident', text: '驻场·技力满：场上所有友方攻击 +80（2 回合）', effect: {type: 'buff', stat: 'atk', amount: 80, turns: 2, target: 'field'}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '总攻指令', kind: 'instant', text: '瞬发：手牌中所有角色攻击 +120，回复 1 点费用', effect: {type: 'multi', effects: [{type: 'buff', stat: 'atk', amount: 120, target: 'hand'}, {type: 'cost', amount: 1}]}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '旗语·预备', text: '消耗 1 连携点：手牌中所有角色攻击 +40，获得「迅捷」标记 +1。',
      cost: {points: 1},
      cooldown: 1,
      conditions: [],
      effect: {type: 'multi', effects: [{type: 'buff', stat: 'atk', amount: 40, target: 'hand'}, {type: 'mark', mark: '迅捷', amount: 1}]},
    },
  },
  冲锋手: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(triggeredTalent(
        '战意勃发', '该角色通过技能造成伤害时，回复 1 点费用',
        'damageDealt', {type: 'cost', amount: 1}));
      return base;
    },
    skills(stars, maxLevel) {
      const list = [
        {name: '突进斩', kind: 'instant', text: '瞬发：对最前方敌人造成攻击力 120% 的物理伤害', effect: {type: 'damage', atkScale: 1.2, damageType: '物理'}, unlockLevel: 1},
        {name: '连段回响', kind: 'resident', text: '驻场·技力满：对最前方敌人造成攻击力 150% 的物理伤害', effect: {type: 'damage', atkScale: 1.5, damageType: '物理'}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '星陨连斩', kind: 'instant', text: '瞬发：对最前方敌人造成攻击力 200% 的物理伤害，回复 1 点费用', effect: {type: 'multi', effects: [{type: 'damage', atkScale: 2.0, damageType: '物理'}, {type: 'cost', amount: 1}]}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '冲锋·决胜', text: '消耗 2 连携点与 1 个「迅捷」标记：对最前方敌人造成攻击力 220% 的物理伤害。',
      cost: {points: 2, marks: {迅捷: 1}},
      cooldown: 1,
      effect: {type: 'damage', atkScale: 2.2, damageType: '物理'},
    },
  },

  // ================= 突击 STR =================
  近卫: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(atkTalent());
      return base;
    },
    skills(stars, maxLevel) {
      const b = bonus(stars);
      const list = [
        {name: '突进斩', kind: 'instant', text: `瞬发：对最前方敌人造成攻击力 150% +${b} 的物理伤害`, effect: {type: 'damage', atkScale: 1.5, bonus: b, damageType: '物理'}, unlockLevel: 1},
        {name: '连段回响', kind: 'resident', text: '驻场·技力满：对最前方敌人造成攻击力 170% 的物理伤害', effect: {type: 'damage', atkScale: 1.7, damageType: '物理'}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '星陨连斩', kind: 'instant', text: '瞬发：对最前方敌人造成攻击力 240% 的物理伤害', effect: {type: 'damage', atkScale: 2.4, damageType: '物理'}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '刃起·先声', text: '消耗 1 连携点：对最前方敌人造成攻击力 90% 的物理伤害，获得「战术」标记 +1。',
      cost: {points: 1},
      cooldown: 1,
      conditions: [],
      effect: {type: 'multi', effects: [{type: 'damage', atkScale: .9, damageType: '物理'}, {type: 'mark', mark: '战术', amount: 1}]},
    },
  },
  术士: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(atkTalent());
      return base;
    },
    skills(stars, maxLevel) {
      const b = bonus(stars);
      const list = [
        {name: '灼烧律', kind: 'instant', text: `瞬发：对最前方敌人造成攻击力 160% +${b} 的法术伤害`, effect: {type: 'damage', atkScale: 1.6, bonus: b, damageType: '法术'}, unlockLevel: 1},
        {name: '星火燎原', kind: 'resident', text: '驻场·技力满：对最前方敌人造成攻击力 180% 的法术伤害', effect: {type: 'damage', atkScale: 1.8, damageType: '法术'}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '星陨坍缩', kind: 'instant', text: '瞬发：对最前方敌人造成攻击力 280% 的法术伤害', effect: {type: 'damage', atkScale: 2.8, damageType: '法术'}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '术式·坍缩', text: '消耗 1 连携点与 1 个「战术」标记：对最前方敌人造成攻击力 240% 的法术伤害。',
      cost: {points: 1, marks: {战术: 1}},
      cooldown: 1,
      effect: {type: 'damage', atkScale: 2.4, damageType: '法术'},
    },
  },
  术战者: {
    statMods: {atk: -.2},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(atkTalent());
      return base;
    },
    skills(stars, maxLevel) {
      const b = bonus(stars);
      const list = [
        {name: '双相斩', kind: 'instant', text: `瞬发：对最前方敌人造成攻击力 160% +${b} 的混合伤害`, effect: {type: 'damage', atkScale: 1.6, bonus: b, damageType: '混合'}, unlockLevel: 1},
        {name: '相位回响', kind: 'resident', text: '驻场·技力满：对最前方敌人造成攻击力 170% 的混合伤害', effect: {type: 'damage', atkScale: 1.7, damageType: '混合'}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '终相裁定', kind: 'instant', text: '瞬发：对最前方敌人造成攻击力 280% 的混合伤害', effect: {type: 'damage', atkScale: 2.8, damageType: '混合'}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '相位·迭进', text: '消耗 1 点费用：对最前方敌人造成攻击力 130% 的混合伤害，获得「战术」标记 +1。',
      cost: {fee: 1},
      cooldown: 1,
      effect: {type: 'multi', effects: [{type: 'damage', atkScale: 1.3, damageType: '混合'}, {type: 'mark', mark: '战术', amount: 1}]},
    },
  },

  // ================= 重装 DEF =================
  守护者: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(hpBigTalent());
      return base;
    },
    skills(stars, maxLevel) {
      const list = [
        {name: '壁垒展开', kind: 'instant', text: '瞬发：治疗自身 520 点，保护目标回复 260 点', effect: {type: 'guard', self: 520, protection: 260}, unlockLevel: 1},
        {name: '不落壁垒', kind: 'resident', text: '驻场·技力满：治疗自身 420 点，保护目标回复 360 点', effect: {type: 'guard', self: 420, protection: 360}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '不动壁垒', kind: 'instant', text: '瞬发：治疗自身 640 点，保护目标回复 420 点', effect: {type: 'guard', self: 640, protection: 420}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '守护·前哨', text: '消耗 1 连携点：治疗最需要的友方 200 点与保护目标 120 点，连携点 +1。',
      cost: {points: 1},
      cooldown: 1,
      conditions: [{text: '场上至少存在 2 名角色', requires: 'hasAlly'}],
      effect: {type: 'multi', effects: [{type: 'heal', amount: 200, target: 'lowest'}, {type: 'guard', protection: 120}, {type: 'points', amount: 1}]},
    },
  },
  铁卫: {
    statMods: {def: .3},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push({
        name: '铁壁反震', desc: '防御 +12%；受到攻击时反弹 40% 伤害',
        mod: {def: .12},
        trigger: {on: 'hit', effect: {type: 'reflect', ratio: .4}},
      });
      return base;
    },
    skills(stars, maxLevel) {
      const list = [
        {name: '壁垒展开', kind: 'instant', text: '瞬发：治疗自身 520 点，保护目标回复 260 点', effect: {type: 'guard', self: 520, protection: 260}, unlockLevel: 1},
        {name: '不落壁垒', kind: 'resident', text: '驻场·技力满：治疗自身 420 点，保护目标回复 360 点', effect: {type: 'guard', self: 420, protection: 360}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '不动壁垒', kind: 'instant', text: '瞬发：治疗自身 640 点，保护目标回复 420 点', effect: {type: 'guard', self: 640, protection: 420}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '铁壁·回响', text: '消耗 1 连携点与 1 个「战术」标记：治疗自身 400 点、保护目标 280 点，自身获得反弹 30% 状态（2 回合）。',
      cost: {points: 1, marks: {战术: 1}},
      cooldown: 1,
      effect: {type: 'multi', effects: [
        {type: 'guard', self: 400, protection: 280},
        {type: 'buff', name: '铁壁反震', flag: 'reflect', ratio: .3, turns: 2, target: 'self'},
      ]},
    },
  },

  // ================= 辅助 SUP =================
  护佑者: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(atkTalent('余响', .08));
      return base;
    },
    skills(stars, maxLevel) {
      const b = bonus(stars);
      const list = [
        {name: '和声修复', kind: 'instant', text: `瞬发：治疗最需要的友方 ${520 + b} 点，并使其冷却 -1`, effect: {type: 'heal', amount: 520 + b, target: 'lowest', cd: 1}, unlockLevel: 1},
        {name: '群体修复', kind: 'instant', text: '瞬发：治疗场上所有友方 240 点', effect: {type: 'heal', amount: 240, target: 'all'}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '共鸣合奏', kind: 'instant', text: '瞬发：治疗场上所有友方 360 点，并使休整区角色冷却 -1', effect: {type: 'heal', amount: 360, target: 'all', cd: 1}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '和声·起手', text: '消耗 1 连携点：治疗场上所有友方 160 点，获得「战术」标记 +1。',
      cost: {points: 1},
      cooldown: 1,
      conditions: [{text: '存在受伤的友方', requires: 'allyHurt'}],
      effect: {type: 'multi', effects: [{type: 'heal', amount: 160, target: 'all'}, {type: 'mark', mark: '战术', amount: 1}]},
    },
  },
  削弱者: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(triggeredTalent(
        '弱音', '部署时，最前方敌人攻击 -40（2 回合）',
        'play', {type: 'debuff', stat: 'atk', amount: 40, turns: 2, target: 'front'}));
      return base;
    },
    skills(stars, maxLevel) {
      const list = [
        {name: '失谐', kind: 'instant', text: '瞬发：最前方敌人攻击 -100（2 回合）', effect: {type: 'debuff', stat: 'atk', amount: 100, turns: 2, target: 'front'}, unlockLevel: 1},
        {name: '破律', kind: 'instant', text: '瞬发：最前方敌人攻击 -160（2 回合）', effect: {type: 'debuff', stat: 'atk', amount: 160, turns: 2, target: 'front'}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '静默', kind: 'instant', text: '瞬发：所有敌人攻击 -120（2 回合）', effect: {type: 'debuff', stat: 'atk', amount: 120, turns: 2, target: 'all'}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '失律·终章', text: '消耗 1 连携点与 1 个「战术」标记：最前方敌人攻击 -140（2 回合），并对其造成 200 点伤害。',
      cost: {points: 1, marks: {战术: 1}},
      cooldown: 1,
      effect: {type: 'multi', effects: [{type: 'debuff', stat: 'atk', amount: 140, turns: 2, target: 'front'}, {type: 'damage', amount: 200}]},
    },
  },
  吟游者: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(triggeredTalent(
        '余韵', '部署时，场上所有友方攻击 +40（2 回合）',
        'play', {type: 'buff', stat: 'atk', amount: 40, turns: 2, target: 'field'}));
      return base;
    },
    skills(stars, maxLevel) {
      const list = [
        {name: '战歌', kind: 'instant', text: '瞬发：场上所有友方攻击 +80（2 回合）', effect: {type: 'buff', stat: 'atk', amount: 80, turns: 2, target: 'field'}, unlockLevel: 1},
        {name: '凯歌', kind: 'instant', text: '瞬发：场上所有友方攻击 +120（2 回合）', effect: {type: 'buff', stat: 'atk', amount: 120, turns: 2, target: 'field'}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '终章战歌', kind: 'instant', text: '瞬发：场上所有友方攻击 +160（2 回合），治疗最需要的友方 200 点', effect: {type: 'multi', effects: [{type: 'buff', stat: 'atk', amount: 160, turns: 2, target: 'field'}, {type: 'heal', amount: 200, target: 'lowest'}]}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '歌续·变奏', text: '消耗 1 点费用：场上所有友方攻击 +80（2 回合），获得「战术」标记 +1。',
      cost: {fee: 1},
      cooldown: 1,
      effect: {type: 'multi', effects: [{type: 'buff', stat: 'atk', amount: 80, turns: 2, target: 'field'}, {type: 'mark', mark: '战术', amount: 1}]},
    },
  },

  // ================= 特种 SPE =================
  调度者: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(triggeredTalent(
        '归途信标', '出牌时，连携点 +1',
        'play', {type: 'points', amount: 1}));
      return base;
    },
    skills(stars, maxLevel) {
      const list = [
        {name: '战术召回', kind: 'instant', text: '瞬发：从休整区召回 1 名冷却完毕的角色到手牌', effect: {type: 'recall', count: 1}, unlockLevel: 1},
        {name: '双生召回', kind: 'instant', text: '瞬发：从休整区召回 2 名冷却完毕的角色到手牌', effect: {type: 'recall', count: 2}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '战术网络', kind: 'instant', text: '瞬发：从休整区召回 1 名冷却完毕的角色到手牌，本回合获得 1 次额外换牌机会', effect: {type: 'multi', effects: [{type: 'recall', count: 1}, {type: 'action', swap: 1}]}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '调度·递进', text: '消耗 1 点费用：召回 1 名休整区角色到手牌，获得「灵巧」标记 +1。',
      cost: {fee: 1},
      cooldown: 1,
      effect: {type: 'multi', effects: [{type: 'recall', count: 1}, {type: 'mark', mark: '灵巧', amount: 1}]},
    },
  },
  情报官: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(triggeredTalent(
        '眼线', '出牌时，本回合获得 1 次额外换牌机会',
        'play', {type: 'action', swap: 1}));
      return base;
    },
    skills(stars, maxLevel) {
      const list = [
        {name: '情报共享', kind: 'instant', text: '瞬发：本回合获得 1 次额外出牌机会', effect: {type: 'action', play: 1}, unlockLevel: 1},
        {name: '战况推演', kind: 'instant', text: '瞬发：本回合获得 1 次额外出牌机会与 1 次额外换牌机会', effect: {type: 'action', play: 1, swap: 1}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '全域情报', kind: 'instant', text: '瞬发：本回合获得 1 次额外出牌机会与 1 次额外换牌机会，回复 1 点费用', effect: {type: 'multi', effects: [{type: 'action', play: 1, swap: 1}, {type: 'cost', amount: 1}]}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '情报·开路', text: '消耗 1 连携点：本回合获得 1 次额外换牌机会，获得「灵巧」标记 +1。',
      cost: {points: 1},
      cooldown: 1,
      conditions: [],
      effect: {type: 'multi', effects: [{type: 'action', swap: 1}, {type: 'mark', mark: '灵巧', amount: 1}]},
    },
  },
  炼金师: {
    statMods: {},
    talents(stars) {
      const base = [hpTalent()];
      if (stars >= 5) base.push(triggeredTalent(
        '点石成金', '换牌或弃置该角色时，治疗最需要的友方 120 点',
        ['swapOut', 'discard'], {type: 'heal', amount: 120, target: 'lowest'}));
      return base;
    },
    skills(stars, maxLevel) {
      const list = [
        {name: '炼金转化', kind: 'instant', text: '瞬发：治疗最需要的友方 240 点，回复 1 点费用', effect: {type: 'multi', effects: [{type: 'heal', amount: 240, target: 'lowest'}, {type: 'cost', amount: 1}]}, unlockLevel: 1},
        {name: '炼金过载', kind: 'instant', text: '瞬发：对最前方敌人造成 160 点伤害，治疗最需要的友方 160 点', effect: {type: 'multi', effects: [{type: 'damage', amount: 160}, {type: 'heal', amount: 160, target: 'lowest'}]}, unlockLevel: Math.ceil(maxLevel / 3)},
      ];
      if (stars >= 6) list.push({name: '贤者之石', kind: 'instant', text: '瞬发：回复 2 点费用，治疗最需要的友方 280 点', effect: {type: 'multi', effects: [{type: 'cost', amount: 2}, {type: 'heal', amount: 280, target: 'lowest'}]}, unlockLevel: Math.ceil(maxLevel * 2 / 3)});
      return list;
    },
    chain: {
      name: '炼成·续行', text: '消耗 1 点费用：治疗最需要的友方 160 点，获得「灵巧」标记 +1。',
      cost: {fee: 1},
      cooldown: 1,
      effect: {type: 'multi', effects: [{type: 'heal', amount: 160, target: 'lowest'}, {type: 'mark', mark: '灵巧', amount: 1}]},
    },
  },
};

// ---------------------------------------------------------------------------
// 角色专属设计（重做角色数据见 character-reworks.data.js）
// 完整重做：独立数值、两个天赋、三个技能与专属连携。
// ---------------------------------------------------------------------------

export const CHARACTER_DATA = {
  ...CHARACTER_REWORKS,
  闲凌: {
    cls: '特种',
    branch: '调度者',
    cost: 7,
    maxHp: 850,
    atk: 430,
    def: 100,
    res: 0,
    spMax: 0,
    cooldown: 1,
    faction: '星校教师组',
    talents: [
      { name: '精确计算', desc: '每 3 回合随机召回休整区可召回的角色 1 名；此角色部署时有 50% 概率再次召回一名可召回角色（不重复触发效果）。', mod: {}, script: 'xianlingPrecise' },
      { name: '系统开发', desc: '所有「星校教师组」角色被召回时，额外召回一名「星校教师组」角色；「星校教师组」角色每被召回一次，攻击力 +10%，持续 5 回合，最多叠加 3 次。', mod: {}, script: 'xianlingSystem' },
    ],
    skills: [
      {
        name: '枚举法', kind: 'resident', spMode: 'auto', spCost: 2, initialSp: 0, duration: 2, cooldown: 3, sustained: true,
        tags: ['驻场', '自动回复', '回转2', '初动0', '持续2', '冷却3'],
        text: '立刻召回一名随机可召回角色。随后自身获得 20% 物理与法术闪避，自身不容易成为敌人的攻击目标。',
        effect: { type: 'script', script: 'xianlingEnumeration' },
      },
      {
        name: '循环遍历', kind: 'resident', spMode: 'auto', spCost: 4, initialSp: 3, duration: 2, cooldown: 3, sustained: true, manualClose: true,
        tags: ['驻场', '自动回复', '回转4', '初动3', '持续2', '冷却3'],
        text: '自身生命上限 +250%，防御力 +100%，获得 80% 物理闪避，自身更容易受到敌人攻击，每受到攻击发动一次攻击力 110% 的攻击；每失去 40% 生命值上限时召回随机可召回角色；技能期间手牌上限变为 10；技能期间手牌数大于 8 时，技能持续时间延长 2 回合。技能可手动关闭。',
        effect: { type: 'script', script: 'xianlingLoop' },
      },
      {
        name: '源码分析', kind: 'instant', cooldown: 4,
        tags: ['瞬发', '冷却4'],
        text: '天赋二效果对象变为所有角色；立刻召回 2 名可召回角色，随后召回一名随机冷却时间在 2 回合以内的角色；闲凌冷却时间结束后立刻回到手牌区；被召回角色技能发动时对目标额外施加 10% 物理脆弱，法抗 -5。本回合内每有 3 位敌人未被击倒则额外召回 1 名可召回角色（最多触发 2 次）。',
        effect: { type: 'script', script: 'xianlingSource' },
      },
    ],
    chain: {
      name: '引用',
      text: '产生连携点 +1 与「战术」「迅捷」「星校教师组」标记 +1；若手牌区角色 <3，立刻召回 2 名角色；若手牌区域角色 >=3，可主动选择召回 1 位可召回角色；若携带驻场技能，自身技力 +1。',
      cost: [
        { marks: { 星校教师组: 1 }, label: '消耗 1 点星校教师组' },
        { marks: { 迅捷: 1 }, label: '消耗 1 点迅捷' },
        { requires: 'handBelow2', label: '手牌区角色少于 2 名时' },
      ],
      conditions: [],
      cooldown: 0,
      effect: {
        type: 'multi',
        effects: [
          { type: 'points', amount: 1 },
          { type: 'mark', mark: '战术', amount: 1 },
          { type: 'mark', mark: '迅捷', amount: 1 },
          { type: 'mark', mark: '星校教师组', amount: 1 },
          { type: 'script', script: 'xianlingChain' },
        ],
      },
    },
  },
  小高高: {
    cls: '先锋',
    branch: '冲锋手',
    cost: 2,
    maxHp: 1300,
    atk: 700,
    def: 200,
    res: 5,
    spMax: 0,
    cooldown: 1,
    talents: [
      { name: '游戏热情', desc: '造成 1 次伤害时回复 1 点费用；造成伤害时获得造成伤害 50% 的护盾（持续 3 回合，最多叠加 3 次）。', mod: {}, script: 'xiaogaogaoTalent' },
    ],
    skills: [
      {
        name: '方块爆破', kind: 'instant', cooldown: 3,
        tags: ['瞬发', '冷却3'],
        text: '发动一次特殊攻击：造成 3 次攻击力 23% 的物理伤害与 1 次攻击力 6% 的法术伤害。',
        effect: { type: 'script', script: 'xiaogaogaoBurst' },
      },
      {
        name: '网络连锁', kind: 'resident', spMode: 'auto', spCost: 5, initialSp: 0, duration: 3, cooldown: 5, sustained: true,
        tags: ['驻场', '自动回复', '回转5', '持续3', '冷却5'],
        text: '同时攻击 2 个目标，攻击力 +45%，攻击有 40% 概率造成 2 次伤害，攻击有 20% 概率变为法术伤害；天赋效果变为造成 2 次伤害时回复 3 点费用。',
        effect: { type: 'script', script: 'xiaogaogaoNetwork' },
      },
    ],
    chain: {
      name: '服务器宣传',
      text: '产生连携点 +1 与「战术」标记 +1；立刻获得 2 或 3 点费用。',
      cost: { marks: { 迅捷: 1 } },
      conditions: [],
      cooldown: 2,
      effect: {
        type: 'multi',
        effects: [
          { type: 'points', amount: 1 },
          { type: 'mark', mark: '战术', amount: 1 },
          { type: 'script', script: 'xiaogaogaoChain' },
        ],
      },
    },
  },
  蔓迪: {
    cls: '先锋',
    branch: '指挥员',
    cost: 4,
    maxHp: 1030,
    atk: 415,
    def: 200,
    res: 0,
    spMax: 3,
    cooldown: 1,
    faction: '星校教师组',
    mandy: true,
    talents: [
      {
        name: '乐理直觉',
        desc: '费用大于自身的角色部署费用 -2；若自身是手牌区费用最高干员，则所有其他干员攻击力 +5%；每触发一次自身技能导致的特殊效果，使自身与手牌区部署费用最高的角色获得一次性效果（不可叠加）：在下一次部署时立刻获得 2 点部署费用。',
        mod: {},
      },
      {
        name: '教学经验',
        desc: '自身处于手牌区时：若自身是手牌区费用最高干员，自身费用 -1；若自身是手牌区费用最低干员，费用最高的 2 位干员费用 -1。',
        mod: {},
      },
    ],
    skills: [
      {
        name: '应急批改', kind: 'instant', cooldown: 2, unlockLevel: 1,
        tags: ['瞬发', '冷却2'],
        text: '瞬发：手牌区所有携带驻场技能的角色防御力 +5%（可叠加三次）、法抗 +4（可叠加三次）；使费用最高的一名携带瞬发技能的角色获得效果：部署时不消耗费用。',
        effect: {type: 'script', script: 'mandyEmergency'},
      },
      {
        name: '平行五度', kind: 'resident', spCost: 3, initialSp: 2, spMode: 'auto', cooldown: 5, unlockLevel: 1,
        tags: ['驻场', '自动回复', '回转3', '初动2', '冷却5'],
        text: '将手牌区所有携带瞬发技能的角色攻击力 +12%（不可叠加）；使费用最低的一名携带瞬发技能的角色获得效果：部署后回到手牌区，且蔓迪自身发动 3 次攻击力 130% 的协同攻击，最后一次协同攻击使命中的敌人在后续 3 个回合内获得场上所有敌人的异常效果。',
        effect: {type: 'script', script: 'mandyParallel'},
      },
      {
        name: '声部法则', kind: 'instant', cooldown: 3, duration: 2, unlockLevel: 1,
        tags: ['瞬发', '冷却3', '持续2'],
        passive: {turn1CostZero: true},
        text: '被动：第 1 回合自身费用为 0。瞬发：获得 2 点费用，自身费用变为 6；第一次部署后立刻回到手牌区；获得一次不消耗出牌次数的特殊部署（只能部署蔓迪）；手牌区域内攻击力、防御力、法术抗性分别大于自身的角色，对应获得攻击力 +50%、防御力 +50%、法抗 +5（持续时间内每回合逐渐衰减至 +0%）；触发该效果的角色获得效果：部署时获得自身费用 50% 的费用（向下取整）。',
        effect: {type: 'script', script: 'mandyVoice'},
      },
    ],
    chain: {
      name: '配器辨识',
      text: '产生连携点 +1 与「战术」「灵巧」「星校教师组」标记 +1；获得 1 点费用；手牌区域内攻击力最高、防御力最高、生命值最高的角色部署费用 -1（持续 3 回合，可叠加）。',
      cost: [
        {marks: {迅捷: 1}, label: '消耗 1 点迅捷'},
        {when: 'chainPointsEmpty', label: '所有连携点耗尽时'},
      ],
      conditions: [],
      cooldown: 1,
      effect: {
        type: 'multi',
        effects: [
          {type: 'points', amount: 1},
          {type: 'mark', mark: '战术', amount: 1},
          {type: 'mark', mark: '灵巧', amount: 1},
          {type: 'mark', mark: '星校教师组', amount: 1},
          {type: 'cost', amount: 1},
          {type: 'script', script: 'mandyChain'},
        ],
      },
    },
  },
};

// ---------------------------------------------------------------------------
// 角色档案与卡组
// ---------------------------------------------------------------------------

const TEMPLATE_STATS = {
  执旗手: {cost:1, hp:1000, atk:420, def:180, res:0},
  策士: {cost:1, hp:950, atk:400, def:170, res:0},
  指挥员: {cost:1, hp:950, atk:400, def:160, res:0},
  冲锋手: {cost:1, hp:1000, atk:450, def:170, res:0},
  近卫: {cost:3, hp:850, atk:900, def:110, res:0},
  术士: {cost:3, hp:800, atk:900, def:100, res:10},
  术战者: {cost:3, hp:850, atk:720, def:110, res:10},
  守护者: {cost:3, hp:2200, atk:220, def:480, res:10},
  铁卫: {cost:3, hp:2300, atk:200, def:600, res:10},
  护佑者: {cost:2, hp:900, atk:260, def:100, res:10},
  削弱者: {cost:2, hp:880, atk:280, def:100, res:10},
  吟游者: {cost:2, hp:900, atk:250, def:100, res:10},
  调度者: {cost:3, hp:850, atk:240, def:90, res:5},
  情报官: {cost:3, hp:820, atk:260, def:90, res:5},
  炼金师: {cost:3, hp:850, atk:280, def:90, res:5},
};

export function buildProfile(item, index, progress = {}) {
  const template = item.template === true;
  const templateStats = template ? TEMPLATE_STATS[item.branch] : null;
  const override = CHARACTER_DATA[item.name] || null;
  const cls = template ? item.cls : (override?.cls || classFor(item, index));
  const branchName = template ? item.branch : (override?.branch || branchFor(item, index));
  const branch = BRANCH_DATA[branchName] || {};
  const info = CLASS_INFO[cls];
  const scale = scaleFor(item.stars);
  const talents = template ? [] : (override?.talents || (branch.talents ? branch.talents(item.stars) : []));
  const maxLevel = maxLevelFor(item);
  const rawLevel = Number(progress.levels?.[item.name]);
  const level = Number.isFinite(rawLevel) && rawLevel >= 1 ? Math.min(maxLevel, Math.floor(rawLevel)) : 1;
  const breakthrough = Math.min(5, Math.max(0, Number(progress.breakthroughs?.[item.name]) || 0));
  const skillSource = template ? [] : (override?.skills || (branch.skills ? branch.skills(item.stars, maxLevel) : []));
  const skills = skillSource.map(skill => skill.kind === 'resident'
    ? {
      ...skill,
      spCost: skill.spCost ?? Math.max(1, info.spMax || 4),
      initialSp: skill.initialSp ?? 0,
      spMode: skill.spMode || (cls === '重装' ? 'hit' : 'auto'),
    }
    : {...skill});
  let hpRate = 0, atkRate = 0, defRate = 0;
  for (const talent of talents) {
    hpRate += talent.mod?.hp || 0;
    atkRate += talent.mod?.atk || 0;
    defRate += talent.mod?.def || 0;
  }
  const statMods = branch.statMods || {};
  // 默认携带：优先选择驻场技能，使默认编队具备场上站场与普攻能力；没有驻场技能则选择第 1 个瞬发技能。
  const residentIndex = skills.findIndex(item => item.kind === 'resident');
  const defaultSkillIndex = residentIndex >= 0 ? residentIndex : 0;
  return {
    name: item.name,
    stars: item.stars,
    role: item.role,
    portrait: displayPortrait(progress, item),
    limited: !!item.limited,
    cls,
    branch: branchName,
    cost: templateStats?.cost ?? override?.cost ?? info.cost,
    level,
    breakthrough,
    maxHp: templateStats?.hp ?? override?.maxHp ?? Math.round(info.hp * scale * (1 + hpRate) * (1 + (statMods.hp || 0))),
    atk: templateStats?.atk ?? override?.atk ?? Math.round(info.atk * scale * (1 + atkRate) * (1 + (statMods.atk || 0))),
    def: templateStats?.def ?? override?.def ?? Math.max(1, Math.round(info.def * scale * (1 + defRate) * (1 + (statMods.def || 0)))),
    res: templateStats?.res ?? override?.res ?? info.res ?? 0,
    spMax: template ? 0 : (override?.spMax ?? info.spMax),
    cooldown: override?.cooldown ?? info.cooldown,
    faction: template ? null : (override?.faction || null),
    mandy: !!override?.mandy,
    basic: template,
    template,
    talents,
    skills,
    skill: skills[defaultSkillIndex] ?? null,
    carried: defaultSkillIndex,
    chain: template ? null : (override?.chain || branch.chain || null),
  };
}

// 角色职业/分支按其在完整 roster 中的原始序号决定，不能随卡组位置漂移。
// 新标记的常规来源：守护者/铁卫保留原连携，并额外产生坚守。
for (const name of ['守护者','铁卫']) {
  const chain = BRANCH_DATA[name].chain;
  chain.text += ' 额外产生「坚守」标记 +1。';
  chain.effect = {type:'multi',effects:[chain.effect,{type:'mark',mark:'坚守',amount:1}]};
}
const ROSTER_BY_NAME = new Map(battleRoster.map((item, index) => [item.name, {item, index}]));

// 未指定名单时：优先使用已获得角色，不足 14 人时按星级从高到低补齐。
// 指定 pickedNames 时：按指定名单构筑；不自动补齐（不足 14 人由准备界面处理）。
export function buildDeck(collection = {}, progress = {}, pickedNames = null) {
  let picked;
  if (Array.isArray(pickedNames)) {
    picked = [];
    const seen = new Set();
    for (const name of pickedNames) {
      if (seen.has(name)) continue;
      const entry = ROSTER_BY_NAME.get(name);
      if (!entry) continue;
      seen.add(name);
      picked.push(entry.item);
    }
  } else {
    const owned = battleRoster.filter(item => collection[item.name]);
    const rest = battleRoster.filter(item => !collection[item.name]).sort((a, b) => b.stars - a.stars);
    picked = [...owned, ...rest].slice(0, 14);
  }
  return picked.slice(0, 14).map(item => buildProfile(item, ROSTER_BY_NAME.get(item.name).index, progress));
}

// ---------------------------------------------------------------------------
// 敌人配置：技能释放回合替代普攻；多段/群体技能按文本分别遵守嘲讽或溅射。
// 完整 14 人构筑、保护目标生命 6000 的基准数值。
// ---------------------------------------------------------------------------

export const ENEMY_TYPES = {
  巡游哨兵: {
    name: '巡游哨兵', kind: '普通', maxHp: 700, def: 70, atk: 220, res: 0,
    trait: '物理单体，遵守嘲讽',
    attacks: [{style: 'single', target: 'taunt', mult: 1, damageType: '物理'}],
  },
  掷矛手: {
    name: '掷矛手', kind: '普通', maxHp: 600, def: 50, atk: 200, res: 0,
    trait: '物理单体；每2回合「散射」额外溅射保护目标',
    attacks: [{style: 'single', target: 'taunt', mult: 1, damageType: '物理'}],
    skills: [{
      name: '散射', startTurn: 2, interval: 2,
      attacks: [
        {style: 'single', target: 'taunt', mult: 1, damageType: '物理'},
        {style: 'splash', target: 'protection', mult: .5, damageType: '物理'},
      ],
    }],
  },
  群聚虫: {
    name: '群聚虫', kind: '普通', maxHp: 520, def: 40, atk: 160, res: 0,
    trait: '法术多段；第1段遵守嘲讽，第2段一半溅射保护目标、一半随机其他角色',
    attacks: [
      {style: 'single', target: 'taunt', mult: .6, damageType: '法术'},
      {style: 'split', protection: .5, mult: .6, damageType: '法术'},
    ],
  },
  重盾督察: {
    name: '重盾督察', kind: '精英', maxHp: 4500, def: 280, atk: 360, res: 10,
    trait: '物理单体；每2回合「盾击」；生命低于50%后获得20%减伤',
    attacks: [{style: 'single', target: 'taunt', mult: 1, damageType: '物理'}],
    skills: [{
      name: '盾击', startTurn: 2, interval: 2,
      attacks: [{style: 'single', target: 'taunt', mult: 1.5, damageType: '物理'}],
      debuffs: [{target: 'taunt', name: '盾击破甲 · 防御 -20%', stat: 'def', mode: 'pct', amount: -.2, turns: 1}],
    }],
    passive: {fortify: {hpBelow: .5, reduction: .2}},
  },
  咒术监工: {
    name: '咒术监工', kind: '精英', maxHp: 3200, def: 130, atk: 300, res: 30,
    trait: '法术单体；每2回合「穿透诅咒」溅射保护目标并施加易伤',
    attacks: [{style: 'single', target: 'taunt', mult: 1, damageType: '法术'}],
    skills: [{
      name: '穿透诅咒', startTurn: 2, interval: 2,
      attacks: [
        {style: 'single', target: 'taunt', mult: .8, damageType: '法术'},
        {style: 'splash', target: 'protection', mult: .5, damageType: '法术'},
      ],
      debuffs: [{target: 'taunt', name: '易伤 10%', flag: 'vulnerable', ratio: .1, turns: 1}],
    }],
  },
  召集者: {
    name: '召集者', kind: '精英', maxHp: 3000, def: 110, atk: 240, res: 20,
    trait: '物理单体；每3回合召唤群聚虫（最多同时2只），召唤回合攻击50%',
    attacks: [{style: 'single', target: 'taunt', mult: 1, damageType: '物理'}],
    skills: [{
      name: '召集', startTurn: 3, interval: 3,
      attacks: [{style: 'single', target: 'taunt', mult: .5, damageType: '物理'}],
      summon: {name: '群聚虫', maxAlive: 2},
    }],
  },
  '星校督学·赫连': {
    name: '星校督学·赫连', kind: '领袖', maxHp: 13000, def: 320, atk: 520, res: 25,
    trait: '领袖；技能回合替代普攻；半血后「紧急复核」；失去每25%生命召唤巡游哨兵',
    attacks: [{style: 'single', target: 'taunt', mult: 1, damageType: '物理'}],
    skills: [
      {
        name: '紧急复核', startTurn: 4, interval: 4, hpBelow: .5,
        attacks: [
          {style: 'splash', target: 'protection', mult: .8, damageType: '法术'},
          {style: 'aoeUnits', mult: .5, damageType: '法术'},
        ],
      },
      {
        name: '课堂点名', startTurn: 3, interval: 3,
        attacks: [{style: 'single', target: 'taunt', mult: 1.8, damageType: '物理'}],
        debuffs: [
          {target: 'taunt', name: '课堂点名 · 防御 -30%', stat: 'def', mode: 'pct', amount: -.3, turns: 1},
          {target: 'taunt', name: '迟滞 · 攻击速度 -10%', stat: 'speed', mode: 'pct', amount: -.1, turns: 2},
        ],
      },
      {
        name: '分卷批改', startTurn: 2, interval: 2,
        attacks: [
          {style: 'single', target: 'taunt', mult: .6, damageType: '物理'},
          {style: 'splash', target: 'protection', mult: .5, damageType: '物理'},
          {style: 'randomOther', mult: .6, damageType: '物理'},
        ],
      },
    ],
    passive: {summonOnHpLoss: {step: .25, max: 2, summon: '巡游哨兵'}},
    extraSummon: {startTurn: 4, interval: 4, max: 2, summon: '巡游哨兵'},
  },
};

export const LEVELS = [
  {
    id: 'normal-1', environment: 'old-town', name: '城郊巡游', kind: '普通关',
    description: '2 巡游哨兵 + 1 掷矛手 + 1 群聚虫。稳妥的基础压力，练习嘲讽与多段。',
    enemies: ['巡游哨兵', '巡游哨兵', '掷矛手', '群聚虫'],
  },
  {
    id: 'normal-2', environment: 'blue-hour', name: '哨卡高压', kind: '普通关',
    description: '3 巡游哨兵 + 1 掷矛手。哨兵数量更多，保护目标会受到散射压力。',
    enemies: ['巡游哨兵', '巡游哨兵', '巡游哨兵', '掷矛手'],
  },
  {
    id: 'elite-1', environment: 'glass-arcade', name: '重盾突破', kind: '精英关',
    description: '重盾督察 + 2 巡游哨兵。盾击会削弱嘲讽目标，半血后减伤拉长战斗。',
    enemies: ['重盾督察', '巡游哨兵', '巡游哨兵'],
  },
  {
    id: 'elite-2', environment: 'violet-arcade', name: '咒术查封', kind: '精英关',
    description: '咒术监工 + 掷矛手 + 群聚虫。法术压力与保护目标溅射，注意法抗。',
    enemies: ['咒术监工', '掷矛手', '群聚虫'],
  },
  {
    id: 'elite-3', environment: 'school-garden', name: '群虫召集', kind: '精英关',
    description: '召集者 + 2 群聚虫。召集者会补充群聚虫，适合练习召回与手牌调度。',
    enemies: ['召集者', '群聚虫', '群聚虫'],
  },
  {
    id: 'boss-1', environment: 'school-nocturne', name: '星校督学 · 赫连', kind: 'Boss关',
    description: '赫连 + 2 巡游哨兵。分卷批改、课堂点名、紧急复核与增援将同时考验承伤与转火。',
    enemies: ['星校督学·赫连', '巡游哨兵', '巡游哨兵'],
  },
];

// 默认关卡（引擎测试和未选关时使用）。
export const ENEMIES = LEVELS[0].enemies.map(name => ENEMY_TYPES[name]);
