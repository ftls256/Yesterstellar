import {OPENING_LOGO_ACCENTS} from './opening-logo-art.js';
import {reducedMotion} from './motion-preference.js';
import {createOpeningLogoAmbient} from './opening-logo-ambient.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Only the opening's text base and inline accents are animated. The topbar's
// separate complete SVG remains a static image, including during re-entry.
export function installOpeningLogo(opening) {
  if (!opening) return () => {};
  const root = document.documentElement;
  const stage = opening.querySelector('.opening-wordmark-stage');
  const image = stage?.querySelector('.opening-wordmark');
  const caption = opening.querySelector('.opening-logo small');
  if (!stage || !image || !caption) return () => {};
  const parsed = new DOMParser().parseFromString(OPENING_LOGO_ACCENTS, 'image/svg+xml');
  const accents = document.importNode(parsed.documentElement, true);
  accents.classList.add('opening-logo-accents');
  const groups = Object.fromEntries(['memory-dial', 'memory-highlight', 'star-river', 'river-stars',
    'river-sparks', 'title-tracks', 'track-end', 'title-slashes'].map(id => [id, accents.querySelector(`[id="${id}"]`)]));
  // Inline SVG fragment IDs must not collide with other artwork on the page.
  const ids = new Map([...accents.querySelectorAll('[id]')].map(node => [node.id, `opening-entry-${node.id}`]));
  for (const node of [accents, ...accents.querySelectorAll('*')]) {
    for (const attribute of [...node.attributes]) {
      if (attribute.name === 'id') node.setAttribute('id', ids.get(attribute.value));
      else node.setAttribute(attribute.name, attribute.value.replace(/url\(#([^\)]+)\)/g, (value, id) => `url(#${ids.get(id) || id})`));
    }
  }
  const definitions = accents.querySelector('defs');
  const brushes = [], lights = [];
  function brush(path, duration, delay) {
    if (!path) return;
    const mask = document.createElementNS(SVG_NS, 'mask');
    const id = `opening-entry-brush-${brushes.length}`;
    for (const [name, value] of Object.entries({id, maskUnits: 'userSpaceOnUse', x: 0, y: -22, width: 740, height: 260})) mask.setAttribute(name, String(value));
    mask.style.maskType = 'luminance';
    const stroke = path.cloneNode(false);
    stroke.removeAttribute('id'); stroke.removeAttribute('style'); stroke.removeAttribute('mask'); stroke.removeAttribute('filter');
    for (const [name, value] of Object.entries({fill: 'none', stroke: 'white', 'stroke-width': 16,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 1, pathLength: 1,
      'stroke-dasharray': '1 1', 'stroke-dashoffset': 1})) stroke.setAttribute(name, String(value));
    stroke.style.opacity = '0';
    stroke.classList.add('opening-logo-brush');
    mask.append(stroke); definitions.append(mask);
    path.setAttribute('mask', `url(#${id})`);
    brushes.push({node: stroke, duration, delay});
  }
  const dial = [...groups['memory-dial'].querySelectorAll('path')];
  dial.forEach((path, index) => brush(path,
    index < 2 ? 1450 : index === dial.length - 1 ? 550 : 200,
    index < 2 ? 150 + index * 150 : index === dial.length - 1 ? 1000 : 600 + (index - 2) * 35));
  groups['memory-highlight'].querySelectorAll('path').forEach((path, index) => brush(path, index ? 360 : 1150, index ? 1300 : 300));
  groups['star-river'].querySelectorAll('path').forEach((path, index) => brush(path, 1750 - index * 75, 650 + index * 200));
  groups['title-tracks'].querySelectorAll('path').forEach((path, index) => brush(path, 900, 700 + index * 150));
  brush(groups['title-slashes'], 350, 550);
  groups['river-stars'].querySelectorAll('circle').forEach((node, index) => lights.push({node, duration: 280, delay: 900 + index * 75}));
  groups['river-sparks'].querySelectorAll('path').forEach((node, index) => lights.push({node, duration: 400, delay: 1500 + index * 230}));
  lights.push({node: groups['track-end'], duration: 320, delay: 2000});
  stage.append(accents);
  const ambient = createOpeningLogoAmbient(accents, groups, image);

  let animations = [], generation = 0, entered = false, away = false, entries = 0, idling = false;
  const paused = new Set();
  function cancel() {
    generation++;
    for (const animation of animations) animation.cancel();
    animations = []; paused.clear();
    ambient.hide(); idling = false;
  }
  function finish() {
    image.style.opacity = caption.style.opacity = '1';
    image.style.transform = caption.style.transform = 'none';
    for (const item of brushes) {item.node.style.strokeDashoffset = '0'; item.node.style.opacity = '1';}
    for (const item of lights) {item.node.style.opacity = '1'; item.node.style.transform = 'none';}
    cancel();
    opening.dataset.logoState = 'complete';
    if (entered && !reducedMotion.matches) {
      animations = ambient.start(); idling = true; visibility();
    }
  }
  function prepare() {
    cancel();
    image.style.opacity = caption.style.opacity = '0';
    image.style.transform = 'translateY(10px)'; caption.style.transform = 'translateY(6px)';
    for (const item of brushes) {item.node.style.strokeDashoffset = '1'; item.node.style.opacity = '0';}
    for (const item of lights) {
      item.node.style.opacity = '0'; item.node.style.transform = 'scale(.6)';
      item.node.style.transformBox = 'fill-box'; item.node.style.transformOrigin = 'center';
    }
    opening.dataset.logoState = 'pending';
  }
  function play() {
    prepare();
    opening.dataset.logoEntries = String(++entries);
    if (reducedMotion.matches) {finish(); return;}
    opening.dataset.logoState = 'drawing';
    const run = generation;
    animations.push(image.animate([{opacity: 0, transform: 'translateY(10px)'}, {opacity: 1, transform: 'translateY(0)'}],
      {duration: 650, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both'}));
    animations.push(caption.animate([{opacity: 0, transform: 'translateY(6px)'}, {opacity: 1, transform: 'translateY(0)'}],
      {duration: 450, delay: 250, easing: 'ease-out', fill: 'both'}));
    for (const {node, duration, delay} of brushes) animations.push(node.animate([
      {strokeDashoffset: '1', opacity: 0}, {strokeDashoffset: '.99', opacity: 1, offset: .01}, {strokeDashoffset: '0', opacity: 1},
    ], {duration, delay, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both'}));
    for (const {node, duration, delay} of lights) animations.push(node.animate([
      {opacity: 0, transform: 'scale(.6)'}, {opacity: 1, transform: 'scale(1)'},
    ], {duration, delay, easing: 'ease-out', fill: 'both'}));
    Promise.all(animations.map(animation => animation.finished.catch(() => {}))).then(() => {
      if (run === generation && entered) finish();
    });
    visibility();
  }
  function sync() {
    const active = !away && root.dataset.screen === 'opening' && root.classList.contains('page-ready');
    if (!active) {
      if (entered) prepare();
      entered = false;
      return;
    }
    if (!entered) {entered = true; play();}
    else if (reducedMotion.matches && (opening.dataset.logoState !== 'complete' || idling)) finish();
    else if (!reducedMotion.matches && opening.dataset.logoState === 'complete' && !idling) finish();
  }
  function visibility() {
    if (document.hidden) {
      for (const animation of animations) if (animation.playState === 'running') {animation.pause(); paused.add(animation);}
    } else if (entered && !reducedMotion.matches) {
      for (const animation of paused) animation.play();
      paused.clear();
    }
  }
  function pagehide() {away = true; sync();}
  function pageshow() {away = false; sync(); visibility();}
  const observer = new MutationObserver(sync);
  observer.observe(root, {attributes: true, attributeFilter: ['data-screen', 'class']});
  document.addEventListener('visibilitychange', visibility);
  reducedMotion.addEventListener('change', sync);
  window.addEventListener('pagehide', pagehide);
  window.addEventListener('pageshow', pageshow);
  prepare(); sync(); visibility();
  return () => {
    cancel(); observer.disconnect(); accents.remove();
    document.removeEventListener('visibilitychange', visibility);
    reducedMotion.removeEventListener('change', sync);
    window.removeEventListener('pagehide', pagehide);
    window.removeEventListener('pageshow', pageshow);
    image.style.opacity = caption.style.opacity = '1';
    image.style.transform = caption.style.transform = 'none';
    image.src = 'assets/opening-wordmark.svg';
    opening.dataset.logoState = 'complete';
  };
}
