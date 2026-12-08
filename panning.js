// 视口平移：鼠标拖拽（带惯性）+ 滚轮；axis='x' 时只做横向平移（卡牌提升用）。
export function enablePanning(viewport, { axis = 'xy', onPan } = {}) {
  if (!viewport) return;
  const horizontalOnly = axis === 'x';
  const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  // 滚轮略放慢，拖拽释放后按当前速度滑行再衰减。
  const wheelScale = 0.62;
  const frictionPerFrame = 0.92;
  const maxVelocity = 2.4;
  const minVelocity = 0.02;
  let origin = null;
  let moved = false;
  const threshold = 6;
  let suppressTimer = 0;
  let inertiaFrame = 0;
  let velocity = 0;
  let lastSample = { time: 0, left: 0, top: 0 };

  const stopInertia = () => {
    if (inertiaFrame) cancelAnimationFrame(inertiaFrame);
    inertiaFrame = 0;
    velocity = 0;
  };

  const sample = () => {
    const time = performance.now();
    const left = viewport.scrollLeft;
    const top = viewport.scrollTop;
    if (lastSample.time && time > lastSample.time) {
      const elapsed = time - lastSample.time;
      // 平滑处理，避免最后一帧抖动决定滑行速度。
      velocity = velocity * 0.7 + ((left - lastSample.left) / elapsed) * 0.3;
    }
    lastSample = { time, left, top };
  };

  const startInertia = initial => {
    stopInertia();
    if (prefersReducedMotion() || Math.abs(initial) < minVelocity) return;
    let speed = Math.max(-maxVelocity, Math.min(maxVelocity, initial));
    let previous = performance.now();
    const step = now => {
      const elapsed = Math.min(40, now - previous);
      previous = now;
      const before = viewport.scrollLeft;
      viewport.scrollLeft = before + speed * elapsed;
      // 到边界后立刻停下，避免空转。
      if (viewport.scrollLeft === before) { inertiaFrame = 0; return; }
      speed *= Math.pow(frictionPerFrame, elapsed / 16.67);
      if (Math.abs(speed) < minVelocity) { inertiaFrame = 0; return; }
      inertiaFrame = requestAnimationFrame(step);
    };
    inertiaFrame = requestAnimationFrame(step);
  };

  viewport.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    if (event.target.closest('input,textarea,select')) return;
    stopInertia();
    origin = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop, id: event.pointerId };
    moved = false;
    velocity = 0;
    lastSample = { time: performance.now(), left: viewport.scrollLeft, top: viewport.scrollTop };
    clearTimeout(suppressTimer);
  });

  viewport.addEventListener('pointermove', event => {
    if (!origin) return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    if (!moved && Math.hypot(dx, dy) < threshold) return;
    if (!moved) {
      moved = true;
      viewport.classList.add('is-panning');
      try { viewport.setPointerCapture(origin.id); } catch {}
    }
    viewport.scrollLeft = origin.left - dx;
    if (!horizontalOnly) viewport.scrollTop = origin.top - dy;
    sample();
    event.preventDefault();
  });

  const finish = () => {
    if (!origin) return;
    try { if (viewport.hasPointerCapture?.(origin.id)) viewport.releasePointerCapture(origin.id); } catch {}
    viewport.classList.remove('is-panning');
    origin = null;
    if (moved) {
      onPan?.();
      // 停顿后再松手不应继续滑行。
      const idle = performance.now() - lastSample.time > 90;
      startInertia(idle ? 0 : velocity);
      velocity = 0;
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
      stopInertia();
      viewport.scrollLeft += delta * wheelScale;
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
    stopInertia();
    if (horizontalOnly) viewport.scrollBy({ left: value, behavior: 'smooth' });
    else viewport.scrollBy({ left: value[0], top: value[1], behavior: 'smooth' });
  });
}
