import {reducedMotion} from './motion-preference.js';
import {installOpeningRain} from './opening-rain.js';
import {screenTilt, deviceScreenAngle} from './tilt-input.js';

// Camera movement, input parallax and ground rain share the same picture plane.
// The original image remains visible when WebGL is unavailable or lost.
export function installOpeningScene(opening) {
  if (!opening) return () => {};
  const root = document.documentElement;
  const image = opening.querySelector('.opening-street-image');
  const camera = opening.querySelector('.opening-street-camera');
  const motion = reducedMotion;
  const rain = installOpeningRain(opening, camera, image);
  let away = false, frame = 0, previous = 0, elapsed = 0, renderer = null;
  let targetX = 0, targetY = 0, x = 0, y = 0, baseline = null;
  const clamp = value => Math.max(-1, Math.min(1, value));

  function playing() {
    return !away && !document.hidden && !motion.matches &&
      root.dataset.screen === 'opening' && root.classList.contains('page-ready');
  }
  function paintInput() {
    opening.style.setProperty('--opening-parallax-x', `${-x * 22}px`);
    opening.style.setProperty('--opening-parallax-y', `${-y * 15}px`);
  }
  function step(now) {
    frame = 0;
    if (!playing()) {sync(); return;}
    const delta = previous ? Math.min(now - previous, 80) : 16;
    if (previous) elapsed += delta;
    previous = now;
    const ease = 1 - Math.exp(-delta / 170);
    x += (targetX - x) * ease; y += (targetY - y) * ease;
    if (Math.abs(targetX - x) + Math.abs(targetY - y) < .0005) {x = targetX; y = targetY;}
    paintInput();
    const phase = elapsed / 20000 * Math.PI * 2;
    const sceneX = Math.sin(phase) * .65 - x * .85;
    const sceneY = Math.sin(phase * 2) * .42 + y * .65;
    renderer?.draw(sceneX, sceneY);
    rain.paint(renderer ? sceneX : 0, renderer ? sceneY : 0);
    frame = requestAnimationFrame(step);
  }
  function resetInput() {
    targetX = targetY = x = y = 0; baseline = null;
    paintInput();
  }
  function sync() {
    const active = playing();
    opening.dataset.playing = String(active);
    cancelAnimationFrame(frame); frame = 0; previous = 0;
    if (active) frame = requestAnimationFrame(step);
    else {
      resetInput(); rain.paint(0, 0);
      renderer?.draw(0, 0);
    }
  }
  function move(event) {
    if (event.pointerType !== 'touch' || !event.pressure || !playing()) return;
    const bounds = opening.getBoundingClientRect();
    targetX = clamp((event.clientX - bounds.left) / bounds.width * 2 - 1);
    targetY = clamp((event.clientY - bounds.top) / bounds.height * 2 - 1);
  }
  function center() {targetX = targetY = 0; baseline = null;}
  function tilt(event) {
    if (!playing() || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    const angle = deviceScreenAngle({userAgent: navigator.userAgent, platform: navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints, legacyAngle: window.orientation,
      screenAngle: screen.orientation?.angle, width: innerWidth, height: innerHeight});
    const next = screenTilt(event.beta, event.gamma, angle);
    if (!baseline || baseline.angle !== angle) {baseline = {...next, angle}; return;}
    targetX = clamp((next.x - baseline.x) / .22);
    targetY = clamp((next.y - baseline.y) / .22);
  }
  function suspend() {away = true; sync();}
  function resume() {away = false; sync();}
  const observer = new MutationObserver(sync);
  observer.observe(root, {attributes: true, attributeFilter: ['data-screen', 'class']});
  opening.addEventListener('pointermove', move, {passive: true});
  opening.addEventListener('pointerleave', center);
  window.addEventListener('deviceorientation', tilt, {passive: true});
  window.addEventListener('blur', center);
  window.addEventListener('resize', center);
  window.addEventListener('gameorientationchange', center);
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', sync);
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', resume);
  let disposed = false;
  image.decode().then(() => {
    if (disposed) return;
    renderer = createStreetMesh(image, () => {renderer = null; rain.paint(0, 0); sync();});
    rain.resize(); sync();
  }).catch(() => {});
  sync();
  return () => {
    disposed = true; cancelAnimationFrame(frame); observer.disconnect();
    opening.removeEventListener('pointermove', move);
    opening.removeEventListener('pointerleave', center);
    window.removeEventListener('deviceorientation', tilt);
    window.removeEventListener('blur', center);
    window.removeEventListener('resize', center);
    window.removeEventListener('gameorientationchange', center);
    document.removeEventListener('visibilitychange', sync);
    motion.removeEventListener('change', sync);
    window.removeEventListener('pagehide', suspend);
    window.removeEventListener('pageshow', resume);
    renderer?.destroy(); rain.destroy();
  };
}

function createStreetMesh(image, onLost) {
  const canvas = document.createElement('canvas');
  canvas.className = 'opening-street-mesh';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  const gl = canvas.getContext('webgl', {alpha: false, antialias: false, depth: false, preserveDrawingBuffer: false});
  if (!gl) return null;
  const shaders = [];
  let program, buffer, texture;
  function destroy() {
    canvas.remove(); image.classList.remove('has-mesh');
    if (texture) gl.deleteTexture(texture);
    if (buffer) gl.deleteBuffer(buffer);
    if (program) gl.deleteProgram(program);
    for (const shader of shaders) gl.deleteShader(shader);
  }
  try {
    function compile(type, source) {
      const shader = gl.createShader(type); shaders.push(shader);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('Street shader unavailable');
      return shader;
    }
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, `
      attribute vec2 point;
      uniform vec2 drift;
      varying vec2 uv;
      void main() {
        uv = point;
        float side = abs(point.x - 0.5) * 2.0;
        float ground = max(0.0, (point.y - 0.38) / 0.62);
        float depth = 0.15 + side * side * 0.5 + ground * ground * 0.65;
        vec2 position = vec2(point.x * 2.0 - 1.0, 1.0 - point.y * 2.0);
        gl_Position = vec4(position + drift * depth, 0.0, 1.0);
      }
    `));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform sampler2D street;
      varying vec2 uv;
      void main() { gl_FragColor = texture2D(street, uv); }
    `));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Street shader unavailable');
    gl.useProgram(program);
    const vertices = [], columns = 48, rows = 32;
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const left = x / columns, right = (x + 1) / columns;
      const top = y / rows, bottom = (y + 1) / rows;
      vertices.push(left, top, right, top, left, bottom, right, top, right, bottom, left, bottom);
    }
    buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    const point = gl.getAttribLocation(program, 'point');
    gl.enableVertexAttribArray(point); gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
    texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.uniform1i(gl.getUniformLocation(program, 'street'), 0);
    const drift = gl.getUniformLocation(program, 'drift');
    function draw(x, y) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(drift, x * .024, y * .019);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 2);
    }
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault(); destroy(); onLost();
    }, {once: true});
    image.after(canvas); image.classList.add('has-mesh'); draw(0, 0);
    return {draw, destroy};
  } catch {
    destroy();
    return null;
  }
}
