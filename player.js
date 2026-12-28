import {roster} from './gacha.js';
import {normalizePlayerExperience} from './player-progression.js';

export const DEBUG_PLAYER_NAME = 'gmggm325325325';
export function validPlayerName(name) {
  const length = Array.from(name.trim()).length;
  return length >= 3 && length <= 15;
}
export function playerSignatureLength(value) {
  return Array.from(value).reduce((sum, character) => sum + (character.codePointAt(0) > 255 ? 2 : 1), 0);
}
export function limitPlayerSignature(value) {
  let result = '', length = 0;
  for (const character of String(value).replace(/[\r\n\t]+/g, ' ')) {
    length += character.codePointAt(0) > 255 ? 2 : 1;
    if (length > 60) break;
    result += character;
  }
  return result;
}
export function normalizePlayerSignature(value) {
  return typeof value === 'string' ? limitPlayerSignature(value.trim()) : '';
}
export function normalizePlayer(player, collection) {
  const candidate = typeof player?.name === 'string' ? player.name.trim() : '';
  const name = validPlayerName(candidate) && candidate !== DEBUG_PLAYER_NAME ? candidate : '';
  const avatar = roster.some(item=>item.name===player?.avatar && collection[item.name]) ? player.avatar : null;
  const signature = normalizePlayerSignature(player?.signature);
  return {name,avatar,experience:normalizePlayerExperience(player?.experience),...(signature ? {signature} : {})};
}
export function avatarMarkup(name) {
  const item = roster.find(item=>item.name===name);
  if (!item) return '<span class="user-avatar default-user" aria-hidden="true"><span class="user-head"></span><span class="user-shoulders"></span></span>';
  const avatar = item.avatar || (item.theme === 'programming' ? 'assets/avatars/java-character.webp' : 'assets/avatars/character.webp');
  return `<span class="user-avatar" aria-hidden="true"><img class="user-avatar-img" src="${avatar}" alt=""></span>`;
}
