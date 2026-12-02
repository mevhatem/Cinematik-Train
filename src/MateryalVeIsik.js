import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const TEX_SIZE = 1024;

function fract(x) {
  return x - Math.floor(x);
}

function hash2(x, y) {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}

function valueNoise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x, y, octaves = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * valueNoise2D(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function makeCanvas(size = TEX_SIZE) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function configureTexture(tex, { repeatX = 1, repeatY = 1, srgb = false } = {}) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a 1024x1024 grayscale height field [0..1] into a tangent-space NormalMap CanvasTexture.
 */
function heightBufferToNormalTexture(heightBuf, size = TEX_SIZE, strength = 2.4, repeatX = 1, repeatY = 1) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    const row = y * size;
    const rowM = ym * size;
    const rowP = yp * size;

    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heightBuf[row + xm];
      const hR = heightBuf[row + xp];
      const hU = heightBuf[rowM + x];
      const hD = heightBuf[rowP + x];

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (row + x) * 4;
      data[idx] = clampByte((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = clampByte((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = clampByte((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return configureTexture(new THREE.CanvasTexture(canvas), { repeatX, repeatY, srgb: false });
}

function bufferToGrayTexture(buf, size = TEX_SIZE, repeatX = 1, repeatY = 1) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let i = 0; i < size * size; i++) {
    const b = clampByte(buf[i] * 255);
    const p = i * 4;
    data[p] = b;
    data[p + 1] = b;
    data[p + 2] = b;
    data[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(new THREE.CanvasTexture(canvas), { repeatX, repeatY, srgb: false });
}

/**
 * 1024px Procedural French Mahogany & Burled Walnut Wood Grain (albedo, normalMap, roughnessMap).
 * Subtle organic cathedral/burl figuring without harsh high-frequency stripes.
 */
export function createMahoganyTextureSet({
  baseColor = [78, 26, 16],
  darkStreak = [46, 14, 9],
  highlightTone = [108, 42, 23],
  repeatX = 1,
  repeatY = 1,
  roughBase = 0.24,
  normalStrength = 1.15,
  burlFactor = 0.28,
  stripeFreq = 4.5
} = {}) {
  const size = TEX_SIZE;
  const albedoCanvas = makeCanvas(size);
  const ctx = albedoCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const heightBuf = new Float32Array(size * size);
  const roughBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const idx = y * size + x;

      const swirl = fbm2D(nx * 3.2, ny * 1.8, 4) * burlFactor;
      const burlCloud = fbm2D(nx * 7.5 + 2.1, ny * 4.5 + 1.7, 4);
      const fineFiber = fbm2D(nx * 56.0, ny * 8.0, 3);
      const wave = Math.sin((nx * stripeFreq + swirl * 3.5 + Math.sin(ny * Math.PI * 2.0) * 0.14) * Math.PI);
      const ring = 0.5 + 0.5 * wave;

      const pore = valueNoise2D(nx * 220.0, ny * 34.0);
      const poreGroove = pore < 0.15 ? (0.15 - pore) * 2.0 : 0.0;

      const grainT = Math.min(1, Math.max(0, ring * 0.38 + burlCloud * 0.42 + fineFiber * 0.2));
      const r =
        darkStreak[0] * (1 - grainT) +
        baseColor[0] * 0.52 +
        highlightTone[0] * grainT * 0.48 -
        poreGroove * 20;
      const g =
        darkStreak[1] * (1 - grainT) +
        baseColor[1] * 0.52 +
        highlightTone[1] * grainT * 0.48 -
        poreGroove * 11;
      const b =
        darkStreak[2] * (1 - grainT) +
        baseColor[2] * 0.52 +
        highlightTone[2] * grainT * 0.48 -
        poreGroove * 7;

      const p = idx * 4;
      data[p] = clampByte(r);
      data[p + 1] = clampByte(g);
      data[p + 2] = clampByte(b);
      data[p + 3] = 255;

      heightBuf[idx] = 0.5 + grainT * 0.18 - poreGroove * 0.35;
      roughBuf[idx] = Math.min(0.82, Math.max(0.1, roughBase + (1 - grainT) * 0.06 + poreGroove * 0.22));
    }
  }

  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(albedoCanvas), { repeatX, repeatY, srgb: true }),
    normalMap: heightBufferToNormalTexture(heightBuf, size, normalStrength, repeatX, repeatY),
    roughnessMap: bufferToGrayTexture(roughBuf, size, repeatX, repeatY)
  };
}

/**
 * 1024px Hardwood Plank Floor with inlaid brass strips
 */
export function createFloorPlankTextureSet({ repeatX = 2, repeatY = 8 } = {}) {
  const size = TEX_SIZE;
  const albedoCanvas = makeCanvas(size);
  const ctx = albedoCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const heightBuf = new Float32Array(size * size);
  const roughBuf = new Float32Array(size * size);
  const metalBuf = new Float32Array(size * size);

  const numCols = 8;
  const colW = size / numCols;

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const idx = y * size + x;

      const col = Math.floor(x / colW);
      const localX = (x % colW) / colW;
      const stagger = (col % 2) * 0.5;
      const plankRow = Math.floor((ny * 3.0 + stagger) % 3.0);
      const localY = ((ny * 3.0 + stagger) % 1.0 + 1.0) % 1.0;

      const plankSeed = hash2(col + 13.7, plankRow + col * 3.1);
      const toneShift = (plankSeed - 0.5) * 18;

      const seamX = Math.min(localX, 1 - localX) * colW;
      const seamY = Math.min(localY, 1 - localY) * (size / 3.0);
      const seamDist = Math.min(seamX, seamY);
      const isGroove = seamDist < 2.2;

      const isBrassInlay = Math.abs(nx - 0.06) < 0.0045 || Math.abs(nx - 0.94) < 0.0045;

      const grain = fbm2D(nx * 46.0 + plankSeed * 19.0, ny * 6.5 + plankSeed * 11.0, 4);
      const fineStreak = Math.sin((nx * 64.0 + grain * 4.0) * Math.PI) * 0.5 + 0.5;

      const p = idx * 4;
      if (isBrassInlay) {
        data[p] = 204;
        data[p + 1] = 165;
        data[p + 2] = 92;
        data[p + 3] = 255;
        heightBuf[idx] = 0.62;
        roughBuf[idx] = 0.22;
        metalBuf[idx] = 0.95;
      } else if (isGroove) {
        data[p] = 16;
        data[p + 1] = 9;
        data[p + 2] = 6;
        data[p + 3] = 255;
        heightBuf[idx] = 0.12;
        roughBuf[idx] = 0.78;
        metalBuf[idx] = 0.0;
      } else {
        const gMix = grain * 0.68 + fineStreak * 0.32;
        data[p] = clampByte(42 + gMix * 44 + toneShift);
        data[p + 1] = clampByte(18 + gMix * 22 + toneShift * 0.5);
        data[p + 2] = clampByte(11 + gMix * 13 + toneShift * 0.3);
        data[p + 3] = 255;
        heightBuf[idx] = 0.48 + gMix * 0.18;
        roughBuf[idx] = 0.26 + (1 - gMix) * 0.14;
        metalBuf[idx] = 0.0;
      }
    }
  }

  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(albedoCanvas), { repeatX, repeatY, srgb: true }),
    normalMap: heightBufferToNormalTexture(heightBuf, size, 2.2, repeatX, repeatY),
    roughnessMap: bufferToGrayTexture(roughBuf, size, repeatX, repeatY),
    metalnessMap: bufferToGrayTexture(metalBuf, size, repeatX, repeatY)
  };
}

/**
 * 1024px Brushed / Aged Brass PBR Texture Set
 */
export function createBrassTextureSet({
  baseRgb = [212, 171, 96],
  patinaRgb = [132, 98, 46],
  repeatX = 1,
  repeatY = 1
} = {}) {
  const size = TEX_SIZE;
  const albedoCanvas = makeCanvas(size);
  const ctx = albedoCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const heightBuf = new Float32Array(size * size);
  const roughBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    const lineBrush = valueNoise2D(0.5, ny * 420.0);
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const idx = y * size + x;

      const brush = lineBrush * 0.65 + valueNoise2D(nx * 24.0, ny * 360.0) * 0.35;
      const patina = fbm2D(nx * 7.5 + 4.1, ny * 7.5 + 8.3, 4);
      const t = Math.min(1, Math.max(0, patina * 0.55 + (1 - brush) * 0.25));

      const p = idx * 4;
      data[p] = clampByte(baseRgb[0] * (1 - t * 0.45) + patinaRgb[0] * (t * 0.45) + (brush - 0.5) * 16);
      data[p + 1] = clampByte(baseRgb[1] * (1 - t * 0.45) + patinaRgb[1] * (t * 0.45) + (brush - 0.5) * 14);
      data[p + 2] = clampByte(baseRgb[2] * (1 - t * 0.45) + patinaRgb[2] * (t * 0.45) + (brush - 0.5) * 10);
      data[p + 3] = 255;

      heightBuf[idx] = 0.5 + (brush - 0.5) * 0.24 - t * 0.08;
      roughBuf[idx] = 0.16 + t * 0.22 + (1 - brush) * 0.07;
    }
  }

  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(albedoCanvas), { repeatX, repeatY, srgb: true }),
    normalMap: heightBufferToNormalTexture(heightBuf, size, 1.4, repeatX, repeatY),
    roughnessMap: bufferToGrayTexture(roughBuf, size, repeatX, repeatY)
  };
}

/**
 * 1024px Woven Crimson-and-Gold Persian Aisle Carpet Runner
 */
export function createPersianCarpetTextureSet({ repeatX = 1, repeatY = 5.5 } = {}) {
  const size = TEX_SIZE;
  const albedoCanvas = makeCanvas(size);
  const ctx = albedoCanvas.getContext('2d');

  ctx.fillStyle = '#5f1018';
  ctx.fillRect(0, 0, size, size);

  const drawBorder = (x, w, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, 0, w, size);
    ctx.fillRect(size - x - w, 0, w, size);
  };
  drawBorder(0, 22, '#220b0d');
  drawBorder(22, 10, '#c89b49');
  drawBorder(32, 62, '#141b2c');
  drawBorder(94, 10, '#d8b264');
  drawBorder(104, 18, '#6e141d');
  drawBorder(122, 6, '#c89b49');

  for (let y = 0; y < size; y += 64) {
    for (const bx of [63, size - 63]) {
      ctx.save();
      ctx.translate(bx, y + 32);
      ctx.fillStyle = '#d4aa57';
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.quadraticCurveTo(15, -6, 0, 18);
      ctx.quadraticCurveTo(-15, -6, 0, -18);
      ctx.fill();

      ctx.fillStyle = '#8b1a23';
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e7c980';
      ctx.beginPath();
      ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const drawMedallion = (cx, cy, rx, ry) => {
    ctx.save();
    ctx.translate(cx, cy);

    ctx.fillStyle = '#c89b49';
    ctx.beginPath();
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const lobe = 1 + 0.1 * Math.cos(a * 8);
      const px = Math.cos(a) * rx * lobe;
      const py = Math.sin(a) * ry * lobe;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#141d31';
    ctx.beginPath();
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const lobe = 1 + 0.08 * Math.cos(a * 8);
      const px = Math.cos(a) * rx * 0.84 * lobe;
      const py = Math.sin(a) * ry * 0.84 * lobe;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#7c1821';
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rad = i % 2 === 0 ? 0.56 : 0.34;
      const px = Math.cos(a) * rx * rad;
      const py = Math.sin(a) * ry * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#dfba6b';
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * rx * 0.72, Math.sin(a) * ry * 0.72);
      ctx.stroke();
    }

    ctx.fillStyle = '#ead092';
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5b1018';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  ctx.strokeStyle = 'rgba(218, 178, 98, 0.45)';
  ctx.lineWidth = 3.5;
  for (let row = 0; row < 4; row++) {
    const y0 = row * 256;
    ctx.beginPath();
    ctx.moveTo(220, y0);
    ctx.bezierCurveTo(320, y0 + 64, 180, y0 + 192, 240, y0 + 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(size - 220, y0);
    ctx.bezierCurveTo(size - 320, y0 + 64, size - 180, y0 + 192, size - 240, y0 + 256);
    ctx.stroke();
  }

  drawMedallion(size / 2, 256, 175, 190);
  drawMedallion(size / 2, 768, 175, 190);

  for (const cy of [0, 512, 1024]) {
    for (const cx of [175, size - 175]) {
      ctx.fillStyle = '#c89b49';
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  const heightBuf = new Float32Array(size * size);
  const roughBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const warp = Math.sin((y / size) * Math.PI * 2 * 180);
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const weft = Math.sin((x / size) * Math.PI * 2 * 180);
      const knot = 0.5 + 0.5 * warp * weft;
      const nap = valueNoise2D(x * 0.22, y * 0.22);
      const shade = 0.86 + knot * 0.18 + (nap - 0.5) * 0.1;

      const p = idx * 4;
      data[p] = clampByte(data[p] * shade);
      data[p + 1] = clampByte(data[p + 1] * shade);
      data[p + 2] = clampByte(data[p + 2] * shade);

      heightBuf[idx] = knot * 0.55 + nap * 0.45;
      roughBuf[idx] = 0.78 + (1 - knot) * 0.14;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(albedoCanvas), { repeatX, repeatY, srgb: true }),
    normalMap: heightBufferToNormalTexture(heightBuf, size, 2.2, repeatX, repeatY),
    roughnessMap: bufferToGrayTexture(roughBuf, size, repeatX, repeatY)
  };
}

/**
 * 1024px Coffered Ceiling Warm Cream-Gold Plaster (subtle plaster & gilt border per coffer bay;
 * central & side Art-Deco medallions are placed cleanly in 3D inside each coffer without beam overlap).
 */
export function createCeilingPlasterTextureSet({ repeatX = 1, repeatY = 1 } = {}) {
  const size = TEX_SIZE;
  const albedoCanvas = makeCanvas(size);
  const ctx = albedoCanvas.getContext('2d');

  // Warm toned antique cream-parchment plaster so highlights never blow out to pure white
  ctx.fillStyle = '#cdb793';
  ctx.fillRect(0, 0, size, size);

  // Delicate double-line gold trim border framing each plaster bay
  ctx.strokeStyle = '#b4873e';
  ctx.lineWidth = 10;
  ctx.strokeRect(24, 24, size - 48, size - 48);

  ctx.strokeStyle = '#926a2c';
  ctx.lineWidth = 4;
  ctx.strokeRect(46, 46, size - 92, size - 92);

  // Subtle corner gilt flourishes
  for (const [cx, cy] of [
    [72, 72],
    [size - 72, 72],
    [72, size - 72],
    [size - 72, size - 72]
  ]) {
    ctx.fillStyle = '#ba8f44';
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  const heightBuf = new Float32Array(size * size);
  const roughBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;
      const plaster = fbm2D(x * 0.032, y * 0.032, 3);
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];

      const goldness = Math.max(0, (r - b - 40) / 100);
      const jitter = (plaster - 0.5) * 16;

      data[p] = clampByte(r + jitter);
      data[p + 1] = clampByte(g + jitter);
      data[p + 2] = clampByte(b + jitter);

      heightBuf[idx] = 0.4 + plaster * 0.22 + goldness * 0.35;
      roughBuf[idx] = Math.max(0.24, 0.66 - goldness * 0.28 + (plaster - 0.5) * 0.12);
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(albedoCanvas), { repeatX, repeatY, srgb: true }),
    normalMap: heightBufferToNormalTexture(heightBuf, size, 1.8, repeatX, repeatY),
    roughnessMap: bufferToGrayTexture(roughBuf, size, repeatX, repeatY)
  };
}

/**
 * 1024px Art Deco / Belle Époque Frosted Etched Glass with translucent filigree
 */
export function createEtchedGlassTextureSet({ repeatX = 1, repeatY = 1 } = {}) {
  const size = TEX_SIZE;
  const albedoCanvas = makeCanvas(size);
  const ctx = albedoCanvas.getContext('2d');

  // Warm translucent champagne glass tint (not opaque flat gray)
  ctx.fillStyle = '#9aa7b8';
  ctx.fillRect(0, 0, size, size);

  // Crisp Art Deco oval filigree & sunburst lines
  ctx.strokeStyle = '#f5ecd9';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(size / 2, size / 2, size * 0.42, size * 0.44, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(size / 2, size / 2, size * 0.36, size * 0.39, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(size / 2, size / 2);

  // Delicate inner geometric sunburst & floral fan
  ctx.lineWidth = 4;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 54, Math.sin(a) * 54);
    ctx.lineTo(Math.cos(a) * 300, Math.sin(a) * 355);
    ctx.stroke();
  }

  // Stylized Art Deco shell fans top & bottom
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(0, dir * 215);
    for (let k = -3; k <= 3; k++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(k * 34, dir * 130);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Central rosette
  ctx.fillStyle = '#f7efe0';
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  const heightBuf = new Float32Array(size * size);
  const roughBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;
      const frostNoise = valueNoise2D(x * 0.35, y * 0.35);
      const isEtched = data[p] > 215;
      heightBuf[idx] = isEtched ? 0.25 + frostNoise * 0.14 : 0.75 + frostNoise * 0.05;
      roughBuf[idx] = isEtched ? 0.65 + frostNoise * 0.15 : 0.12 + frostNoise * 0.06;
    }
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(albedoCanvas), { repeatX, repeatY, srgb: true }),
    normalMap: heightBufferToNormalTexture(heightBuf, size, 1.9, repeatX, repeatY),
    roughnessMap: bufferToGrayTexture(roughBuf, size, repeatX, repeatY)
  };
}

/**
 * Reusable 1024px Woven Velvet Generator (for Checkpoints 2 & 3)
 */
export function createVelvetTextureSet({
  baseRgb = [132, 19, 28],
  highlightRgb = [178, 36, 46],
  repeatX = 2,
  repeatY = 2
} = {}) {
  const size = TEX_SIZE;
  const albedoCanvas = makeCanvas(size);
  const ctx = albedoCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const heightBuf = new Float32Array(size * size);
  const roughBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const pile = valueNoise2D(x * 0.45, y * 0.45);
      const sheenCloud = fbm2D(x * 0.015, y * 0.015, 3);
      const t = pile * 0.45 + sheenCloud * 0.55;

      const p = idx * 4;
      data[p] = clampByte(baseRgb[0] * (1 - t) + highlightRgb[0] * t);
      data[p + 1] = clampByte(baseRgb[1] * (1 - t) + highlightRgb[1] * t);
      data[p + 2] = clampByte(baseRgb[2] * (1 - t) + highlightRgb[2] * t);
      data[p + 3] = 255;

      heightBuf[idx] = pile * 0.7 + sheenCloud * 0.3;
      roughBuf[idx] = 0.72 + (1 - sheenCloud) * 0.18;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(albedoCanvas), { repeatX, repeatY, srgb: true }),
    normalMap: heightBufferToNormalTexture(heightBuf, size, 1.5, repeatX, repeatY),
    roughnessMap: bufferToGrayTexture(roughBuf, size, repeatX, repeatY)
  };
}

/**
 * Reusable 1024px Fine Micro-Damask Table Linen Generator (for Checkpoints 2 & 3)
 */
export function createLinenTextureSet({ repeatX = 2, repeatY = 2 } = {}) {
  const size = TEX_SIZE;
  const albedoCanvas = makeCanvas(size);
  const ctx = albedoCanvas.getContext('2d');

  ctx.fillStyle = '#f4eee2';
  ctx.fillRect(0, 0, size, size);

  // Fine high-thread-count Belle Epoque micro-jacquard quatrefoil weave (64px repeat = 16x16 across cloth)
  ctx.strokeStyle = '#eae2d2';
  ctx.fillStyle = '#ede5d6';
  ctx.lineWidth = 1.5;
  const cell = 64;
  for (let gy = cell / 2; gy < size; gy += cell) {
    for (let gx = cell / 2; gx < size; gx += cell) {
      ctx.save();
      ctx.translate(gx, gy);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.ellipse(0, 11, 4.5, 9.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  const heightBuf = new Float32Array(size * size);
  const roughBuf = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const warp = Math.sin((y / size) * Math.PI * 2 * 220);
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const weft = Math.sin((x / size) * Math.PI * 2 * 220);
      const weave = 0.5 + 0.5 * warp * weft;
      const p = idx * 4;
      const damask = (243 - data[p]) / 25;
      const shade = 0.94 + weave * 0.06;

      data[p] = clampByte(data[p] * shade);
      data[p + 1] = clampByte(data[p + 1] * shade);
      data[p + 2] = clampByte(data[p + 2] * shade);

      heightBuf[idx] = weave * 0.65 + damask * 0.35;
      roughBuf[idx] = 0.78 + (1 - weave) * 0.14;
    }
  }
  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(new THREE.CanvasTexture(albedoCanvas), { repeatX, repeatY, srgb: true }),
    normalMap: heightBufferToNormalTexture(heightBuf, size, 1.4, repeatX, repeatY),
    roughnessMap: bufferToGrayTexture(roughBuf, size, repeatX, repeatY)
  };
}

/**
 * Builds the complete PBR material library for the Dining Car.
 */
export function createCoachMaterialLibrary() {
  const mahoganyTex = createMahoganyTextureSet({
    baseColor: [78, 25, 16],
    darkStreak: [44, 13, 8],
    highlightTone: [112, 42, 22],
    repeatX: 1,
    repeatY: 1,
    roughBase: 0.24,
    burlFactor: 0.24,
    stripeFreq: 4.0
  });

  const panelInlayTex = createMahoganyTextureSet({
    baseColor: [108, 44, 24],
    darkStreak: [66, 23, 12],
    highlightTone: [145, 68, 34],
    repeatX: 1,
    repeatY: 1,
    roughBase: 0.2,
    burlFactor: 0.42,
    stripeFreq: 2.5
  });

  const floorTex = createFloorPlankTextureSet({ repeatX: 2, repeatY: 9 });
  const brassTex = createBrassTextureSet();
  const carpetTex = createPersianCarpetTextureSet({ repeatX: 1, repeatY: 6 });
  const ceilingTex = createCeilingPlasterTextureSet({ repeatX: 1, repeatY: 1 });
  const etchedTex = createEtchedGlassTextureSet({ repeatX: 1, repeatY: 1 });

  const velvetCrimsonTex = createVelvetTextureSet({
    baseRgb: [122, 16, 26],
    highlightRgb: [176, 34, 48],
    repeatX: 2,
    repeatY: 2
  });
  const velvetEmeraldTex = createVelvetTextureSet({
    baseRgb: [16, 56, 46],
    highlightRgb: [32, 92, 74],
    repeatX: 2,
    repeatY: 2
  });
  const linenTex = createLinenTextureSet({ repeatX: 2, repeatY: 2 });

  const mahogany = new THREE.MeshStandardMaterial({
    map: mahoganyTex.map,
    normalMap: mahoganyTex.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: mahoganyTex.roughnessMap,
    roughness: 0.34,
    metalness: 0.06,
    envMapIntensity: 0.75
  });

  const mahoganyPanel = new THREE.MeshStandardMaterial({
    map: panelInlayTex.map,
    normalMap: panelInlayTex.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: panelInlayTex.roughnessMap,
    roughness: 0.26,
    metalness: 0.08,
    envMapIntensity: 0.85
  });

  const floorHardwood = new THREE.MeshStandardMaterial({
    map: floorTex.map,
    normalMap: floorTex.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: floorTex.roughnessMap,
    metalnessMap: floorTex.metalnessMap,
    roughness: 0.38,
    metalness: 0.35,
    envMapIntensity: 0.7
  });

  const brass = new THREE.MeshStandardMaterial({
    map: brassTex.map,
    normalMap: brassTex.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: brassTex.roughnessMap,
    roughness: 0.24,
    metalness: 0.92,
    envMapIntensity: 1.15
  });

  const giltTrim = new THREE.MeshStandardMaterial({
    color: 0xe2b85c,
    map: brassTex.map,
    normalMap: brassTex.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: brassTex.roughnessMap,
    roughness: 0.26,
    metalness: 0.88,
    envMapIntensity: 1.05
  });

  const carpetRunner = new THREE.MeshStandardMaterial({
    map: carpetTex.map,
    normalMap: carpetTex.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: carpetTex.roughnessMap,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.2
  });

  const ceilingPlaster = new THREE.MeshStandardMaterial({
    map: ceilingTex.map,
    normalMap: ceilingTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: ceilingTex.roughnessMap,
    roughness: 0.64,
    metalness: 0.1,
    envMapIntensity: 0.32
  });

  // Crisp translucent etched glass for vestibule doors
  const etchedGlass = new THREE.MeshPhysicalMaterial({
    color: 0xf6ead6,
    map: etchedTex.map,
    normalMap: etchedTex.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: etchedTex.roughnessMap,
    roughness: 0.26,
    metalness: 0.02,
    transparent: true,
    opacity: 0.54,
    envMapIntensity: 0.65
  });

  // Crystal-clear dark-tinted coach glass without milky opacity or gray haze
  const windowGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0a1324,
    roughness: 0.03,
    metalness: 0.04,
    clearcoat: 0.7,
    clearcoatRoughness: 0.04,
    reflectivity: 0.55,
    transparent: true,
    opacity: 0.09,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 0.24
  });

  const sconceGlowShade = new THREE.MeshStandardMaterial({
    color: 0xffe4b8,
    map: etchedTex.map,
    normalMap: etchedTex.normalMap,
    normalScale: new THREE.Vector2(0.3, 0.3),
    emissive: new THREE.Color(0xffa947),
    emissiveIntensity: 1.05,
    roughness: 0.36,
    metalness: 0.04,
    transparent: true,
    opacity: 0.94
  });

  const ceilingDomeGlow = new THREE.MeshStandardMaterial({
    color: 0xffdfad,
    emissive: new THREE.Color(0xffb55c),
    emissiveIntensity: 0.92,
    roughness: 0.32,
    metalness: 0.04
  });

  const velvetCrimson = new THREE.MeshPhysicalMaterial({
    map: velvetCrimsonTex.map,
    normalMap: velvetCrimsonTex.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: velvetCrimsonTex.roughnessMap,
    roughness: 0.85,
    metalness: 0.0,
    sheen: 0.9,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color(0xd84b58),
    envMapIntensity: 0.35
  });

  const velvetEmerald = new THREE.MeshPhysicalMaterial({
    map: velvetEmeraldTex.map,
    normalMap: velvetEmeraldTex.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: velvetEmeraldTex.roughnessMap,
    roughness: 0.85,
    metalness: 0.0,
    sheen: 0.85,
    sheenRoughness: 0.48,
    sheenColor: new THREE.Color(0x46967c),
    envMapIntensity: 0.35
  });

  const damaskLinen = new THREE.MeshStandardMaterial({
    map: linenTex.map,
    normalMap: linenTex.normalMap,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughnessMap: linenTex.roughnessMap,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.3
  });

  return {
    mahogany,
    mahoganyPanel,
    floorHardwood,
    brass,
    giltTrim,
    carpetRunner,
    ceilingPlaster,
    etchedGlass,
    windowGlass,
    sconceGlowShade,
    ceilingDomeGlow,
    velvetCrimson,
    velvetEmerald,
    damaskLinen
  };
}

/**
 * Rich deep midnight-indigo nocturnal backdrop outside windows (#040814 zenith to #0c1730 horizon)
 * with crisp pinpoint stars and dark Alpine mountain/pine silhouettes aligned right along the lower window horizon.
 */
export function createExteriorEnvironment(scene) {
  const w = 4096;
  const h = 2048;
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = w;
  skyCanvas.height = h;
  const ctx = skyCanvas.getContext('2d');

  // Deep midnight-indigo nocturnal gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#02040a');
  grad.addColorStop(0.35, '#040814');
  grad.addColorStop(0.58, '#081024');
  grad.addColorStop(0.68, '#0c1730');
  grad.addColorStop(0.75, '#070d1c');
  grad.addColorStop(1.0, '#020409');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crisp small stars in upper midnight sky (avoiding bloated white circles)
  for (let i = 0; i < 950; i++) {
    const sx = hash2(i, 11.7) * w;
    const sy = hash2(i, 23.1) * h * 0.62;
    const r = 0.55 + Math.pow(hash2(i, 31.4), 4) * 1.15;
    const alpha = 0.32 + hash2(i, 41.9) * 0.62;
    ctx.fillStyle = i % 9 === 0 ? `rgba(255, 224, 178, ${alpha})` : `rgba(210, 226, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Far dark Alpine mountain silhouette right at the window horizon (~0.66 of height)
  ctx.fillStyle = '#060b18';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 12) {
    const ridge =
      Math.sin((x / w) * Math.PI * 8) * 38 +
      Math.sin((x / w) * Math.PI * 20 + 1.4) * 20 +
      fbm2D(x * 0.005, 2.1, 3) * 56;
    ctx.lineTo(x, h * 0.66 - ridge);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Closer jagged dark pine treeline silhouette along the lower window pane (~0.70 of height)
  ctx.fillStyle = '#03050c';
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 6) {
    const spire = (x % 18 === 0 ? 22 : 6) + hash2(x * 0.21, 5.2) * 32;
    ctx.lineTo(x, h * 0.71 - spire);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Occasional tiny warm distant village lights tucked near the treeline base
  for (let i = 0; i < 18; i++) {
    const lx = hash2(i, 91.3) * w;
    const ly = h * (0.695 + hash2(i, 62.7) * 0.02);
    ctx.fillStyle = 'rgba(255, 186, 98, 0.78)';
    ctx.beginPath();
    ctx.arc(lx, ly, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.wrapS = THREE.RepeatWrapping;
  skyTex.minFilter = THREE.LinearFilter;
  skyTex.magFilter = THREE.LinearFilter;
  skyTex.needsUpdate = true;

  scene.background = new THREE.Color(0x040814);
  scene.fog = null;

  // Panoramic exterior dome/skirt positioned so Alpine ridge & pine tops sit cleanly in lower window half
  const skyProfile = [];
  const domePts = 32;
  for (let i = 0; i <= domePts; i++) {
    const t = i / domePts;
    if (t <= 0.72) {
      // Vertical panoramic wall from y = -8 to y = +9.28 at R = 20m
      const y = -8 + (t / 0.72) * 17.28;
      skyProfile.push(new THREE.Vector2(20, y));
    } else {
      // Smooth dome closure overhead up to y = +16m
      const a = ((t - 0.72) / 0.28) * (Math.PI * 0.5);
      skyProfile.push(new THREE.Vector2(Math.cos(a) * 20, 9.28 + Math.sin(a) * 6.72));
    }
  }
  const skyGeo = new THREE.LatheGeometry(skyProfile, 72);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  return skyDome;
}

/**
 * Sets up ACESFilmic renderer, subtle RoomEnvironment PMREM, moody Orient-Express lighting, and EffectComposer.
 */
export function setupLightingAndPost(renderer, scene, camera, layout, { addExteriorFallback = false } = {}) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.24;
  pmrem.dispose();

  if (addExteriorFallback) {
    const hemi = new THREE.HemisphereLight(0x393554, 0x180f0a, 0.28);
    scene.add(hemi);

    const moonlight = new THREE.DirectionalLight(0x5272b5, 0.28);
    moonlight.position.set(7.5, 4.2, -2.5);
    scene.add(moonlight);
  }

  const lightGroup = new THREE.Group();
  lightGroup.name = 'CoachLighting';

  // Warm amber ceiling chandelier / coffer pools & warm bay dining fill
  layout.bayZPositions.forEach((bz, index) => {
    const ceilingPool = new THREE.PointLight(0xffb45e, 1.45, 6.2, 1.55);
    ceilingPool.position.set(0, layout.ceilingCenterY - 0.36, bz);
    if (index === 1 || index === 3) {
      ceilingPool.castShadow = true;
      ceilingPool.shadow.mapSize.set(1024, 1024);
      ceilingPool.shadow.bias = -0.0008;
      ceilingPool.shadow.radius = 3.5;
    }
    lightGroup.add(ceilingPool);

    // Subtle dining-bay fill balanced with intimate table lamps
    for (const side of [-1, 1]) {
      const bayFill = new THREE.PointLight(0xffba6b, 0.52, 2.7, 1.7);
      bayFill.position.set(side * 0.94, 1.44, bz);
      lightGroup.add(bayFill);
    }
  });

  // Wall-mounted sconce lights aligned cleanly with the 4 central pilasters
  layout.pilasterZPositions.slice(1, 5).forEach((pz) => {
    for (const side of [-1, 1]) {
      const sconceLight = new THREE.PointLight(0xffa647, 0.9, 3.2, 1.75);
      sconceLight.position.set(side * (layout.innerWallX - 0.18), layout.sconceY + 0.08, pz);
      lightGroup.add(sconceLight);
    }
  });

  // Fore & aft vestibule alcove warm amber lanterns (illuminating the etched oval door glass from behind!)
  for (const endZ of [layout.frontBulkheadZ - 0.22, layout.backBulkheadZ + 0.22]) {
    const vestLight = new THREE.PointLight(0xff9b3d, 1.15, 2.8, 1.6);
    vestLight.position.set(0, 1.65, endZ);
    lightGroup.add(vestLight);
  }

  for (const endZ of [layout.frontBulkheadZ + 0.55, layout.backBulkheadZ - 0.55]) {
    const endPool = new THREE.PointLight(0xffb054, 1.05, 4.4, 1.65);
    endPool.position.set(0, layout.ceilingCenterY - 0.36, endZ);
    lightGroup.add(endPool);
  }

  scene.add(lightGroup);

  // Subtle UnrealBloomPass so ceiling plaster shows crisp cream-gold detail without white glare
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.22, // subtle bloom strength
    0.38, // radius
    0.9 // high threshold so only emissive bulbs/brightest speculars bloom
  );
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return {
    composer,
    bloomPass,
    lightGroup
  };
}
