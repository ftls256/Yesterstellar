let timer = 0;

export function flashReward() {
  let el = document.getElementById('reward-flash');
  if (!el) {
    el = document.createElement('div');
    el.id = 'reward-flash';
    el.setAttribute('popover', 'manual');
    el.setAttribute('aria-hidden', 'true');
    document.body.append(el);
  }
  try { if (el.matches(':popover-open')) el.hidePopover(); } catch {}
  el.showPopover?.();
  clearTimeout(timer);
  timer = setTimeout(() => {
    try { el.hidePopover(); } catch {}
  }, 220);
}
