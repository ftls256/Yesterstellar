import {roster,operatorPortrait} from './gacha.js';

export const DEBUG_PLAYER_NAME = 'gmggm325325325';
export function validPlayerName(name) {
  const length = Array.from(name.trim()).length;
  return length >= 3 && length <= 15;
}
export function normalizePlayer(player, collection) {
  const candidate = typeof player?.name === 'string' ? player.name.trim() : '';
  const name = validPlayerName(candidate) && candidate !== DEBUG_PLAYER_NAME ? candidate : '';
  const avatar = roster.some(item=>item.name===player?.avatar && collection[item.name]) ? player.avatar : null;
  return {name,avatar};
}
export function avatarMarkup(name) {
  const item = roster.find(item=>item.name===name);
  if (!item) return '<span class="user-avatar default-user" aria-hidden="true"><span class="user-head"></span><span class="user-shoulders"></span></span>';
  const source = operatorPortrait(item);
  const crops = {
    'assets/characters/second-compose.webp':[49,34,600,0],
    'assets/characters/fireshadow.webp':[49,36,750,0],
    'assets/characters/xu-xinyuan.webp':[53,42,650,0],
    'assets/characters/yuan-minglong.webp':[34,66,650,180],
  };
  const [x,y,zoom,rotation] = crops[source] || [58,30,350,0];
  return `<span class="user-avatar" aria-hidden="true"><span class="avatar-crop" style="transform:rotate(${rotation}deg)"><img src="${source}" alt="" style="width:${zoom}%;transform:translate(-${x}%,-${y}%)"></span></span>`;
}
