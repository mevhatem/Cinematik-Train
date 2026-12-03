import * as THREE from 'three';
import { createVelvetTextureSet } from './MateryalVeIsik.js';

/**
 * Generates a dedicated 1024px Curtain Velvet material with subtle gold brocade edge trim.
 */
function createCurtainVelvetMaterial() {
  const baseVelvet = createVelvetTextureSet({
    baseRgb: [108, 13, 24],
    highlightRgb: [172, 32, 48],
    repeatX: 1,
    repeatY: 2
  });

  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(baseVelvet.map.image, 0, 0, size, size);

  // Subtle gold brocade border along the inner leading edge (u near 0)
  ctx.fillStyle = '#c89b4b';
  ctx.fillRect(10, 0, 14, size);
  ctx.fillStyle = '#8b1622';
  ctx.fillRect(28, 0, 8, size);
  ctx.fillStyle = '#dfba6b';
  ctx.fillRect(40, 0, 6, size);

  // Delicate repeating brocade diamond stitches in the gold band
  ctx.fillStyle = '#f2da99';
  for (let y = 16; y < size; y += 32) {
    ctx.beginPath();
    ctx.moveTo(17, y - 6);
    ctx.lineTo(22, y);
    ctx.lineTo(17, y + 6);
    ctx.lineTo(12, y);
    ctx.closePath();
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.needsUpdate = true;

  return new THREE.MeshPhysicalMaterial({
    map,
    normalMap: baseVelvet.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: baseVelvet.roughnessMap,
    roughness: 0.85,
    metalness: 0.0,
    sheen: 0.94,
    sheenRoughness: 0.42,
    sheenColor: new THREE.Color(0xe67280),
    side: THREE.DoubleSide,
    envMapIntensity: 0.38
  });
}

/**
 * Generates a high-subdivision (64x80) pleated velvet curtain panel with hourglass waist pinch,
 * cascading lower drapery folds, and smooth outward-oriented normals.
 * Local coordinates:
 * - Z is width along window (u=0 is inner leading edge facing window center, u=1 is outer pilaster edge)
 * - Y is height from top rod (v=0) down to bottom hem (v=1)
 * - X is depth into the room (+X points inward toward the aisle for side=-1, flipped by group rotation for side=+1)
 */
function createPleatedCurtainGeometry({
  topWidth = 0.44,
  height = 1.10,
  dirSign = 1, // +1 for panel on +Z side of window, -1 for panel on -Z side of window
  segU = 64,
  segV = 80
} = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 (top rod) .. 1 (bottom hem)

    // Hourglass waist pinch centered at v = 0.56 (approx y = windowSillY + 0.41m)
    const pinch = Math.exp(-Math.pow((v - 0.56) / 0.18, 2));
    // Lower flare below the tie-back waist
    const lowerFlare = v > 0.56 ? Math.pow((v - 0.56) / 0.44, 1.25) * 0.14 : 0.0;

    // Width contracts toward the outer edge at the tie-back waist
    const widthScale = 1.0 - pinch * 0.52 + lowerFlare;
    // Shift inner leading edge outward toward pilaster at waist so window opens in an hourglass curve
    const outerAnchorZ = dirSign * topWidth;
    const innerPullZ = dirSign * (pinch * 0.25 - lowerFlare * 0.08);

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU; // 0 = inner leading edge, 1 = outer edge

      // Base lateral Z across panel
      const zSpan = outerAnchorZ - innerPullZ;
      const zBase = innerPullZ + u * zSpan * widthScale;

      // 6 lush deep sinusoidal vertical pleats across the panel
      const pleatPhase = u * Math.PI * 12.0;
      const pleatWave =
        Math.sin(pleatPhase) * 0.78 +
        Math.sin(pleatPhase * 2.0 + 0.35) * 0.22;

      // Pleats compress slightly in depth at the waist & puff out softly above/below
      const pleatDepth = (0.022 + lowerFlare * 0.045) * (1.0 - pinch * 0.35);
      // Slight gentle forward bow near the tied waist (+X inward toward aisle)
      const waistBow = pinch * 0.026 * (1.0 - u * 0.45);
      // Subtle cascading hem drape offset
      const hemCurve = v > 0.85 ? Math.sin(u * Math.PI) * 0.012 * ((v - 0.85) / 0.15) : 0.0;

      const x = 0.022 + pleatWave * pleatDepth + waistBow;
      const y = -v * height - hemCurve;
      const z = zBase + Math.cos(pleatPhase) * 0.004 * (1.0 - pinch * 0.5);

      positions.push(x, y, z);
      uvs.push(u, v * 2.0);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      if (dirSign > 0) indices.push(a, b, c, b, d, c);
      else indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved scalloped velvet pelmet / valance crowning each window cleanly below the rod.
 */
function createScallopedPelmetGeometry({ width = 1.90, segU = 72, segV = 16 } = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU; // 0..1 across width
      const z = -width / 2 + u * width;

      // 3 graceful Belle Epoque scallops across the window top (deeper at sides, arched higher in center)
      const edgeArch = Math.pow(Math.abs(u - 0.5) * 2.0, 1.6) * 0.055;
      const scallop = Math.abs(Math.sin(u * Math.PI * 5.0)) * 0.028;
      const drop = (0.085 + edgeArch + scallop) * v;

      // Subtle gathered valance pleat ripples
      const gather = Math.sin(u * Math.PI * 26.0) * 0.0065 * v;
      const x = 0.054 + gather + v * 0.008;
      const y = -drop;

      positions.push(x, y, z);
      uvs.push(u * 2.0, v * 0.5);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the complete curtain + rod + rings + gold tie-back cord & tassel assembly for one window bay.
 */
function createWindowCurtainBuilder(materials) {
  const curtainVelvetMat = createCurtainVelvetMaterial();

  const rodY = 1.845;
  const panelHeight = 1.105; // reaches y = 0.74 (draping gently past 0.81 sill without touching chairs)
  const panelTopWidth = 0.44;
  const rodHalfSpan = 0.98;

  const panelPlusGeo = createPleatedCurtainGeometry({
    topWidth: panelTopWidth,
    height: panelHeight,
    dirSign: 1
  });
  const panelMinusGeo = createPleatedCurtainGeometry({
    topWidth: panelTopWidth,
    height: panelHeight,
    dirSign: -1
  });
  const pelmetGeo = createScallopedPelmetGeometry({ width: rodHalfSpan * 1.94 });

  // Turned brass curtain rod + finials + brackets + curtain rings
  const rodCurve = new THREE.LineCurve3(
    new THREE.Vector3(0.036, 0, -rodHalfSpan),
    new THREE.Vector3(0.036, 0, rodHalfSpan)
  );
  const rodGeo = new THREE.TubeGeometry(rodCurve, 24, 0.0085, 16, false);

  const finialGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.012, 0.004),
      new THREE.Vector2(0.01, 0.012),
      new THREE.Vector2(0.022, 0.026),
      new THREE.Vector2(0.024, 0.038),
      new THREE.Vector2(0.014, 0.052),
      new THREE.Vector2(0.004, 0.064),
      new THREE.Vector2(0.0, 0.068)
    ],
    24
  );
  finialGeo.rotateX(Math.PI / 2);

  const ringGeo = new THREE.TorusGeometry(0.0145, 0.0032, 12, 24);
  ringGeo.rotateY(Math.PI / 2);

  const rodBracketCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.04, 0, 0),
    new THREE.Vector3(0.01, 0.004, 0),
    new THREE.Vector3(0.036, -0.004, 0)
  ]);
  const rodBracketGeo = new THREE.TubeGeometry(rodBracketCurve, 12, 0.0065, 12, false);

  // Braided gold tie-back cord hugging the exact pinched waist envelope (z in [0.706, 0.815])
  const buildTieBackCordGeo = (dirSign) => {
    const cordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.015, 0.028, dirSign * 0.815),
      new THREE.Vector3(0.025, 0.016, dirSign * 0.812),
      new THREE.Vector3(0.064, 0.004, dirSign * 0.768),
      new THREE.Vector3(0.048, -0.004, dirSign * 0.708),
      new THREE.Vector3(0.014, -0.002, dirSign * 0.718),
      new THREE.Vector3(-0.015, 0.018, dirSign * 0.808)
    ]);
    return new THREE.TubeGeometry(cordCurve, 40, 0.0062, 12, false);
  };
  const cordPlusGeo = buildTieBackCordGeo(1);
  const cordMinusGeo = buildTieBackCordGeo(-1);

  const tieHookGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.016, 0.0),
      new THREE.Vector2(0.014, 0.007),
      new THREE.Vector2(0.006, 0.012),
      new THREE.Vector2(0.0, 0.015)
    ],
    20
  );
  tieHookGeo.rotateZ(-Math.PI / 2);

  const tasselBellGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.006, 0.008),
      new THREE.Vector2(0.015, -0.012),
      new THREE.Vector2(0.017, -0.028),
      new THREE.Vector2(0.011, -0.036),
      new THREE.Vector2(0.019, -0.068),
      new THREE.Vector2(0.021, -0.105),
      new THREE.Vector2(0.014, -0.112),
      new THREE.Vector2(0.0, -0.108)
    ],
    28
  );

  // Subtle gold fringe cord along the scalloped pelmet bottom edge
  const pelmetTrimPts = [];
  const trimSteps = 64;
  const trimW = rodHalfSpan * 1.94;
  for (let i = 0; i <= trimSteps; i++) {
    const u = i / trimSteps;
    const z = -trimW / 2 + u * trimW;
    const edgeArch = Math.pow(Math.abs(u - 0.5) * 2.0, 1.6) * 0.055;
    const scallop = Math.abs(Math.sin(u * Math.PI * 5.0)) * 0.028;
    const drop = 0.085 + edgeArch + scallop;
    pelmetTrimPts.push(new THREE.Vector3(0.062, -drop, z));
  }
  const pelmetTrimGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pelmetTrimPts), 72, 0.0042, 10, false);

  return function createWindowCurtains() {
    const group = new THREE.Group();
    group.position.y = rodY;

    // Brass rod, brackets & finials
    group.add(new THREE.Mesh(rodGeo, materials.brass));
    for (const dir of [-1, 1]) {
      const fin = new THREE.Mesh(finialGeo, materials.brass);
      fin.position.set(0.036, 0, dir * rodHalfSpan);
      if (dir === -1) fin.rotation.y = Math.PI;
      group.add(fin);

      const br = new THREE.Mesh(rodBracketGeo, materials.brass);
      br.position.set(0, 0, dir * (rodHalfSpan - 0.06));
      group.add(br);
    }

    // Scalloped velvet pelmet & gold braid border
    group.add(new THREE.Mesh(pelmetGeo, curtainVelvetMat));
    group.add(new THREE.Mesh(pelmetTrimGeo, materials.giltTrim));

    // Left & right pleated velvet curtain panels + brass rings + gold tie-back cords & tassels
    const waistOffsetY = -panelHeight * 0.56;
    for (const dir of [-1, 1]) {
      const panelZ = dir * 0.46;
      const panelMesh = new THREE.Mesh(dir > 0 ? panelPlusGeo : panelMinusGeo, curtainVelvetMat);
      panelMesh.position.z = panelZ;
      group.add(panelMesh);

      // 7 individual brass rings suspending each curtain top along the rod
      for (let r = 0; r < 7; r++) {
        const rz = panelZ + dir * (0.02 + (r / 6) * (panelTopWidth - 0.04));
        const ring = new THREE.Mesh(ringGeo, materials.brass);
        ring.position.set(0.036, 0, rz);
        group.add(ring);
      }

      // Gold braided tie-back cord + anchor rosette + sculpted tassel flush against the pinched waist
      const tieGroup = new THREE.Group();
      tieGroup.position.set(0, waistOffsetY, 0);
      tieGroup.add(new THREE.Mesh(dir > 0 ? cordPlusGeo : cordMinusGeo, materials.giltTrim));

      const hook = new THREE.Mesh(tieHookGeo, materials.brass);
      hook.position.set(-0.018, 0.023, dir * 0.812);
      tieGroup.add(hook);

      const tassel = new THREE.Mesh(tasselBellGeo, materials.giltTrim);
      tassel.position.set(0.052, -0.006, dir * 0.712);
      tieGroup.add(tassel);

      group.add(tieGroup);
    }

    group.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });

    return group;
  };
}

/**
 * Generates a high-resolution radial pleated champagne-silk lampshade (72+ radial pleats around 360 deg)
 * with outward-oriented normals and warm translucent silk glow.
 */
function createPleatedLampshadeGeometry({
  rBottom = 0.112,
  rTop = 0.056,
  height = 0.145,
  pleatCount = 40, // 40 crisp radial folds around 360 deg
  radialSegs = 160,
  heightSegs = 16
} = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs;
    const y = v * height;
    // Slight graceful bell waist flare
    const baseR = rBottom * (1 - v) + rTop * v - Math.sin(v * Math.PI) * 0.004;

    for (let ix = 0; ix <= radialSegs; ix++) {
      const u = ix / radialSegs;
      const theta = u * Math.PI * 2;
      // Crisp pleated accordion profile (triangular-sine blend)
      const wave = Math.sin(theta * pleatCount);
      const pleatAmp = 0.0052 * (1 - v * 0.42);
      const r = baseR + wave * pleatAmp;

      positions.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
      uvs.push(u, v);
    }
  }

  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * (radialSegs + 1) + ix;
      const b = a + 1;
      const c = a + (radialSegs + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the classic Orient-Express Turned Brass Table Lamp with pleated silk shade & warm PointLight.
 */
function createTableLampBuilder(materials) {
  const lampBaseGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.068, 0.0),
      new THREE.Vector2(0.068, 0.01),
      new THREE.Vector2(0.056, 0.022),
      new THREE.Vector2(0.036, 0.036),
      new THREE.Vector2(0.022, 0.055),
      new THREE.Vector2(0.016, 0.095),
      new THREE.Vector2(0.028, 0.13),
      new THREE.Vector2(0.026, 0.155),
      new THREE.Vector2(0.014, 0.18),
      new THREE.Vector2(0.012, 0.235),
      new THREE.Vector2(0.022, 0.248),
      new THREE.Vector2(0.0, 0.252)
    ],
    32
  );

  // Brass harp wire loop cradling the shade
  const harpCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.022, 0.242, 0),
    new THREE.Vector3(-0.048, 0.295, 0),
    new THREE.Vector3(-0.025, 0.365, 0),
    new THREE.Vector3(0.0, 0.376, 0),
    new THREE.Vector3(0.025, 0.365, 0),
    new THREE.Vector3(0.048, 0.295, 0),
    new THREE.Vector3(0.022, 0.242, 0)
  ]);
  const harpGeo = new THREE.TubeGeometry(harpCurve, 32, 0.0028, 10, false);

  const topFinialGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.372),
      new THREE.Vector2(0.012, 0.376),
      new THREE.Vector2(0.008, 0.388),
      new THREE.Vector2(0.013, 0.398),
      new THREE.Vector2(0.005, 0.412),
      new THREE.Vector2(0.0, 0.42)
    ],
    24
  );

  const shadeGeo = createPleatedLampshadeGeometry();
  const bottomTrimRingGeo = new THREE.TorusGeometry(0.112, 0.0034, 12, 64);
  bottomTrimRingGeo.rotateX(Math.PI / 2);
  const topTrimRingGeo = new THREE.TorusGeometry(0.056, 0.003, 12, 48);
  topTrimRingGeo.rotateX(Math.PI / 2);

  // Warm champagne-ivory pleated silk shade material (tuned so radial pleats stay crisp, never blown white)
  const silkShadeMat = new THREE.MeshStandardMaterial({
    color: 0xf7e1b6,
    emissive: new THREE.Color(0xffb85e),
    emissiveIntensity: 0.46,
    roughness: 0.52,
    metalness: 0.02,
    side: THREE.DoubleSide
  });

  // Glowing inner warm bulb core
  const bulbGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.016, 0.012),
      new THREE.Vector2(0.021, 0.028),
      new THREE.Vector2(0.014, 0.044),
      new THREE.Vector2(0.0, 0.05)
    ],
    20
  );
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4ad });

  return function createTableLamp() {
    const lamp = new THREE.Group();
    const lampShadeMat = silkShadeMat.clone();
    const lampBulbMat = bulbMat.clone();

    const base = new THREE.Mesh(lampBaseGeo, materials.brass);
    base.castShadow = true;
    base.receiveShadow = true;
    lamp.add(base);

    lamp.add(new THREE.Mesh(harpGeo, materials.brass));
    lamp.add(new THREE.Mesh(topFinialGeo, materials.brass));

    const shade = new THREE.Mesh(shadeGeo, lampShadeMat);
    shade.position.y = 0.225;
    lamp.add(shade);

    const botRing = new THREE.Mesh(bottomTrimRingGeo, materials.giltTrim);
    botRing.position.y = 0.225;
    lamp.add(botRing);

    const topRing = new THREE.Mesh(topTrimRingGeo, materials.giltTrim);
    topRing.position.y = 0.37;
    lamp.add(topRing);

    const bulb = new THREE.Mesh(bulbGeo, lampBulbMat);
    bulb.position.y = 0.255;
    lamp.add(bulb);

    // Intimate warm pool casting golden glow onto tablecloth, crystal, and nearby velvet seats
    const light = new THREE.PointLight(0xffb454, 0.78, 2.3, 1.72);
    light.castShadow = false;
    light.position.set(0, 0.285, 0);
    lamp.add(light);

    lamp.userData.lampControl = {
      light,
      shadeMat: lampShadeMat,
      bulbMat: lampBulbMat,
      baseIntensity: 0.78,
      baseEmissive: 0.46,
      isOn: true
    };

    return lamp;
  };
}

/**
 * Builds luxury tableware place settings & bud vase with crimson rose per dining table.
 */
function createTablewareBuilder(materials) {
  const porcelainMat = new THREE.MeshPhysicalMaterial({
    color: 0xfbf7ee,
    roughness: 0.14,
    metalness: 0.02,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.75
  });

  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.025,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    reflectivity: 1.0,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 1.65
  });

  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xe2e6eb,
    roughness: 0.14,
    metalness: 0.96,
    envMapIntensity: 1.25
  });

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x204728,
    roughness: 0.45,
    metalness: 0.04
  });

  const roseMat = new THREE.MeshPhysicalMaterial({
    color: 0x991124,
    roughness: 0.62,
    sheen: 0.85,
    sheenColor: new THREE.Color(0xde4758),
    side: THREE.DoubleSide
  });

  // Ivory & Gold Porcelain Charger Plate + Rim Ring
  const plateGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.003),
      new THREE.Vector2(0.068, 0.003),
      new THREE.Vector2(0.082, 0.009),
      new THREE.Vector2(0.112, 0.015),
      new THREE.Vector2(0.116, 0.012),
      new THREE.Vector2(0.08, 0.006),
      new THREE.Vector2(0.065, 0.001),
      new THREE.Vector2(0.0, 0.0)
    ],
    40
  );
  const plateGoldRimGeo = new THREE.TorusGeometry(0.111, 0.0018, 10, 48);
  plateGoldRimGeo.rotateX(Math.PI / 2);

  // Turned Crystal Wine Glass (thin foot, slender stem, tulip bowl with inner wall)
  const wineGlassGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.001),
      new THREE.Vector2(0.028, 0.001),
      new THREE.Vector2(0.027, 0.003),
      new THREE.Vector2(0.005, 0.008),
      new THREE.Vector2(0.0032, 0.045),
      new THREE.Vector2(0.0035, 0.072),
      new THREE.Vector2(0.026, 0.095),
      new THREE.Vector2(0.032, 0.125),
      new THREE.Vector2(0.028, 0.155),
      new THREE.Vector2(0.0265, 0.155),
      new THREE.Vector2(0.03, 0.125),
      new THREE.Vector2(0.024, 0.097),
      new THREE.Vector2(0.0, 0.082)
    ],
    32
  );

  // Sculpted Silver Knife & Fork (beveled ExtrudeGeometry silhouettes)
  const knifeShape = new THREE.Shape();
  knifeShape.moveTo(-0.004, -0.09);
  knifeShape.lineTo(0.004, -0.09);
  knifeShape.lineTo(0.0045, 0.0);
  knifeShape.lineTo(0.0065, 0.075);
  knifeShape.quadraticCurveTo(0.004, 0.095, -0.003, 0.088);
  knifeShape.lineTo(-0.004, 0.0);
  knifeShape.closePath();
  const knifeGeo = new THREE.ExtrudeGeometry(knifeShape, {
    depth: 0.0022,
    bevelEnabled: true,
    bevelThickness: 0.0008,
    bevelSize: 0.0008,
    bevelSegments: 2
  });
  knifeGeo.rotateX(-Math.PI / 2);

  const forkShape = new THREE.Shape();
  forkShape.moveTo(-0.0035, -0.085);
  forkShape.lineTo(0.0035, -0.085);
  forkShape.lineTo(0.003, 0.02);
  forkShape.lineTo(0.009, 0.045);
  forkShape.lineTo(0.0085, 0.082);
  forkShape.lineTo(0.0045, 0.082);
  forkShape.lineTo(0.004, 0.052);
  forkShape.lineTo(0.0015, 0.052);
  forkShape.lineTo(0.0015, 0.084);
  forkShape.lineTo(-0.0015, 0.084);
  forkShape.lineTo(-0.0015, 0.052);
  forkShape.lineTo(-0.004, 0.052);
  forkShape.lineTo(-0.0045, 0.082);
  forkShape.lineTo(-0.0085, 0.082);
  forkShape.lineTo(-0.009, 0.045);
  forkShape.lineTo(-0.003, 0.02);
  forkShape.closePath();
  const forkGeo = new THREE.ExtrudeGeometry(forkShape, {
    depth: 0.002,
    bevelEnabled: true,
    bevelThickness: 0.0007,
    bevelSize: 0.0007,
    bevelSegments: 2
  });
  forkGeo.rotateX(-Math.PI / 2);

  // Folded Ivory Damask Linen Napkin resting neatly on charger plate
  const napkinShape = new THREE.Shape();
  napkinShape.moveTo(-0.046, -0.068);
  napkinShape.lineTo(0.046, -0.068);
  napkinShape.lineTo(0.04, 0.068);
  napkinShape.lineTo(-0.04, 0.068);
  napkinShape.closePath();
  const napkinGeo = new THREE.ExtrudeGeometry(napkinShape, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.005,
    bevelSegments: 3
  });
  napkinGeo.rotateX(-Math.PI / 2);

  // Turned Brass Bud Vase + Rose Stem, Leaves & Layered Velvet Rose Petals
  const vaseGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.024, 0.0),
      new THREE.Vector2(0.023, 0.008),
      new THREE.Vector2(0.014, 0.022),
      new THREE.Vector2(0.021, 0.052),
      new THREE.Vector2(0.009, 0.095),
      new THREE.Vector2(0.015, 0.125),
      new THREE.Vector2(0.012, 0.128),
      new THREE.Vector2(0.006, 0.105)
    ],
    28
  );

  const stemGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.10, 0),
      new THREE.Vector3(0.004, 0.145, 0.003),
      new THREE.Vector3(-0.003, 0.185, -0.002)
    ]),
    12,
    0.0022,
    8,
    false
  );

  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.014, 0.014, 0.004, 0.036);
  leafShape.quadraticCurveTo(-0.012, 0.018, 0, 0);
  const leafGeo = new THREE.ExtrudeGeometry(leafShape, {
    depth: 0.0012,
    bevelEnabled: true,
    bevelThickness: 0.0005,
    bevelSize: 0.0005,
    bevelSegments: 2
  });

  const roseCupGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.012, 0.004),
      new THREE.Vector2(0.017, 0.016),
      new THREE.Vector2(0.013, 0.028),
      new THREE.Vector2(0.007, 0.024),
      new THREE.Vector2(0.003, 0.012)
    ],
    20
  );

  return function createTableware() {
    const group = new THREE.Group();

    // Two facing place settings shifted toward aisle (+X in canonical port orientation)
    for (const dir of [-1, 1]) {
      const setting = new THREE.Group();
      setting.position.set(0.065, 0, dir * 0.165);
      if (dir === 1) setting.rotation.y = Math.PI;

      const plate = new THREE.Mesh(plateGeo, porcelainMat);
      plate.castShadow = true;
      plate.receiveShadow = true;
      setting.add(plate);

      const rim = new THREE.Mesh(plateGoldRimGeo, materials.giltTrim);
      rim.position.y = 0.0145;
      setting.add(rim);

      const napkin = new THREE.Mesh(napkinGeo, materials.damaskLinen);
      napkin.position.set(0, 0.005, 0);
      napkin.rotation.y = 0.08;
      napkin.castShadow = true;
      napkin.receiveShadow = true;
      setting.add(napkin);

      const fork = new THREE.Mesh(forkGeo, silverMat);
      fork.position.set(0.142, 0.002, 0.005);
      setting.add(fork);

      const knife = new THREE.Mesh(knifeGeo, silverMat);
      knife.position.set(-0.142, 0.002, 0.005);
      setting.add(knife);

      const glass = new THREE.Mesh(wineGlassGeo, crystalMat);
      glass.position.set(-0.11, 0, 0.11);
      setting.add(glass);

      group.add(setting);
    }

    // Small turned brass bud vase with crimson rose bud on the window side beside the lamp
    const vaseGroup = new THREE.Group();
    vaseGroup.position.set(-0.18, 0, -0.15);
    const vase = new THREE.Mesh(vaseGeo, materials.brass);
    vase.castShadow = true;
    vaseGroup.add(vase);
    vaseGroup.add(new THREE.Mesh(stemGeo, leafMat));

    const leaf1 = new THREE.Mesh(leafGeo, leafMat);
    leaf1.position.set(0.002, 0.145, 0.002);
    leaf1.rotation.set(0.65, 0.4, -0.7);
    vaseGroup.add(leaf1);

    const leaf2 = new THREE.Mesh(leafGeo, leafMat);
    leaf2.position.set(-0.001, 0.158, -0.002);
    leaf2.rotation.set(-0.6, 2.2, 0.55);
    vaseGroup.add(leaf2);

    const rose = new THREE.Mesh(roseCupGeo, roseMat);
    rose.position.set(-0.003, 0.184, -0.002);
    rose.rotation.z = 0.12;
    vaseGroup.add(rose);

    group.add(vaseGroup);

    return group;
  };
}

/**
 * Builds and places all window curtains, tie-backs, brass table lamps, and luxury tableware
 * aligned cleanly with COACH_LAYOUT and KoltukVeMasa dining tables.
 */
export function buildCurtainsAndAccessories(materials, layout) {
  const group = new THREE.Group();
  group.name = 'CurtainsAndAccessories';

  const createCurtains = createWindowCurtainBuilder(materials);
  const createLamp = createTableLampBuilder(materials);
  const createTableware = createTablewareBuilder(materials);

  const tableOffsetX = 0.96;
  const tableTopY = layout.tableHeightY + 0.005;
  const tableLamps = [];

  for (const side of [-1, 1]) {
    for (const bayZ of layout.bayZPositions) {
      // Window curtains + pelmet + gold tassel tie-backs
      const curtains = createCurtains();
      curtains.position.x = side * (layout.innerWallX - 0.042);
      curtains.position.z = bayZ;
      if (side === 1) curtains.rotation.y = Math.PI;
      group.add(curtains);

      // Table lamp (positioned toward window side of tabletop)
      const lamp = createLamp();
      lamp.position.set(side * (tableOffsetX + 0.24), tableTopY, bayZ);
      group.add(lamp);
      if (lamp.userData.lampControl) {
        tableLamps.push({
          ...lamp.userData.lampControl,
          group: lamp,
          localPos: lamp.position.clone(),
          side,
          bayZ
        });
      }

      // Tableware place settings + brass bud vase
      const tableware = createTableware();
      tableware.position.set(side * tableOffsetX, tableTopY, bayZ);
      if (side === 1) tableware.rotation.y = Math.PI;
      group.add(tableware);
    }
  }

  group.userData.tableLamps = tableLamps;
  return group;
}
