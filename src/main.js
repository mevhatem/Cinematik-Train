import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createCoachMaterialLibrary, setupLightingAndPost } from './MateryalVeIsik.js';
import { COACH_LAYOUT, buildCoachShell } from './VagonGovde.js';
import { buildSeatsAndTables } from './KoltukVeMasa.js';
import { buildCurtainsAndAccessories } from './PerdeVeAksesuar.js';
import { buildLivingInteriorDetails } from './IcMekanDetay.js';
import { createExteriorAtmosphere, setAtmosphereMode } from './DisAtmosfer.js';
import { createEndlessWorld, getTrackYaw, sampleTrackArcPoint } from './SonsuzYol.js';
import { createStationSystem } from './IstasyonSistemi.js';
import { buildExteriorTrainConsist } from './DisVagonVeLokomotif.js';
import { createTrainController } from './TrenKontrol.js';
import { createGameCameraSystem } from './OyunKamera.js';
import { createSoundSystem } from './SesSistemi.js';
import {
  applyHalfResBloom,
  applyRendererOptimization,
  attachPerfTelemetry,
  detectDeviceProfile,
  optimizeSceneShadows,
  updateDiningInteriorVisibility
} from './PerformansOptimizasyon.js';

function init() {
  const urlParams = new URLSearchParams(window.location.search);
  const startPlains = urlParams.get('plains') === '1';
  const startWinter = urlParams.get('winter') === '1';
  const rawSeasonTime = urlParams.get('seasonTime');
  const parsedSeasonTime = rawSeasonTime !== null ? Number.parseFloat(rawSeasonTime) : NaN;
  const seasonTimeOffset = Number.isFinite(parsedSeasonTime) ? parsedSeasonTime : startWinter ? 1100.0 : 0.0;
  const initialDistanceMeters = startPlains ? 195.0 : 0.0;

  const container = document.getElementById('app');
  const hudEl = document.getElementById('hud');
  const driveHudEl = document.getElementById('drive-hud');
  const stationHudEl = document.getElementById('station-hud');
  const soundHudEl = document.getElementById('sound-hud');
  const soundBtnEl = document.getElementById('sound-btn');
  const interactPromptEl = document.getElementById('interact-prompt');
  const viewButtons = Array.from(document.querySelectorAll('#hud .preset-btn'));

  const stNameEl = document.getElementById('station-name');
  const stStatusEl = document.getElementById('station-status');
  const stPassengersEl = document.getElementById('stat-passengers');
  const stScoreEl = document.getElementById('stat-score');
  const stDistanceEl = document.getElementById('stat-distance');

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1400);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  container.insertBefore(renderer.domElement, stationHudEl);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;

  // Golden Hour / Winter Exterior Atmosphere (30-min season cycle)
  const atmosphere = createExteriorAtmosphere(scene, { seasonTimeOffset });
  setAtmosphereMode(scene, 'exterior');
  const perfProfile = detectDeviceProfile();

  // Build PBR materials, lighting & post-processing (Phase 1 interior lights grouped in trainGroup)
  const materials = createCoachMaterialLibrary();
  const { composer, bloomPass, lightGroup } = setupLightingAndPost(renderer, scene, camera, COACH_LAYOUT, {
    addExteriorFallback: false
  });

  // Real Train Audio System + Train Driving Physics & Steam Whistle Controller
  const soundSystem = createSoundSystem();
  const trainController = createTrainController({ soundSystem });
  trainController.bindHud({
    speedValue: document.getElementById('speed-value'),
    needle: document.getElementById('speed-needle'),
    statusBadge: document.getElementById('status-badge'),
    leverTrack: document.getElementById('lever-track'),
    leverKnob: document.getElementById('lever-knob'),
    leverFill: document.getElementById('lever-fill'),
    whistleBtn: document.getElementById('whistle-btn')
  });

  if (soundBtnEl) {
    const syncSoundBtn = () => {
      const muted = soundSystem.isMuted();
      soundBtnEl.classList.toggle('muted', muted);
      const iconEl = soundBtnEl.querySelector('.sound-icon');
      if (iconEl) iconEl.textContent = muted ? '🔇' : '🔊';
    };
    soundBtnEl.addEventListener('click', () => {
      soundSystem.toggleMute();
      syncSoundBtn();
    });
    syncSoundBtn();
  }

  // Mountain Station Passenger Boarding System
  const stationSystem = createStationSystem({
    onBoardingComplete({ phase }) {
      if (phase === 'start') {
        trainController.playStationChime();
      }
    },
    onHudUpdate(info) {
      if (stNameEl) stNameEl.textContent = info.eyebrowLabel;
      if (stStatusEl) {
        stStatusEl.textContent = info.statusText;
        stStatusEl.dataset.mode = info.statusMode;
      }
      if (stPassengersEl) stPassengersEl.textContent = String(info.passengers);
      if (stScoreEl) stScoreEl.textContent = String(info.score);
      if (stDistanceEl) stDistanceEl.textContent = `${info.distanceKm.toFixed(2)} km`;
    }
  });

  // Endless Floating-Origin Multi-Biome Canyon/Plains, Viaduct, Station & Tunnel World
  const endlessWorld = createEndlessWorld(materials, stationSystem, {
    isMobile: perfProfile.isMobile,
    initialDistanceMeters
  });
  scene.add(endlessWorld.worldGroup);

  // Orient-Express Train Consist Permanently Anchored at Floating Origin Z = 0
  const trainGroup = new THREE.Group();
  trainGroup.name = 'OrientExpressTrain';
  trainGroup.position.set(0, 0, 0);

  const diningCarGroup = new THREE.Group();
  diningCarGroup.name = 'HeroDiningCar';
  const coachShell = buildCoachShell(materials, COACH_LAYOUT);
  const seatsAndTables = buildSeatsAndTables(materials, COACH_LAYOUT);
  const curtainsAndAcc = buildCurtainsAndAccessories(materials, COACH_LAYOUT);
  const livingDetails = buildLivingInteriorDetails(materials, COACH_LAYOUT, {
    tableLamps: curtainsAndAcc.userData.tableLamps,
    foreDoorPivot: coachShell.userData.foreDoorPivot
  });
  diningCarGroup.add(coachShell);
  diningCarGroup.add(seatsAndTables);
  diningCarGroup.add(curtainsAndAcc);
  diningCarGroup.add(livingDetails.group);
  diningCarGroup.add(lightGroup);

  const exteriorTrain = buildExteriorTrainConsist(materials);
  diningCarGroup.add(exteriorTrain.diningExterior);
  trainGroup.add(diningCarGroup);
  trainGroup.add(exteriorTrain.group);
  scene.add(trainGroup);

  let interiorHighPolyVisible = false;
  const interiorGroups = [
    seatsAndTables,
    curtainsAndAcc,
    livingDetails.group,
    coachShell.userData.interiorDetailGroup
  ];

  // PC & Mobile Performance Optimization (preserving Golden Hour sky, fog, god-rays & bloom quality)
  applyRendererOptimization(renderer, perfProfile);
  optimizeSceneShadows(scene, perfProfile);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(window.innerWidth, window.innerHeight);
  applyHalfResBloom(bloomPass, window.innerWidth, window.innerHeight, perfProfile.bloomScale);
  const perfTelemetry = attachPerfTelemetry(renderer, scene, perfProfile, bloomPass, () => ({
    ...endlessWorld.getChunkStats(),
    interiorHighPolyVisible
  }));

  let hudHidden = false;

  // Playable 4-Mode & Legacy 1-5 Camera System (anchored at Z = 0)
  const gameCamera = createGameCameraSystem({
    camera,
    controls,
    scene,
    setAtmosphereMode,
    onViewChange(activeId) {
      viewButtons.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.view === activeId);
      });
      trainController.setDrivingKeysEnabled(activeId !== 'walk');
      if (activeId !== 'walk' && interactPromptEl) {
        interactPromptEl.classList.add('hidden');
      }
    }
  });

  viewButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      gameCamera.setView(btn.dataset.view);
    });
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (e.key === 'c' || e.key === 'C') {
      gameCamera.cyclePlayableMode();
    } else if ((e.key === 'e' || e.key === 'E') && gameCamera.getActiveViewId() === 'walk') {
      const nearest = livingDetails.getNearestInteractable(gameCamera.getWalkLocalPos());
      if (nearest) livingDetails.interact(nearest);
    } else if (['1', '2', '3', '4', '5'].includes(e.key)) {
      gameCamera.setView(e.key);
    } else if (e.key === 'h' || e.key === 'H') {
      hudHidden = !hudHidden;
      hudEl.classList.toggle('hidden', hudHidden);
      driveHudEl.classList.toggle('hidden', hudHidden);
      stationHudEl.classList.toggle('hidden', hudHidden);
      soundHudEl?.classList.toggle('hidden', hudHidden);
      if (hudHidden && interactPromptEl) interactPromptEl.classList.add('hidden');
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyRendererOptimization(renderer, perfProfile);
    renderer.setSize(w, h);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    applyHalfResBloom(bloomPass, w, h, perfProfile.bloomScale);
  });

  // Floating-origin endless track mileage (trainGroup fixed at Z=0, worldGroup shifts by +distanceMeters)
  let distanceMeters = initialDistanceMeters;

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    // 1. Update locomotive throttle/brake physics & rail audio
    trainController.update(dt);
    const activeSpeed = trainController.getSpeedMs();

    // 2. Advance endless world smoothly past the anchored train
    distanceMeters += activeSpeed * dt;
    const travelZ = -distanceMeters; // signed forward travel along -Z for wheel & rod phase

    // 3. Update slow day-night & 30-min season cycle, stream seamless curved chunks & station boarding
    const activeSpecBefore = gameCamera.getActiveSpec();
    atmosphere.update(elapsed, activeSpecBefore.mode === 'exterior');
    const dayState = atmosphere.getDayState();
    endlessWorld.update(
      elapsed,
      distanceMeters,
      scene.fog ? scene.fog.density : 0.0035,
      dayState
    );
    stationSystem.update(dt, distanceMeters, trainController.getSpeedKmh());

    // 4. Articulate train consist along curved track & update interior load balancer, camera, audio
    diningCarGroup.rotation.y = getTrackYaw(travelZ);
    const activeSpec = gameCamera.getActiveSpec();
    exteriorTrain.update(
      dt,
      elapsed,
      travelZ,
      activeSpeed,
      activeSpec.showExteriorFX,
      trainController.isWhistleActive(),
      trainController.getRegulator(),
      { sampleTrackArcPoint, seasonWinter: dayState.seasonWinter }
    );
    gameCamera.update(dt, {
      diningCarGroup,
      locoGroup: exteriorTrain.locoGroup
    });
    interiorHighPolyVisible = updateDiningInteriorVisibility({
      camera,
      diningCarGroup,
      activeSpec,
      targetSpec: gameCamera.getTargetSpec(),
      isTransitioning: gameCamera.isTransitioning(),
      interiorGroups,
      exteriorGlowGroup: exteriorTrain.diningExteriorWindowGlow
    });
    if (interiorHighPolyVisible) {
      livingDetails.update(dt, elapsed);
    }

    if (interactPromptEl) {
      if (activeSpec.id === 'walk' && !hudHidden) {
        const nearest = livingDetails.getNearestInteractable(gameCamera.getWalkLocalPos());
        if (nearest) {
          interactPromptEl.textContent = nearest.label;
          interactPromptEl.classList.remove('hidden');
        } else {
          interactPromptEl.classList.add('hidden');
        }
      } else {
        interactPromptEl.classList.add('hidden');
      }
    }
    const isInterior = activeSpec.mode === 'interior' || activeSpec.id === 'cab';
    soundSystem.update(dt, {
      speedKmh: trainController.getSpeedKmh(),
      regulator: trainController.getRegulator(),
      isInterior
    });

    perfTelemetry.beginFrame();
    composer.render();
  }

  animate();
}

init();
