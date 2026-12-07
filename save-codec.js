const MAGIC = 'YSTR';
const MAGIC_BYTES = MAGIC.length;
const FORMAT_VERSION = 1;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MAGIC_BYTES + 1 + SALT_BYTES + IV_BYTES;
const MAX_BYTES = 4 * 1024 * 1024;
const ITERATIONS = 150000;
// 客户端固定口令只用于防止普通玩家手改存档，无法抵御阅读源码的人。
const PASSPHRASE = 'Yesterstellar//gachamu//save-v1//7f3c9a2e';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function cryptoApi() {
  if (globalThis.crypto?.subtle) return globalThis.crypto;
  if (typeof process !== 'undefined' && process.versions?.node) {
    const { webcrypto } = await import('node:crypto');
    return webcrypto;
  }
  throw new Error('当前环境不支持加密存档');
}

async function deriveKey(api, salt) {
  const base = await api.subtle.importKey('raw', encoder.encode(PASSPHRASE), 'PBKDF2', false, ['deriveKey']);
  return api.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

const isSaveState = state => Boolean(state)
  && Number.isSafeInteger(state.total) && state.total >= 0
  && Number.isSafeInteger(state.pity) && state.pity >= 0 && state.pity <= 98
  && Boolean(state.collection) && typeof state.collection === 'object' && !Array.isArray(state.collection)
  && Array.isArray(state.history);

export async function encodeSaveFile(state, now = Date.now()) {
  if (!isSaveState(state)) throw new Error('当前存档数据不完整，无法导出');
  const api = await cryptoApi();
  const payload = JSON.stringify({ format: 'YesterstellarSave', version: 1, exportedAt: now, lastLoginAt: state.lastLoginAt || now, state });
  const salt = api.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = api.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(api, salt);
  const cipher = new Uint8Array(await api.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(payload)));
  const file = new Uint8Array(HEADER_BYTES + cipher.length);
  file.set(encoder.encode(MAGIC), 0);
  file[MAGIC_BYTES] = FORMAT_VERSION;
  file.set(salt, MAGIC_BYTES + 1);
  file.set(iv, MAGIC_BYTES + 1 + SALT_BYTES);
  file.set(cipher, HEADER_BYTES);
  return file;
}

export async function decodeSaveFile(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < HEADER_BYTES + TAG_BYTES) throw new Error('存档文件不完整');
  if (bytes.length > MAX_BYTES) throw new Error('存档文件过大');
  if (decoder.decode(bytes.slice(0, MAGIC_BYTES)) !== MAGIC) throw new Error('不是 Yesterstellar 存档文件');
  const version = bytes[MAGIC_BYTES];
  if (version !== FORMAT_VERSION) throw new Error(`不支持的存档版本：${version}`);
  const salt = bytes.slice(MAGIC_BYTES + 1, MAGIC_BYTES + 1 + SALT_BYTES);
  const iv = bytes.slice(MAGIC_BYTES + 1 + SALT_BYTES, HEADER_BYTES);
  const cipher = bytes.slice(HEADER_BYTES);
  const api = await cryptoApi();
  const key = await deriveKey(api, salt);
  let plain;
  try {
    plain = await api.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  } catch {
    throw new Error('存档解密失败，文件可能已损坏或被修改');
  }
  let payload;
  try {
    payload = JSON.parse(decoder.decode(plain));
  } catch {
    throw new Error('存档内容无法解析');
  }
  if (!payload || payload.format !== 'YesterstellarSave' || payload.version !== 1 || !isSaveState(payload.state)) {
    throw new Error('存档内容无效');
  }
  return payload;
}

export const SAVE_EXTENSION = '.yst';

export function saveFileName(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `Yesterstellar-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${SAVE_EXTENSION}`;
}
