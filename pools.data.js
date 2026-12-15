// ============================================================================
// 角色与卡池数据源
// 新增/调整角色或卡池时只需修改本文件，无需改动抽卡、界面与测试逻辑。
// banner 字段用于首页主视觉，所有文案均由 pool-ui.js 动态渲染。
// ============================================================================

export const DEFAULT_OPERATOR = '雷奇&雷迪';

export const rosterData = [
  // ===== 六星（5）=====
  { name: '复律', englishName: 'Second Composition', stars: 6, portrait: 'assets/characters/second-compose.webp', avatar: 'assets/avatars/second-compose.webp', awakenedPortrait: 'assets/characters/second-compose_awakened.webp', role: '复调 / 作曲家', quote: 'G Bb C G —— 让世界跟着这一拍重新编译。' },
  { name: '烬桢', englishName: 'Ember Matriarch', stars: 6, portrait: 'assets/characters/fireshadow.webp', avatar: 'assets/avatars/fireshadow.webp', awakenedPortrait: 'assets/characters/fireshadow_awakened.webp', role: '余烬 / 近卫', quote: '火光散尽之前，我仍在这里。' },
  { name: '闲凌', englishName: 'Xianling', stars: 6, theme: 'programming', portrait: 'assets/characters/yuan-minglong.webp', avatar: 'assets/avatars/yuan-minglong.webp', awakenedPortrait: 'assets/characters/yuan-minglong_awakened.webp', role: '虚拟机 / 术师', quote: '在编译之前，世界只是一段无人命名的源码。' },
  { name: '蔓迪', englishName: 'Mandi', stars: 6, portrait: 'assets/characters/xu-xinyuan.webp', avatar: 'assets/avatars/xu-xinyuan.webp', awakenedPortrait: 'assets/characters/xu-xinyuan_awakened.webp', role: '乐理 / 指挥员', quote: '乐理不是束缚，是让世界与你共振的语法。' },
  { name: '云蛛', englishName: 'Cloud Spider', stars: 6, portrait: 'assets/characters/yunzhu.webp', avatar: 'assets/avatars/yunzhu.webp', awakenedPortrait: 'assets/characters/yunzhu_awakened.webp', role: '织网 / 狙击', quote: '网线尽头，我替你扣下这一发。' },

  // ===== 五星（9）=====
  { name: DEFAULT_OPERATOR, englishName: 'Leiqi & Leidi', stars: 5, portrait: 'assets/characters/leiqileidi.webp', avatar: 'assets/avatars/leiqileidi.webp', awakenedPortrait: 'assets/characters/leiqileidi_awakened.webp', role: '双子 / 近卫', quote: '两道影子并肩时，荒野也会让路。' },
  { name: '许馨元的琴房志异', englishName: 'Xu Xinyuan’s Piano Room Tales', stars: 5, role: '异闻 / 辅助' },
  { name: '芯片微光', englishName: 'Chip Glimmer', stars: 5, role: '微光 / 医疗' },
  { name: '棍木·终场安可', englishName: 'Gunmu · Final Encore', stars: 5, role: '安可 / 近卫' },
  { name: '滚木·空白唱片', englishName: 'Gunmu · Blank Record', stars: 5, role: '空白 / 辅助' },
  { name: '茗茏的并发手记', englishName: 'Minglong’s Concurrency Notes', stars: 5, theme: 'programming', role: '并发 / 辅助' },
  { name: '许馨元的无终奇语', englishName: 'Xu Xinyuan’s Endless Tales', stars: 5, role: '无终 / 术师' },
  { name: '闪身步', englishName: 'Flash Step', stars: 5, role: '瞬息 / 特种' },
  { name: '棍木·暮色行者', englishName: 'Gunmu · Twilight Walker', stars: 5, role: '暮色 / 狙击' },
  { name: '绲目·逆拍指挥', englishName: 'Gunmu · Offbeat Conductor', stars: 5, role: '逆拍 / 术师' },

  // ===== 四星（16）=====
  { name: '滚木·回声练习', englishName: 'Gunmu · Echo Practice', stars: 4, role: '回声 / 近卫' },
  { name: '许馨元的午后和弦', englishName: 'Xu Xinyuan’s Afternoon Chord', stars: 4, role: '午后 / 医疗' },
  { name: '棍木·失落节拍', englishName: 'Gunmu · Lost Beat', stars: 4, role: '节拍 / 先锋' },
  { name: '这是我第零次混音', englishName: 'Zeroth Remix', stars: 4, role: '混音 / 术师' },
  { name: '滚幕·雨巷电台', englishName: 'Gunmu · Rain Alley Radio', stars: 4, role: '雨巷 / 狙击' },
  { name: '绲目·耳机漫游', englishName: 'Gunmu · Headphone Wanderer', stars: 4, role: '漫游 / 辅助' },
  { name: '空指针实习生', englishName: 'Null Pointer Intern', stars: 4, theme: 'programming', role: '空指针 / 特种' },
  { name: '断点观察员', englishName: 'Breakpoint Observer', stars: 4, theme: 'programming', role: '断点 / 狙击' },
  { name: '字节码译者', englishName: 'Bytecode Translator', stars: 4, theme: 'programming', role: '字节码 / 术师' },
  { name: '绲目·夜班调音师', englishName: 'Gunmu · Night Shift Tuner', stars: 4, role: '夜班 / 辅助' },
  { name: '许馨元的琴凳日记', englishName: 'Xu Xinyuan’s Piano Bench Diary', stars: 4, role: '琴凳 / 医疗' },
  { name: '棍木·清晨试音', englishName: 'Gunmu · Morning Soundcheck', stars: 4, role: '试音 / 先锋' },
  { name: '滚木·晚风协奏', englishName: 'Gunmu · Evening Concerto', stars: 4, role: '晚风 / 近卫' },
  { name: '衮牧·旧街鼓点', englishName: 'Gunmu · Old Street Rhythm', stars: 4, role: '旧街 / 重装' },
  { name: '古木·半拍迟到', englishName: 'Gumu · Half a Beat Late', stars: 4, role: '半拍 / 先锋' },
  { name: '咖啡因补给站', englishName: 'Caffeine Supply Station', stars: 4, theme: 'programming', role: '咖啡 / 医疗' },

  // ===== 三星（16）=====
  { name: '棍木', englishName: 'Gunmu', stars: 3, role: '原木 / 近卫' },
  { name: '滚木', englishName: 'Rolling Timber', stars: 3, role: '滚动 / 重装' },
  { name: '衮目', englishName: 'Gunmu the Observer', stars: 3, role: '观测 / 辅助' },
  { name: '古木·走调新星', englishName: 'Gumu · Off-Key Rising Star', stars: 3, role: '走调 / 术师' },
  { name: '许馨元的节拍器', englishName: 'Xu Xinyuan’s Metronome', stars: 3, role: '节拍 / 医疗' },
  { name: '分号', englishName: 'Semicolon', stars: 3, theme: 'programming', role: '语法 / 先锋' },
  { name: '括号搭档', englishName: 'Bracket Partners', stars: 3, theme: 'programming', role: '括号 / 近卫' },
  { name: '新建文件', englishName: 'New File', stars: 3, theme: 'programming', role: '文件 / 辅助' },
  { name: '控制台回声', englishName: 'Console Echo', stars: 3, theme: 'programming', role: '控制台 / 术师' },
  { name: '困木·休止符', englishName: 'Kunmu · Rest', stars: 3, role: '休止 / 先锋' },
  { name: '绲木·入门练习', englishName: 'Gunmu · Beginner Practice', stars: 3, role: '入门 / 近卫' },
  { name: '滚目·路边听众', englishName: 'Gunmu · Street Listener', stars: 3, role: '听众 / 辅助' },
  { name: '衮牧·搬琴学徒', englishName: 'Gunmu · Piano Apprentice', stars: 3, role: '搬琴 / 重装' },
  { name: '棍幕·报幕员', englishName: 'Gunmu · Announcer', stars: 3, role: '报幕 / 先锋' },
  { name: '许馨元的铅笔头', englishName: 'Xu Xinyuan’s Pencil Stub', stars: 3, role: '铅笔 / 术师' },
  { name: '许馨元的五线谱', englishName: 'Xu Xinyuan’s Staff Paper', stars: 3, role: '谱纸 / 辅助' },
];

// 大卡池「共振 · 全域」：全部干员，五名六星均分概率。
export const poolData = [
  {
    id: 'resonance-all',
    name: '共振 · 全域',
    limited: false,
    contracts: true,
    theme: 'resonance',
    upNames: [],
    // 大图预览的角色立绘选择；仅影响卡池大图，不影响卡池名单弹窗。
    previewPortraits: {
      '复律': 'awakened',
      '烬桢': 'awakened',
      '闲凌': 'awakened',
      '蔓迪': 'awakened',
      '云蛛': 'awakened',
    },
    operatorNames: [
    '复律',
    '烬桢',
    '闲凌',
    '蔓迪',
    '云蛛',
    '许馨元的琴房志异',
    '芯片微光',
    '棍木·终场安可',
    '滚木·空白唱片',
    '茗茏的并发手记',
    '许馨元的无终奇语',
    '闪身步',
    '棍木·暮色行者',
    '绲目·逆拍指挥',
    '滚木·回声练习',
    '许馨元的午后和弦',
    '棍木·失落节拍',
    '这是我第零次混音',
    '滚幕·雨巷电台',
    '绲目·耳机漫游',
    '空指针实习生',
    '断点观察员',
    '字节码译者',
    '绲目·夜班调音师',
    '许馨元的琴凳日记',
    '棍木·清晨试音',
    '滚木·晚风协奏',
    '衮牧·旧街鼓点',
    '古木·半拍迟到',
    '咖啡因补给站',
    ],
    banner: {
      background: 'assets/gacha_pools/1.webp',
      pill: '全域寻访 · 群星同轨',
      no: '共鸣档案 / 000',
      kicker: '全域 · 所有回响同时上线',
      title: ['共振', '全域'],
      description: '不再有彼岸与现世的分轨，<br>所有回响在同一片星空下共振。',
      caption: '五名六星 · 均分概率',
      upRate: 20,
      upNote: '六星获得时<br>五名六星均分概率',
      coordinate: '全域 00 <span>＋</span> 群星已对齐',
      footer: '◈ 共振 · 全域 · 寻访',
      tagline: '五道回响，同一片星河 ↗',
      quote: '「当所有频率汇在一起，世界才第一次听见完整。」',
      artNote: '五名六星',
    },
  },
];
