import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createCoachMaterialLibrary, setupLightingAndPost } from './MateryalVeIsik.js';
import { COACH_LAYOUT, buildCoachShell } from './VagonGovde.js';
import { buildSeatsAndTables } from './KoltukVeMasa.js';
import { buildCurtainsAndAccessories } from './PerdeVeAksesuar.js';
import { buildLivingInteriorDetails } from './IcMekanDetay.js';
import { createExteriorAtmosphere, setAtmosphereMode } from './DisAtmosfer.js';
import { createEndlessWorld, getTrackYaw, sampleTrackArcPoint } from './SonsuzYol.js';
import { buildExteriorTrainConsist } from './DisVagonVeLokomotif.js';
import { createTrainController } from './TrenKontrol.js';
import { createGameCameraSystem } from './OyunKamera.js';
import { createStationSystem } from './IstasyonSistemi.js';
import { createSoundSystem } from './SesSistemi.js';
import { createCinemaAutopilot } from './Otopilot.js';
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
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1400);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;

  // Golden Hour / Winter Exterior Atmosphere (30-min season cycle)
  const atmosphere = createExteriorAtmosphere(scene, { seasonTimeOffset });
  setAtmosphereMode(scene, 'exterior');
  const perfProfile = detectDeviceProfile();

  // Build PBR materials, lighting & post-processing
  const materials = createCoachMaterialLibrary();
  const { composer, bloomPass, lightGroup } = setupLightingAndPost(renderer, scene, camera, COACH_LAYOUT, {
    addExteriorFallback: false
  });

  // Real Train Audio + Physics Controller (unlocks cleanly on first pointerdown/keydown)
  const soundSystem = createSoundSystem();
  const trainController = createTrainController({ soundSystem });

  // Mountain Station Passenger Boarding System (no HUD callbacks)
  const stationSystem = createStationSystem({
    onBoardingComplete({ phase }) {
      if (phase === 'start') {
        trainController.playStationChime();
      }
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

  // Camera System + Autonomous Cinema Autopilot
  const gameCamera = createGameCameraSystem({
    camera,
    controls,
    scene,
    setAtmosphereMode
  });

  const autopilot = createCinemaAutopilot({
    trainController,
    stationSystem,
    gameCamera,
    camera,
    controls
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

  let distanceMeters = initialDistanceMeters;
  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    // 1. Autonomous driving & camera director
    autopilot.update(dt);

    // 2. Train physics & endless floating-origin world
    trainController.update(dt);
    const activeSpeed = trainController.getSpeedMs();
    distanceMeters += activeSpeed * dt;
    const travelZ = -distanceMeters;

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

    // 3. Articulate train consist along curved track, smart interior load balancer, camera & audio
    diningCarGroup.rotation.y = getTrackYaw(travelZ);
    exteriorTrain.update(
      dt,
      elapsed,
      travelZ,
      activeSpeed,
      activeSpecBefore.showExteriorFX,
      trainController.isWhistleActive(),
      trainController.getRegulator(),
      { sampleTrackArcPoint, seasonWinter: dayState.seasonWinter }
    );
    gameCamera.update(dt, {
      diningCarGroup,
      locoGroup: exteriorTrain.locoGroup
    });
    const activeSpec = gameCamera.getActiveSpec();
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
