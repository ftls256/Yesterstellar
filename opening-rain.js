import {OPENING_ROAD, fitRoadFootprint} from './opening-road-surface.js';
import {installAirRain} from './opening-rain-air.js';

// The air curtain covers the whole scene, with the road cut out. Road-bound
// drops keep their precise contact points, splashes and ripple footprints.
export function installOpeningRain(opening, camera, image) {
  const air = installAirRain(camera);
  const impacts = document.createElement('div');
  impacts.className = 'opening-rain opening-rain-drops opening-rain-impacts';
  impacts.setAttribute('aria-hidden', 'true');
  camera.append(impacts);
  let drawWidth = 0, drawHeight = 0, lastX = 0, lastY = 0;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const bands = [
    {name: 'far', low: .015, high: .22, weight: .5, spray: 0},
    {name: 'mid', low: .22, high: .58, weight: .3, spray: 2},
    {name: 'near', low: .58, high: 1, weight: .2, spray: 4},
  ];

  function createImpact(band, index, count) {
    const impact = document.createElement('span');
    impact.className = `opening-rain-impact is-${band.name}`;
    impact.dataset.band = band.name;
    impact.dataset.fraction = String(band.low + (band.high - band.low) * (index + Math.random()) / count);
    impact.dataset.spread = String(Math.random());
    const duration = (band.name === 'far' ? 1.05 : 1.5) + Math.random() * .9;
    impact.style.setProperty('--impact-duration', `${duration}s`);
    impact.style.setProperty('--impact-delay', `${-Math.random() * duration}s`);
    const parts = ['opening-rain-drop opening-rain-strike', 'opening-rain-ripple'];
    if (band.name !== 'far') parts.push('opening-rain-ripple is-echo');
    for (const className of parts) {
      const part = document.createElement('span');
      part.className = className;
      impact.append(part);
    }
    for (let index = 0; index < band.spray; index++) {
      const spray = document.createElement('span');
      spray.className = 'opening-rain-spray';
      spray.dataset.direction = String(index < band.spray / 2 ? -1 : 1);
      spray.dataset.spread = String(.65 + Math.random() * .6);
      impact.append(spray);
    }
    return impact;
  }

  function populateImpacts(total) {
    if (impacts.childElementCount === total) return;
    const expected = [Math.round(total * .5), Math.round(total * .3)];
    expected.push(total - expected[0] - expected[1]);
    impacts.replaceChildren();
    bands.forEach((band, bandIndex) => {
      for (let index = 0; index < expected[bandIndex]; index++) impacts.append(createImpact(band, index, expected[bandIndex]));
    });
  }

  function paint(x, y) {
    lastX = x; lastY = y;
    impacts.style.setProperty('--street-shift-x', `${x * .024 * drawWidth / 2}px`);
    impacts.style.setProperty('--street-shift-y', `${-y * .019 * drawHeight / 2}px`);
    air.paint(x, y);
  }

  function resize() {
    const width = opening.clientWidth, height = opening.clientHeight;
    const cameraWidth = camera.clientWidth, cameraHeight = camera.clientHeight;
    if (!width || !height || !cameraWidth || !cameraHeight) return;
    const artWidth = image.naturalWidth || Number(image.getAttribute('width'));
    const artHeight = image.naturalHeight || Number(image.getAttribute('height'));
    const scale = Math.max(cameraWidth / artWidth, cameraHeight / artHeight);
    drawWidth = artWidth * scale; drawHeight = artHeight * scale;
    const offsetX = (cameraWidth - drawWidth) * .5;
    const offsetY = (cameraHeight - drawHeight) * .55;
    air.resize({width: cameraWidth, height: cameraHeight, drawWidth, drawHeight, offsetX, offsetY});
    const cameraRect = camera.getBoundingClientRect(), view = opening.getBoundingClientRect();
    const scaleX = cameraRect.width / cameraWidth, scaleY = cameraRect.height / cameraHeight;
    // Account for overscan and the currently visible crop, not the full hidden
    // image rectangle: portrait/short screens can expose a different road slice.
    const visibleLeft = clamp(((view.left - cameraRect.left) / scaleX - offsetX) / drawWidth, 0, 1);
    const visibleRight = clamp(((view.right - cameraRect.left) / scaleX - offsetX) / drawWidth, 0, 1);
    const visibleTop = clamp(((view.top - cameraRect.top) / scaleY - offsetY) / drawHeight, 0, 1);
    const visibleBottom = clamp(((view.bottom - cameraRect.top) / scaleY - offsetY) / drawHeight, 0, 1);
    const visibleRows = OPENING_ROAD.rows.filter(row => row[0] >= visibleTop && row[0] <= visibleBottom &&
      Math.min(row[2], visibleRight) - Math.max(row[1], visibleLeft) > 3 / drawWidth);
    const total = Math.max(58, Math.min(138, Math.round(width * height / 10000)));
    populateImpacts(total);
    if (!visibleRows.length) {
      for (const impact of impacts.children) impact.hidden = true;
      return;
    }
    const firstY = visibleRows[0][0], lastY = visibleRows.at(-1)[0];
    for (const impact of impacts.children) {
      const fraction = Number(impact.dataset.fraction);
      const desiredY = firstY + fraction * (lastY - firstY);
      const desiredSize = 3 + Math.pow(fraction, 1.25) * 34;
      let fitted = fitRoadFootprint(desiredY, desiredSize, visibleLeft, visibleRight, drawWidth, drawHeight);
      if (!fitted) {
        const row = visibleRows[Math.min(visibleRows.length - 1, Math.round(fraction * (visibleRows.length - 1)))];
        fitted = fitRoadFootprint(row[0], 1, visibleLeft, visibleRight, drawWidth, drawHeight);
      }
      impact.hidden = !fitted;
      if (!fitted) continue;
      const sourceX = fitted.left + Number(impact.dataset.spread) * (fitted.right - fitted.left);
      const sourceY = fitted.y;
      const groundX = offsetX + sourceX * drawWidth;
      const groundY = offsetY + sourceY * drawHeight;
      const side = Math.abs(sourceX - .5) * 2;
      const ground = Math.max(0, (sourceY - .38) / .62);
      const meshDepth = .15 + side * side * .5 + ground * ground * .65;
      const fall = groundY + 75;
      impact.dataset.sourceX = String(sourceX); impact.dataset.sourceY = String(sourceY);
      // Validation samples the rendered 1.9x ripple, not the extra fitting gutter.
      impact.dataset.sourceRadiusX = String(Math.max(fitted.size, 2) * .95 / drawWidth);
      impact.dataset.sourceRadiusY = String(Math.max(fitted.size * .24, 2) * .95 / drawHeight);
      impact.style.left = `${groundX}px`; impact.style.top = `${groundY}px`;
      const properties = {
        '--impact-depth': meshDepth,
        '--impact-size': `${fitted.size}px`,
        '--impact-length': `${6 + fraction * 34}px`,
        '--impact-width': `${.65 + fraction * .7}px`,
        '--impact-stroke': `${.55 + fraction * .45}px`,
        '--impact-opacity': .52 + fraction * .48,
        '--impact-fall': `${fall}px`,
        '--impact-wind': `${fall * .17}px`,
      };
      for (const [name, value] of Object.entries(properties)) impact.style.setProperty(name, String(value));
      for (const spray of impact.querySelectorAll('.opening-rain-spray')) {
        const spread = Number(spray.dataset.spread);
        spray.style.setProperty('--spray-x', `${Number(spray.dataset.direction) * (3 + fraction * 17) * spread}px`);
        spray.style.setProperty('--spray-height', `${(3 + fraction * 15) * spread}px`);
      }
    }
    paint(lastX, lastY);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(opening); observer.observe(camera);
  image.addEventListener('load', resize);
  resize();
  return {paint, resize, destroy() {
    observer.disconnect(); image.removeEventListener('load', resize); impacts.remove(); air.destroy();
  }};
}
