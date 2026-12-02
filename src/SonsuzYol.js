import * as THREE from 'three';
import { WORLD_CONFIG } from './DisAtmosfer.js';
import {
  createAshlarStoneTextureSet,
  createBallastAndWoodMaterials,
  createRiverWaterMaterial,
  createStratifiedRockMaterial,
  scaleWorldStoneUVs
} from './KanyonVeViyaduk.js';
import { STATION_NAMES, buildStationAssembly } from './IstasyonSistemi.js';
import { disposeObjectResources } from './PerformansOptimizasyon.js';

export const CHUNK_LENGTH = 128.0; // 8 arches at 16m pitch, 200 ties at 0.64m pitch
const WORLD_SEED = 137.42;

function fract(x) {
  return x - Math.floor(x);
}

function hash2(x, y) {
  return fract(Math.sin((x + WORLD_SEED) * 127.1 + (y + WORLD_SEED * 1.7) * 311.7) * 43758.5453123);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 2D Perlin Gradient Noise for non-repeating, axis-artifact-free terrain & biome curves.
 */
function gradDot(ix, iy, dx, dy) {
  const angle = hash2(ix, iy) * Math.PI * 2.0;
  return Math.cos(angle) * dx + Math.sin(angle) * dy;
}

function perlin2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0);
  const uy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0);

  const n00 = gradDot(ix, iy, fx, fy);
  const n10 = gradDot(ix + 1, iy, fx - 1.0, fy);
  const n01 = gradDot(ix, iy + 1, fx, fy - 1.0);
  const n11 = gradDot(ix + 1, iy + 1, fx - 1.0, fy - 1.0);

  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return (nx0 + (nx1 - nx0) * uy) * 0.5 + 0.5;
}

function fbm2D(x, y, octaves = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * perlin2D(x * freq, y * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return v;
}

function ridgedFbm2D(x, y, octaves = 4) {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1.0 - Math.abs(perlin2D(x * freq, y * freq) * 2.0 - 1.0);
    v += amp * n * n;
    freq *= 2.08;
    amp *= 0.5;
  }
  return v;
}

/**
 * Deterministic 4-biome progression:
 * - Chunk <= 0: 'canyon' (Kizil Kanyon hero opening vista)
 * - Chunk 1:    'valley' (Cicekli Yesil Vadi)
 * - Chunk 2:    'town'   (Dag Kasabasi + Station)
 * - Chunk 3:    'tunnel' (Kaya Tuneli Gecidi)
 * - Chunk >= 4: Stations ('town') every 4 chunks (6, 10, 14...), mixed organically with seeded 'canyon', 'valley', 'tunnel'.
 */
export function getChunkBiome(chunkIndex) {
  if (chunkIndex <= 0) return 'canyon';
  if (chunkIndex === 1) return 'valley';
  if (chunkIndex === 2) return 'town';
  if (chunkIndex === 3) return 'tunnel';

  const mod = (chunkIndex - 2) % 4;
  if (mod === 0) return 'town';

  const r1 = hash2(chunkIndex * 3.17, 41.9);
  const r2 = hash2(chunkIndex * 7.43, 93.1);

  // Immediately after a town/station (Chunk 7, 11, 15...): occasional dramatic tunnel or valley/canyon
  if (mod === 1) {
    if (r1 < 0.44) return 'tunnel';
    return r2 < 0.56 ? 'valley' : 'canyon';
  }
  if (mod === 2) {
    return r1 < 0.54 ? 'valley' : 'canyon';
  }
  // Pre-station approach chunk (Chunk 5, 9, 13...)
  return r1 < 0.52 ? 'canyon' : 'valley';
}

/**
 * Maps 4 biomes to structural track archetype ('viaduct' | 'station' | 'tunnel').
 */
export function getChunkArchetype(chunkIndex) {
  const biome = getChunkBiome(chunkIndex);
  if (biome === 'town') return 'station';
  if (biome === 'tunnel') return 'tunnel';
  return 'viaduct';
}

export function getStationTrackZ(chunkIndex) {
  return -chunkIndex * CHUNK_LENGTH - 25.0; // Chunk 2 -> -281m (cleanly fits [-47..-3] local arcade between bay(8) & bay(-56))
}

function biomeToVec(biome) {
  if (biome === 'valley') return [0.0, 1.0, 0.0];
  if (biome === 'town') return [0.0, 0.0, 1.0];
  if (biome === 'tunnel') return [0.76, 0.24, 0.0];
  return [1.0, 0.0, 0.0]; // 'canyon'
}

/**
 * Smooth continuous [wCanyon, wValley, wTown] weights purely from trackZ so chunk borders blend with zero seams.
 */
export function getBiomeWeights(trackZ) {
  const u = -trackZ / CHUNK_LENGTH;
  const i0 = Math.floor(u);
  const i1 = i0 + 1;
  const frac = u - i0;
  const t = smoothstep(0.18, 0.82, frac);

  const b0 = biomeToVec(getChunkBiome(i0));
  const b1 = biomeToVec(getChunkBiome(i1));

  const w0 = b0[0] + (b1[0] - b0[0]) * t;
  const w1 = b0[1] + (b1[1] - b0[1]) * t;
  const w2 = b0[2] + (b1[2] - b0[2]) * t;
  const sum = w0 + w1 + w2 || 1.0;
  return [w0 / sum, w1 / sum, w2 / sum];
}

/**
 * Non-repeating Perlin-seeded river meander along endless trackZ.
 * Keeps the iconic Chunk 0 foreground S-curve while making every stretch ahead unique.
 */
export function getEndlessRiverX(trackZ) {
  const heroEnv = Math.exp(-Math.pow(trackZ / 78.0, 2.0));
  const heroMeander = 22.0 * Math.sin(trackZ * (Math.PI / CHUNK_LENGTH));
  const noiseMacro = (perlin2D(trackZ * 0.0068 + 11.4, 3.7) * 2.0 - 1.0) * 26.0;
  const noiseMid = (perlin2D(trackZ * 0.0175 + 29.1, 8.2) * 2.0 - 1.0) * 11.0;
  const [, wValley, wTown] = getBiomeWeights(trackZ);
  // Shift river gracefully toward -X flank in valley/town biomes so +X meadows, fences & alpine town sit on dry sunlit ground
  const westValleyShift = -26.0 * (wValley + wTown);
  return heroMeander * heroEnv + (westValleyShift + noiseMacro * 0.65 + noiseMid) * (1.0 - heroEnv * 0.78);
}

/**
 * Continuous zero-seam multi-biome heightfield across ALL chunks (canyon, valley, town, tunnel).
 */
export function getEndlessCanyonElevation(x, trackZ) {
  const riverBedY = WORLD_CONFIG.riverY - 1.8; // -23.8m
  const xRiv = getEndlessRiverX(trackZ);
  const dRiver = Math.abs(x - xRiv);

  const [wCanyon, wValley, wTown] = getBiomeWeights(trackZ);

  const macroCrag = fbm2D(x * 0.015 + 3.7, trackZ * 0.015 + 9.2, 4);
  const ridge = ridgedFbm2D(x * 0.024 + 1.4, trackZ * 0.024 + 5.1, 4);
  const fineSpire = ridgedFbm2D(x * 0.064 + 8.3, trackZ * 0.064 + 2.2, 3);
  const gentleRoll = fbm2D(x * 0.011 + 19.4, trackZ * 0.011 + 4.8, 3);

  // 1) Kızıl Kanyon height profile
  const wallT = smoothstep(13.0, 92.0, dRiver);
  const rawRise = wallT * (56.0 + macroCrag * 22.0 + ridge * 16.0);
  const stepH = 6.8;
  const warpStep = rawRise + (ridge - 0.5) * 3.6;
  const layer = Math.floor(Math.max(0, warpStep) / stepH);
  const frac = (Math.max(0, warpStep) - layer * stepH) / stepH;
  const terracedRise = (layer + smoothstep(0.18, 0.72, frac)) * stepH;

  let hCanyon = riverBedY + terracedRise * 0.85 + rawRise * 0.15;
  if (wallT > 0.08) {
    hCanyon += (fineSpire - 0.35) * 6.0 * smoothstep(0.08, 0.45, wallT);
  }
  if (x < -44) {
    const westMesa = smoothstep(-44, -125, x);
    const mesaRaw = westMesa * (52.0 + ridge * 20.0);
    const mL = Math.floor(mesaRaw / stepH);
    const mF = (mesaRaw - mL * stepH) / stepH;
    hCanyon = Math.max(hCanyon, riverBedY + (mL + smoothstep(0.16, 0.70, mF)) * stepH);
  }
  if (x > 56) {
    const eastRim = smoothstep(56, 138, x);
    const eastRaw = eastRim * (50.0 + ridge * 18.0);
    const eL = Math.floor(eastRaw / stepH);
    const eF = (eastRaw - eL * stepH) / stepH;
    hCanyon = Math.max(hCanyon, riverBedY + (eL + smoothstep(0.18, 0.72, eF)) * stepH);
  }

  // 2) Çiçekli Yeşil Vadi height profile: lush rolling meadows & forested slopes beside viaduct
  const valleyShelfT = smoothstep(14.0, 56.0, dRiver);
  const valleyHill = (gentleRoll - 0.35) * 14.0 + ridge * 8.5;
  let hValley = riverBedY + 2.4 + valleyShelfT * (21.5 + valleyHill);
  if (Math.abs(x) > 2.75 && dRiver > 18.5) {
    const meadowSide = smoothstep(2.75, 4.8, Math.abs(x)) * (1.0 - smoothstep(82.0, 140.0, Math.abs(x)));
    const dryRiverMask = smoothstep(18.5, 22.5, dRiver);
    const meadowElev = -1.75 + (gentleRoll - 0.38) * 10.5 + macroCrag * 4.8;
    hValley = hValley * (1.0 - meadowSide * dryRiverMask * 0.92) + meadowElev * (meadowSide * dryRiverMask * 0.92);
  }
  if (Math.abs(x) > 78.0) {
    const outerPeak = smoothstep(78.0, 155.0, Math.abs(x));
    hValley = Math.max(hValley, -3.5 + outerPeak * (36.0 + ridge * 22.0));
  }

  // 3) Dağ Kasabası height profile: terraced alpine hillside shelves & trackside meadow berm
  const townShelfT = smoothstep(13.0, 52.0, dRiver);
  let hTown = riverBedY + 2.0 + townShelfT * (22.0 + gentleRoll * 9.5);
  if (Math.abs(x) > 2.75 && Math.abs(x) < 58.0 && dRiver > 18.5) {
    const dryRiverMask = smoothstep(18.5, 22.5, dRiver);
    const benchEnv = smoothstep(2.75, 4.8, Math.abs(x)) * (1.0 - smoothstep(42.0, 58.0, Math.abs(x)));
    const targetBenchY = -1.65 + (gentleRoll - 0.44) * 4.2;
    hTown = hTown * (1.0 - benchEnv * dryRiverMask * 0.94) + targetBenchY * (benchEnv * dryRiverMask * 0.94);
  }
  if (Math.abs(x) > 54.0) {
    const backSlope = smoothstep(54.0, 138.0, Math.abs(x));
    hTown = Math.max(hTown, -2.0 + backSlope * (42.0 + ridge * 20.0));
  }

  let h = hCanyon * wCanyon + hValley * wValley + hTown * wTown;

  // Keep railway viaduct corridor open beneath bridges (wider in canyon/river spans, meadow shelf beside valley/town dry banks)
  const absX = Math.abs(x);
  const dryMeadowMask = smoothstep(18.5, 22.5, dRiver) * (wValley + wTown);
  const openHalfW = 17.5 * (1.0 - dryMeadowMask) + 3.50 * dryMeadowMask;
  const innerHalfW = 8.5 * (1.0 - dryMeadowMask) + 2.65 * dryMeadowMask;
  if (absX < openHalfW) {
    const corr = 1.0 - smoothstep(innerHalfW, openHalfW, absX);
    h = h * (1.0 - corr) + Math.min(h, -11.5) * corr;
  }

  // Chunk-local interior modifiers (strictly inside |trackZ - zCenter| < 52 so chunk borders +-64 match 100%)
  const chunkIdx = Math.floor((64.0 - trackZ) / CHUNK_LENGTH);
  const arch = getChunkArchetype(chunkIdx);
  const zCenter = -chunkIdx * CHUNK_LENGTH;

  if (arch === 'station') {
    const stZ = getStationTrackZ(chunkIdx);
    const dz = Math.abs(trackZ - stZ);
    if (dz < 35.0) {
      if (x > -14.0 && x < 8.6) {
        const openArc = (1.0 - smoothstep(22.0, 35.0, dz)) * (1.0 - smoothstep(6.2, 8.6, x));
        h = h * (1.0 - openArc) + Math.min(h, -7.8) * openArc;
      }
      if (x > 8.2 && dz < 33.0) {
        const zCliff = 1.0 - smoothstep(20.0, 33.0, dz);
        const xCliff = smoothstep(8.2, 16.5, x) * (1.0 - smoothstep(32.0, 48.0, x));
        const cliffH = 14.5 + ridge * 16.0;
        h = h * (1.0 - zCliff * xCliff) + Math.max(h, cliffH) * (zCliff * xCliff);
      }
    }
  } else if (arch === 'tunnel') {
    const dz = Math.abs(trackZ - zCenter);
    if (dz < 50.0 && absX > 3.2 && absX < 54.0) {
      const flankEnv = (1.0 - smoothstep(38.0, 50.0, dz)) * smoothstep(3.2, 6.4, absX) * (1.0 - smoothstep(36.0, 54.0, absX));
      const flankH = 19.0 + ridge * 24.0 + (perlin2D(trackZ * 0.08, x * 0.05) - 0.5) * 4.5;
      h = Math.max(h, h * (1.0 - flankEnv) + flankH * flankEnv);
    }
    if (dz < 36.8 && absX < 50.0) {
      const mtnZ = 1.0 - smoothstep(34.6, 36.6, dz);
      const mtnX = 1.0 - smoothstep(28.0, 50.0, absX);
      const roofH = 15.5 + (1.0 - smoothstep(0.0, 24.0, absX)) * 16.0 + ridge * 12.0;
      h = Math.max(h, h * (1.0 - mtnZ * mtnX) + roofH * (mtnZ * mtnX));
    }
    if (dz >= 36.4 && absX < 3.8) {
      const mouthClear = (1.0 - smoothstep(2.4, 3.8, absX)) * smoothstep(36.4, 37.6, dz);
      h = h * (1.0 - mouthClear) + Math.min(h, WORLD_CONFIG.viaductDeckY - 0.14) * mouthClear;
    }
  }

  return h;
}

/**
 * Analytical central-difference terrain normal -> ZERO chunk seam lighting!
 */
function getCanyonAnalyticalNormal(x, trackZ, outNormal) {
  const eps = 0.75;
  const hL = getEndlessCanyonElevation(x - eps, trackZ);
  const hR = getEndlessCanyonElevation(x + eps, trackZ);
  const hD = getEndlessCanyonElevation(x, trackZ - eps);
  const hU = getEndlessCanyonElevation(x, trackZ + eps);
  outNormal.set(hL - hR, 2.0 * eps, hD - hU).normalize();
}

/**
 * Merges static non-indexed or indexed BufferGeometries (position + normal + uv) into a single BufferGeometry.
 */
function mergeStaticGeometries(parts) {
  const nonIndexed = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);

  let offset3 = 0;
  let offset2 = 0;
  for (const g of nonIndexed) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    pos.set(p.array, offset3);
    if (n) norm.set(n.array, offset3);
    if (u) uv.set(u.array, offset2);
    offset3 += p.count * 3;
    offset2 += p.count * 2;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  for (let i = 0; i < nonIndexed.length; i++) {
    if (nonIndexed[i] !== parts[i]) nonIndexed[i].dispose();
  }
  return merged;
}

/**
 * Sculpted 4-tier radially-fluted alpine pine canopy (ruffled star boughs with downward droop, never smooth cones).
 */
function createFlutedPineCanopyGeo() {
  const tiers = [
    { yBase: 1.55, height: 2.15, outerR: 1.82, boughCount: 9, droop: 0.34, phase: 0.1 },
    { yBase: 2.82, height: 1.88, outerR: 1.48, boughCount: 8, droop: 0.28, phase: 0.65 },
    { yBase: 4.02, height: 1.62, outerR: 1.12, boughCount: 7, droop: 0.22, phase: 1.25 },
    { yBase: 5.10, height: 1.40, outerR: 0.74, boughCount: 6, droop: 0.14, phase: 0.35 }
  ];
  const radialSegs = 24;
  const positions = [];
  const uvs = [];

  const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz, u0, v0, u1, v1, u2, v2) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(u0, v0, u1, v1, u2, v2);
  };

  for (const t of tiers) {
    const apexY = t.yBase + t.height;
    const centerUnderY = t.yBase + 0.24;

    for (let i = 0; i < radialSegs; i++) {
      const a0 = (i / radialSegs) * Math.PI * 2.0;
      const a1 = ((i + 1) / radialSegs) * Math.PI * 2.0;

      const f0 = 0.5 + 0.5 * Math.cos(a0 * t.boughCount + t.phase);
      const f1 = 0.5 + 0.5 * Math.cos(a1 * t.boughCount + t.phase);
      const sharp0 = Math.pow(f0, 1.35);
      const sharp1 = Math.pow(f1, 1.35);

      const r0 = t.outerR * (0.56 + 0.56 * sharp0);
      const r1 = t.outerR * (0.56 + 0.56 * sharp1);
      const y0 = t.yBase - t.droop * sharp0;
      const y1 = t.yBase - t.droop * sharp1;

      const x0 = Math.cos(a0) * r0;
      const z0 = Math.sin(a0) * r0;
      const x1 = Math.cos(a1) * r1;
      const z1 = Math.sin(a1) * r1;

      // Outer bough slope face (CCW outward)
      pushTri(0, apexY, 0, x1, y1, z1, x0, y0, z0, 0.5, 1.0, 1.0, 0.0, 0.0, 0.0);
      // Underside recessed bough face
      pushTri(0, centerUnderY, 0, x0, y0, z0, x1, y1, z1, 0.5, 0.5, 0.0, 0.0, 1.0, 0.0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates shared reusable geometries & materials across all streamed chunks (zero runtime re-allocation).
 */
function createSharedChunkAssets(baseMaterials) {
  const stoneTex = createAshlarStoneTextureSet();
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex.map,
    normalMap: stoneTex.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: stoneTex.roughnessMap,
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.38
  });

  const stoneTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd9c2a3,
    map: stoneTex.map,
    normalMap: stoneTex.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: stoneTex.roughnessMap,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.42
  });

  const darkTunnelMat = new THREE.MeshStandardMaterial({
    color: 0x1b1715,
    normalMap: stoneTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.92,
    metalness: 0.05,
    side: THREE.DoubleSide
  });

  const { ballastMat, sleeperMat, steelRailMat } = createBallastAndWoodMaterials();
  const rockMat = createStratifiedRockMaterial();
  const waterMat = createRiverWaterMaterial();

  const deckY = WORLD_CONFIG.viaductDeckY;
  const springY = -8.2;
  const archR = 6.2;
  const baySpan = 16.0;
  const bridgeHalfW = 2.55;

  // Spandrel Arch Bay Geometry (16m)
  const spandrelShape = new THREE.Shape();
  spandrelShape.moveTo(-baySpan / 2, springY);
  spandrelShape.lineTo(-archR, springY);
  for (let i = 0; i <= 36; i++) {
    const a = Math.PI - (i / 36) * Math.PI;
    spandrelShape.lineTo(Math.cos(a) * archR, springY + Math.sin(a) * archR);
  }
  spandrelShape.lineTo(baySpan / 2, springY);
  spandrelShape.lineTo(baySpan / 2, deckY);
  spandrelShape.lineTo(-baySpan / 2, deckY);
  spandrelShape.closePath();
  const spandrelGeo = new THREE.ExtrudeGeometry(spandrelShape, {
    depth: bridgeHalfW * 2 - 0.08,
    curveSegments: 36,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2
  });
  spandrelGeo.translate(0, 0, -(bridgeHalfW - 0.04));
  spandrelGeo.rotateY(Math.PI / 2);
  scaleWorldStoneUVs(spandrelGeo, 0.24);

  // Voussoir & Keystone geometries
  const vShape = new THREE.Shape();
  vShape.moveTo(-0.38, -0.02);
  vShape.lineTo(0.38, -0.02);
  vShape.lineTo(0.45, 0.62);
  vShape.lineTo(-0.45, 0.62);
  vShape.closePath();
  const voussoirGeo = new THREE.ExtrudeGeometry(vShape, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.03, bevelSegments: 2 });
  voussoirGeo.translate(0, 0, -0.12);
  voussoirGeo.rotateY(Math.PI / 2);
  scaleWorldStoneUVs(voussoirGeo, 0.35);

  const kShape = new THREE.Shape();
  kShape.moveTo(-0.46, -0.08);
  kShape.lineTo(0.46, -0.08);
  kShape.lineTo(0.58, 0.86);
  kShape.lineTo(-0.58, 0.86);
  kShape.closePath();
  const keystoneGeo = new THREE.ExtrudeGeometry(kShape, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3 });
  keystoneGeo.translate(0, 0, -0.17);
  keystoneGeo.rotateY(Math.PI / 2);
  scaleWorldStoneUVs(keystoneGeo, 0.35);

  // Deck Cornice, Parapets & Coping (128m chunk span)
  const corniceShape = new THREE.Shape();
  corniceShape.moveTo(-bridgeHalfW - 0.28, deckY - 0.34);
  corniceShape.lineTo(bridgeHalfW + 0.28, deckY - 0.34);
  corniceShape.lineTo(bridgeHalfW + 0.34, deckY);
  corniceShape.lineTo(-bridgeHalfW - 0.34, deckY);
  corniceShape.closePath();
  const corniceGeo = new THREE.ExtrudeGeometry(corniceShape, { depth: CHUNK_LENGTH, bevelEnabled: false });
  corniceGeo.translate(0, 0, -CHUNK_LENGTH / 2);
  scaleWorldStoneUVs(corniceGeo, 0.28);

  const parapetShape = new THREE.Shape();
  parapetShape.moveTo(-0.16, deckY);
  parapetShape.lineTo(0.16, deckY);
  parapetShape.lineTo(0.14, deckY + 0.54);
  parapetShape.lineTo(-0.14, deckY + 0.54);
  parapetShape.closePath();
  const parapetGeo = new THREE.ExtrudeGeometry(parapetShape, { depth: CHUNK_LENGTH, bevelEnabled: false });
  parapetGeo.translate(0, 0, -CHUNK_LENGTH / 2);
  scaleWorldStoneUVs(parapetGeo, 0.3);

  const copingShape = new THREE.Shape();
  copingShape.moveTo(-0.21, deckY + 0.54);
  copingShape.lineTo(0.21, deckY + 0.54);
  copingShape.lineTo(0.17, deckY + 0.65);
  copingShape.lineTo(-0.17, deckY + 0.65);
  copingShape.closePath();
  const copingGeo = new THREE.ExtrudeGeometry(copingShape, { depth: CHUNK_LENGTH, bevelEnabled: false });
  copingGeo.translate(0, 0, -CHUNK_LENGTH / 2);
  scaleWorldStoneUVs(copingGeo, 0.35);

  const makeDeckGeo = (len) => {
    const s = new THREE.Shape();
    s.moveTo(-bridgeHalfW, deckY - 1.2);
    s.lineTo(bridgeHalfW, deckY - 1.2);
    s.lineTo(bridgeHalfW, deckY);
    s.lineTo(-bridgeHalfW, deckY);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
    g.translate(0, 0, -len / 2);
    return scaleWorldStoneUVs(g, 0.25);
  };
  const stationDeckGeo = makeDeckGeo(64.0);
  const tunnelDeckGeo = makeDeckGeo(74.0);

  // Ballast, Oak Ties & Steel Rails
  const ballastShape = new THREE.Shape();
  ballastShape.moveTo(-1.55, deckY);
  ballastShape.lineTo(1.55, deckY);
  ballastShape.lineTo(1.22, deckY + 0.068);
  ballastShape.lineTo(-1.22, deckY + 0.068);
  ballastShape.closePath();
  const ballastGeo = new THREE.ExtrudeGeometry(ballastShape, { depth: CHUNK_LENGTH, bevelEnabled: false });
  ballastGeo.translate(0, 0, -CHUNK_LENGTH / 2);
  scaleWorldStoneUVs(ballastGeo, 0.85);

  const tieShape = new THREE.Shape();
  tieShape.moveTo(-1.14, 0);
  tieShape.lineTo(1.14, 0);
  tieShape.lineTo(1.12, 0.042);
  tieShape.lineTo(-1.12, 0.042);
  tieShape.closePath();
  const tieGeo = new THREE.ExtrudeGeometry(tieShape, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
  tieGeo.translate(0, deckY + 0.045, -0.09);

  const railBaseY = deckY + 0.085;
  const railH = WORLD_CONFIG.railTopY - railBaseY;
  const railShape = new THREE.Shape();
  railShape.moveTo(-0.042, railBaseY);
  railShape.lineTo(0.042, railBaseY);
  railShape.lineTo(0.04, railBaseY + 0.01);
  railShape.lineTo(0.01, railBaseY + 0.015);
  railShape.lineTo(0.01, railBaseY + railH - 0.018);
  railShape.lineTo(0.028, railBaseY + railH - 0.012);
  railShape.lineTo(0.026, WORLD_CONFIG.railTopY);
  railShape.lineTo(-0.026, WORLD_CONFIG.railTopY);
  railShape.lineTo(-0.028, railBaseY + railH - 0.012);
  railShape.lineTo(-0.01, railBaseY + railH - 0.018);
  railShape.lineTo(-0.01, railBaseY + 0.015);
  railShape.lineTo(-0.04, railBaseY + 0.01);
  railShape.closePath();
  const railGeo = new THREE.ExtrudeGeometry(railShape, { depth: CHUNK_LENGTH, bevelEnabled: false });
  railGeo.translate(0, 0, -CHUNK_LENGTH / 2);

  // Horseshoe Stone-Portal Tunnel Geometry
  const tunnelLen = 72.0;
  const tunnelClearW = 2.45;
  const tunnelSpringY = 2.15;
  const tunnelArchR = 2.45;

  const barrelShape = new THREE.Shape();
  barrelShape.moveTo(-3.6, deckY);
  barrelShape.lineTo(3.6, deckY);
  barrelShape.lineTo(3.6, 5.8);
  barrelShape.lineTo(-3.6, 5.8);
  barrelShape.closePath();
  const barrelHole = new THREE.Path();
  barrelHole.moveTo(-tunnelClearW, deckY);
  barrelHole.lineTo(tunnelClearW, deckY);
  barrelHole.lineTo(tunnelClearW, tunnelSpringY);
  for (let i = 1; i <= 28; i++) {
    const a = (i / 28) * Math.PI;
    barrelHole.lineTo(Math.cos(a) * tunnelClearW, tunnelSpringY + Math.sin(a) * tunnelArchR);
  }
  barrelHole.closePath();
  barrelShape.holes.push(barrelHole);
  const tunnelBarrelGeo = new THREE.ExtrudeGeometry(barrelShape, { depth: tunnelLen, curveSegments: 28, bevelEnabled: false });
  tunnelBarrelGeo.translate(0, 0, -tunnelLen / 2);
  scaleWorldStoneUVs(tunnelBarrelGeo, 0.3);

  const portalShape = new THREE.Shape();
  portalShape.moveTo(-4.45, deckY - 0.4);
  portalShape.lineTo(4.45, deckY - 0.4);
  portalShape.lineTo(4.1, 5.9);
  portalShape.quadraticCurveTo(0, 6.8, -4.1, 5.9);
  portalShape.closePath();
  portalShape.holes.push(barrelHole);
  const tunnelPortalGeo = new THREE.ExtrudeGeometry(portalShape, {
    depth: 2.2,
    curveSegments: 28,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 3
  });
  tunnelPortalGeo.translate(0, 0, -1.1);
  scaleWorldStoneUVs(tunnelPortalGeo, 0.28);

  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd284,
    emissive: new THREE.Color(0xff9b34),
    emissiveIntensity: 1.6,
    roughness: 0.3
  });

  // --- Biome InstancedMesh Shared Geometries & Materials ---
  // 1) Sculpted Multi-Tier Pine Tree (Dark-Bark Trunk + 4-Tier Fluted Bough Canopy)
  const pineTrunkGeo = new THREE.CylinderGeometry(0.12, 0.28, 2.7, 7);
  pineTrunkGeo.translate(0, 0.95, 0);
  const pineTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x3b2416,
    roughness: 0.92,
    metalness: 0.02
  });

  const pineCanopyGeo = createFlutedPineCanopyGeo();

  const pineCanopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted per-instance via setColorAt (0x1b4218 .. 0x2a5a21)
    emissive: new THREE.Color(0x091d07),
    emissiveIntensity: 0.24,
    roughness: 0.86,
    metalness: 0.02
  });

  // 2) Lush Multi-Blossom Wildflower Clusters (~1.9x larger clustered petals + radiating green leaf rosette)
  const stemParts = [];
  const leafSpecs = [
    [0.0, 0.0, 0.0, 0.35],
    [0.14, 0.08, 0.45, 0.18],
    [-0.14, -0.07, -0.42, -0.22],
    [0.05, -0.15, 0.22, -0.45],
    [-0.08, 0.14, -0.28, 0.42]
  ];
  for (const [lx, lz, rx, rz] of leafSpecs) {
    const sg = new THREE.CylinderGeometry(0.022, 0.036, 0.56, 5);
    sg.rotateX(rx);
    sg.rotateZ(rz);
    sg.translate(lx, 0.25, lz);
    stemParts.push(sg);
    const leaf = new THREE.ConeGeometry(0.085, 0.26, 4);
    leaf.rotateX(Math.PI * 0.36 + rx * 0.5);
    leaf.rotateZ(rz);
    leaf.translate(lx * 1.35, 0.14, lz * 1.35);
    stemParts.push(leaf);
  }
  const flowerStemGeo = mergeStaticGeometries(stemParts);
  for (const g of stemParts) g.dispose();

  const flowerStemMat = new THREE.MeshStandardMaterial({
    color: 0x2d6e1d,
    emissive: new THREE.Color(0x0c2408),
    emissiveIntensity: 0.2,
    roughness: 0.85,
    metalness: 0.0
  });

  const bloomParts = [];
  const bloomOffsets = [
    [0.0, 0.56, 0.0, 0.165],
    [0.21, 0.46, 0.11, 0.135],
    [-0.20, 0.44, -0.10, 0.14],
    [0.08, 0.42, -0.21, 0.13],
    [-0.12, 0.48, 0.20, 0.135],
    [0.14, 0.51, -0.06, 0.115]
  ];
  for (const [bx, by, bz, br] of bloomOffsets) {
    const bl = new THREE.DodecahedronGeometry(br, 0);
    bl.scale(1.22, 0.58, 1.22);
    bl.translate(bx, by, bz);
    bloomParts.push(bl);
  }
  const flowerBloomGeo = mergeStaticGeometries(bloomParts);
  for (const g of bloomParts) g.dispose();

  const flowerBloomMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted per-instance via setColorAt
    emissive: new THREE.Color(0x402408),
    emissiveIntensity: 0.36,
    roughness: 0.58,
    metalness: 0.02
  });

  // 3) Detailed Alpine Village Cottages (Stone Plinth, Timber-Framed Gable Body, Eaves+Chimney, Glowing Windows)
  const housePlinthGeo = new THREE.BoxGeometry(5.25, 2.8, 4.65);
  housePlinthGeo.translate(0, -0.15, 0);
  const housePlinthMat = new THREE.MeshStandardMaterial({
    color: 0x8f7e6b,
    roughness: 0.9,
    metalness: 0.04
  });

  const upperGableShape = new THREE.Shape();
  upperGableShape.moveTo(-2.4, 1.25);
  upperGableShape.lineTo(2.4, 1.25);
  upperGableShape.lineTo(2.4, 3.25);
  upperGableShape.lineTo(0.0, 5.15);
  upperGableShape.lineTo(-2.4, 3.25);
  upperGableShape.closePath();
  const houseUpperGeo = new THREE.ExtrudeGeometry(upperGableShape, { depth: 4.3, bevelEnabled: false });
  houseUpperGeo.translate(0, 0, -2.15);
  const houseUpperMat = new THREE.MeshStandardMaterial({
    color: 0xead8b8,
    roughness: 0.82,
    metalness: 0.03
  });

  // Dark oak alpine timber framing, eaves fascia, front balcony rail & corner posts
  const timberParts = [];
  for (const sx of [-2.41, 2.41]) {
    for (const sz of [-2.16, 2.16]) {
      const post = new THREE.BoxGeometry(0.18, 2.15, 0.18);
      post.translate(sx, 2.3, sz);
      timberParts.push(post);
    }
    const belt = new THREE.BoxGeometry(0.16, 0.18, 4.46);
    belt.translate(sx, 1.32, 0);
    timberParts.push(belt);
    const eaveBeam = new THREE.BoxGeometry(0.16, 0.18, 4.46);
    eaveBeam.translate(sx, 3.22, 0);
    timberParts.push(eaveBeam);
  }
  for (const sz of [-2.18, 2.18]) {
    const gBelt = new THREE.BoxGeometry(4.92, 0.18, 0.14);
    gBelt.translate(0, 1.32, sz);
    timberParts.push(gBelt);
    const midBeam = new THREE.BoxGeometry(4.92, 0.16, 0.14);
    midBeam.translate(0, 3.22, sz);
    timberParts.push(midBeam);
    const kingPost = new THREE.BoxGeometry(0.18, 1.85, 0.14);
    kingPost.translate(0, 4.15, sz);
    timberParts.push(kingPost);
  }
  // Projecting front wooden balcony ledge & balustrade
  const balFloor = new THREE.BoxGeometry(0.85, 0.12, 3.4);
  balFloor.translate(2.75, 1.32, 0);
  timberParts.push(balFloor);
  const balRail = new THREE.BoxGeometry(0.1, 0.1, 3.4);
  balRail.translate(3.12, 2.02, 0);
  timberParts.push(balRail);
  for (let bz = -1.5; bz <= 1.51; bz += 0.6) {
    const balPost = new THREE.BoxGeometry(0.08, 0.72, 0.08);
    balPost.translate(3.12, 1.66, bz);
    timberParts.push(balPost);
  }
  const houseTimberGeo = mergeStaticGeometries(timberParts);
  for (const g of timberParts) g.dispose();
  const houseTimberMat = new THREE.MeshStandardMaterial({
    color: 0x3b2214,
    roughness: 0.88,
    metalness: 0.04
  });

  // Overhanging Pitched Roof + Stone Chimney Stack
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-3.05, 2.95);
  roofShape.lineTo(0, 5.42);
  roofShape.lineTo(3.05, 2.95);
  roofShape.lineTo(2.80, 2.75);
  roofShape.lineTo(0, 5.08);
  roofShape.lineTo(-2.80, 2.75);
  roofShape.closePath();
  const mainRoofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 5.2, bevelEnabled: false });
  mainRoofGeo.translate(0, 0, -2.6);
  const chimneyGeo = new THREE.BoxGeometry(0.62, 1.45, 0.62);
  chimneyGeo.translate(-1.05, 5.15, -1.05);
  const houseRoofGeo = mergeStaticGeometries([mainRoofGeo, chimneyGeo]);
  mainRoofGeo.dispose();
  chimneyGeo.dispose();

  const houseRoofMat = new THREE.MeshStandardMaterial({
    color: 0x452b22,
    roughness: 0.84,
    metalness: 0.06
  });

  // Warm golden-amber glowing windows (#ffba48) across facade, side walls & upper gable
  const winParts = [];
  for (const sx of [-2.44, 2.44]) {
    for (const wz of [-1.05, 0.0, 1.05]) {
      const w = new THREE.BoxGeometry(0.1, 0.76, 0.62);
      w.translate(sx, 2.28, wz);
      winParts.push(w);
    }
  }
  for (const sz of [-2.20, 2.20]) {
    for (const wx of [-1.1, 1.1]) {
      const w = new THREE.BoxGeometry(0.62, 0.74, 0.1);
      w.translate(wx, 2.25, sz);
      winParts.push(w);
    }
    const atticL = new THREE.BoxGeometry(0.48, 0.56, 0.1);
    atticL.translate(-0.52, 3.85, sz);
    winParts.push(atticL);
    const atticR = new THREE.BoxGeometry(0.48, 0.56, 0.1);
    atticR.translate(0.52, 3.85, sz);
    winParts.push(atticR);
  }
  const houseWinGeo = mergeStaticGeometries(winParts);
  for (const g of winParts) g.dispose();

  const houseWinMat = new THREE.MeshStandardMaterial({
    color: 0xffd584,
    emissive: new THREE.Color(0xffba48),
    emissiveIntensity: 2.15,
    roughness: 0.25
  });

  // 4) Wooden Post-and-Rail Trackside Fence (Chunky weathered cedar posts + 2 rails, 2.5m section)
  const fPost = new THREE.BoxGeometry(0.15, 1.42, 0.15);
  fPost.translate(0, 0.42, -1.2);
  const fRailTop = new THREE.BoxGeometry(0.08, 0.12, 2.55);
  fRailTop.translate(0, 0.94, 0);
  const fRailMid = new THREE.BoxGeometry(0.08, 0.12, 2.55);
  fRailMid.translate(0, 0.52, 0);
  const fenceGeo = mergeStaticGeometries([fPost, fRailTop, fRailMid]);
  fPost.dispose();
  fRailTop.dispose();
  fRailMid.dispose();

  const fenceMat = new THREE.MeshStandardMaterial({
    color: 0x6e4726,
    roughness: 0.9,
    metalness: 0.02
  });

  // 5) Street Lantern Post + Bulb (InstancedMesh)
  const lanternPostGeo = new THREE.CylinderGeometry(0.055, 0.09, 3.1, 6);
  lanternPostGeo.translate(0, 1.25, 0);
  const lanternPostMat = new THREE.MeshStandardMaterial({
    color: 0x22201e,
    roughness: 0.6,
    metalness: 0.65
  });
  const lanternBulbGeo = new THREE.SphereGeometry(0.18, 8, 8);
  lanternBulbGeo.translate(0, 2.85, 0);

  const sharedGeos = new Set([
    spandrelGeo,
    voussoirGeo,
    keystoneGeo,
    corniceGeo,
    parapetGeo,
    copingGeo,
    stationDeckGeo,
    tunnelDeckGeo,
    ballastGeo,
    tieGeo,
    railGeo,
    tunnelBarrelGeo,
    tunnelPortalGeo,
    pineTrunkGeo,
    pineCanopyGeo,
    flowerStemGeo,
    flowerBloomGeo,
    housePlinthGeo,
    houseUpperGeo,
    houseTimberGeo,
    houseRoofGeo,
    houseWinGeo,
    fenceGeo,
    lanternPostGeo,
    lanternBulbGeo
  ]);

  const sharedMats = new Set([
    stoneMat,
    stoneTrimMat,
    darkTunnelMat,
    ballastMat,
    sleeperMat,
    steelRailMat,
    rockMat,
    waterMat,
    lanternGlowMat,
    pineTrunkMat,
    pineCanopyMat,
    flowerStemMat,
    flowerBloomMat,
    housePlinthMat,
    houseUpperMat,
    houseTimberMat,
    houseRoofMat,
    houseWinMat,
    fenceMat,
    lanternPostMat,
    baseMaterials.mahogany,
    baseMaterials.brass
  ]);

  const sharedTextures = new Set([
    stoneTex.map,
    stoneTex.normalMap,
    stoneTex.roughnessMap
  ]);

  return {
    stoneMat,
    stoneTrimMat,
    darkTunnelMat,
    ballastMat,
    sleeperMat,
    steelRailMat,
    rockMat,
    waterMat,
    lanternGlowMat,
    mahoganyMat: baseMaterials.mahogany,
    brassMat: baseMaterials.brass,
    spandrelGeo,
    voussoirGeo,
    keystoneGeo,
    corniceGeo,
    parapetGeo,
    copingGeo,
    stationDeckGeo,
    tunnelDeckGeo,
    ballastGeo,
    tieGeo,
    railGeo,
    tunnelBarrelGeo,
    tunnelPortalGeo,
    tunnelLen,
    pineTrunkGeo,
    pineTrunkMat,
    pineCanopyGeo,
    pineCanopyMat,
    flowerStemGeo,
    flowerStemMat,
    flowerBloomGeo,
    flowerBloomMat,
    housePlinthGeo,
    housePlinthMat,
    houseUpperGeo,
    houseUpperMat,
    houseTimberGeo,
    houseTimberMat,
    houseRoofGeo,
    houseRoofMat,
    houseWinGeo,
    houseWinMat,
    fenceGeo,
    fenceMat,
    lanternPostGeo,
    lanternPostMat,
    lanternBulbGeo,
    sharedGeos,
    sharedMats,
    sharedTextures
  };
}

/**
 * Populates InstancedMesh pine trees, glowing wildflowers, alpine houses, fences & lanterns for a chunk.
 */
function populateBiomeProps(chunkIndex, biome, arch, zCenter, stTrackZ, assets, group) {
  const dummy = new THREE.Object3D();
  const nTmp = new THREE.Vector3();
  const colorTmp = new THREE.Color();

  const bwCenter = getBiomeWeights(zCenter);
  const valleyTownWeight = bwCenter[1] + bwCenter[2];

  const isTrackOrRiverClear = (x, trackZ, minAbsX, minRiverDist) => {
    if (Math.abs(x) < minAbsX) return false;
    const dRiv = Math.abs(x - getEndlessRiverX(trackZ));
    if (dRiv < minRiverDist) return false;
    if (arch === 'station' && Math.abs(trackZ - stTrackZ) < 29.0 && x > -5.0 && x < 22.0) return false;
    if (arch === 'tunnel' && Math.abs(trackZ - zCenter) < 42.0 && Math.abs(x) < 13.0) return false;
    return true;
  };

  // --- 1. Alpine Village Cottages, Trackside Fences & Warm Street Lanterns ('town' & 'valley') ---
  const placedHouses = [];
  const fenceTransforms = [];

  if (biome === 'town' || biome === 'valley') {
    for (let f = 0; f < 48; f++) {
      const localZ = 60.0 - f * 2.52;
      const trackZ = zCenter + localZ;
      for (const side of [-1, 1]) {
        // Trackside wooden post-and-rail fence along dry meadow shoulder (x = +-6.8m, and +-10.8m village edge)
        for (const fxAbs of [6.8, 10.6]) {
          const fxTrack = side * fxAbs;
          if (fxAbs > 8.0 && biome !== 'town') continue;
          if (isTrackOrRiverClear(fxTrack, trackZ, 5.2, 20.5)) {
            const fyTrack = getEndlessCanyonElevation(fxTrack, trackZ);
            if (fyTrack > WORLD_CONFIG.riverY + 2.8 && fyTrack > -7.5 && fyTrack < 5.5) {
              getCanyonAnalyticalNormal(fxTrack, trackZ, nTmp);
              if (nTmp.y > 0.52) {
                dummy.position.set(fxTrack, fyTrack - 0.08, localZ);
                dummy.rotation.set(0, 0, 0);
                dummy.scale.setScalar(1.0);
                dummy.updateMatrix();
                fenceTransforms.push(dummy.matrix.clone());
              }
            }
          }
        }
      }
    }
  }

  if (biome === 'town') {
    const houseTransforms = [];
    const lanternTransforms = [];

    for (let i = 0; i < 46 && houseTransforms.length < 18; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const hx = side * (12.8 + hash2(chunkIndex * 19 + i, 3.1) * 26.0);
      const localZ = (hash2(chunkIndex * 23 + i, 7.9) - 0.5) * 112.0;
      const trackZ = zCenter + localZ;

      if (!isTrackOrRiverClear(hx, trackZ, 11.8, 20.5)) continue;

      const hy = getEndlessCanyonElevation(hx, trackZ);
      if (hy < WORLD_CONFIG.riverY + 4.5 || hy > 14.0) continue;

      getCanyonAnalyticalNormal(hx, trackZ, nTmp);
      if (nTmp.y < 0.62) continue;

      let overlaps = false;
      for (const ph of placedHouses) {
        const dx = hx - ph.x;
        const dz = localZ - ph.z;
        if (dx * dx + dz * dz < 105.0) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      placedHouses.push({ x: hx, z: localZ });
      const yaw = (side > 0 ? Math.PI : 0) + (hash2(i, chunkIndex * 11) - 0.5) * 0.45;
      const scale = 0.88 + hash2(chunkIndex * 5, i * 2.3) * 0.34;

      dummy.position.set(hx, hy - 0.15, localZ);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      houseTransforms.push({ matrix: dummy.matrix.clone(), colorSeed: hash2(i * 3.7, chunkIndex) });

      if (hash2(i * 5.1, chunkIndex + 2) > 0.25) {
        const lx = hx - side * 3.8;
        const lz = localZ + (hash2(i, 91.2) - 0.5) * 3.0;
        const ly = getEndlessCanyonElevation(lx, zCenter + lz);
        if (ly > WORLD_CONFIG.riverY + 2.8) {
          dummy.position.set(lx, ly - 0.1, lz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(1.0);
          dummy.updateMatrix();
          lanternTransforms.push(dummy.matrix.clone());
        }
      }
    }

    if (houseTransforms.length > 0) {
      const plinthInst = new THREE.InstancedMesh(assets.housePlinthGeo, assets.housePlinthMat, houseTransforms.length);
      const upperInst = new THREE.InstancedMesh(assets.houseUpperGeo, assets.houseUpperMat, houseTransforms.length);
      const timberInst = new THREE.InstancedMesh(assets.houseTimberGeo, assets.houseTimberMat, houseTransforms.length);
      const roofInst = new THREE.InstancedMesh(assets.houseRoofGeo, assets.houseRoofMat, houseTransforms.length);
      const winInst = new THREE.InstancedMesh(assets.houseWinGeo, assets.houseWinMat, houseTransforms.length);

      plinthInst.castShadow = true;
      plinthInst.receiveShadow = true;
      upperInst.castShadow = true;
      upperInst.receiveShadow = true;
      roofInst.castShadow = true;
      roofInst.receiveShadow = true;

      for (let i = 0; i < houseTransforms.length; i++) {
        const { matrix, colorSeed } = houseTransforms[i];
        plinthInst.setMatrixAt(i, matrix);
        upperInst.setMatrixAt(i, matrix);
        timberInst.setMatrixAt(i, matrix);
        roofInst.setMatrixAt(i, matrix);
        winInst.setMatrixAt(i, matrix);

        colorTmp.setHSL(0.09 + colorSeed * 0.03, 0.22, 0.78 + colorSeed * 0.15);
        upperInst.setColorAt(i, colorTmp);
      }
      plinthInst.instanceMatrix.needsUpdate = true;
      upperInst.instanceMatrix.needsUpdate = true;
      if (upperInst.instanceColor) upperInst.instanceColor.needsUpdate = true;
      timberInst.instanceMatrix.needsUpdate = true;
      roofInst.instanceMatrix.needsUpdate = true;
      winInst.instanceMatrix.needsUpdate = true;
      group.add(plinthInst, upperInst, timberInst, roofInst, winInst);
    }

    if (lanternTransforms.length > 0) {
      const postInst = new THREE.InstancedMesh(assets.lanternPostGeo, assets.lanternPostMat, lanternTransforms.length);
      const bulbInst = new THREE.InstancedMesh(assets.lanternBulbGeo, assets.lanternGlowMat, lanternTransforms.length);
      for (let i = 0; i < lanternTransforms.length; i++) {
        postInst.setMatrixAt(i, lanternTransforms[i]);
        bulbInst.setMatrixAt(i, lanternTransforms[i]);
      }
      postInst.instanceMatrix.needsUpdate = true;
      bulbInst.instanceMatrix.needsUpdate = true;
      group.add(postInst, bulbInst);
    }
  }

  if (fenceTransforms.length > 0) {
    const fenceInst = new THREE.InstancedMesh(assets.fenceGeo, assets.fenceMat, fenceTransforms.length);
    fenceInst.castShadow = true;
    fenceInst.receiveShadow = true;
    for (let i = 0; i < fenceTransforms.length; i++) {
      fenceInst.setMatrixAt(i, fenceTransforms[i]);
    }
    fenceInst.instanceMatrix.needsUpdate = true;
    group.add(fenceInst);
  }

  // --- 2. Dense Sculpted InstancedMesh Pine Trees (Strictly dry slopes > riverY + 2.5) ---
  const targetPines = biome === 'valley' ? 240 : biome === 'town' ? 125 : valleyTownWeight > 0.15 ? 70 : 32;
  const pineSamples = [];
  const pineColorLow = new THREE.Color(0x1b4218);
  const pineColorHigh = new THREE.Color(0x2a5a21);
  const maxAttempts = targetPines * 3;
  for (let i = 0; i < maxAttempts && pineSamples.length < targetPines; i++) {
    const side = hash2(chunkIndex * 41 + i, 1.3) > 0.5 ? 1 : -1;
    const px = side * (6.2 + Math.pow(hash2(i * 1.7, chunkIndex * 13), 0.85) * 86.0);
    const localZ = (hash2(chunkIndex * 29, i * 2.1) - 0.5) * 120.0;
    const trackZ = zCenter + localZ;

    if (!isTrackOrRiverClear(px, trackZ, 5.4, 20.5)) continue;

    const bw = getBiomeWeights(trackZ);
    const forestSuitability = bw[1] + bw[2] * 0.75;
    if (forestSuitability < 0.2 && hash2(i * 4.3, chunkIndex) > 0.16) continue;

    let nearHouse = false;
    for (const ph of placedHouses) {
      const dx = px - ph.x;
      const dz = localZ - ph.z;
      if (dx * dx + dz * dz < 42.0) {
        nearHouse = true;
        break;
      }
    }
    if (nearHouse) continue;

    const py = getEndlessCanyonElevation(px, trackZ);
    if (py <= WORLD_CONFIG.riverY + 2.5 || py > 34.0) continue;

    getCanyonAnalyticalNormal(px, trackZ, nTmp);
    if (nTmp.y < 0.56) continue;

    const scale = 0.78 + hash2(i * 3.1, chunkIndex * 7.7) * 0.86;
    const yaw = hash2(chunkIndex * 9.3, i * 5.7) * Math.PI * 2.0;

    dummy.position.set(px, py - 0.25, localZ);
    dummy.rotation.set((hash2(i, 12.1) - 0.5) * 0.06, yaw, (hash2(i, 34.2) - 0.5) * 0.06);
    dummy.scale.set(scale * (0.9 + hash2(i, 4.4) * 0.2), scale, scale * (0.9 + hash2(i, 8.8) * 0.2));
    dummy.updateMatrix();

    const tintSeed = hash2(i * 6.3, chunkIndex + 5);
    colorTmp.copy(pineColorLow).lerp(pineColorHigh, tintSeed);
    pineSamples.push({ matrix: dummy.matrix.clone(), color: colorTmp.clone() });
  }

  if (pineSamples.length > 0) {
    const trunkInst = new THREE.InstancedMesh(assets.pineTrunkGeo, assets.pineTrunkMat, pineSamples.length);
    const canopyInst = new THREE.InstancedMesh(assets.pineCanopyGeo, assets.pineCanopyMat, pineSamples.length);
    trunkInst.castShadow = true;
    canopyInst.castShadow = true;
    canopyInst.receiveShadow = true;

    for (let i = 0; i < pineSamples.length; i++) {
      trunkInst.setMatrixAt(i, pineSamples[i].matrix);
      canopyInst.setMatrixAt(i, pineSamples[i].matrix);
      canopyInst.setColorAt(i, pineSamples[i].color);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    group.add(trunkInst, canopyInst);
  }

  // --- 3. Lush Multi-Blossom InstancedMesh Wildflower Clusters (Strictly dry grassy slopes > riverY + 2.5) ---
  const targetFlowers = biome === 'valley' ? 920 : biome === 'town' ? 340 : valleyTownWeight > 0.22 ? 220 : 0;
  if (targetFlowers > 0) {
    const flowerPalette = [
      new THREE.Color(0xffad14), // Marigold gold
      new THREE.Color(0xf23824), // Poppy red
      new THREE.Color(0xa466ff), // Alpine violet
      new THREE.Color(0xfff6d8), // White daisy
      new THREE.Color(0xf668a8)  // Wild mountain rose
    ];

    const flowerSamples = [];
    const maxFlowerTries = targetFlowers * 3;
    for (let i = 0; i < maxFlowerTries && flowerSamples.length < targetFlowers; i++) {
      const side = hash2(i * 1.9, chunkIndex * 31) > 0.5 ? 1 : -1;
      const fx = side * (4.3 + Math.pow(hash2(chunkIndex * 17, i * 2.3), 1.15) * 46.0);
      const localZ = (hash2(i * 4.7, chunkIndex * 53) - 0.5) * 122.0;
      const trackZ = zCenter + localZ;

      if (!isTrackOrRiverClear(fx, trackZ, 4.1, 20.5)) continue;

      const bw = getBiomeWeights(trackZ);
      if (bw[1] + bw[2] * 0.7 < 0.24) continue;

      const patch = perlin2D(fx * 0.14 + 5.2, trackZ * 0.14 + 9.4);
      if (patch < 0.39) continue;

      const fy = getEndlessCanyonElevation(fx, trackZ);
      if (fy <= WORLD_CONFIG.riverY + 2.5 || fy > 18.0) continue;

      getCanyonAnalyticalNormal(fx, trackZ, nTmp);
      if (nTmp.y < 0.62) continue;

      const scale = 0.85 + hash2(i * 7.1, chunkIndex) * 0.85;
      const yaw = hash2(chunkIndex, i * 8.9) * Math.PI * 2.0;

      dummy.position.set(fx, fy - 0.05, localZ);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();

      const pIdx = Math.floor(hash2(Math.floor(fx * 0.28), Math.floor(trackZ * 0.28) + chunkIndex) * flowerPalette.length);
      const baseCol = flowerPalette[pIdx % flowerPalette.length];
      flowerSamples.push({ matrix: dummy.matrix.clone(), color: baseCol });
    }

    if (flowerSamples.length > 0) {
      const stemInst = new THREE.InstancedMesh(assets.flowerStemGeo, assets.flowerStemMat, flowerSamples.length);
      const bloomInst = new THREE.InstancedMesh(assets.flowerBloomGeo, assets.flowerBloomMat, flowerSamples.length);
      for (let i = 0; i < flowerSamples.length; i++) {
        stemInst.setMatrixAt(i, flowerSamples[i].matrix);
        bloomInst.setMatrixAt(i, flowerSamples[i].matrix);
        bloomInst.setColorAt(i, flowerSamples[i].color);
      }
      stemInst.instanceMatrix.needsUpdate = true;
      bloomInst.instanceMatrix.needsUpdate = true;
      if (bloomInst.instanceColor) bloomInst.instanceColor.needsUpdate = true;
      group.add(stemInst, bloomInst);
    }
  }
}

/**
 * Builds one seamless 128m Terrain + River + Track/Viaduct/Station/Tunnel + Instanced Biome Props chunk.
 */
function buildEndlessChunk(chunkIndex, assets, stationSystem) {
  const group = new THREE.Group();
  const zCenter = -chunkIndex * CHUNK_LENGTH;
  const biome = getChunkBiome(chunkIndex);
  const arch = getChunkArchetype(chunkIndex);
  group.name = `EndlessChunk_${chunkIndex}_${biome}_${arch}`;
  group.position.z = zCenter;

  const dummy = new THREE.Object3D();

  // 1. Seamless 128m Multi-Biome Terrain Strip (width = 340m, 160 x 72 segs)
  const terrainW = 340.0;
  const segX = 160;
  const segZ = 72;
  const tPos = [];
  const tNorm = [];
  const tUv = [];
  const tBiome = [];
  const tIdx = [];
  const nTmp = new THREE.Vector3();

  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const localZ = CHUNK_LENGTH * 0.5 - vz * CHUNK_LENGTH; // +64 down to -64
    const trackZ = zCenter + localZ;
    const bw = getBiomeWeights(trackZ);

    for (let ix = 0; ix <= segX; ix++) {
      const ux = ix / segX;
      const x = -terrainW * 0.5 + ux * terrainW;
      const y = getEndlessCanyonElevation(x, trackZ);
      getCanyonAnalyticalNormal(x, trackZ, nTmp);

      tPos.push(x, y, localZ);
      tNorm.push(nTmp.x, nTmp.y, nTmp.z);
      tUv.push(ux, vz);
      tBiome.push(bw[0], bw[1], bw[2]);
    }
  }
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * (segX + 1) + ix;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      if (arch === 'tunnel') {
        const xMid = (tPos[a * 3] + tPos[b * 3]) * 0.5;
        const zMid = (tPos[a * 3 + 2] + tPos[c * 3 + 2]) * 0.5;
        const minY = Math.min(tPos[a * 3 + 1], tPos[b * 3 + 1], tPos[c * 3 + 1], tPos[d * 3 + 1]);
        if (Math.abs(xMid) < 3.6 && Math.abs(zMid) < 38.0 && minY < 5.7) {
          continue;
        }
      }
      tIdx.push(a, b, c, b, d, c);
    }
  }
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
  terrainGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNorm, 3));
  terrainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));
  terrainGeo.setAttribute('aBiome', new THREE.Float32BufferAttribute(tBiome, 3));
  terrainGeo.setIndex(tIdx);

  const terrainMesh = new THREE.Mesh(terrainGeo, assets.rockMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Seamless Winding River Ribbon Strip (at Y = -22.0)
  const rivSegZ = 48;
  const rivSegW = 14;
  const rivHalfW = 17.5;
  const rPos = [];
  const rUv = [];
  const rIdx = [];

  for (let iz = 0; iz <= rivSegZ; iz++) {
    const vz = iz / rivSegZ;
    const localZ = CHUNK_LENGTH * 0.5 - vz * CHUNK_LENGTH;
    const trackZ = zCenter + localZ;
    const xRiv = getEndlessRiverX(trackZ);
    for (let iw = 0; iw <= rivSegW; iw++) {
      const vw = iw / rivSegW;
      const x = xRiv + (vw - 0.5) * rivHalfW * 2.0;
      rPos.push(x, WORLD_CONFIG.riverY, localZ);
      rUv.push(vw * 2.0, vz * 4.0);
    }
  }
  for (let iz = 0; iz < rivSegZ; iz++) {
    for (let iw = 0; iw < rivSegW; iw++) {
      const a = iz * (rivSegW + 1) + iw;
      const b = a + 1;
      const c = a + (rivSegW + 1);
      const d = c + 1;
      rIdx.push(a, b, c, b, d, c);
    }
  }
  const riverGeo = new THREE.BufferGeometry();
  riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
  riverGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
  riverGeo.setIndex(rIdx);
  riverGeo.computeVertexNormals();

  group.add(new THREE.Mesh(riverGeo, assets.waterMat));

  // 3. Continuous Track Deck: Ballast, 200 Instanced Oak Ties, and Vignoles Steel Rails
  const ballast = new THREE.Mesh(assets.ballastGeo, assets.ballastMat);
  ballast.receiveShadow = true;
  group.add(ballast);

  const tieCount = 200;
  const tieStep = CHUNK_LENGTH / tieCount; // 0.64m
  const tieInst = new THREE.InstancedMesh(assets.tieGeo, assets.sleeperMat, tieCount);
  tieInst.castShadow = true;
  tieInst.receiveShadow = true;
  for (let i = 0; i < tieCount; i++) {
    dummy.position.set(0, 0, CHUNK_LENGTH * 0.5 - (i + 0.5) * tieStep);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tieInst.setMatrixAt(i, dummy.matrix);
  }
  tieInst.instanceMatrix.needsUpdate = true;
  group.add(tieInst);

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(assets.railGeo, assets.steelRailMat);
    rail.position.x = side * 0.7175;
    rail.castShadow = true;
    rail.receiveShadow = true;
    group.add(rail);
  }

  // 4. Instanced Viaduct Arches / Mountain Station / Horseshoe Rock Tunnel
  const spandrelMatrices = [];
  const voussoirMatrices = [];
  const keystoneMatrices = [];

  const queueViaductBay = (localZ) => {
    dummy.position.set(0, 0, localZ);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    spandrelMatrices.push(dummy.matrix.clone());

    for (const side of [-1, 1]) {
      const faceX = side * 2.53;
      for (let b = 0; b < 19; b++) {
        const a = Math.PI - ((b + 0.5) / 19) * Math.PI;
        const py = -8.2 + Math.sin(a) * 6.2;
        const pz = localZ + Math.cos(a) * 6.2;
        dummy.position.set(faceX, py, pz);
        dummy.rotation.set(-(a - Math.PI / 2), 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        if (b === 9) {
          keystoneMatrices.push(dummy.matrix.clone());
        } else {
          voussoirMatrices.push(dummy.matrix.clone());
        }
      }
    }
  };

  const addPier = (localZ) => {
    const trackZ = zCenter + localZ;
    const springY = -8.2;
    const terrainY = Math.min(
      getEndlessCanyonElevation(-1.5, trackZ),
      getEndlessCanyonElevation(1.5, trackZ),
      getEndlessCanyonElevation(0, trackZ)
    );
    const baseY = Math.min(springY - 3.5, terrainY - 3.5);
    const pierH = springY - baseY;
    if (pierH <= 0.5) return;

    const pShape = new THREE.Shape();
    pShape.moveTo(-2.55, -1.8);
    pShape.lineTo(2.55, -1.8);
    pShape.lineTo(2.55, 1.8);
    pShape.lineTo(-2.55, 1.8);
    pShape.closePath();
    const pGeo = new THREE.ExtrudeGeometry(pShape, { depth: pierH, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
    pGeo.rotateX(-Math.PI / 2);
    pGeo.translate(0, baseY, 0);
    scaleWorldStoneUVs(pGeo, 0.22);

    const pMesh = new THREE.Mesh(pGeo, assets.stoneMat);
    pMesh.position.z = localZ;
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    group.add(pMesh);

    const capShape = new THREE.Shape();
    capShape.moveTo(-2.76, -1.96);
    capShape.lineTo(2.76, -1.96);
    capShape.lineTo(2.76, 1.96);
    capShape.lineTo(-2.76, 1.96);
    capShape.closePath();
    const capGeo = new THREE.ExtrudeGeometry(capShape, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
    capGeo.rotateX(-Math.PI / 2);
    capGeo.translate(0, springY - 0.34, 0);
    scaleWorldStoneUVs(capGeo, 0.28);

    const cap = new THREE.Mesh(capGeo, assets.stoneTrimMat);
    cap.position.z = localZ;
    group.add(cap);
  };

  let stTrackZ = Infinity;

  if (arch === 'viaduct') {
    for (let i = 0; i < 8; i++) {
      queueViaductBay(56.0 - i * 16.0);
    }
    for (let i = 0; i <= 8; i++) {
      if (i === 0 && chunkIndex > -1) continue;
      addPier(64.0 - i * 16.0);
    }

    group.add(new THREE.Mesh(assets.corniceGeo, assets.stoneTrimMat));
    for (const side of [-1, 1]) {
      const px = side * 2.63;
      const pMesh = new THREE.Mesh(assets.parapetGeo, assets.stoneMat);
      pMesh.position.x = px;
      pMesh.castShadow = true;
      pMesh.receiveShadow = true;
      group.add(pMesh);

      const cMesh = new THREE.Mesh(assets.copingGeo, assets.stoneTrimMat);
      cMesh.position.x = px;
      group.add(cMesh);
    }
  } else if (arch === 'station') {
    queueViaductBay(56.0);
    queueViaductBay(40.0);
    queueViaductBay(24.0);
    queueViaductBay(8.0);
    queueViaductBay(-56.0);
    addPier(48.0);
    addPier(32.0);
    addPier(16.0);
    addPier(0.0);
    addPier(-48.0);
    addPier(-64.0);

    const deckSupport = new THREE.Mesh(assets.stationDeckGeo, assets.stoneMat);
    deckSupport.position.z = -24.0;
    deckSupport.scale.z = 48.0 / 64.0;
    group.add(deckSupport);

    const westParapet = new THREE.Mesh(assets.parapetGeo, assets.stoneMat);
    westParapet.position.x = -2.63;
    group.add(westParapet);
    const westCoping = new THREE.Mesh(assets.copingGeo, assets.stoneTrimMat);
    westCoping.position.x = -2.63;
    group.add(westCoping);

    stTrackZ = getStationTrackZ(chunkIndex);
    const stLocalZ = stTrackZ - zCenter;
    const stationIdx = Math.max(0, Math.floor((chunkIndex - 2) / 4));
    const stationName = STATION_NAMES[stationIdx % STATION_NAMES.length];

    const stBuilt = buildStationAssembly(stationName, stationIdx, assets);
    stBuilt.group.position.z = stLocalZ;
    group.add(stBuilt.group);

    stationSystem?.registerStation(chunkIndex, {
      stationTrackZ: stTrackZ,
      stationName,
      ...stBuilt
    });
  } else if (arch === 'tunnel') {
    queueViaductBay(56.0);
    queueViaductBay(40.0);
    queueViaductBay(-40.0);
    queueViaductBay(-56.0);
    addPier(48.0);
    addPier(32.0);
    addPier(-32.0);
    addPier(-48.0);
    addPier(-64.0);

    const tDeck = new THREE.Mesh(assets.tunnelDeckGeo, assets.stoneMat);
    group.add(tDeck);

    const barrel = new THREE.Mesh(assets.tunnelBarrelGeo, assets.darkTunnelMat);
    barrel.receiveShadow = true;
    group.add(barrel);

    for (const pDir of [-1, 1]) {
      const portal = new THREE.Mesh(assets.tunnelPortalGeo, assets.stoneTrimMat);
      portal.position.z = pDir * (assets.tunnelLen * 0.5);
      portal.castShadow = true;
      portal.receiveShadow = true;
      group.add(portal);
    }

    for (const lz of [-28, -14, 0, 14, 28]) {
      for (const side of [-1, 1]) {
        const lamp = new THREE.Mesh(
          new THREE.LatheGeometry([new THREE.Vector2(0, -0.1), new THREE.Vector2(0.11, 0), new THREE.Vector2(0, 0.1)], 12),
          assets.lanternGlowMat
        );
        lamp.position.set(side * 2.28, 2.35, lz);
        group.add(lamp);
      }
      const tLight = new THREE.PointLight(0xff9b3a, 1.5, 14.0, 1.6);
      tLight.castShadow = false;
      tLight.position.set(0, 3.35, lz);
      group.add(tLight);
    }
  }

  // Flush batched viaduct bays, voussoirs & keystones into 3 InstancedMeshes
  if (spandrelMatrices.length > 0) {
    const spInst = new THREE.InstancedMesh(assets.spandrelGeo, assets.stoneMat, spandrelMatrices.length);
    spInst.castShadow = true;
    spInst.receiveShadow = true;
    for (let i = 0; i < spandrelMatrices.length; i++) spInst.setMatrixAt(i, spandrelMatrices[i]);
    spInst.instanceMatrix.needsUpdate = true;
    group.add(spInst);
  }
  if (voussoirMatrices.length > 0) {
    const vInst = new THREE.InstancedMesh(assets.voussoirGeo, assets.stoneTrimMat, voussoirMatrices.length);
    vInst.castShadow = true;
    vInst.receiveShadow = true;
    for (let i = 0; i < voussoirMatrices.length; i++) vInst.setMatrixAt(i, voussoirMatrices[i]);
    vInst.instanceMatrix.needsUpdate = true;
    group.add(vInst);
  }
  if (keystoneMatrices.length > 0) {
    const kInst = new THREE.InstancedMesh(assets.keystoneGeo, assets.stoneTrimMat, keystoneMatrices.length);
    kInst.castShadow = true;
    kInst.receiveShadow = true;
    for (let i = 0; i < keystoneMatrices.length; i++) kInst.setMatrixAt(i, keystoneMatrices[i]);
    kInst.instanceMatrix.needsUpdate = true;
    group.add(kInst);
  }

  // 5. Biome-specific InstancedMesh Pine Trees, Wildflowers, Alpine Town Houses, Fences & Lanterns
  populateBiomeProps(chunkIndex, biome, arch, zCenter, stTrackZ, assets, group);

  const sharedFilter = {
    geometries: assets.sharedGeos,
    materials: assets.sharedMats,
    textures: assets.sharedTextures
  };

  return {
    chunkIndex,
    biome,
    group,
    dispose() {
      disposeObjectResources(group, sharedFilter);
      group.traverse((obj) => {
        if (obj.isInstancedMesh && typeof obj.dispose === 'function') {
          obj.dispose();
        }
      });
    }
  };
}

/**
 * Endless World Streamer using Floating Origin (`worldGroup.position.z = distanceMeters`).
 * Keeps 5 chunks loaded [currentChunk - 1 .. currentChunk + 3] with zero-seam height & shader continuity.
 */
export function createEndlessWorld(baseMaterials, stationSystem) {
  const worldGroup = new THREE.Group();
  worldGroup.name = 'EndlessWorld';

  const assets = createSharedChunkAssets(baseMaterials);
  const activeChunks = new Map();

  function ensureChunksAround(distanceMeters) {
    const currentChunk = Math.floor((64.0 + distanceMeters) / CHUNK_LENGTH);
    const minKeep = currentChunk - 1;
    const maxKeep = currentChunk + 3;

    for (const [idx, chunk] of activeChunks.entries()) {
      if (idx < minKeep || idx > maxKeep) {
        worldGroup.remove(chunk.group);
        stationSystem?.unregisterStation(idx);
        chunk.dispose();
        activeChunks.delete(idx);
      }
    }

    for (let idx = minKeep; idx <= maxKeep; idx++) {
      if (!activeChunks.has(idx)) {
        const chunk = buildEndlessChunk(idx, assets, stationSystem);
        worldGroup.add(chunk.group);
        activeChunks.set(idx, chunk);
      }
    }
  }

  ensureChunksAround(0);

  return {
    worldGroup,
    update(elapsedTime, distanceMeters, fogDensity) {
      worldGroup.position.z = distanceMeters;
      ensureChunksAround(distanceMeters);

      assets.rockMat.uniforms.uWorldZOffset.value = distanceMeters;
      assets.waterMat.uniforms.uWorldZOffset.value = distanceMeters;
      assets.waterMat.uniforms.uTime.value = elapsedTime;
      if (typeof fogDensity === 'number') {
        assets.rockMat.uniforms.uFogDensity.value = fogDensity;
        assets.waterMat.uniforms.uFogDensity.value = fogDensity;
      }
    }
  };
}
