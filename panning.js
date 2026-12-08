// 视口平移：鼠标拖拽 + 滚轮；axis='x' 时只做横向平移（卡牌提升用）。
export function enablePanning(viewport, { axis = 'xy', onPan } = {}) {
  if (!viewport) return;
  const horizontalOnly = axis === 'x';
  let origin = null;
  let moved = false;
  const threshold = 6;
  let suppressTimer = 0;

  viewport.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    if (event.target.closest('input,textarea,select')) return;
    origin = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop, id: event.pointerId };
    moved = false;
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
    event.preventDefault();
  });

  const finish = () => {
    if (!origin) return;
    try { if (viewport.hasPointerCapture?.(origin.id)) viewport.releasePointerCapture(origin.id); } catch {}
    viewport.classList.remove('is-panning');
    origin = null;
    if (moved) {
      onPan?.();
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
      viewport.scrollLeft += delta;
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
    if (horizontalOnly) viewport.scrollBy({ left: value, behavior: 'smooth' });
    else viewport.scrollBy({ left: value[0], top: value[1], behavior: 'smooth' });
  });
}
