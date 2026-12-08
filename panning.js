// 视口平移：鼠标拖拽（边界橡皮筋 + 松手回弹 + 惯性）、滚轮、键盘。
// axis='x' 时只做横向平移（卡牌提升用）。
export function enablePanning(viewport, { axis = 'xy', onPan } = {}) {
  if (!viewport) return;
  const horizontalOnly = axis === 'x';
  const content = viewport.firstElementChild;
  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  const WHEEL_SCALE = 0.62;   // 滚轮略放慢
  const FRICTION = 0.95;      // 惯性每帧衰减
  const MIN_SPEED = 0.02;     // px/ms，低于此值停止滑行
  const MAX_SPEED = 2.8;      // px/ms，限制甩动初速
  const IDLE_LIMIT = 120;     // 松手前停顿超过该时长则不滑行
  const SAMPLE_WINDOW = 160;  // 估算速度的采样窗口
  const RESISTANCE = 0.45;    // 越界拖拽阻尼
  const MAX_OVERSCROLL = 120; // 越界最大位移
  const SPRING_MS = 280;      // 回弹时长

  let origin = null;
  let moved = false;
  let suppressTimer = 0;
  let inertiaFrame = 0;
  let springFrame = 0;
  let overshoot = 0;
  let samples = [];

  const maxScrollLeft = () => Math.max(0, viewport.scrollWidth - viewport.clientWidth);

  function applyOvershoot(value) {
    const next = Math.round(value * 10) / 10;
    if (next === overshoot) return;
    overshoot = next;
    if (content) content.style.transform = next ? `translate3d(${next}px,0,0)` : '';
  }

  function stopMotion() {
    if (inertiaFrame) cancelAnimationFrame(inertiaFrame);
    if (springFrame) cancelAnimationFrame(springFrame);
    inertiaFrame = 0;
    springFrame = 0;
  }

  function springBack() {
    if (!overshoot) return;
    if (reducedMotion()) { applyOvershoot(0); return; }
    const from = overshoot;
    const started = performance.now();
    const step = now => {
      const progress = Math.min(1, (now - started) / SPRING_MS);
      const eased = 1 - Math.pow(1 - progress, 3);
      applyOvershoot(from * (1 - eased));
      if (progress < 1) springFrame = requestAnimationFrame(step);
      else { springFrame = 0; applyOvershoot(0); }
    };
    springFrame = requestAnimationFrame(step);
  }

  function releaseVelocity() {
    const now = performance.now();
    const recent = samples.filter(sample => now - sample.time <= SAMPLE_WINDOW);
    if (recent.length < 2) return 0;
    const last = recent[recent.length - 1];
    // 松手前已经停住，就不该继续滑行。
    if (now - last.time > IDLE_LIMIT) return 0;
    const first = recent[0];
    const elapsed = last.time - first.time;
    return elapsed > 0 ? (last.left - first.left) / elapsed : 0;
  }

  function startInertia(initial) {
    stopMotion();
    if (reducedMotion() || Math.abs(initial) < MIN_SPEED) return;
    let speed = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, initial));
    let previous = performance.now();
    const step = now => {
      const elapsed = Math.min(40, now - previous);
      previous = now;
      const before = viewport.scrollLeft;
      viewport.scrollLeft = before + speed * elapsed;
      if (viewport.scrollLeft === before) { inertiaFrame = 0; return; }
      speed *= Math.pow(FRICTION, elapsed / 16.67);
      if (Math.abs(speed) < MIN_SPEED) { inertiaFrame = 0; return; }
      inertiaFrame = requestAnimationFrame(step);
    };
    inertiaFrame = requestAnimationFrame(step);
  }

  viewport.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    if (event.target.closest('input,textarea,select')) return;
    stopMotion();
    applyOvershoot(0);
    origin = {
      x: event.clientX,
      y: event.clientY,
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
      max: maxScrollLeft(),
      id: event.pointerId,
    };
    moved = false;
    samples = [{ time: performance.now(), left: viewport.scrollLeft }];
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
    if (horizontalOnly) {
      const raw = origin.left - dx;
      if (raw < 0) {
        viewport.scrollLeft = 0;
        applyOvershoot(Math.min(MAX_OVERSCROLL, -raw * RESISTANCE));
      } else if (raw > origin.max) {
        viewport.scrollLeft = origin.max;
        applyOvershoot(-Math.min(MAX_OVERSCROLL, (raw - origin.max) * RESISTANCE));
      } else {
        viewport.scrollLeft = raw;
        applyOvershoot(0);
      }
    } else {
      viewport.scrollLeft = origin.left - dx;
      viewport.scrollTop = origin.top - dy;
    }
    samples.push({ time: performance.now(), left: viewport.scrollLeft });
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
    if (moved) {
      onPan?.();
      if (overshoot) springBack();
      else startInertia(speed);
      // 拖拽结束后紧跟的 click 不应打开角色详情。
      suppressTimer = setTimeout(() => { moved = false; }, 0);
    }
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

  if (horizontalOnly) {
    // 纵向滚轮/触控板手势转换成横向平移，避免整页被滚走。
    viewport.addEventListener('wheel', event => {
      if (viewport.scrollWidth <= viewport.clientWidth + 1) return;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!delta) return;
      event.preventDefault();
      stopMotion();
      applyOvershoot(0);
      viewport.scrollLeft += delta * WHEEL_SCALE;
    }, { passive: false });
  }

  viewport.addEventListener('keydown', event => {
    const step = horizontalOnly ? 220 : 160;
    const map = horizontalOnly
      ? { ArrowLeft: -step, ArrowRight: step, ArrowUp: -step, ArrowDown: step }
      : { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const value = map[event.key];
    if (value === undefined) return;
    event.preventDefault();
    stopMotion();
    applyOvershoot(0);
    if (horizontalOnly) viewport.scrollBy({ left: value, behavior: 'smooth' });
    else viewport.scrollBy({ left: value[0], top: value[1], behavior: 'smooth' });
  });
}
