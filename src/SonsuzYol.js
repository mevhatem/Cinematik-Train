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

export const CHUNK_LENGTH = 128.0; // 8 arches at 16m pitch, 200 ties at 0.64m pitch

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
    const n = 1.0 - Math.abs(valueNoise2D(x * freq, y * freq) * 2.0 - 1.0);
    v += amp * n * n;
    freq *= 2.08;
    amp *= 0.5;
  }
  return v;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Determines archetype for any endless chunk index i.
 * Chunk <= 0: 'viaduct' (hero starting vista)
 * Chunk 1, 5, 9, 13...: 'station'
 * Chunk 2, 6, 10, 14...: 'tunnel'
 * Others: 'viaduct'
 */
export function getChunkArchetype(chunkIndex) {
  if (chunkIndex <= 0) return 'viaduct';
  if ((chunkIndex - 1) % 4 === 0) return 'station';
  if ((chunkIndex - 2) % 4 === 0) return 'tunnel';
  return 'viaduct';
}

export function getStationTrackZ(chunkIndex) {
  return -chunkIndex * CHUNK_LENGTH - 25.0; // Chunk 1 -> -153m (459m display ahead on load, cleanly clear of -192 boundary)
}

/**
 * Continuous meandering river X coordinate along the endless canyon trackZ.
 * Passes cleanly under Chunk 0 at (0, 0) and swings toward +X in foreground (+Z) for Preset 5 / follow view.
 */
export function getEndlessRiverX(trackZ) {
  return 22.0 * Math.sin(trackZ * (Math.PI / CHUNK_LENGTH)) + 4.0 * Math.sin(trackZ * 0.011);
}

/**
 * Continuous zero-seam canyon elevation heightfield across ALL chunks (viaduct, station, tunnel).
 * Neighboring chunks evaluate identical heights & analytical normals at shared boundaries.
 */
export function getEndlessCanyonElevation(x, trackZ) {
  const riverBedY = WORLD_CONFIG.riverY - 1.8; // -23.8m
  const xRiv = getEndlessRiverX(trackZ);
  const dRiver = Math.abs(x - xRiv);

  // Base continuous gorge walls rising on both sides of the winding river
  const wallT = smoothstep(13.0, 92.0, dRiver);
  const macroCrag = fbm2D(x * 0.015 + 3.7, trackZ * 0.015 + 9.2, 4);
  const ridge = ridgedFbm2D(x * 0.026 + 1.4, trackZ * 0.026 + 5.1, 4);
  const fineSpire = ridgedFbm2D(x * 0.068 + 8.3, trackZ * 0.068 + 2.2, 3);

  const rawRise = wallT * (56.0 + macroCrag * 22.0 + ridge * 16.0);
  const stepH = 6.8;
  const warpStep = rawRise + (ridge - 0.5) * 3.6;
  const layer = Math.floor(Math.max(0, warpStep) / stepH);
  const frac = (Math.max(0, warpStep) - layer * stepH) / stepH;
  const terracedRise = (layer + smoothstep(0.18, 0.72, frac)) * stepH;

  let h = riverBedY + terracedRise * 0.85 + rawRise * 0.15;
  if (wallT > 0.08) {
    h += (fineSpire - 0.35) * 6.0 * smoothstep(0.08, 0.45, wallT);
  }

  // Far -X canyon mesas framing sunset sky
  if (x < -44) {
    const westMesa = smoothstep(-44, -125, x);
    const mesaRaw = westMesa * (52.0 + ridge * 20.0);
    const mL = Math.floor(mesaRaw / stepH);
    const mF = (mesaRaw - mL * stepH) / stepH;
    h = Math.max(h, riverBedY + (mL + smoothstep(0.16, 0.70, mF)) * stepH);
  }

  // Outer +X canyon rim (leaving near-track +X clear for follow / Preset 5 views)
  if (x > 56) {
    const eastRim = smoothstep(56, 138, x);
    const eastRaw = eastRim * (50.0 + ridge * 18.0);
    const eL = Math.floor(eastRaw / stepH);
    const eF = (eastRaw - eL * stepH) / stepH;
    h = Math.max(h, riverBedY + (eL + smoothstep(0.18, 0.72, eF)) * stepH);
  }

  // Keep railway viaduct corridor open beneath bridges by default
  const absX = Math.abs(x);
  if (absX < 18.0) {
    const corr = 1.0 - smoothstep(9.0, 18.0, absX);
    h = h * (1.0 - corr) + Math.min(h, -12.0) * corr;
  }

  // Chunk-local interior modifiers (strictly inside |trackZ - zCenter| < 52 so chunk borders +-64 match 100%)
  const chunkIdx = Math.floor((64.0 - trackZ) / CHUNK_LENGTH);
  const arch = getChunkArchetype(chunkIdx);
  const zCenter = -chunkIdx * CHUNK_LENGTH;

  if (arch === 'station') {
    const stZ = getStationTrackZ(chunkIdx);
    const dz = Math.abs(trackZ - stZ);
    // Keep x < 8.5 open under the 5 station stone arcade arches, rising steeply into mountain cliff behind (x > 8.4)
    if (dz < 35.0) {
      if (x > -14.0 && x < 8.6) {
        const openArc = (1.0 - smoothstep(22.0, 35.0, dz)) * (1.0 - smoothstep(6.2, 8.6, x));
        h = h * (1.0 - openArc) + Math.min(h, -7.8) * openArc;
      }
      if (x > 8.2 && dz < 33.0) {
        const zCliff = 1.0 - smoothstep(20.0, 33.0, dz);
        const xCliff = smoothstep(8.2, 16.5, x) * (1.0 - smoothstep(32.0, 48.0, x));
        const cliffH = 16.0 + ridge * 20.0;
        h = h * (1.0 - zCliff * xCliff) + Math.max(h, cliffH) * (zCliff * xCliff);
      }
    }
  } else if (arch === 'tunnel') {
    const dz = Math.abs(trackZ - zCenter);
    // Massive flanking canyon rock walls wrapping tightly right up to stone portal sides (|x| >= 3.3)
    if (dz < 50.0 && absX > 3.2 && absX < 54.0) {
      const flankEnv = (1.0 - smoothstep(38.0, 50.0, dz)) * smoothstep(3.2, 6.4, absX) * (1.0 - smoothstep(36.0, 54.0, absX));
      const flankH = 19.0 + ridge * 24.0 + Math.sin(trackZ * 0.16) * 2.8;
      h = Math.max(h, h * (1.0 - flankEnv) + flankH * flankEnv);
    }
    // Massive stratified mountain ridge cresting directly over & behind the stone portal collar (dz <= 36.6)
    if (dz < 36.8 && absX < 50.0) {
      const mtnZ = 1.0 - smoothstep(34.6, 36.6, dz);
      const mtnX = 1.0 - smoothstep(28.0, 50.0, absX);
      const roofH = 15.5 + (1.0 - smoothstep(0.0, 24.0, absX)) * 16.0 + ridge * 12.0;
      h = Math.max(h, h * (1.0 - mtnZ * mtnX) + roofH * (mtnZ * mtnX));
    }
    // Guarantee open railway track trough strictly in front of tunnel mouths (dz >= 36.4, |x| < 3.6)
    if (dz >= 36.4 && absX < 3.8) {
      const mouthClear = (1.0 - smoothstep(2.4, 3.8, absX)) * smoothstep(36.4, 37.6, dz);
      h = h * (1.0 - mouthClear) + Math.min(h, WORLD_CONFIG.viaductDeckY - 0.14) * mouthClear;
    }
  }

  return h;
}

/**
 * Analytical central-difference terrain normal from getEndlessCanyonElevation -> ZERO chunk seam lighting!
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
 * Creates shared reusable geometries & materials across all streamed chunks so spawning chunks is instant.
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

  // Solid Deck Slab strictly under Station Shelf (64m) or Tunnel Bore (74m) so flanking viaduct arches stay open!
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

  // Ballast, Oak Ties & Steel Rails (128m continuous chunk span, rail top EXACTLY at railTopY = -1.18)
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

  // Horseshoe Stone-Portal Tunnel Geometry (Clearance |X| <= 2.45m, Y <= 4.25m; length = 72m)
  const tunnelLen = 72.0;
  const tunnelClearW = 2.45;
  const tunnelSpringY = 2.15;
  const tunnelArchR = 2.45; // top Y = 2.15 + 2.45 = 4.60m (> 4.25m clearance!)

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

  // Beveled Horseshoe Stone Tunnel Portal Facade (width +-4.2m, height -1.32..+6.2m, depth 2.4m)
  const portalShape = new THREE.Shape();
  portalShape.moveTo(-4.2, deckY - 0.4);
  portalShape.lineTo(4.2, deckY - 0.4);
  portalShape.lineTo(3.8, 5.8);
  portalShape.quadraticCurveTo(0, 6.7, -3.8, 5.8);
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
    tunnelPortalGeo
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
    baseMaterials.mahogany,
    baseMaterials.brass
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
    sharedGeos,
    sharedMats
  };
}

/**
 * Builds one seamless 128m Terrain + River + Track/Viaduct/Station/Tunnel chunk.
 */
function buildEndlessChunk(chunkIndex, assets, stationSystem) {
  const group = new THREE.Group();
  const zCenter = -chunkIndex * CHUNK_LENGTH;
  group.name = `EndlessChunk_${chunkIndex}_${getChunkArchetype(chunkIndex)}`;
  group.position.z = zCenter;

  const arch = getChunkArchetype(chunkIndex);
  const ownedGeos = [];
  const dummy = new THREE.Object3D();

  // 1. Seamless 128m Stratified Canyon Terrain Strip (width = 340m, 160 x 72 segs)
  const terrainW = 340.0;
  const segX = 160;
  const segZ = 72;
  const tPos = [];
  const tNorm = [];
  const tUv = [];
  const tIdx = [];
  const nTmp = new THREE.Vector3();

  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const localZ = CHUNK_LENGTH * 0.5 - vz * CHUNK_LENGTH; // +64 down to -64
    const trackZ = zCenter + localZ;
    for (let ix = 0; ix <= segX; ix++) {
      const ux = ix / segX;
      const x = -terrainW * 0.5 + ux * terrainW;
      const y = getEndlessCanyonElevation(x, trackZ);
      getCanyonAnalyticalNormal(x, trackZ, nTmp);

      tPos.push(x, y, localZ);
      tNorm.push(nTmp.x, nTmp.y, nTmp.z);
      tUv.push(ux, vz);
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
  terrainGeo.setIndex(tIdx);
  ownedGeos.push(terrainGeo);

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
  ownedGeos.push(riverGeo);

  group.add(new THREE.Mesh(riverGeo, assets.waterMat));

  // 3. Continuous Track Deck: Ballast, 200 Beveled Oak Ties, and Vignoles Steel Rails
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

  // 4. Chunk Archetype Structures (Viaduct Arches / Mountain Station / Horseshoe Rock Tunnel)
  const addViaductBay = (localZ) => {
    const sp = new THREE.Mesh(assets.spandrelGeo, assets.stoneMat);
    sp.position.z = localZ;
    sp.castShadow = true;
    sp.receiveShadow = true;
    group.add(sp);

    // Voussoir arch rings & carved keystones on both sides
    for (const side of [-1, 1]) {
      const faceX = side * 2.53;
      for (let b = 0; b < 19; b++) {
        const a = Math.PI - ((b + 0.5) / 19) * Math.PI;
        const py = -8.2 + Math.sin(a) * 6.2;
        const pz = localZ + Math.cos(a) * 6.2;
        const isKey = b === 9;
        const m = new THREE.Mesh(isKey ? assets.keystoneGeo : assets.voussoirGeo, assets.stoneTrimMat);
        m.position.set(faceX, py, pz);
        m.rotation.x = -(a - Math.PI / 2);
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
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
    ownedGeos.push(pGeo);

    const pMesh = new THREE.Mesh(pGeo, assets.stoneMat);
    pMesh.position.z = localZ;
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    group.add(pMesh);

    // Impost cap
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
    ownedGeos.push(capGeo);

    const cap = new THREE.Mesh(capGeo, assets.stoneTrimMat);
    cap.position.z = localZ;
    group.add(cap);
  };

  if (arch === 'viaduct') {
    // 8 Soaring Stone Arches across full 128m chunk
    for (let i = 0; i < 8; i++) {
      addViaductBay(56.0 - i * 16.0);
    }
    for (let i = 0; i <= 8; i++) {
      // Avoid double piers on shared boundary by owning [-64] at chunkIndex and [+64] only on chunk -1 or every pier at -64..+48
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
    // Continuous viaduct arches flanking the 5-arch station arcade (zero flat un-arched spans!)
    addViaductBay(56.0);
    addViaductBay(40.0);
    addViaductBay(24.0);
    addViaductBay(8.0);
    addViaductBay(-56.0);
    addPier(48.0);
    addPier(32.0);
    addPier(16.0);
    addPier(0.0);
    addPier(-48.0);
    addPier(-64.0);

    // Subtle stone deck collar bridging [-3..0] & [-48..-47] seamlessly into station arcade
    const deckSupport = new THREE.Mesh(assets.stationDeckGeo, assets.stoneMat);
    deckSupport.position.z = -24.0;
    deckSupport.scale.z = 48.0 / 64.0;
    group.add(deckSupport);

    // Parapet ONLY on -X side (river view side); +X side opens cleanly onto station platform!
    const westParapet = new THREE.Mesh(assets.parapetGeo, assets.stoneMat);
    westParapet.position.x = -2.63;
    group.add(westParapet);
    const westCoping = new THREE.Mesh(assets.copingGeo, assets.stoneTrimMat);
    westCoping.position.x = -2.63;
    group.add(westCoping);

    // Mount Mountain Station Assembly at stationTrackZ (Chunk 1 -> localZ = -28)
    const stTrackZ = getStationTrackZ(chunkIndex);
    const stLocalZ = stTrackZ - zCenter;
    const stationIdx = Math.floor((chunkIndex - 1) / 4);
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
    // Approach & departure viaduct arches flanking the stone-portal rock tunnel
    addViaductBay(56.0);
    addViaductBay(40.0);
    addViaductBay(-40.0);
    addViaductBay(-56.0);
    addPier(48.0);
    addPier(32.0);
    addPier(-32.0);
    addPier(-48.0);
    addPier(-64.0);

    const tDeck = new THREE.Mesh(assets.tunnelDeckGeo, assets.stoneMat);
    group.add(tDeck);

    // Dark masonry tunnel barrel vault (localZ in [-36, +36])
    const barrel = new THREE.Mesh(assets.tunnelBarrelGeo, assets.darkTunnelMat);
    barrel.receiveShadow = true;
    group.add(barrel);

    // Beveled stone horseshoe tunnel portals at both mouths (+36 and -36)
    for (const pDir of [-1, 1]) {
      const portal = new THREE.Mesh(assets.tunnelPortalGeo, assets.stoneTrimMat);
      portal.position.z = pDir * (assets.tunnelLen * 0.5);
      portal.castShadow = true;
      portal.receiveShadow = true;
      group.add(portal);
    }

    // Warm glowing tunnel wall lanterns inside the arched masonry bore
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
      tLight.position.set(0, 3.35, lz);
      group.add(tLight);
    }
  }

  return {
    chunkIndex,
    group,
    dispose() {
      group.traverse((obj) => {
        if (obj.isMesh) {
          if (obj.geometry && !assets.sharedGeos.has(obj.geometry)) {
            obj.geometry.dispose();
          }
          if (obj.material && !assets.sharedMats.has(obj.material)) {
            if (obj.material.map) obj.material.map.dispose();
            obj.material.dispose();
          }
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

    // Despawn & dispose old chunks behind minKeep
    for (const [idx, chunk] of activeChunks.entries()) {
      if (idx < minKeep || idx > maxKeep) {
        worldGroup.remove(chunk.group);
        stationSystem?.unregisterStation(idx);
        chunk.dispose();
        activeChunks.delete(idx);
      }
    }

    // Spawn missing chunks in [minKeep .. maxKeep]
    for (let idx = minKeep; idx <= maxKeep; idx++) {
      if (!activeChunks.has(idx)) {
        const chunk = buildEndlessChunk(idx, assets, stationSystem);
        worldGroup.add(chunk.group);
        activeChunks.set(idx, chunk);
      }
    }
  }

  // Initial population around distance = 0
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
