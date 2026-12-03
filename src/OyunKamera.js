import * as THREE from 'three';

export const PLAYABLE_MODES = ['follow', 'cab', 'dining', 'walk'];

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
    position: new THREE.Vector3(24.5, 6.0, 22.5),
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
  walk: {
    id: 'walk',
    label: 'Vagon İçi Yürü',
    mode: 'interior',
    showExteriorFX: false,
    anchor: 'dining',
    fov: 58,
    minDistance: 0.35,
    maxDistance: 6.0,
    minPolarAngle: 0.12,
    maxPolarAngle: Math.PI * 0.88,
    minAzimuthAngle: -Infinity,
    maxAzimuthAngle: Infinity,
    position: new THREE.Vector3(0.0, 1.46, 4.2),
    target: new THREE.Vector3(0.0, 1.46, 2.2)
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
 * Playable Multi-Camera System with 1st-Person Interior Walk ('walk' mode) + Curved Track Sync.
 */
export function createGameCameraSystem({ camera, controls, scene, setAtmosphereMode, onViewChange }) {
  let activeViewId = 'follow';
  let activeSpec = CAMERA_VIEWS.follow;

  const lastAnchorPos = new THREE.Vector3();
  let lastAnchorYaw = 0;
  let anchorInitialized = false;
  let latestAnchors = null;

  // 1st-Person Interior Walk state in dining-car-local coordinates
  const WALK_EYE_Y = 1.46;
  const walkPos = new THREE.Vector3(0.0, WALK_EYE_Y, 4.2);
  let walkYaw = 0.0; // 0 looks fore (-Z) along aisle
  let walkPitch = 0.0;
  let walkBobPhase = 0.0;
  let walkBobAmp = 0.0;
  const walkKeys = { fwd: false, back: false, left: false, right: false };
  let walkDragging = false;
  let walkLastX = 0;
  let walkLastY = 0;

  const transition = {
    active: false,
    targetViewId: 'follow',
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
  const tmpLocalEye = new THREE.Vector3();
  const tmpLocalLook = new THREE.Vector3();
  const deltaPos = new THREE.Vector3();

  function setWalkKey(e, isDown) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') walkKeys.fwd = isDown;
    else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') walkKeys.back = isDown;
    else if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') walkKeys.left = isDown;
    else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') walkKeys.right = isDown;
  }

  window.addEventListener('keydown', (e) => setWalkKey(e, true));
  window.addEventListener('keyup', (e) => setWalkKey(e, false));

  const domEl = controls?.domElement;
  if (domEl) {
    domEl.addEventListener('pointerdown', (e) => {
      if (activeViewId !== 'walk') return;
      walkDragging = true;
      walkLastX = e.clientX;
      walkLastY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!walkDragging || activeViewId !== 'walk') return;
      const dx = e.clientX - walkLastX;
      const dy = e.clientY - walkLastY;
      walkLastX = e.clientX;
      walkLastY = e.clientY;
      walkYaw -= dx * 0.0042;
      walkPitch = Math.max(-0.96, Math.min(1.13, walkPitch - dy * 0.0038)); // [-55°, +65°]
    });
    const stopWalkLook = () => {
      walkDragging = false;
    };
    window.addEventListener('pointerup', stopWalkLook);
    window.addEventListener('pointercancel', stopWalkLook);
  }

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

  function computeWalkLocalTarget(outVec) {
    const cosP = Math.cos(walkPitch);
    const dirX = -Math.sin(walkYaw) * cosP;
    const dirY = Math.sin(walkPitch);
    const dirZ = -Math.cos(walkYaw) * cosP;
    outVec.set(walkPos.x + dirX * 2.0, walkPos.y + dirY * 2.0, walkPos.z + dirZ * 2.0);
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

  function setView(viewId, { instant = false, duration = 0.85 } = {}) {
    const spec = CAMERA_VIEWS[viewId];
    if (!spec) return;

    activeViewId = String(viewId);
    activeSpec = spec;
    walkDragging = false;

    setAtmosphereMode(scene, spec.mode);
    camera.fov = spec.fov;
    camera.updateProjectionMatrix();

    const pose = getAnchorPose(spec, latestAnchors);
    lastAnchorPos.copy(pose.pos);
    lastAnchorYaw = pose.yaw;
    anchorInitialized = true;

    controls.enabled = activeViewId !== 'walk';

    const yawScale = activeViewId === 'follow' || activeViewId === '5' ? 0.55 : 1.0;
    applyOrbitLimits(spec, pose.yaw * yawScale);

    if (activeViewId === 'walk') {
      transformByPose(walkPos, pose, tmpGoalPos, 1.0);
      computeWalkLocalTarget(tmpLocalLook);
      transformByPose(tmpLocalLook, pose, tmpGoalTarget, 1.0);
    } else {
      transformByPose(spec.position, pose, tmpGoalPos, yawScale);
      transformByPose(spec.target, pose, tmpGoalTarget, yawScale);
    }

    if (instant) {
      transition.active = false;
      transition.targetViewId = activeViewId;
      camera.position.copy(tmpGoalPos);
      controls.target.copy(tmpGoalTarget);
      if (activeViewId === 'walk') {
        camera.lookAt(tmpGoalTarget);
      } else {
        controls.update();
      }
    } else {
      transition.active = true;
      transition.targetViewId = activeViewId;
      transition.progress = 0;
      transition.duration = Math.max(0.05, Number.isFinite(duration) ? duration : 0.85);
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

  function updateWalkMovement(dt) {
    const fwdInput = (walkKeys.fwd ? 1 : 0) - (walkKeys.back ? 1 : 0);
    const strafeInput = (walkKeys.right ? 1 : 0) - (walkKeys.left ? 1 : 0);

    const fwdX = -Math.sin(walkYaw);
    const fwdZ = -Math.cos(walkYaw);
    const rightX = Math.cos(walkYaw);
    const rightZ = -Math.sin(walkYaw);

    let mx = fwdX * fwdInput + rightX * strafeInput;
    let mz = fwdZ * fwdInput + rightZ * strafeInput;
    const len = Math.hypot(mx, mz);

    if (len > 1e-4) {
      mx /= len;
      mz /= len;
      const walkSpeed = 2.1;
      walkPos.x = Math.max(-0.34, Math.min(0.34, walkPos.x + mx * walkSpeed * dt));
      walkPos.z = Math.max(-5.6, Math.min(5.6, walkPos.z + mz * walkSpeed * dt));
      walkBobPhase += dt * 9.2;
      walkBobAmp += (1.0 - walkBobAmp) * Math.min(1, dt * 8.0);
    } else {
      walkBobAmp += (0.0 - walkBobAmp) * Math.min(1, dt * 8.0);
    }
    walkPos.y = WALK_EYE_Y + Math.sin(walkBobPhase) * 0.022 * walkBobAmp;
  }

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

    if (activeViewId === 'walk') {
      updateWalkMovement(dt);
      tmpLocalEye.copy(walkPos);
      computeWalkLocalTarget(tmpLocalLook);
      transformByPose(tmpLocalEye, pose, tmpGoalPos, 1.0);
      transformByPose(tmpLocalLook, pose, tmpGoalTarget, 1.0);

      if (transition.active) {
        transition.progress = Math.min(1, transition.progress + dt / transition.duration);
        const t = transition.progress;
        const ease = t * t * t * (t * (t * 6 - 15) + 10);
        camera.position.lerpVectors(transition.startPos, tmpGoalPos, ease);
        controls.target.lerpVectors(transition.startTarget, tmpGoalTarget, ease);
        camera.lookAt(controls.target);
        if (transition.progress >= 1) transition.active = false;
      } else {
        camera.position.copy(tmpGoalPos);
        controls.target.copy(tmpGoalTarget);
        camera.lookAt(tmpGoalTarget);
      }
    } else {
      if (transition.active) {
        transition.progress = Math.min(1, transition.progress + dt / transition.duration);
        const t = transition.progress;
        const ease = t * t * t * (t * (t * 6 - 15) + 10);

        transformByPose(activeSpec.position, pose, tmpGoalPos, yawScale);
        transformByPose(activeSpec.target, pose, tmpGoalTarget, yawScale);
        camera.position.lerpVectors(transition.startPos, tmpGoalPos, ease);
        controls.target.lerpVectors(transition.startTarget, tmpGoalTarget, ease);

        if (transition.progress >= 1) {
          transition.active = false;
        }
      } else {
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

      controls.update();
    }

    lastAnchorPos.copy(pose.pos);
    lastAnchorYaw = pose.yaw;
  }

  setView('follow', { instant: true });

  return {
    setView,
    cyclePlayableMode,
    update,
    isTransitioning: () => transition.active,
    getTransitionTargetViewId: () => transition.targetViewId,
    getTargetSpec: () => (transition.active ? CAMERA_VIEWS[transition.targetViewId] || activeSpec : activeSpec),
    getActiveViewId: () => activeViewId,
    getActiveSpec: () => activeSpec,
    getWalkLocalPos: () => walkPos.clone()
  };
}
