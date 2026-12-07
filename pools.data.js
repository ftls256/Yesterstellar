// ============================================================================
// 角色与卡池数据源
// 新增/调整角色或卡池时只需修改本文件，无需改动抽卡、界面与测试逻辑。
// banner 字段用于首页主视觉，所有文案均由 pool-ui.js 动态渲染。
// ============================================================================

export const rosterData = [
  // ===== 六星（4）=====
  { name: '这是我第二次编曲', stars: 6, portrait: 'assets/second-compose.png', role: '复调 / 作曲家', quote: 'G Bb C G —— 让世界跟着这一拍重新编译。' },
  { name: '焰影棍母', stars: 6, portrait: 'assets/fireshadow.png', role: '余烬 / 近卫', quote: '火光散尽之前，我仍在这里。' },
  { name: '袁茗茏', stars: 6, limited: true, theme: 'programming', portrait: 'assets/yuan-minglong.png', role: '虚拟机 / 术师', quote: '在编译之前，世界只是一段无人命名的源码。' },
  { name: '许馨元', stars: 6, limited: true, portrait: 'assets/xu-xinyuan.png', role: '乐理 / 术师', quote: '乐理不是束缚，是让世界与你共振的语法。' },

  // ===== 五星（9）=====
  { name: '许馨元的琴房志异', stars: 5, role: '异闻 / 辅助' },
  { name: '芯片微光', stars: 5, role: '微光 / 医疗' },
  { name: '棍木·终场安可', stars: 5, role: '安可 / 近卫' },
  { name: '滚木·空白唱片', stars: 5, role: '空白 / 辅助' },
  { name: '茗茏的并发手记', stars: 5, theme: 'programming', role: '并发 / 辅助' },
  { name: '许馨元的无终奇语', stars: 5, role: '无终 / 术师' },
  { name: '闪身步', stars: 5, role: '瞬息 / 特种' },
  { name: '棍木·暮色行者', stars: 5, role: '暮色 / 狙击' },
  { name: '绲目·逆拍指挥', stars: 5, role: '逆拍 / 术师' },

  // ===== 四星（16）=====
  { name: '滚木·回声练习', stars: 4, role: '回声 / 近卫' },
  { name: '许馨元的午后和弦', stars: 4, role: '午后 / 医疗' },
  { name: '棍木·失落节拍', stars: 4, role: '节拍 / 先锋' },
  { name: '这是我第零次混音', stars: 4, role: '混音 / 术师' },
  { name: '滚幕·雨巷电台', stars: 4, role: '雨巷 / 狙击' },
  { name: '绲目·耳机漫游', stars: 4, role: '漫游 / 辅助' },
  { name: '空指针实习生', stars: 4, theme: 'programming', role: '空指针 / 特种' },
  { name: '断点观察员', stars: 4, theme: 'programming', role: '断点 / 狙击' },
  { name: '字节码译者', stars: 4, theme: 'programming', role: '字节码 / 术师' },
  { name: '绲目·夜班调音师', stars: 4, role: '夜班 / 辅助' },
  { name: '许馨元的琴凳日记', stars: 4, role: '琴凳 / 医疗' },
  { name: '棍木·清晨试音', stars: 4, role: '试音 / 先锋' },
  { name: '滚木·晚风协奏', stars: 4, role: '晚风 / 近卫' },
  { name: '衮牧·旧街鼓点', stars: 4, role: '旧街 / 重装' },
  { name: '古木·半拍迟到', stars: 4, role: '半拍 / 先锋' },
  { name: '咖啡因补给站', stars: 4, theme: 'programming', role: '咖啡 / 医疗' },

  // ===== 三星（16）=====
  { name: '棍木', stars: 3, role: '原木 / 近卫' },
  { name: '滚木', stars: 3, role: '滚动 / 重装' },
  { name: '衮目', stars: 3, role: '观测 / 辅助' },
  { name: '古木·走调新星', stars: 3, role: '走调 / 术师' },
  { name: '许馨元的节拍器', stars: 3, role: '节拍 / 医疗' },
  { name: '分号', stars: 3, theme: 'programming', role: '语法 / 先锋' },
  { name: '括号搭档', stars: 3, theme: 'programming', role: '括号 / 近卫' },
  { name: '新建文件', stars: 3, theme: 'programming', role: '文件 / 辅助' },
  { name: '控制台回声', stars: 3, theme: 'programming', role: '控制台 / 术师' },
  { name: '困木·休止符', stars: 3, role: '休止 / 先锋' },
  { name: '绲木·入门练习', stars: 3, role: '入门 / 近卫' },
  { name: '滚目·路边听众', stars: 3, role: '听众 / 辅助' },
  { name: '衮牧·搬琴学徒', stars: 3, role: '搬琴 / 重装' },
  { name: '棍幕·报幕员', stars: 3, role: '报幕 / 先锋' },
  { name: '许馨元的铅笔头', stars: 3, role: '铅笔 / 术师' },
  { name: '许馨元的五线谱', stars: 3, role: '谱纸 / 辅助' },
];

// 普通寻访「复调 · 递归」：UP 这是我第二次编曲，六星 许馨元
const standardNames = [
  '这是我第二次编曲', '许馨元',
  '许馨元的琴房志异', '芯片微光', '棍木·终场安可', '滚木·空白唱片', '茗茏的并发手记',
  '滚木·回声练习', '许馨元的午后和弦', '棍木·失落节拍', '这是我第零次混音', '滚幕·雨巷电台', '绲目·耳机漫游', '空指针实习生', '断点观察员', '字节码译者',
  '棍木', '滚木', '衮目', '古木·走调新星', '许馨元的节拍器', '分号', '括号搭档', '新建文件', '控制台回声',
];

// 限定寻访「对位 · 编译」：双 UP 袁茗茏 · 焰影棍母
const limitedNames = [
  '袁茗茏', '焰影棍母',
  '许馨元的无终奇语', '闪身步', '棍木·暮色行者', '绲目·逆拍指挥',
  '滚木·回声练习', '许馨元的午后和弦', '绲目·夜班调音师', '许馨元的琴凳日记', '棍木·清晨试音', '滚木·晚风协奏', '衮牧·旧街鼓点', '古木·半拍迟到', '咖啡因补给站',
  '棍木', '滚木', '困木·休止符', '绲木·入门练习', '滚目·路边听众', '衮牧·搬琴学徒', '棍幕·报幕员', '许馨元的铅笔头', '许馨元的五线谱',
];

export const poolData = [
  {
    id: 'reprise-002',
    name: '对位 · 编译',
    limited: true,
    theme: 'limited',
    upNames: ['袁茗茏', '焰影棍母'],
    operatorNames: limitedNames,
    banner: {
      pill: '限定寻访 · 双声共振',
      no: '特别档案 / 002',
      kicker: '对位法 · 编译期',
      title: ['对位', '编译'],
      description: '一位在余烬中守望，<br>一位把世界编译成诗。',
      caption: '双六星 UP',
      upRate: 50,
      upNote: '六星获得时<br>双六星均分概率',
      coordinate: '对位 02 <span>＋</span> 双声已确认',
      footer: '◈ 对位 · 编译 · 限定寻访',
      tagline: '当余烬遇见编译器 ↗',
      quote: '「一个守火，一个编译，世界因此完整。」',
      artNote: '双六星',
    },
  },
  {
    id: 'java-001',
    name: '复调 · 递归',
    limited: false,
    theme: 'programming',
    upGuarantee: 150,
    upNames: ['这是我第二次编曲'],
    operatorNames: standardNames,
    banner: {
      pill: '普通寻访 · 复调递归',
      no: '计算档案 / 001',
      kicker: '递归 · 让同一段旋律重逢',
      title: ['复调', '递归'],
      description: '一段旋律被反复演奏，<br>直到整个世界学会递归。',
      caption: '普通六星 UP',
      upRate: 50,
      upNote: '六星获得时<br>UP 干员出现概率',
      coordinate: '复调 01 <span>＋</span> 递归已展开',
      footer: '◈ 复调 · 递归 · 普通寻访',
      tagline: '递归 · 直到所有声音重合 ↗',
      quote: '「一个重奏，一个乐理，把同一段旋律写到尽头。」',
      artNote: '双六星',
    },
  },
];
