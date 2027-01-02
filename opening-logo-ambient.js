const NS = 'http://www.w3.org/2000/svg';

// SVG/WAAPI only: no frame loop, canvas, or changes to the shared topbar art.
export function createOpeningLogoAmbient(svg, groups, image) {
  function node(tag, attributes, parent = layer) {
    const element = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    parent.append(element);
    return element;
  }
  const layer = document.createElementNS(NS, 'g');
  layer.classList.add('opening-logo-ambient');
  layer.style.display = 'none';
  svg.append(layer);
  const definitions = svg.querySelector('defs');
  const mask = node('mask', {id: 'opening-ambient-letter-mask', maskUnits: 'userSpaceOnUse',
    x: 0, y: -22, width: 740, height: 260}, definitions);
  mask.style.maskType = 'alpha';
  node('image', {href: image.src, x: 0, y: -22, width: 740, height: 260}, mask);
  const gradient = node('linearGradient', {id: 'opening-ambient-sheen', x1: 0, y1: 0, x2: 1, y2: 0}, definitions);
  for (const [offset, opacity] of [[0, 0], [.4, .08], [.5, .48], [.6, .08], [1, 0]]) {
    node('stop', {offset, 'stop-color': '#f5ffe4', 'stop-opacity': opacity}, gradient);
  }
  const sheenClip = node('g', {mask: 'url(#opening-ambient-letter-mask)'});
  const sheen = node('path', {d: 'M-230-22H-120L-30 238H-140Z', fill: 'url(#opening-ambient-sheen)'}, sheenClip);
  const trails = [...groups['star-river'].querySelectorAll('path')].slice(0, 2).map(path => {
    const copy = node('path', {d: path.getAttribute('d'), fill: 'none', stroke: '#f4ffe5',
      'stroke-width': 2.4, 'stroke-linecap': 'round', pathLength: 1,
      'stroke-dasharray': '.055 .945', opacity: 0});
    return copy;
  });
  // Reveal the rotating hands and hub through the original brush mask.
  // Keep the mask in the outer SVG's coordinates, not the clock's local ones.
  const originalHands = groups['memory-dial'].lastElementChild;
  const handMask = originalHands.getAttribute('mask');
  const handGroup = node('g', {mask: handMask}, svg);
  originalHands.remove();
  // Isolate rotation from the artwork's negative viewBox origin (0 -22).
  // A zero-origin local viewport keeps both hands pinned to the same hub at
  // every angle, independent of the outer SVG's crop and responsive scaling.
  const clock = node('svg', {x: 144, y: 36, width: 100, height: 100, viewBox: '0 0 100 100', overflow: 'visible'}, handGroup);
  const hands = [
    node('path', {d: 'M50 50 22 31', stroke: '#e6f9cf', 'stroke-width': 2.5, 'stroke-linecap': 'round'}, clock),
    node('path', {d: 'M50 50 86 39', stroke: '#e6f9cf', 'stroke-width': 1.8, 'stroke-linecap': 'round'}, clock),
  ];
  hands.forEach(hand => {hand.style.transformBox = 'view-box'; hand.style.transformOrigin = '50px 50px';});
  node('circle', {cx: 194, cy: 86, r: 2.7, fill: '#edffda'}, handGroup);
  const track = node('path', {d: groups['title-tracks'].querySelector('path').getAttribute('d'),
    fill: 'none', stroke: '#f1ffd6', 'stroke-width': 2.4, 'stroke-linecap': 'round',
    pathLength: 1, 'stroke-dasharray': '.035 .965', opacity: 0});
  const stars = [...groups['river-stars'].querySelectorAll('circle')];
  const sparks = [...groups['river-sparks'].querySelectorAll('path')];
  function start() {
    layer.style.display = '';
    handGroup.removeAttribute('mask');
    layer.append(handGroup);
    const animations = [];
    function animate(target, frames, duration, delay = 0, easing = 'ease-in-out') {
      animations.push(target.animate(frames, {duration, delay, easing, iterations: Infinity}));
    }
    hands.forEach((hand, index) => animate(hand,
      [{transform: 'rotate(0deg)'}, {transform: 'rotate(360deg)'}], index ? 60000 : 240000, 0, 'linear'));
    animate(groups['memory-highlight'], [{opacity: 1}, {opacity: .5}, {opacity: 1}], 6400);
    trails.forEach((trail, index) => animate(trail, [
      {strokeDashoffset: '0', opacity: 0}, {strokeDashoffset: '-.1', opacity: .8, offset: .1},
      {strokeDashoffset: '-.85', opacity: .65, offset: .85}, {strokeDashoffset: '-1', opacity: 0},
    ], 5200 + index * 1800, index * 2400, 'linear'));
    // Stagger from the reveal's final pose instead of skipping into a dim frame.
    stars.forEach((star, index) => animate(star, [
      {opacity: 1}, {opacity: .3, offset: .55}, {opacity: 1},
    ], 2600 + (index % 5) * 630, (index * 719) % 2100));
    const sparkRest = {opacity: 1, transform: 'scale(1) rotate(0deg)'};
    sparks.forEach((spark, index) => animate(spark, [
      sparkRest,
      {opacity: 1, transform: 'scale(1.13) rotate(8deg)', offset: .2},
      {opacity: .45, transform: 'scale(.8) rotate(-8deg)', offset: .7},
      sparkRest,
    ], 4100 + index * 1100, index * 850));
    animate(track, [{strokeDashoffset: '0', opacity: 0},
      {strokeDashoffset: '-.08', opacity: .8, offset: .08},
      {strokeDashoffset: '-.95', opacity: .6, offset: .6},
      {strokeDashoffset: '-1', opacity: 0, offset: .66}, {strokeDashoffset: '-1', opacity: 0}], 9600);
    animate(sheen, [{transform: 'translateX(0)', opacity: 0},
      {transform: 'translateX(0)', opacity: 0, offset: .55},
      {transform: 'translateX(0)', opacity: 1, offset: .56},
      {transform: 'translateX(1000px)', opacity: 1, offset: .88},
      {transform: 'translateX(1000px)', opacity: 0, offset: .9},
      {transform: 'translateX(1000px)', opacity: 0}], 12500, 0, 'linear');
    return animations;
  }
  function hide() {
    layer.style.display = 'none';
    handGroup.setAttribute('mask', handMask);
    svg.append(handGroup);
  }
  return {start, hide};
}
