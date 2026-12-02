const BASE = import.meta.env.BASE_URL;

const SOUND_URLS = {
  whistle01: `${BASE}sounds/whistle-01.wav`,
  whistle02: `${BASE}sounds/whistle-02.wav`,
  whistle03: `${BASE}sounds/whistle-03.wav`,
  steamDeparture: `${BASE}sounds/steam-departure.wav`,
  railLoop: `${BASE}sounds/rail-loop.mp3`,
  brakeShort: `${BASE}sounds/brake-short.mp3`,
  brakeLong: `${BASE}sounds/brake-long.mp3`,
};

const WHISTLE_KEYS = ['whistle01', 'whistle02', 'whistle03'];

export function createSoundSystem() {
  let ctx = null;
  let filterNode = null;
  let masterGain = null;
  let muted = false;

  const rawArrayBuffers = new Map();
  const decodedBuffers = new Map();
  const decodingKeys = new Set();

  // Persistent looping nodes
  let railSource = null;
  let railGain = null;
  let brakeLongSource = null;
  let brakeLongGain = null;

  // One-shot tracking
  let whistleIndex = 0;
  let lastWhistleTime = -10;
  let activeWhistle = null; // { source, gain }
  let activeDeparture = null; // { source, gain }
  let brakeShortActive = false;
  let lastBrakeShortTime = -10;
  let wasBraking = false;
  let lastIsInterior = null;

  // Preload raw bytes immediately without creating AudioContext yet (avoids browser autoplay warnings)
  for (const [key, url] of Object.entries(SOUND_URLS)) {
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        rawArrayBuffers.set(key, buf);
        if (ctx) {
          decodeKey(key);
        }
      })
      .catch(() => {
        // Ignore fetch errors gracefully
      });
  }

  function decodeKey(key) {
    if (!ctx || decodedBuffers.has(key) || decodingKeys.has(key)) return;
    const raw = rawArrayBuffers.get(key);
    if (!raw) return;

    decodingKeys.add(key);
    try {
      // Slice so original ArrayBuffer remains intact if decodeAudioData detaches it
      const copy = raw.slice(0);
      ctx
        .decodeAudioData(copy)
        .then((audioBuffer) => {
          decodedBuffers.set(key, audioBuffer);
        })
        .catch(() => {
          // Ignore decode errors gracefully
        })
        .finally(() => {
          decodingKeys.delete(key);
        });
    } catch {
      decodingKeys.delete(key);
    }
  }

  function decodeAllAvailable() {
    for (const key of rawArrayBuffers.keys()) {
      decodeKey(key);
    }
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      ctx = new AudioCtx();
      filterNode = ctx.createBiquadFilter();
      filterNode.type = 'lowpass';
      filterNode.frequency.value = 18000;
      filterNode.Q.value = 0.7;

      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.85;

      filterNode.connect(masterGain);
      masterGain.connect(ctx.destination);

      decodeAllAvailable();
    } catch {
      ctx = null;
      filterNode = null;
      masterGain = null;
    }
    return ctx;
  }

  function unlock() {
    const audioCtx = ensureContext();
    if (!audioCtx) return false;

    if (audioCtx.state === 'suspended') {
      try {
        const res = audioCtx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore NotAllowedError until genuine user gesture
      }
    }
    decodeAllAvailable();
    return audioCtx.state === 'running';
  }

  function onUserGesture() {
    unlock();
    if (ctx && ctx.state === 'running') {
      window.removeEventListener('pointerdown', onUserGesture);
      window.removeEventListener('keydown', onUserGesture);
    }
  }

  window.addEventListener('pointerdown', onUserGesture, { passive: true });
  window.addEventListener('keydown', onUserGesture, { passive: true });

  function ensureRailLoop() {
    if (!ctx || ctx.state !== 'running' || railSource) return;
    const buffer = decodedBuffers.get('railLoop');
    if (!buffer) return;

    try {
      railGain = ctx.createGain();
      railGain.gain.value = 0;

      railSource = ctx.createBufferSource();
      railSource.buffer = buffer;
      railSource.loop = true;
      railSource.playbackRate.value = 0.75;

      railSource.connect(railGain);
      railGain.connect(filterNode);
      railSource.start(0);
    } catch {
      railSource = null;
      railGain = null;
    }
  }

  function ensureBrakeLoop() {
    if (!ctx || ctx.state !== 'running' || brakeLongSource) return;
    const buffer = decodedBuffers.get('brakeLong');
    if (!buffer) return;

    try {
      brakeLongGain = ctx.createGain();
      brakeLongGain.gain.value = 0;

      brakeLongSource = ctx.createBufferSource();
      brakeLongSource.buffer = buffer;
      brakeLongSource.loop = true;

      brakeLongSource.connect(brakeLongGain);
      brakeLongGain.connect(filterNode);
      brakeLongSource.start(0);
    } catch {
      brakeLongSource = null;
      brakeLongGain = null;
    }
  }

  function playWhistle() {
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    // Prevent rapid-fire spam overlap on key repeat
    if (now - lastWhistleTime < 0.42) return;
    lastWhistleTime = now;

    const key = WHISTLE_KEYS[whistleIndex % WHISTLE_KEYS.length];
    const buffer =
      decodedBuffers.get(key) ||
      decodedBuffers.get('whistle01') ||
      decodedBuffers.get('whistle02') ||
      decodedBuffers.get('whistle03');
    whistleIndex = (whistleIndex + 1) % WHISTLE_KEYS.length;
    if (!buffer) return;

    // Fade out any previous whistle smoothly
    if (activeWhistle) {
      try {
        const prev = activeWhistle;
        prev.gain.gain.cancelScheduledValues(now);
        prev.gain.gain.setValueAtTime(prev.gain.gain.value, now);
        prev.gain.gain.linearRampToValueAtTime(0.0001, now + 0.12);
        prev.source.stop(now + 0.14);
      } catch {
        // Ignore already stopped
      }
      activeWhistle = null;
    }

    try {
      const gain = ctx.createGain();
      const dur = Math.max(0.4, buffer.duration);
      const fadeOutStart = Math.max(0.15, dur - 0.35);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.72, now + 0.06);
      gain.gain.setValueAtTime(0.72, now + fadeOutStart);
      gain.gain.linearRampToValueAtTime(0.0001, now + dur);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      gain.connect(filterNode);
      source.start(now);
      source.onended = () => {
        if (activeWhistle && activeWhistle.source === source) {
          activeWhistle = null;
        }
      };

      activeWhistle = { source, gain };
    } catch {
      activeWhistle = null;
    }
  }

  function playDepartureSteam() {
    if (!ctx || ctx.state !== 'running') return;

    const buffer = decodedBuffers.get('steamDeparture');
    if (!buffer) return;

    const now = ctx.currentTime;
    if (activeDeparture) {
      try {
        const prev = activeDeparture;
        prev.gain.gain.cancelScheduledValues(now);
        prev.gain.gain.setValueAtTime(prev.gain.gain.value, now);
        prev.gain.gain.linearRampToValueAtTime(0.0001, now + 0.35);
        prev.source.stop(now + 0.38);
      } catch {
        // Ignore
      }
      activeDeparture = null;
    }

    try {
      const playDuration = Math.min(buffer.duration, 7.2);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.62, now + 0.25);
      gain.gain.setValueAtTime(0.58, now + Math.min(1.8, playDuration * 0.3));
      gain.gain.exponentialRampToValueAtTime(0.001, now + playDuration);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      gain.connect(filterNode);
      source.start(now);
      source.stop(now + playDuration + 0.05);
      source.onended = () => {
        if (activeDeparture && activeDeparture.source === source) {
          activeDeparture = null;
        }
      };

      activeDeparture = { source, gain };
    } catch {
      activeDeparture = null;
    }
  }

  function playBrakeShortAccent(intensity) {
    if (!ctx || ctx.state !== 'running' || brakeShortActive) return;
    const now = ctx.currentTime;
    if (now - lastBrakeShortTime < 1.8) return;

    const buffer = decodedBuffers.get('brakeShort');
    if (!buffer) return;

    lastBrakeShortTime = now;
    brakeShortActive = true;

    try {
      const targetVol = 0.28 + intensity * 0.34;
      const gain = ctx.createGain();
      const dur = Math.min(buffer.duration, 3.0);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(targetVol, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      gain.connect(filterNode);
      source.start(now);
      source.stop(now + dur + 0.04);
      source.onended = () => {
        brakeShortActive = false;
      };
    } catch {
      brakeShortActive = false;
    }
  }

  function playStationChime() {
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const notes = [587.33, 880.0]; // Warm D5 -> A5 brass platform chime
    notes.forEach((freq, idx) => {
      try {
        const start = now + idx * 0.24;
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2.0, start);

        const overtoneGain = ctx.createGain();
        overtoneGain.gain.setValueAtTime(0.18, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 1.5);

        osc.connect(gain);
        overtone.connect(overtoneGain);
        overtoneGain.connect(gain);
        gain.connect(masterGain);

        osc.start(start);
        overtone.start(start);
        osc.stop(start + 1.55);
        overtone.stop(start + 1.55);
      } catch {
        // Ignore
      }
    });
  }

  function update(_dt, { speedKmh = 0, regulator = 0, isInterior = false } = {}) {
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const clampedSpeed = Math.max(0, Math.min(110, speedKmh));

    // Smooth interior muffling vs crisp open-air exterior
    if (filterNode && lastIsInterior !== isInterior) {
      lastIsInterior = isInterior;
      filterNode.frequency.setTargetAtTime(isInterior ? 680 : 18000, now, 0.12);
    }

    // Continuous rail clack & rolling bed loop
    ensureRailLoop();
    if (railSource && railGain) {
      const rate = Math.max(0.5, Math.min(1.65, 0.58 + (clampedSpeed / 100) * 0.92));
      const speedNorm = Math.min(1, clampedSpeed / 100);
      const targetRailGain = clampedSpeed < 0.6 ? 0.0 : Math.pow(speedNorm, 0.72) * 0.65;

      railSource.playbackRate.setTargetAtTime(rate, now, 0.08);
      railGain.gain.setTargetAtTime(targetRailGain, now, 0.09);
    }

    // Braking screech & hiss
    const isBraking = regulator < -0.12 && clampedSpeed > 18;
    const brakeIntensity = isBraking ? Math.min(1, (-regulator - 0.12) / 0.88) : 0;

    if (isBraking) {
      ensureBrakeLoop();
      if (!wasBraking && brakeIntensity > 0.22) {
        playBrakeShortAccent(brakeIntensity);
      }
    }
    wasBraking = isBraking;

    if (brakeLongGain) {
      let targetBrakeGain = 0;
      if (regulator < -0.12 && clampedSpeed >= 4) {
        const speedFactor = Math.min(1, (clampedSpeed - 4) / 48);
        targetBrakeGain = brakeIntensity * speedFactor * 0.52;
      }
      brakeLongGain.gain.setTargetAtTime(targetBrakeGain, now, 0.12);
    }
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (!muted) {
      unlock();
    }
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.04);
    }
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function isMuted() {
    return muted;
  }

  return {
    unlock,
    update,
    playWhistle,
    playDepartureSteam,
    playStationChime,
    toggleMute,
    setMuted,
    isMuted,
  };
}
