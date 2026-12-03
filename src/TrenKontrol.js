/**
 * Train Driving Controller:
 * - Heavy steam locomotive momentum (W = throttle up, S = throttle down / air brakes)
 * - Speed conversion: speedMs = speedKmh * 0.092 (0..100 km/s -> 0..9.2 m/s)
 * - Steam Whistle (B key or HUD button, minimum 1.2s plume + real audio via SesSistemi)
 * - Departure steam burst when accelerating from a stop
 * - Delegates all audio playback and mute state to soundSystem (SesSistemi.js)
 */
export function createTrainController({ onWhistleChange, soundSystem } = {}) {
  let regulator = 0.35; // [-1.0 = full air brake .. +1.0 = full steam throttle]
  let speedKmh = 34.0;  // scenic cruise on load (~3.13 m/s)
  let whistleTimer = 0;
  let whistleActive = false;
  let armedDepartureSteam = false;

  const keys = { w: false, s: false, b: false };
  let hudWhistleHeld = false;
  let hudEls = null;
  let drivingKeysEnabled = true;

  function triggerWhistle(duration = 1.2) {
    soundSystem?.playWhistle?.();
    whistleTimer = Math.max(whistleTimer, duration);
    if (!whistleActive) {
      whistleActive = true;
      onWhistleChange?.(true);
    }
  }

  function setRegulator(val) {
    regulator = Math.max(-1.0, Math.min(1.0, Number(val) || 0));
  }

  function playStationChime() {
    soundSystem?.playStationChime?.();
  }

  function toggleMute() {
    return soundSystem?.toggleMute?.() ?? false;
  }

  function isMuted() {
    return soundSystem?.isMuted?.() ?? false;
  }

  function onKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if ((e.key === 'w' || e.key === 'W') && drivingKeysEnabled) {
      soundSystem?.unlock?.();
      keys.w = true;
    } else if ((e.key === 's' || e.key === 'S') && drivingKeysEnabled) {
      soundSystem?.unlock?.();
      keys.s = true;
    } else if (e.key === 'b' || e.key === 'B') {
      soundSystem?.unlock?.();
      if (!keys.b) {
        keys.b = true;
        triggerWhistle(1.2);
      }
    }
  }

  function onKeyUp(e) {
    if (e.key === 'w' || e.key === 'W') keys.w = false;
    else if (e.key === 's' || e.key === 'S') keys.s = false;
    else if (e.key === 'b' || e.key === 'B') keys.b = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function bindHud(elements) {
    hudEls = elements;
    if (!hudEls) return;

    if (hudEls.leverTrack) {
      const updateFromPointer = (clientY) => {
        const rect = hudEls.leverTrack.getBoundingClientRect();
        const t = 1.0 - (clientY - rect.top) / Math.max(1, rect.height);
        setRegulator(t * 2.0 - 1.0);
      };

      let dragging = false;
      hudEls.leverTrack.addEventListener('pointerdown', (e) => {
        soundSystem?.unlock?.();
        dragging = true;
        hudEls.leverTrack.setPointerCapture(e.pointerId);
        updateFromPointer(e.clientY);
      });
      hudEls.leverTrack.addEventListener('pointermove', (e) => {
        if (dragging) updateFromPointer(e.clientY);
      });
      const stopDrag = () => {
        dragging = false;
      };
      hudEls.leverTrack.addEventListener('pointerup', stopDrag);
      hudEls.leverTrack.addEventListener('pointercancel', stopDrag);
    }

    if (hudEls.whistleBtn) {
      hudEls.whistleBtn.addEventListener('pointerdown', () => {
        soundSystem?.unlock?.();
        hudWhistleHeld = true;
        triggerWhistle(1.2);
      });
      const releaseWhistle = () => {
        hudWhistleHeld = false;
      };
      hudEls.whistleBtn.addEventListener('pointerup', releaseWhistle);
      hudEls.whistleBtn.addEventListener('pointerleave', releaseWhistle);
      hudEls.whistleBtn.addEventListener('pointercancel', releaseWhistle);
    }
  }

  function updateHud() {
    if (!hudEls) return;

    if (hudEls.speedValue) {
      hudEls.speedValue.textContent = Math.round(speedKmh).toString().padStart(2, '0');
    }
    if (hudEls.needle) {
      const deg = -120 + (speedKmh / 100.0) * 240;
      hudEls.needle.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    }
    if (hudEls.statusBadge) {
      let label = 'SEYİR';
      let cls = 'cruise';
      if (speedKmh < 0.4 && regulator <= 0.02) {
        label = 'DURDU';
        cls = 'stopped';
      } else if (regulator < -0.05) {
        label = 'FREN';
        cls = 'brake';
      } else if (regulator > 0.65) {
        label = 'TAM GAZ';
        cls = 'throttle';
      } else if (regulator > 0.05) {
        label = 'GAZ';
        cls = 'throttle';
      }
      hudEls.statusBadge.textContent = label;
      hudEls.statusBadge.dataset.state = cls;
    }
    if (hudEls.leverKnob) {
      const pct = (1.0 - regulator) * 0.5 * 100;
      hudEls.leverKnob.style.top = `${pct.toFixed(1)}%`;
    }
    if (hudEls.leverFill) {
      if (regulator >= 0) {
        hudEls.leverFill.style.top = `${((1.0 - regulator) * 50).toFixed(1)}%`;
        hudEls.leverFill.style.height = `${(regulator * 50).toFixed(1)}%`;
        hudEls.leverFill.dataset.mode = 'throttle';
      } else {
        hudEls.leverFill.style.top = '50%';
        hudEls.leverFill.style.height = `${(Math.abs(regulator) * 50).toFixed(1)}%`;
        hudEls.leverFill.dataset.mode = 'brake';
      }
    }
    if (hudEls.whistleBtn) {
      hudEls.whistleBtn.classList.toggle('active', whistleActive);
    }
  }

  function update(dt) {
    if (keys.w) regulator = Math.min(1.0, regulator + 0.85 * dt);
    if (keys.s) regulator = Math.max(-1.0, regulator - 1.05 * dt);

    if (speedKmh < 1.5) {
      armedDepartureSteam = true;
    }

    if (armedDepartureSteam && regulator > 0.05) {
      armedDepartureSteam = false;
      soundSystem?.playDepartureSteam?.();
    }

    if (regulator >= 0) {
      const tractive = regulator * 10.5;
      const rolling = speedKmh > 0.1 ? 0.35 : 0.0;
      const drag = rolling + 0.065 * speedKmh + 0.0004 * speedKmh * speedKmh;
      speedKmh = Math.max(0.0, Math.min(100.0, speedKmh + (tractive - drag) * dt));
    } else {
      const brakeDecel = Math.abs(regulator) * 26.0 + 0.6;
      speedKmh = Math.max(0.0, speedKmh - brakeDecel * dt);
    }

    if (keys.b || hudWhistleHeld) {
      whistleTimer = Math.max(whistleTimer, 0.25);
    } else if (whistleTimer > 0) {
      whistleTimer = Math.max(0, whistleTimer - dt);
    }

    const nextWhistle = whistleTimer > 0 || keys.b || hudWhistleHeld;
    if (nextWhistle !== whistleActive) {
      whistleActive = nextWhistle;
      onWhistleChange?.(whistleActive);
    }

    updateHud();
  }

  function setDrivingKeysEnabled(enabled) {
    drivingKeysEnabled = Boolean(enabled);
    if (!drivingKeysEnabled) {
      keys.w = false;
      keys.s = false;
    }
  }

  return {
    update,
    bindHud,
    setRegulator,
    setDrivingKeysEnabled,
    triggerWhistle,
    playStationChime,
    toggleMute,
    isMuted,
    getSpeedKmh: () => speedKmh,
    getSpeedMs: () => speedKmh * 0.092,
    getRegulator: () => regulator,
    isWhistleActive: () => whistleActive
  };
}
