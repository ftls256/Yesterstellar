export function enableHorizontalDrag(element) {
  let origin;
  let moved = false;
  element.addEventListener('dragstart',event=>event.preventDefault());
  element.addEventListener('pointerdown',event=>{
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    origin={x:event.clientX,left:element.scrollLeft,id:event.pointerId};moved=false;
  });
  element.addEventListener('pointermove',event=>{
    if (!origin) return;
    const distance=event.clientX-origin.x;
    if (!moved && Math.abs(distance)<8) return;
    moved=true;element.setPointerCapture(origin.id);element.style.scrollSnapType='none';
    element.scrollLeft=origin.left-distance;
  });
  const finish=()=>{
    if (!origin) return;
    if (moved) {
      element.style.scrollSnapType='';
      const page=Math.round(element.scrollLeft/element.clientWidth);
      element.scrollTo({left:page*element.clientWidth,behavior:'smooth'});
    }
    if(element.hasPointerCapture(origin.id))element.releasePointerCapture(origin.id);
    origin=null;
  };
  element.addEventListener('pointerup',finish);element.addEventListener('pointercancel',finish);
  window.addEventListener('pointerup',finish);
  element.addEventListener('click',event=>{if(moved){event.preventDefault();event.stopImmediatePropagation();moved=false;}},true);
}
