// In-game motion preference. The browser/OS reduced-motion query is intentionally not used.
export const MOTION_STORAGE_KEY = 'gachamu-reduced-motion';
const MOTION_CHANGE_EVENT = 'yesterstellar:motion-change';

function readStoredPreference() {
  try { return localStorage.getItem(MOTION_STORAGE_KEY) === '1'; } catch { return false; }
}

export function applyMotionPreference(value = readStoredPreference()) {
  const reduced = Boolean(value);
  document.documentElement.dataset.reducedMotion = reduced ? 'true' : 'false';
  return reduced;
}

export function isReducedMotion() {
  const current = document.documentElement.dataset.reducedMotion;
  if (current === 'true') return true;
  if (current === 'false') return false;
  return readStoredPreference();
}

export function setReducedMotion(value) {
  const reduced = Boolean(value);
  try { localStorage.setItem(MOTION_STORAGE_KEY, reduced ? '1' : '0'); } catch {}
  applyMotionPreference(reduced);
  window.dispatchEvent(new CustomEvent(MOTION_CHANGE_EVENT, {detail: {reducedMotion: reduced}}));
}

export function onReducedMotionChange(callback) {
  const listener = event => callback(Boolean(event.detail?.reducedMotion ?? isReducedMotion()));
  window.addEventListener(MOTION_CHANGE_EVENT, listener);
  return () => window.removeEventListener(MOTION_CHANGE_EVENT, listener);
}

// A small MediaQueryList-shaped adapter, so feature modules can keep watching motion changes.
export const reducedMotion = {
  get matches() { return isReducedMotion(); },
  addEventListener(type, listener) { if (type === 'change') window.addEventListener(MOTION_CHANGE_EVENT, listener); },
  removeEventListener(type, listener) { if (type === 'change') window.removeEventListener(MOTION_CHANGE_EVENT, listener); }
};

if (typeof window !== 'undefined') {
  applyMotionPreference();
  window.addEventListener('storage', event => {
    if (event.key !== MOTION_STORAGE_KEY) return;
    applyMotionPreference();
    window.dispatchEvent(new CustomEvent(MOTION_CHANGE_EVENT, {detail: {reducedMotion: readStoredPreference()}}));
  });
}
