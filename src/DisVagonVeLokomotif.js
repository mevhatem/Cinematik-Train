import * as THREE from 'three';
import { WORLD_CONFIG } from './DisAtmosfer.js';
import { COACH_LAYOUT, getVaultY } from './VagonGovde.js';
import { attachSnowAndWindowLight } from './KanyonVeViyaduk.js';

function fract(x) {
  return x - Math.floor(x);
}

function hash2(x, y) {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}

function valueNoise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function scaleWorldUVs(geometry, scale = 0.45) {
  const pos = geometry.attributes.position;
  const nrm = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  if (!pos || !uv) return geometry;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = nrm ? Math.abs(nrm.getX(i)) : 0;
    const ny = nrm ? Math.abs(nrm.getY(i)) : 0;
    const nz = nrm ? Math.abs(nrm.getZ(i)) : 1;
    if (ny > nx && ny > nz) uv.setXY(i, x * scale, z * scale);
    else if (nx > nz) uv.setXY(i, z * scale, y * scale);
    else uv.setXY(i, x * scale, y * scale);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * 1024px Procedural Riveted Steel & Painted Coach Metal PBR Textures
 */
function createExteriorMaterials(baseMaterials) {
  const size = 1024;

  const buildRivetedMap = (baseRgb, darkRgb, { rivets = true } = {}) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const heightBuf = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      const ny = y / size;
      for (let x = 0; x < size; x++) {
        const nx = x / size;
        const idx = y * size + x;
        const n = valueNoise2D(nx * 18.0, ny * 18.0);
        const fine = valueNoise2D(nx * 90.0, ny * 90.0);

        // Panel seam lines every 256px
        const seamX = Math.min(x % 256, 256 - (x % 256));
        const seamY = Math.min(y % 256, 256 - (y % 256));
        const isSeam = seamX < 2.2 || seamY < 2.2;

        // Rivet rows near panel seams
        let isRivet = false;
        if (rivets && ((seamX > 10 && seamX < 18) || (seamY > 10 && seamY < 18))) {
          const rx = (x % 32) - 16;
          const ry = (y % 32) - 16;
          if (rx * rx + ry * ry < 14) isRivet = true;
        }

        const tone = n * 0.65 + fine * 0.35;
        const p = idx * 4;
        if (isSeam) {
          data[p] = clampByte(darkRgb[0] * 0.65);
          data[p + 1] = clampByte(darkRgb[1] * 0.65);
          data[p + 2] = clampByte(darkRgb[2] * 0.65);
          heightBuf[idx] = 0.2;
        } else if (isRivet) {
          data[p] = clampByte(baseRgb[0] * 1.15);
          data[p + 1] = clampByte(baseRgb[1] * 1.15);
          data[p + 2] = clampByte(baseRgb[2] * 1.15);
          heightBuf[idx] = 0.88;
        } else {
          data[p] = clampByte(darkRgb[0] * (1 - tone) + baseRgb[0] * tone);
          data[p + 1] = clampByte(darkRgb[1] * (1 - tone) + baseRgb[1] * tone);
          data[p + 2] = clampByte(darkRgb[2] * (1 - tone) + baseRgb[2] * tone);
          heightBuf[idx] = 0.45 + tone * 0.14;
        }
        data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const nCanvas = document.createElement('canvas');
    nCanvas.width = size;
    nCanvas.height = size;
    const nCtx = nCanvas.getContext('2d');
    const nImg = nCtx.createImageData(size, size);
    const nData = nImg.data;
    const str = 2.4;
    for (let y = 0; y < size; y++) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        const dx = (heightBuf[y * size + xm] - heightBuf[y * size + xp]) * str;
        const dy = (heightBuf[ym * size + x] - heightBuf[yp * size + x]) * str;
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        const p = (y * size + x) * 4;
        nData[p] = clampByte((dx * inv * 0.5 + 0.5) * 255);
        nData[p + 1] = clampByte((dy * inv * 0.5 + 0.5) * 255);
        nData[p + 2] = clampByte((inv * 0.5 + 0.5) * 255);
        nData[p + 3] = 255;
      }
    }
    nCtx.putImageData(nImg, 0, 0);

    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;

    const normalMap = new THREE.CanvasTexture(nCanvas);
    normalMap.wrapS = THREE.RepeatWrapping;
    normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.anisotropy = 8;

    return { map, normalMap };
  };

  // Orient-Express Midnight Blue (#0f1f3a), Weathered Champagne-Cream, Boiler Iron
  const blueTex = buildRivetedMap([18, 38, 72], [9, 20, 42], { rivets: true });
  const creamTex = buildRivetedMap([196, 182, 154], [160, 146, 122], { rivets: false });
  const ironTex = buildRivetedMap([44, 46, 52], [22, 24, 28], { rivets: true });

  // 1024x256 "WAGON-RESTAURANT" Brass Nameplate Plaque Texture
  const plaqueCanvas = document.createElement('canvas');
  plaqueCanvas.width = 1024;
  plaqueCanvas.height = 256;
  const pCtx = plaqueCanvas.getContext('2d');
  pCtx.fillStyle = '#12223d';
  pCtx.fillRect(0, 0, 1024, 256);
  pCtx.strokeStyle = '#d4aa58';
  pCtx.lineWidth = 14;
  pCtx.strokeRect(18, 18, 988, 220);
  pCtx.lineWidth = 4;
  pCtx.strokeRect(34, 34, 956, 188);
  pCtx.fillStyle = '#e8c474';
  pCtx.font = 'bold 64px Georgia, serif';
  pCtx.textAlign = 'center';
  pCtx.textBaseline = 'middle';
  pCtx.fillText('WAGON-RESTAURANT', 512, 132);
  const plaqueTex = new THREE.CanvasTexture(plaqueCanvas);
  plaqueTex.colorSpace = THREE.SRGBColorSpace;
  plaqueTex.anisotropy = 8;

  return {
    midnightBlue: new THREE.MeshStandardMaterial({
      map: blueTex.map,
      normalMap: blueTex.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.34,
      metalness: 0.42,
      envMapIntensity: 0.85
    }),
    creamLivery: new THREE.MeshStandardMaterial({
      map: creamTex.map,
      normalMap: creamTex.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.38,
      metalness: 0.16,
      envMapIntensity: 0.65
    }),
    boilerIron: new THREE.MeshStandardMaterial({
      map: ironTex.map,
      normalMap: ironTex.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.42,
      metalness: 0.78,
      envMapIntensity: 0.85
    }),
    chassisDark: new THREE.MeshStandardMaterial({
      color: 0x181a1e,
      roughness: 0.58,
      metalness: 0.72,
      envMapIntensity: 0.6
    }),
    steelWheel: new THREE.MeshStandardMaterial({
      color: 0x7b838c,
      roughness: 0.28,
      metalness: 0.92,
      envMapIntensity: 1.1
    }),
    roofSlate: new THREE.MeshStandardMaterial({
      color: 0x262930,
      normalMap: ironTex.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.62,
      metalness: 0.45,
      envMapIntensity: 0.55
    }),
    bellowsRubber: new THREE.MeshStandardMaterial({
      color: 0x161416,
      roughness: 0.84,
      metalness: 0.08
    }),
    coalMat: new THREE.MeshStandardMaterial({
      color: 0x131418,
      roughness: 0.48,
      metalness: 0.25,
      envMapIntensity: 0.65
    }),
    warmWindowGlow: new THREE.MeshStandardMaterial({
      color: 0xffa834,
      emissive: new THREE.Color(0xff8a18),
      emissiveIntensity: 1.55,
      roughness: 0.25,
      metalness: 0.05
    }),
    fireboxGlow: new THREE.MeshStandardMaterial({
      color: 0xff8c28,
      emissive: new THREE.Color(0xff5a12),
      emissiveIntensity: 2.4,
      roughness: 0.4
    }),
    plaqueMat: new THREE.MeshStandardMaterial({
      map: plaqueTex,
      roughness: 0.28,
      metalness: 0.75,
      envMapIntensity: 0.9
    }),
    brass: baseMaterials.brass,
    giltTrim: baseMaterials.giltTrim
  };
}

/**
 * Creates a LatheGeometry flanged passenger/tender steel wheel seated precisely at radius R.
 */
function createFlangedWheelGeo(radius = 0.46, treadWidth = 0.12) {
  const rFlange = radius + 0.026;
  const rInner = radius - 0.065;
  const geo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, -treadWidth * 0.5),
      new THREE.Vector2(0.11, -treadWidth * 0.5),
      new THREE.Vector2(0.11, -treadWidth * 0.25),
      new THREE.Vector2(rInner, -treadWidth * 0.22),
      new THREE.Vector2(rInner, -treadWidth * 0.52),
      new THREE.Vector2(rFlange, -treadWidth * 0.52),
      new THREE.Vector2(rFlange, -treadWidth * 0.36),
      new THREE.Vector2(radius, -treadWidth * 0.30),
      new THREE.Vector2(radius, treadWidth * 0.48),
      new THREE.Vector2(rInner, treadWidth * 0.48),
      new THREE.Vector2(rInner, treadWidth * 0.22),
      new THREE.Vector2(0.11, treadWidth * 0.25),
      new THREE.Vector2(0.11, treadWidth * 0.5),
      new THREE.Vector2(0.0, treadWidth * 0.5)
    ],
    32
  );
  geo.rotateZ(Math.PI / 2);
  return geo;
}

/**
 * Builds a rotating 4-wheel passenger bogie with equalizer beams, helical coil springs,
 * journal boxes, and flanged steel wheels resting accurately on railTopY = -1.18.
 */
function createPassengerBogieBuilder(extMats) {
  const wheelR = 0.46;
  const axleY = WORLD_CONFIG.railTopY + wheelR; // -0.72
  const wheelGeo = createFlangedWheelGeo(wheelR, 0.12);

  // Turned steel axle shaft
  const axleGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, -0.82),
      new THREE.Vector2(0.055, -0.82),
      new THREE.Vector2(0.055, 0.82),
      new THREE.Vector2(0.0, 0.82)
    ],
    18
  );
  axleGeo.rotateZ(Math.PI / 2);

  // Sculpted steel bogie side-frame equalizer bar (ExtrudeGeometry)
  const frameShape = new THREE.Shape();
  frameShape.moveTo(-1.42, 0.14);
  frameShape.lineTo(-1.12, 0.20);
  frameShape.lineTo(1.12, 0.20);
  frameShape.lineTo(1.42, 0.14);
  frameShape.lineTo(1.38, -0.06);
  frameShape.lineTo(0.88, -0.06);
  frameShape.lineTo(0.65, -0.14);
  frameShape.lineTo(-0.65, -0.14);
  frameShape.lineTo(-0.88, -0.06);
  frameShape.lineTo(-1.38, -0.06);
  frameShape.closePath();

  const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2
  });
  frameGeo.translate(0, 0, -0.04);
  frameGeo.rotateY(Math.PI / 2);

  // Helical steel coil spring (TubeGeometry helix)
  const springPts = [];
  const turns = 5.5;
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const a = t * turns * Math.PI * 2;
    springPts.push(new THREE.Vector3(Math.cos(a) * 0.058, t * 0.20 - 0.10, Math.sin(a) * 0.058));
  }
  const springGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(springPts), 48, 0.012, 8, false);

  return function createBogie(rotatingWheelsList) {
    const bogie = new THREE.Group();

    // Two wheelsets at z = +-1.15m
    for (const az of [-1.15, 1.15]) {
      const wheelset = new THREE.Group();
      wheelset.position.set(0, axleY, az);
      wheelset.add(new THREE.Mesh(axleGeo, extMats.chassisDark));

      for (const side of [-1, 1]) {
        const w = new THREE.Mesh(wheelGeo, extMats.steelWheel);
        w.position.x = side * 0.72;
        if (side === -1) w.rotation.y = Math.PI;
        wheelset.add(w);
      }
      bogie.add(wheelset);
      if (rotatingWheelsList) rotatingWheelsList.push({ mesh: wheelset, radius: wheelR });
    }

    // Side equalizer frames + helical springs at x = +-0.92m
    for (const side of [-1, 1]) {
      const sf = new THREE.Mesh(frameGeo, extMats.chassisDark);
      sf.position.set(side * 0.94, axleY + 0.04, 0);
      bogie.add(sf);

      for (const sz of [-0.26, 0.26]) {
        const sp = new THREE.Mesh(springGeo, extMats.chassisDark);
        sp.position.set(side * 0.94, axleY + 0.04, sz);
        bogie.add(sp);
      }
    }

    // Center bolster beam connecting bogie to coach underframe
    const bolsterGeo = new THREE.ExtrudeGeometry(
      (() => {
        const s = new THREE.Shape();
        s.moveTo(-0.98, -0.10);
        s.lineTo(0.98, -0.10);
        s.lineTo(0.98, 0.12);
        s.lineTo(-0.98, 0.12);
        s.closePath();
        return s;
      })(),
      { depth: 0.42, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }
    );
    bolsterGeo.translate(0, 0, -0.21);
    const bolster = new THREE.Mesh(bolsterGeo, extMats.chassisDark);
    bolster.position.y = axleY + 0.34;
    bogie.add(bolster);

    bogie.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });

    return bogie;
  };
}

/**
 * Builds shared coach underframe, clerestory roof, torpedo ventilators, buffers & accordion bellows
 * for both the Hero Dining Car and the 3 Trailing Passenger Coaches.
 */
function buildCoachRoofAndUnderframe(extMats, length, createBogie, rotatingWheelsList, { isHero = false } = {}) {
  const group = new THREE.Group();
  const halfLen = length * 0.5;
  const hw = 1.66; // strictly >= outerWallX = 1.62 so zero interior clipping

  // 1) Sculpted Arched Clerestory Roof (above ceilingCenterY = 2.66m)
  const roofShape = new THREE.Shape();
  const steps = 32;
  for (let i = 0; i <= steps; i++) {
    const x = -hw + (i / steps) * (hw * 2);
    const y = getVaultY(Math.min(COACH_LAYOUT.innerWallX, Math.abs(x)), COACH_LAYOUT) + 0.06;
    if (i === 0) roofShape.moveTo(x, y);
    else roofShape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const x = -hw + (i / steps) * (hw * 2);
    const y = getVaultY(Math.min(COACH_LAYOUT.innerWallX, Math.abs(x)), COACH_LAYOUT) + 0.16;
    roofShape.lineTo(x, y);
  }
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: length + 0.12,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.02,
    bevelSegments: 2
  });
  roofGeo.translate(0, 0, -(length + 0.12) * 0.5);
  scaleWorldUVs(roofGeo, 0.35);
  const roofMesh = new THREE.Mesh(roofGeo, extMats.roofSlate);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  group.add(roofMesh);

  // Raised Central Clerestory Monitor Roof (y = 2.74 .. 3.04)
  const clereShape = new THREE.Shape();
  clereShape.moveTo(-0.62, 2.74);
  clereShape.lineTo(0.62, 2.74);
  clereShape.lineTo(0.56, 2.94);
  clereShape.quadraticCurveTo(0, 3.08, -0.56, 2.94);
  clereShape.closePath();
  const clereGeo = new THREE.ExtrudeGeometry(clereShape, {
    depth: length - 0.8,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 2
  });
  clereGeo.translate(0, 0, -(length - 0.8) * 0.5);
  const clereMesh = new THREE.Mesh(clereGeo, extMats.roofSlate);
  clereMesh.castShadow = true;
  group.add(clereMesh);

  // Brass Torpedo Ventilators along the clerestory roof (LatheGeometry)
  const ventGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.028, 0.0),
      new THREE.Vector2(0.028, 0.065),
      new THREE.Vector2(0.078, 0.085),
      new THREE.Vector2(0.082, 0.115),
      new THREE.Vector2(0.042, 0.145),
      new THREE.Vector2(0.0, 0.155)
    ],
    20
  );
  for (let vz = -halfLen + 1.4; vz <= halfLen - 1.4; vz += 2.4) {
    for (const vx of [-0.42, 0.42]) {
      const vent = new THREE.Mesh(ventGeo, extMats.brass);
      vent.position.set(vx, 2.94, vz);
      group.add(vent);
    }
  }

  // 2) Steel Underframe Chassis, Brake Cylinders & Truss Rods (strictly y <= -0.05)
  const sillShape = new THREE.Shape();
  sillShape.moveTo(-1.54, -0.26);
  sillShape.lineTo(1.54, -0.26);
  sillShape.lineTo(1.54, -0.04);
  sillShape.lineTo(-1.54, -0.04);
  sillShape.closePath();
  const sillGeo = new THREE.ExtrudeGeometry(sillShape, {
    depth: length - 0.06,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2
  });
  sillGeo.translate(0, 0, -(length - 0.06) * 0.5);
  const sillMesh = new THREE.Mesh(sillGeo, extMats.chassisDark);
  sillMesh.castShadow = true;
  group.add(sillMesh);

  // Underframe brake reservoirs & battery boxes (turned LatheGeometry tanks + beveled boxes)
  const tankGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, -0.52),
      new THREE.Vector2(0.18, -0.50),
      new THREE.Vector2(0.20, -0.44),
      new THREE.Vector2(0.20, 0.44),
      new THREE.Vector2(0.18, 0.50),
      new THREE.Vector2(0.0, 0.52)
    ],
    20
  );
  tankGeo.rotateX(Math.PI / 2);
  for (const sx of [-0.65, 0.65]) {
    const tank = new THREE.Mesh(tankGeo, extMats.chassisDark);
    tank.position.set(sx, -0.44, 0);
    tank.castShadow = true;
    group.add(tank);
  }

  // Steel queen-post truss rods beneath underframe
  for (const sx of [-1.22, 1.22]) {
    const trussCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, -0.22, -halfLen + 2.2),
      new THREE.Vector3(sx, -0.56, -1.6),
      new THREE.Vector3(sx, -0.56, 1.6),
      new THREE.Vector3(sx, -0.22, halfLen - 2.2)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(trussCurve, 24, 0.018, 8, false), extMats.chassisDark));
  }

  // 3) End Buffers & Ribbed Accordion Gangway Bellows at Z = +-halfLen
  const bufferGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.08, 0.0),
      new THREE.Vector2(0.06, 0.14),
      new THREE.Vector2(0.05, 0.34),
      new THREE.Vector2(0.15, 0.38),
      new THREE.Vector2(0.155, 0.42),
      new THREE.Vector2(0.0, 0.42)
    ],
    20
  );
  bufferGeo.rotateX(Math.PI / 2);

  // Ribbed accordion gangway bellows (5 pleated loops)
  const bellowsShape = new THREE.Shape();
  bellowsShape.moveTo(-0.56, 0.0);
  bellowsShape.lineTo(0.56, 0.0);
  bellowsShape.lineTo(0.56, 1.98);
  bellowsShape.quadraticCurveTo(0, 2.22, -0.56, 1.98);
  bellowsShape.closePath();
  const bellowsHole = new THREE.Path();
  bellowsHole.moveTo(-0.44, 0.08);
  bellowsHole.lineTo(0.44, 0.08);
  bellowsHole.lineTo(0.44, 1.88);
  bellowsHole.quadraticCurveTo(0, 2.08, -0.44, 1.88);
  bellowsHole.closePath();
  bellowsShape.holes.push(bellowsHole);
  const bellowsRibGeo = new THREE.ExtrudeGeometry(bellowsShape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.022,
    bevelSegments: 2
  });

  for (const endDir of [-1, 1]) {
    for (const bx of [-0.88, 0.88]) {
      const buf = new THREE.Mesh(bufferGeo, extMats.chassisDark);
      buf.position.set(bx, -0.14, endDir * halfLen);
      if (endDir === -1) buf.rotation.y = Math.PI;
      group.add(buf);
    }

    for (let r = 0; r < 5; r++) {
      const rib = new THREE.Mesh(bellowsRibGeo, extMats.bellowsRubber);
      rib.position.set(0, -0.02, endDir * (halfLen + 0.04 + r * 0.072));
      if (endDir === -1) rib.rotation.y = Math.PI;
      group.add(rib);
    }
  }

  // 4) Two 4-Wheel Bogies seated cleanly on railTopY = -1.18
  for (const bz of [-halfLen + 2.3, halfLen - 2.3]) {
    const bogie = createBogie(rotatingWheelsList);
    bogie.position.z = bz;
    group.add(bogie);
  }

  return group;
}

/**
 * 1. Exterior Cladding for the Phase 1 Hero Dining Car (Z in [-6.5, +6.5], strictly |X| >= 1.625)
 */
function buildDiningCarExteriorCladding(extMats, createBogie, rotatingWheelsList) {
  const group = new THREE.Group();
  group.name = 'DiningCarExteriorCladding';

  const layout = COACH_LAYOUT;
  const len = layout.coachLength;
  const halfWin = layout.windowWidth / 2;

  // Lower midnight-blue skirt wall (y = -0.14 .. 0.80, x = +-1.625 .. +-1.675)
  const skirtShape = new THREE.Shape();
  skirtShape.moveTo(-len / 2, -0.14);
  skirtShape.lineTo(len / 2, -0.14);
  skirtShape.lineTo(len / 2, 0.80);
  skirtShape.lineTo(-len / 2, 0.80);
  skirtShape.closePath();
  const skirtGeo = new THREE.ExtrudeGeometry(skirtShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2
  });
  scaleWorldUVs(skirtGeo, 0.35);

  // Upper cream frieze wall with 1:1 aligned arched window cutouts matching COACH_LAYOUT
  const upperShape = new THREE.Shape();
  upperShape.moveTo(-len / 2, 0.80);
  upperShape.lineTo(len / 2, 0.80);
  upperShape.lineTo(len / 2, layout.corniceSpringY + 0.04);
  upperShape.lineTo(-len / 2, layout.corniceSpringY + 0.04);
  upperShape.closePath();

  const archSteps = 28;
  for (const bz of layout.bayZPositions) {
    const hole = new THREE.Path();
    hole.moveTo(bz - halfWin, layout.windowSillY);
    hole.lineTo(bz + halfWin, layout.windowSillY);
    hole.lineTo(bz + halfWin, layout.windowSpringY);
    const archRise = layout.windowTopY - layout.windowSpringY;
    for (let i = 1; i <= archSteps; i++) {
      const a = (i / archSteps) * Math.PI;
      hole.lineTo(bz + Math.cos(a) * halfWin, layout.windowSpringY + Math.sin(a) * archRise);
    }
    hole.closePath();
    upperShape.holes.push(hole);
  }

  const upperGeo = new THREE.ExtrudeGeometry(upperShape, {
    depth: 0.045,
    curveSegments: 28,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2
  });
  scaleWorldUVs(upperGeo, 0.35);

  // Exterior raised gold pinstripes (TubeGeometry rails)
  const stripeGeo = new THREE.TubeGeometry(
    new THREE.LineCurve3(new THREE.Vector3(0, 0, -len / 2 + 0.05), new THREE.Vector3(0, 0, len / 2 - 0.05)),
    16,
    0.011,
    10,
    false
  );

  // Exterior arched gold/cream window surround molding
  const archFrameShape = new THREE.Shape();
  const fw = halfWin + 0.045;
  const ar = layout.windowTopY - layout.windowSpringY;
  archFrameShape.moveTo(-fw, layout.windowSillY - 0.02);
  archFrameShape.lineTo(fw, layout.windowSillY - 0.02);
  archFrameShape.lineTo(fw, layout.windowSpringY);
  for (let i = 1; i <= archSteps; i++) {
    const a = (i / archSteps) * Math.PI;
    archFrameShape.lineTo(Math.cos(a) * fw, layout.windowSpringY + Math.sin(a) * (ar + 0.045));
  }
  archFrameShape.closePath();
  const archFrameHole = new THREE.Path();
  archFrameHole.moveTo(-halfWin, layout.windowSillY);
  archFrameHole.lineTo(halfWin, layout.windowSillY);
  archFrameHole.lineTo(halfWin, layout.windowSpringY);
  for (let i = 1; i <= archSteps; i++) {
    const a = (i / archSteps) * Math.PI;
    archFrameHole.lineTo(Math.cos(a) * halfWin, layout.windowSpringY + Math.sin(a) * ar);
  }
  archFrameHole.closePath();
  archFrameShape.holes.push(archFrameHole);

  const archFrameGeo = new THREE.ExtrudeGeometry(archFrameShape, {
    depth: 0.02,
    curveSegments: 28,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2
  });

  // Brass "WAGON-RESTAURANT" Plaque
  const plaqueGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-1.1, -0.14);
      s.lineTo(1.1, -0.14);
      s.lineTo(1.1, 0.14);
      s.lineTo(-1.1, 0.14);
      s.closePath();
      return s;
    })(),
    { depth: 0.015, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }
  );
  // Normalize plaque UV cleanly [0..1]
  const pPos = plaqueGeo.attributes.position;
  const pUv = plaqueGeo.attributes.uv;
  for (let i = 0; i < pPos.count; i++) {
    pUv.setXY(i, (pPos.getX(i) + 1.1) / 2.2, (pPos.getY(i) + 0.14) / 0.28);
  }
  pUv.needsUpdate = true;

  for (const side of [-1, 1]) {
    const wallGroup = new THREE.Group();
    wallGroup.position.x = side * 1.632;
    wallGroup.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;

    const sk = new THREE.Mesh(skirtGeo, extMats.midnightBlue);
    sk.castShadow = true;
    sk.receiveShadow = true;
    wallGroup.add(sk);

    const up = new THREE.Mesh(upperGeo, extMats.creamLivery);
    up.castShadow = true;
    up.receiveShadow = true;
    wallGroup.add(up);

    for (const bz of layout.bayZPositions) {
      const af = new THREE.Mesh(archFrameGeo, extMats.giltTrim);
      af.position.set(bz, 0, 0.042);
      wallGroup.add(af);
    }

    const plaque = new THREE.Mesh(plaqueGeo, extMats.plaqueMat);
    plaque.position.set(0, 0.42, 0.048);
    wallGroup.add(plaque);

    group.add(wallGroup);

    // Gold horizontal waist & eave pinstripes
    for (const sy of [-0.08, 0.78, 2.08]) {
      const st = new THREE.Mesh(stripeGeo, extMats.giltTrim);
      st.position.set(side * 1.678, sy, 0);
      group.add(st);
    }
  }

  // Exterior end bulkhead cladding plates (strictly outside Z = +-6.54 so interior bulkheads are untouched)
  const endWallShape = new THREE.Shape();
  endWallShape.moveTo(-1.66, -0.14);
  endWallShape.lineTo(1.66, -0.14);
  endWallShape.lineTo(1.66, 2.12);
  for (let i = 0; i <= 24; i++) {
    const x = 1.66 - (i / 24) * 3.32;
    endWallShape.lineTo(x, getVaultY(Math.min(1.44, Math.abs(x)), layout) + 0.08);
  }
  endWallShape.closePath();
  const endWallHole = new THREE.Path();
  endWallHole.moveTo(-0.44, 0.05);
  endWallHole.lineTo(0.44, 0.05);
  endWallHole.lineTo(0.44, 1.92);
  endWallHole.lineTo(-0.44, 1.92);
  endWallHole.closePath();
  endWallShape.holes.push(endWallHole);
  const endWallGeo = new THREE.ExtrudeGeometry(endWallShape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2
  });
  scaleWorldUVs(endWallGeo, 0.35);

  for (const dir of [-1, 1]) {
    const ew = new THREE.Mesh(endWallGeo, extMats.midnightBlue);
    ew.position.z = dir * (len / 2 + 0.02);
    if (dir === -1) ew.rotation.y = Math.PI;
    ew.castShadow = true;
    group.add(ew);
  }

  // Lightweight warm interior window glow backing visible when exterior load balancer hides high-poly interior
  const glowBackShape = new THREE.Shape();
  glowBackShape.moveTo(-len / 2 + 0.28, 0.80);
  glowBackShape.lineTo(len / 2 - 0.28, 0.80);
  glowBackShape.lineTo(len / 2 - 0.28, 2.04);
  glowBackShape.lineTo(-len / 2 + 0.28, 2.04);
  glowBackShape.closePath();
  const glowBackGeo = new THREE.ExtrudeGeometry(glowBackShape, { depth: 2.96, bevelEnabled: false });
  glowBackGeo.translate(0, 0, -1.48);
  glowBackGeo.rotateY(Math.PI / 2);
  const diningExteriorWindowGlow = new THREE.Mesh(glowBackGeo, extMats.warmWindowGlow);
  diningExteriorWindowGlow.name = 'DiningExteriorWindowGlow';
  diningExteriorWindowGlow.visible = false;
  group.add(diningExteriorWindowGlow);

  group.userData.diningExteriorWindowGlow = diningExteriorWindowGlow;
  group.add(buildCoachRoofAndUnderframe(extMats, len, createBogie, rotatingWheelsList, { isHero: true }));
  return group;
}

/**
 * 2. Luxury Trailing Passenger Coach with Warm Golden Glowing Windows (Z length = 13.0m)
 */
function buildTrailingPassengerCoach(extMats, createBogie, rotatingWheelsList) {
  const coach = new THREE.Group();
  const len = 13.0;
  const layout = COACH_LAYOUT;
  const halfWin = layout.windowWidth / 2;
  const archSteps = 24;

  // Solid lower midnight-blue hull + upper cream window wall with window cutouts
  const skirtShape = new THREE.Shape();
  skirtShape.moveTo(-len / 2, -0.14);
  skirtShape.lineTo(len / 2, -0.14);
  skirtShape.lineTo(len / 2, 0.80);
  skirtShape.lineTo(-len / 2, 0.80);
  skirtShape.closePath();
  const skirtGeo = new THREE.ExtrudeGeometry(skirtShape, {
    depth: 3.34,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2
  });
  skirtGeo.translate(0, 0, -1.67);
  skirtGeo.rotateY(Math.PI / 2);
  scaleWorldUVs(skirtGeo, 0.35);
  const sk = new THREE.Mesh(skirtGeo, extMats.midnightBlue);
  sk.castShadow = true;
  sk.receiveShadow = true;
  coach.add(sk);

  // Upper side walls (left & right) with arched cutouts
  const upperShape = new THREE.Shape();
  upperShape.moveTo(-len / 2, 0.80);
  upperShape.lineTo(len / 2, 0.80);
  upperShape.lineTo(len / 2, layout.corniceSpringY + 0.05);
  upperShape.lineTo(-len / 2, layout.corniceSpringY + 0.05);
  upperShape.closePath();

  for (const bz of layout.bayZPositions) {
    const hole = new THREE.Path();
    hole.moveTo(bz - halfWin, layout.windowSillY);
    hole.lineTo(bz + halfWin, layout.windowSillY);
    hole.lineTo(bz + halfWin, layout.windowSpringY);
    const ar = layout.windowTopY - layout.windowSpringY;
    for (let i = 1; i <= archSteps; i++) {
      const a = (i / archSteps) * Math.PI;
      hole.lineTo(bz + Math.cos(a) * halfWin, layout.windowSpringY + Math.sin(a) * ar);
    }
    hole.closePath();
    upperShape.holes.push(hole);
  }
  const upperGeo = new THREE.ExtrudeGeometry(upperShape, {
    depth: 0.08,
    curveSegments: 24,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2
  });
  scaleWorldUVs(upperGeo, 0.35);

  // Glowing golden warm compartment panel behind the coach windows
  const glowShape = new THREE.Shape();
  glowShape.moveTo(-len / 2 + 0.25, 0.78);
  glowShape.lineTo(len / 2 - 0.25, 0.78);
  glowShape.lineTo(len / 2 - 0.25, 2.04);
  glowShape.lineTo(-len / 2 + 0.25, 2.04);
  glowShape.closePath();
  const glowGeo = new THREE.ExtrudeGeometry(glowShape, { depth: 2.84, bevelEnabled: false });
  glowGeo.translate(0, 0, -1.42);
  glowGeo.rotateY(Math.PI / 2);
  const glowMesh = new THREE.Mesh(glowGeo, extMats.warmWindowGlow);
  coach.add(glowMesh);

  // Exterior dark mahogany/navy window piers & arched gilt surrounds so individual windows pop vividly
  const pierShape = new THREE.Shape();
  pierShape.moveTo(-0.22, 0.78);
  pierShape.lineTo(0.22, 0.78);
  pierShape.lineTo(0.22, 2.08);
  pierShape.lineTo(-0.22, 2.08);
  pierShape.closePath();
  const pierGeo = new THREE.ExtrudeGeometry(pierShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2
  });
  pierGeo.translate(0, 0, -0.03);
  pierGeo.rotateY(Math.PI / 2);

  const archRimShape = new THREE.Shape();
  const fw = halfWin + 0.055;
  const ar = layout.windowTopY - layout.windowSpringY;
  archRimShape.moveTo(-fw, layout.windowSillY - 0.02);
  archRimShape.lineTo(fw, layout.windowSillY - 0.02);
  archRimShape.lineTo(fw, layout.windowSpringY);
  for (let i = 1; i <= archSteps; i++) {
    const a = (i / archSteps) * Math.PI;
    archRimShape.lineTo(Math.cos(a) * fw, layout.windowSpringY + Math.sin(a) * (ar + 0.055));
  }
  archRimShape.closePath();
  const archRimHole = new THREE.Path();
  archRimHole.moveTo(-halfWin, layout.windowSillY);
  archRimHole.lineTo(halfWin, layout.windowSillY);
  archRimHole.lineTo(halfWin, layout.windowSpringY);
  for (let i = 1; i <= archSteps; i++) {
    const a = (i / archSteps) * Math.PI;
    archRimHole.lineTo(Math.cos(a) * halfWin, layout.windowSpringY + Math.sin(a) * ar);
  }
  archRimHole.closePath();
  archRimShape.holes.push(archRimHole);
  const archRimGeo = new THREE.ExtrudeGeometry(archRimShape, {
    depth: 0.035,
    curveSegments: 24,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2
  });

  // Subtle silhouette window mullions & curtain swags inside the glowing coach windows
  const stripeGeo = new THREE.TubeGeometry(
    new THREE.LineCurve3(new THREE.Vector3(0, 0, -len / 2 + 0.05), new THREE.Vector3(0, 0, len / 2 - 0.05)),
    16,
    0.012,
    10,
    false
  );

  for (const side of [-1, 1]) {
    const up = new THREE.Mesh(upperGeo, extMats.creamLivery);
    up.position.x = side * 1.59;
    up.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    up.castShadow = true;
    up.receiveShadow = true;
    coach.add(up);

    // Dark midnight-blue structural piers separating every window bay
    for (const pz of layout.pilasterZPositions) {
      const pier = new THREE.Mesh(pierGeo, extMats.midnightBlue);
      pier.position.set(side * 1.655, 0, pz);
      pier.castShadow = true;
      coach.add(pier);
    }

    for (const sy of [-0.08, 0.78, 2.08]) {
      const st = new THREE.Mesh(stripeGeo, extMats.giltTrim);
      st.position.set(side * 1.678, sy, 0);
      coach.add(st);
    }

    // Arched brass window surrounds & mullions across each glowing pane
    for (const bz of layout.bayZPositions) {
      const rim = new THREE.Mesh(archRimGeo, extMats.giltTrim);
      rim.position.set(side * 1.65, 0, bz);
      rim.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
      coach.add(rim);

      for (const mz of [-0.36, 0.36]) {
        const mull = new THREE.Mesh(
          new THREE.TubeGeometry(
            new THREE.LineCurve3(new THREE.Vector3(side * 1.56, 0.81, bz + mz), new THREE.Vector3(side * 1.56, 1.72, bz + mz)),
            8,
            0.015,
            8,
            false
          ),
          extMats.chassisDark
        );
        coach.add(mull);
      }
    }
  }

  // Warm light spilling slightly onto viaduct parapet & ground beside each trailing coach
  const coachSpill = new THREE.PointLight(0xffb24c, 1.4, 7.5, 1.6);
  coachSpill.position.set(2.2, 1.25, 0);
  coach.add(coachSpill);

  coach.add(buildCoachRoofAndUnderframe(extMats, len, createBogie, rotatingWheelsList));
  return coach;
}

/**
 * 3. Coupled Coal Tender (Z length = 7.0m, centered at Z = -10.8)
 */
function buildCoalTender(extMats, createBogie, rotatingWheelsList) {
  const tender = new THREE.Group();
  const len = 7.0;

  // Riveted Midnight-Blue Tank Body (y = 0.0 .. 1.78)
  const tankShape = new THREE.Shape();
  tankShape.moveTo(-1.56, -0.08);
  tankShape.lineTo(1.56, -0.08);
  tankShape.lineTo(1.56, 1.62);
  tankShape.lineTo(1.64, 1.72);
  tankShape.lineTo(1.64, 1.82);
  tankShape.lineTo(1.42, 1.82);
  tankShape.lineTo(1.42, 1.55);
  tankShape.lineTo(-1.42, 1.55);
  tankShape.lineTo(-1.42, 1.82);
  tankShape.lineTo(-1.64, 1.82);
  tankShape.lineTo(-1.64, 1.72);
  tankShape.lineTo(-1.56, 1.62);
  tankShape.closePath();

  const tankGeo = new THREE.ExtrudeGeometry(tankShape, {
    depth: len,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2
  });
  tankGeo.translate(0, 0, -len / 2);
  scaleWorldUVs(tankGeo, 0.35);
  const tankMesh = new THREE.Mesh(tankGeo, extMats.midnightBlue);
  tankMesh.castShadow = true;
  tankMesh.receiveShadow = true;
  tender.add(tankMesh);

  // Gold Pinstripes along Tender Sides
  const stripeGeo = new THREE.TubeGeometry(
    new THREE.LineCurve3(new THREE.Vector3(0, 0, -len / 2 + 0.08), new THREE.Vector3(0, 0, len / 2 - 0.08)),
    12,
    0.011,
    10,
    false
  );
  for (const side of [-1, 1]) {
    for (const sy of [0.18, 1.52]) {
      const st = new THREE.Mesh(stripeGeo, extMats.giltTrim);
      st.position.set(side * 1.58, sy, 0);
      tender.add(st);
    }
  }

  // Sculpted Displaced Anthracite Coal Heap (48x32 parametric FBM mound)
  const coalGeo = new THREE.PlaneGeometry(2.78, len - 1.1, 36, 48);
  coalGeo.rotateX(-Math.PI / 2);
  const cPos = coalGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    const z = cPos.getZ(i);
    const nx = x / 1.39;
    const nz = z / ((len - 1.1) * 0.5);
    const mound = Math.max(0, 1 - nx * nx * 0.85) * Math.max(0, 1 - nz * nz * 0.75);
    const lump = valueNoise2D(x * 4.5 + 3.1, z * 4.5 + 7.4) * 0.16 + valueNoise2D(x * 11.0, z * 11.0) * 0.08;
    cPos.setY(i, 1.52 + mound * 0.58 + lump * (0.3 + mound * 0.7));
  }
  coalGeo.computeVertexNormals();
  const coalMesh = new THREE.Mesh(coalGeo, extMats.coalMat);
  coalMesh.position.z = -0.25;
  coalMesh.castShadow = true;
  tender.add(coalMesh);

  // Tender chassis & 2 rotating 4-wheel bogies
  const frameGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-1.48, -0.28);
      s.lineTo(1.48, -0.28);
      s.lineTo(1.48, -0.06);
      s.lineTo(-1.48, -0.06);
      s.closePath();
      return s;
    })(),
    { depth: len - 0.1, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 }
  );
  frameGeo.translate(0, 0, -(len - 0.1) / 2);
  tender.add(new THREE.Mesh(frameGeo, extMats.chassisDark));

  for (const bz of [-1.85, 1.85]) {
    const bogie = createBogie(rotatingWheelsList);
    bogie.position.z = bz;
    tender.add(bogie);
  }

  return tender;
}

/**
 * Creates a LatheGeometry + extruded 16-spoke Pacific Steam Driving Wheel with counterweight & crankpin.
 */
function createSpokedDriverWheelGeo(radius = 0.84) {
  const group = new THREE.Group();

  // Outer flanged steel tire rim
  const rimGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(radius - 0.09, -0.075),
      new THREE.Vector2(radius - 0.09, 0.075),
      new THREE.Vector2(radius, 0.075),
      new THREE.Vector2(radius, -0.052),
      new THREE.Vector2(radius + 0.032, -0.058),
      new THREE.Vector2(radius + 0.032, -0.075)
    ],
    44
  );
  rimGeo.rotateZ(Math.PI / 2);

  // Central hub & crankpin boss
  const hubGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, -0.09),
      new THREE.Vector2(0.18, -0.09),
      new THREE.Vector2(0.18, 0.09),
      new THREE.Vector2(0.0, 0.09)
    ],
    24
  );
  hubGeo.rotateZ(Math.PI / 2);

  // 16 radial spokes (tapered ExtrudeGeometry)
  const spokeShape = new THREE.Shape();
  spokeShape.moveTo(-0.022, 0.15);
  spokeShape.lineTo(0.022, 0.15);
  spokeShape.lineTo(0.015, radius - 0.08);
  spokeShape.lineTo(-0.015, radius - 0.08);
  spokeShape.closePath();
  const spokeGeo = new THREE.ExtrudeGeometry(spokeShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2
  });
  spokeGeo.translate(0, 0, -0.0225);
  spokeGeo.rotateY(Math.PI / 2);

  // Crescent counterweight opposing crankpin
  const cwShape = new THREE.Shape();
  for (let i = 0; i <= 16; i++) {
    const a = -0.7 + (i / 16) * 1.4;
    const rOut = radius - 0.09;
    const x = Math.sin(a) * rOut;
    const y = Math.cos(a) * rOut;
    if (i === 0) cwShape.moveTo(x, y);
    else cwShape.lineTo(x, y);
  }
  for (let i = 16; i >= 0; i--) {
    const a = -0.7 + (i / 16) * 1.4;
    const rIn = radius * 0.56;
    cwShape.lineTo(Math.sin(a) * rIn, Math.cos(a) * rIn);
  }
  cwShape.closePath();
  const cwGeo = new THREE.ExtrudeGeometry(cwShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
  cwGeo.translate(0, 0, -0.04);
  cwGeo.rotateY(Math.PI / 2);

  // Crankpin boss at y = -0.30 (180 deg opposite counterweight)
  const pinGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.065, 0),
      new THREE.Vector2(0.065, 0.14),
      new THREE.Vector2(0.045, 0.16),
      new THREE.Vector2(0, 0.16)
    ],
    18
  );
  pinGeo.rotateZ(-Math.PI / 2);

  return { rimGeo, hubGeo, spokeGeo, cwGeo, pinGeo };
}

/**
 * 4. Classic Heavy 4-6-2 Pacific Steam Locomotive (Z in [-27.8, -15.0], facing -Z)
 * with synchronized spoked driving wheels, side/main connecting rods, glowing firebox & headlamp.
 */
function buildSteamLocomotive(extMats, rotatingWheelsList) {
  const loco = new THREE.Group();
  loco.name = 'SteamLocomotive';

  // A) Riveted Cylindrical Boiler, Smokebox Door, Domes & Flared Smokestack
  const boilerGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.86, 0.02),
      new THREE.Vector2(0.92, 0.14),
      new THREE.Vector2(0.92, 2.15), // Smokebox front section
      new THREE.Vector2(0.94, 2.20),
      new THREE.Vector2(0.94, 8.20), // Main boiler barrel
      new THREE.Vector2(0.96, 8.25),
      new THREE.Vector2(0.96, 9.20)  // Firebox throat into cab
    ],
    40
  );
  boilerGeo.rotateX(Math.PI / 2); // +Y Lathe maps to +Z from z = -25.6 to -16.4
  const boilerMesh = new THREE.Mesh(boilerGeo, extMats.boilerIron);
  boilerMesh.position.set(0, 1.28, -25.6);
  boilerMesh.castShadow = true;
  boilerMesh.receiveShadow = true;
  loco.add(boilerMesh);

  // Brass Boiler Bands wrapping the boiler barrel
  const bandGeo = new THREE.TorusGeometry(0.945, 0.022, 12, 48);
  for (const bz of [-23.4, -22.0, -20.6, -19.2, -17.8]) {
    const band = new THREE.Mesh(bandGeo, extMats.brass);
    band.position.set(0, 1.28, bz);
    loco.add(band);
  }

  // Flared Smokestack / Chimney at z = -24.4 (top at y = 3.12m)
  const stackGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.28, 0.0),
      new THREE.Vector2(0.26, 0.12),
      new THREE.Vector2(0.18, 0.35),
      new THREE.Vector2(0.19, 0.72),
      new THREE.Vector2(0.26, 0.90),
      new THREE.Vector2(0.28, 0.98),
      new THREE.Vector2(0.22, 1.00),
      new THREE.Vector2(0.16, 0.86),
      new THREE.Vector2(0.14, 0.50)
    ],
    28
  );
  const stack = new THREE.Mesh(stackGeo, extMats.boilerIron);
  stack.position.set(0, 2.14, -24.4);
  stack.castShadow = true;
  loco.add(stack);

  // Brass chimney crown ring
  const stackRing = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.024, 12, 32), extMats.brass);
  stackRing.rotation.x = Math.PI / 2;
  stackRing.position.set(0, 3.09, -24.4);
  loco.add(stackRing);

  // Turned Brass Steam Dome & Sand Dome + Brass Bell
  const domeGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.36, 0.0),
      new THREE.Vector2(0.32, 0.12),
      new THREE.Vector2(0.30, 0.38),
      new THREE.Vector2(0.26, 0.56),
      new THREE.Vector2(0.14, 0.68),
      new THREE.Vector2(0.0, 0.72)
    ],
    28
  );
  const steamDome = new THREE.Mesh(domeGeo, extMats.brass);
  steamDome.position.set(0, 2.18, -21.2);
  steamDome.castShadow = true;
  loco.add(steamDome);

  const sandDome = new THREE.Mesh(domeGeo, extMats.boilerIron);
  sandDome.scale.set(0.86, 0.78, 0.86);
  sandDome.position.set(0, 2.18, -22.7);
  sandDome.castShadow = true;
  loco.add(sandDome);

  // Brass Locomotive Bell ahead of sand dome
  const bellGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.24),
      new THREE.Vector2(0.08, 0.22),
      new THREE.Vector2(0.10, 0.10),
      new THREE.Vector2(0.14, 0.02),
      new THREE.Vector2(0.12, 0.0)
    ],
    20
  );
  const bell = new THREE.Mesh(bellGeo, extMats.brass);
  bell.position.set(0, 2.26, -23.5);
  loco.add(bell);

  // Turned Brass Steam Whistle atop boiler ahead of cab (x = 0.24, y = 2.20, z = -20.2)
  const whistleGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.055, 0.0),
      new THREE.Vector2(0.048, 0.06),
      new THREE.Vector2(0.032, 0.10),
      new THREE.Vector2(0.045, 0.14),
      new THREE.Vector2(0.045, 0.36),
      new THREE.Vector2(0.056, 0.39),
      new THREE.Vector2(0.036, 0.44),
      new THREE.Vector2(0.0, 0.46)
    ],
    24
  );
  const steamWhistle = new THREE.Mesh(whistleGeo, extMats.brass);
  steamWhistle.position.set(0.24, 2.20, -20.2);
  steamWhistle.castShadow = true;
  loco.add(steamWhistle);

  // Brass Headlamp on Smokebox Front + Soft Additive Headlamp Cone
  const lampHousingGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, -0.14),
      new THREE.Vector2(0.17, -0.14),
      new THREE.Vector2(0.18, 0.12),
      new THREE.Vector2(0.21, 0.18),
      new THREE.Vector2(0.18, 0.20),
      new THREE.Vector2(0.0, 0.18)
    ],
    24
  );
  lampHousingGeo.rotateX(-Math.PI / 2);
  const headLamp = new THREE.Mesh(lampHousingGeo, extMats.brass);
  headLamp.position.set(0, 1.56, -25.72);
  loco.add(headLamp);

  const lensGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.16, 0),
      new THREE.Vector2(0.15, 0.04),
      new THREE.Vector2(0, 0.05)
    ],
    24
  );
  lensGeo.rotateX(-Math.PI / 2);
  const lensMesh = new THREE.Mesh(lensGeo, extMats.warmWindowGlow);
  lensMesh.position.set(0, 1.56, -25.88);
  loco.add(lensMesh);

  // Soft additive forward headlamp beam cone (LatheGeometry open funnel)
  const coneGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.16, 0.0),
      new THREE.Vector2(2.6, 18.0)
    ],
    32
  );
  coneGeo.rotateX(-Math.PI / 2);
  const coneMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(0xffd28a) } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vPosV;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vPosV = mvPos.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vPosV;
      void main() {
        vec3 viewDir = normalize(-vPosV);
        float edge = pow(abs(dot(normalize(vNormalV), viewDir)), 1.6);
        float distFade = smoothstep(1.0, 0.08, vUv.y) * smoothstep(0.0, 0.04, vUv.y);
        float a = edge * distFade * 0.14;
        gl_FragColor = vec4(uColor * a * 1.4, a);
      }
    `
  });
  const headBeam = new THREE.Mesh(coneGeo, coneMat);
  headBeam.position.set(0, 1.56, -25.92);
  loco.add(headBeam);

  // B) Hollow Viewable Engineer's Cab (Z = -17.35 .. -15.0) with Front Lookout Windows, Gauges & Animated Regulator
  const cabFloorGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-1.56, -1.18);
      s.lineTo(1.56, -1.18);
      s.lineTo(1.56, 1.18);
      s.lineTo(-1.56, 1.18);
      s.closePath();
      return s;
    })(),
    { depth: 0.10, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 }
  );
  cabFloorGeo.rotateX(Math.PI / 2);
  const cabFloor = new THREE.Mesh(cabFloorGeo, extMats.chassisDark);
  cabFloor.position.set(0, 0.40, -16.18);
  cabFloor.receiveShadow = true;
  loco.add(cabFloor);

  // Front Cab Bulkhead at Z = -17.35 with Open Left & Right Lookout Windows (x in [+-0.96, +-1.46], y in [1.54, 2.34])
  const frontCabShape = new THREE.Shape();
  frontCabShape.moveTo(-1.58, 0.30);
  frontCabShape.lineTo(1.58, 0.30);
  frontCabShape.lineTo(1.58, 2.38);
  frontCabShape.quadraticCurveTo(0, 2.98, -1.58, 2.38);
  frontCabShape.closePath();

  for (const side of [-1, 1]) {
    const winHole = new THREE.Path();
    const xIn = side * 0.96;
    const xOut = side * 1.46;
    const xMin = Math.min(xIn, xOut);
    const xMax = Math.max(xIn, xOut);
    winHole.moveTo(xMin, 1.54);
    winHole.lineTo(xMax, 1.54);
    winHole.lineTo(xMax, 2.24);
    winHole.quadraticCurveTo((xMin + xMax) * 0.5, 2.40, xMin, 2.24);
    winHole.closePath();
    frontCabShape.holes.push(winHole);
  }
  const frontCabGeo = new THREE.ExtrudeGeometry(frontCabShape, {
    depth: 0.09,
    curveSegments: 24,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2
  });
  frontCabGeo.translate(0, 0, -17.36);
  scaleWorldUVs(frontCabGeo, 0.35);
  const frontCabWall = new THREE.Mesh(frontCabGeo, extMats.midnightBlue);
  frontCabWall.castShadow = true;
  frontCabWall.receiveShadow = true;
  loco.add(frontCabWall);

  // Brass bezels around front lookout windows
  for (const side of [-1, 1]) {
    const xMid = side * 1.21;
    const bezelPts = [
      new THREE.Vector3(xMid - 0.25, 1.54, -17.31),
      new THREE.Vector3(xMid + 0.25, 1.54, -17.31),
      new THREE.Vector3(xMid + 0.25, 2.24, -17.31),
      new THREE.Vector3(xMid, 2.33, -17.31),
      new THREE.Vector3(xMid - 0.25, 2.24, -17.31)
    ];
    const bezelGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bezelPts, true), 32, 0.014, 8, true);
    loco.add(new THREE.Mesh(bezelGeo, extMats.brass));
  }

  // Hollow Cab Side Walls (x = +-1.50 .. +-1.58) with Open Arched Side Windows
  const sideWallShape = new THREE.Shape();
  sideWallShape.moveTo(-1.18, 0.30);
  sideWallShape.lineTo(1.18, 0.30);
  sideWallShape.lineTo(1.18, 2.38);
  sideWallShape.lineTo(-1.18, 2.38);
  sideWallShape.closePath();

  const sideWinHole = new THREE.Path();
  sideWinHole.moveTo(-0.56, 1.46);
  sideWinHole.lineTo(0.56, 1.46);
  sideWinHole.lineTo(0.56, 2.16);
  sideWinHole.quadraticCurveTo(0, 2.34, -0.56, 2.16);
  sideWinHole.closePath();
  sideWallShape.holes.push(sideWinHole);

  const sideWallGeo = new THREE.ExtrudeGeometry(sideWallShape, {
    depth: 0.075,
    curveSegments: 20,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 2
  });
  sideWallGeo.translate(0, 0, -0.0375);
  sideWallGeo.rotateY(Math.PI / 2);
  scaleWorldUVs(sideWallGeo, 0.35);

  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(sideWallGeo, extMats.midnightBlue);
    sw.position.set(side * 1.54, 0, -16.18);
    sw.castShadow = true;
    sw.receiveShadow = true;
    loco.add(sw);
  }

  // Cab overhanging roof canopy (arched above y = 2.40 .. 3.04 so head clearance inside is generous)
  const cabRoofShape = new THREE.Shape();
  cabRoofShape.moveTo(-1.68, 2.38);
  cabRoofShape.quadraticCurveTo(0, 3.04, 1.68, 2.38);
  cabRoofShape.lineTo(1.68, 2.48);
  cabRoofShape.quadraticCurveTo(0, 3.14, -1.68, 2.48);
  cabRoofShape.closePath();
  const cabRoofGeo = new THREE.ExtrudeGeometry(cabRoofShape, {
    depth: 2.65,
    curveSegments: 24,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2
  });
  cabRoofGeo.translate(0, 0, -17.5);
  const cabRoof = new THREE.Mesh(cabRoofGeo, extMats.roofSlate);
  cabRoof.castShadow = true;
  loco.add(cabRoof);

  // Boiler Backhead Controls Inside Cab: Brass Pressure Gauges, Copper Steam Pipes & Animated Regulator Lever
  const gaugeBezelGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.072, 0.0),
      new THREE.Vector2(0.072, 0.035),
      new THREE.Vector2(0.056, 0.035),
      new THREE.Vector2(0.056, 0.02),
      new THREE.Vector2(0.0, 0.02)
    ],
    24
  );
  gaugeBezelGeo.rotateX(Math.PI / 2);

  for (const gx of [-0.24, 0.24]) {
    const bezel = new THREE.Mesh(gaugeBezelGeo, extMats.brass);
    bezel.position.set(gx, 1.66, -16.36);
    loco.add(bezel);

    const dialGeo = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.054, 0)], 24);
    dialGeo.rotateX(Math.PI / 2);
    const dial = new THREE.Mesh(
      dialGeo,
      new THREE.MeshStandardMaterial({ color: 0xf7eed8, emissive: 0x3b2410, emissiveIntensity: 0.45, roughness: 0.4 })
    );
    dial.position.set(gx, 1.66, -16.338);
    loco.add(dial);
  }

  // Copper steam manifold pipes on boiler backhead
  for (const px of [-0.46, 0.48]) {
    const pipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(px, 0.72, -16.36),
      new THREE.Vector3(px * 0.92, 1.25, -16.32),
      new THREE.Vector3(px * 0.75, 1.78, -16.36)
    ]);
    loco.add(new THREE.Mesh(new THREE.TubeGeometry(pipeCurve, 16, 0.022, 10, false), extMats.brass));
  }

  // Animated Brass Regulator Handle inside cab (pivots with train regulator [-1..+1])
  const regulatorPivot = new THREE.Group();
  regulatorPivot.position.set(0.46, 1.44, -16.28);
  const regArmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.08, 0.24, 0.04),
    new THREE.Vector3(0.14, 0.36, 0.08)
  ]);
  regulatorPivot.add(new THREE.Mesh(new THREE.TubeGeometry(regArmCurve, 12, 0.015, 10, false), extMats.brass));
  const regGripGeo = new THREE.LatheGeometry(
    [new THREE.Vector2(0, -0.06), new THREE.Vector2(0.022, -0.04), new THREE.Vector2(0.024, 0.04), new THREE.Vector2(0, 0.06)],
    16
  );
  regGripGeo.rotateZ(Math.PI / 2);
  const regGrip = new THREE.Mesh(regGripGeo, extMats.brass);
  regGrip.position.set(0.14, 0.36, 0.08);
  regulatorPivot.add(regGrip);
  loco.add(regulatorPivot);

  // Firebox ember glow at rear of cab
  const firebox = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.36, 0.06),
        new THREE.Vector2(0.32, 0.34),
        new THREE.Vector2(0, 0.38)
      ],
      18
    ),
    extMats.fireboxGlow
  );
  firebox.rotation.x = Math.PI / 2;
  firebox.position.set(0, 0.85, -16.34);
  loco.add(firebox);

  const fireboxLight = new THREE.PointLight(0xff5e18, 2.4, 6.5, 1.6);
  fireboxLight.position.set(0, 1.05, -15.6);
  loco.add(fireboxLight);

  // C) Running Boards, Brass Handrails, Heavy Frame & Slatted Steel Cowcatcher/Pilot
  const runBoardGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.22, 0);
      s.lineTo(0.22, 0);
      s.lineTo(0.22, 0.055);
      s.lineTo(-0.22, 0.055);
      s.closePath();
      return s;
    })(),
    { depth: 8.4, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 }
  );
  runBoardGeo.translate(0, 0, -25.4);

  for (const side of [-1, 1]) {
    const rb = new THREE.Mesh(runBoardGeo, extMats.chassisDark);
    rb.position.set(side * 1.24, 0.68, 0);
    rb.castShadow = true;
    loco.add(rb);

    // Brass handrail along boiler flank
    const railCurve = new THREE.LineCurve3(
      new THREE.Vector3(side * 0.98, 1.58, -25.2),
      new THREE.Vector3(side * 1.02, 1.58, -17.3)
    );
    loco.add(new THREE.Mesh(new THREE.TubeGeometry(railCurve, 12, 0.016, 10, false), extMats.brass));
  }

  // Heavy locomotive bar frame
  const locoFrameGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.74, -0.45);
      s.lineTo(0.74, -0.45);
      s.lineTo(0.74, 0.35);
      s.lineTo(-0.74, 0.35);
      s.closePath();
      return s;
    })(),
    { depth: 10.8, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }
  );
  locoFrameGeo.translate(0, 0, -26.0);
  const locoFrame = new THREE.Mesh(locoFrameGeo, extMats.chassisDark);
  locoFrame.castShadow = true;
  loco.add(locoFrame);

  // Slatted Steel Cowcatcher / Pilot (Z = -26.0 to -27.7, y = -0.96 to -0.18)
  const pilotBeamGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-1.46, -0.22);
      s.lineTo(1.46, -0.22);
      s.lineTo(1.46, 0.04);
      s.lineTo(-1.46, 0.04);
      s.closePath();
      return s;
    })(),
    { depth: 0.28, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 }
  );
  pilotBeamGeo.translate(0, 0, -26.25);
  loco.add(new THREE.Mesh(pilotBeamGeo, extMats.chassisDark));

  const slatCount = 13;
  for (let i = 0; i < slatCount; i++) {
    const t = (i / (slatCount - 1)) * 2 - 1;
    const xTop = t * 1.25;
    const xBot = t * 1.32;
    const zBot = -27.65 + Math.abs(t) * 1.15;
    const slatCurve = new THREE.LineCurve3(
      new THREE.Vector3(xTop, -0.20, -26.15),
      new THREE.Vector3(xBot, -0.94, zBot)
    );
    loco.add(new THREE.Mesh(new THREE.TubeGeometry(slatCurve, 4, 0.022, 8, false), extMats.chassisDark));
  }
  const pilotBaseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.34, -0.94, -26.45),
    new THREE.Vector3(0, -0.94, -27.68),
    new THREE.Vector3(1.34, -0.94, -26.45)
  ]);
  loco.add(new THREE.Mesh(new THREE.TubeGeometry(pilotBaseCurve, 16, 0.035, 10, false), extMats.chassisDark));

  // D) Steam Cylinders, Guide Bars & Wheels (4-6-2 Pacific)
  const cylGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, -0.58),
      new THREE.Vector2(0.32, -0.58),
      new THREE.Vector2(0.34, -0.50),
      new THREE.Vector2(0.34, 0.50),
      new THREE.Vector2(0.32, 0.58),
      new THREE.Vector2(0, 0.58)
    ],
    24
  );
  cylGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    const cyl = new THREE.Mesh(cylGeo, extMats.boilerIron);
    cyl.position.set(side * 1.16, -0.34, -24.2);
    cyl.castShadow = true;
    loco.add(cyl);

    // Piston slide guide bars
    for (const gy of [-0.25, -0.43]) {
      const bar = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.LineCurve3(new THREE.Vector3(side * 1.16, gy, -23.62), new THREE.Vector3(side * 1.16, gy, -22.2)),
          4,
          0.018,
          8,
          false
        ),
        extMats.steelWheel
      );
      loco.add(bar);
    }
  }

  // Leading 4-wheel Pony Truck (R = 0.38, axleY = -0.80) & Trailing Truck (R = 0.50, axleY = -0.68)
  const ponyGeo = createFlangedWheelGeo(0.38, 0.11);
  const trailGeo = createFlangedWheelGeo(0.50, 0.12);
  for (const pz of [-24.9, -23.7]) {
    const ws = new THREE.Group();
    ws.position.set(0, WORLD_CONFIG.railTopY + 0.38, pz);
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(ponyGeo, extMats.steelWheel);
      w.position.x = side * 0.72;
      if (side === -1) w.rotation.y = Math.PI;
      ws.add(w);
    }
    loco.add(ws);
    rotatingWheelsList.push({ mesh: ws, radius: 0.38 });
  }
  {
    const ws = new THREE.Group();
    ws.position.set(0, WORLD_CONFIG.railTopY + 0.50, -16.1);
    for (const side of [-1, 1]) {
      const w = new THREE.Mesh(trailGeo, extMats.steelWheel);
      w.position.x = side * 0.72;
      if (side === -1) w.rotation.y = Math.PI;
      ws.add(w);
    }
    loco.add(ws);
    rotatingWheelsList.push({ mesh: ws, radius: 0.50 });
  }

  // 3 Pairs of Large Spoked Driving Wheels (R = 0.84m, axleY = -0.34m) at Z = -21.8, -20.0, -18.2
  const driverR = 0.84;
  const driverY = WORLD_CONFIG.railTopY + driverR; // -0.34
  const driverZs = [-21.8, -20.0, -18.2];
  const driverParts = createSpokedDriverWheelGeo(driverR);
  const driverAxleGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0, -0.82),
      new THREE.Vector2(0.08, -0.82),
      new THREE.Vector2(0.08, 0.82),
      new THREE.Vector2(0, 0.82)
    ],
    16
  );
  driverAxleGeo.rotateZ(Math.PI / 2);

  for (const dz of driverZs) {
    const ws = new THREE.Group();
    ws.position.set(0, driverY, dz);
    ws.add(new THREE.Mesh(driverAxleGeo, extMats.chassisDark));

    for (const side of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.position.x = side * 0.72;
      if (side === -1) wheel.rotation.y = Math.PI;

      wheel.add(new THREE.Mesh(driverParts.rimGeo, extMats.steelWheel));
      wheel.add(new THREE.Mesh(driverParts.hubGeo, extMats.boilerIron));
      wheel.add(new THREE.Mesh(driverParts.cwGeo, extMats.boilerIron));

      for (let s = 0; s < 16; s++) {
        const sp = new THREE.Mesh(driverParts.spokeGeo, extMats.boilerIron);
        sp.rotation.x = (s / 16) * Math.PI * 2;
        wheel.add(sp);
      }

      const pin = new THREE.Mesh(driverParts.pinGeo, extMats.steelWheel);
      pin.position.set(0.05, -0.30, 0);
      wheel.add(pin);

      ws.add(wheel);
    }
    loco.add(ws);
    rotatingWheelsList.push({ mesh: ws, radius: driverR });
  }

  // E) Synchronized Side Coupling Rods, Main Connecting Rods & Crosshead Pistons
  const crankR = 0.30;
  const sideRodShape = new THREE.Shape();
  sideRodShape.moveTo(-1.95, -0.042);
  sideRodShape.lineTo(1.95, -0.042);
  sideRodShape.lineTo(1.95, 0.042);
  sideRodShape.lineTo(-1.95, 0.042);
  sideRodShape.closePath();
  const sideRodGeo = new THREE.ExtrudeGeometry(sideRodShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2
  });
  sideRodGeo.translate(0, 0, -0.0225);
  sideRodGeo.rotateY(Math.PI / 2);

  const mainRodLen = 2.95;
  const mainRodShape = new THREE.Shape();
  mainRodShape.moveTo(0, -0.042);
  mainRodShape.lineTo(mainRodLen, -0.032);
  mainRodShape.lineTo(mainRodLen, 0.032);
  mainRodShape.lineTo(0, 0.042);
  mainRodShape.closePath();
  const mainRodGeo = new THREE.ExtrudeGeometry(mainRodShape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2
  });
  mainRodGeo.translate(0, 0, -0.02);
  mainRodGeo.rotateY(Math.PI / 2); // +X_shape points toward -Z!

  const crossheadGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.14, -0.09);
      s.lineTo(0.14, -0.09);
      s.lineTo(0.14, 0.09);
      s.lineTo(-0.14, 0.09);
      s.closePath();
      return s;
    })(),
    { depth: 0.11, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 }
  );
  crossheadGeo.translate(0, 0, -0.055);
  crossheadGeo.rotateY(Math.PI / 2);

  const pistonRodGeo = new THREE.TubeGeometry(
    new THREE.LineCurve3(new THREE.Vector3(0, 0, -1.2), new THREE.Vector3(0, 0, 0)),
    4,
    0.032,
    12,
    false
  );

  const rodAssemblies = [];
  for (const side of [-1, 1]) {
    const sideRod = new THREE.Mesh(sideRodGeo, extMats.steelWheel);
    sideRod.position.set(side * 0.90, driverY, -20.0);
    loco.add(sideRod);

    const mainRod = new THREE.Mesh(mainRodGeo, extMats.steelWheel);
    mainRod.position.set(side * 0.97, driverY, -20.0);
    loco.add(mainRod);

    const crosshead = new THREE.Mesh(crossheadGeo, extMats.steelWheel);
    crosshead.position.set(side * 1.16, driverY, -22.9);
    loco.add(crosshead);

    const pistonRod = new THREE.Mesh(pistonRodGeo, extMats.steelWheel);
    pistonRod.position.set(side * 1.16, driverY, -22.9);
    loco.add(pistonRod);

    rodAssemblies.push({ side, sideRod, mainRod, crosshead, pistonRod });
  }

  return {
    loco,
    updateRegulator(regulator = 0.35) {
      // Tilt brass regulator lever cleanly forward (throttle) or back (brake)
      regulatorPivot.rotation.x = -regulator * 0.48;
    },
    updateRods(travelZ) {
      // Exact wheel rotation angle matching ws.rotation.x = travelZ / driverR
      const rx = travelZ / driverR;
      for (const asm of rodAssemblies) {
        const py = -crankR * Math.cos(rx);
        const pz = -crankR * Math.sin(rx);

        asm.sideRod.position.y = driverY + py;
        asm.sideRod.position.z = -20.0 + pz;

        const pinZ = -20.0 + pz;
        const pinY = driverY + py;
        const dxZ = Math.sqrt(Math.max(0.1, mainRodLen * mainRodLen - py * py));
        const crossZ = pinZ - dxZ;

        asm.mainRod.position.set(asm.side * 0.97, pinY, pinZ);
        asm.mainRod.rotation.x = Math.atan2(driverY - pinY, -(crossZ - pinZ));

        asm.crosshead.position.z = crossZ;
        asm.pistonRod.position.z = crossZ;
      }
    }
  };
}

/**
 * 5. Dynamic Smoke & Piston Steam Particle System (GLSL golden-sunset rim-lit billowing puffs)
 */
function createSteamAndSmokeSystem() {
  const smokeCount = 135;
  const steamCount = 52;
  const whistleCount = 64;
  const totalCount = smokeCount + steamCount + whistleCount;

  const positions = new Float32Array(totalCount * 3);
  const sizes = new Float32Array(totalCount);
  const alphas = new Float32Array(totalCount);
  const ages = new Float32Array(totalCount);
  const isSteamAttr = new Float32Array(totalCount);

  const puffs = [];
  for (let i = 0; i < totalCount; i++) {
    const kind = i < smokeCount ? 'smoke' : i < smokeCount + steamCount ? 'cylinder' : 'whistle';
    const isSteam = kind !== 'smoke';
    puffs.push({
      kind,
      isSteam,
      side: i % 2 === 0 ? -1 : 1,
      age:
        kind === 'whistle'
          ? 99.0 // start dormant until whistle blows
          : (i / (isSteam ? steamCount : smokeCount)) * (isSteam ? 1.8 : 5.2),
      maxAge: kind === 'whistle' ? 1.35 + Math.random() * 0.45 : isSteam ? 1.6 + Math.random() * 0.6 : 4.6 + Math.random() * 1.4,
      vx: (Math.random() - 0.5) * (kind === 'whistle' ? 0.35 : 0.5),
      vy: kind === 'whistle' ? 5.6 + Math.random() * 2.2 : isSteam ? 1.2 + Math.random() * 0.6 : 2.8 + Math.random() * 1.1,
      vz: kind === 'whistle' ? 1.2 + Math.random() * 0.8 : isSteam ? 1.5 + Math.random() * 1.0 : 2.2 + Math.random() * 1.4,
      pos: new THREE.Vector3(0, 3.1, -24.4)
    });
    isSteamAttr[i] = kind === 'whistle' ? 1.35 : isSteam ? 1.0 : 0.0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.setAttribute('aAge', new THREE.BufferAttribute(ages, 1));
  geo.setAttribute('aIsSteam', new THREE.BufferAttribute(isSteamAttr, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uScaleFactor: { value: 520.0 }
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aAge;
      attribute float aIsSteam;
      uniform float uScaleFactor;
      varying float vAlpha;
      varying float vAge;
      varying float vIsSteam;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float viewDist = -mvPos.z;
        vAlpha = aAlpha * smoothstep(3.5, 11.5, viewDist);
        vAge = aAge;
        vIsSteam = aIsSteam;
        gl_PointSize = clamp((aSize * uScaleFactor) / max(1.0, viewDist), 4.0, 150.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vAlpha;
      varying float vAge;
      varying float vIsSteam;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * noise(p);
          p *= 2.02;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c);
        if (d > 0.5) discard;

        // Wispy billowing cloud silhouette with extra-soft feathered radial falloff for steam puffs
        float wisp = fbm(gl_PointCoord * 4.4 + vec2(vAge * 1.4, uTime * 0.25));
        float radialFeather = smoothstep(0.5, 0.04, d + (wisp - 0.5) * 0.26);
        float cloud = vIsSteam > 0.5 ? pow(radialFeather, 1.65) : smoothstep(0.5, 0.12, d + (wisp - 0.5) * 0.22);

        // Rich charcoal-sepia core contrasted with golden-amber sunset rim light
        float sunSide = smoothstep(-0.45, 0.45, -c.x * 0.8 + c.y * 0.5);
        vec3 charcoalCore = vec3(0.022, 0.016, 0.018);
        vec3 sunsetRim = vec3(1.12, 0.52, 0.18);
        vec3 steamColor = vec3(0.96, 0.86, 0.74);

        vec3 col = mix(charcoalCore, sunsetRim, sunSide * 0.68);
        col = mix(col, steamColor, clamp(vIsSteam, 0.0, 1.0) * 0.88);
        if (vIsSteam > 1.1) {
          col = mix(col, vec3(1.02, 0.92, 0.82), 0.42);
        }

        float alpha = cloud * vAlpha;
        gl_FragColor = vec4(col, alpha);
      }
    `
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'TrainSmokeAndSteam';
  geo.boundingBox = new THREE.Box3(
    new THREE.Vector3(-42.0, -5.0, -35.0),
    new THREE.Vector3(42.0, 26.0, 48.0)
  );
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6.0, 2.0), 48.0);
  points.frustumCulled = true;

  const resetPuff = (p, locoPose = null) => {
    p.age = 0;
    let lx = 0;
    let ly = 3.12;
    let lz = -3.0;
    if (p.kind === 'whistle') {
      lx = 0.24 + (Math.random() - 0.5) * 0.08;
      ly = 2.66;
      lz = 1.2 + (Math.random() - 0.5) * 0.08;
    } else if (p.kind === 'cylinder') {
      lx = p.side * 1.32;
      ly = -0.34;
      lz = -2.7 + (Math.random() - 0.5) * 0.3;
    } else {
      lx = (Math.random() - 0.5) * 0.14;
      ly = 3.12;
      lz = -3.0 + (Math.random() - 0.5) * 0.14;
    }
    const px = locoPose ? locoPose.x : 0;
    const pz = locoPose ? locoPose.z : -21.4;
    const yaw = locoPose ? locoPose.yaw : 0;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    p.pos.set(px + cxTransform(lx, lz, cy, sy), ly, pz + czTransform(lx, lz, cy, sy));
  };
  function cxTransform(lx, lz, cy, sy) {
    return lx * cy + lz * sy;
  }
  function czTransform(lx, lz, cy, sy) {
    return -lx * sy + lz * cy;
  }
  puffs.forEach((p) => {
    if (p.kind !== 'whistle') resetPuff(p);
  });

  return {
    points,
    update(dt, elapsed, trainSpeed, whistleActive = false, regulator = 0.35, locoPose = null) {
      mat.uniforms.uTime.value = elapsed;
      const throttleBoost = Math.max(0.45, 0.75 + regulator * 0.55);
      const yaw = locoPose ? locoPose.yaw : 0;
      const trailX = Math.sin(yaw);
      const trailZ = Math.cos(yaw);
      const latX = Math.cos(yaw);
      const latZ = -Math.sin(yaw);

      for (let i = 0; i < totalCount; i++) {
        const p = puffs[i];
        if (p.kind === 'whistle') {
          if (p.age >= p.maxAge) {
            if (whistleActive) {
              // Stagger respawn slightly for continuous dense pressurized stream
              if (Math.random() < 0.65) {
                resetPuff(p, locoPose);
              } else {
                alphas[i] = 0;
                sizes[i] = 0;
                continue;
              }
            } else {
              alphas[i] = 0;
              sizes[i] = 0;
              continue;
            }
          }
          p.age += dt;
          const t = Math.min(1, p.age / p.maxAge);
          const latVel = p.vx + Math.sin(elapsed * 5.0 + i) * 0.15;
          const backVel = p.vz + trainSpeed * 0.75;
          p.pos.x += (latX * latVel + trailX * backVel) * dt;
          p.pos.y += (p.vy * (1 - t * 0.55)) * dt;
          p.pos.z += (latZ * latVel + trailZ * backVel) * dt;

          positions[i * 3] = p.pos.x;
          positions[i * 3 + 1] = p.pos.y;
          positions[i * 3 + 2] = p.pos.z;
          sizes[i] = 0.65 + Math.pow(t, 0.62) * 3.8;
          alphas[i] = Math.min(1, t * 6.5) * (1 - Math.pow(t, 1.15)) * 0.54;
          ages[i] = t;
          continue;
        }

        p.age += dt;
        if (p.age >= p.maxAge) {
          resetPuff(p, locoPose);
        }
        const t = p.age / p.maxAge;
        // Drift upward & trail behind along locomotive's curved heading
        const latVel = p.vx * (1 - t * 0.4) + Math.sin(elapsed * 1.4 + i) * 0.22;
        const backVel = p.vz + trainSpeed * 0.65;
        p.pos.x += (latX * latVel + trailX * backVel) * dt;
        p.pos.y += (p.vy * (1 - t * 0.65)) * dt;
        p.pos.z += (latZ * latVel + trailZ * backVel) * dt;

        positions[i * 3] = p.pos.x;
        positions[i * 3 + 1] = p.pos.y;
        positions[i * 3 + 2] = p.pos.z;

        if (p.kind === 'cylinder') {
          const whistleBoost = whistleActive ? 1.4 : 1.0;
          sizes[i] = (0.75 + t * 2.4) * whistleBoost;
          alphas[i] = Math.sin(t * Math.PI) * 0.48 * (0.55 + Math.min(1, trainSpeed * 0.25)) * whistleBoost;
        } else {
          sizes[i] = (1.0 + Math.pow(t, 0.72) * 6.8) * (0.85 + throttleBoost * 0.22);
          alphas[i] = Math.min(1, t * 5.5) * (1.0 - Math.pow(t, 1.35)) * 0.78;
        }
        ages[i] = t;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
      geo.attributes.aAge.needsUpdate = true;
    }
  };
}

/**
 * 6. Coach-Gap Volumetric Sunbeam Shafts streaming diagonally through the coupling gaps.
 */
function createCoachGapSunbeams(gapZs) {
  const group = new THREE.Group();
  group.name = 'CoachGapSunbeams';

  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      uColor: { value: new THREE.Color(0xffc06a) }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float viewFade = smoothstep(0.05, 0.62, abs(dot(normalize(vWorldNormal), viewDir)));
        float edgeX = pow(sin(vUv.x * 3.14159265), 2.0);
        float lenFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.05, vUv.y);
        float alpha = edgeX * lenFade * viewFade * 0.44;
        gl_FragColor = vec4(uColor * alpha * 1.6, alpha);
      }
    `
  });

  // Curved narrow gap shaft (0.95m wide at gap -> 3.8m wide downstream)
  const buildGapGeo = () => {
    const segX = 12;
    const segY = 12;
    const pos = [];
    const uvs = [];
    const idx = [];
    const len = 24.0;
    for (let iy = 0; iy <= segY; iy++) {
      const v = iy / segY;
      const w = 0.95 * (1 - v) + 3.8 * v;
      const y = (0.5 - v) * len;
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        pos.push((u - 0.5) * w, y, Math.sin(u * Math.PI) * 0.35);
        uvs.push(u, 1 - v);
      }
    }
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iy * (segX + 1) + ix;
        const b = a + 1;
        const c = a + (segX + 1);
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };

  const gapGeo = buildGapGeo();
  const sunDir = WORLD_CONFIG.sunDirection;
  const rayDir = new THREE.Vector3(-sunDir.x, -0.34, -sunDir.z).normalize();
  const alignQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), rayDir);

  for (const gz of gapZs) {
    for (const rotY of [0.2, 1.35]) {
      const beam = new THREE.Mesh(gapGeo, beamMat);
      beam.position.set(4.5, -1.8, gz + 2.4);
      beam.quaternion.copy(alignQuat);
      beam.rotateY(rotY);
      group.add(beam);
    }
  }

  return group;
}

/**
 * Builds the complete Exterior Train Consist (Hero Dining Car Cladding, Pacific 4-6-2 Steam Locomotive,
 * Coal Tender, 3 Glowing Trailing Passenger Coaches, Smoke/Steam & Coach-Gap Sunbeams).
 */
export function buildExteriorTrainConsist(baseMaterials) {
  const group = new THREE.Group();
  group.name = 'ExteriorTrainConsist';

  const extMats = createExteriorMaterials(baseMaterials);
  const trainSnowUniforms = {
    uWinter: { value: 0.0 },
    uTime: { value: 0.0 },
    uWorldXOffset: { value: 0.0 },
    uWorldZOffset: { value: 0.0 },
    uTrackCurveParams: { value: new THREE.Vector3(0, 0, 0) }
  };
  attachSnowAndWindowLight(extMats.roofSlate, trainSnowUniforms, {
    snowThreshold: 0.56,
    snowStrength: 0.68,
    worldTrackLocked: false,
    includeWindowGlow: false
  });
  const createBogie = createPassengerBogieBuilder(extMats);
  const rotatingWheels = [];

  // 1. Hero Dining Car Exterior Cladding (centered at Z = 0; caller parents into diningCarGroup)
  const diningExterior = buildDiningCarExteriorCladding(extMats, createBogie, rotatingWheels);

  // 2. Coal Tender (arcOffset = -10.8m)
  const tender = buildCoalTender(extMats, createBogie, rotatingWheels);
  tender.position.z = -10.8;
  group.add(tender);

  // 3. Classic Heavy 4-6-2 Steam Locomotive centered around locoPivot at -21.4m
  const { loco, updateRods, updateRegulator } = buildSteamLocomotive(extMats, rotatingWheels);
  const locoPivot = new THREE.Group();
  locoPivot.name = 'LocomotivePivot';
  locoPivot.position.set(0, 0, -21.4);
  loco.position.z = 21.4; // Shift internal -21.4 center cleanly to locoPivot origin
  locoPivot.add(loco);
  group.add(locoPivot);

  // 4. Three Luxury Trailing Passenger Coaches (arcOffset = +13.8, +27.6, +41.4)
  const coachOffsets = [13.8, 27.6, 41.4];
  const trailingCoaches = coachOffsets.map((cz) => {
    const coach = buildTrailingPassengerCoach(extMats, createBogie, rotatingWheels);
    coach.position.z = cz;
    group.add(coach);
    return coach;
  });

  // 5. Dynamic Steam & Smoke Particle System
  const smokeSystem = createSteamAndSmokeSystem();
  group.add(smokeSystem.points);

  // 6. Coach-Gap Volumetric Sunbeam Shafts attached per coupling gap
  const gapOffsets = [-14.65, -6.9, 6.9, 20.7, 34.5];
  const gapSunbeamGroups = gapOffsets.map((gz) => {
    const g = createCoachGapSunbeams([0]);
    g.position.set(0, 0, gz);
    group.add(g);
    return { offset: gz, group: g };
  });

  return {
    group,
    diningExterior,
    diningExteriorWindowGlow: diningExterior.userData.diningExteriorWindowGlow,
    locoGroup: locoPivot,
    tender,
    trailingCoaches,
    update(dt, elapsed, travelZ, trainSpeed, showExteriorFX = true, whistleActive = false, regulator = 0.35, curveApi = null) {
      const seasonWinter = curveApi?.seasonWinter ?? 0.0;
      trainSnowUniforms.uWinter.value = seasonWinter;
      trainSnowUniforms.uTime.value = elapsed;
      extMats.warmWindowGlow.emissiveIntensity = 1.55 + seasonWinter * 0.45;
      // Articulate tender, locomotive, and trailing coaches along curved track arc lengths
      if (curveApi && typeof curveApi.sampleTrackArcPoint === 'function') {
        const heroTrackZ = travelZ;
        const heroPt = curveApi.sampleTrackArcPoint(heroTrackZ, 0);

        const placeUnit = (unit, arcOffset) => {
          const pt = curveApi.sampleTrackArcPoint(heroTrackZ, arcOffset);
          unit.position.set(pt.x - heroPt.x, 0, pt.trackZ - heroPt.trackZ);
          unit.rotation.y = pt.yaw;
        };

        placeUnit(tender, -10.8);
        placeUnit(locoPivot, -21.4);
        for (let i = 0; i < trailingCoaches.length; i++) {
          placeUnit(trailingCoaches[i], coachOffsets[i]);
        }
        for (const item of gapSunbeamGroups) {
          placeUnit(item.group, item.offset);
        }
      }

      // Rotate all bogie, pony, trailing, and driving wheels mechanically in sync with travelZ
      for (const item of rotatingWheels) {
        item.mesh.rotation.x = travelZ / item.radius;
      }
      updateRods(travelZ);
      updateRegulator(regulator);
      smokeSystem.points.visible = showExteriorFX;
      smokeSystem.update(dt, elapsed, trainSpeed, whistleActive, regulator, {
        x: locoPivot.position.x,
        z: locoPivot.position.z,
        yaw: locoPivot.rotation.y
      });
    }
  };
}
