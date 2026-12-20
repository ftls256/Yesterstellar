import {OPENING_ROAD} from './opening-road-surface.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
let nextClipId = 0;

function simplify(points, tolerance = 1.25) {
  if (points.length <= 2) return points;
  const keep = new Set([0, points.length - 1]), stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop(), a = points[first], b = points[last];
    const dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy;
    let furthest = -1, distance = tolerance * tolerance;
    for (let index = first + 1; index < last; index++) {
      const point = points[index];
      const amount = length ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length)) : 0;
      const error = (point.x - a.x - amount * dx) ** 2 + (point.y - a.y - amount * dy) ** 2;
      if (error > distance) {distance = error; furthest = index;}
    }
    if (furthest >= 0) {keep.add(furthest); stack.push([first, furthest], [furthest, last]);}
  }
  return [...keep].sort((a, b) => a - b).map(index => points[index]);
}

// The road intervals were inset for safe splash footprints. Undo that inset
// and add a small gutter so air streaks cannot continue through the asphalt.
const curbs = OPENING_ROAD.rows.map(([y, left, right]) => {
  const width = (right - left) * OPENING_ROAD.width;
  const inset = width >= 204 ? 18 : width <= 11.334 ? 1 : width * .075 / .85;
  const gutter = (inset + 3) / OPENING_ROAD.width;
  return {y: y * OPENING_ROAD.height, left: Math.max(0, left - gutter) * OPENING_ROAD.width,
    right: Math.min(1, right + gutter) * OPENING_ROAD.width};
});
const leftEdge = simplify(curbs.map(row => ({x: row.left, y: row.y})));
const rightEdge = simplify(curbs.map(row => ({x: row.right, y: row.y})));
const roadOutline = [...leftEdge,
  {x: leftEdge.at(-1).x, y: OPENING_ROAD.height * 1.1},
  {x: rightEdge.at(-1).x, y: OPENING_ROAD.height * 1.1},
  ...[...rightEdge].reverse()].map(point => {
    const x = point.x / OPENING_ROAD.width, y = point.y / OPENING_ROAD.height;
    const side = Math.abs(x - .5) * 2, ground = Math.max(0, (y - .38) / .62);
    return {x, y, depth: .15 + side * side * .5 + ground * ground * .65};
  });

export function installAirRain(camera) {
  const definitions = document.createElementNS(SVG_NS, 'svg');
  definitions.setAttribute('width', '0'); definitions.setAttribute('height', '0');
  definitions.setAttribute('aria-hidden', 'true');
  definitions.classList.add('opening-rain-clip-defs');
  const defs = document.createElementNS(SVG_NS, 'defs');
  const clip = document.createElementNS(SVG_NS, 'clipPath');
  const clipId = `opening-air-rain-clip-${++nextClipId}`;
  clip.id = clipId; clip.setAttribute('clipPathUnits', 'userSpaceOnUse');
  const shape = document.createElementNS(SVG_NS, 'path');
  shape.classList.add('opening-air-rain-cutout');
  shape.setAttribute('clip-rule', 'evenodd'); shape.setAttribute('fill-rule', 'evenodd');
  clip.append(shape); defs.append(clip); definitions.append(defs);
  const layer = document.createElement('div');
  layer.className = 'opening-rain-atmosphere';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.clipPath = `url(#${clipId})`;
  camera.append(definitions, layer);
  let projection = null, vertices = [], lastX = 0, lastY = 0;

  function paint(x, y) {
    lastX = x; lastY = y;
    if (!projection) return;
    const shiftX = x * .024 * projection.drawWidth / 2;
    const shiftY = -y * .019 * projection.drawHeight / 2;
    const hole = vertices.map(point => `${(point.x + shiftX * point.depth).toFixed(2)} ${(point.y + shiftY * point.depth).toFixed(2)}`).join('L');
    shape.setAttribute('d', `M0 0H${projection.width}V${projection.height}H0ZM${hole}Z`);
  }
  function resize(next) {
    projection = next;
    vertices = roadOutline.map(point => ({x: next.offsetX + point.x * next.drawWidth,
      y: next.offsetY + point.y * next.drawHeight, depth: point.depth}));
    const desired = Math.max(48, Math.min(120, Math.round(next.width * next.height / 16000)));
    const columns = Math.ceil(Math.sqrt(desired * next.width / next.height));
    const rows = Math.ceil(desired / columns), count = columns * rows;
    const fall = next.height + 200, wind = fall * .17;
    layer.style.setProperty('--air-rain-fall', `${fall}px`);
    layer.style.setProperty('--air-rain-wind', `${-wind}px`);
    while (layer.childElementCount > count) layer.lastElementChild.remove();
    while (layer.childElementCount < count) {
      const drop = document.createElement('span');
      const near = layer.childElementCount % 4 === 0;
      drop.className = `opening-rain-air-drop${near ? ' is-near' : ''}`;
      drop.dataset.jitterX = String(Math.random()); drop.dataset.jitterY = String(Math.random());
      drop.dataset.duration = String((near ? .65 : 1.05) + Math.random() * .55);
      drop.style.setProperty('--air-rain-length', `${(near ? 28 : 13) + Math.random() * (near ? 22 : 16)}px`);
      drop.style.setProperty('--air-rain-width', near ? '1.25px' : '.7px');
      drop.style.setProperty('--air-rain-opacity', String((near ? .35 : .17) + Math.random() * .12));
      layer.append(drop);
    }
    [...layer.children].forEach((drop, index) => {
      const x = (index % columns + Number(drop.dataset.jitterX)) / columns;
      const phase = (Math.floor(index / columns) + Number(drop.dataset.jitterY)) / rows;
      drop.style.setProperty('--air-rain-x', `${x * (next.width + wind)}px`);
      drop.style.setProperty('--air-rain-duration', `${drop.dataset.duration}s`);
      drop.style.setProperty('--air-rain-delay', `${-phase * Number(drop.dataset.duration)}s`);
    });
    paint(lastX, lastY);
  }
  return {paint, resize, destroy() {definitions.remove(); layer.remove();}};
}
