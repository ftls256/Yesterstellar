import { encodeSaveFile, decodeSaveFile, saveFileName, SAVE_EXTENSION } from './save-codec.js';
import {maxLevelFor} from './levels.js';
import { DEBUG_LEGACY_KEY, fullRoster } from './gacha.js';

const MAX = 9999999;

const RESOURCES = [
  { key: 'tickets', label: '寻访凭证', glyph: '▱', note: '一次寻访的机会', amounts: [1, 10, 100] },
  { key: 'jade', label: '合成玉', glyph: '◇', note: '每 600 可寻访一次', amounts: [600, 6000, 60000] },
  { key: 'stardust', label: '星屑币', glyph: '✦', note: '用于角色升级', amounts: [10000, 100000, 1000000] },
  { key: 'ordinary', label: '普通凭证', glyph: '◈', note: '450 换 1 张寻访凭证', amounts: [450, 4500, 45000] },
  { key: 'advanced', label: '高级凭证', glyph: '✦', note: '10 换 1 张寻访凭证', amounts: [10, 100, 1000] },
  { key: 'contracts', label: '寻访数据契约', glyph: '❖', note: '300 换一名限定六星', amounts: [300, 3000, 30000] },
];

const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
const short = n => n >= 10000 ? `${+(n / 10000).toFixed(1)}万` : n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n);

export function installCheatPanel({ getState, save, update, replaceState, onReset }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'cheat-dialog';
  dialog.setAttribute('aria-label', '调试菜单');

  const rows = RESOURCES.map(item => `
    <article class="cheat-row">
      <div class="cheat-meta"><span class="cheat-glyph">${item.glyph}</span><div><b>${item.label}</b><small>${item.note}</small></div></div>
      <strong class="cheat-value" data-value="${item.key}">0</strong>
      <div class="cheat-buttons">${item.amounts.map(amount => `<button data-key="${item.key}" data-add="${amount}">+${short(amount)}</button>`).join('')}</div>
    </article>`).join('');

  dialog.innerHTML = `
    <div class="cheat-shell">
      <header class="cheat-head">
        <div>
          <span class="cheat-eyebrow">DEBUG TERMINAL / 调试菜单</span>
          <h2>调试菜单</h2>
          <p>本地资源、存档与调试选项。</p>
        </div>
        <button class="cheat-close" data-cheat-close aria-label="关闭调试菜单">×</button>
      </header>
      <div class="cheat-rows">${rows}</div>
      <div class="cheat-custom">
        <span>自定义注入</span>
        <select data-cheat-target aria-label="选择要注入的资源">
          ${RESOURCES.map(item => `<option value="${item.key}">${item.label}</option>`).join('')}
        </select>
        <input type="number" min="1" step="1" value="1000" data-cheat-amount aria-label="注入数量">
        <button class="cheat-inject" data-cheat-custom>注入</button>
      </div>
      <div class="cheat-actions">
        <button class="cheat-ghost" data-cheat-max>一键满仓</button>
        <button class="cheat-ghost" data-cheat-all-characters>一键获得所有角色</button><button class="cheat-ghost" data-cheat-all-levels>所有拥有角色满级</button>
        <button class="cheat-danger" data-cheat-zero>全部归零</button>
      </div>
      <div class="cheat-saves">
        <div class="cheat-saves-head">
          <span>存档迁移</span>
          <small>加密 ${SAVE_EXTENSION} 文件 · 含最后登录时间与离线收益</small>
        </div>
        <div class="cheat-actions">
          <button class="cheat-ghost" data-cheat-export>导出存档</button>
          <button class="cheat-ghost" data-cheat-import>导入存档</button>
        </div>
        <input type="file" accept="${SAVE_EXTENSION}" data-cheat-file hidden>
        <div class="cheat-save-meta" data-cheat-save-meta>最后登录：—</div>
      </div>
      <div class="cheat-saves">
        <div class="cheat-saves-head">
          <span>删除存档</span>
          <small>清空本机全部进度，回到初始状态</small>
        </div>
        <button class="cheat-danger" data-cheat-reset>删除存档并重置</button>
      </div>
      <div class="cheat-saves">
        <div class="cheat-saves-head">
          <span>调试选项</span>
          <small>切换后刷新页面</small>
        </div>
        <label class="cheat-toggle"><input type="checkbox" data-debug-legacy> 是否启用老版四星五星角色</label>
      </div>
      <div class="cheat-saves">
        <div class="cheat-saves-head">
          <span>测试功能</span>
          <small>3D 战斗演武 · 独立页面</small>
        </div>
        <a class="cheat-battle" href="stages.html">进入战斗场景（测试）<span aria-hidden="true">→</span></a>
        <a class="cheat-battle" href="rpg.html">进入测试版RPG场景<span aria-hidden="true">→</span></a>
      </div>
      <div class="cheat-status" data-cheat-status>已连接本地存档 · 修改即时生效</div>
      <p class="cheat-hint">再次依次按下 <kbd>↑</kbd><kbd>↑</kbd><kbd>↓</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd><kbd>←</kbd><kbd>→</kbd><kbd>B</kbd><kbd>A</kbd> 可关闭调试菜单 · 依次点击左上、右下、左上、右下角可打开</p>
    </div>`;
  document.body.append(dialog);

  const status = dialog.querySelector('[data-cheat-status]');
  const amountInput = dialog.querySelector('[data-cheat-amount]');
  const targetSelect = dialog.querySelector('[data-cheat-target]');
  const values = new Map([...dialog.querySelectorAll('[data-value]')].map(node => [node.dataset.value, node]));
  const fileInput = dialog.querySelector('[data-cheat-file]');
  const saveMeta = dialog.querySelector('[data-cheat-save-meta]');
  const legacyToggle = dialog.querySelector('[data-debug-legacy]');
  let flashTimer;

  const read = key => key === 'contracts' ? getState().contracts || 0 : getState()[key] || 0;
  const write = (key, value) => {
    const next = Math.max(0, Math.min(MAX, Math.floor(value)));
    getState()[key] = next;
    return next;
  };

  function refresh() {
    for (const [key, node] of values) {
      const next = read(key).toLocaleString('zh-CN');
      if (node.textContent !== next) node.textContent = next;
    }
    if (legacyToggle) {
      try { legacyToggle.checked = localStorage.getItem(DEBUG_LEGACY_KEY) === '1'; } catch { legacyToggle.checked = false; }
    }
    if (saveMeta) {
      const stamp = getState().lastLoginAt;
      const next = stamp
        ? `最后登录：${new Date(stamp).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}`
        : '最后登录：—';
      if (saveMeta.textContent !== next) saveMeta.textContent = next;
    }
  }

  function flash(message) {
    if (!status) return;
    status.textContent = message;
    status.classList.add('is-flash');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      status.classList.remove('is-flash');
      status.textContent = '已连接本地存档 · 修改即时生效';
    }, 2600);
  }

  function commit(message) {
    save();
    update();
    refresh();
    flash(message);
  }

  function inject(key, amount) {
    if (!Number.isFinite(amount) || amount <= 0) return flash('请输入大于 0 的数量');
    const item = RESOURCES.find(x => x.key === key);
    const next = write(key, read(key) + amount);
    commit(`${item ? item.label : '资源'} +${Math.floor(amount).toLocaleString('zh-CN')} · 当前 ${next.toLocaleString('zh-CN')}`);
  }

  async function exportSave() {
    try {
      save();
      const name = saveFileName();
      const bytes = await encodeSaveFile(getState());
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      flash(`存档已导出 · ${name}`);
    } catch (error) {
      flash(error?.message || '存档导出失败');
    }
  }

  async function importSave(file) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const payload = await decodeSaveFile(bytes);
      const result = replaceState(payload);
      const parts = ['存档已载入'];
      const stamp = payload.lastLoginAt || payload.state.lastLoginAt;
      if (stamp) parts.push(`上次登录 ${new Date(stamp).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}`);
      if (result?.offlineLabel) parts.push(`离线 ${result.offlineLabel}`);
      if (result?.earned) parts.push(`工坊 +${result.earned.toLocaleString('zh-CN')} 合成玉`);
      flash(parts.join(' · '));
      refresh();
    } catch (error) {
      flash(error?.message || '存档导入失败');
    }
  }

  const zeroButton = dialog.querySelector('[data-cheat-zero]');
  let zeroArmed = false;
  let zeroTimer;
  function disarmZero() {
    zeroArmed = false;
    clearTimeout(zeroTimer);
    zeroButton.textContent = '全部归零';
    zeroButton.classList.remove('is-armed');
  }

  dialog.addEventListener('click', event => {
    const add = event.target.closest('[data-add]');
    if (add) return inject(add.dataset.key, Number(add.dataset.add));
    if (event.target.closest('[data-cheat-close]')) return dialog.close();
    if (event.target.closest('[data-cheat-all-characters]')) {
      const state = getState();
      for (const item of fullRoster) state.collection[item.name] = Math.max(1, state.collection[item.name] || 0);
      return commit('已获得所有角色');
    }
    if (event.target.closest('[data-cheat-all-levels]')) {
      const state = getState(); state.levels ??= {};
      for (const item of fullRoster) if (state.collection[item.name]) state.levels[item.name] = maxLevelFor(item);
      return commit('所有已拥有角色已升至满级');
    }
    if (event.target.closest('[data-cheat-max]')) {
      for (const item of RESOURCES) write(item.key, MAX);
      return commit('全部资源已注入上限');
    }
    if (event.target.closest('[data-cheat-zero]')) {
      if (!zeroArmed) {
        zeroArmed = true;
        zeroButton.textContent = '再点一次确认';
        zeroButton.classList.add('is-armed');
        clearTimeout(zeroTimer);
        zeroTimer = setTimeout(disarmZero, 3200);
        return flash('归零会清空全部资源，再点一次确认');
      }
      disarmZero();
      for (const item of RESOURCES) write(item.key, 0);
      return commit('所有资源已归零');
    }
    if (event.target.closest('[data-cheat-reset]')) {
      if (!resetArmed) {
        resetArmed = true;
        resetButton.textContent = '再点一次删除全部存档';
        resetButton.classList.add('is-armed');
        clearTimeout(resetTimer);
        resetTimer = setTimeout(disarmReset, 3600);
        return flash('删除后无法恢复，再点一次确认');
      }
      return resetSave();
    }
    if (event.target.closest('[data-cheat-export]')) return exportSave();
    if (event.target.closest('[data-cheat-import]')) return fileInput.click();
    if (event.target.closest('[data-cheat-custom]')) return inject(targetSelect.value, Math.floor(Number(amountInput.value)));
    if (event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    }
  });
  dialog.addEventListener('close', () => { disarmZero(); disarmReset(); });

  amountInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      inject(targetSelect.value, Math.floor(Number(amountInput.value)));
    }
  });

  legacyToggle?.addEventListener('change', () => {
    try { localStorage.setItem(DEBUG_LEGACY_KEY, legacyToggle.checked ? '1' : '0'); } catch {}
    save();
    window.location.reload();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file) importSave(file);
  });

  // 删除存档：需要连点两次确认，避免误触。
  const resetButton = dialog.querySelector('[data-cheat-reset]');
  let resetArmed = false;
  let resetTimer;
  function disarmReset() {
    resetArmed = false;
    clearTimeout(resetTimer);
    if (!resetButton) return;
    resetButton.textContent = '删除存档并重置';
    resetButton.classList.remove('is-armed');
  }
  function resetSave() {
    disarmReset();
    if (typeof onReset !== 'function') return flash('当前页面不支持重置存档');
    onReset();
    refresh();
    flash('存档已删除 · 已回到初始状态');
  }

  const open = () => { refresh(); if (!dialog.open) dialog.showModal(); };

  let cursor = 0;
  window.addEventListener('keydown', event => {
    if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select')) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === KONAMI[cursor]) {
      cursor += 1;
      if (cursor === KONAMI.length) {
        cursor = 0;
        dialog.open ? dialog.close() : open();
      }
    } else {
      cursor = key === KONAMI[0] ? 1 : 0;
    }
  });

  // 手势后门一：依次点击左上 → 右下 → 左上 → 右下四个角落。
  const CORNER_STEPS = ['tl', 'br', 'tl', 'br'];
  const CORNER_GAP = 2600;
  let cornerStep = 0;
  let cornerAt = 0;
  // 手势后门二：移动端在同一位置连续点击 15 次。
  const TAP_TARGET = 15;
  const TAP_RADIUS = 32;
  const TAP_GAP = 700;
  // 触摸设备或窄屏（移动端）都启用连点后门。
  const coarsePointer = (window.matchMedia?.('(pointer: coarse)').matches ?? false) || (window.matchMedia?.('(max-width: 760px)').matches ?? false);
  let tapCount = 0;
  let tapAt = 0;
  let tapX = 0;
  let tapY = 0;

  function cornerAt_(x, y) {
    const w = window.innerWidth, h = window.innerHeight;
    if (x <= w * .18 && y <= h * .22) return 'tl';
    if (x >= w * .82 && y >= h * .78) return 'br';
    return '';
  }

  window.addEventListener('pointerup', event => {
    if (event.target instanceof Element && event.target.closest('#cheat-dialog')) return;
    // 不抢真实按钮/链接的点击，只在空白区域触发隐藏手势。
    if (event.target instanceof Element && event.target.closest('button,a,input,select,textarea,label,[role="button"]')) return;
    const now = Date.now();
    const corner = cornerAt_(event.clientX, event.clientY);
    if (corner) {
      const continues = corner === CORNER_STEPS[cornerStep] && (cornerStep === 0 || now - cornerAt <= CORNER_GAP);
      if (continues) {
        cornerAt = now;
        cornerStep += 1;
        if (cornerStep === CORNER_STEPS.length) {
          cornerStep = 0;
          open();
          return;
        }
      } else {
        cornerStep = corner === CORNER_STEPS[0] ? 1 : 0;
        cornerAt = now;
      }
    } else {
      cornerStep = 0;
      cornerAt = 0;
    }
    if (!coarsePointer) return;
    if (now - tapAt <= TAP_GAP && Math.abs(event.clientX - tapX) <= TAP_RADIUS && Math.abs(event.clientY - tapY) <= TAP_RADIUS) tapCount += 1;
    else tapCount = 1;
    tapAt = now;
    tapX = event.clientX;
    tapY = event.clientY;
    if (tapCount >= TAP_TARGET) {
      tapCount = 0;
      open();
    }
  });

  const version = document.querySelector('.version');
  if (version) {
    version.title = '调试菜单：↑ ↑ ↓ ↓ ← → ← → B A';
    version.addEventListener('dblclick', () => (dialog.open ? dialog.close() : open()));
  }

  return { refresh, open };
}
