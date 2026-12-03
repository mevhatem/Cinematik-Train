import * as THREE from 'three';
import { attachExteriorAerialFog, attachSnowAndWindowLight, scaleWorldStoneUVs } from './KanyonVeViyaduk.js';

export const STATION_NAMES = [
  'KANYON GEÇİDİ',
  'ALTIN VADİ',
  'ZİRVE DURAĞI',
  'GÜNBATIMI İSTASYONU',
  'KIZIL GEÇİT'
];

function createStationSignTexture(stationName) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#24140e';
  ctx.fillRect(0, 0, 1024, 256);

  ctx.strokeStyle = '#d8b062';
  ctx.lineWidth = 12;
  ctx.strokeRect(16, 16, 992, 224);
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, 960, 192);

  ctx.fillStyle = '#f8e2b2';
  ctx.font = 'bold 58px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stationName, 512, 130);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createChaletTimberTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#5a3520';
  ctx.fillRect(0, 0, size, size);

  // Horizontal cedar log/plank courses
  const rows = 16;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const tone = (r % 3 - 1) * 8;
    ctx.fillStyle = `rgb(${94 + tone}, ${56 + Math.floor(tone * 0.6)}, ${34 + Math.floor(tone * 0.4)})`;
    ctx.fillRect(0, y + 2, size, rowH - 3);
    ctx.fillStyle = '#2a150b';
    ctx.fillRect(0, y, size, 2.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Builds a grounded Mountain Station assembly on the +X side of the track:
 * - Platform curb at X = +1.78m (flush ~10.5cm clear of coach walls 1.675m), Y = -0.06m, length = 44m
 * - Deep ashlar stone retaining under-wall + 5 battered stone buttress piers descending to Y = -24.5m
 * - Open front boarding apron (X = 1.78..4.20) with brass lantern posts, benches, trunks & 7 passengers
 * - Detailed Alpine timber chalet with warm glowing mullioned windows (track + gable ends),
 *   open timber veranda with carved knee braces & hanging brass lantern, and dual station nameplates
 */
export function buildStationAssembly(stationName, stationIndex, { stoneMat, stoneTrimMat, brassMat, mahoganyMat, snowUniforms = null }) {
  const group = new THREE.Group();
  group.name = `MountainStation_${stationIndex}`;

  const platLen = 44.0;
  const curbX = 1.78;
  const platW = 6.8;
  const platTopY = -0.06;
  const platBaseY = -1.32;

  // 1. Stone Platform Slab + Deep Retaining Foundation Wall & Battered Stone Buttress Piers
  const platShape = new THREE.Shape();
  platShape.moveTo(curbX, platBaseY);
  platShape.lineTo(curbX + platW, platBaseY);
  platShape.lineTo(curbX + platW, platTopY);
  platShape.lineTo(curbX, platTopY);
  platShape.closePath();

  const platGeo = new THREE.ExtrudeGeometry(platShape, {
    depth: platLen,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2
  });
  platGeo.translate(0, 0, -platLen / 2);
  scaleWorldStoneUVs(platGeo, 0.24);
  const platMesh = new THREE.Mesh(platGeo, stoneMat);
  platMesh.castShadow = true;
  platMesh.receiveShadow = true;
  group.add(platMesh);

  // Open Stone Arcade Arches & Tapering Ashlar Piers spanning BOTH track (-2.55) & station platform (+8.55)
  const arcadePitch = 8.8; // 5 arches x 8.8m = 44m
  const arcadeArchR = 3.25;
  const arcadeSpringY = -5.6;
  const arcadeDepth = 11.1; // spans X = -2.55 .. +8.55
  const arcadeCenterX = 3.0;

  const spandrelShape = new THREE.Shape();
  spandrelShape.moveTo(-arcadePitch / 2, arcadeSpringY);
  spandrelShape.lineTo(-arcadeArchR, arcadeSpringY);
  for (let i = 0; i <= 32; i++) {
    const a = Math.PI - (i / 32) * Math.PI;
    spandrelShape.lineTo(Math.cos(a) * arcadeArchR, arcadeSpringY + Math.sin(a) * arcadeArchR);
  }
  spandrelShape.lineTo(arcadePitch / 2, arcadeSpringY);
  spandrelShape.lineTo(arcadePitch / 2, platBaseY);
  spandrelShape.lineTo(-arcadePitch / 2, platBaseY);
  spandrelShape.closePath();

  const arcadeSpandrelGeo = new THREE.ExtrudeGeometry(spandrelShape, {
    depth: arcadeDepth,
    curveSegments: 32,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2
  });
  arcadeSpandrelGeo.translate(0, 0, -arcadeDepth / 2);
  arcadeSpandrelGeo.rotateY(Math.PI / 2);
  scaleWorldStoneUVs(arcadeSpandrelGeo, 0.24);

  // Voussoirs & Keystones along outer +X face of station arcade arches
  const vShape = new THREE.Shape();
  vShape.moveTo(-0.24, -0.02);
  vShape.lineTo(0.24, -0.02);
  vShape.lineTo(0.30, 0.44);
  vShape.lineTo(-0.30, 0.44);
  vShape.closePath();
  const arcadeVoussoirGeo = new THREE.ExtrudeGeometry(vShape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2
  });
  arcadeVoussoirGeo.translate(0, 0, -0.1);
  arcadeVoussoirGeo.rotateY(Math.PI / 2);
  scaleWorldStoneUVs(arcadeVoussoirGeo, 0.35);

  const kShape = new THREE.Shape();
  kShape.moveTo(-0.30, -0.06);
  kShape.lineTo(0.30, -0.06);
  kShape.lineTo(0.38, 0.62);
  kShape.lineTo(-0.38, 0.62);
  kShape.closePath();
  const arcadeKeystoneGeo = new THREE.ExtrudeGeometry(kShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2
  });
  arcadeKeystoneGeo.translate(0, 0, -0.14);
  arcadeKeystoneGeo.rotateY(Math.PI / 2);
  scaleWorldStoneUVs(arcadeKeystoneGeo, 0.35);

  const outerFaceX = curbX + platW - 0.04;
  const westFaceX = -2.53;
  for (let i = 0; i < 5; i++) {
    const az = -17.6 + i * arcadePitch;
    const sp = new THREE.Mesh(arcadeSpandrelGeo, stoneMat);
    sp.position.set(arcadeCenterX, 0, az);
    sp.castShadow = true;
    sp.receiveShadow = true;
    group.add(sp);

    for (const faceX of [westFaceX, outerFaceX]) {
      for (let b = 0; b < 15; b++) {
        const a = Math.PI - ((b + 0.5) / 15) * Math.PI;
        const py = arcadeSpringY + Math.sin(a) * arcadeArchR;
        const pz = az + Math.cos(a) * arcadeArchR;
        const isKey = b === 7;
        const vm = new THREE.Mesh(isKey ? arcadeKeystoneGeo : arcadeVoussoirGeo, stoneTrimMat);
        vm.position.set(faceX, py, pz);
        vm.rotation.x = -(a - Math.PI / 2);
        vm.castShadow = true;
        vm.receiveShadow = true;
        group.add(vm);
      }
    }
  }

  // 6 Tapering Ashlar Stone Arcade Piers descending firmly into canyon rock (-5.6 .. -24.5)
  const pierDepth = arcadeDepth + 0.14;
  const pierZHalf = 1.15;
  const pierH = arcadeSpringY - -24.5;
  const pierShape = new THREE.Shape();
  pierShape.moveTo(-pierDepth / 2, -pierZHalf);
  pierShape.lineTo(pierDepth / 2, -pierZHalf);
  pierShape.lineTo(pierDepth / 2, pierZHalf);
  pierShape.lineTo(-pierDepth / 2, pierZHalf);
  pierShape.closePath();
  const arcadePierGeo = new THREE.ExtrudeGeometry(pierShape, {
    depth: pierH,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2
  });
  arcadePierGeo.rotateX(-Math.PI / 2);
  arcadePierGeo.translate(0, -24.5, 0);
  scaleWorldStoneUVs(arcadePierGeo, 0.24);

  const capShape = new THREE.Shape();
  capShape.moveTo(-pierDepth / 2 - 0.16, -pierZHalf - 0.16);
  capShape.lineTo(pierDepth / 2 + 0.16, -pierZHalf - 0.16);
  capShape.lineTo(pierDepth / 2 + 0.16, pierZHalf + 0.16);
  capShape.lineTo(-pierDepth / 2 - 0.16, pierZHalf + 0.16);
  capShape.closePath();
  const pierCapGeo = new THREE.ExtrudeGeometry(capShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2
  });
  pierCapGeo.rotateX(-Math.PI / 2);
  pierCapGeo.translate(0, arcadeSpringY - 0.28, 0);
  scaleWorldStoneUVs(pierCapGeo, 0.28);

  for (let i = 0; i <= 5; i++) {
    const pz = -22.0 + i * arcadePitch;
    const pMesh = new THREE.Mesh(arcadePierGeo, stoneMat);
    pMesh.position.set(arcadeCenterX, 0, pz);
    pMesh.castShadow = true;
    pMesh.receiveShadow = true;
    group.add(pMesh);

    const capMesh = new THREE.Mesh(pierCapGeo, stoneTrimMat);
    capMesh.position.set(arcadeCenterX, 0, pz);
    capMesh.castShadow = true;
    capMesh.receiveShadow = true;
    group.add(capMesh);
  }

  // Beveled stone curb coping along BOTH track edge (+1.78) and outer arcade cornice (+8.58)
  const curbShape = new THREE.Shape();
  curbShape.moveTo(curbX - 0.03, platTopY - 0.14);
  curbShape.lineTo(curbX + 0.34, platTopY - 0.14);
  curbShape.lineTo(curbX + 0.34, platTopY + 0.02);
  curbShape.lineTo(curbX - 0.03, platTopY + 0.02);
  curbShape.closePath();
  const curbGeo = new THREE.ExtrudeGeometry(curbShape, {
    depth: platLen + 0.08,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2
  });
  curbGeo.translate(0, 0, -(platLen + 0.08) / 2);
  scaleWorldStoneUVs(curbGeo, 0.32);
  const curbMesh = new THREE.Mesh(curbGeo, stoneTrimMat);
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  const outerCorniceGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.18, platBaseY - 0.22);
      s.lineTo(0.24, platBaseY - 0.22);
      s.lineTo(0.28, platBaseY + 0.06);
      s.lineTo(-0.18, platBaseY + 0.06);
      s.closePath();
      return s;
    })(),
    { depth: platLen + 0.16, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }
  );
  outerCorniceGeo.translate(0, 0, -(platLen + 0.16) / 2);
  scaleWorldStoneUVs(outerCorniceGeo, 0.3);
  const outerCornice = new THREE.Mesh(outerCorniceGeo, stoneTrimMat);
  outerCornice.position.x = curbX + platW - 0.02;
  outerCornice.castShadow = true;
  outerCornice.receiveShadow = true;
  group.add(outerCornice);

  // 2. Wrought-Iron & Brass Platform Lantern Posts along open boarding apron (x = +3.95)
  const postGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.12, 0.0),
      new THREE.Vector2(0.11, 0.14),
      new THREE.Vector2(0.06, 0.32),
      new THREE.Vector2(0.04, 1.45),
      new THREE.Vector2(0.055, 2.35),
      new THREE.Vector2(0.035, 2.65),
      new THREE.Vector2(0.12, 2.75),
      new THREE.Vector2(0.0, 2.85)
    ],
    18
  );
  const globeGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.10, 0.04),
      new THREE.Vector2(0.13, 0.14),
      new THREE.Vector2(0.09, 0.24),
      new THREE.Vector2(0.0, 0.26)
    ],
    20
  );
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xffdf9c,
    emissive: new THREE.Color(0xffaa44),
    emissiveIntensity: 1.45,
    roughness: 0.25
  });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.55, metalness: 0.72 });

  const lanternLights = [];
  for (const lz of [-17, -10, -3, 4, 11, 18]) {
    const post = new THREE.Mesh(postGeo, ironMat);
    post.position.set(3.95, platTopY, lz);
    post.castShadow = true;
    group.add(post);

    const globe = new THREE.Mesh(globeGeo, lanternMat);
    globe.position.set(3.95, platTopY + 2.82, lz);
    group.add(globe);
  }
  for (const lz of [-10, 10]) {
    const pl = new THREE.PointLight(0xffb454, 1.8, 18.0, 1.5);
    pl.position.set(3.55, platTopY + 2.95, lz);
    group.add(pl);
    lanternLights.push(pl);
  }

  // 3. Wooden Waiting Benches & Vintage Leather Trunks
  const benchGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.24, 0.42);
      s.lineTo(0.24, 0.42);
      s.lineTo(0.24, 0.48);
      s.lineTo(-0.18, 0.48);
      s.lineTo(-0.22, 0.92);
      s.lineTo(-0.28, 0.92);
      s.closePath();
      return s;
    })(),
    { depth: 1.7, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 }
  );
  benchGeo.translate(0, 0, -0.85);
  const legGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.22, 0.0);
      s.lineTo(0.22, 0.0);
      s.lineTo(0.18, 0.42);
      s.lineTo(-0.22, 0.42);
      s.closePath();
      return s;
    })(),
    { depth: 0.06, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 }
  );
  legGeo.translate(0, 0, -0.03);

  const trunkGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.22, 0);
      s.lineTo(0.22, 0);
      s.lineTo(0.22, 0.32);
      s.lineTo(-0.22, 0.32);
      s.closePath();
      return s;
    })(),
    { depth: 0.62, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 3 }
  );
  trunkGeo.translate(0, 0, -0.31);
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x5c2e16, roughness: 0.62, metalness: 0.12 });

  for (const bz of [-13.5, -5.5, 5.5, 13.5]) {
    const bench = new THREE.Mesh(benchGeo, mahoganyMat);
    bench.position.set(3.75, platTopY, bz);
    bench.castShadow = true;
    group.add(bench);

    for (const lo of [-0.7, 0.7]) {
      const leg = new THREE.Mesh(legGeo, ironMat);
      leg.position.set(3.75, platTopY, bz + lo);
      group.add(leg);
    }
  }
  for (const [tx, tz, rot] of [
    [3.35, -8.2, 0.2],
    [3.2, 7.8, -0.15],
    [3.4, 15.2, 0.35]
  ]) {
    const trunk = new THREE.Mesh(trunkGeo, leatherMat);
    trunk.position.set(tx, platTopY, tz);
    trunk.rotation.y = rot;
    trunk.castShadow = true;
    group.add(trunk);
  }

  // 4. Detailed Timber-Framed Alpine Chalet Shelter + Veranda + Mullioned Windows + Dual Nameplates
  const shelterGroup = new THREE.Group();
  shelterGroup.position.set(6.3, platTopY, 0);

  // Stone masonry chalet plinth
  const plinthGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-1.62, 0.0);
      s.lineTo(1.62, 0.0);
      s.lineTo(1.62, 0.55);
      s.lineTo(-1.62, 0.55);
      s.closePath();
      return s;
    })(),
    { depth: 10.8, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 }
  );
  plinthGeo.translate(0, 0, -5.4);
  scaleWorldStoneUVs(plinthGeo, 0.35);
  const plinth = new THREE.Mesh(plinthGeo, stoneTrimMat);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  shelterGroup.add(plinth);

  // Warm planked timber cabin body with pitched gable ends
  const cabinTex = createChaletTimberTexture();
  const cabinWallMat = new THREE.MeshStandardMaterial({
    map: cabinTex,
    roughness: 0.72,
    metalness: 0.06
  });
  if (snowUniforms) {
    attachExteriorAerialFog(cabinWallMat, snowUniforms);
  }
  const cabinGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-1.55, 0.55);
      s.lineTo(1.55, 0.55);
      s.lineTo(1.55, 2.95);
      s.lineTo(0.0, 4.25);
      s.lineTo(-1.55, 2.95);
      s.closePath();
      return s;
    })(),
    { depth: 10.5, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2 }
  );
  cabinGeo.translate(0, 0, -5.25);
  scaleWorldStoneUVs(cabinGeo, 0.25);
  const cabin = new THREE.Mesh(cabinGeo, cabinWallMat);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  shelterGroup.add(cabin);

  // Pitched alpine shingle roof overhanging deeply over front veranda (-X)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-2.65, 2.65);
  roofShape.lineTo(0.0, 4.42);
  roofShape.lineTo(2.15, 2.75);
  roofShape.lineTo(2.15, 2.95);
  roofShape.lineTo(0.0, 4.65);
  roofShape.lineTo(-2.65, 2.86);
  roofShape.closePath();
  const chaletRoofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 12.2,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2
  });
  chaletRoofGeo.translate(0, 0, -6.1);
  const chaletRoofMat = new THREE.MeshStandardMaterial({ color: 0x261a16, roughness: 0.85 });
  if (snowUniforms) {
    attachSnowAndWindowLight(chaletRoofMat, snowUniforms, {
      snowThreshold: 0.25,
      snowStrength: 1.0,
      includeWindowGlow: false
    });
  }
  const chaletRoof = new THREE.Mesh(chaletRoofGeo, chaletRoofMat);
  chaletRoof.castShadow = true;
  shelterGroup.add(chaletRoof);

  // Open Timber Veranda Posts + Carved Angled Knee Braces + Hanging Brass Lantern
  const timberPostGeo = new THREE.LatheGeometry(
    [new THREE.Vector2(0, 0), new THREE.Vector2(0.095, 0), new THREE.Vector2(0.08, 2.85), new THREE.Vector2(0, 2.85)],
    12
  );
  const braceShape = new THREE.Shape();
  braceShape.moveTo(0, 0);
  braceShape.lineTo(0.42, 0.42);
  braceShape.lineTo(0.32, 0.42);
  braceShape.lineTo(0, 0.12);
  braceShape.closePath();
  const braceGeo = new THREE.ExtrudeGeometry(braceShape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
  braceGeo.translate(0, 0, -0.035);
  braceGeo.rotateY(Math.PI / 2);

  for (const pz of [-5.2, -1.8, 1.8, 5.2]) {
    const tp = new THREE.Mesh(timberPostGeo, mahoganyMat);
    tp.position.set(-2.25, 0, pz);
    tp.castShadow = true;
    shelterGroup.add(tp);

    for (const dir of [-1, 1]) {
      const br = new THREE.Mesh(braceGeo, mahoganyMat);
      br.position.set(-2.25, 2.35, pz);
      if (dir === -1) br.rotation.y = Math.PI;
      shelterGroup.add(br);
    }
  }

  // Hanging brass veranda lantern under front eaves
  const porchLantern = new THREE.Mesh(globeGeo, lanternMat);
  porchLantern.position.set(-2.05, 2.48, 0);
  shelterGroup.add(porchLantern);
  const porchLight = new THREE.PointLight(0xffb454, 2.2, 12.0, 1.6);
  porchLight.position.set(-2.05, 2.42, 0);
  shelterGroup.add(porchLight);
  lanternLights.push(porchLight);

  // Warm Glowing Mullioned Chalet Windows (3 along track-facing -X wall + 2 on +Z gable front)
  const winGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd894,
    emissive: new THREE.Color(0xffa438),
    emissiveIntensity: 1.5,
    roughness: 0.25
  });
  const buildMullionedWindow = (w, h) => {
    const wg = new THREE.Group();
    const paneGeo = new THREE.ExtrudeGeometry(
      (() => {
        const s = new THREE.Shape();
        s.moveTo(-w / 2, -h / 2);
        s.lineTo(w / 2, -h / 2);
        s.lineTo(w / 2, h / 2);
        s.lineTo(-w / 2, h / 2);
        s.closePath();
        return s;
      })(),
      { depth: 0.04, bevelEnabled: false }
    );
    wg.add(new THREE.Mesh(paneGeo, winGlowMat));

    // Outer mahogany frame + cross mullions
    const frameGeo = new THREE.ExtrudeGeometry(
      (() => {
        const s = new THREE.Shape();
        s.moveTo(-w / 2 - 0.05, -h / 2 - 0.05);
        s.lineTo(w / 2 + 0.05, -h / 2 - 0.05);
        s.lineTo(w / 2 + 0.05, h / 2 + 0.05);
        s.lineTo(-w / 2 - 0.05, h / 2 + 0.05);
        s.closePath();
        const hole = new THREE.Path();
        hole.moveTo(-w / 2, -h / 2);
        hole.lineTo(w / 2, -h / 2);
        hole.lineTo(w / 2, h / 2);
        hole.lineTo(-w / 2, h / 2);
        hole.closePath();
        s.holes.push(hole);
        return s;
      })(),
      { depth: 0.06, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 }
    );
    wg.add(new THREE.Mesh(frameGeo, mahoganyMat));
    wg.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(-w / 2, 0, 0.04), new THREE.Vector3(w / 2, 0, 0.04)), 2, 0.015, 6, false), mahoganyMat));
    wg.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, -h / 2, 0.04), new THREE.Vector3(0, h / 2, 0.04)), 2, 0.015, 6, false), mahoganyMat));
    return wg;
  };

  for (const wz of [-3.2, 0.0, 3.2]) {
    const w = buildMullionedWindow(1.1, 0.95);
    w.rotation.y = -Math.PI / 2;
    w.position.set(-1.56, 1.65, wz);
    shelterGroup.add(w);
  }
  for (const gx of [-0.72, 0.72]) {
    const gw = buildMullionedWindow(0.82, 0.92);
    gw.position.set(gx, 1.65, 5.26);
    shelterGroup.add(gw);
  }

  // Dual Station Nameplates: Track-facing (-X) on veranda fascia & Front-gable (+Z) facing incoming camera
  const signTex = createStationSignTexture(stationName);
  const signGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-2.1, -0.45);
      s.lineTo(2.1, -0.45);
      s.lineTo(2.1, 0.45);
      s.lineTo(-2.1, 0.45);
      s.closePath();
      return s;
    })(),
    { depth: 0.06, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 }
  );
  const sPos = signGeo.attributes.position;
  const sUv = signGeo.attributes.uv;
  for (let i = 0; i < sPos.count; i++) {
    sUv.setXY(i, (sPos.getX(i) + 2.1) / 4.2, (sPos.getY(i) + 0.45) / 0.9);
  }
  sUv.needsUpdate = true;
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42, metalness: 0.15 });

  const trackSign = new THREE.Mesh(signGeo, signMat);
  trackSign.rotation.y = -Math.PI / 2;
  trackSign.position.set(-2.45, 2.95, 0);
  shelterGroup.add(trackSign);

  const gableSign = new THREE.Mesh(signGeo, signMat);
  gableSign.scale.set(0.68, 0.68, 1);
  gableSign.position.set(0, 3.25, 5.32);
  shelterGroup.add(gableSign);

  group.add(shelterGroup);

  // 5. Stylized 1920s Waiting Passenger Silhouettes (LatheGeometry coats, hats & luggage)
  const coatProfileGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.20, 0.0),
      new THREE.Vector2(0.18, 0.42),
      new THREE.Vector2(0.15, 0.92),
      new THREE.Vector2(0.18, 1.24),
      new THREE.Vector2(0.12, 1.38),
      new THREE.Vector2(0.055, 1.44),
      new THREE.Vector2(0.095, 1.54),
      new THREE.Vector2(0.085, 1.66),
      new THREE.Vector2(0.0, 1.68)
    ],
    20
  );
  const fedoraGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.085, 1.61),
      new THREE.Vector2(0.18, 1.61),
      new THREE.Vector2(0.10, 1.65),
      new THREE.Vector2(0.08, 1.74),
      new THREE.Vector2(0.0, 1.75)
    ],
    18
  );

  const passengerSpecs = [
    { x: 2.55, z: -12.2, doorZ: -6.5, color: 0x262936, scaleY: 1.02 },
    { x: 2.85, z: -11.4, doorZ: -6.5, color: 0x4f1e26, scaleY: 0.96 },
    { x: 2.45, z: -5.4, doorZ: -6.5, color: 0x2f251d, scaleY: 1.04 },
    { x: 2.90, z: 1.8, doorZ: 6.5, color: 0x1e2c2a, scaleY: 0.98 },
    { x: 2.50, z: 5.8, doorZ: 6.5, color: 0x3b242c, scaleY: 0.95 },
    { x: 2.75, z: 7.4, doorZ: 6.5, color: 0x24262c, scaleY: 1.03 },
    { x: 2.60, z: 13.8, doorZ: 20.3, color: 0x3b2b1e, scaleY: 1.0 }
  ];

  const passengers = [];
  passengerSpecs.forEach((ps, idx) => {
    const pMat = new THREE.MeshStandardMaterial({
      color: ps.color,
      roughness: 0.78,
      transparent: true,
      opacity: 1.0
    });
    const person = new THREE.Group();
    person.position.set(ps.x, platTopY, ps.z);
    person.scale.set(1, ps.scaleY, 1);

    const body = new THREE.Mesh(coatProfileGeo, pMat);
    body.castShadow = true;
    person.add(body);

    const hat = new THREE.Mesh(fedoraGeo, pMat);
    person.add(hat);

    group.add(person);
    passengers.push({
      mesh: person,
      material: pMat,
      baseX: ps.x,
      baseZ: ps.z,
      doorX: 1.72,
      doorZ: ps.doorZ,
      delay: idx * 0.14
    });
  });

  return {
    group,
    passengers,
    lanternLights,
    lanternMat,
    waitingCount: passengers.length
  };
}

/**
 * Station Approach, Stop (0 km/s) & Passenger Boarding State Machine
 */
export function createStationSystem({ onHudUpdate, onBoardingComplete } = {}) {
  const stations = new Map();

  let totalPassengers = 0;
  let journeyScore = 0;
  let boardingTimer = 0;
  let celebrationTimer = 0;
  let lastBoardedMsg = '';
  let scheduleProvider = null;
  let lastNextStationInfo = {
    hasTarget: false,
    stationName: 'KANYON HATTI',
    state: 'none',
    statusMode: 'cruise',
    deltaZMeters: Infinity,
    displayDistM: Infinity,
    atPlatform: false
  };

  function setScheduleProvider(fn) {
    scheduleProvider = typeof fn === 'function' ? fn : null;
  }

  function registerStation(chunkIndex, stationData) {
    stations.set(chunkIndex, {
      chunkIndex,
      ...stationData,
      state: 'upcoming'
    });
  }

  function unregisterStation(chunkIndex) {
    const st = stations.get(chunkIndex);
    if (st) {
      if (Array.isArray(st.passengers)) st.passengers.length = 0;
      if (Array.isArray(st.lanternLights)) st.lanternLights.length = 0;
      st.group = null;
      stations.delete(chunkIndex);
    }
  }

  function update(dt, distanceMeters, speedKmh) {
    const trainTrackZ = -distanceMeters;
    const displayKm = (distanceMeters * 3.0) / 1000.0;

    if (celebrationTimer > 0) {
      celebrationTimer = Math.max(0, celebrationTimer - dt);
    }

    let targetStation = null;
    let minAhead = Infinity;
    for (const st of stations.values()) {
      if (st.state === 'departed') continue;
      const deltaZ = trainTrackZ - st.stationTrackZ;
      if (deltaZ < -28.0) {
        st.state = 'departed';
        continue;
      }
      if (deltaZ < minAhead) {
        minAhead = deltaZ;
        targetStation = st;
      }
    }

    let statusText = 'KANYON SEYİR HALİNDE';
    let statusMode = 'cruise';
    let eyebrowLabel = 'SONRAKİ İSTASYON';
    const scheduled = !targetStation ? scheduleProvider?.(trainTrackZ) : null;
    const stationTitle = targetStation
      ? targetStation.stationName
      : scheduled
        ? scheduled.stationName
        : 'KANYON HATTI';
    const nextTrackZ = targetStation ? targetStation.stationTrackZ : scheduled ? scheduled.stationTrackZ : trainTrackZ;
    const displayDistM =
      targetStation || scheduled ? Math.max(0, Math.round((trainTrackZ - nextTrackZ) * 3.0)) : 0;

    if (targetStation) {
      const deltaZ = trainTrackZ - targetStation.stationTrackZ;
      const atPlatform = Math.abs(deltaZ) <= 26.0;

      if (targetStation.state === 'boarded') {
        eyebrowLabel = 'MEVCUT İSTASYON';
        if (celebrationTimer > 0) {
          statusText = lastBoardedMsg;
          statusMode = 'celebrate';
        } else {
          statusText = 'Harekete Hazır (W · GAZ)';
          statusMode = 'ready';
        }
      } else if (atPlatform) {
        eyebrowLabel = 'MEVCUT İSTASYON';
        if (speedKmh >= 1.5 && targetStation.state !== 'boarding') {
          statusText = 'İSTASYONDA DURUN (S · FREN)';
          statusMode = 'stop_prompt';
        } else {
          if (targetStation.state !== 'boarding') {
            targetStation.state = 'boarding';
            boardingTimer = 0;
            onBoardingComplete?.({ phase: 'start', stationName: targetStation.stationName });
          }

          boardingTimer += dt;
          const progress = Math.min(1.0, boardingTimer / 2.6);
          statusText = 'YOLCULAR BİNİYOR...';
          statusMode = 'boarding';

          for (const pl of targetStation.lanternLights) {
            pl.intensity = 1.8 + Math.sin(progress * Math.PI) * 2.2;
          }

          for (const p of targetStation.passengers) {
            const localT = Math.max(0, Math.min(1, (progress - p.delay * 0.35) / 0.65));
            const ease = localT * localT * (3 - 2 * localT);
            p.mesh.position.x = p.baseX + (p.doorX - p.baseX) * ease;
            p.mesh.position.z = p.baseZ + (p.doorZ - p.baseZ) * ease;
            p.material.opacity = Math.max(0, 1.0 - Math.max(0, (localT - 0.55) / 0.45));
            if (localT >= 0.99) p.mesh.visible = false;
          }

          if (boardingTimer >= 2.6) {
            targetStation.state = 'boarded';
            for (const pl of targetStation.lanternLights) pl.intensity = 1.8;

            const gained = targetStation.waitingCount;
            totalPassengers += gained;
            journeyScore += gained * 100 + 250;
            celebrationTimer = 2.6;
            lastBoardedMsg = `Yolcular Bindi! +${gained} Yolcu`;
            statusText = lastBoardedMsg;
            statusMode = 'celebrate';
            onBoardingComplete?.({ phase: 'done', stationName: targetStation.stationName, boardedCount: gained });
          }
        }
      } else {
        if (displayDistM <= 550) {
          statusText = `${stationTitle} · ${displayDistM} m`;
          statusMode = 'approach';
        } else {
          statusText = `${stationTitle} · ${(displayDistM / 1000).toFixed(2)} km`;
          statusMode = 'cruise';
        }
      }
    } else if (scheduled) {
      statusText = `${stationTitle} · ${(displayDistM / 1000).toFixed(2)} km`;
      statusMode = 'cruise';
    }

    const deltaZMeters = targetStation
      ? trainTrackZ - targetStation.stationTrackZ
      : scheduled
        ? trainTrackZ - scheduled.stationTrackZ
        : Infinity;
    const atPlatformNow = targetStation ? Math.abs(deltaZMeters) <= 26.0 : false;
    lastNextStationInfo = {
      hasTarget: Boolean(targetStation || scheduled),
      stationName: stationTitle,
      state: targetStation ? targetStation.state : scheduled ? 'upcoming' : 'none',
      statusMode,
      deltaZMeters,
      displayDistM: targetStation || scheduled ? displayDistM : Infinity,
      atPlatform: atPlatformNow
    };

    onHudUpdate?.({
      eyebrowLabel,
      stationName: stationTitle,
      statusText,
      statusMode,
      displayDistM,
      passengers: totalPassengers,
      score: journeyScore,
      distanceKm: displayKm
    });
  }

  return {
    setScheduleProvider,
    registerStation,
    unregisterStation,
    update,
    getNextStationInfo: () => ({ ...lastNextStationInfo }),
    getTotalPassengers: () => totalPassengers,
    getScore: () => journeyScore
  };
}
