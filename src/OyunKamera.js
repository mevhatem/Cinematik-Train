import * as THREE from 'three';

export const PLAYABLE_MODES = ['follow', 'cab', 'dining'];

export const CAMERA_VIEWS = {
  follow: {
    id: 'follow',
    label: '3. Şahıs Takip',
    mode: 'exterior',
    showExteriorFX: true,
    anchor: 'dining',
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
    anchor: 'loco',
    fov: 54,
    minDistance: 1.0,
    maxDistance: 2.0,
    minPolarAngle: Math.PI * 0.36,
    maxPolarAngle: Math.PI * 0.64,
    minAzimuthAngle: -0.36,
    maxAzimuthAngle: 0.36,
    // Relative to LocomotivePivot center (-21.4m from hero)
    position: new THREE.Vector3(1.19, 1.94, 4.9),
    target: new THREE.Vector3(1.02, 1.84, 3.4)
  },
  dining: {
    id: 'dining',
    label: 'Restoran Masası',
    mode: 'interior',
    showExteriorFX: false,
    anchor: 'dining',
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
    anchor: 'dining',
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
    anchor: 'dining',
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
    anchor: 'dining',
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
    anchor: 'dining',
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
    anchor: 'dining',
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
 * Playable Multi-Camera System anchored to Articulated Train Cars along Curved Tracks.
 * Transforms cab via locomotive pose and interior views via diningCarGroup rotation.
 */
export function createGameCameraSystem({ camera, controls, scene, setAtmosphereMode, onViewChange }) {
  let activeViewId = 'follow';
  let activeSpec = CAMERA_VIEWS.follow;

  const lastAnchorPos = new THREE.Vector3();
  let lastAnchorYaw = 0;
  let anchorInitialized = false;
  let latestAnchors = null;

  const transition = {
    active: false,
    progress: 0,
    duration: 0.85,
    startPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    goalPos: new THREE.Vector3(),
    goalTarget: new THREE.Vector3()
  };

  const yAxis = new THREE.Vector3(0, 1, 0);
  const tmpGoalPos = new THREE.Vector3();
  const tmpGoalTarget = new THREE.Vector3();
  const deltaPos = new THREE.Vector3();

  function getAnchorPose(spec, anchors) {
    if (spec.anchor === 'loco' && anchors?.locoGroup) {
      return {
        pos: anchors.locoGroup.position,
        yaw: anchors.locoGroup.rotation.y
      };
    }
    if (anchors?.diningCarGroup) {
      return {
        pos: anchors.diningCarGroup.position,
        yaw: anchors.diningCarGroup.rotation.y
      };
    }
    if (spec.anchor === 'loco') {
      return { pos: new THREE.Vector3(0, 0, -21.4), yaw: 0 };
    }
    return { pos: new THREE.Vector3(0, 0, 0), yaw: 0 };
  }

  function transformByPose(localVec, pose, outVec, yawScale = 1.0) {
    outVec.copy(localVec).applyAxisAngle(yAxis, pose.yaw * yawScale).add(pose.pos);
    return outVec;
  }

  function applyOrbitLimits(spec, yawOffset = 0) {
    controls.minDistance = spec.minDistance;
    controls.maxDistance = spec.maxDistance;
    controls.minPolarAngle = spec.minPolarAngle;
    controls.maxPolarAngle = spec.maxPolarAngle;
    if (Number.isFinite(spec.minAzimuthAngle) && Number.isFinite(spec.maxAzimuthAngle)) {
      controls.minAzimuthAngle = spec.minAzimuthAngle + yawOffset;
      controls.maxAzimuthAngle = spec.maxAzimuthAngle + yawOffset;
    } else {
      controls.minAzimuthAngle = spec.minAzimuthAngle;
      controls.maxAzimuthAngle = spec.maxAzimuthAngle;
    }
  }

  function setView(viewId, { instant = false } = {}) {
    const spec = CAMERA_VIEWS[viewId];
    if (!spec) return;

    activeViewId = String(viewId);
    activeSpec = spec;

    setAtmosphereMode(scene, spec.mode);
    camera.fov = spec.fov;
    camera.updateProjectionMatrix();

    const pose = getAnchorPose(spec, latestAnchors);
    lastAnchorPos.copy(pose.pos);
    lastAnchorYaw = pose.yaw;
    anchorInitialized = true;

    const yawScale = activeViewId === 'follow' || activeViewId === '5' ? 0.55 : 1.0;
    applyOrbitLimits(spec, pose.yaw * yawScale);

    transformByPose(spec.position, pose, tmpGoalPos, yawScale);
    transformByPose(spec.target, pose, tmpGoalTarget, yawScale);

    if (instant) {
      transition.active = false;
      camera.position.copy(tmpGoalPos);
      controls.target.copy(tmpGoalTarget);
      controls.update();
    } else {
      transition.active = true;
      transition.progress = 0;
      transition.startPos.copy(camera.position);
      transition.startTarget.copy(controls.target);
      transition.goalPos.copy(tmpGoalPos);
      transition.goalTarget.copy(tmpGoalTarget);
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

  function update(dt, anchors = null) {
    if (anchors) latestAnchors = anchors;
    const pose = getAnchorPose(activeSpec, latestAnchors);

    if (!anchorInitialized) {
      lastAnchorPos.copy(pose.pos);
      lastAnchorYaw = pose.yaw;
      anchorInitialized = true;
    }

    const yawScale = activeViewId === 'follow' || activeViewId === '5' ? 0.55 : 1.0;
    applyOrbitLimits(activeSpec, pose.yaw * yawScale);

    if (transition.active) {
      transition.progress = Math.min(1, transition.progress + dt / transition.duration);
      const t = transition.progress;
      const ease = t * t * (3 - 2 * t);

      // Update live rotated goals so transition lands cleanly inside moving cab or dining salon
      transformByPose(activeSpec.position, pose, tmpGoalPos, yawScale);
      transformByPose(activeSpec.target, pose, tmpGoalTarget, yawScale);
      camera.position.lerpVectors(transition.startPos, tmpGoalPos, ease);
      controls.target.lerpVectors(transition.startTarget, tmpGoalTarget, ease);

      if (transition.progress >= 1) {
        transition.active = false;
      }
    } else {
      // Carry active camera & orbit target seamlessly around curved track bends
      deltaPos.subVectors(pose.pos, lastAnchorPos);
      const dYaw = pose.yaw - lastAnchorYaw;

      if (deltaPos.lengthSq() > 1e-10) {
        camera.position.add(deltaPos);
        controls.target.add(deltaPos);
      }
      if (Math.abs(dYaw) > 1e-7) {
        const effDeltaYaw = activeViewId === 'follow' || activeViewId === '5' ? dYaw * 0.55 : dYaw;
        camera.position.sub(pose.pos).applyAxisAngle(yAxis, effDeltaYaw).add(pose.pos);
        controls.target.sub(pose.pos).applyAxisAngle(yAxis, effDeltaYaw).add(pose.pos);
      }
    }

    lastAnchorPos.copy(pose.pos);
    lastAnchorYaw = pose.yaw;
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
