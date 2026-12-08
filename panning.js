// 鼠标拖拽平移（触屏交给浏览器原生滚动），用于卡牌提升的棋盘视口。
export function enablePanning(viewport, { onPan } = {}) {
  if (!viewport) return;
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
    viewport.scrollTop = origin.top - dy;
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

  viewport.addEventListener('keydown', event => {
    const step = 160;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!delta) return;
    event.preventDefault();
    viewport.scrollBy({ left: delta[0], top: delta[1], behavior: 'smooth' });
  });
}
