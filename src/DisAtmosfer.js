import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Shared exterior coordinate & atmosphere contract (starts at phase 0 = Golden Sunset).
 */
export const SEASON_CYCLE_SECONDS = 1800.0;

export const WORLD_CONFIG = {
  railTopY: -1.18,
  viaductDeckY: -1.32,
  riverY: -22.0,
  viaductLength: 260,
  viaductHalfLen: 130,
  sunDirection: new THREE.Vector3(-0.88, 0.14, -0.45).normalize(),
  fogColorHex: 0xf3c18c,
  exteriorFogDensity: 0.0074,
  interiorFogDensity: 0.00038,
  dayCycleSeconds: 360.0,
  seasonCycleSeconds: SEASON_CYCLE_SECONDS
};

// 4 seamless cyclic keyframes for the 360s journey:
// 0.00 Golden Sunset -> 0.25 Starry Indigo Twilight -> 0.50 Misty Peach Dawn -> 0.75 Warm Afternoon -> 1.00 Golden Sunset
const DAY_KEYFRAMES = [
  {
    phase: 0.0,
    zenith: new THREE.Color(0.075, 0.085, 0.24),
    mid: new THREE.Color(0.68, 0.31, 0.36),
    horizon: new THREE.Color(1.0, 0.62, 0.3),
    valley: new THREE.Color(0.56, 0.28, 0.18),
    fogColor: new THREE.Color(0.90, 0.54, 0.27),
    fogDensity: 0.0074,
    sunDir: new THREE.Vector3(-0.88, 0.14, -0.45).normalize(),
    sunColor: new THREE.Color(0xffb563),
    sunIntensity: 3.0,
    sunShaderColor: new THREE.Vector3(1.65, 0.86, 0.34),
    hemiSky: new THREE.Color(0x88649e),
    hemiGround: new THREE.Color(0x8a4526),
    hemiIntensity: 0.58,
    bounceColor: new THREE.Color(0xd9864e),
    bounceIntensity: 0.52,
    cloudLit: new THREE.Color(1.22, 0.88, 0.66),
    cloudMid: new THREE.Color(0.86, 0.54, 0.46),
    cloudShadow: new THREE.Color(0.42, 0.27, 0.38),
    twilightFactor: 0.0,
    starVisibility: 0.0,
    godRayAlpha: 1.0
  },
  {
    phase: 0.25,
    zenith: new THREE.Color(0.024, 0.032, 0.135),
    mid: new THREE.Color(0.145, 0.155, 0.38),
    horizon: new THREE.Color(0.30, 0.25, 0.48),
    valley: new THREE.Color(0.12, 0.12, 0.24),
    fogColor: new THREE.Color(0.255, 0.215, 0.42),
    fogDensity: 0.0070,
    sunDir: new THREE.Vector3(-0.62, 0.34, -0.55).normalize(),
    sunColor: new THREE.Color(0x8fa8ff),
    sunIntensity: 1.55,
    sunShaderColor: new THREE.Vector3(0.74, 0.86, 1.38),
    hemiSky: new THREE.Color(0x5264a8),
    hemiGround: new THREE.Color(0x2a2444),
    hemiIntensity: 0.72,
    bounceColor: new THREE.Color(0x4c5892),
    bounceIntensity: 0.35,
    cloudLit: new THREE.Color(0.56, 0.54, 0.82),
    cloudMid: new THREE.Color(0.32, 0.30, 0.54),
    cloudShadow: new THREE.Color(0.16, 0.16, 0.32),
    twilightFactor: 1.0,
    starVisibility: 1.0,
    godRayAlpha: 0.18
  },
  {
    phase: 0.5,
    zenith: new THREE.Color(0.16, 0.22, 0.44),
    mid: new THREE.Color(0.80, 0.48, 0.50),
    horizon: new THREE.Color(1.02, 0.74, 0.54),
    valley: new THREE.Color(0.68, 0.46, 0.38),
    fogColor: new THREE.Color(0.93, 0.67, 0.50),
    fogDensity: 0.0078,
    sunDir: new THREE.Vector3(0.78, 0.18, -0.52).normalize(),
    sunColor: new THREE.Color(0xffcca0),
    sunIntensity: 2.65,
    sunShaderColor: new THREE.Vector3(1.52, 0.98, 0.58),
    hemiSky: new THREE.Color(0xa088c2),
    hemiGround: new THREE.Color(0x7c5848),
    hemiIntensity: 0.68,
    bounceColor: new THREE.Color(0xe09c74),
    bounceIntensity: 0.48,
    cloudLit: new THREE.Color(1.18, 0.94, 0.82),
    cloudMid: new THREE.Color(0.88, 0.62, 0.58),
    cloudShadow: new THREE.Color(0.46, 0.34, 0.48),
    twilightFactor: 0.18,
    starVisibility: 0.0,
    godRayAlpha: 0.85
  },
  {
    phase: 0.75,
    zenith: new THREE.Color(0.12, 0.26, 0.58),
    mid: new THREE.Color(0.48, 0.54, 0.74),
    horizon: new THREE.Color(0.96, 0.80, 0.56),
    valley: new THREE.Color(0.64, 0.52, 0.38),
    fogColor: new THREE.Color(0.88, 0.73, 0.52),
    fogDensity: 0.0068,
    sunDir: new THREE.Vector3(-0.55, 0.44, -0.45).normalize(),
    sunColor: new THREE.Color(0xffe0a8),
    sunIntensity: 3.1,
    sunShaderColor: new THREE.Vector3(1.62, 1.18, 0.68),
    hemiSky: new THREE.Color(0x9ab8e8),
    hemiGround: new THREE.Color(0x806a48),
    hemiIntensity: 0.72,
    bounceColor: new THREE.Color(0xd8a872),
    bounceIntensity: 0.5,
    cloudLit: new THREE.Color(1.24, 1.14, 0.98),
    cloudMid: new THREE.Color(0.92, 0.82, 0.78),
    cloudShadow: new THREE.Color(0.48, 0.46, 0.62),
    twilightFactor: 0.0,
    starVisibility: 0.0,
    godRayAlpha: 0.72
  }
];

function smoothBlend(t) {
  return t * t * (3 - 2 * t);
}

function smoothstepRange(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 30-minute repeating season curve:
 * - 0..900s: Normal Season (0.0)
 * - 900..1800s: Winter Season (1.0)
 * with smooth ~50s smoothstep crossfade ramps around t = 900s and t = 1800s.
 */
export function computeSeasonWinter(seasonElapsed) {
  const tMod = ((seasonElapsed % SEASON_CYCLE_SECONDS) + SEASON_CYCLE_SECONDS) % SEASON_CYCLE_SECONDS;
  const rampIn = smoothstepRange(875.0, 925.0, tMod);
  const rampOut = 1.0 - smoothstepRange(1750.0, 1800.0, tMod);
  return rampIn * rampOut;
}

const WINTER_DAY_PALETTE = {
  zenith: new THREE.Color(0.032, 0.062, 0.21),
  mid: new THREE.Color(0.24, 0.28, 0.49),
  horizon: new THREE.Color(0.84, 0.72, 0.76),
  valley: new THREE.Color(0.24, 0.29, 0.43),
  fogColor: new THREE.Color(0.69, 0.62, 0.70),
  fogDensity: 0.0076,
  sunColor: new THREE.Color(0xffe1cf),
  sunShaderColor: new THREE.Vector3(1.42, 1.18, 1.05),
  hemiSky: new THREE.Color(0x8da9d8),
  hemiGround: new THREE.Color(0x6c83a6),
  hemiIntensity: 0.78,
  bounceColor: new THREE.Color(0x88a2ce),
  bounceIntensity: 0.56,
  cloudLit: new THREE.Color(1.12, 1.08, 1.18),
  cloudMid: new THREE.Color(0.68, 0.72, 0.88),
  cloudShadow: new THREE.Color(0.26, 0.31, 0.46),
  rayColor: new THREE.Color(0xdce6fa)
};

const WINTER_NIGHT_PALETTE = {
  zenith: new THREE.Color(0.016, 0.028, 0.115),
  mid: new THREE.Color(0.11, 0.15, 0.34),
  horizon: new THREE.Color(0.28, 0.32, 0.52),
  valley: new THREE.Color(0.10, 0.14, 0.26),
  fogColor: new THREE.Color(0.235, 0.275, 0.455),
  fogDensity: 0.0072,
  sunColor: new THREE.Color(0x9eb8ff),
  sunShaderColor: new THREE.Vector3(0.76, 0.90, 1.40),
  hemiSky: new THREE.Color(0x5b73b4),
  hemiGround: new THREE.Color(0x3b4a70),
  hemiIntensity: 0.76,
  bounceColor: new THREE.Color(0x5b72a8),
  bounceIntensity: 0.42,
  cloudLit: new THREE.Color(0.58, 0.64, 0.88),
  cloudMid: new THREE.Color(0.30, 0.35, 0.56),
  cloudShadow: new THREE.Color(0.14, 0.18, 0.34),
  rayColor: new THREE.Color(0x9fb8f2)
};

/**
 * Switches scene FogExp2 density cleanly between dynamic exterior haze and crisp interior dining visibility.
 */
export function setAtmosphereMode(scene, mode = 'exterior') {
  scene.userData.atmosphereMode = mode;
  if (!scene.fog) return;
  const extDensity = scene.userData.currentExteriorFogDensity ?? WORLD_CONFIG.exteriorFogDensity;
  scene.fog.density = mode === 'interior' ? WORLD_CONFIG.interiorFogDensity : extDensity;
}

/**
 * Custom GLSL Sunset/Twilight/Dawn Sky Dome with twinkling twilight stars & solar corona.
 */
function createGoldenSunsetSky(sunDir) {
  const skyGeo = new THREE.SphereGeometry(650, 64, 40);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uTime: { value: 0 },
      uZenithCol: { value: DAY_KEYFRAMES[0].zenith.clone() },
      uMidCol: { value: DAY_KEYFRAMES[0].mid.clone() },
      uHorizonCol: { value: DAY_KEYFRAMES[0].horizon.clone() },
      uValleyCol: { value: DAY_KEYFRAMES[0].valley.clone() },
      uFogColor: { value: DAY_KEYFRAMES[0].fogColor.clone() },
      uStarVisibility: { value: 0.0 },
      uTwilight: { value: 0.0 },
      uWinter: { value: 0.0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform vec3 uZenithCol;
      uniform vec3 uMidCol;
      uniform vec3 uHorizonCol;
      uniform vec3 uValleyCol;
      uniform vec3 uFogColor;
      uniform float uStarVisibility;
      uniform float uTwilight;
      uniform float uWinter;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos - cameraPosition);
        float h = clamp(dir.y, -0.35, 1.0);

        vec3 col = mix(uHorizonCol, uMidCol, smoothstep(0.01, 0.27, h));
        col = mix(col, uZenithCol, smoothstep(0.23, 0.76, h));
        if (h < 0.01) {
          col = mix(uHorizonCol, uValleyCol, smoothstep(0.01, -0.22, h));
        }
        float horizonMist = smoothstep(-0.18, -0.01, h) * (1.0 - smoothstep(-0.01, 0.085, h));
        col = mix(col, uFogColor, horizonMist * 0.48);

        // Solar Mie corona & glowing disc (softens gracefully into gentle lunar halo at twilight & frost-rose in winter)
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float dayWarmth = 1.0 - uTwilight * 0.78;
        float horizonGlow = pow(sunDot, 3.0) * (1.0 - smoothstep(0.0, 0.55, abs(h - 0.08)));
        vec3 hGlowTint = mix(vec3(1.10, 0.62, 0.26), vec3(0.86, 0.62, 0.74), uWinter);
        col += hGlowTint * horizonGlow * 0.72 * dayWarmth;

        float corona = pow(sunDot, 14.0) * 0.85 + pow(sunDot, 72.0) * 1.45;
        vec3 warmCorona = mix(vec3(1.45, 0.90, 0.48), vec3(1.22, 1.12, 1.28), uWinter);
        vec3 coronaTint = mix(warmCorona, vec3(0.55, 0.65, 1.05), uTwilight);
        col += coronaTint * corona * mix(1.0, 0.42, uTwilight);

        float disc = smoothstep(0.9986, 0.9996, sunDot);
        vec3 warmDisc = mix(vec3(3.2, 2.3, 1.35), vec3(2.4, 2.35, 2.55), uWinter);
        vec3 discTint = mix(warmDisc, vec3(1.5, 1.65, 2.2), uTwilight);
        col += discTint * disc;

        // Soft twinkling twilight stars in upper sky dome
        if (uStarVisibility > 0.01 && dir.y > 0.04) {
          vec2 starUv = vec2(atan(dir.z, dir.x) * 28.0, asin(clamp(dir.y, 0.0, 1.0)) * 46.0);
          vec2 cell = floor(starUv);
          vec2 local = fract(starUv) - 0.5;
          float rnd = hash(cell);
          if (rnd > 0.88) {
            vec2 off = vec2(hash(cell + 13.7) - 0.5, hash(cell + 29.3) - 0.5) * 0.52;
            float dist = length(local - off);
            float twinkle = 0.62 + 0.38 * sin(uTime * (2.2 + rnd * 3.5) + rnd * 40.0);
            float starCore = smoothstep(0.11, 0.015, dist) * twinkle * smoothstep(0.04, 0.32, dir.y);
            vec3 starCol = mix(vec3(0.85, 0.92, 1.0), vec3(1.0, 0.92, 0.78), fract(rnd * 17.3));
            col += starCol * starCore * uStarVisibility * 1.45;
          }
        }

        if (dir.y > 0.01) {
          vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.4 + vec2(uTime * 0.0025, 0.0);
          float c = fbm(cloudUv * vec2(1.4, 2.8));
          float cloudMask = smoothstep(0.50, 0.80, c) * smoothstep(0.02, 0.16, dir.y) * (1.0 - smoothstep(0.35, 0.8, dir.y));
          vec3 cloudLit = mix(uMidCol * 0.95, uHorizonCol * 1.18, pow(sunDot, 2.0));
          col = mix(col, cloudLit, cloudMask * 0.34);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'GoldenSunsetSky';
  skyMesh.frustumCulled = false;
  return { skyMesh, skyMat };
}

/**
 * Clearly visible Volumetric GLSL God-Ray / Sunbeam Shafts piercing diagonally through
 * the viaduct arches into the misty canyon valley and river.
 */
function createVolumetricGodRays(sunDir) {
  const group = new THREE.Group();
  group.name = 'VolumetricGodRays';

  const shaftMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xffbd66) },
      uAlphaScale: { value: 1.0 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uAlphaScale;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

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
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float viewFade = pow(abs(dot(normalize(vWorldNormal), viewDir)), 1.05);
        viewFade = smoothstep(0.06, 0.65, viewFade);

        float edgeX = pow(sin(vUv.x * 3.14159265), 1.85);
        float lengthFade = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.05, vUv.y);

        float streak1 = noise(vec2(vUv.x * 11.0 + uTime * 0.035, vUv.y * 1.8 - uTime * 0.015));
        float streak2 = noise(vec2(vUv.x * 24.0 - uTime * 0.025, vUv.y * 2.8));
        float rays = 0.28 + 0.72 * pow(streak1 * 0.65 + streak2 * 0.35, 1.25);

        float alpha = edgeX * lengthFade * viewFade * rays * 0.24 * uAlphaScale;
        gl_FragColor = vec4(uColor * alpha * 1.55, alpha);
      }
    `
  });

  const buildCurvedShaftGeo = (widthTop, widthBot, length) => {
    const segX = 18;
    const segY = 16;
    const pos = [];
    const uvs = [];
    const idx = [];
    for (let iy = 0; iy <= segY; iy++) {
      const v = iy / segY;
      const w = widthTop * (1 - v) + widthBot * v;
      const y = (0.5 - v) * length;
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        const x = (u - 0.5) * w;
        const bowZ = Math.sin(u * Math.PI) * 1.5;
        pos.push(x, y, bowZ);
        uvs.push(u, 1 - v);
      }
    }
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iy * (segX + 1) + ix;
        const b = a + 1;
        const c = a + (segX + 1);
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  };

  const rayDir = new THREE.Vector3(-sunDir.x, -0.38, -sunDir.z).normalize();
  const downRef = new THREE.Vector3(0, -1, 0);
  const alignQuat = new THREE.Quaternion().setFromUnitVectors(downRef, rayDir);

  const shaftSpecs = [
    { pos: [4, -9.5, -28], wt: 4.5, wb: 11.5, len: 38, rotY: 0.2 },
    { pos: [5, -9.0, -14], wt: 5.0, wb: 12.5, len: 40, rotY: -0.15 },
    { pos: [6, -8.5, 1.5], wt: 5.5, wb: 13.5, len: 42, rotY: 0.25 },
    { pos: [5, -9.5, 16], wt: 4.8, wb: 12.0, len: 38, rotY: -0.2 },
    { pos: [2, -8.0, -44], wt: 5.5, wb: 14.0, len: 42, rotY: 0.1 },
    { pos: [5, -9.0, -14], wt: 5.0, wb: 12.5, len: 40, rotY: 1.05 },
    { pos: [6, -8.5, 1.5], wt: 5.5, wb: 13.5, len: 42, rotY: -1.1 },
    { pos: [4, -9.5, -28], wt: 4.5, wb: 11.5, len: 38, rotY: 1.15 }
  ];

  for (const s of shaftSpecs) {
    const geo = buildCurvedShaftGeo(s.wt, s.wb, s.len);
    const mesh = new THREE.Mesh(geo, shaftMat);
    mesh.position.set(s.pos[0], s.pos[1], s.pos[2]);
    mesh.quaternion.copy(alignQuat);
    mesh.rotateY(s.rotY);
    group.add(mesh);
  }

  return { group, shaftMat };
}

function createValleyMistLayers() {
  const group = new THREE.Group();
  group.name = 'ValleyMistLayers';

  const mistMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xe59b5c) }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vWorldPos;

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
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.02;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 centered = vUv - vec2(0.5);
        float radial = 1.0 - smoothstep(0.18, 0.5, length(centered));
        float n = fbm(vWorldPos.xz * 0.018 + vec2(uTime * 0.015, -uTime * 0.01));
        float wisp = smoothstep(0.28, 0.78, n);
        float distFade = 1.0 - smoothstep(70.0, 260.0, length(cameraPosition - vWorldPos));
        float alpha = radial * wisp * distFade * 0.28;
        gl_FragColor = vec4(uColor, alpha);
      }
    `
  });

  const planeGeo = new THREE.PlaneGeometry(340, 340, 1, 1);
  planeGeo.rotateX(-Math.PI / 2);
  planeGeo.computeBoundingBox();
  planeGeo.computeBoundingSphere();

  for (const yLevel of [-19.5, -14.8]) {
    const layer = new THREE.Mesh(planeGeo, mistMat);
    layer.position.y = yLevel;
    group.add(layer);
  }

  return { group, mistMat };
}

function createCanyonDustParticles() {
  const count = 420;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 90;
    positions[i * 3 + 1] = -18 + Math.random() * 28;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 140;
    phases[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xffcf82) }
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute float aPhase;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.25 + aPhase) * 1.4;
        p.y += cos(uTime * 0.3 + aPhase * 1.3) * 0.8;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        float dist = -mvPos.z;
        vAlpha = smoothstep(85.0, 10.0, dist) * (0.4 + 0.4 * sin(uTime * 1.2 + aPhase));
        gl_PointSize = clamp(120.0 / max(1.0, dist), 1.5, 4.5);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(uColor * glow, glow * vAlpha * 0.55);
      }
    `
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'CanyonDustMotes';
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius += 3.0;
  points.frustumCulled = true;
  return { points, mat };
}

/**
 * 3D Volumetric Stylized Cloud Banks (InstancedMesh) with Fresnel edge fade & dynamic day-cycle colors.
 */
function createVolumetricClouds(sunDir) {
  const rawGeo = new THREE.SphereGeometry(1.0, 20, 14);
  const pos = rawGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const bump = 1.0 + 0.12 * Math.sin(x * 3.1 + y * 2.4) * Math.cos(z * 2.9);
    const flatY = y < 0 ? y * 0.58 : y * 0.90;
    pos.setXYZ(i, x * bump, flatY * bump, z * bump);
  }
  rawGeo.deleteAttribute('uv');
  rawGeo.deleteAttribute('normal');
  const geo = mergeVertices(rawGeo, 1e-4);
  rawGeo.dispose();
  geo.computeVertexNormals();

  const cloudMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDir.clone() },
      uHorizonCol: { value: DAY_KEYFRAMES[0].fogColor.clone() },
      uCloudLit: { value: DAY_KEYFRAMES[0].cloudLit.clone() },
      uCloudMid: { value: DAY_KEYFRAMES[0].cloudMid.clone() },
      uCloudShadow: { value: DAY_KEYFRAMES[0].cloudShadow.clone() }
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vDist;
      void main() {
        vec4 localPos = vec4(position, 1.0);
        vec3 localN = normal;
        #ifdef USE_INSTANCING
          localPos = instanceMatrix * localPos;
          localN = normalize(mat3(instanceMatrix) * localN);
        #endif
        localPos.y += sin(uTime * 0.35 + localPos.x * 0.02 + localPos.z * 0.02) * 0.8;
        vec4 wp = modelMatrix * localPos;
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * localN);
        vec4 mvPos = viewMatrix * wp;
        vDist = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uHorizonCol;
      uniform vec3 uCloudLit;
      uniform vec3 uCloudMid;
      uniform vec3 uCloudShadow;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vDist;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        float topMix = smoothstep(-0.35, 0.72, N.y);
        float sunWrap = clamp(dot(N, L) * 0.55 + 0.45, 0.0, 1.0);
        float rim = pow(max(dot(-V, L), 0.0), 4.0) * (1.0 - abs(dot(N, V)));

        vec3 col = mix(uCloudShadow, uCloudMid, smoothstep(0.05, 0.55, topMix * 0.7 + sunWrap * 0.3));
        col = mix(col, uCloudLit, smoothstep(0.38, 0.92, topMix * 0.6 + sunWrap * 0.55));
        col += uCloudLit * rim * 0.36;

        float distFade = smoothstep(260.0, 560.0, vDist);
        col = mix(col, uHorizonCol, distFade * 0.35);

        float viewDot = abs(dot(N, V));
        float edgeAlpha = pow(viewDot, 1.35);
        float alpha = smoothstep(0.04, 0.75, edgeAlpha) * 0.90;

        gl_FragColor = vec4(col, alpha);
      }
    `
  });

  const clusterCount = 28;
  const puffsPerCluster = 6;
  const totalPuffs = clusterCount * puffsPerCluster;
  const cloudInst = new THREE.InstancedMesh(geo, cloudMat, totalPuffs);
  cloudInst.name = 'VolumetricClouds';
  cloudInst.frustumCulled = true;

  const dummy = new THREE.Object3D();
  let seed = 19.37;
  const rand = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  let idx = 0;
  for (let c = 0; c < clusterCount; c++) {
    const baseAngle = (c / clusterCount) * Math.PI * 2.0 + (rand() - 0.5) * 0.16;
    const radius = 220.0 + rand() * 200.0;
    const cx = Math.cos(baseAngle) * radius;
    const cz = Math.sin(baseAngle) * radius;
    const cy = 46.0 + rand() * 82.0;
    const clusterScale = 1.0 + rand() * 0.85;

    for (let p = 0; p < puffsPerCluster; p++) {
      const puffAngle = (p / puffsPerCluster) * Math.PI * 2.0 + rand() * 0.4;
      const spread = p === 0 ? 0.0 : (8.0 + rand() * 14.0) * clusterScale;
      const px = cx + Math.cos(puffAngle) * spread;
      const pz = cz + Math.sin(puffAngle) * spread;
      const py = cy + (p === 0 ? 4.5 : (rand() - 0.35) * 6.5) * clusterScale;

      const sx = (p === 0 ? 18.0 : 10.0 + rand() * 9.0) * clusterScale;
      const sy = (p === 0 ? 10.5 : 6.0 + rand() * 5.0) * clusterScale;
      const sz = (p === 0 ? 15.0 : 9.0 + rand() * 8.0) * clusterScale;

      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, rand() * Math.PI * 2.0, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      cloudInst.setMatrixAt(idx++, dummy.matrix);
    }
  }
  cloudInst.instanceMatrix.needsUpdate = true;
  cloudInst.computeBoundingBox();
  cloudInst.computeBoundingSphere();
  if (cloudInst.boundingSphere) {
    cloudInst.boundingSphere.radius += 28.0; // Cover shader Y drift & cluster puff extents
  }

  return { cloudInst, cloudMat };
}

/**
 * Sets up Exterior Atmosphere + 360s Slow Peaceful Time-of-Day Cycle starting at phase 0 (Golden Sunset).
 */
export function createExteriorAtmosphere(scene, { seasonTimeOffset = 0.0 } = {}) {
  const sunDir = WORLD_CONFIG.sunDirection.clone().normalize();
  let defaultSeasonOffset = Number.isFinite(seasonTimeOffset) ? seasonTimeOffset : 0.0;

  scene.background = new THREE.Color(0x281b2d);
  scene.fog = new THREE.FogExp2(WORLD_CONFIG.fogColorHex, WORLD_CONFIG.exteriorFogDensity);
  scene.userData.currentExteriorFogDensity = WORLD_CONFIG.exteriorFogDensity;

  const { skyMesh, skyMat } = createGoldenSunsetSky(sunDir);
  scene.add(skyMesh);

  const { cloudInst, cloudMat } = createVolumetricClouds(sunDir);
  scene.add(cloudInst);

  const { group: godRayGroup, shaftMat } = createVolumetricGodRays(sunDir);
  scene.add(godRayGroup);

  const { group: valleyMistGroup, mistMat } = createValleyMistLayers();
  scene.add(valleyMistGroup);

  const { points: dustPoints, mat: dustMat } = createCanyonDustParticles();
  scene.add(dustPoints);

  const sunLight = new THREE.DirectionalLight(0xffb563, 3.0);
  sunLight.position.copy(sunDir).multiplyScalar(115);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 25;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.camera.left = -48;
  sunLight.shadow.camera.right = 48;
  sunLight.shadow.camera.top = 34;
  sunLight.shadow.camera.bottom = -42;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight);

  const canyonHemi = new THREE.HemisphereLight(0x88649e, 0x8a4526, 0.58);
  scene.add(canyonHemi);

  const canyonBounce = new THREE.DirectionalLight(0xd9864e, 0.52);
  canyonBounce.position.set(52, 16, 42);
  scene.add(canyonBounce);

  const dayState = {
    dayPhase: 0.0,
    seasonWinter: 0.0,
    seasonSeconds: 0.0,
    twilightFactor: 0.0,
    starVisibility: 0.0,
    sunDir: sunDir.clone(),
    sunShaderColor: DAY_KEYFRAMES[0].sunShaderColor.clone(),
    fogColor: DAY_KEYFRAMES[0].fogColor.clone(),
    fogDensity: WORLD_CONFIG.exteriorFogDensity,
    skyZenith: DAY_KEYFRAMES[0].zenith.clone(),
    skyMid: DAY_KEYFRAMES[0].mid.clone(),
    skyHorizon: DAY_KEYFRAMES[0].horizon.clone()
  };

  const wValleyTmp = new THREE.Color();
  const wCloudLitTmp = new THREE.Color();
  const wCloudMidTmp = new THREE.Color();
  const wCloudShadowTmp = new THREE.Color();
  const wSunColTmp = new THREE.Color();
  const wHemiSkyTmp = new THREE.Color();
  const wHemiGndTmp = new THREE.Color();
  const wBounceColTmp = new THREE.Color();
  const wZenithTmp = new THREE.Color();
  const wMidTmp = new THREE.Color();
  const wHorizonTmp = new THREE.Color();
  const wFogColTmp = new THREE.Color();
  const wRayColTmp = new THREE.Color();
  const wSunShaderTmp = new THREE.Vector3();

  function sampleDayCycle(elapsedTime, activeSeasonOffset = defaultSeasonOffset) {
    const phase = ((elapsedTime % WORLD_CONFIG.dayCycleSeconds) / WORLD_CONFIG.dayCycleSeconds + 1.0) % 1.0;
    const scaled = phase * DAY_KEYFRAMES.length;
    const i0 = Math.floor(scaled) % DAY_KEYFRAMES.length;
    const i1 = (i0 + 1) % DAY_KEYFRAMES.length;
    const t = smoothBlend(scaled - Math.floor(scaled));

    const k0 = DAY_KEYFRAMES[i0];
    const k1 = DAY_KEYFRAMES[i1];

    const seasonElapsed = elapsedTime + activeSeasonOffset;
    const seasonMod = ((seasonElapsed % SEASON_CYCLE_SECONDS) + SEASON_CYCLE_SECONDS) % SEASON_CYCLE_SECONDS;
    const w = computeSeasonWinter(seasonElapsed);
    dayState.seasonWinter = w;
    dayState.seasonSeconds = seasonMod;

    dayState.dayPhase = phase;
    dayState.twilightFactor = k0.twilightFactor + (k1.twilightFactor - k0.twilightFactor) * t;
    dayState.starVisibility = k0.starVisibility + (k1.starVisibility - k0.starVisibility) * t;
    dayState.sunDir.lerpVectors(k0.sunDir, k1.sunDir, t).normalize();
    dayState.sunShaderColor.lerpVectors(k0.sunShaderColor, k1.sunShaderColor, t);
    dayState.fogColor.lerpColors(k0.fogColor, k1.fogColor, t);
    dayState.fogDensity = k0.fogDensity + (k1.fogDensity - k0.fogDensity) * t;

    dayState.skyZenith.lerpColors(k0.zenith, k1.zenith, t);
    dayState.skyMid.lerpColors(k0.mid, k1.mid, t);
    dayState.skyHorizon.lerpColors(k0.horizon, k1.horizon, t);

    wValleyTmp.lerpColors(k0.valley, k1.valley, t);
    wCloudLitTmp.lerpColors(k0.cloudLit, k1.cloudLit, t);
    wCloudMidTmp.lerpColors(k0.cloudMid, k1.cloudMid, t);
    wCloudShadowTmp.lerpColors(k0.cloudShadow, k1.cloudShadow, t);
    wSunColTmp.lerpColors(k0.sunColor, k1.sunColor, t);
    let sunInt = k0.sunIntensity + (k1.sunIntensity - k0.sunIntensity) * t;
    wHemiSkyTmp.lerpColors(k0.hemiSky, k1.hemiSky, t);
    wHemiGndTmp.lerpColors(k0.hemiGround, k1.hemiGround, t);
    let hemiInt = k0.hemiIntensity + (k1.hemiIntensity - k0.hemiIntensity) * t;
    wBounceColTmp.lerpColors(k0.bounceColor, k1.bounceColor, t);
    let bounceInt = k0.bounceIntensity + (k1.bounceIntensity - k0.bounceIntensity) * t;
    wRayColTmp.copy(wSunColTmp);

    if (w > 0.0001) {
      const tw = dayState.twilightFactor;
      const wpDay = WINTER_DAY_PALETTE;
      const wpNight = WINTER_NIGHT_PALETTE;

      wZenithTmp.lerpColors(wpDay.zenith, wpNight.zenith, tw);
      wMidTmp.lerpColors(wpDay.mid, wpNight.mid, tw);
      wHorizonTmp.lerpColors(wpDay.horizon, wpNight.horizon, tw);
      wFogColTmp.lerpColors(wpDay.fogColor, wpNight.fogColor, tw);

      dayState.skyZenith.lerp(wZenithTmp, w);
      dayState.skyMid.lerp(wMidTmp, w);
      dayState.skyHorizon.lerp(wHorizonTmp, w);
      dayState.fogColor.lerp(wFogColTmp, w);

      const wFogDensity = wpDay.fogDensity + (wpNight.fogDensity - wpDay.fogDensity) * tw;
      dayState.fogDensity = dayState.fogDensity + (wFogDensity - dayState.fogDensity) * w;

      wValleyTmp.lerp(wFogColTmp.copy(wpDay.valley).lerp(wpNight.valley, tw), w);
      wSunShaderTmp.lerpVectors(wpDay.sunShaderColor, wpNight.sunShaderColor, tw);
      dayState.sunShaderColor.lerp(wSunShaderTmp, w);

      wCloudLitTmp.lerp(wFogColTmp.copy(wpDay.cloudLit).lerp(wpNight.cloudLit, tw), w);
      wCloudMidTmp.lerp(wFogColTmp.copy(wpDay.cloudMid).lerp(wpNight.cloudMid, tw), w);
      wCloudShadowTmp.lerp(wFogColTmp.copy(wpDay.cloudShadow).lerp(wpNight.cloudShadow, tw), w);

      wSunColTmp.lerp(wFogColTmp.copy(wpDay.sunColor).lerp(wpNight.sunColor, tw), w);
      sunInt = sunInt * (1.0 - w * 0.14);

      wHemiSkyTmp.lerp(wFogColTmp.copy(wpDay.hemiSky).lerp(wpNight.hemiSky, tw), w);
      wHemiGndTmp.lerp(wFogColTmp.copy(wpDay.hemiGround).lerp(wpNight.hemiGround, tw), w);
      const wHemiInt = wpDay.hemiIntensity + (wpNight.hemiIntensity - wpDay.hemiIntensity) * tw;
      hemiInt = hemiInt + (wHemiInt - hemiInt) * w;

      wBounceColTmp.lerp(wFogColTmp.copy(wpDay.bounceColor).lerp(wpNight.bounceColor, tw), w);
      const wBounceInt = wpDay.bounceIntensity + (wpNight.bounceIntensity - wpDay.bounceIntensity) * tw;
      bounceInt = bounceInt + (wBounceInt - bounceInt) * w;

      wRayColTmp.lerp(wFogColTmp.copy(wpDay.rayColor).lerp(wpNight.rayColor, tw), w);
    }

    // Sky & Cloud uniforms
    skyMat.uniforms.uSunDir.value.copy(dayState.sunDir);
    skyMat.uniforms.uZenithCol.value.copy(dayState.skyZenith);
    skyMat.uniforms.uMidCol.value.copy(dayState.skyMid);
    skyMat.uniforms.uHorizonCol.value.copy(dayState.skyHorizon);
    skyMat.uniforms.uValleyCol.value.copy(wValleyTmp);
    skyMat.uniforms.uFogColor.value.copy(dayState.fogColor);
    skyMat.uniforms.uStarVisibility.value = dayState.starVisibility;
    skyMat.uniforms.uTwilight.value = dayState.twilightFactor;
    skyMat.uniforms.uWinter.value = w;

    cloudMat.uniforms.uSunDir.value.copy(dayState.sunDir);
    cloudMat.uniforms.uHorizonCol.value.copy(dayState.fogColor);
    cloudMat.uniforms.uCloudLit.value.copy(wCloudLitTmp);
    cloudMat.uniforms.uCloudMid.value.copy(wCloudMidTmp);
    cloudMat.uniforms.uCloudShadow.value.copy(wCloudShadowTmp);

    // Scene Fog & Lights
    scene.fog.color.copy(dayState.fogColor);
    scene.userData.currentExteriorFogDensity = dayState.fogDensity;
    if (scene.userData.atmosphereMode !== 'interior') {
      scene.fog.density = dayState.fogDensity;
    }

    sunLight.position.copy(dayState.sunDir).multiplyScalar(115);
    sunLight.color.copy(wSunColTmp);
    sunLight.intensity = sunInt;

    canyonHemi.color.copy(wHemiSkyTmp);
    canyonHemi.groundColor.copy(wHemiGndTmp);
    canyonHemi.intensity = hemiInt;

    canyonBounce.color.copy(wBounceColTmp);
    canyonBounce.intensity = bounceInt;

    shaftMat.uniforms.uColor.value.copy(wRayColTmp);
    shaftMat.uniforms.uAlphaScale.value = (k0.godRayAlpha + (k1.godRayAlpha - k0.godRayAlpha) * t) * (1.0 - w * 0.12);
    mistMat.uniforms.uColor.value.copy(dayState.fogColor);
    dustMat.uniforms.uColor.value.copy(wRayColTmp);
    dustPoints.visible = isExteriorDustVisible && w < 0.85;
  }

  let isExteriorDustVisible = true;

  return {
    sunLight,
    canyonHemi,
    canyonBounce,
    skyMesh,
    cloudInst,
    godRayGroup,
    valleyMistGroup,
    dustPoints,
    setSeasonTimeOffset(offsetSec) {
      if (Number.isFinite(offsetSec)) defaultSeasonOffset = offsetSec;
    },
    getExteriorFogDensity: () => scene.userData.currentExteriorFogDensity ?? dayState.fogDensity,
    getDayState: () => dayState,
    update(elapsedTime, isExterior = true, overrideSeasonOffset = null) {
      isExteriorDustVisible = isExterior;
      sampleDayCycle(elapsedTime, overrideSeasonOffset !== null ? overrideSeasonOffset : defaultSeasonOffset);
      skyMat.uniforms.uTime.value = elapsedTime;
      cloudMat.uniforms.uTime.value = elapsedTime;
      cloudInst.rotation.y = elapsedTime * 0.0042;
      cloudInst.visible = isExterior;
      shaftMat.uniforms.uTime.value = elapsedTime;
      mistMat.uniforms.uTime.value = elapsedTime;
      dustMat.uniforms.uTime.value = elapsedTime;
      godRayGroup.visible = isExterior;
      valleyMistGroup.visible = isExterior;
    }
  };
}
