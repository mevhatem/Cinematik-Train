import * as THREE from 'three';

/**
 * Shared Phase 2 exterior coordinate & atmosphere contract.
 */
export const WORLD_CONFIG = {
  railTopY: -1.18,
  viaductDeckY: -1.32,
  riverY: -22.0,
  viaductLength: 260,
  viaductHalfLen: 130,
  sunDirection: new THREE.Vector3(-0.88, 0.14, -0.45).normalize(),
  fogColorHex: 0xc97b42,
  exteriorFogDensity: 0.0046,
  interiorFogDensity: 0.00038
};

/**
 * Switches scene FogExp2 density cleanly between dramatic exterior canyon mist
 * and crisp interior dining car visibility.
 */
export function setAtmosphereMode(scene, mode = 'exterior') {
  if (!scene.fog) return;
  scene.fog.density =
    mode === 'interior' ? WORLD_CONFIG.interiorFogDensity : WORLD_CONFIG.exteriorFogDensity;
}

/**
 * Custom GLSL Golden Hour Sunset Sky Dome (indigo zenith -> crimson mid-sky -> blazing amber horizon + solar corona).
 */
function createGoldenSunsetSky(sunDir) {
  const skyGeo = new THREE.SphereGeometry(650, 64, 40);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone() },
      uTime: { value: 0 }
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

        vec3 zenithCol = vec3(0.025, 0.022, 0.11);    // deep dusk indigo-violet
        vec3 midSkyCol = vec3(0.34, 0.078, 0.125);    // warm crimson-plum
        vec3 horizonCol = vec3(0.98, 0.44, 0.13);     // blazing amber-gold horizon
        vec3 valleyCol = vec3(0.36, 0.15, 0.068);     // warm canyon lower mist

        vec3 col = mix(horizonCol, midSkyCol, smoothstep(0.02, 0.28, h));
        col = mix(col, zenithCol, smoothstep(0.24, 0.78, h));
        if (h < 0.02) {
          col = mix(horizonCol, valleyCol, smoothstep(0.02, -0.22, h));
        }

        // Solar Mie corona & glowing sunset disc aligned with uSunDir
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float horizonGlow = pow(sunDot, 3.0) * (1.0 - smoothstep(0.0, 0.55, abs(h - 0.08)));
        col += vec3(1.15, 0.50, 0.14) * horizonGlow * 0.8;

        float corona = pow(sunDot, 14.0) * 0.85 + pow(sunDot, 72.0) * 1.45;
        col += vec3(1.45, 0.84, 0.38) * corona;

        float disc = smoothstep(0.9986, 0.9996, sunDot);
        col += vec3(3.2, 2.2, 1.2) * disc;

        if (dir.y > 0.01) {
          vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.4 + vec2(uTime * 0.0025, 0.0);
          float c = fbm(cloudUv * vec2(1.4, 2.8));
          float cloudMask = smoothstep(0.48, 0.78, c) * smoothstep(0.01, 0.14, dir.y) * (1.0 - smoothstep(0.35, 0.8, dir.y));
          vec3 cloudLit = mix(vec3(0.45, 0.16, 0.15), vec3(1.38, 0.76, 0.35), pow(sunDot, 2.2));
          col = mix(col, cloudLit, cloudMask * 0.52);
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
      uColor: { value: new THREE.Color(0xffbd66) }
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
        // Smooth grazing-angle Fresnel fade so sheet edges never look flat
        float viewFade = pow(abs(dot(normalize(vWorldNormal), viewDir)), 1.05);
        viewFade = smoothstep(0.06, 0.65, viewFade);

        // Bell-shaped lateral fade + smooth top/bottom falloff
        float edgeX = pow(sin(vUv.x * 3.14159265), 1.85);
        float lengthFade = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.05, vUv.y);

        // Multi-frequency crepuscular ray streaks along the shaft axis
        float streak1 = noise(vec2(vUv.x * 11.0 + uTime * 0.035, vUv.y * 1.8 - uTime * 0.015));
        float streak2 = noise(vec2(vUv.x * 24.0 - uTime * 0.025, vUv.y * 2.8));
        float rays = 0.28 + 0.72 * pow(streak1 * 0.65 + streak2 * 0.35, 1.25);

        float alpha = edgeX * lengthFade * viewFade * rays * 0.24;
        gl_FragColor = vec4(uColor * alpha * 1.55, alpha);
      }
    `
  });

  // Curved open ray sheet (18x16) so rays stay soft & volumetric from every orbit angle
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
    return geo;
  };

  // Dramatic diagonal crepuscular slant streaming from behind the viaduct arches down onto the river
  const rayDir = new THREE.Vector3(-sunDir.x, -0.38, -sunDir.z).normalize();
  const downRef = new THREE.Vector3(0, -1, 0);
  const alignQuat = new THREE.Quaternion().setFromUnitVectors(downRef, rayDir);

  // Position beams directly piercing through the central arches (z = -32, -16, 0, +16)
  const shaftSpecs = [
    { pos: [4, -9.5, -28], wt: 4.5, wb: 11.5, len: 38, rotY: 0.2 },
    { pos: [5, -9.0, -14], wt: 5.0, wb: 12.5, len: 40, rotY: -0.15 },
    { pos: [6, -8.5, 1.5], wt: 5.5, wb: 13.5, len: 42, rotY: 0.25 },
    { pos: [5, -9.5, 16], wt: 4.8, wb: 12.0, len: 38, rotY: -0.2 },
    { pos: [2, -8.0, -44], wt: 5.5, wb: 14.0, len: 42, rotY: 0.1 },
    // Cross-angled sister sheets so beams stay visible cleanly from Preset 5 & side orbits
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

/**
 * Soft drifting golden valley mist veils pooling near the canyon floor (Y = -21 to -12)
 * around the lower viaduct piers and riverbanks.
 */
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
      uColor: { value: new THREE.Color(0xd98b4e) }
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
        vec2 center = vUv - vec2(0.5);
        float radial = smoothstep(0.5, 0.12, length(center));
        float cloud = fbm(vWorldPos.xz * 0.035 + vec2(uTime * 0.018, -uTime * 0.008));
        float alpha = radial * smoothstep(0.32, 0.78, cloud) * 0.16;
        gl_FragColor = vec4(uColor, alpha);
      }
    `
  });

  // High-subdivision gently undulating mist sheet (zero flat rigid look)
  const buildMistGeo = (w, d) => {
    const geo = new THREE.PlaneGeometry(w, d, 24, 24);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, Math.sin(x * 0.06) * Math.cos(z * 0.06) * 0.9);
    }
    return geo;
  };

  for (const layer of [
    { y: -19.2, w: 170, d: 130, x: -6, z: -6 },
    { y: -15.5, w: 150, d: 110, x: -12, z: -12 }
  ]) {
    const m = new THREE.Mesh(buildMistGeo(layer.w, layer.d), mistMat);
    m.position.set(layer.x, layer.y, layer.z);
    group.add(m);
  }

  return { group, mistMat };
}

/**
 * Subtle golden canyon dust / mist motes drifting gently in the sunset light.
 */
function createCanyonDustParticles() {
  const count = 850;
  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 120;
    positions[i * 3 + 1] = WORLD_CONFIG.riverY + 1.5 + Math.random() * 28;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 130;
    scales[i] = 0.6 + Math.random() * 1.6;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xffca7a) }
    },
    vertexShader: /* glsl */ `
      attribute float aScale;
      uniform float uTime;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.18 + position.z * 0.1) * 1.4;
        p.y += cos(uTime * 0.14 + position.x * 0.08) * 0.8;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((130.0 * aScale) / max(1.0, -mvPos.z), 1.5, 7.0);
        vAlpha = smoothstep(140.0, 20.0, -mvPos.z) * 0.45;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float r = dot(c, c);
        if (r > 0.25) discard;
        float glow = exp(-r * 14.0);
        gl_FragColor = vec4(uColor * glow, glow * vAlpha);
      }
    `
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'CanyonDustMotes';
  return { points, mat };
}

/**
 * Sets up Golden Hour Exterior Atmosphere (sky dome, FogExp2, backlit directional sun,
 * canyon hemisphere bounce, volumetric god-rays, valley mist veils, and golden dust motes).
 */
export function createExteriorAtmosphere(scene) {
  const sunDir = WORLD_CONFIG.sunDirection.clone().normalize();

  scene.background = new THREE.Color(0x1f1421);
  scene.fog = new THREE.FogExp2(WORLD_CONFIG.fogColorHex, WORLD_CONFIG.exteriorFogDensity);

  const { skyMesh, skyMat } = createGoldenSunsetSky(sunDir);
  scene.add(skyMesh);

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

  return {
    sunLight,
    canyonHemi,
    canyonBounce,
    skyMesh,
    godRayGroup,
    valleyMistGroup,
    dustPoints,
    update(elapsedTime, isExterior = true) {
      skyMat.uniforms.uTime.value = elapsedTime;
      shaftMat.uniforms.uTime.value = elapsedTime;
      mistMat.uniforms.uTime.value = elapsedTime;
      dustMat.uniforms.uTime.value = elapsedTime;
      // Hide exterior-only mist veils & shafts when camera is inside the dining car
      godRayGroup.visible = isExterior;
      valleyMistGroup.visible = isExterior;
    }
  };
}
