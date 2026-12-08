// 通过 HTTP 响应头的 Date 校准时间，避免修改本机时钟刷取离线收益。
// 站点为纯静态：向同源的静态资源发一次请求，读取服务器返回的 Date 头。
const REQUEST_TIMEOUT = 8000;
const HEADER_CANDIDATES = [
  { url: 'index.html', method: 'HEAD' },
  { url: 'package.json', method: 'GET' },
];

let offset = 0;
let synced = false;
let syncedAt = 0;
let lastError = null;
// 校准后改用单调计时器，改系统时钟不会影响游戏内时间。
let baseServer = 0;
let basePerf = 0;

const performanceNow = () => (typeof performance === 'object' && typeof performance.now === 'function' ? performance.now() : null);

/** 校准后的当前时间（毫秒）；未校准时退化为本机时间。 */
export function now() {
  if (synced) {
    const elapsed = performanceNow();
    if (elapsed !== null) return Math.round(baseServer + elapsed - basePerf);
  }
  return Date.now() + offset;
}

/** 是否已经与服务器时间对齐。 */
export function isSynced() {
  return synced;
}

/** 仅在时间已校准时返回当前时间，否则返回 null。 */
export function trustedNow() {
  return synced ? now() : null;
}

export function clockState() {
  return { synced, offset, syncedAt, error: lastError?.message || null };
}

/**
 * 用 HTTP Date 头计算本机与服务端的偏移。
 * Date 头只精确到秒且被向下截断，因此偏移也向下取整到秒，绝不高估时间。
 */
export function offsetFromDateHeader(header, startedAt, finishedAt) {
  const server = Date.parse(header || '');
  if (!Number.isFinite(server)) return null;
  const elapsed = Math.max(0, Number(finishedAt) - Number(startedAt));
  const midpoint = Number(startedAt) + elapsed / 2;
  return Math.floor((server - midpoint) / 1000) * 1000;
}

async function requestOffset({ url, method }, fetchImpl) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT) : null;
  const startedAt = Date.now();
  try {
    const response = await fetchImpl(`${url}?clock=${startedAt}`, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Cache-Control': 'no-cache' },
      signal: controller?.signal,
    });
    const finishedAt = Date.now();
    if (!response.ok) throw new Error(`时间服务器返回 HTTP ${response.status}`);
    const next = offsetFromDateHeader(response.headers.get('date'), startedAt, finishedAt);
    if (next === null) throw new Error('时间响应缺少 Date 头');
    return next;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * 与时间服务器对齐。返回是否成功；失败时 keep 旧的偏移不变（首次失败则保持 0）。
 */
export async function syncClock({ fetchImpl = typeof fetch === 'function' ? fetch : null, candidates = HEADER_CANDIDATES } = {}) {
  lastError = null;
  const previousSync = synced;
  if (!fetchImpl) {
    lastError = new Error('当前环境不支持 fetch');
    return false;
  }
  for (const candidate of candidates) {
    try {
      const next = await requestOffset(candidate, fetchImpl);
      offset = next;
      baseServer = Date.now() + next;
      basePerf = performanceNow() ?? 0;
      synced = true;
      syncedAt = Date.now();
      return true;
    } catch (error) {
      lastError = error;
    }
  }
  // 已经成功校准过的会话继续沿用单调计时，短暂断网不会中断收益。
  synced = previousSync;
  return false;
}

/** 仅测试用：恢复初始状态。 */
export function resetClockForTests({ offset: nextOffset = 0, synced: nextSynced = false } = {}) {
  offset = nextOffset;
  synced = nextSynced;
  syncedAt = 0;
  baseServer = 0;
  basePerf = 0;
  lastError = null;
}
