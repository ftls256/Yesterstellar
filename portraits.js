// 全局立绘偏好：所有界面共用同一份按角色保存的立绘选择。
const SKIN_STORE = 'gachamu-character-skins';

export function selectedSkin(name) {
  try {
    const map = JSON.parse(localStorage.getItem(SKIN_STORE) || '{}');
    return map[name] === 'default' || map[name] === 'awakened' ? map[name] : null;
  } catch { return null; }
}

export function setSelectedSkin(name, variant) {
  if (variant !== 'default' && variant !== 'awakened') return;
  try {
    const map = JSON.parse(localStorage.getItem(SKIN_STORE) || '{}');
    map[name] = variant;
    localStorage.setItem(SKIN_STORE, JSON.stringify(map));
  } catch {}
}

export function clearSelectedSkin(name) {
  try {
    const map = JSON.parse(localStorage.getItem(SKIN_STORE) || '{}');
    delete map[name];
    localStorage.setItem(SKIN_STORE, JSON.stringify(map));
  } catch {}
}
