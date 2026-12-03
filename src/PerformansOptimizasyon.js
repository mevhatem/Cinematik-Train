const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'alphaMap',
  'aoMap',
  'bumpMap'
];

/**
 * Detects PC vs Mobile/Narrow-Touch profile for pixel ratio, sun shadow resolution, and half-res bloom.
 */
export function detectDeviceProfile() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isMobileUA = /Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const hasTouch =
    typeof window !== 'undefined' &&
    ((typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || 'ontouchstart' in window);
  const minViewport =
    typeof window !== 'undefined' ? Math.min(window.innerWidth || 1280, window.innerHeight || 720) : 1280;
  const isMobile = Boolean(isMobileUA || (hasTouch && minViewport <= 900));

  return {
    isMobile,
    maxPixelRatio: isMobile ? 1.0 : 1.5,
    sunShadowSize: isMobile ? 512 : 1024,
    bloomScale: 0.5
  };
}

/**
 * Caps WebGLRenderer pixelRatio cleanly according to device profile without altering color/tone mapping.
 */
export function applyRendererOptimization(renderer, profile) {
  if (!renderer || !profile) return 1.0;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const clamped = Math.min(dpr, profile.maxPixelRatio);
  renderer.setPixelRatio(clamped);
  return clamped;
}

/**
 * Disables PointLight shadow casting across the scene and tunes ONLY the primary Golden Sun DirectionalLight shadow map.
 */
export function optimizeSceneShadows(scene, profile) {
  if (!scene || !profile) return;

  let primarySunAssigned = false;

  scene.traverse((obj) => {
    if (obj.isPointLight) {
      obj.castShadow = false;
      if (obj.shadow && obj.shadow.map) {
        obj.shadow.map.dispose();
        obj.shadow.map = null;
      }
      return;
    }

    if (obj.isDirectionalLight) {
      if (obj.castShadow && !primarySunAssigned) {
        primarySunAssigned = true;
        const targetSize = profile.sunShadowSize;
        if (obj.shadow && (obj.shadow.mapSize.x !== targetSize || obj.shadow.mapSize.y !== targetSize)) {
          obj.shadow.mapSize.set(targetSize, targetSize);
          if (obj.shadow.map) {
            obj.shadow.map.dispose();
            obj.shadow.map = null;
          }
        }
      } else {
        obj.castShadow = false;
      }
    }
  });
}

/**
 * Runs UnrealBloomPass at half resolution without modifying threshold, strength, or radius.
 * Must be invoked AFTER composer.setSize(w, h) on init and on resize.
 */
export function applyHalfResBloom(bloomPass, width, height, scale = 0.5) {
  if (!bloomPass) return;
  const scaledW = Math.max(1, Math.floor(width * scale));
  const scaledH = Math.max(1, Math.floor(height * scale));
  bloomPass.setSize(scaledW, scaledH);
}

function isShared(item, sharedSet) {
  if (!item || !sharedSet) return false;
  if (typeof sharedSet.has === 'function') return sharedSet.has(item);
  if (sharedSet.geometries?.has?.(item)) return true;
  if (sharedSet.materials?.has?.(item)) return true;
  if (sharedSet.textures?.has?.(item)) return true;
  return false;
}

/**
 * Safely disposes chunk-owned geometries and non-shared materials/textures when unloading streamed chunks.
 */
export function disposeObjectResources(root, sharedSet) {
  if (!root) return;

  const disposeMaterial = (mat) => {
    if (!mat || isShared(mat, sharedSet)) return;
    for (const key of TEXTURE_KEYS) {
      const tex = mat[key];
      if (tex && !isShared(tex, sharedSet)) {
        tex.dispose();
      }
    }
    mat.dispose();
  };

  root.traverse((obj) => {
    if (obj.isMesh || obj.isInstancedMesh || obj.isPoints || obj.isLine || obj.isLineSegments) {
      if (obj.geometry && !isShared(obj.geometry, sharedSet)) {
        obj.geometry.dispose();
      }
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) disposeMaterial(m);
      } else if (obj.material) {
        disposeMaterial(obj.material);
      }
    }
    if (obj.isPointLight && obj.shadow && obj.shadow.map) {
      obj.shadow.map.dispose();
      obj.shadow.map = null;
    }
  });
}

/**
 * Smart Interior / Exterior Load Balancer:
 * Renders high-poly interior geometry only when camera is interior, transitioning to interior,
 * or within 7.5m of the dining car; otherwise swaps to the lightweight warm exterior glow backing.
 */
export function updateDiningInteriorVisibility({
  camera,
  diningCarGroup,
  activeSpec,
  targetSpec = null,
  isTransitioning = false,
  interiorGroups = [],
  exteriorGlowGroup = null,
  distanceThreshold = 7.5
} = {}) {
  const isInteriorActive = activeSpec?.mode === 'interior';
  const isTransitioningToInterior = Boolean(isTransitioning && targetSpec?.mode === 'interior');
  const dist = camera && diningCarGroup ? camera.position.distanceTo(diningCarGroup.position) : Infinity;
  const showHighPoly = isInteriorActive || isTransitioningToInterior || dist <= distanceThreshold;

  for (const grp of interiorGroups) {
    if (grp) grp.visible = showHighPoly;
  }
  if (exteriorGlowGroup) {
    exteriorGlowGroup.visible = !showHighPoly;
  }
  return showHighPoly;
}

/**
 * Exposes read-only window.__TRAIN_PERF__ live diagnostics getter for QA & runtime profiling.
 */
export function attachPerfTelemetry(renderer, scene, profile, bloomPass, extraStatsProvider = null) {
  renderer.info.autoReset = false;

  if (typeof window !== 'undefined') {
    Object.defineProperty(window, '__TRAIN_PERF__', {
      configurable: true,
      enumerable: true,
      get() {
        let pointLightShadowCount = 0;
        if (scene) {
          scene.traverse((obj) => {
            if (obj.isPointLight && obj.castShadow) {
              pointLightShadowCount += 1;
            }
          });
        }
        const extra = typeof extraStatsProvider === 'function' ? extraStatsProvider() : extraStatsProvider;

        return {
          isMobile: Boolean(profile?.isMobile),
          pixelRatio: renderer.getPixelRatio(),
          sunShadowSize: profile?.sunShadowSize ?? 0,
          pointLightShadowCount,
          bloomWidth: bloomPass?.renderTargetBright?.width ?? 0,
          bloomHeight: bloomPass?.renderTargetBright?.height ?? 0,
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          activeChunks: extra?.activeChunks ?? 0,
          disposedChunks: extra?.disposedChunks ?? 0,
          interiorHighPolyVisible: Boolean(extra?.interiorHighPolyVisible)
        };
      }
    });
  }

  return {
    beginFrame() {
      renderer.info.reset();
    }
  };
}
