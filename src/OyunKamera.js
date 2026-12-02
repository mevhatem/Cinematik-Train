import * as THREE from 'three';

export const PLAYABLE_MODES = ['follow', 'cab', 'dining'];

export const CAMERA_VIEWS = {
  follow: {
    id: 'follow',
    label: '3. Şahıs Takip',
    mode: 'exterior',
    showExteriorFX: true,
    fov: 50,
    minDistance: 7.0,
    maxDistance: 75.0,
    minPolarAngle: 0.12,
    maxPolarAngle: Math.PI * 0.82,
    minAzimuthAngle: -Infinity,
    maxAzimuthAngle: Infinity,
    position: new THREE.Vector3(22.0, 4.8, 19.5),
    target: new THREE.Vector3(0.0, 0.8, -5.0)
  },
  cab: {
    id: 'cab',
    label: 'Makinist Kabini',
    mode: 'exterior',
    showExteriorFX: true,
    fov: 54,
    minDistance: 1.0,
    maxDistance: 2.0,
    minPolarAngle: Math.PI * 0.36,
    maxPolarAngle: Math.PI * 0.64,
    minAzimuthAngle: -0.36,
    maxAzimuthAngle: 0.36,
    position: new THREE.Vector3(1.19, 1.94, -16.5),
    target: new THREE.Vector3(1.02, 1.84, -18.0)
  },
  dining: {
    id: 'dining',
    label: 'Restoran Masası',
    mode: 'interior',
    showExteriorFX: false,
    fov: 52,
    minDistance: 0.7,
    maxDistance: 1.75,
    minPolarAngle: Math.PI * 0.34,
    maxPolarAngle: Math.PI * 0.68,
    minAzimuthAngle: 0.05,
    maxAzimuthAngle: 1.15,
    position: new THREE.Vector3(-0.78, 1.21, 0.6),
    target: new THREE.Vector3(-1.38, 1.02, -0.35)
  },
  1: {
    id: '1',
    label: '1 · Koridor',
    mode: 'interior',
    showExteriorFX: false,
    fov: 46,
    minDistance: 0.35,
    maxDistance: 12.0,
    minPolarAngle: 0.12,
    maxPolarAngle: Math.PI * 0.88,
    minAzimuthAngle: -Infinity,
    maxAzimuthAngle: Infinity,
    position: new THREE.Vector3(0.0, 1.38, 5.55),
    target: new THREE.Vector3(0.0, 1.24, -4.2)
  },
  2: {
    id: '2',
    label: '2 · Bölme',
    mode: 'interior',
    showExteriorFX: false,
    fov: 46,
    minDistance: 0.35,
    maxDistance: 12.0,
    minPolarAngle: 0.12,
    maxPolarAngle: Math.PI * 0.88,
    minAzimuthAngle: -Infinity,
    maxAzimuthAngle: Infinity,
    position: new THREE.Vector3(-0.34, 1.24, 1.38),
    target: new THREE.Vector3(0.92, 0.66, -0.04)
  },
  3: {
    id: '3',
    label: '3 · Perde',
    mode: 'interior',
    showExteriorFX: false,
    fov: 46,
    minDistance: 0.35,
    maxDistance: 12.0,
    minPolarAngle: 0.12,
    maxPolarAngle: Math.PI * 0.88,
    minAzimuthAngle: -Infinity,
    maxAzimuthAngle: Infinity,
    position: new THREE.Vector3(-0.18, 1.26, -1.32),
    target: new THREE.Vector3(-1.2, 1.08, -2.5)
  },
  4: {
    id: '4',
    label: '4 · Tavan',
    mode: 'interior',
    showExteriorFX: false,
    fov: 46,
    minDistance: 0.35,
    maxDistance: 12.0,
    minPolarAngle: 0.12,
    maxPolarAngle: Math.PI * 0.88,
    minAzimuthAngle: -Infinity,
    maxAzimuthAngle: Infinity,
    position: new THREE.Vector3(0.82, 2.08, 5.45),
    target: new THREE.Vector3(-0.15, 1.55, -2.6)
  },
  5: {
    id: '5',
    label: '5 · Kanyon',
    mode: 'exterior',
    showExteriorFX: true,
    fov: 52,
    minDistance: 3.0,
    maxDistance: 140.0,
    minPolarAngle: 0.12,
    maxPolarAngle: Math.PI * 0.88,
    minAzimuthAngle: -Infinity,
    maxAzimuthAngle: Infinity,
    position: new THREE.Vector3(46.0, -9.5, 22.0),
    target: new THREE.Vector3(0.0, -3.5, -7.0)
  }
};

/**
 * Playable Multi-Camera System anchored to Floating Origin (trainGroup fixed at Z = 0).
 * Supports smooth 0.85s transitions between follow, cab, dining, and backup 1-5 views.
 */
export function createGameCameraSystem({ camera, controls, scene, setAtmosphereMode, onViewChange }) {
  let activeViewId = 'follow';
  let activeSpec = CAMERA_VIEWS.follow;

  const transition = {
    active: false,
    progress: 0,
    duration: 0.85,
    startPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    goalPos: new THREE.Vector3(),
    goalTarget: new THREE.Vector3()
  };

  function applyOrbitLimits(spec) {
    controls.minDistance = spec.minDistance;
    controls.maxDistance = spec.maxDistance;
    controls.minPolarAngle = spec.minPolarAngle;
    controls.maxPolarAngle = spec.maxPolarAngle;
    controls.minAzimuthAngle = spec.minAzimuthAngle;
    controls.maxAzimuthAngle = spec.maxAzimuthAngle;
  }

  function setView(viewId, { instant = false } = {}) {
    const spec = CAMERA_VIEWS[viewId];
    if (!spec) return;

    activeViewId = String(viewId);
    activeSpec = spec;

    setAtmosphereMode(scene, spec.mode);
    camera.fov = spec.fov;
    camera.updateProjectionMatrix();
    applyOrbitLimits(spec);

    if (instant) {
      transition.active = false;
      camera.position.copy(spec.position);
      controls.target.copy(spec.target);
      controls.update();
    } else {
      transition.active = true;
      transition.progress = 0;
      transition.startPos.copy(camera.position);
      transition.startTarget.copy(controls.target);
      transition.goalPos.copy(spec.position);
      transition.goalTarget.copy(spec.target);
    }

    onViewChange?.(activeViewId, spec);
  }

  function cyclePlayableMode() {
    const idx = PLAYABLE_MODES.indexOf(activeViewId);
    const nextId = idx >= 0 ? PLAYABLE_MODES[(idx + 1) % PLAYABLE_MODES.length] : PLAYABLE_MODES[0];
    setView(nextId);
  }

  controls.addEventListener('start', () => {
    transition.active = false;
  });

  function update(dt) {
    if (transition.active) {
      transition.progress = Math.min(1, transition.progress + dt / transition.duration);
      const t = transition.progress;
      const ease = t * t * (3 - 2 * t);

      camera.position.lerpVectors(transition.startPos, transition.goalPos, ease);
      controls.target.lerpVectors(transition.startTarget, transition.goalTarget, ease);

      if (transition.progress >= 1) {
        transition.active = false;
      }
    }

    controls.update();
  }

  setView('follow', { instant: true });

  return {
    setView,
    cyclePlayableMode,
    update,
    getActiveViewId: () => activeViewId,
    getActiveSpec: () => activeSpec
  };
}
