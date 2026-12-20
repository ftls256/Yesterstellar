import {OPENING_ROAD} from './opening-road.data.js';

export {OPENING_ROAD};

// The mask is inset from actual curbs during compilation. All coordinates are
// fractions of the original illustration, before object-fit or mesh movement.
export function roadInterval(sourceY) {
  const rows = OPENING_ROAD.rows;
  if (!Number.isFinite(sourceY) || sourceY < rows[0][0] || sourceY > rows.at(-1)[0]) return null;
  let low = 0, high = rows.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (rows[middle][0] <= sourceY) low = middle;
    else high = middle;
  }
  const a = rows[low], b = rows[high];
  const amount = (sourceY - a[0]) / (b[0] - a[0] || 1);
  return [a[1] + (b[1] - a[1]) * amount, a[2] + (b[2] - a[2]) * amount];
}

export function fitRoadFootprint(sourceY, desiredSize, visibleLeft, visibleRight, drawWidth, drawHeight) {
  const first = OPENING_ROAD.rows[0][0], last = OPENING_ROAD.rows.at(-1)[0];
  // Fit the complete widest ripple and leave a pixel of breathing room. A curb
  // is not safe just because the center of the ripple happens to be on asphalt.
  let size = desiredSize;
  for (let attempt = 0; attempt < 12; attempt++) {
    const radiusX = (Math.max(size, 2) * .95 + 1) / drawWidth;
    const radiusY = (Math.max(size * .24, 2) * .95 + 1) / drawHeight;
    const y = Math.max(first + radiusY, Math.min(last - radiusY, sourceY));
    let left = visibleLeft + radiusX, right = visibleRight - radiusX;
    for (let sample = 0; sample <= 8; sample++) {
      const sampleY = y - radiusY + radiusY * 2 * sample / 8;
      const span = roadInterval(sampleY);
      if (!span) {left = 1; right = 0; break;}
      left = Math.max(left, span[0] + radiusX);
      right = Math.min(right, span[1] - radiusX);
    }
    if (right >= left) return {y, left, right, size, radiusX, radiusY};
    size *= .7;
  }
  return null;
}
