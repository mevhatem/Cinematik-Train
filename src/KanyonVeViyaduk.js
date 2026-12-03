import * as THREE from 'three';
import { WORLD_CONFIG } from './DisAtmosfer.js';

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

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/**
 * River centerline Z coordinate as a function of X.
 * Passes cleanly under the central viaduct arch at (0, 0) and winds visibly across Preset 5 lower frame.
 */
export function getRiverCenterZ(x) {
  return 11.0 * Math.sin(x * 0.028) + 0.14 * x;
}

/**
 * Shared craggy terraced canyon elevation function so cliffs, abutments, and piers align seamlessly.
 */
export function getCanyonElevation(x, z) {
  const zRiv = getRiverCenterZ(x);
  const dRiver = Math.abs(z - zRiv);

  // Canyon floor (-23.8m under riverY = -22.0) rising into steep craggy terraced walls
  const riverBedY = WORLD_CONFIG.riverY - 1.8;
  const wallT = smoothstep(11.5, 86.0, dRiver);

  const macroCrag = fbm2D(x * 0.015 + 3.7, z * 0.015 + 9.2, 4);
  const ridge = ridgedFbm2D(x * 0.026 + 1.4, z * 0.026 + 5.1, 4);
  const fineSpire = ridgedFbm2D(x * 0.068 + 8.3, z * 0.068 + 2.2, 3);

  // Raw slope rise above riverbed
  const rawRise = wallT * (58.0 + macroCrag * 22.0 + ridge * 16.0);

  // Quantized geological cliff escarpment terraces (flat talus bench + steep vertical rock face)
  const stepH = 6.8;
  const warpStep = rawRise + (ridge - 0.5) * 3.8;
  const layer = Math.floor(Math.max(0, warpStep) / stepH);
  const frac = (Math.max(0, warpStep) - layer * stepH) / stepH;
  const terracedRise = (layer + smoothstep(0.18, 0.72, frac)) * stepH;

  let h = riverBedY + terracedRise * 0.85 + rawRise * 0.15;
  // Add sharp craggy rocky buttresses along cliff slopes
  if (wallT > 0.08) {
    h += (fineSpire - 0.35) * 6.5 * smoothstep(0.08, 0.45, wallT);
  }

  // Far-side dramatic stratified mesas on -X framing the sunset sky & viaduct arches
  if (x < -40) {
    const westMesa = smoothstep(-40, -125, x) * smoothstep(14, 34, dRiver);
    const mesaRaw = westMesa * (56.0 + ridge * 22.0);
    const mLayer = Math.floor(mesaRaw / stepH);
    const mFrac = (mesaRaw - mLayer * stepH) / stepH;
    const mesaTerraced = (mLayer + smoothstep(0.16, 0.70, mFrac)) * stepH;
    h = Math.max(h, riverBedY + mesaTerraced + (fineSpire - 0.4) * 5.0 * westMesa);
  }

  // East-side outer canyon rim (beyond x > 56) framing the valley
  if (x > 56) {
    const eastRim = smoothstep(56, 138, x) * smoothstep(15, 38, dRiver);
    const eastRaw = eastRim * (52.0 + ridge * 20.0);
    const eLayer = Math.floor(eastRaw / stepH);
    const eFrac = (eastRaw - eLayer * stepH) / stepH;
    h = Math.max(h, riverBedY + (eLayer + smoothstep(0.18, 0.72, eFrac)) * stepH + (fineSpire - 0.4) * 4.5 * eastRim);
  }

  // Keep viaduct open span corridor (|x| < 18, |z| < 94) cleanly below the bridge arches
  const absX = Math.abs(x);
  const absZ = Math.abs(z);
  if (absX < 20 && absZ < 96) {
    const corridorMask = (1.0 - smoothstep(10.0, 20.0, absX)) * (1.0 - smoothstep(78.0, 96.0, absZ));
    h = h * (1.0 - corridorMask) + Math.min(h, -11.5) * corridorMask;
  }

  // Natural sloped craggy rock abutments beyond |z| >= 94 (no flat artificial horizontal shelf)
  if (absX < 20 && absZ >= 92) {
    const abutSlope = smoothstep(92.0, 126.0, absZ) * (1.0 - smoothstep(9.0, 20.0, absX));
    const naturalCliff = -4.0 + smoothstep(94.0, 124.0, absZ) * (24.0 + ridge * 10.0);
    h = h * (1.0 - abutSlope) + Math.max(h, naturalCliff) * abutSlope;
  }

  // Carve narrow railway track rock-cut pass at deck level beyond |z| >= 92
  if (absX < 5.2 && absZ >= 90) {
    const cutMask = (1.0 - smoothstep(2.4, 5.2, absX)) * smoothstep(90.0, 100.0, absZ);
    h = h * (1.0 - cutMask) + Math.min(h, WORLD_CONFIG.viaductDeckY - 0.12) * cutMask;
  }

  // Guarantee Preset 5 camera pocket (39, -8.5, 24) has unobstructed panoramic valley & river view
  const camDx = (x - 39.0) / 18.0;
  const camDz = (z - 24.0) / 18.0;
  const camR = Math.hypot(camDx, camDz);
  if (camR < 1.35) {
    const pocket = 1.0 - smoothstep(0.45, 1.35, camR);
    h = Math.min(h, (riverBedY + 3.0) * pocket + h * (1.0 - pocket));
  }

  return h;
}

/**
 * 1024px Procedural Weathered Ashlar Stone Block PBR Maps (map, normalMap, roughnessMap)
 */
export function createAshlarStoneTextureSet() {
  const size = 1024;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const heightBuf = new Float32Array(size * size);
  const roughBuf = new Float32Array(size * size);

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    const row = Math.floor(y / rowH);
    const localY = (y % rowH) / rowH;
    const stagger = (row % 2) * 0.5;

    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const idx = y * size + x;

      const shiftedX = ((nx * cols + stagger) % cols + cols) % cols;
      const col = Math.floor(shiftedX);
      const localX = shiftedX - col;

      const blockSeed = hash2(col + row * 17.3, row * 5.9 + 3.1);
      const stoneNoise = fbm2D(nx * 26.0 + blockSeed * 7.0, ny * 26.0 + blockSeed * 11.0, 4);
      const finePore = valueNoise2D(nx * 140.0, ny * 140.0);

      // Mortar joint distances
      const seamX = Math.min(localX, 1.0 - localX) * colW;
      const seamY = Math.min(localY, 1.0 - localY) * rowH;
      const mortarDist = Math.min(seamX, seamY);
      const isMortar = mortarDist < 4.5;
      const bevelEdge = smoothstep(4.5, 11.0, mortarDist);

      // Subtle vertical weathering streak
      const streak = fbm2D(nx * 12.0, ny * 2.5, 3);
      const tone = (blockSeed - 0.5) * 26.0 + (stoneNoise - 0.5) * 32.0 - (1.0 - streak) * 14.0;

      const p = idx * 4;
      if (isMortar) {
        data[p] = clampByte(72 + finePore * 16);
        data[p + 1] = clampByte(58 + finePore * 14);
        data[p + 2] = clampByte(48 + finePore * 12);
        data[p + 3] = 255;
        heightBuf[idx] = 0.14 + finePore * 0.08;
        roughBuf[idx] = 0.92;
      } else {
        // Warm weathered buff-sandstone / limestone blocks
        data[p] = clampByte(142 + tone + finePore * 12);
        data[p + 1] = clampByte(116 + tone * 0.85 + finePore * 10);
        data[p + 2] = clampByte(89 + tone * 0.68 + finePore * 8);
        data[p + 3] = 255;
        heightBuf[idx] = 0.35 + bevelEdge * 0.42 + (stoneNoise - 0.5) * 0.22 + (finePore - 0.5) * 0.08;
        roughBuf[idx] = 0.72 + (1.0 - stoneNoise) * 0.2;
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  const makeTex = (canvas, srgb) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  // Normal map from height buffer
  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);
  const nData = nImg.data;
  const strength = 3.2;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heightBuf[y * size + xm] - heightBuf[y * size + xp]) * strength;
      const dy = (heightBuf[ym * size + x] - heightBuf[yp * size + x]) * strength;
      const dz = 1.0;
      const inv = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const p = (y * size + x) * 4;
      nData[p] = clampByte((dx * inv * 0.5 + 0.5) * 255);
      nData[p + 1] = clampByte((dy * inv * 0.5 + 0.5) * 255);
      nData[p + 2] = clampByte((dz * inv * 0.5 + 0.5) * 255);
      nData[p + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  // Roughness map
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);
  const rData = rImg.data;
  for (let i = 0; i < size * size; i++) {
    const b = clampByte(roughBuf[i] * 255);
    const p = i * 4;
    rData[p] = b;
    rData[p + 1] = b;
    rData[p + 2] = b;
    rData[p + 3] = 255;
  }
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: makeTex(albedoCanvas, true),
    normalMap: makeTex(nCanvas, false),
    roughnessMap: makeTex(rCanvas, false)
  };
}

/**
 * 1024px Crushed Granite Ballast & Weathered Oak Sleeper Textures
 */
export function createBallastAndWoodMaterials() {
  const size = 1024;
  // Crushed gravel ballast
  const gCanvas = document.createElement('canvas');
  gCanvas.width = size;
  gCanvas.height = size;
  const gCtx = gCanvas.getContext('2d');
  const gImg = gCtx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = (i / size) | 0;
    const n = valueNoise2D(x * 0.35, y * 0.35);
    const n2 = valueNoise2D(x * 0.14, y * 0.14);
    const tone = 44 + n * 42 + n2 * 22;
    const p = i * 4;
    gImg.data[p] = clampByte(tone + 6);
    gImg.data[p + 1] = clampByte(tone + 1);
    gImg.data[p + 2] = clampByte(tone - 3);
    gImg.data[p + 3] = 255;
  }
  gCtx.putImageData(gImg, 0, 0);
  const ballastTex = new THREE.CanvasTexture(gCanvas);
  ballastTex.wrapS = THREE.RepeatWrapping;
  ballastTex.wrapT = THREE.RepeatWrapping;
  ballastTex.colorSpace = THREE.SRGBColorSpace;
  ballastTex.anisotropy = 8;

  // Dark weathered creosote oak tie texture
  const wCanvas = document.createElement('canvas');
  wCanvas.width = size;
  wCanvas.height = size;
  const wCtx = wCanvas.getContext('2d');
  const wImg = wCtx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grain = fbm2D((x / size) * 40.0, (y / size) * 6.0, 3);
      const p = (y * size + x) * 4;
      wImg.data[p] = clampByte(38 + grain * 32);
      wImg.data[p + 1] = clampByte(25 + grain * 22);
      wImg.data[p + 2] = clampByte(17 + grain * 15);
      wImg.data[p + 3] = 255;
    }
  }
  wCtx.putImageData(wImg, 0, 0);
  const sleeperTex = new THREE.CanvasTexture(wCanvas);
  sleeperTex.wrapS = THREE.RepeatWrapping;
  sleeperTex.wrapT = THREE.RepeatWrapping;
  sleeperTex.colorSpace = THREE.SRGBColorSpace;

  return {
    ballastMat: new THREE.MeshStandardMaterial({
      map: ballastTex,
      roughness: 0.94,
      metalness: 0.04
    }),
    sleeperMat: new THREE.MeshStandardMaterial({
      map: sleeperTex,
      roughness: 0.86,
      metalness: 0.05
    }),
    steelRailMat: new THREE.MeshStandardMaterial({
      color: 0xaab2ba,
      roughness: 0.24,
      metalness: 0.94,
      envMapIntensity: 1.2
    })
  };
}

/**
 * Normalizes ExtrudeGeometry UVs cleanly into metric world scale so stone blocks never stretch.
 */
export function scaleWorldStoneUVs(geometry, scale = 0.28) {
  const pos = geometry.attributes.position;
  const nrm = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  if (!pos || !uv) return geometry;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = nrm ? Math.abs(nrm.getX(i)) : 0;
    const ny = nrm ? Math.abs(nrm.getY(i)) : 0;
    const nz = nrm ? Math.abs(nrm.getZ(i)) : 1;
    if (ny > nx && ny > nz) {
      uv.setXY(i, x * scale, z * scale);
    } else if (nx > nz) {
      uv.setXY(i, z * scale, y * scale);
    } else {
      uv.setXY(i, x * scale, y * scale);
    }
  }
  uv.needsUpdate = true;
  return geometry;
}

const TRAIN_WINDOW_LIGHT_GLSL = /* glsl */ `
  float computeTrainWindowLight(vec3 worldPos, vec3 trackCurve) {
    float z = worldPos.z;
    if (z < -22.0 || z > 49.0) return 0.0;
    float centerX = z * (trackCurve.x + 0.5 * trackCurve.y * z);
    float dTrack = abs(worldPos.x - centerX);
    float latFade = clamp(1.0 - smoothstep(2.2, 8.8, dTrack), 0.0, 1.0);
    float sideMask = smoothstep(1.10, 2.20, dTrack) * pow(latFade, 1.65);
    if (sideMask <= 0.001) return 0.0;

    float vertMask = smoothstep(-2.45, -1.30, worldPos.y) * (1.0 - smoothstep(0.55, 2.25, worldPos.y));
    if (vertMask <= 0.001) return 0.0;

    float cHero = smoothstep(-6.4, -4.6, z) * (1.0 - smoothstep(4.6, 6.4, z));
    float c1    = smoothstep(7.4, 9.2, z) * (1.0 - smoothstep(18.4, 20.2, z));
    float c2    = smoothstep(21.2, 23.0, z) * (1.0 - smoothstep(32.2, 34.0, z));
    float c3    = smoothstep(35.0, 36.8, z) * (1.0 - smoothstep(46.0, 47.8, z));
    float locoCab = smoothstep(-19.5, -17.0, z) * (1.0 - smoothstep(-14.5, -12.5, z)) * 0.55;

    float bayPulse = 0.82 + 0.18 * pow(cos(z * 1.3089969), 2.0);
    float coachMask = max(max(cHero, c1), max(c2, c3)) * bayPulse + locoCab;
    return sideMask * vertMask * coachMask;
  }
`;

export const AERIAL_FOG_GLSL = /* glsl */ `
  vec3 computeAerialFog(
    vec3 baseRgb,
    vec3 worldPos,
    float fogDepth,
    vec3 fogColor,
    float fogDensity,
    vec3 sunDir,
    float twilight,
    float winter,
    float riverY
  ) {
    vec3 viewRay = normalize(worldPos - cameraPosition);
    float sunScatter = pow(clamp(dot(viewRay, normalize(sunDir)), 0.0, 1.0), 3.0);
    vec3 warmScatter = mix(vec3(1.16, 0.74, 0.38), vec3(0.94, 0.78, 0.90), winter);
    vec3 nightScatter = mix(vec3(0.30, 0.36, 0.64), vec3(0.40, 0.48, 0.74), winter);
    vec3 scatterTint = mix(warmScatter, nightScatter, twilight);
    float scatterWeight = sunScatter * mix(0.36, 0.16, twilight) * smoothstep(42.0, 175.0, fogDepth);
    vec3 horizonHazeCol = mix(fogColor, scatterTint, clamp(scatterWeight, 0.0, 0.42));

    float lowValley = 1.0 - smoothstep(riverY - 1.0, riverY + 18.0, worldPos.y);
    float valleyMist = lowValley * mix(0.08, 0.42, smoothstep(24.0, 115.0, fogDepth));
    vec3 mistyCol = mix(baseRgb, fogColor * 0.96, valleyMist);

    float expFog = 1.0 - exp(-fogDensity * fogDensity * fogDepth * fogDepth);
    float farVeil = smoothstep(155.0, 240.0, fogDepth);
    float backVeil = smoothstep(82.0, 122.0, worldPos.z);
    float veil = max(farVeil, backVeil * 0.94);
    float fogFactor = clamp(mix(expFog, 1.0, veil), 0.0, 1.0);
    return mix(mistyCol, horizonHazeCol, fogFactor);
  }
`;

/**
 * Replaces PBR fog_fragment with sky-matched aerial-perspective haze using shared exterior uniforms,
 * keeping exterior scenery foggy through dining windows even when interior scene.fog is crisp.
 */
export function injectExteriorFogShader(
  shader,
  sharedUniforms,
  worldPosExpr = 'vExtWorldPos',
  winterExpr = 'uExtWinter'
) {
  if (!sharedUniforms?.uFogColor || !sharedUniforms?.uFogDensity || !sharedUniforms?.uSunDir) return;
  shader.uniforms.uExtFogColor = sharedUniforms.uFogColor;
  shader.uniforms.uExtFogDensity = sharedUniforms.uFogDensity;
  shader.uniforms.uExtSunDir = sharedUniforms.uSunDir;
  shader.uniforms.uExtTwilight = sharedUniforms.uTwilight || { value: 0.0 };
  shader.uniforms.uExtRiverY = sharedUniforms.uRiverY || { value: WORLD_CONFIG.riverY };
  if (winterExpr === 'uExtWinter') {
    shader.uniforms.uExtWinter = sharedUniforms.uWinter || { value: 0.0 };
  }

  shader.fragmentShader =
    `
    uniform vec3 uExtFogColor;
    uniform float uExtFogDensity;
    uniform vec3 uExtSunDir;
    uniform float uExtTwilight;
    uniform float uExtRiverY;
    ${winterExpr === 'uExtWinter' ? 'uniform float uExtWinter;' : ''}
    ${AERIAL_FOG_GLSL}
    ` + shader.fragmentShader;

  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <fog_fragment>',
    `
    #ifdef USE_FOG
      gl_FragColor.rgb = computeAerialFog(
        gl_FragColor.rgb,
        ${worldPosExpr},
        vFogDepth,
        uExtFogColor,
        uExtFogDensity,
        uExtSunDir,
        uExtTwilight,
        ${winterExpr},
        uExtRiverY
      );
    #endif
    `
  );
}

/**
 * Attaches sky-matched aerial perspective fog onto a plain exterior MeshStandardMaterial.
 */
export function attachExteriorAerialFog(mat, sharedUniforms) {
  if (!mat || !sharedUniforms?.uFogColor || !sharedUniforms?.uFogDensity) return mat;
  const baseCacheKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.customProgramCacheKey = () => `${baseCacheKey}_extfog3`;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `
      varying vec3 vExtWorldPos;
      ` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      #include <project_vertex>
      vec4 extWp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        extWp = instanceMatrix * extWp;
      #endif
      vExtWorldPos = (modelMatrix * extWp).xyz;
      `
    );
    shader.fragmentShader =
      `
      varying vec3 vExtWorldPos;
      ` + shader.fragmentShader;
    injectExteriorFogShader(shader, sharedUniforms, 'vExtWorldPos', 'uExtWinter');
  };
  mat.needsUpdate = true;
  return mat;
}

/**
 * Attaches thick procedural bumped snow accumulation + warm train window snow reflections
 * onto any Three.js MeshStandardMaterial (instanced or non-instanced) without extra PointLights.
 */
export function attachSnowAndWindowLight(
  mat,
  sharedUniforms,
  {
    snowThreshold = 0.34,
    snowStrength = 1.0,
    windowLightScale = 1.0,
    worldTrackLocked = true,
    includeWindowGlow = true,
    buryWithWinter = false
  } = {}
) {
  if (!mat) return mat;
  const baseCacheKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.customProgramCacheKey = () =>
    `${baseCacheKey}_snow2_${snowThreshold.toFixed(2)}_${snowStrength.toFixed(2)}_${includeWindowGlow ? 1 : 0}_${worldTrackLocked ? 1 : 0}_${buryWithWinter ? 1 : 0}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowWinter = sharedUniforms.uWinter;
    shader.uniforms.uSnowTime = sharedUniforms.uTime;
    shader.uniforms.uSnowWorldX = sharedUniforms.uWorldXOffset;
    shader.uniforms.uSnowWorldZ = sharedUniforms.uWorldZOffset;
    shader.uniforms.uSnowTrackCurve = sharedUniforms.uTrackCurveParams;

    shader.vertexShader =
      `
      uniform float uSnowWinter;
      varying vec3 vSnowWorldPos;
      varying vec3 vSnowLocalPos;
      varying vec3 vSnowWorldNormal;
      ` + shader.vertexShader;

    if (buryWithWinter) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float floraBury = smoothstep(0.16, 0.70, uSnowWinter);
        transformed.y *= mix(1.0, 0.12, floraBury);
        transformed.y -= 0.48 * floraBury;
        `
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      #include <project_vertex>
      vSnowLocalPos = transformed;
      vec4 snowWp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        snowWp = instanceMatrix * snowWp;
      #endif
      snowWp = modelMatrix * snowWp;
      vSnowWorldPos = snowWp.xyz;

      vec3 snowWn = objectNormal;
      #ifdef USE_INSTANCING
        snowWn = mat3(instanceMatrix) * snowWn;
      #endif
      vSnowWorldNormal = normalize(mat3(modelMatrix) * snowWn);
      `
    );

    shader.fragmentShader =
      `
      uniform float uSnowWinter;
      uniform float uSnowTime;
      uniform float uSnowWorldX;
      uniform float uSnowWorldZ;
      uniform vec3 uSnowTrackCurve;
      varying vec3 vSnowWorldPos;
      varying vec3 vSnowLocalPos;
      varying vec3 vSnowWorldNormal;

      float snowHash3(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float snowNoise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(snowHash3(i + vec3(0,0,0)), snowHash3(i + vec3(1,0,0)), f.x),
              mix(snowHash3(i + vec3(0,1,0)), snowHash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(snowHash3(i + vec3(0,0,1)), snowHash3(i + vec3(1,0,1)), f.x),
              mix(snowHash3(i + vec3(0,1,1)), snowHash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }
      float snowFbm3(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * snowNoise3(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }
      ${includeWindowGlow ? TRAIN_WINDOW_LIGHT_GLSL : ''}
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      #include <roughnessmap_fragment>
      float dynSnowMask = 0.0;
      float snowDriftBreakup = 0.5;
      vec3 snowSamplePos = ${
        worldTrackLocked
          ? 'vec3(vSnowWorldPos.x + uSnowWorldX, vSnowWorldPos.y, vSnowWorldPos.z - uSnowWorldZ)'
          : 'vSnowLocalPos'
      };
      vec3 swN = normalize(vSnowWorldNormal);
      if (uSnowWinter > 0.005) {
        float driftA = snowFbm3(snowSamplePos * 0.24);
        float driftB = snowFbm3(snowSamplePos * 1.15 + vec3(3.1, 0.7, 7.4));
        snowDriftBreakup = driftA;
        float snowBias = (driftA - 0.42) * 0.34 + (driftB - 0.5) * 0.14;
        float upSlope = smoothstep(${snowThreshold.toFixed(3)} - 0.18, ${snowThreshold.toFixed(3)} + 0.28, swN.y + snowBias);
        float winterRamp = smoothstep(0.02, 0.86, uSnowWinter * 1.15 + (driftA - 0.45) * 0.28);
        dynSnowMask = clamp(upSlope * winterRamp * ${snowStrength.toFixed(3)}, 0.0, 1.0);

        vec3 snowCrest = vec3(0.92, 0.95, 1.00);
        vec3 snowHollow = vec3(0.68, 0.78, 0.94);
        vec3 snowCol = mix(snowHollow, snowCrest, smoothstep(0.25, 0.78, driftB));
        ${
          buryWithWinter
            ? `
        float frostFade = smoothstep(0.14, 0.62, uSnowWinter);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.82, 0.90), frostFade * 0.85);
        `
            : ''
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, dynSnowMask);
        roughnessFactor = mix(roughnessFactor, mix(0.62, 0.42, driftB), dynSnowMask * 0.85);
      }
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      #include <emissivemap_fragment>
      if (dynSnowMask > 0.01) {
        float iceSparkle = pow(snowNoise3(snowSamplePos * 6.5 + vec3(0.0, uSnowTime * 0.04, 0.0)), 8.0);
        totalEmissiveRadiance += vec3(0.08, 0.13, 0.24) * dynSnowMask * 0.36;
        totalEmissiveRadiance += vec3(0.85, 0.92, 1.0) * iceSparkle * dynSnowMask * 0.45;
      }
      ${
        includeWindowGlow
          ? `
      float winSpill = computeTrainWindowLight(vSnowWorldPos, uSnowTrackCurve);
      if (winSpill > 0.001) {
        float upBias = clamp(swN.y * 0.90 + 0.14, 0.0, 1.0);
        float softBreakup = 0.78 + 0.35 * snowDriftBreakup;
        float winSnowBoost = mix(0.04, 1.18, dynSnowMask * smoothstep(0.05, 0.70, uSnowWinter));
        totalEmissiveRadiance += vec3(1.48, 0.86, 0.26) * winSpill * upBias * softBreakup * winSnowBoost * ${windowLightScale.toFixed(3)};
      }
      `
          : ''
      }
      `
    );

    injectExteriorFogShader(shader, sharedUniforms, 'vSnowWorldPos', 'uSnowWinter');
  };
  mat.needsUpdate = true;
  return mat;
}

/**
 * Shared Custom GLSL Triplanar / World-Space Multi-Biome Terrain ShaderMaterial.
 * Supports Canyon, Plains, Riverside, Plateau/Woodland, Town + Thick Procedural Snow + Train Window Reflections.
 */
export function createStratifiedRockMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: WORLD_CONFIG.sunDirection.clone() },
      uSunColor: { value: new THREE.Vector3(1.65, 0.86, 0.34) },
      uFogColor: { value: new THREE.Color(WORLD_CONFIG.fogColorHex) },
      uFogDensity: { value: WORLD_CONFIG.exteriorFogDensity },
      uRiverY: { value: WORLD_CONFIG.riverY },
      uTwilight: { value: 0.0 },
      uWinter: { value: 0.0 },
      uTime: { value: 0.0 },
      uWorldXOffset: { value: 0.0 },
      uWorldZOffset: { value: 0.0 },
      uTrackCurveParams: { value: new THREE.Vector3(0, 0, 0) }
    },
    vertexShader: /* glsl */ `
      attribute vec3 aBiome;
      attribute vec2 aSubBiome;
      varying vec3 vWorldPos;
      varying vec3 vTrackPos;
      varying vec3 vWorldNormal;
      varying vec3 vBiome;
      varying vec2 vSubBiome;
      varying float vFogDepth;
      uniform float uWorldXOffset;
      uniform float uWorldZOffset;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vTrackPos = vec3(wp.x + uWorldXOffset, wp.y, wp.z - uWorldZOffset);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vBiome = aBiome;
        vSubBiome = aSubBiome;
        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uRiverY;
      uniform float uTwilight;
      uniform float uWinter;
      uniform float uTime;
      uniform vec3 uTrackCurveParams;

      varying vec3 vWorldPos;
      varying vec3 vTrackPos;
      varying vec3 vWorldNormal;
      varying vec3 vBiome;
      varying vec2 vSubBiome;
      varying float vFogDepth;

      ${AERIAL_FOG_GLSL}

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }
      float fbm3(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise3(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }
      ${TRAIN_WINDOW_LIGHT_GLSL}

      void main() {
        vec3 Nbase = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        float bSum = vBiome.x + vBiome.y + vBiome.z;
        vec3 bw = bSum > 0.01 ? vBiome / bSum : vec3(1.0, 0.0, 0.0);
        float wPlains = clamp(vSubBiome.x, 0.0, 1.0);
        float wRiverFlat = clamp(vSubBiome.y, 0.0, 1.0);

        // Triplanar 3D rock fracture & sedimentary strata in track coordinates
        float nMacro = fbm3(vTrackPos * 0.055);
        float nMicro = fbm3(vTrackPos * 0.38);
        float epsN = 0.07;
        float nX = fbm3((vTrackPos + vec3(epsN, 0.0, 0.0)) * 0.38);
        float nY = fbm3((vTrackPos + vec3(0.0, epsN, 0.0)) * 0.38);
        float nZ = fbm3((vTrackPos + vec3(0.0, 0.0, epsN)) * 0.38);
        vec3 microGrad = vec3(nX - nMicro, nY - nMicro, nZ - nMicro) / epsN;

        float strataCoord = vTrackPos.y * 0.52 + nMacro * 2.6;
        float strataRidge = cos(strataCoord * 3.8) * 0.5 + cos(strataCoord * 9.5) * 0.25;
        vec3 rockGrad = microGrad + vec3(0.0, strataRidge * 0.75, 0.0);

        vec3 Nrock = normalize(Nbase - (rockGrad - Nbase * dot(Nbase, rockGrad)) * 0.85);
        vec3 Ngrass = normalize(Nbase - (microGrad - Nbase * dot(Nbase, microGrad)) * 0.26);

        // Anisotropic wind-swept sastrugi drift relief on snowy ground & plains
        float sastrugi1 = sin(vTrackPos.x * 0.34 + vTrackPos.z * 0.15 + nMacro * 4.2);
        float sastrugi2 = fbm3(vTrackPos * vec3(0.24, 0.16, 0.10));
        float dEps = 0.09;
        float s1x = sin((vTrackPos.x + dEps) * 0.34 + vTrackPos.z * 0.15 + nMacro * 4.2);
        float s1z = sin(vTrackPos.x * 0.34 + (vTrackPos.z + dEps) * 0.15 + nMacro * 4.2);
        float s2x = fbm3((vTrackPos + vec3(dEps, 0.0, 0.0)) * vec3(0.24, 0.16, 0.10));
        float s2z = fbm3((vTrackPos + vec3(0.0, 0.0, dEps)) * vec3(0.24, 0.16, 0.10));
        vec3 sastrugiGrad = vec3((s1x - sastrugi1) * 0.32 + (s2x - sastrugi2) * 1.45, 0.0, (s1z - sastrugi1) * 0.32 + (s2z - sastrugi2) * 1.45) / dEps;
        vec3 snowRelGrad = microGrad * 0.42 + sastrugiGrad * 0.58;
        vec3 Nsnow = normalize(Nbase - (snowRelGrad - Nbase * dot(Nbase, snowRelGrad)) * 0.36);

        float softMix = clamp(bw.y * 0.88 + bw.z * 0.62, 0.0, 1.0);
        vec3 N = normalize(mix(Nrock, Ngrass, softMix * smoothstep(0.35, 0.72, Nbase.y)));

        // 1) Kizil Kanyon: Stratified terracotta cliffs
        float band1 = smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(strataCoord * 2.2));
        float band2 = smoothstep(0.3, 0.7, 0.5 + 0.5 * cos(strataCoord * 5.8 + nMicro * 2.2));
        float band3 = smoothstep(0.35, 0.85, 0.5 + 0.5 * sin(strataCoord * 12.5));
        float fissure = smoothstep(0.22, 0.58, nMicro);

        vec3 umberBasalt = vec3(0.032, 0.015, 0.012);
        vec3 deepTerra   = vec3(0.24, 0.062, 0.025);
        vec3 burntOchre  = vec3(0.48, 0.165, 0.048);
        vec3 buffSand    = vec3(0.70, 0.36, 0.135);

        vec3 canyonCol = mix(deepTerra, burntOchre, band1);
        canyonCol = mix(canyonCol, buffSand, band2 * 0.65);
        canyonCol = mix(canyonCol, deepTerra * 0.65, band3 * 0.38);
        canyonCol = mix(umberBasalt, canyonCol, 0.28 + 0.72 * fissure);

        float flatSlope = smoothstep(0.52, 0.88, Nrock.y);
        canyonCol = mix(canyonCol * 0.88, buffSand * 0.72, flatSlope * 0.42);

        // 2) Green Meadows + Open Plains + Riverside Floodplains
        vec3 deepPineMoss  = vec3(0.024, 0.245, 0.038);
        vec3 sunlitMeadow  = vec3(0.068, 0.445, 0.058);
        vec3 goldenMeadow  = vec3(0.115, 0.540, 0.082);
        vec3 plainsSteppe  = mix(vec3(0.165, 0.340, 0.072), vec3(0.360, 0.380, 0.105), smoothstep(0.28, 0.78, nMicro));
        vec3 riverSiltCol  = mix(vec3(0.22, 0.20, 0.16), vec3(0.13, 0.28, 0.09), smoothstep(uRiverY + 0.6, uRiverY + 4.8, vTrackPos.y));
        vec3 alpineOutcrop = vec3(0.155, 0.175, 0.120);

        float meadowPatch = smoothstep(0.24, 0.76, nMacro);
        vec3 valleyGrass = mix(deepPineMoss, sunlitMeadow, meadowPatch);
        valleyGrass = mix(valleyGrass, goldenMeadow, smoothstep(0.40, 0.85, nMicro) * 0.52);
        valleyGrass = mix(valleyGrass, plainsSteppe, wPlains * 0.78);
        valleyGrass = mix(valleyGrass, riverSiltCol, wRiverFlat * (1.0 - smoothstep(uRiverY + 2.0, uRiverY + 9.5, vTrackPos.y)));
        float valleySteep = 1.0 - smoothstep(0.24, 0.52, Nbase.y);
        vec3 valleyCol = mix(valleyGrass, alpineOutcrop, valleySteep * 0.72);

        // 3) Dag Kasabasi: Lush alpine pasture green + warm mountain stone on steep slopes
        vec3 townPasture = mix(vec3(0.052, 0.340, 0.048), vec3(0.105, 0.460, 0.072), meadowPatch);
        vec3 townStone   = mix(vec3(0.19, 0.175, 0.145), buffSand * 0.48, band1 * 0.45);
        float townSteep  = 1.0 - smoothstep(0.28, 0.58, Nbase.y);
        vec3 townCol = mix(townPasture, townStone, townSteep * 0.72);

        vec3 rockCol = canyonCol * bw.x + valleyCol * bw.y + townCol * bw.z;

        float wetBand = 1.0 - smoothstep(uRiverY - 0.4, uRiverY + 2.2, vTrackPos.y);
        rockCol *= mix(1.0, 0.28, wetBand);

        // 4) Thick Procedural Bumped Winter Snow Blanket (organic strata ledge clinging, zero grid zigzags!)
        float snowMask = 0.0;
        if (uWinter > 0.005) {
          float snowDrift1 = fbm3(vTrackPos * vec3(0.065, 0.035, 0.065));
          float snowDrift2 = fbm3(vTrackPos * 0.44 + vec3(5.2, 1.3, 8.7));
          float aboveWater = smoothstep(uRiverY + 0.15, uRiverY + 2.4, vTrackPos.y);
          float cliffUp = mix(Nbase.y, Nrock.y, 0.78);
          float driftOffset = (snowDrift1 - 0.44) * 0.48 + (snowDrift2 - 0.5) * 0.26 + (nMicro - 0.5) * 0.22 + strataRidge * 0.10;
          float slopeMask = smoothstep(0.24, 0.68, cliffUp + driftOffset);
          float winterEnv = smoothstep(0.02, 0.88, uWinter * 1.18 + (snowDrift1 - 0.44) * 0.35);
          snowMask = clamp(slopeMask * winterEnv * aboveWater, 0.0, 1.0);

          vec3 snowLitTone = mix(vec3(0.84, 0.90, 0.99), vec3(0.96, 0.98, 1.00), smoothstep(0.22, 0.80, snowDrift2));
          rockCol = mix(rockCol, snowLitTone, snowMask);
          N = normalize(mix(N, Nsnow, snowMask * 0.85));
        }

        float NdotL = max(dot(N, L), 0.0);
        float canyonBounce = max(dot(N, vec3(0.65, 0.35, 0.65)), 0.0);
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2) * max(dot(L, -V) * 0.5 + 0.5, 0.0);

        vec3 sunColor = uSunColor;
        vec3 baseShadow = mix(vec3(0.14, 0.085, 0.16), vec3(0.12, 0.14, 0.28), uTwilight);
        vec3 baseSkyTop = mix(vec3(0.18, 0.135, 0.25), vec3(0.20, 0.24, 0.44), uTwilight);
        vec3 skyAmbient = mix(baseShadow, baseSkyTop, N.y * 0.5 + 0.5);
        float greenFactor = clamp(bw.y + bw.z * 0.85, 0.0, 1.0);
        vec3 grassAmb = mix(vec3(0.06, 0.24, 0.08), vec3(0.08, 0.22, 0.20), uTwilight);
        skyAmbient = mix(skyAmbient, grassAmb, greenFactor * 0.55);

        // Cool icy-blue sky shadow scatter inside winter snowdrifts
        vec3 snowShadowTint = mix(vec3(0.24, 0.32, 0.52), vec3(0.16, 0.22, 0.40), uTwilight);
        skyAmbient = mix(skyAmbient, snowShadowTint, snowMask * 0.82);

        vec3 bounceTint = mix(vec3(0.22, 0.095, 0.045), vec3(0.10, 0.12, 0.24), uTwilight);
        bounceTint = mix(bounceTint, vec3(0.16, 0.22, 0.36), snowMask * 0.75);
        vec3 lit = rockCol * (skyAmbient * 0.88 + bounceTint * canyonBounce * 0.55 + sunColor * NdotL * 1.25);

        vec3 rimTint = mix(vec3(0.95, 0.46, 0.15), vec3(0.45, 0.58, 0.95), uTwilight);
        rimTint = mix(rimTint, vec3(0.80, 0.86, 1.02), snowMask * 0.7);
        lit += rimTint * rim * 0.24;

        // Ice-crystal micro-glint sparkles on sunlit winter snow
        if (snowMask > 0.08) {
          float glintCell = pow(noise3(vTrackPos * 5.8 + vec3(0.0, uTime * 0.04, 0.0)), 10.0);
          float specCrystal = pow(max(dot(reflect(-V, N), L), 0.0), 28.0);
          lit += vec3(0.95, 0.98, 1.05) * (glintCell * 0.55 + specCrystal * 0.28) * snowMask * (0.25 + 0.75 * NdotL);
        }

        // Warm amber/gold train window-array light spilling softly onto snow beside the consist
        float winSpill = computeTrainWindowLight(vWorldPos, uTrackCurveParams);
        if (winSpill > 0.001) {
          float upBias = clamp(Nbase.y * 0.85 + 0.18, 0.0, 1.0);
          float driftSoft = 0.78 + 0.34 * nMacro;
          float winWinterScale = mix(0.04, 1.18, snowMask * smoothstep(0.05, 0.70, uWinter));
          lit += vec3(1.52, 0.90, 0.30) * winSpill * upBias * driftSoft * winWinterScale;
        }

        lit = computeAerialFog(
          lit,
          vWorldPos,
          vFogDepth,
          uFogColor,
          uFogDensity,
          uSunDir,
          uTwilight,
          uWinter,
          uRiverY
        );

        gl_FragColor = vec4(lit, 1.0);
      }
    `
  });
}

/**
 * 1. High-Res Craggy Stratified Canyon Terrain (260x260) with Custom GLSL Triplanar Rock Shader
 */
function buildStratifiedCanyon() {
  const size = 390;
  const segs = 260;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getCanyonElevation(x, z));
  }
  geo.computeVertexNormals();

  const rockMat = createStratifiedRockMaterial();

  const canyonMesh = new THREE.Mesh(geo, rockMat);
  canyonMesh.name = 'StratifiedCanyon';
  canyonMesh.receiveShadow = true;
  return { canyonMesh, rockMat };
}

/**
 * Shared Custom GLSL Canyon River Water ShaderMaterial.
 */
export function createRiverWaterMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: WORLD_CONFIG.sunDirection.clone() },
      uFogColor: { value: new THREE.Color(WORLD_CONFIG.fogColorHex) },
      uFogDensity: { value: WORLD_CONFIG.exteriorFogDensity },
      uSkyHorizon: { value: new THREE.Color(0.98, 0.60, 0.34) },
      uSkyRose: { value: new THREE.Color(0.66, 0.32, 0.38) },
      uSkyZenith: { value: new THREE.Color(0.12, 0.14, 0.32) },
      uRiverY: { value: WORLD_CONFIG.riverY },
      uTwilight: { value: 0.0 },
      uWinter: { value: 0.0 },
      uWorldXOffset: { value: 0.0 },
      uWorldZOffset: { value: 0.0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vTrackPos;
      varying vec2 vUv;
      varying float vFogDepth;
      uniform float uWorldXOffset;
      uniform float uWorldZOffset;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vTrackPos = vec3(wp.x + uWorldXOffset, wp.y, wp.z - uWorldZOffset);
        vec4 mvPos = viewMatrix * wp;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyRose;
      uniform vec3 uSkyZenith;
      uniform float uRiverY;
      uniform float uTwilight;
      uniform float uWinter;

      varying vec3 vWorldPos;
      varying vec3 vTrackPos;
      varying vec2 vUv;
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
      float waterHeight(vec2 p, float t) {
        float h = 0.0;
        h += noise(p * 0.34 + vec2(t * 0.38, t * 0.08)) * 0.52;
        h += noise(p * 0.88 - vec2(t * 0.52, -t * 0.18)) * 0.32;
        h += noise(p * 1.95 + vec2(t * 0.72, t * 0.22)) * 0.16;
        return h;
      }

      void main() {
        vec2 wp = vTrackPos.xz;
        float eps = 0.22;
        float hC = waterHeight(wp, uTime);
        float hX = waterHeight(wp + vec2(eps, 0.0), uTime);
        float hZ = waterHeight(wp + vec2(0.0, eps), uTime);
        vec3 N = normalize(vec3((hC - hX) * 0.58, 1.0, (hC - hZ) * 0.58));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 R = reflect(-V, N);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        fresnel = clamp(0.14 + 0.86 * fresnel, 0.0, 1.0);

        // Calm deep teal-indigo water depths + sunset/winter twilight sky reflection
        vec3 deepWater = mix(vec3(0.020, 0.068, 0.115), vec3(0.014, 0.030, 0.078), uTwilight);
        deepWater = mix(deepWater, vec3(0.016, 0.045, 0.095), uWinter * 0.85);
        vec3 skyReflect = mix(uSkyHorizon, uSkyRose, smoothstep(0.02, 0.32, R.y));
        skyReflect = mix(skyReflect, uSkyZenith, smoothstep(0.28, 0.82, R.y));
        vec3 col = mix(deepWater, skyReflect, fresnel);

        float spec = pow(max(dot(R, L), 0.0), 110.0);
        float specBroad = pow(max(dot(R, L), 0.0), 18.0);
        vec3 glintCol = mix(vec3(1.85, 1.15, 0.56), vec3(0.85, 1.05, 1.65), uTwilight);
        glintCol = mix(glintCol, vec3(1.15, 1.28, 1.55), uWinter * 0.65);
        col += glintCol * spec * 2.1;
        col += uSkyHorizon * specBroad * 0.32;

        // Shoreline foam + frosted icy winter shoreline shelf along bank edges (vUv.x in [0..2])
        float bankEdge = 1.0 - abs(vUv.x - 1.0);
        float shoreRipple = 0.5 + 0.5 * sin(wp.y * 0.55 + uTime * 1.45 + hC * 4.5);
        float foamMask = (1.0 - smoothstep(0.01, 0.22, bankEdge)) * smoothstep(0.28, 0.78, shoreRipple);
        float shallowWater = 1.0 - smoothstep(0.0, 0.34, bankEdge);
        col = mix(col, mix(vec3(0.06, 0.16, 0.20), vec3(0.18, 0.28, 0.38), uWinter), shallowWater * 0.32);
        vec3 foamCol = mix(vec3(1.02, 0.90, 0.78), vec3(0.68, 0.76, 0.96), uTwilight);
        foamCol = mix(foamCol, vec3(0.88, 0.94, 1.02), uWinter * 0.85);
        col = mix(col, foamCol, foamMask * 0.62);

        if (uWinter > 0.02) {
          float iceBreakup = noise(wp * 0.28);
          float iceShelf = (1.0 - smoothstep(0.02, 0.20 + iceBreakup * 0.10, bankEdge)) * smoothstep(0.15, 0.85, uWinter);
          vec3 iceCol = mix(vec3(0.74, 0.84, 0.96), vec3(0.92, 0.96, 1.00), iceBreakup);
          col = mix(col, iceCol, iceShelf * 0.72);
        }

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

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

/**
 * 2. Reflective Canyon River at Y = -22.0 with Custom GLSL Flowing Water & Golden Sunset Glints
 */
function buildCanyonRiver() {
  const segX = 180;
  const segW = 24;
  const xMin = -200;
  const xMax = 200;
  const riverHalfW = 19.0;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let ix = 0; ix <= segX; ix++) {
    const ux = ix / segX;
    const x = xMin + ux * (xMax - xMin);
    const zCenter = getRiverCenterZ(x);
    for (let iw = 0; iw <= segW; iw++) {
      const vw = iw / segW;
      const z = zCenter + (vw - 0.5) * riverHalfW * 2.0;
      positions.push(x, WORLD_CONFIG.riverY, z);
      uvs.push(ux * 16.0, vw * 2.0);
    }
  }

  for (let ix = 0; ix < segX; ix++) {
    for (let iw = 0; iw < segW; iw++) {
      const a = ix * (segW + 1) + iw;
      const b = a + 1;
      const c = a + (segW + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const waterMat = createRiverWaterMaterial();

  const riverMesh = new THREE.Mesh(geo, waterMat);
  riverMesh.name = 'CanyonRiver';
  return { riverMesh, waterMat };
}

/**
 * 3. Historic Multi-Arch Stone Viaduct Bridge (Z = -128..+128, viaductDeckY = -1.32, railTopY = -1.18)
 */
function buildStoneViaduct() {
  const viaduct = new THREE.Group();
  viaduct.name = 'StoneViaduct';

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

  const { ballastMat, sleeperMat, steelRailMat } = createBallastAndWoodMaterials();

  const baySpan = 16.0;
  const numArches = 16; // Z = -128 .. +128 (center arch centered at Z = 0!)
  const archCenters = [];
  for (let i = 0; i < numArches; i++) {
    archCenters.push(-120 + i * baySpan);
  }
  const pierZs = [];
  for (let i = 0; i <= numArches; i++) {
    pierZs.push(-128 + i * baySpan);
  }

  const deckY = WORLD_CONFIG.viaductDeckY; // -1.32
  const springY = -8.2;
  const archR = 6.2;
  const bridgeHalfW = 2.55; // total width 5.1m

  // A) Spandrel Arch Module (repeated across all 16 bays)
  const spandrelShape = new THREE.Shape();
  spandrelShape.moveTo(-baySpan / 2, springY);
  spandrelShape.lineTo(-archR, springY);
  const archSegs = 40;
  for (let i = 0; i <= archSegs; i++) {
    const a = Math.PI - (i / archSegs) * Math.PI;
    spandrelShape.lineTo(Math.cos(a) * archR, springY + Math.sin(a) * archR);
  }
  spandrelShape.lineTo(baySpan / 2, springY);
  spandrelShape.lineTo(baySpan / 2, deckY);
  spandrelShape.lineTo(-baySpan / 2, deckY);
  spandrelShape.closePath();

  const spandrelGeo = new THREE.ExtrudeGeometry(spandrelShape, {
    depth: bridgeHalfW * 2 - 0.08,
    curveSegments: 40,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2
  });
  spandrelGeo.translate(0, 0, -(bridgeHalfW - 0.04));
  spandrelGeo.rotateY(Math.PI / 2);
  scaleWorldStoneUVs(spandrelGeo, 0.24);

  for (const az of archCenters) {
    const spandrel = new THREE.Mesh(spandrelGeo, stoneMat);
    spandrel.position.z = az;
    spandrel.castShadow = true;
    spandrel.receiveShadow = true;
    viaduct.add(spandrel);
  }

  // B) Protruding Beveled Voussoir Arch Rings & Carved Keystones (InstancedMesh on both -X and +X faces)
  const voussoirShape = new THREE.Shape();
  voussoirShape.moveTo(-0.38, -0.02);
  voussoirShape.lineTo(0.38, -0.02);
  voussoirShape.lineTo(0.45, 0.62);
  voussoirShape.lineTo(-0.45, 0.62);
  voussoirShape.closePath();
  const voussoirGeo = new THREE.ExtrudeGeometry(voussoirShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 2
  });
  voussoirGeo.translate(0, 0, -0.12);
  voussoirGeo.rotateY(Math.PI / 2);
  scaleWorldStoneUVs(voussoirGeo, 0.35);

  const keystoneShape = new THREE.Shape();
  keystoneShape.moveTo(-0.46, -0.08);
  keystoneShape.lineTo(0.46, -0.08);
  keystoneShape.lineTo(0.58, 0.86);
  keystoneShape.lineTo(-0.58, 0.86);
  keystoneShape.closePath();
  const keystoneGeo = new THREE.ExtrudeGeometry(keystoneShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 3
  });
  keystoneGeo.translate(0, 0, -0.17);
  keystoneGeo.rotateY(Math.PI / 2);
  scaleWorldStoneUVs(keystoneGeo, 0.35);

  const blocksPerArch = 19;
  const voussoirInst = new THREE.InstancedMesh(voussoirGeo, stoneTrimMat, numArches * 2 * (blocksPerArch - 1));
  const keystoneInst = new THREE.InstancedMesh(keystoneGeo, stoneTrimMat, numArches * 2);
  voussoirInst.castShadow = true;
  voussoirInst.receiveShadow = true;
  keystoneInst.castShadow = true;
  keystoneInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  let vIdx = 0;
  let kIdx = 0;
  for (const az of archCenters) {
    for (const side of [-1, 1]) {
      const faceX = side * (bridgeHalfW - 0.02);
      for (let b = 0; b < blocksPerArch; b++) {
        const t = (b + 0.5) / blocksPerArch;
        const a = Math.PI - t * Math.PI;
        const py = springY + Math.sin(a) * archR;
        const pz = az + Math.cos(a) * archR;

        dummy.position.set(faceX, py, pz);
        // Rotate around X so local +Y aligns radially outward from arch center (0, springY, az)
        dummy.rotation.set(-(a - Math.PI / 2), 0, 0);
        dummy.updateMatrix();

        if (b === Math.floor(blocksPerArch / 2)) {
          keystoneInst.setMatrixAt(kIdx++, dummy.matrix);
        } else {
          voussoirInst.setMatrixAt(vIdx++, dummy.matrix);
        }
      }
    }
  }
  voussoirInst.instanceMatrix.needsUpdate = true;
  keystoneInst.instanceMatrix.needsUpdate = true;
  viaduct.add(voussoirInst);
  viaduct.add(keystoneInst);

  // C) Tall Tapering Ashlar Stone Piers anchored firmly into canyon bedrock / riverbed
  for (const pz of pierZs) {
    const terrainY = Math.min(getCanyonElevation(-1.5, pz), getCanyonElevation(1.5, pz), getCanyonElevation(0, pz));
    const baseY = Math.min(springY - 3.5, terrainY - 3.5);
    const pierH = springY - baseY;
    if (pierH <= 0.5) continue;

    // Tapered pier shaft profile in (X_halfwidth, Y) extruded along Z (3.6m -> 4.3m at base)
    const pierZTop = 1.80;
    const pierZBot = 1.80 + Math.min(1.4, pierH * 0.032);
    const pierXTop = bridgeHalfW;
    const pierXBot = bridgeHalfW + Math.min(1.3, pierH * 0.028);

    // Build tapered pier shaft using lofted multi-tier beveled ExtrudeGeometry sections (2 tiers + cutwater plinth)
    const lowerH = pierH * 0.35;
    const upperH = pierH - lowerH;

    // Upper pier shaft
    const upperShape = new THREE.Shape();
    upperShape.moveTo(-pierXTop, -pierZTop);
    upperShape.lineTo(pierXTop, -pierZTop);
    upperShape.lineTo(pierXTop, pierZTop);
    upperShape.lineTo(-pierXTop, pierZTop);
    upperShape.closePath();
    const upperGeo = new THREE.ExtrudeGeometry(upperShape, {
      depth: upperH,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 2
    });
    upperGeo.rotateX(-Math.PI / 2);
    upperGeo.translate(0, springY - upperH, 0);
    scaleWorldStoneUVs(upperGeo, 0.22);

    const upperMesh = new THREE.Mesh(upperGeo, stoneMat);
    upperMesh.castShadow = true;
    upperMesh.receiveShadow = true;
    upperMesh.position.z = pz;
    viaduct.add(upperMesh);

    // Lower stepped cutwater plinth base anchoring deeply into riverbed / cliff
    const lowerShape = new THREE.Shape();
    lowerShape.moveTo(-pierXBot, -pierZBot * 0.72);
    lowerShape.lineTo(0, -pierZBot * 1.15); // pointed upstream/downstream cutwater prow
    lowerShape.lineTo(pierXBot, -pierZBot * 0.72);
    lowerShape.lineTo(pierXBot, pierZBot * 0.72);
    lowerShape.lineTo(0, pierZBot * 1.15);
    lowerShape.lineTo(-pierXBot, pierZBot * 0.72);
    lowerShape.closePath();

    const lowerGeo = new THREE.ExtrudeGeometry(lowerShape, {
      depth: lowerH + 0.15,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 2
    });
    lowerGeo.rotateX(-Math.PI / 2);
    lowerGeo.translate(0, baseY, 0);
    scaleWorldStoneUVs(lowerGeo, 0.22);

    const lowerMesh = new THREE.Mesh(lowerGeo, stoneMat);
    lowerMesh.castShadow = true;
    lowerMesh.receiveShadow = true;
    lowerMesh.position.z = pz;
    viaduct.add(lowerMesh);

    // Overhanging stone impost cornice collar at springY
    const capShape = new THREE.Shape();
    capShape.moveTo(-pierXTop - 0.22, -pierZTop - 0.18);
    capShape.lineTo(pierXTop + 0.22, -pierZTop - 0.18);
    capShape.lineTo(pierXTop + 0.22, pierZTop + 0.18);
    capShape.lineTo(-pierXTop - 0.22, pierZTop + 0.18);
    capShape.closePath();
    const capGeo = new THREE.ExtrudeGeometry(capShape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 2
    });
    capGeo.rotateX(-Math.PI / 2);
    capGeo.translate(0, springY - 0.36, 0);
    scaleWorldStoneUVs(capGeo, 0.28);

    const capMesh = new THREE.Mesh(capGeo, stoneTrimMat);
    capMesh.position.z = pz;
    capMesh.castShadow = true;
    capMesh.receiveShadow = true;
    viaduct.add(capMesh);

    // Vertical pier buttress pilaster rib on both -X and +X faces from plinth up to deck
    const pilasterShape = new THREE.Shape();
    pilasterShape.moveTo(-0.42, 0);
    pilasterShape.lineTo(0.42, 0);
    pilasterShape.lineTo(0.34, 0.24);
    pilasterShape.lineTo(-0.34, 0.24);
    pilasterShape.closePath();
    const pilH = deckY - (springY - upperH);
    const pilGeo = new THREE.ExtrudeGeometry(pilasterShape, {
      depth: pilH,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2
    });
    pilGeo.rotateX(-Math.PI / 2);
    pilGeo.translate(0, springY - upperH, 0);
    scaleWorldStoneUVs(pilGeo, 0.25);

    for (const side of [-1, 1]) {
      const pil = new THREE.Mesh(pilGeo, stoneTrimMat);
      pil.position.set(side * (bridgeHalfW - 0.02), 0, pz);
      pil.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
      pil.castShadow = true;
      pil.receiveShadow = true;
      viaduct.add(pil);
    }
  }

  // D) Continuous Deck Cornice, Corbel Brackets, Low Stone Parapets & Coping Capstones
  const fullLen = WORLD_CONFIG.viaductLength;
  const corniceShape = new THREE.Shape();
  corniceShape.moveTo(-bridgeHalfW - 0.28, deckY - 0.34);
  corniceShape.lineTo(bridgeHalfW + 0.28, deckY - 0.34);
  corniceShape.lineTo(bridgeHalfW + 0.34, deckY);
  corniceShape.lineTo(-bridgeHalfW - 0.34, deckY);
  corniceShape.closePath();
  const corniceGeo = new THREE.ExtrudeGeometry(corniceShape, {
    depth: fullLen,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2
  });
  corniceGeo.translate(0, 0, -fullLen / 2);
  scaleWorldStoneUVs(corniceGeo, 0.28);
  const corniceMesh = new THREE.Mesh(corniceGeo, stoneTrimMat);
  corniceMesh.castShadow = true;
  corniceMesh.receiveShadow = true;
  viaduct.add(corniceMesh);

  // Sculpted stone corbels beneath the overhanging deck cornice (InstancedMesh)
  const corbelShape = new THREE.Shape();
  corbelShape.moveTo(0, 0);
  corbelShape.lineTo(0.28, 0.26);
  corbelShape.lineTo(0.28, 0.44);
  corbelShape.lineTo(0, 0.44);
  corbelShape.closePath();
  const corbelGeo = new THREE.ExtrudeGeometry(corbelShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2
  });
  corbelGeo.translate(0, 0, -0.11);

  const corbelStep = 2.0;
  const corbelCount = Math.floor(fullLen / corbelStep);
  const corbelInst = new THREE.InstancedMesh(corbelGeo, stoneTrimMat, corbelCount * 2);
  corbelInst.castShadow = true;
  corbelInst.receiveShadow = true;
  let cIdx = 0;
  for (let i = 0; i < corbelCount; i++) {
    const cz = -fullLen / 2 + 1.0 + i * corbelStep;
    for (const side of [-1, 1]) {
      dummy.position.set(side * (bridgeHalfW - 0.02), deckY - 0.72, cz);
      dummy.rotation.set(0, side === -1 ? Math.PI : 0, 0);
      dummy.updateMatrix();
      corbelInst.setMatrixAt(cIdx++, dummy.matrix);
    }
  }
  corbelInst.instanceMatrix.needsUpdate = true;
  viaduct.add(corbelInst);

  // Low stone parapet walls & beveled coping capstones along both edges (keeps bogies/skirts visible!)
  const parapetShape = new THREE.Shape();
  parapetShape.moveTo(-0.16, deckY);
  parapetShape.lineTo(0.16, deckY);
  parapetShape.lineTo(0.14, deckY + 0.54);
  parapetShape.lineTo(-0.14, deckY + 0.54);
  parapetShape.closePath();
  const parapetGeo = new THREE.ExtrudeGeometry(parapetShape, {
    depth: fullLen,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2
  });
  parapetGeo.translate(0, 0, -fullLen / 2);
  scaleWorldStoneUVs(parapetGeo, 0.3);

  const copingShape = new THREE.Shape();
  copingShape.moveTo(-0.21, deckY + 0.54);
  copingShape.lineTo(0.21, deckY + 0.54);
  copingShape.lineTo(0.17, deckY + 0.65);
  copingShape.lineTo(-0.17, deckY + 0.65);
  copingShape.closePath();
  const copingGeo = new THREE.ExtrudeGeometry(copingShape, {
    depth: fullLen,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2
  });
  copingGeo.translate(0, 0, -fullLen / 2);
  scaleWorldStoneUVs(copingGeo, 0.35);

  for (const side of [-1, 1]) {
    const px = side * (bridgeHalfW + 0.08);
    const pMesh = new THREE.Mesh(parapetGeo, stoneMat);
    pMesh.position.x = px;
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    viaduct.add(pMesh);

    const cMesh = new THREE.Mesh(copingGeo, stoneTrimMat);
    cMesh.position.x = px;
    cMesh.castShadow = true;
    cMesh.receiveShadow = true;
    viaduct.add(cMesh);
  }

  // E) Ballast Bed, Instanced Wooden Ties, and Vignoles I-Profile Steel Rails (top EXACTLY at railTopY = -1.18)
  const ballastShape = new THREE.Shape();
  ballastShape.moveTo(-1.55, deckY);
  ballastShape.lineTo(1.55, deckY);
  ballastShape.lineTo(1.22, deckY + 0.068);
  ballastShape.lineTo(-1.22, deckY + 0.068);
  ballastShape.closePath();
  const ballastGeo = new THREE.ExtrudeGeometry(ballastShape, {
    depth: fullLen,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.02,
    bevelSegments: 2
  });
  ballastGeo.translate(0, 0, -fullLen / 2);
  scaleWorldStoneUVs(ballastGeo, 0.85);
  const ballastMesh = new THREE.Mesh(ballastGeo, ballastMat);
  ballastMesh.receiveShadow = true;
  viaduct.add(ballastMesh);

  // Beveled Wooden Sleepers / Ties (InstancedMesh)
  const tieShape = new THREE.Shape();
  tieShape.moveTo(-1.14, 0);
  tieShape.lineTo(1.14, 0);
  tieShape.lineTo(1.12, 0.042);
  tieShape.lineTo(-1.12, 0.042);
  tieShape.closePath();
  const tieGeo = new THREE.ExtrudeGeometry(tieShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2
  });
  tieGeo.translate(0, deckY + 0.045, -0.09);
  const tieStep = 0.60;
  const tieCount = Math.floor((fullLen - 2.0) / tieStep);
  const tieInst = new THREE.InstancedMesh(tieGeo, sleeperMat, tieCount);
  tieInst.castShadow = true;
  tieInst.receiveShadow = true;
  for (let i = 0; i < tieCount; i++) {
    dummy.position.set(0, 0, -fullLen / 2 + 1.0 + i * tieStep);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    tieInst.setMatrixAt(i, dummy.matrix);
  }
  tieInst.instanceMatrix.needsUpdate = true;
  viaduct.add(tieInst);

  // Gleaming Vignoles I-Profile Steel Rails (top surface EXACTLY at WORLD_CONFIG.railTopY = -1.18)
  const railBaseY = deckY + 0.085; // -1.235 (just atop sleeper top -1.233)
  const railH = WORLD_CONFIG.railTopY - railBaseY; // 0.055m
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

  const railGeo = new THREE.ExtrudeGeometry(railShape, {
    depth: fullLen,
    bevelEnabled: false
  });
  railGeo.translate(0, 0, -fullLen / 2);

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(railGeo, steelRailMat);
    rail.position.x = side * 0.7175; // 1.435m standard European track gauge
    rail.castShadow = true;
    rail.receiveShadow = true;
    viaduct.add(rail);
  }

  return viaduct;
}

/**
 * Builds the complete Exterior Canyon, River & Multi-Arch Stone Viaduct environment.
 */
export function buildCanyonAndViaduct() {
  const group = new THREE.Group();
  group.name = 'CanyonAndViaduct';

  const { canyonMesh, rockMat } = buildStratifiedCanyon();
  group.add(canyonMesh);

  const { riverMesh, waterMat } = buildCanyonRiver();
  group.add(riverMesh);

  const viaduct = buildStoneViaduct();
  group.add(viaduct);

  return {
    group,
    update(elapsedTime, fogDensity) {
      waterMat.uniforms.uTime.value = elapsedTime;
      if (typeof fogDensity === 'number') {
        waterMat.uniforms.uFogDensity.value = fogDensity;
        rockMat.uniforms.uFogDensity.value = fogDensity;
      }
    }
  };
}
