import { roster, operatorPortrait } from './gacha.js';
import { revealPage } from './loading.js';

const STORAGE_KEY = 'gachamu-v1';

const stage = document.querySelector('#battle-stage');
const canvas = document.querySelector('#battle-canvas');
const stageHint = document.querySelector('#stage-hint');
const stageLoading = document.querySelector('#stage-loading');
const hand = document.querySelector('#hand');
const handNote = document.querySelector('#hand-note');
const reserveList = document.querySelector('#reserve-list');
const reserveEmpty = document.querySelector('#reserve-empty');
const reserveCount = document.querySelector('#reserve-count');
const deployCount = document.querySelector('#deploy-count');
const enemyCount = document.querySelector('#enemy-count');
const resetButton = document.querySelector('#reset-battle');
const previewDialog = document.querySelector('#preview-dialog');
const previewArt = document.querySelector('#preview-art');
const previewName = document.querySelector('#preview-name');
const previewStars = document.querySelector('#preview-stars');
const previewRole = document.querySelector('#preview-role');
const previewQuote = document.querySelector('#preview-quote');

// ---------------------------------------------------------------------------
// 卡组：优先使用存档中已获得的干员，没有档案时退回演示卡组。
// ---------------------------------------------------------------------------
function readCollection() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return saved && typeof saved.collection === 'object' && saved.collection ? saved.collection : {};
  } catch {
    return {};
  }
}

const collection = readCollection();
const owned = roster.filter(item => (collection[item.name] || 0) > 0);
const deck = (owned.length ? owned : roster.slice(0, 4)).slice(0, 6);
const usingDemo = owned.length === 0;

let selectedIndex = -1;
const deployedIds = new Set();
let battleGeneration = 0;
let hintTimer;

function updateHint(message) {
  if (message) {
    stageHint.textContent = message;
    stageHint.classList.add('is-flash');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => updateHint(), 2600);
    return;
  }
  stageHint.classList.remove('is-flash');
  if (hand.querySelector('.hand-empty')) {
    stageHint.textContent = '手牌已全部部署 · 点击「重置战场」重新开始';
    return;
  }
  stageHint.textContent = selectedIndex >= 0
    ? `已选择「${deck[selectedIndex].name}」· 点击地面部署`
    : '点击手牌选择干员，再点击地面部署';
}

function renderHand() {
  hand.innerHTML = '';
  const remaining = deck
    .map((item, index) => ({ item, index }))
    .filter(({ index }) => !deployedIds.has(index));
  if (!remaining.length) {
    const empty = document.createElement('p');
    empty.className = 'hand-empty';
    empty.textContent = '手牌已全部部署 · 点击「重置战场」重新开始';
    hand.append(empty);
    return;
  }
  for (const { item, index } of remaining) {
    const slot = document.createElement('button');
    slot.type = 'button';
    slot.className = 'hand-slot';
    slot.dataset.index = String(index);
    slot.style.setProperty('--i', String(index));
    slot.setAttribute('aria-label', `选择${item.name}`);
    if (index === selectedIndex) slot.classList.add('is-selected');
    slot.innerHTML = `<span class="hand-card">
      <span class="hand-art"><img src="${operatorPortrait(item)}" alt="" draggable="false"></span>
      <span class="hand-stars">${'★'.repeat(item.stars)}</span>
      <span class="hand-name">${item.name}</span>
    </span>`;
    slot.addEventListener('click', () => selectCard(index));
    hand.append(slot);
  }
  if (!deployedIds.size) updateHint();
}

function selectCard(index) {
  if (deployedIds.has(index)) return;
  selectedIndex = selectedIndex === index ? -1 : index;
  for (const node of hand.querySelectorAll('.hand-slot')) {
    node.classList.toggle('is-selected', Number(node.dataset.index) === selectedIndex);
  }
  updateHint();
}

function updateHud() {
  deployCount.textContent = String(deployedIds.size);
  reserveCount.textContent = String(reserveList.querySelectorAll('.reserve-card').length);
  reserveEmpty.hidden = reserveList.querySelectorAll('.reserve-card').length > 0;
}

function addReserve(item) {
  const entry = document.createElement('button');
  entry.type = 'button';
  entry.className = 'reserve-card';
  entry.setAttribute('aria-label', `预览${item.name}`);
  entry.innerHTML = `<span class="reserve-thumb"><img src="${operatorPortrait(item)}" alt="" draggable="false"></span>
    <span class="reserve-meta"><b>${item.name}</b><small>${'★'.repeat(item.stars)}</small></span>`;
  entry.addEventListener('click', () => openPreview(item));
  reserveList.append(entry);
  updateHud();
}

function openPreview(item) {
  previewArt.src = operatorPortrait(item);
  previewArt.alt = `${item.name}立绘`;
  previewName.textContent = item.name;
  previewStars.textContent = '★'.repeat(item.stars);
  previewRole.textContent = `${item.role || '未知职务'}${item.limited ? ' · 限定' : ''}`;
  previewQuote.textContent = item.quote || '';
  if (!previewDialog.open) previewDialog.showModal();
}

previewDialog.addEventListener('click', event => {
  if (event.target.closest('[data-preview-close]')) return previewDialog.close();
  if (event.target !== previewDialog) return;
  const rect = previewDialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
    previewDialog.close();
  }
});

// ---------------------------------------------------------------------------
// 三维战场
// ---------------------------------------------------------------------------
let THREE = null;
let renderer = null;
let scene = null;
let camera = null;
let raycaster = null;
const pointer = { x: 0, y: 0 };
let groundPlane = null;
let threeReady = false;
let enemies = [];
let deployedCards = [];
let tweens = [];
const textureCache = new Map();
let lastFrame = 0;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`立绘加载失败：${src}`));
    img.src = src;
  });
}

async function cardTexture(item) {
  if (textureCache.has(item.name)) return textureCache.get(item.name);
  const W = 560;
  const H = 800;
  const node = document.createElement('canvas');
  node.width = W;
  node.height = H;
  const ctx = node.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#2f4d46');
  bg.addColorStop(0.55, '#172b28');
  bg.addColorStop(1, '#0c1917');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  try {
    const img = await loadImage(operatorPortrait(item));
    const frameX = 28;
    const frameY = 28;
    const frameW = W - 56;
    const frameH = 600;
    const scale = Math.max(frameW / img.width, frameH / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(frameX, frameY, frameW, frameH);
    ctx.clip();
    ctx.drawImage(img, frameX + (frameW - drawW) / 2, frameY + (frameH - drawH) / 2, drawW, drawH);
    ctx.restore();
  } catch {
    // 立绘缺失时保留纯色卡面。
  }

  const shade = ctx.createLinearGradient(0, H * 0.52, 0, H);
  shade.addColorStop(0, 'rgba(6,15,14,0)');
  shade.addColorStop(1, 'rgba(6,15,14,.97)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(219,244,156,.85)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, W - 10, H - 10);
  ctx.strokeStyle = 'rgba(219,244,156,.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, W - 48, H - 48);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#dbf49c';
  ctx.font = '600 30px "Noto Sans SC","Microsoft YaHei",serif';
  ctx.fillText('★'.repeat(item.stars), W / 2, H - 118);
  ctx.fillStyle = '#f2f7e6';
  ctx.font = '600 40px "Noto Sans SC","Microsoft YaHei",sans-serif';
  ctx.fillText(item.name, W / 2, H - 66);
  ctx.fillStyle = 'rgba(210,226,200,.72)';
  ctx.font = '400 22px "Noto Sans SC","Microsoft YaHei",sans-serif';
  ctx.fillText(item.role || '', W / 2, H - 28);

  const texture = new THREE.CanvasTexture(node);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  textureCache.set(item.name, texture);
  return texture;
}

function buildCardGroup(texture) {
  const group = new THREE.Group();
  const back = new THREE.Mesh(
    new THREE.BoxGeometry(1.44, 2.04, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x12201e, roughness: 0.42, metalness: 0.62 })
  );
  back.castShadow = true;
  group.add(back);

  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.36, 1.96),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false })
  );
  face.position.z = 0.041;
  group.add(face);

  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.58, 2.18),
    new THREE.MeshBasicMaterial({
      color: 0xdbf49c,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false
    })
  );
  glow.position.z = -0.045;
  group.add(glow);

  return group;
}

function makeEnemy(x, z, scale, phase) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x24403b,
    emissive: 0x0a1c19,
    roughness: 0.45,
    metalness: 0.55,
    flatShading: true
  });
  const spikeMat = new THREE.MeshStandardMaterial({
    color: 0x37564e,
    roughness: 0.34,
    metalness: 0.68,
    flatShading: true
  });

  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.78, 0), bodyMat);
  body.position.y = 1.35;
  body.castShadow = true;
  group.add(body);

  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 7; i += 1) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.64, 4), spikeMat);
    const angle = (i / 7) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(angle), 0.25, Math.sin(angle)).normalize();
    spike.quaternion.setFromUnitVectors(up, dir);
    spike.position.copy(dir).multiplyScalar(0.86);
    spike.position.y += 1.35;
    group.add(spike);
  }

  const eye = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xff7a4d })
  );
  eye.position.set(0, 1.46, 0.78);
  group.add(eye);

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1.06, 32),
    new THREE.MeshBasicMaterial({
      color: 0xff7a4d,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.03;
  group.add(halo);

  group.position.set(x, 0, z);
  group.scale.setScalar(scale);
  group.userData = { phase, body, eye, halo };
  scene.add(group);
  return group;
}

function initScene() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a1716, 0.022);

  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  camera.position.set(0, 7.4, 11.8);
  camera.lookAt(0, 0.9, -1.5);

  raycaster = new THREE.Raycaster();
  groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  scene.add(new THREE.HemisphereLight(0xa6d6c2, 0x07110f, 1.25));

  const key = new THREE.DirectionalLight(0xf1ffd0, 2.1);
  key.position.set(6, 12, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -14;
  key.shadow.camera.right = 14;
  key.shadow.camera.top = 14;
  key.shadow.camera.bottom = -14;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 42;
  key.shadow.bias = -0.0006;
  scene.add(key);

  const rim = new THREE.PointLight(0x59ffcf, 55, 28);
  rim.position.set(-2, 4.2, -5);
  scene.add(rim);

  const warm = new THREE.PointLight(0xff9460, 34, 22);
  warm.position.set(5.4, 2.4, -6);
  scene.add(warm);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(30, 64),
    new THREE.MeshStandardMaterial({ color: 0x0e211f, roughness: 0.95, metalness: 0.12 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(46, 46, 0x4e7a63, 0x24413a);
  grid.position.y = 0.012;
  for (const material of (Array.isArray(grid.material) ? grid.material : [grid.material])) {
    material.transparent = true;
    material.opacity = 0.3;
  }
  scene.add(grid);

  const arena = new THREE.Mesh(
    new THREE.RingGeometry(7.4, 7.54, 96),
    new THREE.MeshBasicMaterial({
      color: 0xdbf49c,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  arena.rotation.x = -Math.PI / 2;
  arena.position.y = 0.02;
  scene.add(arena);

  const starPositions = new Float32Array(240 * 3);
  for (let i = 0; i < 240; i += 1) {
    starPositions[i * 3] = (Math.random() - 0.5) * 44;
    starPositions[i * 3 + 1] = 1.5 + Math.random() * 13;
    starPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({
    color: 0xbfe3c8,
    size: 0.09,
    transparent: true,
    opacity: 0.55,
    depthWrite: false
  })));

  enemies = [
    makeEnemy(-3.6, -3.4, 1.15, 0),
    makeEnemy(3.4, -4.4, 0.9, 1.7),
    makeEnemy(0.4, -6.5, 1.32, 3.2)
  ];
  enemyCount.textContent = String(enemies.length);

  resizeRenderer();
  new ResizeObserver(resizeRenderer).observe(stage);
  lastFrame = performance.now();
  requestAnimationFrame(animate);
}

function resizeRenderer() {
  if (!renderer || !camera) return;
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

async function deployCard(item, index, point) {
  const generation = battleGeneration;
  let texture;
  try {
    texture = await cardTexture(item);
  } catch {
    return;
  }
  if (generation !== battleGeneration) return;

  const group = buildCardGroup(texture);
  const baseYaw = Math.atan2(camera.position.x - point.x, camera.position.z - point.z);
  group.position.set(point.x, 2.9, point.z);
  group.scale.setScalar(0.3);
  group.rotation.set(0.36, baseYaw + Math.PI * 1.35, 0.18);
  scene.add(group);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.72, 48),
    new THREE.MeshBasicMaterial({
      color: 0xdbf49c,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(point.x, 0.03, point.z);
  scene.add(ring);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.82, 2.7, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xbff7d8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  beam.position.set(point.x, 1.35, point.z);
  scene.add(beam);

  const mark = new THREE.Mesh(
    new THREE.RingGeometry(0.56, 0.64, 40),
    new THREE.MeshBasicMaterial({
      color: 0xdbf49c,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  mark.rotation.x = -Math.PI / 2;
  mark.position.set(point.x, 0.025, point.z);
  scene.add(mark);

  const card = {
    group,
    mark,
    item,
    index,
    baseYaw,
    landed: false,
    phase: Math.random() * Math.PI * 2
  };
  deployedCards.push(card);
  tweens.push({
    card,
    ring,
    beam,
    t: 0,
    duration: 0.78,
    fromY: 2.9,
    fromRotationY: group.rotation.y
  });
}

function disposeGroup(group) {
  group.traverse(node => {
    if (node.geometry) node.geometry.dispose();
    if (node.material) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) material.dispose();
    }
  });
}

function resetBattle() {
  if (!threeReady) {
    deployedIds.clear();
    selectedIndex = -1;
    reserveList.innerHTML = '';
    reserveList.append(reserveEmpty);
    reserveEmpty.hidden = false;
    renderHand();
    updateHud();
    return;
  }
  battleGeneration += 1;
  for (const card of deployedCards) {
    scene.remove(card.group);
    scene.remove(card.mark);
    disposeGroup(card.group);
    disposeGroup(card.mark);
  }
  for (const tween of tweens) {
    scene.remove(tween.ring);
    scene.remove(tween.beam);
    disposeGroup(tween.ring);
    disposeGroup(tween.beam);
  }
  deployedCards = [];
  tweens = [];
  deployedIds.clear();
  selectedIndex = -1;
  reserveList.innerHTML = '';
  reserveList.append(reserveEmpty);
  reserveEmpty.hidden = false;
  renderHand();
  updateHud();
  updateHint('战场已重置 · 重新选择手牌部署');
}

function animate(now) {
  requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;
  const delta = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const elapsed = now / 1000;

  // 相机随鼠标轻微视差。
  camera.position.x += (pointer.x * 0.9 - camera.position.x) * Math.min(1, delta * 2.2);
  camera.position.y += (7.4 + pointer.y * 0.35 - camera.position.y) * Math.min(1, delta * 2.2);
  camera.lookAt(0, 0.9, -1.5);

  scene.children.forEach(child => {
    if (!child.userData || !child.userData.body) return;
    const { phase, body, eye, halo } = child.userData;
    child.position.y = Math.sin(elapsed * 0.9 + phase) * 0.12;
    child.rotation.y = Math.sin(elapsed * 0.26 + phase) * 0.5;
    body.rotation.y += delta * 0.35;
    eye.scale.setScalar(1 + Math.sin(elapsed * 2.2 + phase) * 0.18);
    halo.material.opacity = 0.16 + Math.abs(Math.sin(elapsed * 1.4 + phase)) * 0.1;
  });

  for (let i = tweens.length - 1; i >= 0; i -= 1) {
    const tween = tweens[i];
    tween.t += delta / tween.duration;
    const progress = Math.min(1, tween.t);
    const eased = 1 - (1 - progress) ** 3;
    const { card } = tween;
    card.group.position.y = 2.9 + (1.06 - 2.9) * eased;
    card.group.scale.setScalar(0.3 + 0.7 * eased);
    card.group.rotation.y = tween.fromRotationY + (card.baseYaw - tween.fromRotationY) * eased;
    card.group.rotation.x = 0.36 * (1 - eased);
    tween.ring.scale.setScalar(1 + eased * 2.8);
    tween.ring.material.opacity = 0.9 * (1 - eased);
    tween.beam.material.opacity = 0.16 * (1 - eased * 0.82);
    if (progress >= 1) {
      card.landed = true;
      scene.remove(tween.ring);
      scene.remove(tween.beam);
      disposeGroup(tween.ring);
      disposeGroup(tween.beam);
      tweens.splice(i, 1);
      addReserve(card.item);
    }
  }

  for (const card of deployedCards) {
    if (!card.landed) continue;
    const targetYaw = card.baseYaw + pointer.x * 0.62;
    const targetPitch = pointer.y * 0.2;
    card.group.rotation.y += (targetYaw - card.group.rotation.y) * Math.min(1, delta * 6.5);
    card.group.rotation.x += (targetPitch - card.group.rotation.x) * Math.min(1, delta * 6.5);
    card.group.position.y = 1.06 + Math.sin(elapsed * 1.15 + card.phase) * 0.035;
  }

  renderer.render(scene, camera);
}

function deployAt(point) {
  if (selectedIndex < 0) {
    updateHint('先从下方选择一张手牌');
    return;
  }
  if (deployedIds.has(selectedIndex)) return;
  const index = selectedIndex;
  const item = deck[index];
  selectedIndex = -1;
  deployedIds.add(index);
  const slot = hand.querySelector(`.hand-slot[data-index="${index}"]`);
  if (slot) {
    slot.classList.add('is-deploying');
    setTimeout(renderHand, 320);
  }
  deployCard(item, index, point);
  updateHud();
  updateHint(`「${item.name}」已部署 · 移动鼠标旋转卡牌`);
}

canvas.addEventListener('pointermove', event => {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
});
canvas.addEventListener('pointerleave', () => {
  pointer.x = 0;
  pointer.y = 0;
});
canvas.addEventListener('pointerdown', event => {
  if (!threeReady) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const point = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, point)) return;
  if (Math.hypot(point.x, point.z) > 7 || point.z > 4.8) {
    updateHint('只能部署在光阵范围内');
    return;
  }
  deployAt(point);
});

resetButton.addEventListener('click', resetBattle);

async function boot3D() {
  try {
    THREE = await import('three');
    initScene();
    threeReady = true;
    stageLoading.classList.add('is-done');
  } catch (error) {
    console.error(error);
    stageLoading.textContent = '三维引擎加载失败 · 请检查网络后刷新页面';
    stageLoading.classList.add('is-error');
  }
}

renderHand();
handNote.textContent = usingDemo ? '未检测到干员档案 · 使用演示卡组' : `已获得 ${owned.length} 名干员`;
updateHud();
updateHint();
revealPage();
boot3D();
