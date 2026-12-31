# 校园 RPG 探索测试

## 体验路径

- 在原调试菜单的「测试功能」中选择「进入测试版RPG场景」，进入独立 `rpg.html`。
- 教室为未来的房间式主界面原型。当前仅保留教室背景、「离开」和调试退出入口。
- 点击离开，经过渐进像素化、暗色拼块遮罩及反向揭示动画进入教学楼一层走廊；游戏内低动态偏好或系统低动态偏好开启时直接切换。
- 点击/触摸地面，学生角色自动行走；新目标立即替换旧路径和待触发交互。非通行区域点击会吸附至最近可达地面。
- 点击有标记的教室门或其悬浮标签，角色到达门前后才切回教室。仅此门可交互，其他门、窗户、家具均为场景装饰。
- 「菜单」可继续探索、步行回教室门口（不自动进入）、退出调试。打开菜单/编队时暂停移动，关闭后继续。
- 「编队」使用现有战斗干员资料及存档中的已拥有角色，最多 14 人，按顺序前 7 人为首发，后 7 人为后备。点击加入/移出或上下箭头调整，保存才写入 `yesterstellar-battle-deck-v1`；关闭未保存不改变编队。首发和后备可通过调整顺序切换。
- 教室和探索菜单的「退出调试」均使用游戏原有 `index.html?return=1` 返回普通大厅，不会改动资源、拥有角色或主线进度。

## 实现与扩展

| 文件 | 职责 |
| --- | --- |
| `rpg.html` / `rpg.css` | 双场景、非像素悬浮 UI、响应式菜单及编队面板 |
| `rpg.js` | 场景状态、输入、寻路请求、行走更新、到达交互、像素化转场、相机、编队界面 |
| `rpg-map.js` | 1440×360 世界、碰撞、交互锚点、8 像素网格 A*、路径平滑 |
| `rpg-art.js` | 原生 Canvas 像素绘制、独立环境层、四方向学生步态、按脚底排序 |
| `rpg-formation.js` | 战斗编队顺序、容量、去重与本地存储兼容 |
| `assets/rpg/classroom.webp` | 新教室背景（原创新图，WebP 运行时资产） |
| `rpg.test.mjs` | 寻路与编队单测、模拟 DOM/Canvas 的场景流程回归测试 |

坐标系统将角色脚底作为锚点，通过角色半径膨胀家具碰撞体。A* 使用八邻域，边的通行检查与路径平滑都采用线段与碰撞体求交，防止切角或穿模；不可达的普通地面点击在可达连通区域中选最近格点，交互则要求抵达精确锚点。地图定义中的 `interactions` 为将来门、NPC 等扩展预留入口，当前仅实现教室门的切换效果。

## 素材

教室背景使用内置图像生成工具新生成，提示词如下：

> A beautifully detailed hand-painted Japanese anime visual novel background of an empty Chinese high-school classroom in late-afternoon daylight, viewed from the rear corner toward the front and a wooden sliding classroom exit on the right. Rows of pale honey-wood desks and chairs with dark teal metal legs, chalkboard, wall clock, window curtains, soft sun beams and dappled floor shadows, leafy trees outside, elegant warm ivory and jade blue palette. Quiet, nostalgic and believable, polished 2D anime environment art, precise perspective, delicate linework and natural ambient occlusion. Wide horizontal 16:9 composition, full bleed, scene only, no people, no user interface, no captions, no logos, no watermark.

像素走廊、家具和角色使用项目代码原生绘制，不依赖额外素材库或引擎。

## 验证

运行 `node --test rpg.test.mjs`。测试包含穿过中央障碍的绕行、不可达目标、远距离回门、路径多点扫描、编队约束与保存兼容、转场、取消旧交互、菜单暂停、回教室与低动态切换。模拟 DOM/Canvas 测试不等同于实际浏览器/移动端手感测试。
