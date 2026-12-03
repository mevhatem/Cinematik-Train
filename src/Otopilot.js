import * as THREE from 'three';

const CINEMA_SEQUENCE = ['follow', 'dining'];
const CAMERA_HOLD_SECONDS = 52.0;
const CRUISE_TARGET_KMH = 52.0;

/**
 * Autonomous Cinema Autopilot for HUD-free endless journey (sinematik.html).
 * States: CRUISE -> APPROACH -> BOARDING -> DEPART -> CRUISE (infinite loop).
 */
export function createCinemaAutopilot({ trainController, stationSystem, gameCamera, camera, controls } = {}) {
  let state = 'CRUISE';
  let departTimer = 0;
  let departElapsed = 0;
  let whistleBlownForDepart = false;

  // Camera switcher state
  let seqIndex = 0;
  let cameraTimer = 0;
  let settleTimer = 0;
  let followOrbitPhase = 0;
  let userPauseTimer = 0;

  // Majestic high/wide base vector for gentle orbital pan in 'follow' mode
  const baseFollowOffset = new THREE.Vector3(25.0, 6.2, 23.0);
  const tempOffset = new THREE.Vector3();

  if (controls) {
    controls.addEventListener('start', () => {
      userPauseTimer = 5.0;
    });
  }

  function switchCamera(viewId, duration = 2.6) {
    if (!gameCamera) return;
    if (gameCamera.getActiveViewId() !== String(viewId)) {
      gameCamera.setView(viewId, { duration });
      settleTimer = duration + 0.15; // Let gliding camera transition complete before gentle orbital pan
    }
  }

  function computeCruiseRegulator(speedKmh) {
    const err = CRUISE_TARGET_KMH - speedKmh;
    return Math.max(-0.45, Math.min(0.82, 0.458 + err * 0.045));
  }

  function computeApproachRegulator(speedKmh, deltaZ) {
    // Platform spans deltaZ in [-26, +26]; aim to halt cleanly near deltaZ ~ +2.0m
    if (deltaZ <= 3.8) {
      return speedKmh > 0.2 ? -0.45 : -0.25;
    }

    // Target speed curve: v = sqrt(2 * a * d), a = 0.42 m/s^2 -> smooth deceleration
    const distToCenter = Math.max(0, deltaZ - 1.5);
    const targetMs = Math.sqrt(2.0 * 0.42 * distToCenter);
    const targetKmh = Math.min(CRUISE_TARGET_KMH, Math.max(7.5, targetMs / 0.092));

    const err = targetKmh - speedKmh;
    if (err >= 0) {
      return Math.min(0.32, 0.08 + err * 0.025);
    }
    return Math.max(-0.85, Math.min(-0.08, err * 0.048));
  }

  function updateDrivingState(dt) {
    if (!trainController || !stationSystem) return;

    const speedKmh = trainController.getSpeedKmh();
    const st = stationSystem.getNextStationInfo();

    if (state === 'CRUISE') {
      trainController.setRegulator(computeCruiseRegulator(speedKmh));

      if (st.hasTarget && st.state === 'upcoming' && st.deltaZMeters <= 32.0) {
        state = 'APPROACH';
        switchCamera('cab');
      }
    } else if (state === 'APPROACH') {
      if (!st.hasTarget || st.state === 'departed') {
        state = 'CRUISE';
        seqIndex = 0;
        cameraTimer = 0;
        switchCamera(CINEMA_SEQUENCE[seqIndex]);
        return;
      }

      if (st.state === 'boarding' || st.state === 'boarded' || (st.atPlatform && speedKmh < 1.5)) {
        state = 'BOARDING';
        departTimer = 0;
        whistleBlownForDepart = false;
        trainController.setRegulator(-0.25);
        return;
      }

      trainController.setRegulator(computeApproachRegulator(speedKmh, st.deltaZMeters));
    } else if (state === 'BOARDING') {
      trainController.setRegulator(-0.25);

      if (st.state === 'boarded') {
        departTimer += dt;
        if (departTimer >= 1.8) {
          state = 'DEPART';
          departElapsed = 0;
          if (!whistleBlownForDepart) {
            whistleBlownForDepart = true;
            trainController.triggerWhistle(1.5);
          }
        }
      } else if (!st.hasTarget || st.state === 'departed') {
        state = 'CRUISE';
        seqIndex = 0;
        cameraTimer = 0;
        switchCamera(CINEMA_SEQUENCE[seqIndex]);
      }
    } else if (state === 'DEPART') {
      departElapsed += dt;
      // Smoothly advance throttle from stop so steam-departure.wav fires cleanly
      const throttleRamp = Math.min(0.72, 0.22 + departElapsed * 0.28);
      trainController.setRegulator(throttleRamp);

      if (departElapsed >= 3.6 || !st.hasTarget || st.state === 'departed' || st.deltaZMeters < -26.0) {
        state = 'CRUISE';
        seqIndex = 0;
        cameraTimer = 0; // Fresh 52s cinema hold as we clear the station
        switchCamera(CINEMA_SEQUENCE[seqIndex]);
      }
    }
  }

  function updateCameraAutomation(dt) {
    if (!gameCamera) return;

    if (userPauseTimer > 0) {
      userPauseTimer = Math.max(0, userPauseTimer - dt);
    }
    if (settleTimer > 0) {
      settleTimer = Math.max(0, settleTimer - dt);
    }

    // Enter engineer 'cab' ONLY during mountain station approach & passenger boarding
    if (state === 'APPROACH' || state === 'BOARDING') {
      switchCamera('cab');
      cameraTimer = 0;
      seqIndex = 0;
    } else {
      cameraTimer += dt;
      if (cameraTimer >= CAMERA_HOLD_SECONDS) {
        cameraTimer = 0;
        seqIndex = (seqIndex + 1) % CINEMA_SEQUENCE.length;
        switchCamera(CINEMA_SEQUENCE[seqIndex]);
      }
    }

    // Gentle orbital pan while in 'follow' mode after gliding transition settles
    if (gameCamera.getActiveViewId() === 'follow' && settleTimer <= 0 && userPauseTimer <= 0 && camera && controls) {
      followOrbitPhase += dt * 0.11;
      const yaw = Math.sin(followOrbitPhase) * 0.38;
      const bobY = Math.sin(followOrbitPhase * 1.35) * 1.05;

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      tempOffset.set(
        baseFollowOffset.x * cosY - baseFollowOffset.z * sinY,
        baseFollowOffset.y + bobY,
        baseFollowOffset.x * sinY + baseFollowOffset.z * cosY
      );

      const goalPos = controls.target.clone().add(tempOffset);
      camera.position.lerp(goalPos, Math.min(1, dt * 1.6));
    }
  }

  function update(dt) {
    updateDrivingState(dt);
    updateCameraAutomation(dt);
  }

  return {
    update,
    getState: () => state
  };
}
