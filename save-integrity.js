import {saveMac} from './integrity-hash.js';

export const GAME_SAVE_KEY = 'gachamu-v1';
const SECRET_KEY = 'yst-integrity-key-v1';
const FLAG_KEY = 'yst-integrity-flag-v1';
// Browser-only tamper indication, not a server-authoritative anti-cheat boundary.
let storage, nativeSet, nativeRemove, secret = '', flagged = false, lastRaw;
const listeners = new Set();
export function hasCheatLimit(value) {
  const pending = [value], visited = new WeakSet();
  while (pending.length) {
    const item = pending.pop();
    if (typeof item === 'number' && item >= Number.MAX_SAFE_INTEGER) return true;
    if (item && typeof item === 'object' && !visited.has(item)) {
      visited.add(item);
      for (const child of Object.values(item)) pending.push(child);
    }
  }
  return false;
}
export function checkStateIntegrity(state) {
  if (hasCheatLimit(state)) flag();
  return flagged;
}
function notify() { for (const listener of listeners) listener(flagged); }
function flag() {
  if (flagged) return;
  flagged = true;
  try { nativeSet(FLAG_KEY,'1'); } catch {}
  notify();
}
function signed(state) {
  const {_integrity, ...data} = state;
  return JSON.stringify({...data, _integrity:saveMac(secret,JSON.stringify(data))});
}
function valid(raw) {
  try {
    const {_integrity, ...data} = JSON.parse(raw);
    return typeof _integrity === 'string' && _integrity === saveMac(secret,JSON.stringify(data));
  } catch { return false; }
}
export function checkSaveIntegrity() {
  if (!storage) return flagged;
  try {
    const raw = storage.getItem(GAME_SAVE_KEY);
    if (raw !== lastRaw) {
      if (raw === null || !valid(raw)) flag();
      try {checkStateIntegrity(JSON.parse(raw));} catch {}
      lastRaw = raw;
    }
    if (storage.getItem(SECRET_KEY) !== secret || storage.getItem(FLAG_KEY) === '1') flag();
  } catch {}
  return flagged;
}
export function subscribeIntegrity(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function writeGameSave(state) {
  checkSaveIntegrity();
  checkStateIntegrity(state);
  if (flagged) state.cheated = true;
  if (state.cheated) flag();
  const raw = signed(state);
  nativeSet(GAME_SAVE_KEY,raw);
  lastRaw = raw;
}
export function resetGameSave() {
  nativeRemove(GAME_SAVE_KEY);
  nativeRemove(FLAG_KEY);
  nativeSet(SECRET_KEY,secret);
  lastRaw = null;
  flagged = false;
  notify();
}

if (typeof window !== 'undefined') {
  try {
    storage = window.localStorage;
    const proto = Storage.prototype;
    const set = proto.setItem, remove = proto.removeItem, clear = proto.clear;
    nativeSet = (key,value) => set.call(storage,key,value);
    nativeRemove = key => remove.call(storage,key);
    secret = storage.getItem(SECRET_KEY) || '';
    flagged = storage.getItem(FLAG_KEY) === '1';
    lastRaw = storage.getItem(GAME_SAVE_KEY);
    if (!secret) {
      secret = [...crypto.getRandomValues(new Uint8Array(32))].map(n=>n.toString(16).padStart(2,'0')).join('');
      nativeSet(SECRET_KEY,secret);
      // Adopt existing saves once when this feature is installed; never punish migration.
      if (lastRaw !== null) {
        try {lastRaw=signed(JSON.parse(lastRaw)); nativeSet(GAME_SAVE_KEY,lastRaw);} catch {flag();}
      }
    } else if (lastRaw !== null && !valid(lastRaw)) flag();
    try {
      const saved = JSON.parse(lastRaw);
      if (saved?.cheated === true) flag();
      checkStateIntegrity(saved);
    } catch {}
    // Detect same-page write attempts immediately, including changes reverted before polling.
    proto.setItem = function(key,value) {
      if (this === storage && [GAME_SAVE_KEY,SECRET_KEY,FLAG_KEY].includes(String(key)) && storage.getItem(key) !== String(value)) flag();
      return set.call(this,key,value);
    };
    proto.removeItem = function(key) {
      if (this === storage && [GAME_SAVE_KEY,SECRET_KEY,FLAG_KEY].includes(String(key)) && storage.getItem(key) !== null) flag();
      return remove.call(this,key);
    };
    proto.clear = function() { if (this === storage) flag(); return clear.call(this); };
    window.addEventListener('storage', checkSaveIntegrity);
    window.addEventListener('pageshow', checkSaveIntegrity);
    document.addEventListener('visibilitychange', checkSaveIntegrity);
    // DevTools storage edits and property assignments can bypass Storage methods.
    setInterval(checkSaveIntegrity,500);
  } catch { storage = null; }
}
