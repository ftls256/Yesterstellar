import {isReducedMotion} from './motion-preference.js';
// 卡牌视口平移引擎：拖拽 / 滚轮 / 键盘共用同一套速度与回弹模型。
// 拖拽和惯性都可以越过内容边界（无上限），松手或滑行停止后自动回弹到边界。
export function enablePanning(viewport, { axis = 'x', onPan } = {}) {
  if (!viewport) return null;
  const content = viewport.firstElementChild;
  if (!content) return null;
  const horizontalOnly = axis === 'x';

  const WHEEL_SCALE = 0.62;       // 滚轮位移折算
  const WHEEL_IMPULSE = WHEEL_SCALE / 333 * 2.5; // 滚轮总位移约等于 delta * 1.55（0.62 × 2.5）
  const FRICTION = 0.95;          // 界内惯性衰减
  const OVERSHOOT_FRICTION = 0.75; // 越界后更快刹车
  const MIN_SPEED = 0.02;         // px/ms
  const MAX_SPEED = 2.8;          // px/ms
  const IDLE_LIMIT = 120;         // 松手前停顿上限
  const SAMPLE_WINDOW = 160;
  const SPRING_MS = 280;

  let offset = 0;
  let velocity = 0;
  let frame = 0;
  let lastTick = 0;
  let origin = null;
  let moved = false;
  let samples = [];
  let suppressTimer = 0;

  const reducedMotion = () => isReducedMotion() === true;
  const maxOffset = () => Math.max(0, content.scrollWidth - viewport.clientWidth);
  const clampOffset = value => Math.max(0, Math.min(maxOffset(), value));

  function render() {
    content.style.transform = offset ? `translate3d(${-offset}px, 0, 0)` : '';
  }

  function stopFrame() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  function stopMotion() {
    stopFrame();
    velocity = 0;
  }

  function springTo(target) {
    stopFrame();
    const from = offset;
    const delta = target - from;
    if (Math.abs(delta) < 0.5 || reducedMotion()) {
      offset = target;
      render();
      return;
    }
    const duration = Math.min(700, Math.max(SPRING_MS, Math.abs(delta) * 0.6));
    const started = performance.now();
    const step = now => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      offset = from + delta * eased;
      render();
      if (progress < 1) frame = requestAnimationFrame(step);
      else { frame = 0; offset = target; render(); }
    };
    frame = requestAnimationFrame(step);
  }

  function settle() {
    const max = maxOffset();
    if (offset < 0) return springTo(0);
    if (offset > max) return springTo(max);
    offset = clampOffset(offset);
    render();
  }

  function physics() {
    stopFrame();
    lastTick = performance.now();
    const step = now => {
      const elapsed = Math.min(40, now - lastTick);
      lastTick = now;
      const max = maxOffset();
      const outside = offset < 0 ? -offset : offset > max ? offset - max : 0;
      velocity *= Math.pow(outside > 0 ? OVERSHOOT_FRICTION : FRICTION, elapsed / 16.67);
      offset += velocity * elapsed;
      render();
      if (outside > 0 && Math.abs(velocity) < 0.3) {
        frame = 0;
        springTo(offset < 0 ? 0 : max);
        return;
      }
      if (outside === 0 && Math.abs(velocity) < MIN_SPEED) {
        frame = 0;
        velocity = 0;
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  function releaseVelocity() {
    const now = performance.now();
    const recent = samples.filter(sample => now - sample.time <= SAMPLE_WINDOW);
    if (recent.length < 2) return 0;
    const last = recent[recent.length - 1];
    if (now - last.time > IDLE_LIMIT) return 0;
    const first = recent[0];
    const interval = last.time - first.time;
    return interval > 0 ? (last.offset - first.offset) / interval : 0;
  }

  viewport.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target.closest('input,textarea,select')) return;
    stopMotion();
    origin = { x: event.clientX, y: event.clientY, offset, id: event.pointerId };
    moved = false;
    samples = [{ time: performance.now(), offset }];
    clearTimeout(suppressTimer);
  });

  viewport.addEventListener('pointermove', event => {
    if (!origin) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    if (!moved) {
      moved = true;
      viewport.classList.add('is-panning');
      try { viewport.setPointerCapture(origin.id); } catch {}
    }
    // 不设上下限：可以一直拖，松手后再回弹。
    offset = origin.offset - dx;
    render();
    samples.push({ time: performance.now(), offset });
    if (samples.length > 24) samples.shift();
    event.preventDefault();
  });

  const finish = () => {
    if (!origin) return;
    try { if (viewport.hasPointerCapture?.(origin.id)) viewport.releasePointerCapture(origin.id); } catch {}
    viewport.classList.remove('is-panning');
    const speed = releaseVelocity();
    origin = null;
    samples = [];
    if (!moved) return;
    onPan?.();
    const max = maxOffset();
    if (offset < 0 || offset > max) {
      springTo(offset < 0 ? 0 : max);
    } else if (Math.abs(speed) > MIN_SPEED) {
      velocity = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, speed));
      physics();
    }
    // 拖拽结束后紧跟的 click 不应打开角色详情。
    suppressTimer = setTimeout(() => { moved = false; }, 0);
  };
  viewport.addEventListener('pointerup', finish);
  viewport.addEventListener('pointercancel', finish);
  window.addEventListener('blur', finish);

  viewport.addEventListener('click', event => {
    if (!moved) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    moved = false;
  }, true);

  viewport.addEventListener('wheel', event => {
    if (maxOffset() <= 0) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!delta) return;
    event.preventDefault();
    stopFrame();
    // 滚轮也走速度模型：连续滚动会叠加，停下后自然滑行，越界后回弹。
    velocity = Math.max(-MAX_SPEED * 2, Math.min(MAX_SPEED * 2, velocity + delta * WHEEL_IMPULSE));
    if (!frame) physics();
  }, { passive: false });

  viewport.addEventListener('keydown', event => {
    const step = 220;
    const map = horizontalOnly
      ? { ArrowLeft: -step, ArrowRight: step, ArrowUp: -step, ArrowDown: step }
      : { ArrowLeft: [0, -step], ArrowRight: [0, step], ArrowUp: [-step, 0], ArrowDown: [step, 0] };
    const value = map[event.key];
    if (value === undefined) return;
    event.preventDefault();
    stopMotion();
    const target = horizontalOnly ? offset + value : offset + value[0];
    springTo(clampOffset(target));
  });

  const resizeObserver = new ResizeObserver(() => settle());
  resizeObserver.observe(viewport);

  // 浏览器在聚焦/scrollIntoView 时仍会改写 scrollLeft；把它折算回 offset，避免和 transform 叠加。
  viewport.addEventListener('scroll', () => {
    const left = viewport.scrollLeft;
    const top = viewport.scrollTop;
    if (!left && !top) return;
    offset = clampOffset(offset + (horizontalOnly ? left : left));
    render();
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
  });

  render();

  return {
    getOffset: () => offset,
    setOffset: value => {
      stopMotion();
      offset = clampOffset(value);
      render();
    },
    refresh: () => settle(),
    destroy: () => {
      stopMotion();
      resizeObserver.disconnect();
      content.style.transform = '';
    },
  };
}
