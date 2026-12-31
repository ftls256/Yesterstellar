// The battle screen uses this ordered deck: first seven are opening, rest reserve.
export const BATTLE_DECK_KEY = 'yesterstellar-battle-deck-v1';
export const OPENING_LIMIT = 7;
export const DECK_LIMIT = 14;
export function readFormation(storage, ownedNames) {
  const allowed = new Set(ownedNames);
  let names;
  try { names = JSON.parse(storage.getItem(BATTLE_DECK_KEY)); } catch {}
  if (!Array.isArray(names) || names.length > DECK_LIMIT) names = ownedNames;
  return [...new Set(names)].filter(name => allowed.has(name)).slice(0,DECK_LIMIT);
}
export function changeFormation(names, name, action, ownedNames) {
  if (action==='remove') return names.filter(item=>item!==name);
  const i=names.indexOf(name);
  if(action==='add') return i<0&&names.length<DECK_LIMIT&&ownedNames.includes(name)?[...names,name]:names;
  const target=i+(action==='up'?-1:1);
  if(i<0||target<0||target>=names.length||!['up','down'].includes(action))return names;
  const next=[...names];[next[i],next[target]]=[next[target],next[i]];return next;
}
export function saveFormation(storage,names) { storage.setItem(BATTLE_DECK_KEY,JSON.stringify(names)); }
