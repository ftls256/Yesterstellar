# 校园 RPG 探索测试

## 体验路径

- 在原调试菜单的「测试功能」中选择「进入测试版RPG场景」，进入独立 `rpg.html`。
- 教室为未来的房间式主界面原型。当前仅保留教室背景、「离开」和调试退出入口。
- 点击离开，经过渐进像素化、暗色拼块遮罩及反向揭示动画进入教学楼一层走廊；游戏内低动态偏好或系统低动态偏好开启时直接切换。
- 地图内仅保留右上「菜单」「编队」及教室门的交互标签，已移除位置框、行走提示框和小地图。点击/触摸地面，学生角色自动行走；新目标立即替换旧路径和待触发交互。非通行区域点击会吸附至最近可达地面。
- 点击有标记的教室门或其悬浮标签，角色到达门前后才切回教室。仅此门可交互，窗户和家具均为场景装饰。
- 「菜单」可继续探索、步行回教室门口（不自动进入）、退出调试。打开菜单/编队时暂停移动，关闭后继续。
- 「编队」使用现有战斗干员资料及存档中的已拥有角色，最多 14 人，按顺序前 7 人为首发，后 7 人为后备。点击加入/移出或上下箭头调整，保存才写入 `yesterstellar-battle-deck-v1`；关闭未保存不改变编队。首发和后备可通过调整顺序切换。
- 教室和探索菜单的「退出调试」均使用游戏原有 `index.html?return=1` 返回普通大厅，不会改动资源、拥有角色或主线进度。

## 实现与扩展

| 文件 | 职责 |
| --- | --- |
| `rpg.html` / `rpg.css` | 双场景、非像素悬浮 UI、响应式菜单及编队面板 |
| `rpg.js` | 场景状态、输入、寻路请求、行走更新、到达交互、像素化转场、相机、编队界面 |
| `rpg-map.js` | 1086×362 世界、碰撞、交互锚点、8 像素网格 A*、路径平滑 |
| `rpg-art.js` | 全景背景缓存、花箱、光点及移动落点 |
| `rpg-student.js` | 学生精灵，24 列索引色网格、四向六帧步态及待机眨眼 |
| `assets/rpg/corridor.png` | 2172×724 像素走廊全景，对应二倍地图坐标 |
| `rpg-formation.js` | 战斗编队顺序、容量、去重与本地存储兼容 |
| `assets/rpg/classroom.webp` | 新教室背景（原创新图，WebP 运行时资产） |
| `rpg.test.mjs` | 寻路与编队单测、模拟 DOM/Canvas 的场景流程回归测试 |

坐标系统将角色脚底作为锚点，通过角色半径膨胀家具碰撞体。A* 使用八邻域，边的通行检查与路径平滑都采用线段与碰撞体求交，防止切角或穿模；不可达的普通地面点击在可达连通区域中选最近格点，交互则要求抵达精确锚点。地图定义中的 `interactions` 为将来门、NPC 等扩展预留入口，当前仅实现教室门的切换效果。

## 素材

教室背景使用内置图像生成工具新生成，提示词如下：

> A beautifully detailed hand-painted Japanese anime visual novel background of an empty Chinese high-school classroom in late-afternoon daylight, viewed from the rear corner toward the front and a wooden sliding classroom exit on the right. Rows of pale honey-wood desks and chairs with dark teal metal legs, chalkboard, wall clock, window curtains, soft sun beams and dappled floor shadows, leafy trees outside, elegant warm ivory and jade blue palette. Quiet, nostalgic and believable, polished 2D anime environment art, precise perspective, delicate linework and natural ambient occlusion. Wide horizontal 16:9 composition, full bleed, scene only, no people, no user interface, no captions, no logos, no watermark.

### 走廊和学生重绘

西侧教室门上有一颗金星，下午的阳光穿过窗户落在木地板上。向东经过长椅和花箱后，窗外从白昼过渡到紫色的月夜。教室室内沿用原来的插画。

- 全景只在载入时缩放一次。镜头按整数像素平移。门板、门前停靠点以及家具脚印都按新画面重新标定。
- 花箱和学生分层绘制，按脚底和箱底的纵坐标决定前后关系。角色可沿花箱两侧绕行，移动目的地显示菱形标记。
- 学生采用短发、星形发夹、浅色校服和棕色书包。精灵每行固定左起点，手臂覆盖肩部，鞋底保持接地。开启低动态模式时保留行走反馈，关闭眨眼、花朵摇动及闪烁光点。

走廊画面由内置图像生成工具生成，保存为 `assets/rpg/corridor.png`。生成提示词如下。

> Create one original, professional-quality 16-bit pixel art RPG ENVIRONMENT BACKGROUND ASSET, extremely wide 3:1 panorama, 3072 by 1024. A continuous long Chinese school corridor seen STRAIGHT ON from above in the classic orthographic top-down 3/4 perspective of a 2D Japanese overworld RPG. Map view facing due north. Perfectly parallel horizontal walls, NO vanishing point, NO isometric angles. Full bleed. No characters, no text, no lettering or numbers, no UI. Visually gorgeous hand-placed true PIXEL ART, chunky clean stepped pixels, clustered colour shapes, confident fine ink outlines, limited ramps and luminous atmospheric depth. Read as a real production quality indie pixel game level, not vector and not an illustration with pixel filter.
>
> Composition: horizontally scrolling walkable scene. The top 46% is a richly designed continuous school wall. Slightly left of the 1/5th mark across the panorama there is ONE prominent warm reddish wood classroom sliding double door with glass panes, a small brass star on top, foot of door at y=46%. To the left and right long beautiful classroom corridor windows, high transoms, cream plaster above deep teal wooden wainscoting, hanging trailing vines, brass clock, charming bulletin board with drawings, occasional pale blue student lockers, potted ferns, a wooden school bench flush against the wall. Through the sunlit panes see layered fluffy leafy trees and billowing sky. The entire lower 48 percent is a broad clear WALKABLE FLOOR, top-down pale warm honey parquet boards or mellow tiles with strong long diagonal slanting pools of light cast through the windows, elegant leaf-shaped dappled shadows and restrained reflections. Make floor simple and readable, with sparse scattered petals. Leave a very generous expanse of completely unobstructed walkable floor horizontally all the way from left to right. No furniture in middle of floor. Bottom 6% a narrow foreground of dark cutaway railing and silhouetted plant leaves. Atmospheric narrative: the left two thirds is a tranquil nostalgic apricot afternoon, jade greens, glowing soft gold and cream, the right third transitions gradually into a clearly supernatural twilight wing of the same corridor where beyond the windows is a dreamy violet and deep indigo starry sky, a crescent moon, magenta clouds and luminous turquoise foliage. Golden highlights against violet shadows. Same floor continues, lit by dreamy pink-violet light at right. Whimsical gentle school fantasy. Beautiful deliberate asymmetry, no repetition artifacts, realistic architectural integrity at toy-like scale. WIDE horizontal composition, fixed top-down projection.

## 验证

运行 `node --test rpg.test.mjs`。测试覆盖全景尺寸、四向精灵连通性和落脚点、自动绕行、不可达目标、远距离回门、编队约束与保存、转场、取消旧交互、菜单暂停及低动态模式。

在 1280×720 本地浏览器窗口中，从调试菜单进入教室，点击离开，经过花箱走到东侧，再使用菜单回到门口并点击门板进入教室。已核对渲染与返回流程，未在手机真机上验证。
