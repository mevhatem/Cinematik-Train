import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD_CONFIG } from './DisAtmosfer.js';
import {
  AERIAL_FOG_GLSL,
  attachExteriorAerialFog,
  attachSnowAndWindowLight,
  createAshlarStoneTextureSet,
  createBallastAndWoodMaterials,
  createRiverWaterMaterial,
  createStratifiedRockMaterial,
  injectExteriorFogShader,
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
 * Deterministic Seeded Biome Schedule across 5 scenic landscape types + stations & tunnels:
 * - Chunk <= 0: 'canyon'    (hero opening stone viaduct over deep gorge)
 * - Chunk 1:    'riverside' (wide gentle grassy/silty river floodplains hugging the river)
 * - Chunk 2-3:  'plains'    (wide open plains / flatlands with open horizon -> ?plains=1 spawns at 195m)
 * - Chunk 4:    'plateau'   (flowered / grassy alpine plateaus)
 * - Chunk 5:    'woodland'  (sparse organic pine & blossom groves)
 * - Stations ('town'): irregular intervals of 15-30 chunks (first at Chunk 15)
 * - Tunnels ('tunnel'): irregular intervals of 7-14 chunks (first at Chunk 7, never adjacent to station)
 */
const scheduledBiomes = ['canyon', 'riverside', 'plains', 'plains', 'plateau', 'woodland'];
const GROUND_BIOMES = ['plains', 'riverside', 'plateau', 'woodland'];
const stationChunkList = [];
let nextScheduledStation = 15;
let stationSeqCount = 0;
let nextScheduledTunnel = 7;
let tunnelSeqCount = 0;
let canyonRunLeft = 0;

function isGroundBiome(biome) {
  return biome === 'plains' || biome === 'riverside' || biome === 'plateau' || biome === 'woodland' || biome === 'valley';
}

function ensureScheduleUpTo(targetIdx) {
  while (scheduledBiomes.length <= targetIdx) {
    const idx = scheduledBiomes.length;
    if (idx === nextScheduledStation) {
      scheduledBiomes.push('town');
      stationChunkList.push(idx);
      const gap = 15 + Math.floor(hash2(stationSeqCount++, 71.3) * 16); // [15..30]
      nextScheduledStation = idx + gap;
      if (nextScheduledTunnel <= idx + 1) {
        nextScheduledTunnel = idx + 3 + Math.floor(hash2(tunnelSeqCount++, 43.9) * 6);
      }
      canyonRunLeft = 0;
      continue;
    }

    if (idx === nextScheduledTunnel) {
      if (Math.abs(idx - nextScheduledStation) <= 1) {
        nextScheduledTunnel = nextScheduledStation + 3 + Math.floor(hash2(tunnelSeqCount++, 43.9) * 5);
      } else {
        scheduledBiomes.push('tunnel');
        const gap = 7 + Math.floor(hash2(tunnelSeqCount++, 43.9) * 8); // [7..14]
        nextScheduledTunnel = idx + gap;
        canyonRunLeft = 0;
        continue;
      }
    }

    // Alternate organically between varied ground-level runs (plains/riverside/plateau/woodland) & canyon crossings
    if (canyonRunLeft > 0) {
      scheduledBiomes.push('canyon');
      canyonRunLeft--;
    } else {
      const prev = scheduledBiomes[idx - 1];
      const prev2 = idx >= 2 ? scheduledBiomes[idx - 2] : 'plains';
      const groundStreak = (isGroundBiome(prev) ? 1 : 0) + (isGroundBiome(prev) && isGroundBiome(prev2) ? 1 : 0);
      if (groundStreak >= 3 && hash2(idx * 3.1, 19.7) < 0.38) {
        scheduledBiomes.push('canyon');
        canyonRunLeft = hash2(idx * 5.7, 83.2) < 0.35 ? 1 : 0;
      } else {
        // Pick a non-repetitive ground biome biased against immediate repetition
        let pickIdx = Math.floor(hash2(idx * 7.3, 31.9) * GROUND_BIOMES.length) % GROUND_BIOMES.length;
        if (GROUND_BIOMES[pickIdx] === prev && hash2(idx * 2.9, 61.1) < 0.65) {
          pickIdx = (pickIdx + 1 + Math.floor(hash2(idx * 4.1, 13.7) * 3)) % GROUND_BIOMES.length;
        }
        scheduledBiomes.push(GROUND_BIOMES[pickIdx]);
      }
    }
  }
}

ensureScheduleUpTo(96);

export function getChunkBiome(chunkIndex) {
  if (chunkIndex <= 0) return 'canyon';
  ensureScheduleUpTo(chunkIndex);
  return scheduledBiomes[chunkIndex];
}

/**
 * Structural track archetype:
 * - 'canyon' -> 'viaduct'
 * - 'plains' / 'riverside' / 'plateau' / 'woodland' -> 'embankment' (ground-level track, NO viaduct arches/piers!)
 * - 'town'   -> 'station'
 * - 'tunnel' -> 'tunnel'
 */
export function getChunkArchetype(chunkIndex) {
  const biome = getChunkBiome(chunkIndex);
  if (biome === 'town') return 'station';
  if (biome === 'tunnel') return 'tunnel';
  if (isGroundBiome(biome)) return 'embankment';
  return 'viaduct';
}

export function getStationTrackZ(chunkIndex) {
  return -chunkIndex * CHUNK_LENGTH - 25.0;
}

export function getStationIndexForChunk(chunkIndex) {
  ensureScheduleUpTo(chunkIndex + 2);
  const idx = stationChunkList.indexOf(chunkIndex);
  return idx >= 0 ? idx : 0;
}

/**
 * Returns the upcoming station chunk metadata ahead of trainTrackZ (even 15-30 chunks away).
 */
export function getUpcomingStationMeta(trainTrackZ) {
  const approxChunk = Math.max(0, Math.floor((64.0 - trainTrackZ) / CHUNK_LENGTH));
  ensureScheduleUpTo(approxChunk + 36);
  for (let i = 0; i < stationChunkList.length; i++) {
    const chIdx = stationChunkList[i];
    const stZ = getStationTrackZ(chIdx);
    const deltaZ = trainTrackZ - stZ;
    if (deltaZ >= -28.0) {
      return {
        chunkIndex: chIdx,
        stationIndex: i,
        stationTrackZ: stZ,
        stationName: STATION_NAMES[i % STATION_NAMES.length]
      };
    }
  }
  return null;
}

const CURVE_PHASE_Z = WORLD_SEED * 2.1;
const CURVE_ZERO_OFFSET =
  17.5 * Math.sin(0.35) +
  8.5 * Math.sin(-CURVE_PHASE_Z * 0.0108 + 1.15) +
  3.6 * Math.sin(-CURVE_PHASE_Z * 0.0155 - 0.72);

/**
 * Continuous Sweeping Curved Track Spine X(trackZ).
 * Gentle curvature |dX/dZ| <= 0.26 sweeping +-28m across 320-520m wavelengths.
 */
export function getTrackCenterX(trackZ) {
  const z = trackZ - CURVE_PHASE_Z;
  return (
    17.5 * Math.sin(trackZ * 0.0052 + 0.35) +
    8.5 * Math.sin(z * 0.0086 + 1.15) +
    3.6 * Math.sin(z * 0.0124 - 0.72) -
    CURVE_ZERO_OFFSET
  );
}

/**
 * Analytical derivative dX/dZ of getTrackCenterX(trackZ).
 */
export function getTrackSlope(trackZ) {
  const z = trackZ - CURVE_PHASE_Z;
  return (
    17.5 * 0.0052 * Math.cos(trackZ * 0.0052 + 0.35) +
    8.5 * 0.0086 * Math.cos(z * 0.0086 + 1.15) +
    3.6 * 0.0124 * Math.cos(z * 0.0124 - 0.72)
  );
}

/**
 * Track forward tangent yaw around +Y (so local -Z aligns with forward motion along track curve).
 */
export function getTrackYaw(trackZ) {
  return Math.atan(getTrackSlope(trackZ));
}

/**
 * Integrates along track arc length ds = sqrt(1 + (dX/dZ)^2) * |dz| from refTrackZ by signed arcOffset.
 * arcOffset < 0 walks AHEAD (-Z toward locomotive); arcOffset > 0 walks BEHIND (+Z toward trailing coaches).
 */
export function sampleTrackArcPoint(refTrackZ, arcOffset) {
  if (Math.abs(arcOffset) < 1e-6) {
    return {
      trackZ: refTrackZ,
      x: getTrackCenterX(refTrackZ),
      yaw: getTrackYaw(refTrackZ),
      slope: getTrackSlope(refTrackZ)
    };
  }
  const steps = Math.max(1, Math.ceil(Math.abs(arcOffset) / 0.25));
  const ds = arcOffset / steps;
  let z = refTrackZ;
  for (let i = 0; i < steps; i++) {
    const s0 = getTrackSlope(z);
    const dz0 = ds / Math.sqrt(1.0 + s0 * s0);
    const sMid = getTrackSlope(z + dz0 * 0.5);
    z += ds / Math.sqrt(1.0 + sMid * sMid);
  }
  return {
    trackZ: z,
    x: getTrackCenterX(z),
    yaw: getTrackYaw(z),
    slope: getTrackSlope(z)
  };
}

function biomeToVec(biome) {
  if (isGroundBiome(biome)) return [0.0, 1.0, 0.0];
  if (biome === 'town') return [0.0, 0.0, 1.0];
  if (biome === 'tunnel') return [0.76, 0.24, 0.0];
  return [1.0, 0.0, 0.0];
}

function subBiomeToVec(biome) {
  if (biome === 'plains') return [1.0, 0.0, 0.0, 0.0];
  if (biome === 'riverside') return [0.0, 1.0, 0.0, 0.0];
  if (biome === 'plateau') return [0.0, 0.0, 1.0, 0.0];
  if (biome === 'woodland') return [0.0, 0.0, 0.0, 1.0];
  if (biome === 'tunnel') return [0.0, 0.0, 0.5, 0.5];
  return [0.0, 0.0, 0.0, 0.0];
}

/**
 * Smooth continuous [wCanyon, wGreen, wTown] weights purely from trackZ.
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
 * Smooth continuous [wPlains, wRiverside, wPlateau, wWoodland] weights purely from trackZ.
 */
export function getSubBiomeWeights(trackZ) {
  const u = -trackZ / CHUNK_LENGTH;
  const i0 = Math.floor(u);
  const i1 = i0 + 1;
  const frac = u - i0;
  const t = smoothstep(0.18, 0.82, frac);

  const s0 = subBiomeToVec(getChunkBiome(i0));
  const s1 = subBiomeToVec(getChunkBiome(i1));
  return [
    s0[0] + (s1[0] - s0[0]) * t,
    s0[1] + (s1[1] - s0[1]) * t,
    s0[2] + (s1[2] - s0[2]) * t,
    s0[3] + (s1[3] - s0[3]) * t
  ];
}

/**
 * Continuous low-frequency macro terrain-openness field driven by trackZ + WORLD_SEED.
 * Opens distant walls out past |x| > 160..240m in open plains and river flats.
 */
export function getTerrainOpenness(trackZ) {
  const macroNoise = perlin2D((trackZ + WORLD_SEED) * 0.0028 + 41.2, 7.9);
  const u = -trackZ / CHUNK_LENGTH;
  const i0 = Math.floor(u);
  const i1 = i0 + 1;
  const t = smoothstep(0.18, 0.82, u - i0);
  const openVal = (b) => {
    if (b === 'plains') return 1.0;
    if (b === 'riverside') return 0.80;
    if (b === 'plateau') return 0.58;
    if (b === 'woodland') return 0.48;
    if (b === 'town') return 0.30;
    return 0.0;
  };
  const baseOpen = openVal(getChunkBiome(i0)) * (1.0 - t) + openVal(getChunkBiome(i1)) * t;
  return Math.max(0.0, Math.min(1.0, baseOpen * 0.84 + macroNoise * (baseOpen > 0.7 ? 0.20 : 0.14)));
}

/**
 * Continuous ground-level embankment weight [0..1]:
 * 1.0 across EVERY ground-level chunk (plains/riverside/plateau/woodland), ramping cleanly
 * inside adjacent viaduct spans up to the shared chunk border (ZERO seams!).
 */
function getGroundEmbankmentWeight(trackZ) {
  const chunkIdx = Math.floor((64.0 - trackZ) / CHUNK_LENGTH);
  const zBorderStart = 64.0 - chunkIdx * CHUNK_LENGTH; // +64 local
  const zBorderEnd = zBorderStart - CHUNK_LENGTH;      // -64 local

  const isGroundHere = isGroundBiome(getChunkBiome(chunkIdx));
  if (isGroundHere) return 1.0;

  let w = 0.0;
  if (isGroundBiome(getChunkBiome(chunkIdx - 1))) {
    w = Math.max(w, smoothstep(zBorderStart - 14.0, zBorderStart, trackZ));
  }
  if (isGroundBiome(getChunkBiome(chunkIdx + 1))) {
    w = Math.max(w, 1.0 - smoothstep(zBorderEnd, zBorderEnd + 14.0, trackZ));
  }
  return w;
}

/**
 * Non-repeating Perlin-seeded river meander relative to curved track center getTrackCenterX(trackZ).
 * Hugs the embankment in 'riverside', sweeps gracefully far west in 'plains' for wide open flatlands.
 */
export function getEndlessRiverX(trackZ) {
  const tx = getTrackCenterX(trackZ);
  const heroEnv = Math.exp(-Math.pow(trackZ / 78.0, 2.0));
  const heroMeander = 22.0 * Math.sin(trackZ * (Math.PI / CHUNK_LENGTH));
  const noiseMacro = (perlin2D(trackZ * 0.0068 + 11.4, 3.7) * 2.0 - 1.0) * 24.0;
  const noiseMid = (perlin2D(trackZ * 0.0175 + 29.1, 8.2) * 2.0 - 1.0) * 10.0;
  const [, , wTown] = getBiomeWeights(trackZ);
  const [wPlains, wRiverside, wPlateau, wWoodland] = getSubBiomeWeights(trackZ);
  const westShift = -(wPlains * 114.0 + wRiverside * 34.0 + (wPlateau + wWoodland) * 58.0 + wTown * 28.0);
  return tx + heroMeander * heroEnv + (westShift + noiseMacro * 0.52 + noiseMid) * (1.0 - heroEnv * 0.78);
}

/**
 * Continuous zero-seam multi-biome heightfield across curved track spine:
 * canyon, open plains, riverside flats, alpine plateaus, woodland groves, alpine towns, tunnels.
 */
export function getEndlessCanyonElevation(x, trackZ) {
  const riverBedY = WORLD_CONFIG.riverY - 1.8; // -23.8m
  const tx = getTrackCenterX(trackZ);
  const dx = x - tx;
  const absDx = Math.abs(dx);

  const xRiv = getEndlessRiverX(trackZ);
  const dRiver = Math.abs(x - xRiv);

  const [wCanyon, , wTown] = getBiomeWeights(trackZ);
  const [wPlains, wRiverside, wPlateau, wWoodland] = getSubBiomeWeights(trackZ);
  const openness = getTerrainOpenness(trackZ);

  const macroCrag = fbm2D(x * 0.015 + 3.7, trackZ * 0.015 + 9.2, 4);
  const ridge = ridgedFbm2D(x * 0.024 + 1.4, trackZ * 0.024 + 5.1, 4);
  const fineSpire = ridgedFbm2D(x * 0.064 + 8.3, trackZ * 0.064 + 2.2, 3);
  const gentleRoll = fbm2D(x * 0.011 + 19.4, trackZ * 0.011 + 4.8, 3);

  // 1) Kızıl Kanyon height profile (steep terraced walls)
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
  if (dx < -44) {
    const westMesa = smoothstep(-44, -125, dx);
    const mesaRaw = westMesa * (52.0 + ridge * 20.0);
    const mL = Math.floor(mesaRaw / stepH);
    const mF = (mesaRaw - mL * stepH) / stepH;
    hCanyon = Math.max(hCanyon, riverBedY + (mL + smoothstep(0.16, 0.70, mF)) * stepH);
  }
  if (dx > 56) {
    const eastRim = smoothstep(56, 138, dx);
    const eastRaw = eastRim * (50.0 + ridge * 18.0);
    const eL = Math.floor(eastRaw / stepH);
    const eF = (eastRaw - eL * stepH) / stepH;
    hCanyon = Math.max(hCanyon, riverBedY + (eL + smoothstep(0.18, 0.72, eF)) * stepH);
  }

  // 2A) Wide Open Plains ('plains') — expansive flatlands pushing distant silhouettes out past |dx| > 165..240m
  const plainsRivT = smoothstep(13.5, 52.0, dRiver);
  const plainsMeadow = -1.72 + (gentleRoll - 0.48) * 3.4 + (macroCrag - 0.5) * 1.4;
  const plainsHorizon = absDx > 164.0 ? smoothstep(164.0, 238.0, absDx) * (6.0 + ridge * 11.0 * (1.2 - openness * 0.65)) : 0.0;
  const hPlains = riverBedY + plainsRivT * (plainsMeadow - riverBedY) + plainsHorizon;

  // 2B) Riverside Floodplains ('riverside') — broad gentle grassy/silty banks hugging the river
  const rivBankT = smoothstep(13.0, 48.0, dRiver);
  const rivBench = -1.68 + (gentleRoll - 0.45) * 5.2 + (macroCrag - 0.5) * 2.2;
  const rivSiltShelf = riverBedY + 2.8 + smoothstep(13.0, 28.0, dRiver) * 15.0;
  let hRiverside = riverBedY + smoothstep(13.0, 24.0, dRiver) * (rivSiltShelf - riverBedY);
  hRiverside = hRiverside * (1.0 - rivBankT) + rivBench * rivBankT;
  if (absDx > 135.0) {
    const rivFarHills = smoothstep(135.0, 228.0, absDx) * (14.0 + ridge * 16.0 * (1.1 - openness * 0.5));
    hRiverside = Math.max(hRiverside, -2.5 + rivFarHills);
  }

  // 2C) Alpine Flower Plateau ('plateau') — gently rolling meadow hills with open vista
  const platRivT = smoothstep(13.5, 50.0, dRiver);
  const platMeadow = -1.55 + (gentleRoll - 0.38) * 9.2 + (macroCrag - 0.48) * 4.4;
  const platOuter = absDx > 110.0 ? smoothstep(110.0, 210.0, absDx) * (18.0 + ridge * 16.0) : 0.0;
  const hPlateau = riverBedY + platRivT * (platMeadow - riverBedY) + platOuter;

  // 2D) Sparse Woodland Groves ('woodland') — soft mossy hills & distant timbered ridges
  const woodRivT = smoothstep(13.5, 50.0, dRiver);
  const woodFloor = -1.60 + (gentleRoll - 0.40) * 8.4 + ridge * 4.2;
  const woodOuter = absDx > 95.0 ? smoothstep(95.0, 198.0, absDx) * (24.0 + ridge * 18.0) : 0.0;
  const hWoodland = riverBedY + woodRivT * (woodFloor - riverBedY) + woodOuter;

  // 3) Dağ Kasabası ('town') height profile
  const townShelfT = smoothstep(13.0, 52.0, dRiver);
  let hTown = riverBedY + 2.0 + townShelfT * (22.0 + gentleRoll * 9.5);
  if (absDx > 2.75 && absDx < 58.0 && dRiver > 18.5) {
    const dryRiverMask = smoothstep(18.5, 22.5, dRiver);
    const benchEnv = smoothstep(2.75, 5.2, absDx) * (1.0 - smoothstep(42.0, 58.0, absDx));
    const targetBenchY = -1.65 + (gentleRoll - 0.44) * 4.2;
    hTown = hTown * (1.0 - benchEnv * dryRiverMask * 0.94) + targetBenchY * (benchEnv * dryRiverMask * 0.94);
  }
  if (absDx > 54.0) {
    const backSlope = smoothstep(54.0, 138.0, absDx);
    hTown = Math.max(hTown, -2.0 + backSlope * (42.0 + ridge * 20.0));
  }

  let h =
    hCanyon * wCanyon +
    hPlains * wPlains +
    hRiverside * wRiverside +
    hPlateau * wPlateau +
    hWoodland * wWoodland +
    hTown * wTown;

  // Ground-level embankment under ground biomes vs open gorge under viaduct tracks
  const groundW = getGroundEmbankmentWeight(trackZ);
  const greenSum = wPlains + wRiverside + wPlateau + wWoodland;
  if (absDx < 17.5 && groundW < 0.999) {
    const dryMeadowMask = smoothstep(18.5, 22.5, dRiver) * (greenSum + wTown);
    const openHalfW = 17.5 * (1.0 - dryMeadowMask) + 3.5 * dryMeadowMask;
    const innerHalfW = 8.5 * (1.0 - dryMeadowMask) + 2.65 * dryMeadowMask;
    if (absDx < openHalfW) {
      const corr = (1.0 - smoothstep(innerHalfW, openHalfW, absDx)) * (1.0 - groundW);
      h = h * (1.0 - corr) + Math.min(h, -11.5) * corr;
    }
  }
  if (groundW > 0.001 && absDx < 9.5) {
    const bedShoulder = 1.0 - smoothstep(2.05, 8.8, absDx);
    const embTarget = WORLD_CONFIG.viaductDeckY - 0.015 - smoothstep(2.25, 7.8, absDx) * 0.44;
    h = h * (1.0 - bedShoulder * groundW) + embTarget * (bedShoulder * groundW);
  }

  // Chunk-local modifiers for station arcade & tunnel ridge (rotated roughly into local track frame)
  const chunkIdx = Math.floor((64.0 - trackZ) / CHUNK_LENGTH);
  const arch = getChunkArchetype(chunkIdx);
  const zCenter = -chunkIdx * CHUNK_LENGTH;

  if (arch === 'station') {
    const stZ = getStationTrackZ(chunkIdx);
    const stTx = getTrackCenterX(stZ);
    const yaw = getTrackYaw(stZ);
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const relX = x - stTx;
    const relZ = trackZ - stZ;
    // Transform into station-local coordinates (lx perpendicular to track, lz along track)
    const lx = relX * cy - relZ * sy;
    const dz = Math.abs(relX * sy + relZ * cy);

    if (dz < 35.0) {
      if (lx > -14.0 && lx < 8.6) {
        const openArc = (1.0 - smoothstep(22.0, 35.0, dz)) * (1.0 - smoothstep(6.2, 8.6, lx));
        h = h * (1.0 - openArc) + Math.min(h, -7.8) * openArc;
      }
      if (lx > 8.2 && dz < 33.0) {
        const zCliff = 1.0 - smoothstep(20.0, 33.0, dz);
        const xCliff = smoothstep(8.2, 16.5, lx) * (1.0 - smoothstep(32.0, 48.0, lx));
        const cliffH = 14.5 + ridge * 16.0;
        h = h * (1.0 - zCliff * xCliff) + Math.max(h, cliffH) * (zCliff * xCliff);
      }
    }
  } else if (arch === 'tunnel') {
    const tTx = getTrackCenterX(zCenter);
    const yaw = getTrackYaw(zCenter);
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const relX = x - tTx;
    const relZ = trackZ - zCenter;
    const absLx = Math.abs(relX * cy - relZ * sy);
    const dz = Math.abs(relX * sy + relZ * cy);

    if (dz < 50.0 && absLx > 3.2 && absLx < 54.0) {
      const flankEnv = (1.0 - smoothstep(38.0, 50.0, dz)) * smoothstep(3.2, 6.4, absLx) * (1.0 - smoothstep(36.0, 54.0, absLx));
      const flankH = 19.0 + ridge * 24.0 + (perlin2D(trackZ * 0.08, x * 0.05) - 0.5) * 4.5;
      h = Math.max(h, h * (1.0 - flankEnv) + flankH * flankEnv);
    }
    if (dz < 36.8 && absLx < 50.0) {
      const mtnZ = 1.0 - smoothstep(34.6, 36.6, dz);
      const mtnX = 1.0 - smoothstep(28.0, 50.0, absLx);
      const roofH = 15.5 + (1.0 - smoothstep(0.0, 24.0, absLx)) * 16.0 + ridge * 12.0;
      h = Math.max(h, h * (1.0 - mtnZ * mtnX) + roofH * (mtnZ * mtnX));
    }
    if (dz >= 36.4 && dz < 54.0 && absLx < 3.8) {
      const mouthClear = (1.0 - smoothstep(2.4, 3.8, absLx)) * smoothstep(36.4, 37.6, dz) * (1.0 - smoothstep(46.0, 54.0, dz));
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
 * Sweeps a 2D closed profile [[x0, y0], ...] continuously along the curved track spine across [localZStart .. localZEnd].
 * Guarantees 100% seamless vertices & tangents across chunk boundaries.
 */
function buildCurvedTrackStripGeo(profilePts, localZStart, localZEnd, segZ, zCenter, uvScale = 0.35) {
  const ringCount = profilePts.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= segZ; iz++) {
    const t = iz / segZ;
    const localZ = localZStart + (localZEnd - localZStart) * t;
    const trackZ = zCenter + localZ;
    const tx = getTrackCenterX(trackZ);
    const yaw = getTrackYaw(trackZ);
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);

    for (let ip = 0; ip <= ringCount; ip++) {
      const [px, py] = profilePts[ip % ringCount];
      const wx = tx + cy * px;
      const wz = localZ - sy * px;
      positions.push(wx, py, wz);
      uvs.push((ip / ringCount) * 2.0, trackZ * uvScale);
    }
  }

  const stride = ringCount + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ip = 0; ip < ringCount; ip++) {
      const a = iz * stride + ip;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Merges static geometries (position + normal + uv) preserving smooth per-lobe vertex normals.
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

function createCurvedPineTrunkGeo() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, -0.35, 0.0),
    new THREE.Vector3(0.10, 1.05, 0.05),
    new THREE.Vector3(-0.04, 2.35, -0.04),
    new THREE.Vector3(0.02, 3.65, 0.03)
  ]);
  const geo = new THREE.TubeGeometry(curve, 10, 0.20, 6, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const taper = Math.max(0.28, 1.15 - (y + 0.35) * 0.22);
    const cx = y < 1.2 ? 0.05 : 0.0;
    pos.setX(i, cx + (pos.getX(i) - cx) * taper);
    pos.setZ(i, pos.getZ(i) * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

function createOrganicPineCanopyGeo() {
  const lobes = [];
  const tierCount = 16;
  for (let i = 0; i < tierCount; i++) {
    const t = i / (tierCount - 1);
    const y = 1.85 + t * 4.55;
    const angle = i * 2.39996;
    const ringR = (1.0 - t * 0.88) * 0.72 * (i === tierCount - 1 ? 0.0 : 1.0);
    const rad = 1.24 * (1.0 - t * 0.58);

    const raw = new THREE.SphereGeometry(rad, 18, 12);
    const p = raw.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const vx = p.getX(k);
      const vy = p.getY(k);
      const vz = p.getZ(k);
      const rHoriz = Math.hypot(vx, vz) / Math.max(0.05, rad);
      const az = Math.atan2(vz, vx);
      // Serrated evergreen branch-fronds + natural gravity droop toward outer tips
      const frondSerration = 1.0 + 0.24 * Math.cos(az * 7.0 + i * 1.3) * smoothstep(0.18, 0.9, rHoriz);
      const twigJagged = 1.0 + 0.14 * Math.sin(vx * 5.2 + i) * Math.cos(vz * 5.4 - vy * 3.1);
      const droop = -(rHoriz * rHoriz) * 0.42 * (1.0 - t * 0.35);
      p.setXYZ(k, vx * frondSerration * twigJagged * 1.18, vy * 0.54 + droop, vz * frondSerration * twigJagged * 1.18);
    }
    raw.deleteAttribute('uv');
    raw.deleteAttribute('normal');
    const smooth = mergeVertices(raw, 1e-4);
    raw.dispose();
    smooth.computeVertexNormals();
    smooth.translate(Math.cos(angle) * ringR, y, Math.sin(angle) * ringR);
    lobes.push(smooth);
  }
  const merged = mergeStaticGeometries(lobes);
  for (const g of lobes) g.dispose();
  return merged;
}

function createBranchingTreeTrunkGeo() {
  const parts = [];
  const mainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, -0.35, 0.0),
    new THREE.Vector3(0.14, 0.9, 0.06),
    new THREE.Vector3(-0.06, 2.05, -0.05),
    new THREE.Vector3(0.04, 2.95, 0.02)
  ]);
  const mainGeo = new THREE.TubeGeometry(mainCurve, 10, 0.20, 6, false);
  const mp = mainGeo.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    const y = mp.getY(i);
    const taper = Math.max(0.42, 1.2 - (y + 0.35) * 0.23);
    mp.setX(i, mp.getX(i) * taper);
    mp.setZ(i, mp.getZ(i) * taper);
  }
  mainGeo.computeVertexNormals();
  parts.push(mainGeo);

  const limbAngles = [0.35, 2.45, 4.55];
  for (let b = 0; b < limbAngles.length; b++) {
    const a = limbAngles[b];
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const limbCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, 2.05 + b * 0.14, 0.0),
      new THREE.Vector3(ca * 0.72, 2.82 + b * 0.1, sa * 0.72),
      new THREE.Vector3(ca * 1.45, 3.65 + (b % 2) * 0.25, sa * 1.45)
    ]);
    parts.push(new THREE.TubeGeometry(limbCurve, 6, 0.085, 5, false));
  }

  const merged = mergeStaticGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

function createBlossomCanopyGeo() {
  const puffs = [];
  // Fine asymmetrical multi-scale twig & foliage clusters arranged along forked limbs (no big puffy clay spheres)
  const specs = [
    [0.0, 4.45, 0.0, 0.82],
    [0.65, 4.75, 0.35, 0.64],
    [-0.58, 4.65, -0.32, 0.62],
    [1.22, 3.82, 0.52, 0.72],
    [1.68, 3.68, 0.85, 0.52],
    [1.52, 4.18, 0.18, 0.54],
    [-1.02, 3.68, 0.82, 0.70],
    [-1.48, 3.55, 1.15, 0.50],
    [-1.32, 4.02, 0.35, 0.52],
    [-0.32, 3.78, -1.24, 0.72],
    [-0.55, 3.62, -1.68, 0.52],
    [0.12, 4.15, -1.18, 0.55],
    [0.82, 4.35, -0.78, 0.66],
    [-0.88, 4.32, -0.45, 0.64],
    [0.28, 4.55, 0.98, 0.65],
    [1.75, 3.25, -0.38, 0.52],
    [-1.58, 3.22, -0.25, 0.50],
    [0.12, 5.15, -0.15, 0.58],
    [-0.55, 3.25, 1.38, 0.52],
    [0.95, 3.28, 1.25, 0.54],
    [0.35, 3.45, 1.55, 0.46],
    [-0.18, 4.92, 0.55, 0.48]
  ];
  for (let i = 0; i < specs.length; i++) {
    const [px, py, pz, r] = specs[i];
    const raw = new THREE.SphereGeometry(r, 14, 10);
    const p = raw.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const vx = p.getX(k);
      const vy = p.getY(k);
      const vz = p.getZ(k);
      const az = Math.atan2(vz, vx);
      const serrated = 1.0 + 0.18 * Math.sin(az * 5.0 + i * 1.7) + 0.14 * Math.cos(vy * 6.5 - vx * 4.2);
      const asym = 1.0 + 0.14 * Math.sin(vx * 3.8 + i) * Math.cos(vz * 4.1 + vy * 2.4);
      p.setXYZ(k, vx * serrated * asym * 1.18, vy * asym * 0.72, vz * serrated * asym * 1.18);
    }
    raw.deleteAttribute('uv');
    raw.deleteAttribute('normal');
    const smooth = mergeVertices(raw, 1e-4);
    raw.dispose();
    smooth.computeVertexNormals();
    smooth.translate(px, py, pz);
    puffs.push(smooth);
  }
  const merged = mergeStaticGeometries(puffs);
  for (const g of puffs) g.dispose();
  return merged;
}

function createGrassTuftGeo() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const segsY = 3;
  const blades = [
    { angle: 0.0, leanX: 0.06, leanZ: 0.02, h: 0.68, w: 0.11 },
    { angle: 1.08, leanX: -0.05, leanZ: 0.05, h: 0.58, w: 0.10 },
    { angle: 2.18, leanX: 0.03, leanZ: -0.06, h: 0.64, w: 0.105 }
  ];

  for (const b of blades) {
    const ca = Math.cos(b.angle);
    const sa = Math.sin(b.angle);
    for (let iy = 0; iy < segsY; iy++) {
      const t0 = iy / segsY;
      const t1 = (iy + 1) / segsY;
      const y0 = t0 * b.h;
      const y1 = t1 * b.h;
      const hw0 = b.w * 0.5 * (1.0 - t0 * 0.88);
      const hw1 = b.w * 0.5 * (1.0 - t1 * 0.94);
      const ox0 = b.leanX * t0 * t0;
      const oz0 = b.leanZ * t0 * t0;
      const ox1 = b.leanX * t1 * t1;
      const oz1 = b.leanZ * t1 * t1;

      const x0L = ox0 - ca * hw0;
      const z0L = oz0 - sa * hw0;
      const x0R = ox0 + ca * hw0;
      const z0R = oz0 + sa * hw0;
      const x1L = ox1 - ca * hw1;
      const z1L = oz1 - sa * hw1;
      const x1R = ox1 + ca * hw1;
      const z1R = oz1 + sa * hw1;

      positions.push(x0L, y0, z0L, x0R, y0, z0R, x1L, y1, z1L);
      positions.push(x0R, y0, z0R, x1R, y1, z1R, x1L, y1, z1L);
      for (let k = 0; k < 6; k++) normals.push(-sa, 0.35, ca);
      uvs.push(0, t0, 1, t0, 0, t1, 1, t0, 1, t1, 0, t1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

function createSculptedBoulderGeo() {
  const raw = new THREE.SphereGeometry(1.0, 20, 14);
  const pos = raw.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Angular fractured granite ridges & stratified rock planes (smooth-welded normals)
    const ridgeA = 1.0 - Math.abs(Math.sin(x * 2.4 + z * 1.9 + 0.5));
    const ridgeB = 1.0 - Math.abs(Math.cos(y * 3.6 - x * 2.2));
    const strataStep = Math.floor((y + 1.0) * 3.2) * 0.05;
    const lump = 0.82 + ridgeA * 0.26 + ridgeB * 0.14 + strataStep + 0.06 * Math.sin(z * 5.6 + y * 3.8);
    const flatBase = y < -0.18 ? y * 0.54 : y * 0.86;
    pos.setXYZ(i, x * lump * 1.22, flatBase * lump, z * lump * 1.08);
  }
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  const smooth = mergeVertices(raw, 1e-4);
  raw.dispose();
  smooth.computeVertexNormals();
  return smooth;
}

/**
 * Shared reusable geometries & materials across all streamed chunks.
 */
function createSharedChunkAssets(baseMaterials) {
  const windTimeUniform = { value: 0.0 };
  const snowUniforms = {
    uWinter: { value: 0.0 },
    uTime: windTimeUniform,
    uWorldXOffset: { value: 0.0 },
    uWorldZOffset: { value: 0.0 },
    uTrackCurveParams: { value: new THREE.Vector3(0, 0, 0) },
    uFogColor: { value: new THREE.Color(WORLD_CONFIG.fogColorHex) },
    uFogDensity: { value: WORLD_CONFIG.exteriorFogDensity },
    uSunDir: { value: WORLD_CONFIG.sunDirection.clone() },
    uTwilight: { value: 0.0 },
    uRiverY: { value: WORLD_CONFIG.riverY }
  };

  const stoneTex = createAshlarStoneTextureSet();
  const stoneMat = attachSnowAndWindowLight(
    new THREE.MeshStandardMaterial({
      map: stoneTex.map,
      normalMap: stoneTex.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: stoneTex.roughnessMap,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.38
    }),
    snowUniforms,
    { snowThreshold: 0.36, snowStrength: 1.0, windowLightScale: 1.05 }
  );

  const stoneTrimMat = attachSnowAndWindowLight(
    new THREE.MeshStandardMaterial({
      color: 0xd9c2a3,
      map: stoneTex.map,
      normalMap: stoneTex.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: stoneTex.roughnessMap,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.42
    }),
    snowUniforms,
    { snowThreshold: 0.32, snowStrength: 1.0, windowLightScale: 1.15 }
  );

  const darkTunnelMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({
      color: 0x1b1715,
      normalMap: stoneTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      metalness: 0.05,
      side: THREE.DoubleSide
    }),
    snowUniforms
  );

  const { ballastMat, sleeperMat, steelRailMat } = createBallastAndWoodMaterials();
  attachSnowAndWindowLight(ballastMat, snowUniforms, {
    snowThreshold: 0.25,
    snowStrength: 0.94,
    windowLightScale: 1.25
  });
  attachSnowAndWindowLight(sleeperMat, snowUniforms, {
    snowThreshold: 0.44,
    snowStrength: 0.62,
    windowLightScale: 0.85
  });
  attachExteriorAerialFog(steelRailMat, snowUniforms);

  const boulderGeo = createSculptedBoulderGeo();
  const boulderMat = attachSnowAndWindowLight(
    new THREE.MeshStandardMaterial({
      color: 0x4e433c,
      normalMap: stoneTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.90,
      metalness: 0.05
    }),
    snowUniforms,
    { snowThreshold: 0.44, snowStrength: 1.0, windowLightScale: 0.95 }
  );

  const rockMat = createStratifiedRockMaterial();
  const waterMat = createRiverWaterMaterial();

  const deckY = WORLD_CONFIG.viaductDeckY;
  const springY = -8.2;
  const archR = 6.2;
  const baySpan = 16.0;
  const bridgeHalfW = 2.55;

  // Spandrel Arch Bay Geometry (16m, tiny 0.25m overlap into piers so curved joints never gap)
  const spandrelShape = new THREE.Shape();
  spandrelShape.moveTo(-baySpan / 2 - 0.14, springY);
  spandrelShape.lineTo(-archR, springY);
  for (let i = 0; i <= 36; i++) {
    const a = Math.PI - (i / 36) * Math.PI;
    spandrelShape.lineTo(Math.cos(a) * archR, springY + Math.sin(a) * archR);
  }
  spandrelShape.lineTo(baySpan / 2 + 0.14, springY);
  spandrelShape.lineTo(baySpan / 2 + 0.14, deckY);
  spandrelShape.lineTo(-baySpan / 2 - 0.14, deckY);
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

  // Profile arrays for continuous curved track extrusions along getTrackCenterX(trackZ)
  const ballastProfile = [
    [-1.58, deckY],
    [1.58, deckY],
    [1.22, deckY + 0.068],
    [-1.22, deckY + 0.068]
  ];
  const makeRailProfile = (offsetX) => [
    [offsetX - 0.042, railBaseY],
    [offsetX + 0.042, railBaseY],
    [offsetX + 0.040, railBaseY + 0.01],
    [offsetX + 0.012, railBaseY + 0.015],
    [offsetX + 0.012, railBaseY + railH - 0.018],
    [offsetX + 0.028, railBaseY + railH - 0.012],
    [offsetX + 0.026, WORLD_CONFIG.railTopY],
    [offsetX - 0.026, WORLD_CONFIG.railTopY],
    [offsetX - 0.028, railBaseY + railH - 0.012],
    [offsetX - 0.012, railBaseY + railH - 0.018],
    [offsetX - 0.012, railBaseY + 0.015],
    [offsetX - 0.040, railBaseY + 0.01]
  ];
  const leftRailProfile = makeRailProfile(-0.7175);
  const rightRailProfile = makeRailProfile(0.7175);
  const corniceProfile = [
    [-bridgeHalfW - 0.28, deckY - 0.34],
    [bridgeHalfW + 0.28, deckY - 0.34],
    [bridgeHalfW + 0.34, deckY],
    [-bridgeHalfW - 0.34, deckY]
  ];
  const makeParapetProfile = (px) => [
    [px - 0.16, deckY],
    [px + 0.16, deckY],
    [px + 0.14, deckY + 0.54],
    [px - 0.14, deckY + 0.54]
  ];
  const makeCopingProfile = (px) => [
    [px - 0.21, deckY + 0.54],
    [px + 0.21, deckY + 0.54],
    [px + 0.17, deckY + 0.65],
    [px - 0.17, deckY + 0.65]
  ];

  // Tunnel Geometry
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

  const lanternGlowMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({
      color: 0xffd284,
      emissive: new THREE.Color(0xff9b34),
      emissiveIntensity: 1.6,
      roughness: 0.3
    }),
    snowUniforms
  );

  // --- Biome InstancedMesh Shared Geometries & Materials ---
  const attachTreeSway = (mat, swayAmp = 0.085, { snowBoughs = false } = {}) => {
    const baseKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
    mat.customProgramCacheKey = () => `${baseKey}_tree_${swayAmp.toFixed(3)}_${snowBoughs ? 1 : 0}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windTimeUniform;
      shader.uniforms.uWinter = snowUniforms.uWinter;
      shader.uniforms.uSnowWorldX = snowUniforms.uWorldXOffset;
      shader.uniforms.uSnowWorldZ = snowUniforms.uWorldZOffset;
      shader.vertexShader =
        `
        uniform float uTime;
        varying vec3 vTreeWorldPos;
        varying vec3 vTreeWorldNormal;
        ` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float treeH = smoothstep(1.4, 6.2, transformed.y);
        float instSeed = 0.0;
        #ifdef USE_INSTANCING
          instSeed = instanceMatrix[3][0] * 0.27 + instanceMatrix[3][2] * 0.23;
        #endif
        float swayA = uTime * 1.45 + instSeed + position.x * 0.55;
        transformed.x += sin(swayA) * ${swayAmp.toFixed(4)} * treeH;
        transformed.z += cos(swayA * 0.85) * ${(swayAmp * 0.72).toFixed(4)} * treeH;
        `
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `
        #include <project_vertex>
        vec4 tWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          tWp = instanceMatrix * tWp;
        #endif
        vTreeWorldPos = (modelMatrix * tWp).xyz;
        vec3 tWn = objectNormal;
        #ifdef USE_INSTANCING
          tWn = mat3(instanceMatrix) * tWn;
        #endif
        vTreeWorldNormal = normalize(mat3(modelMatrix) * tWn);
        `
      );
      shader.fragmentShader =
        `
        uniform float uWinter;
        uniform float uSnowWorldX;
        uniform float uSnowWorldZ;
        varying vec3 vTreeWorldPos;
        varying vec3 vTreeWorldNormal;
        ` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
        #include <roughnessmap_fragment>
        float pineSnowMask = 0.0;
        vec3 tpTree = vec3(vTreeWorldPos.x + uSnowWorldX, vTreeWorldPos.y, vTreeWorldPos.z - uSnowWorldZ);
        float needleMicro = fract(sin(dot(floor(tpTree * 7.5), vec3(12.9, 78.2, 45.1))) * 43758.5);
        ${
          snowBoughs
            ? `
        // Crisp evergreen needle contrast even in normal season
        diffuseColor.rgb *= mix(0.74, 1.18, needleMicro);
        if (uWinter > 0.01) {
          float driftN = fract(sin(dot(floor(tpTree * 1.9), vec3(17.3, 53.1, 29.7))) * 24634.6);
          float boughN = normalize(vTreeWorldNormal).y;
          float boughUp = smoothstep(0.22, 0.68, boughN + (driftN - 0.48) * 0.34);
          pineSnowMask = clamp(boughUp * smoothstep(0.05, 0.85, uWinter * 1.15), 0.0, 1.0);
          vec3 pineSnowShadow = vec3(0.58, 0.70, 0.90);
          vec3 pineSnowCrest  = vec3(0.94, 0.96, 1.00);
          vec3 pineSnowCol = mix(pineSnowShadow, pineSnowCrest, smoothstep(0.25, 0.75, boughN * 0.65 + driftN * 0.35));
          diffuseColor.rgb = mix(diffuseColor.rgb, pineSnowCol, pineSnowMask);
          roughnessFactor = mix(roughnessFactor, 0.56, pineSnowMask * 0.8);
        }
        `
            : `
        diffuseColor.rgb *= mix(0.84, 1.14, needleMicro);
        if (uWinter > 0.01) {
          // Dormant dark winter twig/bark core + crisp frost rime only on upper exposed twigs
          float wT = smoothstep(0.12, 0.88, uWinter);
          float twigN = normalize(vTreeWorldNormal).y;
          vec3 dormantBark = mix(vec3(0.20, 0.17, 0.21), vec3(0.34, 0.31, 0.38), needleMicro);
          vec3 twigFrost = vec3(0.84, 0.89, 0.97);
          float frostCap = smoothstep(0.28, 0.76, twigN + (needleMicro - 0.5) * 0.28);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(dormantBark, twigFrost, frostCap * 0.86), wT * 0.92);
          pineSnowMask = frostCap * wT * 0.65;
        }
        `
        }
        `
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        float treeRim = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.2);
        vec3 rimCol = mix(vec3(0.42, 0.28, 0.16), vec3(0.45, 0.62, 0.88), clamp(uWinter, 0.0, 1.0));
        totalEmissiveRadiance += diffuseColor.rgb * rimCol * treeRim;
        totalEmissiveRadiance += vec3(0.08, 0.13, 0.24) * pineSnowMask * 0.42;
        `
      );
      injectExteriorFogShader(shader, snowUniforms, 'vTreeWorldPos', 'uWinter');
    };
    return mat;
  };

  const pineTrunkGeo = createCurvedPineTrunkGeo();
  const pineTrunkMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({ color: 0x422a1c, roughness: 0.92, metalness: 0.02 }),
    snowUniforms
  );
  const pineCanopyGeo = createOrganicPineCanopyGeo();
  const pineCanopyMat = attachTreeSway(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0x0b220a),
      emissiveIntensity: 0.24,
      roughness: 0.85,
      metalness: 0.02
    }),
    0.075,
    { snowBoughs: true }
  );

  const blossomTrunkGeo = createBranchingTreeTrunkGeo();
  const blossomTrunkMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({ color: 0x4c3428, roughness: 0.90, metalness: 0.02 }),
    snowUniforms
  );
  const blossomCanopyGeo = createBlossomCanopyGeo();
  const blossomCanopyMat = attachTreeSway(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0x3a1c24),
      emissiveIntensity: 0.24,
      roughness: 0.76,
      metalness: 0.02
    }),
    0.10,
    { snowBoughs: false }
  );

  const grassTuftGeo = createGrassTuftGeo();
  const grassMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: windTimeUniform,
      uWinter: snowUniforms.uWinter,
      uWorldXOffset: snowUniforms.uWorldXOffset,
      uWorldZOffset: snowUniforms.uWorldZOffset,
      uTrackCurveParams: snowUniforms.uTrackCurveParams,
      uFogColor: { value: new THREE.Color(WORLD_CONFIG.fogColorHex) },
      uFogDensity: { value: WORLD_CONFIG.exteriorFogDensity },
      uSunDir: snowUniforms.uSunDir,
      uTwilight: snowUniforms.uTwilight,
      uRiverY: snowUniforms.uRiverY
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWinter;
      uniform float uWorldXOffset;
      uniform float uWorldZOffset;
      varying float vTip;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      varying float vFogDepth;

      void main() {
        vTip = clamp(position.y / 0.68, 0.0, 1.0);
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif

        vec4 baseLocal = vec4(0.0, 0.0, 0.0, 1.0);
        vec4 localPos = vec4(position, 1.0);
        localPos.y *= mix(1.0, 0.24, smoothstep(0.18, 0.78, uWinter));
        #ifdef USE_INSTANCING
          baseLocal = instanceMatrix * baseLocal;
          localPos = instanceMatrix * localPos;
        #endif

        vec4 baseWp = modelMatrix * baseLocal;
        float grassFade = smoothstep(138.0, 92.0, length(baseWp.xyz - cameraPosition));
        localPos.y = mix(baseLocal.y - 0.06, localPos.y, grassFade);

        vec4 wp = modelMatrix * localPos;
        vec3 trackPos = vec3(wp.x + uWorldXOffset, wp.y, wp.z - uWorldZOffset);

        float windWave = sin(trackPos.x * 0.24 + trackPos.z * 0.18 + uTime * 1.6);
        float gust = cos(trackPos.x * 0.11 - trackPos.z * 0.14 + uTime * 0.95) * 0.35;
        float bend = vTip * vTip * (0.19 * windWave + 0.08 * gust) * mix(1.0, 0.35, uWinter) * grassFade;
        wp.x += bend;
        wp.z += bend * 0.45;
        wp.y -= abs(bend) * 0.16;
        vWorldPos = wp.xyz;

        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uWinter;
      uniform vec3 uTrackCurveParams;
      uniform vec3 uSunDir;
      uniform float uTwilight;
      uniform float uRiverY;
      varying float vTip;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      varying float vFogDepth;

      ${AERIAL_FOG_GLSL}

      void main() {
        vec3 baseCol = vec3(0.025, 0.195, 0.042);
        vec3 tipCol  = vec3(0.165, 0.560, 0.105);
        vec3 col = mix(baseCol, tipCol, smoothstep(0.05, 0.95, vTip)) * vColor;
        col += vec3(0.95, 0.62, 0.24) * pow(vTip, 2.0) * 0.22 * (1.0 - uWinter * 0.75);

        if (uWinter > 0.01) {
          vec3 frostBase = vec3(0.62, 0.70, 0.84);
          vec3 frostTip  = vec3(0.90, 0.94, 1.00);
          col = mix(col, mix(frostBase, frostTip, smoothstep(0.12, 0.90, vTip)), smoothstep(0.04, 0.78, uWinter) * 0.94);
          float z = vWorldPos.z;
          if (z > -20.0 && z < 48.0) {
            float cx = z * (uTrackCurveParams.x + 0.5 * uTrackCurveParams.y * z);
            float dT = abs(vWorldPos.x - cx);
            float latF = clamp(1.0 - smoothstep(2.2, 8.8, dT), 0.0, 1.0);
            float sMask = smoothstep(1.10, 2.20, dT) * pow(latF, 1.65);
            float cHero = smoothstep(-6.4, -4.6, z) * (1.0 - smoothstep(4.6, 6.4, z));
            float c1    = smoothstep(7.4, 9.2, z) * (1.0 - smoothstep(18.4, 20.2, z));
            float c2    = smoothstep(21.2, 23.0, z) * (1.0 - smoothstep(32.2, 34.0, z));
            float c3    = smoothstep(35.0, 36.8, z) * (1.0 - smoothstep(46.0, 47.8, z));
            float coachEnv = max(max(cHero, c1), max(c2, c3));
            col += vec3(1.22, 0.72, 0.22) * sMask * coachEnv * uWinter * 0.55;
          }
        }

        float farFade = smoothstep(138.0, 92.0, vFogDepth);
        col = computeAerialFog(
          col,
          vWorldPos,
          vFogDepth,
          uFogColor,
          uFogDensity,
          uSunDir,
          uTwilight,
          uWinter,
          uRiverY
        );
        col = mix(uFogColor, col, mix(0.32, 1.0, farFade));
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const petalMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: windTimeUniform,
      uWinter: snowUniforms.uWinter,
      uFogColor: { value: new THREE.Color(WORLD_CONFIG.fogColorHex) },
      uFogDensity: { value: WORLD_CONFIG.exteriorFogDensity },
      uSunDir: snowUniforms.uSunDir,
      uTwilight: snowUniforms.uTwilight,
      uRiverY: snowUniforms.uRiverY
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aSeed;
      attribute vec3 aColor;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vec3 p = position;
        float driftT = uTime * (0.55 + aSeed * 0.35) + aSeed * 12.0;
        p.x += sin(driftT * 0.8 + p.z * 0.08) * 3.6 + mod(uTime * 0.9, 14.0) - 7.0;
        p.y -= mod(uTime * (0.42 + aSeed * 0.28), 7.5) - 3.5;
        p.z += cos(driftT * 0.65 + p.x * 0.07) * 2.8;

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        vAlpha = 0.78 * (1.0 - smoothstep(45.0, 128.0, vFogDepth));
        gl_PointSize = clamp((165.0 / max(1.0, vFogDepth)) * (0.8 + aSeed * 0.7), 2.5, 11.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uWinter;
      uniform vec3 uSunDir;
      uniform float uTwilight;
      uniform float uRiverY;
      varying vec3 vColor;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      varying float vAlpha;

      ${AERIAL_FOG_GLSL}

      void main() {
        float seasonVis = 1.0 - smoothstep(0.12, 0.72, uWinter);
        if (seasonVis <= 0.01) discard;
        vec2 c = gl_PointCoord - 0.5;
        c.x *= 1.45;
        float d = length(c);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.1, d);
        vec3 col = computeAerialFog(
          vColor,
          vWorldPos,
          vFogDepth,
          uFogColor,
          uFogDensity,
          uSunDir,
          uTwilight,
          uWinter,
          uRiverY
        );
        gl_FragColor = vec4(col, soft * vAlpha * seasonVis);
      }
    `
  });

  // Wildflowers (smooth organic curved stems/leaves & sculpted welded petal clusters — ZERO cones/dodecahedrons)
  const stemParts = [];
  const leafSpecs = [
    [0.0, 0.0, 0.0, 0.35],
    [0.14, 0.08, 0.45, 0.18],
    [-0.14, -0.07, -0.42, -0.22],
    [0.05, -0.15, 0.22, -0.45],
    [-0.08, 0.14, -0.28, 0.42]
  ];
  for (const [lx, lz, rx, rz] of leafSpecs) {
    const sg = new THREE.CylinderGeometry(0.022, 0.036, 0.56, 6);
    sg.rotateX(rx);
    sg.rotateZ(rz);
    sg.translate(lx, 0.25, lz);
    stemParts.push(sg);

    const leaf = new THREE.SphereGeometry(0.09, 8, 6);
    leaf.scale(0.62, 0.22, 1.45);
    leaf.rotateX(Math.PI * 0.28 + rx * 0.5);
    leaf.rotateZ(rz);
    leaf.translate(lx * 1.35, 0.14, lz * 1.35);
    stemParts.push(leaf);
  }
  const flowerStemGeo = mergeStaticGeometries(stemParts);
  for (const g of stemParts) g.dispose();
  const flowerStemMat = attachSnowAndWindowLight(
    new THREE.MeshStandardMaterial({ color: 0x2d6e1d, emissive: new THREE.Color(0x0c2408), emissiveIntensity: 0.2, roughness: 0.85 }),
    snowUniforms,
    { snowThreshold: 0.2, snowStrength: 0.82, includeWindowGlow: false, buryWithWinter: true }
  );

  const bloomParts = [];
  const bloomOffsets = [
    [0.0, 0.56, 0.0, 0.155],
    [0.21, 0.46, 0.11, 0.130],
    [-0.20, 0.44, -0.10, 0.135],
    [0.08, 0.42, -0.21, 0.125],
    [-0.12, 0.48, 0.20, 0.130],
    [0.14, 0.51, -0.06, 0.115]
  ];
  for (const [bx, by, bz, br] of bloomOffsets) {
    const rawBl = new THREE.SphereGeometry(br, 10, 7);
    const bp = rawBl.attributes.position;
    for (let k = 0; k < bp.count; k++) {
      const vx = bp.getX(k);
      const vy = bp.getY(k);
      const vz = bp.getZ(k);
      const ang = Math.atan2(vz, vx);
      const lobe = 1.0 + 0.16 * Math.cos(ang * 5.0);
      bp.setXYZ(k, vx * 1.18 * lobe, vy * 0.52, vz * 1.18 * lobe);
    }
    rawBl.deleteAttribute('uv');
    rawBl.deleteAttribute('normal');
    const smoothBl = mergeVertices(rawBl, 1e-4);
    rawBl.dispose();
    smoothBl.computeVertexNormals();
    smoothBl.translate(bx, by, bz);
    bloomParts.push(smoothBl);
  }
  const flowerBloomGeo = mergeStaticGeometries(bloomParts);
  for (const g of bloomParts) g.dispose();
  const flowerBloomMat = attachSnowAndWindowLight(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0x402408),
      emissiveIntensity: 0.36,
      roughness: 0.58,
      metalness: 0.02
    }),
    snowUniforms,
    { snowThreshold: 0.15, snowStrength: 0.88, includeWindowGlow: false, buryWithWinter: true }
  );

  // Alpine Village Cottages
  const housePlinthGeo = new THREE.BoxGeometry(5.25, 2.8, 4.65);
  housePlinthGeo.translate(0, -0.15, 0);
  const housePlinthMat = attachSnowAndWindowLight(
    new THREE.MeshStandardMaterial({ color: 0x8f7e6b, roughness: 0.9, metalness: 0.04 }),
    snowUniforms,
    { snowThreshold: 0.38, snowStrength: 0.88, windowLightScale: 0.8 }
  );

  const upperGableShape = new THREE.Shape();
  upperGableShape.moveTo(-2.4, 1.25);
  upperGableShape.lineTo(2.4, 1.25);
  upperGableShape.lineTo(2.4, 3.25);
  upperGableShape.lineTo(0.0, 5.15);
  upperGableShape.lineTo(-2.4, 3.25);
  upperGableShape.closePath();
  const houseUpperGeo = new THREE.ExtrudeGeometry(upperGableShape, { depth: 4.3, bevelEnabled: false });
  houseUpperGeo.translate(0, 0, -2.15);
  const houseUpperMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({ color: 0xead8b8, roughness: 0.82, metalness: 0.03 }),
    snowUniforms
  );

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
  const houseTimberMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({ color: 0x3b2214, roughness: 0.88, metalness: 0.04 }),
    snowUniforms
  );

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
  const houseRoofMat = attachSnowAndWindowLight(
    new THREE.MeshStandardMaterial({ color: 0x452b22, roughness: 0.84, metalness: 0.06 }),
    snowUniforms,
    { snowThreshold: 0.22, snowStrength: 1.0, windowLightScale: 0.35 }
  );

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
  const houseWinMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({
      color: 0xffd584,
      emissive: new THREE.Color(0xffba48),
      emissiveIntensity: 2.15,
      roughness: 0.25
    }),
    snowUniforms
  );

  // Wooden Post-and-Rail Fence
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
  const fenceMat = attachSnowAndWindowLight(
    new THREE.MeshStandardMaterial({ color: 0x6e4726, roughness: 0.9, metalness: 0.02 }),
    snowUniforms,
    { snowThreshold: 0.38, snowStrength: 0.86, windowLightScale: 0.95 }
  );

  // 5) Soaring Bird Silhouette Geometry (6 triangles, abs(x) drives wing flap)
  const birdPos = new Float32Array([
    // Left inner wing
    0.0, 0.0, -0.22,  -0.48, 0.04, 0.06,   0.0, 0.0, 0.26,
    // Left outer wing tip
    -0.48, 0.04, 0.06, -0.96, 0.02, 0.28, -0.24, 0.0, 0.20,
    // Right inner wing
    0.0, 0.0, -0.22,   0.0, 0.0, 0.26,     0.48, 0.04, 0.06,
    // Right outer wing tip
    0.48, 0.04, 0.06,  0.24, 0.0, 0.20,    0.96, 0.02, 0.28
  ]);
  const birdGeo = new THREE.BufferGeometry();
  birdGeo.setAttribute('position', new THREE.BufferAttribute(birdPos, 3));
  birdGeo.computeVertexNormals();

  const birdMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: windTimeUniform,
      uFogColor: { value: new THREE.Color(WORLD_CONFIG.fogColorHex) },
      uFogDensity: { value: WORLD_CONFIG.exteriorFogDensity },
      uTwilight: { value: 0.0 },
      uSunDir: snowUniforms.uSunDir,
      uWinter: snowUniforms.uWinter,
      uRiverY: snowUniforms.uRiverY
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aOrbitSeed;
      varying vec3 vWorldPos;
      varying float vFogDepth;

      void main() {
        vec3 p = position;
        float flap = sin(uTime * 5.2 + aOrbitSeed * 25.0) * 0.42;
        p.y += abs(p.x) * flap;

        vec4 localPos = vec4(p, 1.0);
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
        #endif
        // Slow peaceful circling drift around local flock center
        float orbitA = uTime * (0.14 + fract(aOrbitSeed * 3.1) * 0.08) + aOrbitSeed * 6.283;
        localPos.x += cos(orbitA) * 10.0;
        localPos.z += sin(orbitA) * 10.0;
        localPos.y += sin(uTime * 0.45 + aOrbitSeed * 12.0) * 1.4;

        vec4 wp = modelMatrix * localPos;
        vWorldPos = wp.xyz;
        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uTwilight;
      uniform vec3 uSunDir;
      uniform float uWinter;
      uniform float uRiverY;
      varying vec3 vWorldPos;
      varying float vFogDepth;

      ${AERIAL_FOG_GLSL}

      void main() {
        vec3 birdCol = mix(vec3(0.14, 0.09, 0.11), vec3(0.06, 0.07, 0.14), uTwilight);
        vec3 col = computeAerialFog(
          birdCol,
          vWorldPos,
          vFogDepth,
          uFogColor,
          uFogDensity,
          uSunDir,
          uTwilight,
          uWinter,
          uRiverY
        );
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  // 6) Evening Valley Fireflies ShaderMaterial (fades down in winter)
  const fireflyMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: windTimeUniform,
      uWinter: snowUniforms.uWinter,
      uTwilight: { value: 0.0 },
      uFogColor: { value: new THREE.Color(WORLD_CONFIG.fogColorHex) },
      uFogDensity: { value: WORLD_CONFIG.exteriorFogDensity }
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aSeed;
      varying float vPulse;
      varying float vFogDepth;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.72 + aSeed * 19.0) * 1.35;
        p.y += sin(uTime * 0.95 + aSeed * 31.0) * 0.55;
        p.z += cos(uTime * 0.64 + aSeed * 23.0) * 1.35;

        float blink = pow(sin(uTime * (2.1 + fract(aSeed * 7.3) * 1.8) + aSeed * 41.0) * 0.5 + 0.5, 2.2);
        vPulse = 0.28 + 0.72 * blink;

        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vFogDepth = -mvPos.z;
        gl_PointSize = clamp((135.0 / max(1.0, vFogDepth)) * (0.75 + aSeed * 0.65), 2.0, 9.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTwilight;
      uniform float uWinter;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying float vPulse;
      varying float vFogDepth;
      void main() {
        float seasonVis = 1.0 - smoothstep(0.10, 0.65, uWinter);
        if (seasonVis <= 0.01) discard;
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.04, d);
        float nightBoost = mix(0.20, 1.35, smoothstep(0.0, 0.85, uTwilight));
        vec3 col = vec3(1.18, 0.92, 0.36) * glow * vPulse * nightBoost * seasonVis;
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        float farFade = 1.0 - smoothstep(80.0, 128.0, vFogDepth);
        float alpha = glow * vPulse * nightBoost * seasonVis * (1.0 - clamp(fogFactor, 0.0, 0.92)) * farFade;
        gl_FragColor = vec4(col, alpha);
      }
    `
  });

  // 7) Canyon Waterfall GLSL ShaderMaterial
  const waterfallMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: windTimeUniform,
      uFogColor: { value: new THREE.Color(WORLD_CONFIG.fogColorHex) },
      uFogDensity: { value: WORLD_CONFIG.exteriorFogDensity },
      uTwilight: { value: 0.0 },
      uSunDir: snowUniforms.uSunDir,
      uWinter: snowUniforms.uWinter,
      uRiverY: snowUniforms.uRiverY
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uTwilight;
      uniform vec3 uSunDir;
      uniform float uWinter;
      uniform float uRiverY;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying float vFogDepth;

      ${AERIAL_FOG_GLSL}

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      void main() {
        float sideFade = sin(vUv.x * 3.14159265);
        float flow1 = noise(vec2(vUv.x * 9.0, vUv.y * 6.5 + uTime * 2.8));
        float flow2 = noise(vec2(vUv.x * 20.0 + 3.1, vUv.y * 13.0 + uTime * 4.2));
        float foam = smoothstep(0.28, 0.85, flow1 * 0.6 + flow2 * 0.4);
        float baseSpray = 1.0 - smoothstep(0.0, 0.28, vUv.y);

        vec3 waterCol = mix(vec3(0.42, 0.62, 0.72), vec3(0.24, 0.34, 0.56), uTwilight);
        vec3 foamCol  = mix(vec3(1.08, 0.94, 0.84), vec3(0.74, 0.82, 0.98), uTwilight);
        vec3 col = mix(waterCol, foamCol, clamp(foam * 0.8 + baseSpray * 0.7, 0.0, 1.0));

        col = computeAerialFog(
          col,
          vWorldPos,
          vFogDepth,
          uFogColor,
          uFogDensity,
          uSunDir,
          uTwilight,
          uWinter,
          uRiverY
        );
        float alpha = sideFade * (0.42 + foam * 0.45 + baseSpray * 0.35);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `
  });

  // 8) Telegraph Pole + Crossarm & Insulators (InstancedMesh) + Dark Catenary Wire Material
  const polePost = new THREE.CylinderGeometry(0.085, 0.13, 6.8, 6);
  polePost.translate(0, 2.8, 0);
  const poleArm = new THREE.BoxGeometry(1.26, 0.11, 0.11);
  poleArm.translate(0, 5.65, 0);
  const poleBraceL = new THREE.BoxGeometry(0.06, 0.58, 0.06);
  poleBraceL.rotateZ(-0.72);
  poleBraceL.translate(-0.22, 5.42, 0);
  const poleBraceR = new THREE.BoxGeometry(0.06, 0.58, 0.06);
  poleBraceR.rotateZ(0.72);
  poleBraceR.translate(0.22, 5.42, 0);
  const telePoleGeo = mergeStaticGeometries([polePost, poleArm, poleBraceL, poleBraceR]);
  polePost.dispose();
  poleArm.dispose();
  poleBraceL.dispose();
  poleBraceR.dispose();

  const insL = new THREE.CylinderGeometry(0.036, 0.045, 0.14, 6);
  insL.translate(-0.46, 5.76, 0);
  const insR = new THREE.CylinderGeometry(0.036, 0.045, 0.14, 6);
  insR.translate(0.46, 5.76, 0);
  const teleInsGeo = mergeStaticGeometries([insL, insR]);
  insL.dispose();
  insR.dispose();

  const telePoleMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({ color: 0x4f3522, roughness: 0.9, metalness: 0.02 }),
    snowUniforms
  );
  const teleInsMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({ color: 0xebe6da, roughness: 0.3, metalness: 0.1 }),
    snowUniforms
  );
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1a1514, transparent: true, opacity: 0.85 });

  // 9) Windmill & Pier/Rowboat Shared Materials + Smooth Curved Bell Roof Cupola (no ConeGeometry)
  const windmillStoneMat = stoneMat;
  const windmillWoodMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({ color: 0x5c3c28, roughness: 0.86, metalness: 0.04 }),
    snowUniforms
  );
  const windmillSailMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({ color: 0xf0e0c2, roughness: 0.82, side: THREE.DoubleSide }),
    snowUniforms
  );
  const boatWoodMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({ color: 0x4e2d1a, roughness: 0.82, metalness: 0.04 }),
    snowUniforms
  );
  const windmillCapGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(1.56, -1.15),
      new THREE.Vector2(1.42, -0.70),
      new THREE.Vector2(1.02, 0.05),
      new THREE.Vector2(0.46, 0.72),
      new THREE.Vector2(0.14, 1.10),
      new THREE.Vector2(0.0, 1.24)
    ],
    18
  );
  windmillCapGeo.computeVertexNormals();

  const lanternPostGeo = new THREE.CylinderGeometry(0.055, 0.09, 3.1, 6);
  lanternPostGeo.translate(0, 1.25, 0);
  const lanternPostMat = attachExteriorAerialFog(
    new THREE.MeshStandardMaterial({ color: 0x22201e, roughness: 0.6, metalness: 0.65 }),
    snowUniforms
  );
  const lanternBulbGeo = new THREE.SphereGeometry(0.18, 8, 8);
  lanternBulbGeo.translate(0, 2.85, 0);

  const sharedGeos = new Set([
    spandrelGeo,
    voussoirGeo,
    keystoneGeo,
    stationDeckGeo,
    tunnelDeckGeo,
    tieGeo,
    tunnelBarrelGeo,
    tunnelPortalGeo,
    boulderGeo,
    pineTrunkGeo,
    pineCanopyGeo,
    blossomTrunkGeo,
    blossomCanopyGeo,
    grassTuftGeo,
    flowerStemGeo,
    flowerBloomGeo,
    housePlinthGeo,
    houseUpperGeo,
    houseTimberGeo,
    houseRoofGeo,
    houseWinGeo,
    fenceGeo,
    birdGeo,
    telePoleGeo,
    teleInsGeo,
    windmillCapGeo,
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
    boulderMat,
    rockMat,
    waterMat,
    lanternGlowMat,
    pineTrunkMat,
    pineCanopyMat,
    blossomTrunkMat,
    blossomCanopyMat,
    grassMat,
    petalMat,
    birdMat,
    fireflyMat,
    waterfallMat,
    telePoleMat,
    teleInsMat,
    wireMat,
    windmillStoneMat,
    windmillWoodMat,
    windmillSailMat,
    boatWoodMat,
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

  const sharedTextures = new Set([stoneTex.map, stoneTex.normalMap, stoneTex.roughnessMap]);

  return {
    windTimeUniform,
    snowUniforms,
    stoneMat,
    stoneTrimMat,
    darkTunnelMat,
    ballastMat,
    sleeperMat,
    steelRailMat,
    boulderGeo,
    boulderMat,
    rockMat,
    waterMat,
    lanternGlowMat,
    mahoganyMat: baseMaterials.mahogany,
    brassMat: baseMaterials.brass,
    spandrelGeo,
    voussoirGeo,
    keystoneGeo,
    stationDeckGeo,
    tunnelDeckGeo,
    tieGeo,
    ballastProfile,
    leftRailProfile,
    rightRailProfile,
    corniceProfile,
    makeParapetProfile,
    makeCopingProfile,
    tunnelBarrelGeo,
    tunnelPortalGeo,
    tunnelLen,
    pineTrunkGeo,
    pineTrunkMat,
    pineCanopyGeo,
    pineCanopyMat,
    blossomTrunkGeo,
    blossomTrunkMat,
    blossomCanopyGeo,
    blossomCanopyMat,
    grassTuftGeo,
    grassMat,
    petalMat,
    birdGeo,
    birdMat,
    fireflyMat,
    waterfallMat,
    telePoleGeo,
    teleInsGeo,
    telePoleMat,
    teleInsMat,
    wireMat,
    windmillStoneMat,
    windmillWoodMat,
    windmillSailMat,
    windmillCapGeo,
    boatWoodMat,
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
 * Computes tight bounding box + padded bounding sphere on an InstancedMesh and enables frustum culling.
 */
function finalizeInstancedBounds(inst, padRadius = 3.0, overrideCenter = null, minRadius = 0.0) {
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingBox();
  inst.computeBoundingSphere();
  if (inst.boundingSphere) {
    if (overrideCenter) inst.boundingSphere.center.copy(overrideCenter);
    inst.boundingSphere.radius = Math.max(inst.boundingSphere.radius, minRadius) + padRadius;
  }
  inst.frustumCulled = true;
  return inst;
}

/**
 * Populates curved-track-aligned InstancedMesh props, forests, grass, wildflowers, fences & town cottages.
 */
function populateBiomeProps(chunkIndex, biome, arch, zCenter, stTrackZ, assets, group) {
  const dummy = new THREE.Object3D();
  const nTmp = new THREE.Vector3();
  const colorTmp = new THREE.Color();

  const bwCenter = getBiomeWeights(zCenter);
  const valleyTownWeight = bwCenter[1] + bwCenter[2];

  const isTrackOrRiverClear = (x, trackZ, minAbsDx, minRiverDist) => {
    const tx = getTrackCenterX(trackZ);
    const dx = x - tx;
    if (Math.abs(dx) < minAbsDx) return false;
    const dRiv = Math.abs(x - getEndlessRiverX(trackZ));
    if (dRiv < minRiverDist) return false;
    if (arch === 'station' && Math.abs(trackZ - stTrackZ) < 29.0 && dx > -5.0 && dx < 22.0) return false;
    if (arch === 'tunnel' && Math.abs(trackZ - zCenter) < 42.0 && Math.abs(dx) < 13.0) return false;
    return true;
  };

  // --- 1. Alpine Village Cottages, Curved Trackside Fences & Warm Street Lanterns ---
  const placedHouses = [];
  const fenceTransforms = [];
  const microDetailMeshes = [];

  if (biome === 'town' || isGroundBiome(biome)) {
    for (let f = 0; f < 50; f++) {
      const localZ = 62.0 - f * 2.54;
      const trackZ = zCenter + localZ;
      const tx = getTrackCenterX(trackZ);
      const yaw = getTrackYaw(trackZ);
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);

      const fenceOffsets = biome === 'town' ? [4.25, 10.4] : [4.35];
      for (const side of [-1, 1]) {
        if (biome === 'plains' && side === 1 && f % 3 !== 0) continue; // Keep plains horizon airy
        for (const fOff of fenceOffsets) {
          const lx = side * fOff;
          const fx = tx + cy * lx;
          const fz = localZ - sy * lx;
          const fTrackZ = zCenter + fz;
          if (!isTrackOrRiverClear(fx, fTrackZ, 3.85, 19.6)) continue;

          const fy = getEndlessCanyonElevation(fx, fTrackZ);
          if (fy > WORLD_CONFIG.riverY + 2.5 && fy > -4.8 && fy < 5.5) {
            getCanyonAnalyticalNormal(fx, fTrackZ, nTmp);
            if (nTmp.y > 0.54) {
              dummy.position.set(fx, fy - 0.16, fz);
              dummy.rotation.set(0, yaw, 0);
              dummy.scale.setScalar(1.0);
              dummy.updateMatrix();
              fenceTransforms.push(dummy.matrix.clone());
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
      const localZ = (hash2(chunkIndex * 23 + i, 7.9) - 0.5) * 112.0;
      const trackZ = zCenter + localZ;
      const hx = getTrackCenterX(trackZ) + side * (12.8 + hash2(chunkIndex * 19 + i, 3.1) * 26.0);

      if (!isTrackOrRiverClear(hx, trackZ, 11.8, 20.5)) continue;

      const hy = getEndlessCanyonElevation(hx, trackZ);
      if (hy < WORLD_CONFIG.riverY + 4.5 || hy > 14.0) continue;

      getCanyonAnalyticalNormal(hx, trackZ, nTmp);
      if (nTmp.y < 0.62) continue;

      let overlaps = false;
      for (const ph of placedHouses) {
        const ddx = hx - ph.x;
        const ddz = localZ - ph.z;
        if (ddx * ddx + ddz * ddz < 105.0) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      placedHouses.push({ x: hx, z: localZ });
      const trackYaw = getTrackYaw(trackZ);
      const yaw = trackYaw + (side > 0 ? Math.PI : 0) + (hash2(i, chunkIndex * 11) - 0.5) * 0.45;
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
      finalizeInstancedBounds(plinthInst, 2.0);
      finalizeInstancedBounds(upperInst, 2.0);
      finalizeInstancedBounds(timberInst, 2.0);
      finalizeInstancedBounds(roofInst, 2.0);
      finalizeInstancedBounds(winInst, 2.0);
      group.add(plinthInst, upperInst, timberInst, roofInst, winInst);
    }

    if (lanternTransforms.length > 0) {
      const postInst = new THREE.InstancedMesh(assets.lanternPostGeo, assets.lanternPostMat, lanternTransforms.length);
      const bulbInst = new THREE.InstancedMesh(assets.lanternBulbGeo, assets.lanternGlowMat, lanternTransforms.length);
      for (let i = 0; i < lanternTransforms.length; i++) {
        postInst.setMatrixAt(i, lanternTransforms[i]);
        bulbInst.setMatrixAt(i, lanternTransforms[i]);
      }
      finalizeInstancedBounds(postInst, 1.5);
      finalizeInstancedBounds(bulbInst, 1.5);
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
    finalizeInstancedBounds(fenceInst, 1.5);
    group.add(fenceInst);
    microDetailMeshes.push(fenceInst);
  }

  // --- 2A. Organic Clustered Alpine Pines (clear of +X camera corridor dx in [-0.5..+32.5]) ---
  const targetPines =
    biome === 'woodland'
      ? 215
      : biome === 'plateau'
        ? 105
        : biome === 'riverside'
          ? 70
          : biome === 'plains'
            ? 18
            : biome === 'town'
              ? 95
              : valleyTownWeight > 0.15
                ? 48
                : 24;
  const pineSamples = [];
  const pineColorLow = new THREE.Color(0x214d24);
  const pineColorHigh = new THREE.Color(0x366d2e);
  const maxAttempts = targetPines * 5;
  for (let i = 0; i < maxAttempts && pineSamples.length < targetPines; i++) {
    const isEastRidge = hash2(chunkIndex * 41 + i, 1.3) > 0.68;
    const localZ = (hash2(chunkIndex * 29, i * 2.1) - 0.5) * 120.0;
    const trackZ = zCenter + localZ;
    const tx = getTrackCenterX(trackZ);
    const minDistNeg = biome === 'plains' ? 38.0 : 6.2;
    const minDistPos = biome === 'plains' ? 48.0 : 33.0;
    const dx = isEastRidge
      ? minDistPos + hash2(i * 1.7, chunkIndex * 13) * 62.0
      : -(minDistNeg + Math.pow(hash2(i * 1.7, chunkIndex * 13), 0.85) * 82.0);
    const px = tx + dx;

    if (dx >= -0.5 && dx < 32.5) continue;
    if (!isTrackOrRiverClear(px, trackZ, 5.4, 20.5)) continue;

    const bw = getBiomeWeights(trackZ);
    const forestSuitability = bw[1] + bw[2] * 0.75;
    if (forestSuitability < 0.2 && hash2(i * 4.3, chunkIndex) > 0.16) continue;

    let nearHouse = false;
    for (const ph of placedHouses) {
      const ddx = px - ph.x;
      const ddz = localZ - ph.z;
      if (ddx * ddx + ddz * ddz < 42.0) {
        nearHouse = true;
        break;
      }
    }
    if (nearHouse) continue;

    const py = getEndlessCanyonElevation(px, trackZ);
    if (py <= WORLD_CONFIG.riverY + 2.5 || py > 34.0) continue;

    getCanyonAnalyticalNormal(px, trackZ, nTmp);
    if (nTmp.y < 0.56) continue;

    const scale = 0.78 + hash2(i * 3.1, chunkIndex * 7.7) * 0.84;
    const yaw = hash2(chunkIndex * 9.3, i * 5.7) * Math.PI * 2.0;

    dummy.position.set(px, py - 0.22, localZ);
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
    finalizeInstancedBounds(trunkInst, 4.5);
    finalizeInstancedBounds(canopyInst, 4.5);
    group.add(trunkInst, canopyInst);
  }

  // --- 2B. Blooming Valley & Woodland Blossom Trees (clear of +X camera corridor dx in [-0.5..+32.5]) ---
  const targetBlossoms =
    biome === 'plateau'
      ? 68
      : biome === 'woodland'
        ? 58
        : biome === 'riverside'
          ? 44
          : biome === 'town'
            ? 46
            : biome === 'plains'
              ? 8
              : valleyTownWeight > 0.25
                ? 20
                : 0;
  if (targetBlossoms > 0) {
    const blossomPalette = [
      new THREE.Color(0xf6a5b8),
      new THREE.Color(0xf6a5b8),
      new THREE.Color(0xfff0de),
      new THREE.Color(0x4c8f38)
    ];
    const blossomSamples = [];
    const maxBlossomTries = targetBlossoms * 5;
    for (let i = 0; i < maxBlossomTries && blossomSamples.length < targetBlossoms; i++) {
      const isEastRidge = hash2(chunkIndex * 71 + i, 5.2) > 0.72;
      const localZ = (hash2(chunkIndex * 37, i * 3.3) - 0.5) * 118.0;
      const trackZ = zCenter + localZ;
      const minBPos = biome === 'plains' ? 46.0 : 33.2;
      const minBNeg = biome === 'plains' ? 40.0 : 6.4;
      const dx = isEastRidge
        ? minBPos + hash2(i * 2.9, chunkIndex * 19) * 38.0
        : -(minBNeg + Math.pow(hash2(i * 2.9, chunkIndex * 19), 0.92) * 52.0);
      const bx = getTrackCenterX(trackZ) + dx;

      if (dx >= -0.5 && dx < 32.5) continue;
      if (!isTrackOrRiverClear(bx, trackZ, 5.8, 20.5)) continue;

      const bw = getBiomeWeights(trackZ);
      if (bw[1] + bw[2] * 0.85 < 0.24) continue;

      let nearHouse = false;
      for (const ph of placedHouses) {
        const ddx = bx - ph.x;
        const ddz = localZ - ph.z;
        if (ddx * ddx + ddz * ddz < 36.0) {
          nearHouse = true;
          break;
        }
      }
      if (nearHouse) continue;

      const by = getEndlessCanyonElevation(bx, trackZ);
      if (by <= WORLD_CONFIG.riverY + 2.5 || by > 24.0) continue;

      getCanyonAnalyticalNormal(bx, trackZ, nTmp);
      if (nTmp.y < 0.58) continue;

      const scale = 0.82 + hash2(i * 4.7, chunkIndex * 9.1) * 0.62;
      const yaw = hash2(chunkIndex * 13.7, i * 6.1) * Math.PI * 2.0;

      dummy.position.set(bx, by - 0.18, localZ);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();

      const cIdx = Math.floor(hash2(i * 8.3, chunkIndex + 11) * blossomPalette.length);
      blossomSamples.push({ matrix: dummy.matrix.clone(), color: blossomPalette[cIdx % blossomPalette.length] });
    }

    if (blossomSamples.length > 0) {
      const bTrunkInst = new THREE.InstancedMesh(assets.blossomTrunkGeo, assets.blossomTrunkMat, blossomSamples.length);
      const bCanopyInst = new THREE.InstancedMesh(assets.blossomCanopyGeo, assets.blossomCanopyMat, blossomSamples.length);
      bTrunkInst.castShadow = true;
      bCanopyInst.castShadow = true;
      bCanopyInst.receiveShadow = true;

      for (let i = 0; i < blossomSamples.length; i++) {
        bTrunkInst.setMatrixAt(i, blossomSamples[i].matrix);
        bCanopyInst.setMatrixAt(i, blossomSamples[i].matrix);
        bCanopyInst.setColorAt(i, blossomSamples[i].color);
      }
      finalizeInstancedBounds(bTrunkInst, 4.5);
      finalizeInstancedBounds(bCanopyInst, 4.5);
      group.add(bTrunkInst, bCanopyInst);
    }
  }

  // --- 2C. Sculpted Smooth-Welded Boulders & Outcrops (InstancedMesh) ---
  const targetBoulders = biome === 'canyon' ? 32 : biome === 'riverside' ? 36 : biome === 'woodland' ? 28 : 14;
  const boulderMatrices = [];
  for (let i = 0; i < targetBoulders * 3 && boulderMatrices.length < targetBoulders; i++) {
    const side = hash2(i * 3.7, chunkIndex * 29) > 0.5 ? 1 : -1;
    const localZ = (hash2(chunkIndex * 19, i * 4.3) - 0.5) * 120.0;
    const trackZ = zCenter + localZ;
    const tx = getTrackCenterX(trackZ);
    const dx = side * (6.2 + hash2(i * 5.1, chunkIndex * 11) * 62.0);
    if (dx >= -0.5 && dx < 32.0) continue;
    const bx = tx + dx;
    if (!isTrackOrRiverClear(bx, trackZ, 5.2, 16.5)) continue;
    const by = getEndlessCanyonElevation(bx, trackZ);
    if (by <= WORLD_CONFIG.riverY + 0.6 || by > 24.0) continue;
    getCanyonAnalyticalNormal(bx, trackZ, nTmp);
    if (nTmp.y < 0.45) continue;

    const sx = 0.65 + hash2(i * 2.1, chunkIndex) * 1.45;
    const sy = 0.45 + hash2(chunkIndex, i * 3.9) * 0.95;
    const sz = 0.65 + hash2(i * 6.7, chunkIndex) * 1.35;
    dummy.position.set(bx, by - sy * 0.35, localZ);
    dummy.rotation.set((hash2(i, 7.1) - 0.5) * 0.25, hash2(i, 13.7) * Math.PI * 2.0, (hash2(i, 21.3) - 0.5) * 0.25);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    boulderMatrices.push(dummy.matrix.clone());
  }
  if (boulderMatrices.length > 0) {
    const boulderInst = new THREE.InstancedMesh(assets.boulderGeo, assets.boulderMat, boulderMatrices.length);
    boulderInst.castShadow = true;
    boulderInst.receiveShadow = true;
    for (let i = 0; i < boulderMatrices.length; i++) boulderInst.setMatrixAt(i, boulderMatrices[i]);
    finalizeInstancedBounds(boulderInst, 2.0);
    group.add(boulderInst);
  }

  // --- 3A. Wind-Swaying GLSL Meadow Grass Tufts ---
  const targetGrass =
    biome === 'plateau'
      ? 1450
      : biome === 'plains'
        ? 1150
        : biome === 'riverside'
          ? 960
          : biome === 'woodland'
            ? 740
            : biome === 'town'
              ? 520
              : valleyTownWeight > 0.25
                ? 240
                : 0;
  if (targetGrass > 0) {
    const grassSamples = [];
    const maxGrassTries = targetGrass * 3;
    const maxSpread = biome === 'plains' ? 76.0 : 54.0;
    for (let i = 0; i < maxGrassTries && grassSamples.length < targetGrass; i++) {
      const side = hash2(i * 2.1, chunkIndex * 43) > 0.5 ? 1 : -1;
      const localZ = (hash2(i * 3.9, chunkIndex * 61) - 0.5) * 124.0;
      const trackZ = zCenter + localZ;
      const gx = getTrackCenterX(trackZ) + side * (3.9 + Math.pow(hash2(chunkIndex * 23, i * 1.9), 1.05) * maxSpread);

      if (!isTrackOrRiverClear(gx, trackZ, 3.85, 19.6)) continue;

      const bw = getBiomeWeights(trackZ);
      if (bw[1] + bw[2] * 0.8 < 0.22) continue;

      const gy = getEndlessCanyonElevation(gx, trackZ);
      if (gy <= WORLD_CONFIG.riverY + 2.2 || gy > 22.0) continue;

      getCanyonAnalyticalNormal(gx, trackZ, nTmp);
      if (nTmp.y < 0.56) continue;

      const scaleY = 0.72 + hash2(i * 5.3, chunkIndex) * 0.78;
      const scaleXZ = 0.85 + hash2(chunkIndex, i * 6.7) * 0.65;
      const yaw = hash2(chunkIndex, i * 4.1) * Math.PI * 2.0;

      dummy.position.set(gx, gy - 0.04, localZ);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(scaleXZ, scaleY, scaleXZ);
      dummy.updateMatrix();

      const shade = 0.82 + hash2(i * 2.7, chunkIndex + 3) * 0.36;
      if (biome === 'plains') {
        colorTmp.setRGB(shade * 1.16, shade * 1.04, shade * 0.72);
      } else {
        colorTmp.setRGB(shade, shade * 1.04, shade * 0.9);
      }
      grassSamples.push({ matrix: dummy.matrix.clone(), color: colorTmp.clone() });
    }

    if (grassSamples.length > 0) {
      const grassInst = new THREE.InstancedMesh(assets.grassTuftGeo, assets.grassMat, grassSamples.length);
      grassInst.castShadow = false;
      grassInst.receiveShadow = false;
      for (let i = 0; i < grassSamples.length; i++) {
        grassInst.setMatrixAt(i, grassSamples[i].matrix);
        grassInst.setColorAt(i, grassSamples[i].color);
      }
      finalizeInstancedBounds(grassInst, 3.5);
      group.add(grassInst);
      microDetailMeshes.push(grassInst);
    }
  }

  // --- 3B. Delicate Wildflowers (~0.65x scale nestled in swaying grass) ---
  const targetFlowers =
    biome === 'plateau'
      ? 1020
      : biome === 'riverside'
        ? 440
        : biome === 'plains'
          ? 240
          : biome === 'woodland'
            ? 200
            : biome === 'town'
              ? 320
              : valleyTownWeight > 0.22
                ? 180
                : 0;
  if (targetFlowers > 0) {
    const flowerPalette = [
      new THREE.Color(0xffad14),
      new THREE.Color(0xf23824),
      new THREE.Color(0xa466ff),
      new THREE.Color(0xfff6d8),
      new THREE.Color(0xf6a5b8)
    ];

    const flowerSamples = [];
    const maxFlowerTries = targetFlowers * 3;
    for (let i = 0; i < maxFlowerTries && flowerSamples.length < targetFlowers; i++) {
      const side = hash2(i * 1.9, chunkIndex * 31) > 0.5 ? 1 : -1;
      const localZ = (hash2(i * 4.7, chunkIndex * 53) - 0.5) * 122.0;
      const trackZ = zCenter + localZ;
      const fx = getTrackCenterX(trackZ) + side * (4.3 + Math.pow(hash2(chunkIndex * 17, i * 2.3), 1.15) * 46.0);

      if (!isTrackOrRiverClear(fx, trackZ, 4.1, 20.5)) continue;

      const bw = getBiomeWeights(trackZ);
      if (bw[1] + bw[2] * 0.7 < 0.24) continue;

      const patch = perlin2D(fx * 0.14 + 5.2, trackZ * 0.14 + 9.4);
      if (patch < 0.39) continue;

      const fy = getEndlessCanyonElevation(fx, trackZ);
      if (fy <= WORLD_CONFIG.riverY + 2.5 || fy > 18.0) continue;

      getCanyonAnalyticalNormal(fx, trackZ, nTmp);
      if (nTmp.y < 0.62) continue;

      const scale = (0.52 + hash2(i * 7.1, chunkIndex) * 0.44) * 0.65;
      const yaw = hash2(chunkIndex, i * 8.9) * Math.PI * 2.0;

      dummy.position.set(fx, fy - 0.04, localZ);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();

      const pIdx = Math.floor(hash2(Math.floor(fx * 0.28), Math.floor(trackZ * 0.28) + chunkIndex) * flowerPalette.length);
      flowerSamples.push({ matrix: dummy.matrix.clone(), color: flowerPalette[pIdx % flowerPalette.length] });
    }

    if (flowerSamples.length > 0) {
      const stemInst = new THREE.InstancedMesh(assets.flowerStemGeo, assets.flowerStemMat, flowerSamples.length);
      const bloomInst = new THREE.InstancedMesh(assets.flowerBloomGeo, assets.flowerBloomMat, flowerSamples.length);
      for (let i = 0; i < flowerSamples.length; i++) {
        stemInst.setMatrixAt(i, flowerSamples[i].matrix);
        bloomInst.setMatrixAt(i, flowerSamples[i].matrix);
        bloomInst.setColorAt(i, flowerSamples[i].color);
      }
      finalizeInstancedBounds(stemInst, 2.0);
      finalizeInstancedBounds(bloomInst, 2.0);
      group.add(stemInst, bloomInst);
      microDetailMeshes.push(stemInst, bloomInst);
    }
  }

  // --- 3C. Drifting Valley Blossom Petals ---
  if (biome === 'plateau' || biome === 'riverside' || biome === 'woodland' || biome === 'town') {
    const petalCount = biome === 'plateau' ? 240 : biome === 'town' ? 140 : 120;
    const pPos = new Float32Array(petalCount * 3);
    const pSeed = new Float32Array(petalCount);
    const pCol = new Float32Array(petalCount * 3);
    const cPink = new THREE.Color(0xf6a5b8);
    const cIvory = new THREE.Color(0xfff0de);
    const cGold = new THREE.Color(0xffd088);

    for (let i = 0; i < petalCount; i++) {
      const side = hash2(i * 3.1, chunkIndex * 17) > 0.5 ? 1 : -1;
      const pz = (hash2(i * 4.3, chunkIndex * 29) - 0.5) * 116.0;
      const px = getTrackCenterX(zCenter + pz) + side * (4.5 + hash2(chunkIndex * 11, i * 2.7) * 34.0);
      const groundY = Math.max(WORLD_CONFIG.riverY + 4.0, getEndlessCanyonElevation(px, zCenter + pz));
      const py = groundY + 1.5 + hash2(i * 6.1, chunkIndex) * 7.5;

      pPos[i * 3] = px;
      pPos[i * 3 + 1] = py;
      pPos[i * 3 + 2] = pz;
      pSeed[i] = hash2(i * 9.7, chunkIndex + 7);

      const pick = pSeed[i];
      const chosen = pick < 0.58 ? cPink : pick < 0.85 ? cIvory : cGold;
      pCol[i * 3] = chosen.r;
      pCol[i * 3 + 1] = chosen.g;
      pCol[i * 3 + 2] = chosen.b;
    }

    const petalGeo = new THREE.BufferGeometry();
    petalGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    petalGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeed, 1));
    petalGeo.setAttribute('aColor', new THREE.BufferAttribute(pCol, 3));
    petalGeo.computeBoundingBox();
    petalGeo.computeBoundingSphere();
    if (petalGeo.boundingSphere) petalGeo.boundingSphere.radius += 10.0;
    const petalPoints = new THREE.Points(petalGeo, assets.petalMat);
    petalPoints.frustumCulled = true;
    group.add(petalPoints);
    microDetailMeshes.push(petalPoints);
  }

  // --- 4. Roadside Wooden Telegraph Poles & Sagging Catenary Wires (-X shoulder, 30m pitch, skip tunnels) ---
  const polePitch = 30.0;
  const kMin = Math.ceil((zCenter - CHUNK_LENGTH * 0.5) / -polePitch);
  const kMax = Math.floor((zCenter + CHUNK_LENGTH * 0.5 - 0.001) / -polePitch);
  // Note: trackZ = -k * polePitch goes more negative as k increases
  const kStart = Math.min(kMin, kMax);
  const kEnd = Math.max(kMin, kMax);

  const getPoleTransformAtIndex = (k) => {
    const pTrackZ = -k * polePitch;
    const pChunk = Math.floor((64.0 - pTrackZ) / CHUNK_LENGTH);
    if (getChunkArchetype(pChunk) === 'tunnel') return null;
    const isGround = getChunkArchetype(pChunk) === 'embankment';
    const tx = getTrackCenterX(pTrackZ);
    const yaw = getTrackYaw(pTrackZ);
    const offsetX = isGround ? -3.35 : -2.86;
    const px = tx + Math.cos(yaw) * offsetX;
    const pzGlobal = pTrackZ - Math.sin(yaw) * offsetX;
    const pzLocal = pzGlobal - zCenter;
    let py = WORLD_CONFIG.viaductDeckY + 0.55;
    if (isGround) {
      py = Math.max(-2.8, getEndlessCanyonElevation(px, pTrackZ) - 0.15);
    }
    return { x: px, y: py, z: pzLocal, yaw, trackZ: pTrackZ };
  };

  const poleMatrices = [];
  const wirePoints = [];
  for (let k = kStart; k <= kEnd; k++) {
    const pA = getPoleTransformAtIndex(k);
    if (!pA) continue;
    dummy.position.set(pA.x, pA.y, pA.z);
    dummy.rotation.set(0, pA.yaw, 0);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();
    poleMatrices.push(dummy.matrix.clone());

    const pB = getPoleTransformAtIndex(k + 1);
    if (pB) {
      const ca = Math.cos(pA.yaw);
      const sa = Math.sin(pA.yaw);
      const cb = Math.cos(pB.yaw);
      const sb = Math.sin(pB.yaw);
      for (const insX of [-0.46, 0.46]) {
        const ax = pA.x + ca * insX;
        const ay = pA.y + 5.76;
        const az = pA.z - sa * insX;
        const bx = pB.x + cb * insX;
        const by = pB.y + 5.76;
        const bz = pB.z - sb * insX;
        const segs = 8;
        for (let s = 0; s < segs; s++) {
          const t0 = s / segs;
          const t1 = (s + 1) / segs;
          const sag0 = 4.0 * t0 * (1.0 - t0) * 0.65;
          const sag1 = 4.0 * t1 * (1.0 - t1) * 0.65;
          wirePoints.push(
            ax + (bx - ax) * t0,
            ay + (by - ay) * t0 - sag0,
            az + (bz - az) * t0,
            ax + (bx - ax) * t1,
            ay + (by - ay) * t1 - sag1,
            az + (bz - az) * t1
          );
        }
      }
    }
  }

  if (poleMatrices.length > 0) {
    const poleInst = new THREE.InstancedMesh(assets.telePoleGeo, assets.telePoleMat, poleMatrices.length);
    const insInst = new THREE.InstancedMesh(assets.teleInsGeo, assets.teleInsMat, poleMatrices.length);
    poleInst.castShadow = true;
    for (let i = 0; i < poleMatrices.length; i++) {
      poleInst.setMatrixAt(i, poleMatrices[i]);
      insInst.setMatrixAt(i, poleMatrices[i]);
    }
    finalizeInstancedBounds(poleInst, 2.0);
    finalizeInstancedBounds(insInst, 2.0);
    group.add(poleInst, insInst);
  }
  if (wirePoints.length > 0) {
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePoints, 3));
    wireGeo.computeBoundingBox();
    wireGeo.computeBoundingSphere();
    const wireSeg = new THREE.LineSegments(wireGeo, assets.wireMat);
    wireSeg.frustumCulled = true;
    group.add(wireSeg);
  }

  // --- 5. Soaring Bird Flocks (InstancedMesh with GLSL Wing Flapping) ---
  if (biome === 'canyon' || isGroundBiome(biome) || biome === 'town') {
    const birdCount = biome === 'plains' || biome === 'plateau' ? 24 : 18;
    const flockGeo = assets.birdGeo.clone();
    const orbitSeeds = new Float32Array(birdCount);
    const birdInst = new THREE.InstancedMesh(flockGeo, assets.birdMat, birdCount);
    const flockCenterX = getTrackCenterX(zCenter) - 18.0 + (hash2(chunkIndex, 5.5) - 0.5) * 32.0;
    const flockCenterZ = (hash2(chunkIndex, 9.9) - 0.5) * 44.0;
    const flockBaseY = 21.0 + hash2(chunkIndex, 14.2) * 18.0;

    for (let b = 0; b < birdCount; b++) {
      const spreadA = hash2(b * 3.3, chunkIndex) * Math.PI * 2.0;
      const spreadR = 5.0 + hash2(chunkIndex, b * 4.7) * 28.0;
      const bx = flockCenterX + Math.cos(spreadA) * spreadR;
      const bz = flockCenterZ + Math.sin(spreadA) * spreadR;
      const by = flockBaseY + (hash2(b, chunkIndex + 8) - 0.5) * 7.5;
      const bScale = 0.72 + hash2(b * 2.1, chunkIndex) * 0.58;

      dummy.position.set(bx, by, bz);
      dummy.rotation.set(0, spreadA + Math.PI * 0.5, 0);
      dummy.scale.setScalar(bScale);
      dummy.updateMatrix();
      birdInst.setMatrixAt(b, dummy.matrix);
      orbitSeeds[b] = hash2(b * 7.7, chunkIndex + 19);
    }
    flockGeo.setAttribute('aOrbitSeed', new THREE.InstancedBufferAttribute(orbitSeeds, 1));
    finalizeInstancedBounds(
      birdInst,
      22.0,
      new THREE.Vector3(flockCenterX, flockBaseY, flockCenterZ),
      33.0
    );
    group.add(birdInst);
  }

  // --- 6. Evening Valley Fireflies ---
  if (isGroundBiome(biome) || biome === 'town') {
    const fireflyCount = biome === 'plateau' || biome === 'riverside' ? 210 : 120;
    const fPos = new Float32Array(fireflyCount * 3);
    const fSeed = new Float32Array(fireflyCount);
    for (let i = 0; i < fireflyCount; i++) {
      const side = hash2(i * 2.3, chunkIndex * 47) > 0.45 ? 1 : -1;
      const lz = (hash2(i * 5.9, chunkIndex * 13) - 0.5) * 118.0;
      const fx = getTrackCenterX(zCenter + lz) + side * (4.2 + hash2(chunkIndex * 7, i * 3.1) * 34.0);
      const fy = Math.max(WORLD_CONFIG.riverY + 2.5, getEndlessCanyonElevation(fx, zCenter + lz)) + 0.45 + hash2(i, chunkIndex * 3) * 3.2;
      fPos[i * 3] = fx;
      fPos[i * 3 + 1] = fy;
      fPos[i * 3 + 2] = lz;
      fSeed[i] = hash2(i * 11.3, chunkIndex + 29);
    }
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    fGeo.setAttribute('aSeed', new THREE.BufferAttribute(fSeed, 1));
    fGeo.computeBoundingBox();
    fGeo.computeBoundingSphere();
    if (fGeo.boundingSphere) fGeo.boundingSphere.radius += 4.0;
    const fPoints = new THREE.Points(fGeo, assets.fireflyMat);
    fPoints.frustumCulled = true;
    group.add(fPoints);
    microDetailMeshes.push(fPoints);
  }

  // --- 7. Unique Seeded Landmarks (Waterfall, Turning Windmills, Lakeside Pier & Bobbing Rowboat) ---
  const animatedLandmarks = [];

  // 7A) Canyon Waterfall (draped tightly down actual -X canyon cliff face into river pool)
  if (biome === 'canyon' && (chunkIndex === 0 || (chunkIndex > 0 && hash2(chunkIndex, 31.4) < 0.62))) {
    const wfLocalZ = chunkIndex === 0 ? -18.0 : (hash2(chunkIndex, 17.8) - 0.5) * 64.0;
    const wfTrackZ = zCenter + wfLocalZ;
    const xRiv = getEndlessRiverX(wfTrackZ);
    const bankX = xRiv - 13.5;
    let topX = xRiv - 52.0;
    for (let sx = xRiv - 28.0; sx >= xRiv - 76.0; sx -= 4.0) {
      if (getEndlessCanyonElevation(sx, wfTrackZ) >= 12.0) {
        topX = sx;
        break;
      }
    }

    const wfW = 8.4;
    const segU = 10;
    const segV = 18;
    const wPos = [];
    const wUv = [];
    const wIdx = [];
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV; // 0 = river pool, 1 = upper cliff lip
      const xBase = bankX + (topX - bankX) * v;
      const cliffY = getEndlessCanyonElevation(xBase, wfTrackZ);
      const yBase = iv === 0 ? WORLD_CONFIG.riverY - 0.5 : Math.max(WORLD_CONFIG.riverY, cliffY + 0.9);
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const zOff = (u - 0.5) * wfW;
        const bulge = Math.sin(u * Math.PI) * 1.5;
        wPos.push(xBase + bulge, yBase, wfLocalZ + zOff);
        wUv.push(u, v);
      }
    }
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * (segU + 1) + iu;
        const b = a + 1;
        const c = a + (segU + 1);
        const d = c + 1;
        wIdx.push(a, b, c, b, d, c);
      }
    }
    const wfGeo = new THREE.BufferGeometry();
    wfGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
    wfGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
    wfGeo.setIndex(wIdx);
    wfGeo.computeVertexNormals();
    wfGeo.computeBoundingBox();
    wfGeo.computeBoundingSphere();
    const wfMesh = new THREE.Mesh(wfGeo, assets.waterfallMat);
    wfMesh.frustumCulled = true;
    group.add(wfMesh);

    // Frothy splash spray ring at waterfall plunge pool
    const sprayGeo = new THREE.CylinderGeometry(5.2, 6.8, 2.8, 16, 1, true);
    const sprayMesh = new THREE.Mesh(sprayGeo, assets.waterfallMat);
    sprayMesh.position.set(bankX + 1.8, WORLD_CONFIG.riverY + 1.0, wfLocalZ);
    group.add(sprayMesh);
  }

  // 7B) Turning Alpine Wooden Windmill (on Chunk 4 plateau / meadows)
  if ((biome === 'plateau' || biome === 'riverside') && (chunkIndex === 4 || hash2(chunkIndex, 57.2) < 0.45)) {
    const wmLocalZ = chunkIndex === 4 ? -14.0 : (hash2(chunkIndex, 41.2) - 0.5) * 68.0;
    const wmTrackZ = zCenter + wmLocalZ;
    const txWm = getTrackCenterX(wmTrackZ);
    const xRivWm = getEndlessRiverX(wmTrackZ);
    let finalWmX = null;
    let wmY = -999;
    for (const off of [-54.0, -60.0, -68.0, -22.0, -28.0]) {
      const candX = txWm + off;
      if (Math.abs(candX - xRivWm) < 21.5) continue;
      const candY = getEndlessCanyonElevation(candX, wmTrackZ);
      if (candY > WORLD_CONFIG.riverY + 10.0 && candY < 26.0) {
        finalWmX = candX;
        wmY = candY;
        break;
      }
    }

    if (finalWmX !== null) {
      const wmGroup = new THREE.Group();
      wmGroup.name = `AlpineWindmill_${chunkIndex}`;
      wmGroup.position.set(finalWmX, wmY - 0.2, wmLocalZ);
      wmGroup.rotation.y = Math.PI * 0.42; // Face sails prominently toward track & follow camera

      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.45, 3.6, 10), assets.windmillStoneMat);
      plinth.position.y = 0.4;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      wmGroup.add(plinth);

      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.80, 5.2, 10), assets.windmillWoodMat);
      tower.position.y = 4.6;
      tower.castShadow = true;
      tower.receiveShadow = true;
      wmGroup.add(tower);

      const cap = new THREE.Mesh(assets.windmillCapGeo, assets.houseRoofMat);
      cap.position.y = 8.25;
      cap.castShadow = true;
      wmGroup.add(cap);

      const wmWin = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.78, 0.2), assets.houseWinMat);
      wmWin.position.set(0, 4.3, 1.52);
      wmGroup.add(wmWin);

      // Rotating 4-sail wooden lattice hub
      const sailHub = new THREE.Group();
      sailHub.position.set(0, 6.4, 1.48);
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.7, 8), assets.windmillWoodMat);
      axle.rotation.x = Math.PI / 2;
      sailHub.add(axle);

      for (let s = 0; s < 4; s++) {
        const armGroup = new THREE.Group();
        armGroup.rotation.z = (s * Math.PI) / 2;
        const spar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.8, 0.12), assets.windmillWoodMat);
        spar.position.y = 2.45;
        spar.castShadow = true;
        armGroup.add(spar);

        const sailCloth = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 3.7), assets.windmillSailMat);
        sailCloth.position.set(0.52, 2.85, 0.04);
        sailCloth.rotation.y = 0.14;
        sailCloth.castShadow = true;
        armGroup.add(sailCloth);
        sailHub.add(armGroup);
      }
      wmGroup.add(sailHub);
      group.add(wmGroup);

      animatedLandmarks.push({
        type: 'windmill',
        hub: sailHub,
        phase: hash2(chunkIndex, 19.3) * Math.PI * 2.0
      });
    }
  }

  // 7C) Lakeside Wooden Pier & Gently Bobbing Rowboat (Chunk 1 lakeside + ~45% of riverside/canyon bends)
  if ((biome === 'riverside' || biome === 'canyon') && (chunkIndex === 1 || hash2(chunkIndex, 83.1) < 0.42)) {
    const pierLocalZ = chunkIndex === 1 ? 22.0 : (hash2(chunkIndex, 27.9) - 0.5) * 64.0;
    const pierTrackZ = zCenter + pierLocalZ;
    const xRiv = getEndlessRiverX(pierTrackZ);
    const pierX = xRiv + 14.8; // East river bank facing water toward -X
    const tx = getTrackCenterX(pierTrackZ);

    if (Math.abs(pierX - tx) > 6.5) {
      const pierGroup = new THREE.Group();
      pierGroup.position.set(pierX, WORLD_CONFIG.riverY, pierLocalZ);

      const deck = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.16, 1.85), assets.fenceMat);
      deck.position.set(-2.2, 0.68, 0);
      deck.castShadow = true;
      deck.receiveShadow = true;
      pierGroup.add(deck);

      for (const px of [-5.1, -3.2, -1.2, 0.6]) {
        for (const pz of [-0.75, 0.75]) {
          const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.9, 6), assets.windmillWoodMat);
          piling.position.set(px, -0.35, pz);
          pierGroup.add(piling);
        }
      }
      const pierPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 6), assets.lanternPostMat);
      pierPost.position.set(-5.0, 1.7, 0.72);
      pierGroup.add(pierPost);
      const pierLamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), assets.lanternGlowMat);
      pierLamp.position.set(-5.0, 2.8, 0.72);
      pierGroup.add(pierLamp);

      // Curved Wooden Rowboat bobbing moored beside pier
      const boat = new THREE.Group();
      boat.position.set(-5.6, 0.08, -1.9);
      boat.rotation.y = 0.28;

      const hullShape = new THREE.Shape();
      hullShape.moveTo(0, -1.75);
      hullShape.quadraticCurveTo(0.76, -0.45, 0.68, 1.45);
      hullShape.lineTo(-0.68, 1.45);
      hullShape.quadraticCurveTo(-0.76, -0.45, 0, -1.75);
      const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.48, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
      hullGeo.rotateX(Math.PI / 2);
      hullGeo.translate(0, 0.36, 0);
      const hullMesh = new THREE.Mesh(hullGeo, assets.boatWoodMat);
      hullMesh.castShadow = true;
      boat.add(hullMesh);

      for (const bz of [-0.4, 0.45]) {
        const seat = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.06, 0.28), assets.fenceMat);
        seat.position.set(0, 0.38, bz);
        boat.add(seat);
      }
      pierGroup.add(boat);
      group.add(pierGroup);

      animatedLandmarks.push({
        type: 'boat',
        boat,
        baseY: 0.08,
        phase: hash2(chunkIndex, 44.1) * Math.PI * 2.0
      });
    }
  }

  return { animatedLandmarks, microDetailMeshes };
}

/**
 * Builds one seamless 128m curved-track chunk (terrain + river + curved ballast/ties/rails + archetype).
 */
function buildEndlessChunk(chunkIndex, assets, stationSystem) {
  const group = new THREE.Group();
  const zCenter = -chunkIndex * CHUNK_LENGTH;
  const biome = getChunkBiome(chunkIndex);
  const arch = getChunkArchetype(chunkIndex);
  group.name = `EndlessChunk_${chunkIndex}_${biome}_${arch}`;
  group.position.z = zCenter;

  const dummy = new THREE.Object3D();

  // 1. Seamless 128m Multi-Biome Terrain Strip centered around curved track spine (480m wide, dense ~16cm berm sampling near track)
  const segX = 180;
  const segZ = 72;
  const tPos = [];
  const tNorm = [];
  const tUv = [];
  const tBiome = [];
  const tSubBiome = [];
  const tIdx = [];
  const nTmp = new THREE.Vector3();

  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const localZ = CHUNK_LENGTH * 0.5 - vz * CHUNK_LENGTH; // +64 down to -64
    const trackZ = zCenter + localZ;
    const tx = getTrackCenterX(trackZ);
    const bw = getBiomeWeights(trackZ);
    const sb = getSubBiomeWeights(trackZ);

    for (let ix = 0; ix <= segX; ix++) {
      const ux = ix / segX;
      const su = ux * 2.0 - 1.0;
      const dx = Math.sign(su) * (Math.abs(su) * 14.0 + Math.pow(Math.abs(su), 2.35) * 226.0);
      const x = tx + dx;
      const y = getEndlessCanyonElevation(x, trackZ);
      getCanyonAnalyticalNormal(x, trackZ, nTmp);

      tPos.push(x, y, localZ);
      tNorm.push(nTmp.x, nTmp.y, nTmp.z);
      tUv.push(ux, vz);
      tBiome.push(bw[0], bw[1], bw[2]);
      tSubBiome.push(sb[0], sb[1]);
    }
  }
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * (segX + 1) + ix;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      tIdx.push(a, b, c, b, d, c);
    }
  }
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
  terrainGeo.setAttribute('normal', new THREE.Float32BufferAttribute(tNorm, 3));
  terrainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));
  terrainGeo.setAttribute('aBiome', new THREE.Float32BufferAttribute(tBiome, 3));
  terrainGeo.setAttribute('aSubBiome', new THREE.Float32BufferAttribute(tSubBiome, 2));
  terrainGeo.setIndex(tIdx);
  terrainGeo.computeBoundingBox();
  terrainGeo.computeBoundingSphere();

  const terrainMesh = new THREE.Mesh(terrainGeo, assets.rockMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.frustumCulled = true;
  group.add(terrainMesh);

  // 2. Seamless Winding River Ribbon Strip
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
  riverGeo.computeBoundingBox();
  riverGeo.computeBoundingSphere();
  const riverMesh = new THREE.Mesh(riverGeo, assets.waterMat);
  riverMesh.frustumCulled = true;
  group.add(riverMesh);

  // 3. Curved Track Deck: Curved Ballast, 200 Tangent-Aligned Oak Ties, and Curved Steel Rails
  const trackSegZ = 64;
  const ballastGeo = buildCurvedTrackStripGeo(assets.ballastProfile, 64.0, -64.0, trackSegZ, zCenter, 0.85);
  ballastGeo.computeBoundingBox();
  ballastGeo.computeBoundingSphere();
  const ballastMesh = new THREE.Mesh(ballastGeo, assets.ballastMat);
  ballastMesh.receiveShadow = true;
  ballastMesh.frustumCulled = true;
  group.add(ballastMesh);

  const tieCount = 200;
  const tieStep = CHUNK_LENGTH / tieCount; // 0.64m
  const tieInst = new THREE.InstancedMesh(assets.tieGeo, assets.sleeperMat, tieCount);
  tieInst.castShadow = true;
  tieInst.receiveShadow = true;
  for (let i = 0; i < tieCount; i++) {
    const localZ = CHUNK_LENGTH * 0.5 - (i + 0.5) * tieStep;
    const trackZ = zCenter + localZ;
    dummy.position.set(getTrackCenterX(trackZ), 0, localZ);
    dummy.rotation.set(0, getTrackYaw(trackZ), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tieInst.setMatrixAt(i, dummy.matrix);
  }
  finalizeInstancedBounds(tieInst, 1.5);
  group.add(tieInst);

  for (const prof of [assets.leftRailProfile, assets.rightRailProfile]) {
    const railGeo = buildCurvedTrackStripGeo(prof, 64.0, -64.0, trackSegZ, zCenter, 0.5);
    railGeo.computeBoundingBox();
    railGeo.computeBoundingSphere();
    const rail = new THREE.Mesh(railGeo, assets.steelRailMat);
    rail.castShadow = true;
    rail.receiveShadow = true;
    rail.frustumCulled = true;
    group.add(rail);
  }

  // 4. Archetype Structures: Curved Viaduct ('viaduct') | Ground Track ('embankment') | Station ('station') | Tunnel ('tunnel')
  const spandrelMatrices = [];
  const voussoirMatrices = [];
  const keystoneMatrices = [];
  const bayQuat = new THREE.Quaternion();
  const bayEuler = new THREE.Euler();
  const localPosVec = new THREE.Vector3();

  const queueViaductBay = (localZ) => {
    const trackZ = zCenter + localZ;
    const bx = getTrackCenterX(trackZ);
    const byaw = getTrackYaw(trackZ);

    dummy.position.set(bx, 0, localZ);
    dummy.rotation.set(0, byaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    spandrelMatrices.push(dummy.matrix.clone());

    bayEuler.set(0, byaw, 0);
    bayQuat.setFromEuler(bayEuler);

    for (const side of [-1, 1]) {
      const faceX = side * 2.53;
      for (let b = 0; b < 19; b++) {
        const a = Math.PI - ((b + 0.5) / 19) * Math.PI;
        const py = -8.2 + Math.sin(a) * 6.2;
        const pz = Math.cos(a) * 6.2;

        localPosVec.set(faceX, py, pz).applyQuaternion(bayQuat);
        dummy.position.set(bx + localPosVec.x, py, localZ + localPosVec.z);
        dummy.rotation.set(-(a - Math.PI / 2), byaw, 0, 'YXZ');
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
    const px = getTrackCenterX(trackZ);
    const pyaw = getTrackYaw(trackZ);
    const springY = -8.2;
    const terrainY = Math.min(
      getEndlessCanyonElevation(px - 1.5, trackZ),
      getEndlessCanyonElevation(px + 1.5, trackZ),
      getEndlessCanyonElevation(px, trackZ)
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
    pMesh.position.set(px, 0, localZ);
    pMesh.rotation.y = pyaw;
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
    cap.position.set(px, 0, localZ);
    cap.rotation.y = pyaw;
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

    group.add(
      new THREE.Mesh(
        buildCurvedTrackStripGeo(assets.corniceProfile, 64.0, -64.0, trackSegZ, zCenter, 0.28),
        assets.stoneTrimMat
      )
    );
    for (const side of [-1, 1]) {
      const px = side * 2.63;
      const pMesh = new THREE.Mesh(
        buildCurvedTrackStripGeo(assets.makeParapetProfile(px), 64.0, -64.0, trackSegZ, zCenter, 0.3),
        assets.stoneMat
      );
      pMesh.castShadow = true;
      pMesh.receiveShadow = true;
      group.add(pMesh);

      group.add(
        new THREE.Mesh(
          buildCurvedTrackStripGeo(assets.makeCopingProfile(px), 64.0, -64.0, trackSegZ, zCenter, 0.35),
          assets.stoneTrimMat
        )
      );
    }
  } else if (arch === 'embankment') {
    // Ground-level valley embankment track: NO viaduct arches or piers!
    // Add curved stone border curbing along both ballast edges for crisp earth-to-gravel grounding
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(
        buildCurvedTrackStripGeo(
          [
            [side * 1.56 - 0.14, WORLD_CONFIG.viaductDeckY - 0.12],
            [side * 1.56 + 0.14, WORLD_CONFIG.viaductDeckY - 0.12],
            [side * 1.56 + 0.11, WORLD_CONFIG.viaductDeckY + 0.04],
            [side * 1.56 - 0.11, WORLD_CONFIG.viaductDeckY + 0.04]
          ],
          64.0,
          -64.0,
          trackSegZ,
          zCenter,
          0.35
        ),
        assets.stoneTrimMat
      );
      curb.receiveShadow = true;
      group.add(curb);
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

    stTrackZ = getStationTrackZ(chunkIndex);
    const stLocalZ = stTrackZ - zCenter;
    const stTx = getTrackCenterX(stTrackZ);
    const stYaw = getTrackYaw(stTrackZ);
    const stationIdx = getStationIndexForChunk(chunkIndex);
    const stationName = STATION_NAMES[stationIdx % STATION_NAMES.length];

    const deckSupport = new THREE.Mesh(assets.stationDeckGeo, assets.stoneMat);
    deckSupport.position.set(stTx, 0, stLocalZ + 1.0);
    deckSupport.rotation.y = stYaw;
    deckSupport.scale.z = 48.0 / 64.0;
    group.add(deckSupport);

    const westParapet = new THREE.Mesh(
      buildCurvedTrackStripGeo(assets.makeParapetProfile(-2.63), 64.0, -64.0, trackSegZ, zCenter, 0.3),
      assets.stoneMat
    );
    group.add(westParapet);
    group.add(
      new THREE.Mesh(
        buildCurvedTrackStripGeo(assets.makeCopingProfile(-2.63), 64.0, -64.0, trackSegZ, zCenter, 0.35),
        assets.stoneTrimMat
      )
    );

    const stBuilt = buildStationAssembly(stationName, stationIdx, assets);
    stBuilt.group.position.set(stTx, 0, stLocalZ);
    stBuilt.group.rotation.y = stYaw;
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

    const tTx = getTrackCenterX(zCenter);
    const tYaw = getTrackYaw(zCenter);

    const tunnelGroup = new THREE.Group();
    tunnelGroup.position.set(tTx, 0, 0);
    tunnelGroup.rotation.y = tYaw;

    tunnelGroup.add(new THREE.Mesh(assets.tunnelDeckGeo, assets.stoneMat));

    const barrel = new THREE.Mesh(assets.tunnelBarrelGeo, assets.darkTunnelMat);
    barrel.receiveShadow = true;
    tunnelGroup.add(barrel);

    for (const pDir of [-1, 1]) {
      const portal = new THREE.Mesh(assets.tunnelPortalGeo, assets.stoneTrimMat);
      portal.position.z = pDir * (assets.tunnelLen * 0.5);
      portal.castShadow = true;
      portal.receiveShadow = true;
      tunnelGroup.add(portal);
    }

    for (const lz of [-28, -14, 0, 14, 28]) {
      for (const side of [-1, 1]) {
        const lamp = new THREE.Mesh(
          new THREE.LatheGeometry([new THREE.Vector2(0, -0.1), new THREE.Vector2(0.11, 0), new THREE.Vector2(0, 0.1)], 12),
          assets.lanternGlowMat
        );
        lamp.position.set(side * 2.28, 2.35, lz);
        tunnelGroup.add(lamp);
      }
      const tLight = new THREE.PointLight(0xff9b3a, 1.5, 14.0, 1.6);
      tLight.castShadow = false;
      tLight.position.set(0, 3.35, lz);
      tunnelGroup.add(tLight);
    }
    group.add(tunnelGroup);
  }

  // Flush batched viaduct bays, voussoirs & keystones into 3 InstancedMeshes
  if (spandrelMatrices.length > 0) {
    const spInst = new THREE.InstancedMesh(assets.spandrelGeo, assets.stoneMat, spandrelMatrices.length);
    spInst.castShadow = true;
    spInst.receiveShadow = true;
    for (let i = 0; i < spandrelMatrices.length; i++) spInst.setMatrixAt(i, spandrelMatrices[i]);
    finalizeInstancedBounds(spInst, 2.5);
    group.add(spInst);
  }
  if (voussoirMatrices.length > 0) {
    const vInst = new THREE.InstancedMesh(assets.voussoirGeo, assets.stoneTrimMat, voussoirMatrices.length);
    vInst.castShadow = true;
    vInst.receiveShadow = true;
    for (let i = 0; i < voussoirMatrices.length; i++) vInst.setMatrixAt(i, voussoirMatrices[i]);
    finalizeInstancedBounds(vInst, 2.0);
    group.add(vInst);
  }
  if (keystoneMatrices.length > 0) {
    const kInst = new THREE.InstancedMesh(assets.keystoneGeo, assets.stoneTrimMat, keystoneMatrices.length);
    kInst.castShadow = true;
    kInst.receiveShadow = true;
    for (let i = 0; i < keystoneMatrices.length; i++) kInst.setMatrixAt(i, keystoneMatrices[i]);
    finalizeInstancedBounds(kInst, 2.0);
    group.add(kInst);
  }

  // 5. Biome Props, Telegraph Poles, Birds, Fireflies & Seeded Landmarks
  const { animatedLandmarks, microDetailMeshes } = populateBiomeProps(
    chunkIndex,
    biome,
    arch,
    zCenter,
    stTrackZ,
    assets,
    group
  );
  group.userData.microDetailMeshes = microDetailMeshes;

  // Ensure every chunk mesh/line/points has computed boundingSphere & frustumCulled = true
  group.traverse((obj) => {
    if (obj.isMesh || obj.isPoints || obj.isLine || obj.isLineSegments) {
      if (obj.geometry && !obj.geometry.boundingSphere) {
        obj.geometry.computeBoundingBox();
        obj.geometry.computeBoundingSphere();
      }
      obj.frustumCulled = true;
    }
  });

  const sharedFilter = {
    geometries: assets.sharedGeos,
    materials: assets.sharedMats,
    textures: assets.sharedTextures
  };

  return {
    chunkIndex,
    biome,
    group,
    animatedLandmarks,
    microDetailMeshes,
    dispose() {
      disposeObjectResources(group, sharedFilter);
      group.traverse((obj) => {
        if (obj.isInstancedMesh && typeof obj.dispose === 'function') {
          obj.dispose();
        }
      });
      animatedLandmarks.length = 0;
      microDetailMeshes.length = 0;
      group.clear();
    }
  };
}

/**
 * Soft Atmospheric GPU Snowfall Particle System (110m x 44m x 130m floating-origin volume).
 * Renders ~2000 flakes on PC and ~900 on mobile; fades smoothly with uWinter.
 */
function createSnowfallParticles(isMobile = false, snowUniforms = null) {
  const count = isMobile ? 900 : 2000;
  const volW = 110.0;
  const volH = 44.0;
  const volD = 130.0;

  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (hash2(i * 1.37, 11.4) - 0.5) * volW;
    positions[i * 3 + 1] = -14.0 + hash2(i * 2.91, 27.8) * volH;
    positions[i * 3 + 2] = (hash2(i * 4.13, 53.2) - 0.5) * volD;
    seeds[i] = hash2(i * 7.19, 89.3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTravelZ: { value: 0 },
      uWinter: { value: 0 },
      uFogColor: { value: new THREE.Color(WORLD_CONFIG.fogColorHex) },
      uFogDensity: { value: WORLD_CONFIG.exteriorFogDensity },
      uSunDir: snowUniforms ? snowUniforms.uSunDir : { value: WORLD_CONFIG.sunDirection.clone() },
      uTwilight: snowUniforms ? snowUniforms.uTwilight : { value: 0.0 }
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uTravelZ;
      uniform float uWinter;
      attribute float aSeed;
      varying float vAlpha;
      varying float vFogDepth;
      varying vec3 vWorldPos;

      void main() {
        vec3 p = position;
        float fallSpeed = 2.6 + aSeed * 1.9;
        float driftX = sin(uTime * (0.75 + aSeed * 0.55) + aSeed * 31.0) * 2.2;
        float driftZ = cos(uTime * (0.62 + aSeed * 0.48) + aSeed * 19.0) * 1.8;

        p.x = mod(p.x + driftX + 55.0, 110.0) - 55.0;
        p.y = mod(p.y - uTime * fallSpeed + 14.0, 44.0) - 14.0;
        p.z = mod(p.z + driftZ - uTravelZ * 0.65 + 65.0, 130.0) - 65.0;

        float inDiningShell =
          step(abs(p.x), 2.35) *
          step(-0.6, p.y) * step(p.y, 3.35) *
          step(abs(p.z), 8.6);

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        float distFade = smoothstep(2.2, 7.5, vFogDepth) * (1.0 - smoothstep(42.0, 74.0, vFogDepth));
        float seasonFade = smoothstep(0.03, 0.52, uWinter);
        vAlpha = distFade * seasonFade * (1.0 - inDiningShell) * (0.52 + aSeed * 0.42);
        gl_PointSize = clamp((155.0 / max(1.0, vFogDepth)) * (0.65 + aSeed * 0.75) * (1.0 - inDiningShell), 1.5, 9.5);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uSunDir;
      uniform float uTwilight;
      varying float vAlpha;
      varying float vFogDepth;
      varying vec3 vWorldPos;

      void main() {
        if (vAlpha <= 0.005) discard;
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float soft = pow(smoothstep(0.5, 0.04, d), 1.35);
        vec3 snowTint = mix(vec3(0.88, 0.93, 1.00), vec3(1.00, 0.99, 1.00), smoothstep(0.28, 0.0, d));
        vec3 viewRay = normalize(vWorldPos - cameraPosition);
        float sunScatter = pow(clamp(dot(viewRay, normalize(uSunDir)), 0.0, 1.0), 3.0);
        vec3 scatterHaze = mix(uFogColor, mix(vec3(0.95, 0.80, 0.92), vec3(0.42, 0.50, 0.76), uTwilight), sunScatter * 0.35);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        vec3 col = mix(snowTint, scatterHaze, clamp(fogFactor * 0.65, 0.0, 0.78));
        gl_FragColor = vec4(col, soft * vAlpha);
      }
    `
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'AtmosphericSnowfall';
  geo.boundingBox = new THREE.Box3(
    new THREE.Vector3(-56.0, -15.0, -66.0),
    new THREE.Vector3(56.0, 31.0, 66.0)
  );
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8.0, 0), 92.0);
  points.frustumCulled = true;
  points.visible = false;
  return { points, mat };
}

/**
 * Endless Curved World Streamer using Floating Origin anchored to Hero Dining Car:
 * worldGroup.position.set(-getTrackCenterX(-distanceMeters), 0, distanceMeters).
 */
export function createEndlessWorld(baseMaterials, stationSystem, { isMobile = false, initialDistanceMeters = 0 } = {}) {
  const worldGroup = new THREE.Group();
  worldGroup.name = 'EndlessWorld';

  stationSystem?.setScheduleProvider?.(getUpcomingStationMeta);

  const assets = createSharedChunkAssets(baseMaterials);
  const snowfall = createSnowfallParticles(isMobile, assets.snowUniforms);
  worldGroup.add(snowfall.points);
  const activeChunks = new Map();
  let disposedChunksCount = 0;

  function ensureChunksAround(distanceMeters) {
    const currentChunk = Math.floor((64.0 + distanceMeters) / CHUNK_LENGTH);
    const minKeep = currentChunk - 1;
    const maxKeep = currentChunk + 2;

    for (const [idx, chunk] of activeChunks.entries()) {
      if (idx < minKeep || idx > maxKeep) {
        worldGroup.remove(chunk.group);
        stationSystem?.unregisterStation(idx);
        chunk.dispose();
        activeChunks.delete(idx);
        disposedChunksCount += 1;
      }
    }

    for (let idx = minKeep; idx <= maxKeep; idx++) {
      if (!activeChunks.has(idx)) {
        const chunk = buildEndlessChunk(idx, assets, stationSystem);
        worldGroup.add(chunk.group);
        activeChunks.set(idx, chunk);
      }
    }

    for (const chunk of activeChunks.values()) {
      const isNearMicro = Math.abs(chunk.chunkIndex - currentChunk) <= 1;
      if (chunk.microDetailMeshes) {
        for (const m of chunk.microDetailMeshes) {
          m.visible = isNearMicro;
        }
      }
    }
    return currentChunk;
  }

  ensureChunksAround(initialDistanceMeters);

  return {
    worldGroup,
    getChunkStats: () => ({
      activeChunks: activeChunks.size,
      disposedChunks: disposedChunksCount
    }),
    update(elapsedTime, distanceMeters, fogDensity, dayState = null) {
      const heroTrackZ = -distanceMeters;
      const heroX = getTrackCenterX(heroTrackZ);
      worldGroup.position.set(-heroX, 0, distanceMeters);
      snowfall.points.position.set(heroX, 0, -distanceMeters);
      const currentChunk = ensureChunksAround(distanceMeters);

      // Floating-origin track slope + curvature near Z = 0 for curved window-spill illumination
      const slope0 = getTrackSlope(heroTrackZ);
      const curv0 = (getTrackSlope(heroTrackZ + 1.0) - getTrackSlope(heroTrackZ - 1.0)) * 0.5;

      assets.windTimeUniform.value = elapsedTime;
      assets.snowUniforms.uWorldXOffset.value = heroX;
      assets.snowUniforms.uWorldZOffset.value = distanceMeters;
      assets.snowUniforms.uTrackCurveParams.value.set(slope0, curv0, 0);

      assets.rockMat.uniforms.uWorldXOffset.value = heroX;
      assets.rockMat.uniforms.uWorldZOffset.value = distanceMeters;
      assets.rockMat.uniforms.uTime.value = elapsedTime;
      assets.rockMat.uniforms.uTrackCurveParams.value.set(slope0, curv0, 0);

      assets.waterMat.uniforms.uWorldXOffset.value = heroX;
      assets.waterMat.uniforms.uWorldZOffset.value = distanceMeters;
      assets.waterMat.uniforms.uTime.value = elapsedTime;

      assets.grassMat.uniforms.uWorldXOffset.value = heroX;
      assets.grassMat.uniforms.uWorldZOffset.value = distanceMeters;
      assets.grassMat.uniforms.uTrackCurveParams.value.set(slope0, curv0, 0);

      snowfall.mat.uniforms.uTime.value = elapsedTime;
      snowfall.mat.uniforms.uTravelZ.value = heroTrackZ;

      if (typeof fogDensity === 'number') {
        assets.snowUniforms.uFogDensity.value = fogDensity;
        assets.rockMat.uniforms.uFogDensity.value = fogDensity;
        assets.waterMat.uniforms.uFogDensity.value = fogDensity;
        assets.grassMat.uniforms.uFogDensity.value = fogDensity;
        assets.petalMat.uniforms.uFogDensity.value = fogDensity;
        assets.birdMat.uniforms.uFogDensity.value = fogDensity;
        assets.fireflyMat.uniforms.uFogDensity.value = fogDensity;
        assets.waterfallMat.uniforms.uFogDensity.value = fogDensity;
        snowfall.mat.uniforms.uFogDensity.value = fogDensity;
      }

      if (dayState) {
        const w = dayState.seasonWinter ?? 0.0;
        assets.snowUniforms.uWinter.value = w;
        assets.snowUniforms.uSunDir.value.copy(dayState.sunDir);
        assets.snowUniforms.uFogColor.value.copy(dayState.fogColor);
        assets.snowUniforms.uTwilight.value = dayState.twilightFactor;
        assets.rockMat.uniforms.uWinter.value = w;
        assets.waterMat.uniforms.uWinter.value = w;
        assets.grassMat.uniforms.uWinter.value = w;
        assets.petalMat.uniforms.uWinter.value = w;
        assets.fireflyMat.uniforms.uWinter.value = w;
        snowfall.mat.uniforms.uWinter.value = w;
        snowfall.points.visible = w > 0.015;

        assets.rockMat.uniforms.uSunDir.value.copy(dayState.sunDir);
        assets.rockMat.uniforms.uSunColor.value.copy(dayState.sunShaderColor);
        assets.rockMat.uniforms.uFogColor.value.copy(dayState.fogColor);
        assets.rockMat.uniforms.uTwilight.value = dayState.twilightFactor;

        assets.waterMat.uniforms.uSunDir.value.copy(dayState.sunDir);
        assets.waterMat.uniforms.uFogColor.value.copy(dayState.fogColor);
        assets.waterMat.uniforms.uSkyHorizon.value.copy(dayState.skyHorizon);
        assets.waterMat.uniforms.uSkyRose.value.copy(dayState.skyMid);
        assets.waterMat.uniforms.uSkyZenith.value.copy(dayState.skyZenith);
        assets.waterMat.uniforms.uTwilight.value = dayState.twilightFactor;

        assets.grassMat.uniforms.uFogColor.value.copy(dayState.fogColor);
        assets.petalMat.uniforms.uFogColor.value.copy(dayState.fogColor);
        assets.birdMat.uniforms.uFogColor.value.copy(dayState.fogColor);
        assets.birdMat.uniforms.uTwilight.value = dayState.twilightFactor;
        assets.fireflyMat.uniforms.uFogColor.value.copy(dayState.fogColor);
        assets.fireflyMat.uniforms.uTwilight.value = dayState.twilightFactor;
        assets.waterfallMat.uniforms.uFogColor.value.copy(dayState.fogColor);
        assets.waterfallMat.uniforms.uTwilight.value = dayState.twilightFactor;
        snowfall.mat.uniforms.uFogColor.value.copy(dayState.fogColor);
      }

      for (const chunk of activeChunks.values()) {
        if (Math.abs(chunk.chunkIndex - currentChunk) > 1 || !chunk.animatedLandmarks) continue;
        for (const lm of chunk.animatedLandmarks) {
          if (lm.type === 'windmill') {
            lm.hub.rotation.z = elapsedTime * 0.68 + lm.phase;
          } else if (lm.type === 'boat') {
            lm.boat.position.y = lm.baseY + Math.sin(elapsedTime * 1.4 + lm.phase) * 0.07;
            lm.boat.rotation.z = Math.sin(elapsedTime * 1.1 + lm.phase) * 0.045;
            lm.boat.rotation.x = Math.cos(elapsedTime * 0.9 + lm.phase) * 0.03;
          }
        }
      }
    }
  };
}
