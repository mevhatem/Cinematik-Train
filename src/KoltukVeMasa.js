import * as THREE from 'three';
import { createVelvetTextureSet, createLinenTextureSet } from './MateryalVeIsik.js';

/**
 * Helper to create a variable-radius lofted mesh along a 3D curve using
 * Rotation-Minimizing Frames (Parallel Transport) so bends never twist or pinch.
 */
function createLoftedCurveGeometry(curve, radiusFn, tubularSegments = 48, radialSegments = 20, closedEnds = true) {
  const positions = [];
  const uvs = [];
  const indices = [];

  const tangents = [];
  const points = [];
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    points.push(curve.getPointAt(t));
    tangents.push(curve.getTangentAt(t).normalize());
  }

  // Initial stable normal orthogonal to T0
  const normals = [];
  const binormals = [];
  const t0 = tangents[0];
  const ref = Math.abs(t0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const n0 = new THREE.Vector3().crossVectors(ref, t0).normalize();
  const b0 = new THREE.Vector3().crossVectors(t0, n0).normalize();
  normals.push(n0);
  binormals.push(b0);

  const q = new THREE.Quaternion();
  for (let i = 1; i <= tubularSegments; i++) {
    q.setFromUnitVectors(tangents[i - 1], tangents[i]);
    const ni = normals[i - 1].clone().applyQuaternion(q);
    // Re-orthogonalize cleanly against Ti
    ni.addScaledVector(tangents[i], -ni.dot(tangents[i])).normalize();
    const bi = new THREE.Vector3().crossVectors(tangents[i], ni).normalize();
    normals.push(ni);
    binormals.push(bi);
  }

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const p = points[i];
    const N = normals[i];
    const B = binormals[i];
    const r = radiusFn(t);
    const rx = typeof r === 'number' ? r : r[0];
    const ry = typeof r === 'number' ? r : r[1];

    for (let j = 0; j <= radialSegments; j++) {
      const theta = (j / radialSegments) * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);

      const vx = p.x + rx * cos * N.x + ry * sin * B.x;
      const vy = p.y + rx * cos * N.y + ry * sin * B.y;
      const vz = p.z + rx * cos * N.z + ry * sin * B.z;

      positions.push(vx, vy, vz);
      uvs.push(j / radialSegments, t * 2.0);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = (i + 1) * (radialSegments + 1) + j;
      const c = (i + 1) * (radialSegments + 1) + (j + 1);
      const d = i * (radialSegments + 1) + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  if (closedEnds) {
    // Start cap
    const pStart = curve.getPointAt(0);
    const startCenterIdx = positions.length / 3;
    positions.push(pStart.x, pStart.y, pStart.z);
    uvs.push(0.5, 0);
    for (let j = 0; j < radialSegments; j++) {
      indices.push(startCenterIdx, j + 1, j);
    }

    // End cap
    const pEnd = curve.getPointAt(1);
    const endCenterIdx = positions.length / 3;
    positions.push(pEnd.x, pEnd.y, pEnd.z);
    uvs.push(0.5, 1);
    const ringStart = tubularSegments * (radialSegments + 1);
    for (let j = 0; j < radialSegments; j++) {
      indices.push(endCenterIdx, ringStart + j, ringStart + j + 1);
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
 * Generates a high-subdivision (68x68+) mathematically diamond-tufted (kapitone) cushion
 * with deep pinched tuft dimples, puffy pillowed diamond domes, radial tension creases,
 * and returns both the sculpted BufferGeometry and exact 3D coordinates + normals for
 * every tuft button.
 */
function createKapitoneCushionGeometry({
  width = 0.50,
  height = 0.50,
  thickness = 0.11,
  cornerRadius = 0.055,
  segU = 68,
  segV = 68,
  tuftSpacingX = 0.11,
  tuftSpacingY = 0.088,
  dimpleDepth = 0.029,
  puffHeight = 0.017,
  curveConcaveX = 0.0,
  crownY = 0.014,
  topTaperX = 0.0,
  waterfallFront = false
} = {}) {
  // Compute diamond lattice tuft centers strictly inside safe padding from cushion borders
  const tuftSites = [];
  const padX = width * 0.5 - 0.075;
  const padY = height * 0.5 - 0.075;
  const rows = Math.floor((padY * 2) / tuftSpacingY);
  const startY = -((rows - 1) * tuftSpacingY) * 0.5;

  for (let r = 0; r < rows; r++) {
    const ty = startY + r * tuftSpacingY;
    const stagger = (r % 2) * (tuftSpacingX * 0.5);
    const cols = Math.floor((padX * 2 - stagger) / tuftSpacingX) + 1;
    const rowWidth = (cols - 1) * tuftSpacingX;
    for (let c = 0; c < cols; c++) {
      const tx = -rowWidth * 0.5 + c * tuftSpacingX + (r % 2 === 1 ? 0 : 0);
      if (Math.abs(tx) <= padX && Math.abs(ty) <= padY) {
        tuftSites.push({ x: tx, y: ty });
      }
    }
  }

  // Also ensure nicely balanced symmetric lattice if rows > 0
  const balancedSites = [];
  const numRows = 3;
  const rowStepY = Math.min(tuftSpacingY, (height - 0.15) / (numRows - 0.5));
  for (let r = 0; r < numRows; r++) {
    const ty = (r - (numRows - 1) * 0.5) * rowStepY;
    const isOdd = r % 2 === 1;
    const xOffsets = isOdd ? [-tuftSpacingX, 0, tuftSpacingX] : [-tuftSpacingX * 0.5, tuftSpacingX * 0.5];
    for (const tx of xOffsets) {
      if (Math.abs(tx) <= width * 0.5 - 0.068) {
        balancedSites.push({ x: tx, y: ty });
      }
    }
  }
  const sites = balancedSites.length >= 5 ? balancedSites : tuftSites;

  const evalSurfacePoint = (u, v) => {
    // u, v in [-1, 1] map over the front plush face; beyond edgeMask we wrap around rounded cushion rim
    const halfW = width * 0.5;
    const halfH = height * 0.5;

    // Arch taper at top if backrest
    const vNorm01 = (v + 1) * 0.5;
    const localHalfW = halfW * (1 - topTaperX * Math.pow(vNorm01, 2));

    // Rounded rectangle shaping
    const rawX = u * localHalfW;
    const rawY = v * halfH;

    const innerW = Math.max(0.01, localHalfW - cornerRadius);
    const innerH = Math.max(0.01, halfH - cornerRadius);
    const clampedX = Math.max(-innerW, Math.min(innerW, rawX));
    const clampedY = Math.max(-innerH, Math.min(innerH, rawY));
    const dx = rawX - clampedX;
    const dy = rawY - clampedY;
    const distToCorner = Math.hypot(dx, dy);

    let x = rawX;
    let y = rawY;
    if (distToCorner > cornerRadius) {
      const s = cornerRadius / distToCorner;
      x = clampedX + dx * s;
      y = clampedY + dy * s;
    }

    // Distance factor from border [0 at rim .. 1 in center]
    const edgeDistX = Math.max(0, 1 - Math.abs(u));
    const edgeDistY = Math.max(0, 1 - Math.abs(v));
    const edgeMask = Math.min(1, Math.sqrt(Math.min(edgeDistX, edgeDistY) * 3.8));

    // Rounded pillow dome cross-section profile
    const r2 = Math.min(1, u * u * 0.72 + v * v * 0.72);
    let z = thickness * (0.45 + 0.55 * Math.sqrt(Math.max(0.04, 1 - r2 * 0.85)));
    z += crownY * (1 - r2);

    // Ergonomic concave wrap (for backrest) or waterfall front edge (for seat)
    if (curveConcaveX !== 0) {
      z += curveConcaveX * (u * u);
    }
    if (waterfallFront && v < -0.55) {
      const wf = (-0.55 - v) / 0.45;
      z -= wf * wf * 0.026;
    }

    // Diamond-tufting mathematical displacement (dimples + puffy diamond domes + radial star creases)
    let dimpleSum = 0;
    let creaseSum = 0;
    let minNormDist = 10.0;

    for (let k = 0; k < sites.length; k++) {
      const sx = x - sites[k].x;
      const sy = y - sites[k].y;
      const d = Math.hypot(sx, sy);
      const normD = d / tuftSpacingX;
      if (normD < minNormDist) minNormDist = normD;

      // Sharp dimple pinch at button center
      const pinch = Math.exp(-(d * d) / (0.024 * 0.024));
      dimpleSum += pinch;

      // 4 diagonal radial fold creases (45 deg, 135 deg, -45 deg, -135 deg)
      if (d > 0.004 && d < tuftSpacingX * 0.85) {
        const ang = Math.atan2(sy, sx);
        const diagCos = Math.abs(Math.cos(2 * ang)); // peaks at +/-45, +/-135 deg
        const creaseProfile = Math.pow(1 - diagCos, 3.0);
        const radialEnv = Math.exp(-Math.pow((d - 0.036) / 0.034, 2));
        creaseSum += creaseProfile * radialEnv;
      }
    }

    // Puffy diamond pillow dome billowing outward between tuft buttons
    const pillowFactor = Math.min(1, Math.max(0, (minNormDist - 0.18) / 0.48));
    const puff = puffHeight * Math.sin(pillowFactor * Math.PI * 0.65) * edgeMask;

    z = z - dimpleDepth * Math.min(1.05, dimpleSum) * edgeMask + puff - 0.0085 * Math.min(1, creaseSum) * edgeMask;
    // Enforce clean positive minimum cushion thickness so dimples never poke out the back frame
    z = Math.max(0.028, z);

    return new THREE.Vector3(x, y, z);
  };

  // Build front plush face + wrapped skirt rim + flat upholstered back
  const positions = [];
  const uvs = [];
  const indices = [];

  // 1) Front tufted grid (segV+1 x segU+1)
  for (let iv = 0; iv <= segV; iv++) {
    const v = -1 + (iv / segV) * 2;
    for (let iu = 0; iu <= segU; iu++) {
      const u = -1 + (iu / segU) * 2;
      const p = evalSurfacePoint(u, v);
      positions.push(p.x, p.y, p.z);
      uvs.push((u + 1) * 0.5, (v + 1) * 0.5);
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

  // 2) Perimeter border loop wrapped back to z = 0 (creates plump rolled cushion edge & closed back)
  const rimPts = [];
  for (let iu = 0; iu < segU; iu++) rimPts.push(iu);
  for (let iv = 0; iv < segV; iv++) rimPts.push(iv * (segU + 1) + segU);
  for (let iu = segU; iu > 0; iu--) rimPts.push(segV * (segU + 1) + iu);
  for (let iv = segV; iv > 0; iv--) rimPts.push(iv * (segU + 1));

  const ringSteps = 6;
  const rimRingStarts = [rimPts];

  for (let s = 1; s <= ringSteps; s++) {
    const t = s / ringSteps;
    const angle = t * Math.PI * 0.5;
    const ringIndices = [];
    for (let i = 0; i < rimPts.length; i++) {
      const baseIdx = rimPts[i];
      const bx = positions[baseIdx * 3];
      const by = positions[baseIdx * 3 + 1];
      const bz = positions[baseIdx * 3 + 2];

      // Outward lateral bulge for plump cushion welt edge, then taper cleanly to back z = 0
      const bulge = Math.sin(angle * 1.4) * 0.012;
      const len = Math.hypot(bx, by) || 1;
      const nx = bx + (bx / len) * bulge;
      const ny = by + (by / len) * bulge;
      const nz = bz * Math.cos(angle);

      const newIdx = positions.length / 3;
      positions.push(nx, ny, nz);
      uvs.push(i / rimPts.length, 1 + t * 0.25);
      ringIndices.push(newIdx);
    }
    rimRingStarts.push(ringIndices);
  }

  for (let s = 0; s < ringSteps; s++) {
    const rA = rimRingStarts[s];
    const rB = rimRingStarts[s + 1];
    const n = rA.length;
    for (let i = 0; i < n; i++) {
      const iNext = (i + 1) % n;
      indices.push(rA[i], rB[i], rA[iNext], rA[iNext], rB[i], rB[iNext]);
    }
  }

  // Close rear cap cleanly
  const backRing = rimRingStarts[ringSteps];
  const backCenterIdx = positions.length / 3;
  positions.push(0, 0, 0);
  uvs.push(0.5, 0.5);
  for (let i = 0; i < backRing.length; i++) {
    const iNext = (i + 1) % backRing.length;
    indices.push(backCenterIdx, backRing[iNext], backRing[i]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Compute exact button placements at every tuft site
  const buttons = sites.map((site) => {
    // Find nearest grid sample or evaluate directly
    const u = Math.max(-0.9, Math.min(0.9, site.x / (width * 0.5)));
    const v = Math.max(-0.9, Math.min(0.9, site.y / (height * 0.5)));
    const pt = evalSurfacePoint(u, v);
    const pDx = evalSurfacePoint(Math.min(0.95, u + 0.02), v);
    const pDy = evalSurfacePoint(u, Math.min(0.95, v + 0.02));
    const normal = new THREE.Vector3()
      .subVectors(pDx, pt)
      .cross(new THREE.Vector3().subVectors(pDy, pt))
      .normalize();
    return { position: pt, normal };
  });

  // Extract rim welt loop coordinates (for brass welt piping)
  const weltLoopPoints = rimPts.filter((_, idx) => idx % 4 === 0).map((idx) => {
    return new THREE.Vector3(positions[idx * 3], positions[idx * 3 + 1], positions[idx * 3 + 2]);
  });

  return { geometry: geo, buttons, weltLoopPoints };
}

/**
 * Creates a reusable luxury Dining Armchair template (diamond-tufted claret velvet,
 * 3D velvet tuft buttons, curved rolled armrests, brass welt piping, fluted mahogany legs).
 */
function createDiningArmchairBuilder(materials) {
  // Rich claret/burgundy kapitone velvet with deep sheen for dramatic tuft highlights
  const claretVelvetTex = createVelvetTextureSet({
    baseRgb: [112, 14, 25],
    highlightRgb: [178, 34, 52],
    repeatX: 2,
    repeatY: 2
  });
  const claretVelvetMat = new THREE.MeshPhysicalMaterial({
    map: claretVelvetTex.map,
    normalMap: claretVelvetTex.normalMap,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: claretVelvetTex.roughnessMap,
    roughness: 0.84,
    metalness: 0.0,
    sheen: 0.94,
    sheenRoughness: 0.4,
    sheenColor: new THREE.Color(0xe67280),
    envMapIntensity: 0.42
  });

  // Darker button velvet material so buttons pop cleanly inside dimples
  const buttonVelvetMat = new THREE.MeshPhysicalMaterial({
    color: 0x8f1423,
    normalMap: claretVelvetTex.normalMap,
    roughness: 0.72,
    metalness: 0.04,
    sheen: 1.0,
    sheenRoughness: 0.32,
    sheenColor: new THREE.Color(0xf29aa6),
    envMapIntensity: 0.55
  });

  // 3D Sculpted Velvet Button Geometry (domed cap + pinched shank)
  const buttonGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, -0.003),
      new THREE.Vector2(0.0085, -0.001),
      new THREE.Vector2(0.0115, 0.0025),
      new THREE.Vector2(0.0102, 0.0068),
      new THREE.Vector2(0.0055, 0.0092),
      new THREE.Vector2(0.0, 0.0098)
    ],
    20
  );
  buttonGeo.rotateX(Math.PI / 2);

  // Backrest cushion (width 0.46, height 0.46, safely inset inside carved mahogany frame)
  const backCushionData = createKapitoneCushionGeometry({
    width: 0.46,
    height: 0.46,
    thickness: 0.112,
    cornerRadius: 0.068,
    segU: 68,
    segV: 68,
    tuftSpacingX: 0.11,
    tuftSpacingY: 0.09,
    dimpleDepth: 0.028,
    puffHeight: 0.018,
    curveConcaveX: 0.032,
    crownY: 0.012,
    topTaperX: 0.10
  });

  // Seat cushion (width 0.50, depth 0.48)
  const seatCushionData = createKapitoneCushionGeometry({
    width: 0.5,
    height: 0.48,
    thickness: 0.115,
    cornerRadius: 0.055,
    segU: 64,
    segV: 64,
    tuftSpacingX: 0.12,
    tuftSpacingY: 0.105,
    dimpleDepth: 0.026,
    puffHeight: 0.017,
    curveConcaveX: 0.0,
    crownY: 0.015,
    waterfallFront: true
  });

  // Brass welt piping along backrest and seat cushion perimeters
  const backWeltCurve = new THREE.CatmullRomCurve3(backCushionData.weltLoopPoints, true);
  const backWeltGeo = new THREE.TubeGeometry(backWeltCurve, 84, 0.0042, 10, true);

  const seatWeltCurve = new THREE.CatmullRomCurve3(seatCushionData.weltLoopPoints, true);
  const seatWeltGeo = new THREE.TubeGeometry(seatWeltCurve, 84, 0.0042, 10, true);

  // Sculpted Mahogany Backrest Frame Shell & Carved Crest Rail (offset cleanly behind cushion)
  const backShellShape = new THREE.Shape();
  backShellShape.moveTo(-0.272, -0.265);
  backShellShape.lineTo(0.272, -0.265);
  backShellShape.lineTo(0.258, 0.225);
  backShellShape.quadraticCurveTo(0.0, 0.305, -0.258, 0.225);
  backShellShape.closePath();
  const backShellGeo = new THREE.ExtrudeGeometry(backShellShape, {
    depth: 0.032,
    curveSegments: 28,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 3
  });
  backShellGeo.translate(0, 0, -0.042);

  // Carved mahogany crest molding at top of backrest
  const crestCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.258, 0.225, -0.012),
    new THREE.Vector3(-0.135, 0.27, -0.014),
    new THREE.Vector3(0.0, 0.29, -0.014),
    new THREE.Vector3(0.135, 0.27, -0.014),
    new THREE.Vector3(0.258, 0.225, -0.012)
  ]);
  const crestGeo = createLoftedCurveGeometry(
    crestCurve,
    (t) => [0.022 + Math.sin(t * Math.PI) * 0.009, 0.018],
    32,
    16,
    true
  );

  // Curved rolled velvet armrests (gentle artifact-free sweep tucking deep inside backrest bolster)
  const buildArmrestGeo = (side) => {
    const s = side;
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.256, 0.605, 0.185),
      new THREE.Vector3(s * 0.256, 0.618, 0.085),
      new THREE.Vector3(s * 0.246, 0.638, -0.045),
      new THREE.Vector3(s * 0.228, 0.658, -0.145),
      new THREE.Vector3(s * 0.195, 0.67, -0.195)
    ]);
    return createLoftedCurveGeometry(
      armCurve,
      (t) => {
        const frontFlare = Math.exp(-Math.pow(t / 0.28, 2)) * 0.007;
        const rearTaper = t > 0.7 ? (t - 0.7) * 0.036 : 0.0;
        const baseR = Math.max(0.024, 0.035 + frontFlare - rearTaper);
        return [baseR * 1.02, baseR * 0.94];
      },
      44,
      24,
      true
    );
  };
  const armLeftGeo = buildArmrestGeo(-1);
  const armRightGeo = buildArmrestGeo(1);

  // Turned velvet front rolled bolster cap + aged brass rosette medallion
  const armBolsterGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, -0.045),
      new THREE.Vector2(0.036, -0.042),
      new THREE.Vector2(0.045, -0.022),
      new THREE.Vector2(0.046, 0.014),
      new THREE.Vector2(0.041, 0.034),
      new THREE.Vector2(0.026, 0.044),
      new THREE.Vector2(0.0, 0.046)
    ],
    28
  );
  armBolsterGeo.rotateX(Math.PI / 2);

  const armScrollDiscGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.032, 0.0),
      new THREE.Vector2(0.03, 0.007),
      new THREE.Vector2(0.015, 0.011),
      new THREE.Vector2(0.0, 0.013)
    ],
    24
  );
  armScrollDiscGeo.rotateX(Math.PI / 2);

  // Carved Mahogany Seat Apron Frame (beveled skirt beneath seat cushion)
  const apronShape = new THREE.Shape();
  apronShape.moveTo(-0.26, -0.24);
  apronShape.lineTo(0.26, -0.24);
  apronShape.lineTo(0.265, 0.235);
  apronShape.quadraticCurveTo(0, 0.258, -0.265, 0.235);
  apronShape.closePath();
  const apronGeo = new THREE.ExtrudeGeometry(apronShape, {
    depth: 0.068,
    curveSegments: 24,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 3
  });
  apronGeo.rotateX(-Math.PI / 2);

  // Turned & Fluted Front Cabriole Mahogany Leg (y = 0 to y = 0.365) with brass ferrule at y = 0..0.045
  const frontLegGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.045),
      new THREE.Vector2(0.015, 0.045),
      new THREE.Vector2(0.019, 0.11),
      new THREE.Vector2(0.025, 0.21),
      new THREE.Vector2(0.029, 0.27),
      new THREE.Vector2(0.022, 0.305),
      new THREE.Vector2(0.031, 0.335),
      new THREE.Vector2(0.032, 0.368),
      new THREE.Vector2(0.0, 0.368)
    ],
    24
  );

  const ferruleGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.014, 0.0),
      new THREE.Vector2(0.0155, 0.038),
      new THREE.Vector2(0.0175, 0.046),
      new THREE.Vector2(0.0, 0.046)
    ],
    20
  );

  // Swept curved rear saber legs (from y = 0 up to seat apron)
  const buildRearLegGeo = (side) => {
    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.225, 0.036, -0.265),
      new THREE.Vector3(side * 0.222, 0.16, -0.235),
      new THREE.Vector3(side * 0.22, 0.29, -0.205),
      new THREE.Vector3(side * 0.22, 0.375, -0.195)
    ]);
    return createLoftedCurveGeometry(legCurve, (t) => 0.015 + t * 0.012, 24, 16, true);
  };
  const rearLegLeftGeo = buildRearLegGeo(-1);
  const rearLegRightGeo = buildRearLegGeo(1);

  // Carved mahogany front-arm support scroll struts connecting front legs to rolled armrests
  const buildArmStumpGeo = (side) => {
    const stumpCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.236, 0.36, 0.205),
      new THREE.Vector3(side * 0.252, 0.465, 0.212),
      new THREE.Vector3(side * 0.256, 0.582, 0.195)
    ]);
    return createLoftedCurveGeometry(stumpCurve, (t) => 0.021 - t * 0.004, 18, 14, true);
  };
  const armStumpLeftGeo = buildArmStumpGeo(-1);
  const armStumpRightGeo = buildArmStumpGeo(1);

  return function createArmchair() {
    const chair = new THREE.Group();

    // Seat apron & legs resting precisely on Y = 0
    const apron = new THREE.Mesh(apronGeo, materials.mahogany);
    apron.position.y = 0.335;
    chair.add(apron);

    for (const sx of [-1, 1]) {
      const fLeg = new THREE.Mesh(frontLegGeo, materials.mahogany);
      fLeg.position.set(sx * 0.232, 0, 0.205);
      chair.add(fLeg);

      const fFerrule = new THREE.Mesh(ferruleGeo, materials.brass);
      fFerrule.position.set(sx * 0.232, 0, 0.205);
      chair.add(fFerrule);

      const rFerrule = new THREE.Mesh(ferruleGeo, materials.brass);
      rFerrule.position.set(sx * 0.225, 0, -0.265);
      rFerrule.rotation.x = -0.2;
      chair.add(rFerrule);
    }
    chair.add(new THREE.Mesh(rearLegLeftGeo, materials.mahogany));
    chair.add(new THREE.Mesh(rearLegRightGeo, materials.mahogany));
    chair.add(new THREE.Mesh(armStumpLeftGeo, materials.mahoganyPanel));
    chair.add(new THREE.Mesh(armStumpRightGeo, materials.mahoganyPanel));

    // Seat Cushion Assembly (kapitone diamond-tufted velvet + buttons + brass welt)
    const seatGroup = new THREE.Group();
    seatGroup.position.set(0, 0.38, 0.02);
    seatGroup.rotation.x = -Math.PI / 2;

    seatGroup.add(new THREE.Mesh(seatCushionData.geometry, claretVelvetMat));
    seatGroup.add(new THREE.Mesh(seatWeltGeo, materials.brass));

    for (const btn of seatCushionData.buttons) {
      const bMesh = new THREE.Mesh(buttonGeo, buttonVelvetMat);
      bMesh.position.copy(btn.position);
      bMesh.position.z += 0.002;
      seatGroup.add(bMesh);
    }
    chair.add(seatGroup);

    // Backrest Cushion Assembly (ergonomically reclined 11 degrees)
    const backGroup = new THREE.Group();
    backGroup.position.set(0, 0.675, -0.215);
    backGroup.rotation.x = -0.19;

    backGroup.add(new THREE.Mesh(backShellGeo, materials.mahogany));
    backGroup.add(new THREE.Mesh(crestGeo, materials.mahoganyPanel));
    backGroup.add(new THREE.Mesh(backCushionData.geometry, claretVelvetMat));
    backGroup.add(new THREE.Mesh(backWeltGeo, materials.brass));

    for (const btn of backCushionData.buttons) {
      const bMesh = new THREE.Mesh(buttonGeo, buttonVelvetMat);
      bMesh.position.copy(btn.position);
      bMesh.position.z += 0.002;
      backGroup.add(bMesh);
    }
    chair.add(backGroup);

    // Curved Rolled Velvet Armrests + Front Rolled Bolsters + Brass Rosette Medallions
    chair.add(new THREE.Mesh(armLeftGeo, claretVelvetMat));
    chair.add(new THREE.Mesh(armRightGeo, claretVelvetMat));

    for (const sx of [-1, 1]) {
      const bolster = new THREE.Mesh(armBolsterGeo, claretVelvetMat);
      bolster.position.set(sx * 0.256, 0.605, 0.192);
      chair.add(bolster);

      const disc = new THREE.Mesh(armScrollDiscGeo, materials.brass);
      disc.position.set(sx * 0.256, 0.605, 0.233);
      chair.add(disc);
    }

    chair.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });

    return chair;
  };
}

/**
 * Generates a dedicated 1024px Fine Bordered Damask Tablecloth texture set.
 */
function createBorderedTableclothMaterial() {
  const baseLinen = createLinenTextureSet({ repeatX: 1, repeatY: 1 });
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Draw crisp fine micro-damask weave
  ctx.drawImage(baseLinen.map.image, 0, 0, size, size);

  // Subtle champagne-gold embroidered border cleanly near the draped hem
  ctx.strokeStyle = '#caa86b';
  ctx.lineWidth = 6;
  ctx.strokeRect(58, 58, size - 116, size - 116);

  ctx.strokeStyle = '#d9be86';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(72, 72, size - 144, size - 144);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  return new THREE.MeshPhysicalMaterial({
    color: 0xfbf6ec,
    map,
    normalMap: baseLinen.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: baseLinen.roughnessMap,
    roughness: 0.78,
    metalness: 0.0,
    sheen: 0.55,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0xfff5e4),
    side: THREE.DoubleSide,
    envMapIntensity: 0.35
  });
}

/**
 * Generates a 96x96 silky-smooth gravity-draped damask tablecloth geometry
 * with rounded tabletop overhang, smooth low-frequency skirt pleats (3-5 folds per side),
 * graceful drooping corner pleats, and zero jagged sawtooth corners.
 */
function createDrapedTableclothGeometry({
  tableWidth = 0.80,
  tableDepth = 0.60,
  tableTopY = 0.76,
  overhangDrop = 0.21,
  cornerExtraDrop = 0.09,
  segU = 96,
  segV = 96
} = {}) {
  const halfW = tableWidth * 0.5;
  const halfD = tableDepth * 0.5;
  const bendR = 0.036;

  const clothHalfW = halfW + overhangDrop;
  const clothHalfD = halfD + overhangDrop;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= segV; iv++) {
    const vNorm = iv / segV;
    const v = -1 + vNorm * 2;

    for (let iu = 0; iu <= segU; iu++) {
      const uNorm = iu / segU;
      const u = -1 + uNorm * 2;

      // Map (u, v) slightly toward rounded rectangle in the outer skirt so corners never pinch along diagonals
      const absU = Math.abs(u);
      const absV = Math.abs(v);
      const edgeT = Math.max(absU, absV);

      const flatX = u * clothHalfW;
      const flatZ = v * clothHalfD;

      const coreW = halfW - bendR;
      const coreD = halfD - bendR;

      const cx = Math.max(-coreW, Math.min(coreW, flatX));
      const cz = Math.max(-coreD, Math.min(coreD, flatZ));
      const dx = flatX - cx;
      const dz = flatZ - cz;
      const radialDist = Math.hypot(dx, dz);

      let x = flatX;
      let z = flatZ;
      let y = tableTopY + 0.005;

      if (radialDist > 0.0001) {
        const dirX = dx / radialDist;
        const dirZ = dz / radialDist;
        // Continuous smooth perimeter angle around the entire table (zero discontinuity along straight sides)
        const thetaPerim = Math.atan2(flatZ / halfD, flatX / halfW);

        // Smooth C2 bell peaking cleanly at the 4 corners (thetaPerim = +-45, +-135 deg)
        const cornerFactor = Math.pow(Math.abs(Math.sin(2 * thetaPerim)), 2.2);

        if (radialDist <= bendR) {
          const bendAngle = (radialDist / bendR) * (Math.PI * 0.5);
          const arcR = bendR * Math.sin(bendAngle);
          x = cx + dirX * arcR;
          z = cz + dirZ * arcR;
          y = tableTopY + 0.005 - bendR * (1 - Math.cos(bendAngle));
        } else {
          const excess = radialDist - bendR;
          const dropT = Math.min(1.0, excess / overhangDrop);
          const foldAmp = Math.pow(dropT, 1.45);

          // Smooth extra drop at the 4 corners (real square cloth diagonal hang)
          const actualDrop = excess * (1.0 + cornerFactor * (cornerExtraDrop / overhangDrop));

          // Smooth low-frequency sinusoidal folds (4-5 gentle pleats per side, 12 cycles around 360 deg)
          const sideFold =
            Math.sin(thetaPerim * 12.0) * 0.015 +
            Math.cos(thetaPerim * 20.0 + 0.4) * 0.006;

          // Smooth rounded corner folds flaring outward gracefully (no high-freq aliasing)
          const cornerFold = cornerFactor * Math.cos(thetaPerim * 16.0) * 0.016;

          const radialFlare = bendR + excess * 0.17 + (sideFold + cornerFold) * foldAmp;

          // Gentle organic hem undulation
          const hemWave = (Math.sin(thetaPerim * 12.0) * 0.008 - cornerFactor * 0.005) * foldAmp;

          x = cx + dirX * radialFlare;
          z = cz + dirZ * radialFlare;
          y = tableTopY + 0.005 - bendR - actualDrop + hemWave;
        }
      } else {
        // Subtle woven linen softness on tabletop
        y += Math.sin(flatX * 12.0) * Math.cos(flatZ * 12.0) * 0.0008;
      }

      // Soften outer corner tip curvature slightly so hem is always gracefully rounded
      if (edgeT > 0.92 && absU > 0.85 && absV > 0.85) {
        const roundPull = (absU - 0.85) * (absV - 0.85) * 0.35;
        y += roundPull * 0.02;
      }

      positions.push(x, y, z);
      uvs.push(uNorm, vNorm);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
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
 * Creates a reusable Luxury Dining Table template (turned mahogany pedestal,
 * 4 curved splayed feet with brass toe caps, beveled tabletop, and draped damask cloth).
 */
function createDiningTableBuilder(materials) {
  const clothMaterial = createBorderedTableclothMaterial();
  const clothGeo = createDrapedTableclothGeometry({
    tableWidth: 0.8,
    tableDepth: 0.6,
    tableTopY: 0.76,
    overhangDrop: 0.21,
    cornerExtraDrop: 0.09,
    segU: 96,
    segV: 96
  });

  // Inset beveled mahogany tabletop slab strictly beneath the draped cloth (zero wood poking through)
  const topW = 0.72;
  const topD = 0.52;
  const cr = 0.048;
  const topShape = new THREE.Shape();
  topShape.moveTo(-topW / 2 + cr, -topD / 2);
  topShape.lineTo(topW / 2 - cr, -topD / 2);
  topShape.quadraticCurveTo(topW / 2, -topD / 2, topW / 2, -topD / 2 + cr);
  topShape.lineTo(topW / 2, topD / 2 - cr);
  topShape.quadraticCurveTo(topW / 2, topD / 2, topW / 2 - cr, topD / 2);
  topShape.lineTo(-topW / 2 + cr, topD / 2);
  topShape.quadraticCurveTo(-topW / 2, topD / 2, -topW / 2, topD / 2 - cr);
  topShape.lineTo(-topW / 2, -topD / 2 + cr);
  topShape.quadraticCurveTo(-topW / 2, -topD / 2, -topW / 2 + cr, -topD / 2);
  topShape.closePath();

  const tableTopGeo = new THREE.ExtrudeGeometry(topShape, {
    depth: 0.02,
    curveSegments: 24,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 3
  });
  tableTopGeo.rotateX(Math.PI / 2);

  // Multi-stage turned mahogany pedestal column (y = 0.12 to y = 0.735)
  const pedestalGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.10),
      new THREE.Vector2(0.095, 0.10),
      new THREE.Vector2(0.092, 0.135),
      new THREE.Vector2(0.068, 0.165),
      new THREE.Vector2(0.048, 0.21),
      new THREE.Vector2(0.072, 0.27),
      new THREE.Vector2(0.065, 0.34),
      new THREE.Vector2(0.04, 0.42),
      new THREE.Vector2(0.056, 0.48),
      new THREE.Vector2(0.036, 0.56),
      new THREE.Vector2(0.048, 0.65),
      new THREE.Vector2(0.088, 0.70),
      new THREE.Vector2(0.115, 0.732),
      new THREE.Vector2(0.0, 0.732)
    ],
    36
  );

  // Brass pedestal accent collar rings
  const collarRingGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.044, 0.0),
      new THREE.Vector2(0.066, 0.006),
      new THREE.Vector2(0.066, 0.018),
      new THREE.Vector2(0.044, 0.024)
    ],
    32
  );

  // Sculpted splayed curved cabriole pedestal foot (ExtrudeGeometry with bevels, resting at y = 0)
  const footShape = new THREE.Shape();
  footShape.moveTo(0.05, 0.165);
  footShape.bezierCurveTo(0.13, 0.155, 0.19, 0.115, 0.245, 0.065);
  footShape.bezierCurveTo(0.28, 0.036, 0.305, 0.032, 0.312, 0.012);
  footShape.lineTo(0.265, 0.008);
  footShape.bezierCurveTo(0.23, 0.042, 0.15, 0.085, 0.05, 0.105);
  footShape.closePath();

  const footGeo = new THREE.ExtrudeGeometry(footShape, {
    depth: 0.038,
    curveSegments: 24,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 3
  });
  footGeo.translate(0, 0, -0.019);

  // Brass lion-paw / toe cap resting cleanly at y = 0
  const toeCapShape = new THREE.Shape();
  toeCapShape.moveTo(0.258, 0.002);
  toeCapShape.lineTo(0.322, 0.002);
  toeCapShape.bezierCurveTo(0.326, 0.024, 0.304, 0.044, 0.278, 0.048);
  toeCapShape.lineTo(0.254, 0.024);
  toeCapShape.closePath();

  const toeCapGeo = new THREE.ExtrudeGeometry(toeCapShape, {
    depth: 0.044,
    curveSegments: 18,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 3
  });
  toeCapGeo.translate(0, 0, -0.022);

  return function createTable() {
    const table = new THREE.Group();

    const topMesh = new THREE.Mesh(tableTopGeo, materials.mahogany);
    topMesh.position.y = 0.744;
    table.add(topMesh);

    const clothMesh = new THREE.Mesh(clothGeo, clothMaterial);
    table.add(clothMesh);

    table.add(new THREE.Mesh(pedestalGeo, materials.mahoganyPanel));

    const lowerCollar = new THREE.Mesh(collarRingGeo, materials.brass);
    lowerCollar.position.y = 0.198;
    table.add(lowerCollar);

    const upperCollar = new THREE.Mesh(collarRingGeo, materials.brass);
    upperCollar.position.y = 0.548;
    upperCollar.scale.set(0.84, 0.85, 0.84);
    table.add(upperCollar);

    // 4 splayed feet oriented diagonally for authentic stability & visual grace
    for (let i = 0; i < 4; i++) {
      const footHolder = new THREE.Group();
      footHolder.rotation.y = Math.PI * 0.25 + (i * Math.PI) * 0.5;
      footHolder.add(new THREE.Mesh(footGeo, materials.mahogany));
      footHolder.add(new THREE.Mesh(toeCapGeo, materials.brass));
      table.add(footHolder);
    }

    table.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });

    return table;
  };
}

/**
 * Builds and places all 10 luxury dining tables and 20 kapitone velvet dining armchairs
 * aligned to COACH_LAYOUT along both sides of the central Persian carpet runner.
 */
export function buildSeatsAndTables(materials, layout) {
  const group = new THREE.Group();
  group.name = 'SeatsAndTables';

  const createArmchair = createDiningArmchairBuilder(materials);
  const createTable = createDiningTableBuilder(materials);

  const tableOffsetX = 0.96; // clear of aisle carpet (0.42) and side wainscoting/sill (1.40)
  const chairOffsetX = 0.93;
  const chairOffsetZ = 0.65;

  for (const side of [-1, 1]) {
    for (const bayZ of layout.bayZPositions) {
      const bayGroup = new THREE.Group();
      bayGroup.name = `DiningBay_${side < 0 ? 'Port' : 'Starboard'}_${bayZ}`;

      // Luxury draped dining table
      const table = createTable();
      table.position.set(side * tableOffsetX, layout.floorY, bayZ);
      bayGroup.add(table);

      // Facing pair of diamond-tufted velvet armchairs
      const chairFore = createArmchair();
      chairFore.position.set(side * chairOffsetX, layout.floorY, bayZ - chairOffsetZ);
      chairFore.rotation.y = 0; // faces +Z toward table
      bayGroup.add(chairFore);

      const chairAft = createArmchair();
      chairAft.position.set(side * chairOffsetX, layout.floorY, bayZ + chairOffsetZ);
      chairAft.rotation.y = Math.PI; // faces -Z toward table
      bayGroup.add(chairAft);

      group.add(bayGroup);
    }
  }

  return group;
}
