import * as THREE from 'three';

/**
 * Shared architectural coordinates (meters) so KoltukVeMasa.js & PerdeVeAksesuar.js
 * align seamlessly with the dining car shell.
 */
export const COACH_LAYOUT = {
  coachLength: 13.0,
  frontBulkheadZ: -6.5,
  backBulkheadZ: 6.5,
  bayPitch: 2.4,
  bayZPositions: [-4.8, -2.4, 0.0, 2.4, 4.8],
  pilasterZPositions: [-6.0, -3.6, -1.2, 1.2, 3.6, 6.0],

  innerWallX: 1.44,
  outerWallX: 1.62,
  wallThickness: 0.18,
  aisleHalfWidth: 0.42,
  carpetHalfWidth: 0.39,

  floorY: 0.0,
  carpetTopY: 0.015,
  baseboardHeight: 0.14,
  tableHeightY: 0.76,
  dadoRailY: 0.78,

  windowWidth: 1.52,
  windowSillY: 0.81,
  windowSpringY: 1.66,
  windowTopY: 1.96,

  sconceY: 1.62,
  luggageRackY: 2.02,
  corniceSpringY: 2.12,
  ceilingCenterY: 2.66,

  doorWidth: 0.86,
  doorHeight: 2.08
};

/**
 * Normalizes ExtrudeGeometry UVs into clean metric scale so procedural 1024px
 * wood/plaster/fabric textures map uniformly without stretching.
 */
function scaleGeometryUVs(geometry, uvScale = 0.75) {
  const uv = geometry.attributes.uv;
  if (!uv) return geometry;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * uvScale, uv.getY(i) * uvScale);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Maps curved arch rib vertices into arc-following UV space so mahogany grain
 * flows naturally along the arch curve without diagonal zebra stretching.
 */
function applyArchFollowUVs(geometry, layout) {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  if (!pos || !uv) return geometry;
  const rise = layout.ceilingCenterY - layout.corniceSpringY;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.max(-1, Math.min(1, x / layout.innerWallX));
    const angle = Math.acos(nx); // 0..PI along vault
    const radial = Math.hypot(x / layout.innerWallX, Math.max(0, y - layout.corniceSpringY) / rise);
    uv.setXY(i, (radial - 1.0) * 1.4 + z * 1.6, angle * 0.52);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Maps flat decorative wood plaque faces cleanly into [0..1] planar UVs
 * for natural book-matched burl mahogany grain without compression.
 */
function applyPlanarPanelUVs(geometry, width, height, scale = 0.65, offsetX = 0.15, offsetY = 0.15) {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  if (!pos || !uv) return geometry;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = ((x / width) + 0.5) * scale + offsetX;
    const v = ((y / height) + 0.5) * scale + offsetY;
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Vault height Y at lateral coordinate x in [-innerWallX, +innerWallX].
 * Smooth elliptical-barrel arch rising from corniceSpringY to ceilingCenterY.
 */
export function getVaultY(x, layout = COACH_LAYOUT) {
  const t = Math.min(1, Math.abs(x) / layout.innerWallX);
  const rise = layout.ceilingCenterY - layout.corniceSpringY;
  return layout.corniceSpringY + rise * Math.sqrt(Math.max(0, 1 - t * t));
}

function enableShadows(obj, cast = true, receive = true) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

/**
 * Helper to extrude a 2D profile shape along Z (length) using a horizontal cross-section
 * defined in (x, y) where x = lateral depth from wall and y = height.
 */
function createProfileExtrusion(profilePoints, length, { bevel = true, bevelSize = 0.004, bevelThickness = 0.004, uvScale = 0.8 } = {}) {
  const shape = new THREE.Shape();
  profilePoints.forEach(([px, py], i) => {
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    steps: 1,
    curveSegments: 24,
    bevelEnabled: bevel,
    bevelThickness,
    bevelSize,
    bevelSegments: 3
  });
  geo.translate(0, 0, -length * 0.5);
  return scaleGeometryUVs(geo, uvScale);
}

/**
 * 1. Hardwood plank floor with brass inlays + raised beveled Persian aisle carpet runner.
 */
function buildFloorAndRunner(materials, layout) {
  const group = new THREE.Group();
  group.name = 'FloorAndRunner';

  const halfW = layout.outerWallX;
  const len = layout.coachLength;

  // Main beveled hardwood floor slab (top surface at y = 0)
  const floorShape = new THREE.Shape();
  floorShape.moveTo(-halfW, -len / 2);
  floorShape.lineTo(halfW, -len / 2);
  floorShape.lineTo(halfW, len / 2);
  floorShape.lineTo(-halfW, len / 2);
  floorShape.closePath();

  const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
    depth: 0.08,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2
  });
  floorGeo.rotateX(Math.PI / 2);
  floorGeo.translate(0, -0.008, 0);
  scaleGeometryUVs(floorGeo, 0.35);

  const floorMesh = new THREE.Mesh(floorGeo, materials.floorHardwood);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Sculpted inlaid brass border rails framing the central aisle
  const brassRailProfile = [
    [-0.012, 0.0],
    [0.012, 0.0],
    [0.009, 0.007],
    [-0.009, 0.007]
  ];
  for (const side of [-1, 1]) {
    const railGeo = createProfileExtrusion(brassRailProfile, len - 0.16, {
      bevel: true,
      bevelSize: 0.002,
      bevelThickness: 0.002,
      uvScale: 1.2
    });
    const rail = new THREE.Mesh(railGeo, materials.brass);
    rail.position.set(side * (layout.carpetHalfWidth + 0.022), 0.0, 0);
    rail.receiveShadow = true;
    group.add(rail);
  }

  // Raised beveled Persian aisle carpet runner
  const runnerW = layout.carpetHalfWidth * 2;
  const runnerLen = len - 0.28;
  const runnerShape = new THREE.Shape();
  runnerShape.moveTo(-runnerW / 2, -runnerLen / 2);
  runnerShape.lineTo(runnerW / 2, -runnerLen / 2);
  runnerShape.lineTo(runnerW / 2, runnerLen / 2);
  runnerShape.lineTo(-runnerW / 2, runnerLen / 2);
  runnerShape.closePath();

  const runnerGeo = new THREE.ExtrudeGeometry(runnerShape, {
    depth: 0.008,
    steps: 1,
    curveSegments: 16,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.012,
    bevelSegments: 5
  });
  runnerGeo.rotateX(Math.PI / 2);
  runnerGeo.translate(0, 0.014, 0);

  // Normalize carpet UVs cleanly across [0..1] width and [0..1] length so Persian medallions center perfectly
  const posAttr = runnerGeo.attributes.position;
  const uvAttr = runnerGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const pz = posAttr.getZ(i);
    uvAttr.setXY(i, (px + runnerW / 2) / runnerW, (pz + runnerLen / 2) / runnerLen);
  }
  uvAttr.needsUpdate = true;

  const carpetMesh = new THREE.Mesh(runnerGeo, materials.carpetRunner);
  carpetMesh.receiveShadow = true;
  group.add(carpetMesh);

  // Brass carpet hold-down threshold bars with turned end finials at both doorways
  const barCurve = new THREE.LineCurve3(
    new THREE.Vector3(-layout.carpetHalfWidth - 0.02, 0.016, 0),
    new THREE.Vector3(layout.carpetHalfWidth + 0.02, 0.016, 0)
  );
  const barGeo = new THREE.TubeGeometry(barCurve, 20, 0.008, 16, false);
  const finialGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.013, 0.003),
      new THREE.Vector2(0.011, 0.012),
      new THREE.Vector2(0.005, 0.018),
      new THREE.Vector2(0.0, 0.022)
    ],
    24
  );

  for (const endZ of [layout.frontBulkheadZ + 0.17, layout.backBulkheadZ - 0.17]) {
    const bar = new THREE.Mesh(barGeo, materials.brass);
    bar.position.z = endZ;
    bar.castShadow = true;
    bar.receiveShadow = true;
    group.add(bar);

    for (const side of [-1, 1]) {
      const finial = new THREE.Mesh(finialGeo, materials.brass);
      finial.position.set(side * (layout.carpetHalfWidth + 0.025), 0.002, endZ);
      finial.castShadow = true;
      group.add(finial);
    }
  }

  return group;
}

/**
 * Builds a single arched panoramic bay wall segment with recessed beveled wainscoting,
 * sculpted window reveal, curved brass mullions, brass latches, and reflective glass.
 */
function buildBayWallModule(materials, layout, bayZ, side) {
  const bayGroup = new THREE.Group();
  bayGroup.position.set(0, 0, bayZ);

  const halfBay = layout.bayPitch / 2;
  const halfWin = layout.windowWidth / 2;
  const sillY = layout.windowSillY;
  const springY = layout.windowSpringY;
  const topY = layout.windowTopY;
  const archRise = topY - springY;
  const wallH = layout.corniceSpringY;
  const depth = layout.wallThickness;

  // Main bay wall shape in (z, y) coordinates with arched window cutout
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-halfBay, 0);
  wallShape.lineTo(halfBay, 0);
  wallShape.lineTo(halfBay, wallH);
  wallShape.lineTo(-halfBay, wallH);
  wallShape.closePath();

  const winHole = new THREE.Path();
  winHole.moveTo(-halfWin, sillY);
  winHole.lineTo(halfWin, sillY);
  winHole.lineTo(halfWin, springY);
  const archSteps = 32;
  for (let i = 1; i <= archSteps; i++) {
    const a = (i / archSteps) * Math.PI;
    const pz = Math.cos(a) * halfWin;
    const py = springY + Math.sin(a) * archRise;
    winHole.lineTo(pz, py);
  }
  winHole.closePath();
  wallShape.holes.push(winHole);

  const wallGeo = new THREE.ExtrudeGeometry(wallShape, {
    depth: depth - 0.02,
    steps: 1,
    curveSegments: 32,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 3
  });
  scaleGeometryUVs(wallGeo, 0.72);

  // Rotate so shape X -> world Z, shape Y -> world Y, extrude Z -> outward X
  if (side === 1) {
    wallGeo.rotateY(-Math.PI / 2);
    wallGeo.translate(layout.outerWallX - 0.01, 0, 0);
  } else {
    wallGeo.rotateY(Math.PI / 2);
    wallGeo.translate(-layout.outerWallX + 0.01, 0, 0);
  }
  const wallMesh = new THREE.Mesh(wallGeo, materials.mahogany);
  enableShadows(wallMesh, true, true);
  bayGroup.add(wallMesh);

  // Sculpted interior arched architrave frame around the window reveal
  const frameOuter = 0.068;
  const frameShape = new THREE.Shape();
  frameShape.moveTo(-halfWin - frameOuter, sillY - 0.01);
  frameShape.lineTo(halfWin + frameOuter, sillY - 0.01);
  frameShape.lineTo(halfWin + frameOuter, springY);
  for (let i = 1; i <= archSteps; i++) {
    const a = (i / archSteps) * Math.PI;
    frameShape.lineTo(Math.cos(a) * (halfWin + frameOuter), springY + Math.sin(a) * (archRise + frameOuter * 0.85));
  }
  frameShape.closePath();

  const frameHole = new THREE.Path();
  frameHole.moveTo(-halfWin + 0.008, sillY + 0.005);
  frameHole.lineTo(halfWin - 0.008, sillY + 0.005);
  frameHole.lineTo(halfWin - 0.008, springY);
  for (let i = 1; i <= archSteps; i++) {
    const a = (i / archSteps) * Math.PI;
    frameHole.lineTo(Math.cos(a) * (halfWin - 0.008), springY + Math.sin(a) * (archRise - 0.008));
  }
  frameHole.closePath();
  frameShape.holes.push(frameHole);

  const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
    depth: 0.024,
    steps: 1,
    curveSegments: 32,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 4
  });
  scaleGeometryUVs(frameGeo, 0.85);
  if (side === 1) {
    frameGeo.rotateY(-Math.PI / 2);
    frameGeo.translate(layout.innerWallX + 0.012, 0, 0);
  } else {
    frameGeo.rotateY(Math.PI / 2);
    frameGeo.translate(-layout.innerWallX - 0.012, 0, 0);
  }
  const frameMesh = new THREE.Mesh(frameGeo, materials.mahoganyPanel);
  enableShadows(frameMesh, true, true);
  bayGroup.add(frameMesh);

  // Recessed beveled wainscoting (2 twin raised panels below window sill)
  const panelSpanZ = 0.66;
  const panelH = 0.48;
  const panelCenterY = 0.44;
  for (const pzOffset of [-0.42, 0.42]) {
    // Outer beveled molding ring
    const trimShape = new THREE.Shape();
    trimShape.moveTo(-panelSpanZ / 2, -panelH / 2);
    trimShape.lineTo(panelSpanZ / 2, -panelH / 2);
    trimShape.lineTo(panelSpanZ / 2, panelH / 2);
    trimShape.lineTo(-panelSpanZ / 2, panelH / 2);
    trimShape.closePath();

    const innerHole = new THREE.Path();
    const m = 0.048;
    innerHole.moveTo(-panelSpanZ / 2 + m, -panelH / 2 + m);
    innerHole.lineTo(panelSpanZ / 2 - m, -panelH / 2 + m);
    innerHole.lineTo(panelSpanZ / 2 - m, panelH / 2 - m);
    innerHole.lineTo(-panelSpanZ / 2 + m, panelH / 2 - m);
    innerHole.closePath();
    trimShape.holes.push(innerHole);

    const trimGeo = new THREE.ExtrudeGeometry(trimShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 3
    });
    scaleGeometryUVs(trimGeo, 1.0);
    if (side === 1) {
      trimGeo.rotateY(-Math.PI / 2);
      trimGeo.translate(layout.innerWallX + 0.002, panelCenterY, pzOffset);
    } else {
      trimGeo.rotateY(Math.PI / 2);
      trimGeo.translate(-layout.innerWallX - 0.002, panelCenterY, pzOffset);
    }
    const trimMesh = new THREE.Mesh(trimGeo, materials.mahogany);
    enableShadows(trimMesh, true, true);
    bayGroup.add(trimMesh);

    // Raised burled mahogany centerpiece inside the recessed frame
    const coreW = panelSpanZ - m * 2.35;
    const coreH = panelH - m * 2.35;
    const coreShape = new THREE.Shape();
    coreShape.moveTo(-coreW / 2, -coreH / 2);
    coreShape.lineTo(coreW / 2, -coreH / 2);
    coreShape.lineTo(coreW / 2, coreH / 2);
    coreShape.lineTo(-coreW / 2, coreH / 2);
    coreShape.closePath();

    const coreGeo = new THREE.ExtrudeGeometry(coreShape, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.014,
      bevelSegments: 4
    });
    applyPlanarPanelUVs(coreGeo, coreW, coreH, 0.55, 0.2, 0.2);
    if (side === 1) {
      coreGeo.rotateY(-Math.PI / 2);
      coreGeo.translate(layout.innerWallX + 0.008, panelCenterY, pzOffset);
    } else {
      coreGeo.rotateY(Math.PI / 2);
      coreGeo.translate(-layout.innerWallX - 0.008, panelCenterY, pzOffset);
    }
    const coreMesh = new THREE.Mesh(coreGeo, materials.mahoganyPanel);
    enableShadows(coreMesh, true, true);
    bayGroup.add(coreMesh);

    // Delicate inlaid brass fillet rectangle framing the burled plaque
    const brassPts = [
      new THREE.Vector3(0, -coreH / 2 - 0.014, -coreW / 2 - 0.014),
      new THREE.Vector3(0, -coreH / 2 - 0.014, coreW / 2 + 0.014),
      new THREE.Vector3(0, coreH / 2 + 0.014, coreW / 2 + 0.014),
      new THREE.Vector3(0, coreH / 2 + 0.014, -coreW / 2 - 0.014)
    ];
    const brassCurve = new THREE.CatmullRomCurve3(brassPts, true, 'catmullrom', 0.05);
    const brassBeadGeo = new THREE.TubeGeometry(brassCurve, 48, 0.0035, 10, true);
    const brassBead = new THREE.Mesh(brassBeadGeo, materials.giltTrim);
    brassBead.position.set(side * (layout.innerWallX - 0.008), panelCenterY, pzOffset);
    bayGroup.add(brassBead);
  }

  // Deep sculpted window sill with bullnose front edge
  const sillProfile = [
    [-0.08, 0.0],
    [0.095, 0.0],
    [0.102, 0.016],
    [0.092, 0.032],
    [-0.08, 0.032]
  ];
  const sillGeo = createProfileExtrusion(sillProfile, layout.windowWidth + 0.16, {
    bevel: true,
    bevelSize: 0.005,
    bevelThickness: 0.005,
    uvScale: 0.9
  });
  if (side === 1) {
    sillGeo.rotateY(Math.PI);
  }
  const sillMesh = new THREE.Mesh(sillGeo, materials.mahoganyPanel);
  sillMesh.position.set(side * (layout.innerWallX + 0.065), sillY - 0.022, 0);
  enableShadows(sillMesh, true, true);
  bayGroup.add(sillMesh);

  // Curved brass transom arch & vertical window mullions seated inside the reveal
  const glassX = side * (layout.innerWallX + 0.11);

  // Horizontal brass transom bar at springY
  const transomCurve = new THREE.LineCurve3(
    new THREE.Vector3(glassX, springY, -halfWin + 0.01),
    new THREE.Vector3(glassX, springY, halfWin - 0.01)
  );
  const transomMesh = new THREE.Mesh(new THREE.TubeGeometry(transomCurve, 16, 0.011, 16, false), materials.brass);
  bayGroup.add(transomMesh);

  // Curved inner arch mullion concentric below the upper window arch
  const innerArchPts = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI;
    innerArchPts.push(new THREE.Vector3(glassX, springY + Math.sin(a) * (archRise * 0.68), Math.cos(a) * (halfWin * 0.72)));
  }
  const innerArchCurve = new THREE.CatmullRomCurve3(innerArchPts);
  const innerArchMesh = new THREE.Mesh(new THREE.TubeGeometry(innerArchCurve, 36, 0.0085, 14, false), materials.brass);
  bayGroup.add(innerArchMesh);

  // Radial sunburst brass spokes in the arched upper transom
  for (let k = -2; k <= 2; k++) {
    const a = Math.PI * 0.5 + k * 0.42;
    const pStart = new THREE.Vector3(glassX, springY, 0);
    const pEnd = new THREE.Vector3(glassX, springY + Math.sin(a) * (archRise - 0.015), Math.cos(a) * (halfWin - 0.015));
    const spoke = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.LineCurve3(pStart, pEnd), 8, 0.0055, 12, false),
      materials.brass
    );
    bayGroup.add(spoke);
  }

  // Twin slender vertical brass mullions dividing the main window pane gracefully
  for (const mz of [-halfWin * 0.42, halfWin * 0.42]) {
    const mullionCurve = new THREE.LineCurve3(
      new THREE.Vector3(glassX, sillY + 0.01, mz),
      new THREE.Vector3(glassX, springY, mz)
    );
    const mullion = new THREE.Mesh(new THREE.TubeGeometry(mullionCurve, 12, 0.008, 14, false), materials.brass);
    bayGroup.add(mullion);
  }

  // Brass window latch & locking handles at the sill center and mullions
  const latchBaseGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.022, 0.0),
      new THREE.Vector2(0.02, 0.008),
      new THREE.Vector2(0.012, 0.018),
      new THREE.Vector2(0.0, 0.022)
    ],
    24
  );
  latchBaseGeo.rotateZ(side * Math.PI * 0.5);
  const latchBase = new THREE.Mesh(latchBaseGeo, materials.brass);
  latchBase.position.set(glassX - side * 0.02, sillY + 0.032, 0);
  bayGroup.add(latchBase);

  const latchLeverCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(glassX - side * 0.032, sillY + 0.032, 0),
    new THREE.Vector3(glassX - side * 0.052, sillY + 0.038, 0.025),
    new THREE.Vector3(glassX - side * 0.056, sillY + 0.052, 0.058)
  ]);
  const latchLever = new THREE.Mesh(new THREE.TubeGeometry(latchLeverCurve, 16, 0.0055, 12, false), materials.brass);
  bayGroup.add(latchLever);

  // Reflective arched window glass pane
  const glassShape = new THREE.Shape();
  glassShape.moveTo(-halfWin, sillY);
  glassShape.lineTo(halfWin, sillY);
  glassShape.lineTo(halfWin, springY);
  for (let i = 1; i <= archSteps; i++) {
    const a = (i / archSteps) * Math.PI;
    glassShape.lineTo(Math.cos(a) * halfWin, springY + Math.sin(a) * archRise);
  }
  glassShape.closePath();

  const glassGeo = new THREE.ShapeGeometry(glassShape, 32);
  if (side === 1) glassGeo.rotateY(-Math.PI / 2);
  else glassGeo.rotateY(Math.PI / 2);
  const glassMesh = new THREE.Mesh(glassGeo, materials.windowGlass);
  glassMesh.position.x = glassX;
  bayGroup.add(glassMesh);

  return bayGroup;
}

/**
 * Builds fluted mahogany pilasters with turned brass plinths/capitals and glowing brass wall sconces.
 */
function buildPilastersAndSconces(materials, layout) {
  const group = new THREE.Group();
  group.name = 'PilastersAndSconces';

  // Fluted pilaster cross-section shape (4 concave flutes on interior face)
  const pw = 0.14; // width along Z
  const pd = 0.052; // projection into room
  const pilasterProfile = [
    [-pd * 0.25, -pw / 2],
    [pd * 0.72, -pw / 2],
    [pd * 0.85, -pw * 0.42]
  ];
  // Add 4 smooth concave flutes along the front face
  const flutes = 4;
  const faceSpan = pw * 0.84;
  const startZ = -faceSpan / 2;
  const stepZ = faceSpan / flutes;
  for (let f = 0; f < flutes; f++) {
    const z0 = startZ + f * stepZ;
    const zMid = z0 + stepZ * 0.5;
    const z1 = z0 + stepZ;
    pilasterProfile.push([pd * 0.85, z0 + 0.004]);
    pilasterProfile.push([pd * 0.64, zMid - stepZ * 0.2]);
    pilasterProfile.push([pd * 0.58, zMid]);
    pilasterProfile.push([pd * 0.64, zMid + stepZ * 0.2]);
    pilasterProfile.push([pd * 0.85, z1 - 0.004]);
  }
  pilasterProfile.push([pd * 0.85, pw * 0.42]);
  pilasterProfile.push([pd * 0.72, pw / 2]);
  pilasterProfile.push([-pd * 0.25, pw / 2]);

  const shaftShape = new THREE.Shape();
  pilasterProfile.forEach(([px, pz], i) => {
    if (i === 0) shaftShape.moveTo(px, pz);
    else shaftShape.lineTo(px, pz);
  });
  shaftShape.closePath();

  const shaftH = layout.corniceSpringY - layout.dadoRailY - 0.09;
  const shaftGeo = new THREE.ExtrudeGeometry(shaftShape, {
    depth: shaftH,
    steps: 1,
    curveSegments: 16,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2
  });
  shaftGeo.rotateX(-Math.PI / 2);
  scaleGeometryUVs(shaftGeo, 0.9);

  // Turned brass capital & base collar profile
  const brassCapShape = [
    [-0.01, -0.09],
    [0.064, -0.09],
    [0.068, -0.07],
    [0.056, -0.05],
    [0.056, 0.05],
    [0.068, 0.07],
    [0.064, 0.09],
    [-0.01, 0.09]
  ];
  const capShape = new THREE.Shape();
  brassCapShape.forEach(([x, z], i) => (i === 0 ? capShape.moveTo(x, z) : capShape.lineTo(x, z)));
  capShape.closePath();
  const capGeo = new THREE.ExtrudeGeometry(capShape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 3
  });
  capGeo.rotateX(-Math.PI / 2);

  // Lower pilaster pedestal panel (from floor to dado rail)
  const pedGeo = createProfileExtrusion(
    [
      [-0.01, 0.14],
      [0.042, 0.14],
      [0.042, layout.dadoRailY - 0.02],
      [-0.01, layout.dadoRailY - 0.02]
    ],
    0.18,
    { bevel: true, bevelSize: 0.006, bevelThickness: 0.006, uvScale: 0.9 }
  );

  // Turned brass wall sconce parts (reused across pilasters)
  const backplateGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.058, 0.0),
      new THREE.Vector2(0.055, 0.012),
      new THREE.Vector2(0.036, 0.02),
      new THREE.Vector2(0.018, 0.028),
      new THREE.Vector2(0.0, 0.032)
    ],
    32
  );
  backplateGeo.rotateZ(-Math.PI / 2);

  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.024, 0, 0),
    new THREE.Vector3(0.08, -0.015, 0),
    new THREE.Vector3(0.115, 0.025, 0),
    new THREE.Vector3(0.115, 0.068, 0)
  ]);
  const armGeo = new THREE.TubeGeometry(armCurve, 24, 0.0075, 14, false);

  const shadeGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.022, 0.0),
      new THREE.Vector2(0.03, 0.018),
      new THREE.Vector2(0.055, 0.055),
      new THREE.Vector2(0.068, 0.105),
      new THREE.Vector2(0.062, 0.13),
      new THREE.Vector2(0.054, 0.13),
      new THREE.Vector2(0.058, 0.102),
      new THREE.Vector2(0.024, 0.015)
    ],
    32
  );

  for (const side of [-1, 1]) {
    const wallX = side * layout.innerWallX;

    layout.pilasterZPositions.forEach((pz, idx) => {
      const pilaster = new THREE.Group();
      pilaster.position.set(wallX, 0, pz);
      if (side === 1) pilaster.rotation.y = Math.PI;

      // Upper fluted shaft
      const shaft = new THREE.Mesh(shaftGeo, materials.mahoganyPanel);
      shaft.position.set(0, layout.dadoRailY + 0.045, 0);
      enableShadows(shaft, true, true);
      pilaster.add(shaft);

      // Lower pedestal
      const ped = new THREE.Mesh(pedGeo, materials.mahogany);
      enableShadows(ped, true, true);
      pilaster.add(ped);

      // Brass plinth & capital
      const baseCap = new THREE.Mesh(capGeo, materials.brass);
      baseCap.position.set(0, layout.dadoRailY + 0.005, 0);
      pilaster.add(baseCap);

      const topCap = new THREE.Mesh(capGeo, materials.brass);
      topCap.position.set(0, layout.corniceSpringY - 0.065, 0);
      pilaster.add(topCap);

      // Wall-mounted brass sconce on the 4 central pilasters + end pilasters
      if (idx >= 1 && idx <= 4) {
        const sconce = new THREE.Group();
        sconce.position.set(0.046, layout.sconceY, 0);

        const bp = new THREE.Mesh(backplateGeo, materials.brass);
        sconce.add(bp);

        const arm = new THREE.Mesh(armGeo, materials.brass);
        sconce.add(arm);

        const collar = new THREE.Mesh(
          new THREE.LatheGeometry(
            [
              new THREE.Vector2(0.01, 0),
              new THREE.Vector2(0.026, 0.008),
              new THREE.Vector2(0.024, 0.025),
              new THREE.Vector2(0.016, 0.025)
            ],
            24
          ),
          materials.brass
        );
        collar.position.set(0.115, 0.064, 0);
        sconce.add(collar);

        const shade = new THREE.Mesh(shadeGeo, materials.sconceGlowShade);
        shade.position.set(0.115, 0.084, 0);
        sconce.add(shade);

        pilaster.add(sconce);
      }

      group.add(pilaster);
    });
  }

  return group;
}

/**
 * Continuous longitudinal moldings (baseboards, dado chair rails, gilded crown cornices)
 * and overhead brass luggage racks above each dining bay.
 */
function buildLongitudinalMoldingsAndRacks(materials, layout) {
  const group = new THREE.Group();
  group.name = 'MoldingsAndLuggageRacks';

  const fullLen = layout.coachLength - 0.06;

  // Classic stepped baseboard profile
  const baseGeo = createProfileExtrusion(
    [
      [-0.01, 0.0],
      [0.036, 0.0],
      [0.036, 0.09],
      [0.024, 0.125],
      [0.01, 0.142],
      [-0.01, 0.142]
    ],
    fullLen,
    { bevel: true, bevelSize: 0.003, bevelThickness: 0.003, uvScale: 0.6 }
  );

  // Carved dado / chair rail profile
  const dadoGeo = createProfileExtrusion(
    [
      [-0.01, layout.dadoRailY - 0.048],
      [0.048, layout.dadoRailY - 0.048],
      [0.058, layout.dadoRailY - 0.022],
      [0.056, layout.dadoRailY + 0.008],
      [0.032, layout.dadoRailY + 0.024],
      [-0.01, layout.dadoRailY + 0.024]
    ],
    fullLen,
    { bevel: true, bevelSize: 0.003, bevelThickness: 0.003, uvScale: 0.6 }
  );

  // Gilded crown cornice at vault springline
  const corniceMahoganyGeo = createProfileExtrusion(
    [
      [-0.02, layout.corniceSpringY - 0.095],
      [0.048, layout.corniceSpringY - 0.095],
      [0.064, layout.corniceSpringY - 0.045],
      [0.088, layout.corniceSpringY - 0.005],
      [0.094, layout.corniceSpringY + 0.03],
      [-0.02, layout.corniceSpringY + 0.03]
    ],
    fullLen,
    { bevel: true, bevelSize: 0.004, bevelThickness: 0.004, uvScale: 0.65 }
  );

  const corniceGiltGeo = createProfileExtrusion(
    [
      [0.062, layout.corniceSpringY - 0.046],
      [0.098, layout.corniceSpringY - 0.022],
      [0.104, layout.corniceSpringY - 0.004],
      [0.086, layout.corniceSpringY + 0.004]
    ],
    fullLen,
    { bevel: true, bevelSize: 0.002, bevelThickness: 0.002, uvScale: 1.0 }
  );

  for (const side of [-1, 1]) {
    const wallX = side * layout.innerWallX;
    const rotY = side === 1 ? Math.PI : 0;

    for (const [geo, mat] of [
      [baseGeo, materials.mahogany],
      [dadoGeo, materials.mahoganyPanel],
      [corniceMahoganyGeo, materials.mahogany],
      [corniceGiltGeo, materials.giltTrim]
    ]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(wallX, 0, 0);
      m.rotation.y = rotY;
      enableShadows(m, true, true);
      group.add(m);
    }
  }

  // Overhead Art-Nouveau S-scroll cast brass luggage rack brackets
  const bracketShape = new THREE.Shape();
  bracketShape.moveTo(0.0, 0.056);
  // Top support arm extending out to front rail (x=0.30) with rolled tip volute
  bracketShape.bezierCurveTo(0.09, 0.048, 0.2, 0.046, 0.285, 0.054);
  bracketShape.bezierCurveTo(0.315, 0.058, 0.322, 0.028, 0.295, 0.02);
  // Graceful S-curve sweeping down toward the wall pilaster zone
  bracketShape.bezierCurveTo(0.24, 0.012, 0.19, -0.005, 0.135, -0.048);
  bracketShape.bezierCurveTo(0.09, -0.082, 0.062, -0.118, 0.028, -0.125);
  bracketShape.bezierCurveTo(0.01, -0.128, 0.0, -0.11, 0.0, -0.095);
  bracketShape.closePath();

  // Pierced scrollwork cutout hole inside the S-bracket
  const scrollHole = new THREE.Path();
  scrollHole.moveTo(0.032, 0.028);
  scrollHole.bezierCurveTo(0.095, 0.028, 0.155, 0.025, 0.205, 0.018);
  scrollHole.bezierCurveTo(0.165, -0.006, 0.11, -0.025, 0.068, -0.064);
  scrollHole.bezierCurveTo(0.04, -0.048, 0.03, -0.01, 0.032, 0.028);
  bracketShape.holes.push(scrollHole);

  const bracketGeo = new THREE.ExtrudeGeometry(bracketShape, {
    depth: 0.016,
    curveSegments: 28,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 3
  });
  bracketGeo.translate(0, 0, -0.008);

  // Decorative turned wall rosette mount for each bracket
  const bracketMountGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.028, 0.0),
      new THREE.Vector2(0.025, 0.008),
      new THREE.Vector2(0.014, 0.014),
      new THREE.Vector2(0.0, 0.016)
    ],
    24
  );
  bracketMountGeo.rotateZ(-Math.PI / 2);

  const rackLen = 1.62;
  const frontRailGeo = new THREE.TubeGeometry(
    new THREE.LineCurve3(new THREE.Vector3(0.295, 0.042, -rackLen / 2 - 0.045), new THREE.Vector3(0.295, 0.042, rackLen / 2 + 0.045)),
    16,
    0.011,
    14,
    false
  );
  const rearRailGeo = new THREE.TubeGeometry(
    new THREE.LineCurve3(new THREE.Vector3(0.035, 0.034, -rackLen / 2), new THREE.Vector3(0.035, 0.034, rackLen / 2)),
    16,
    0.008,
    12,
    false
  );
  const midRailGeo = new THREE.TubeGeometry(
    new THREE.LineCurve3(new THREE.Vector3(0.165, 0.032, -rackLen / 2), new THREE.Vector3(0.165, 0.032, rackLen / 2)),
    16,
    0.006,
    10,
    false
  );
  // Turned brass ball finials at front luggage rail ends
  const rackFinialGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.014, 0.003),
      new THREE.Vector2(0.011, 0.01),
      new THREE.Vector2(0.02, 0.02),
      new THREE.Vector2(0.022, 0.029),
      new THREE.Vector2(0.016, 0.038),
      new THREE.Vector2(0.0, 0.042)
    ],
    24
  );
  rackFinialGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    const wallX = side * layout.innerWallX;
    for (const bz of layout.bayZPositions) {
      const rack = new THREE.Group();
      rack.position.set(wallX, layout.luggageRackY, bz);
      if (side === 1) rack.rotation.y = Math.PI;

      for (const endOffset of [-rackLen / 2 + 0.06, rackLen / 2 - 0.06]) {
        const br = new THREE.Mesh(bracketGeo, materials.brass);
        br.position.z = endOffset;
        br.castShadow = true;
        rack.add(br);

        const mountRosette = new THREE.Mesh(bracketMountGeo, materials.brass);
        mountRosette.position.set(0.002, -0.09, endOffset);
        rack.add(mountRosette);
      }

      rack.add(new THREE.Mesh(frontRailGeo, materials.brass));
      rack.add(new THREE.Mesh(rearRailGeo, materials.brass));
      rack.add(new THREE.Mesh(midRailGeo, materials.brass));

      // Transverse cross-slats supporting luggage
      for (let s = -4; s <= 4; s++) {
        const sz = s * 0.175;
        const slatCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.035, 0.034, sz),
          new THREE.Vector3(0.165, 0.03, sz),
          new THREE.Vector3(0.295, 0.04, sz)
        ]);
        rack.add(new THREE.Mesh(new THREE.TubeGeometry(slatCurve, 10, 0.0045, 8, false), materials.brass));
      }

      // Turned brass ball finials at front rail tips
      for (const fDir of [-1, 1]) {
        const fin = new THREE.Mesh(rackFinialGeo, materials.brass);
        fin.position.set(0.295, 0.042, fDir * (rackLen / 2 + 0.045));
        if (fDir === -1) fin.rotation.y = Math.PI;
        rack.add(fin);
      }

      enableShadows(rack, true, true);
      group.add(rack);
    }
  }

  return group;
}

/**
 * 4. Barrel-vaulted coffered ceiling with curved structural ribs, beveled coffers,
 * gilded ceiling trim, and glowing central bay dome luminaires.
 */
function buildVaultedCeiling(materials, layout) {
  const group = new THREE.Group();
  group.name = 'VaultedCeiling';

  const segX = 56;
  const segZ = 52;
  const len = layout.coachLength;
  const hw = layout.innerWallX + 0.02;

  // Parametric barrel-vault roof skin with clean per-bay UVs
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const z = -len / 2 + vz * len;
    for (let ix = 0; ix <= segX; ix++) {
      const ux = ix / segX;
      const x = -hw + ux * hw * 2;
      const y = getVaultY(x, layout);
      positions.push(x, y, z);
      // Map U cleanly across each coffer zone and V across each 2.4m bay pitch
      uvs.push(ux * 3.0, (z + layout.bayPitch * 0.5) / layout.bayPitch);
    }
  }

  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * (segX + 1) + ix;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const vaultGeo = new THREE.BufferGeometry();
  vaultGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  vaultGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  vaultGeo.setIndex(indices);
  vaultGeo.computeVertexNormals();

  const vaultMesh = new THREE.Mesh(vaultGeo, materials.ceilingPlaster);
  vaultMesh.receiveShadow = true;
  group.add(vaultMesh);

  // Curved extruded transverse structural mahogany ribs + gilt inner arch moldings with arc-following UVs
  const makeArchRibGeo = (innerOffset, outerOffset, thickness) => {
    const ribShape = new THREE.Shape();
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const x = -layout.innerWallX + (i / steps) * (layout.innerWallX * 2);
      const y = getVaultY(x, layout) - innerOffset;
      if (i === 0) ribShape.moveTo(x, y);
      else ribShape.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const x = -layout.innerWallX + (i / steps) * (layout.innerWallX * 2);
      const y = getVaultY(x, layout) + outerOffset;
      ribShape.lineTo(x, y);
    }
    ribShape.closePath();

    const geo = new THREE.ExtrudeGeometry(ribShape, {
      depth: thickness,
      curveSegments: 36,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 3
    });
    geo.translate(0, 0, -thickness / 2);
    return applyArchFollowUVs(geo, layout);
  };

  const mainRibGeo = makeArchRibGeo(0.068, 0.025, 0.13);
  const giltRibGeo = makeArchRibGeo(0.075, 0.04, 0.152);

  for (const rz of layout.pilasterZPositions) {
    const rib = new THREE.Mesh(mainRibGeo, materials.mahogany);
    rib.position.z = rz;
    enableShadows(rib, true, true);
    group.add(rib);

    const giltEdge = new THREE.Mesh(giltRibGeo, materials.giltTrim);
    giltEdge.position.z = rz;
    group.add(giltEdge);
  }

  // Longitudinal coffer purlins splitting the ceiling vault into central spine & unobstructed side coffers
  const purlinX = 0.56;
  for (const px of [-purlinX, purlinX]) {
    const py = getVaultY(px, layout) - 0.024;
    const purlinGeo = createProfileExtrusion(
      [
        [-0.036, -0.028],
        [0.036, -0.028],
        [0.044, 0.024],
        [-0.044, 0.024]
      ],
      len - 0.16,
      { bevel: true, bevelSize: 0.004, bevelThickness: 0.004, uvScale: 0.5 }
    );
    const purlin = new THREE.Mesh(purlinGeo, materials.mahoganyPanel);
    purlin.position.set(px, py, 0);
    const dx = 0.02;
    const slope = (getVaultY(px + dx, layout) - getVaultY(px - dx, layout)) / (dx * 2);
    purlin.rotation.z = Math.atan(slope);
    enableShadows(purlin, true, true);
    group.add(purlin);
  }

  // Ornate beveled side-coffer frames & centered Art-Deco gilt rosette medallions cleanly inside each side bay
  const sideMedallionGroupTemplate = (() => {
    const med = new THREE.Group();
    const ringGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.085, 0.0),
        new THREE.Vector2(0.145, 0.0),
        new THREE.Vector2(0.152, -0.009),
        new THREE.Vector2(0.132, -0.015),
        new THREE.Vector2(0.088, -0.012)
      ],
      36
    );
    med.add(new THREE.Mesh(ringGeo, materials.giltTrim));

    const hubGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.018),
        new THREE.Vector2(0.038, -0.014),
        new THREE.Vector2(0.046, -0.004),
        new THREE.Vector2(0.046, 0.0),
        new THREE.Vector2(0.0, 0.0)
      ],
      28
    );
    med.add(new THREE.Mesh(hubGeo, materials.giltTrim));

    // Radial Art-Deco sunburst rays strictly inside ring (r = 0.046 .. 0.125)
    const rayShape = new THREE.Shape();
    rayShape.moveTo(0, 0.044);
    rayShape.lineTo(0.014, 0.086);
    rayShape.lineTo(0, 0.128);
    rayShape.lineTo(-0.014, 0.086);
    rayShape.closePath();
    const rayGeo = new THREE.ExtrudeGeometry(rayShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 2
    });
    rayGeo.rotateX(Math.PI / 2);

    for (let k = 0; k < 12; k++) {
      const ray = new THREE.Mesh(rayGeo, materials.giltTrim);
      ray.rotation.y = (k / 12) * Math.PI * 2;
      ray.position.y = -0.003;
      med.add(ray);
    }
    return med;
  })();

  // Side coffer rectangular curved border trim cleanly between purlin (0.56) and cornice (1.35)
  const buildSideCofferFrame = (side) => {
    const xInner = side * 0.64;
    const xOuter = side * 1.28;
    const xMid = (xInner + xOuter) * 0.5;
    const zHalf = 0.96;
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const x = xInner + (xOuter - xInner) * (i / 8);
      pts.push(new THREE.Vector3(x, getVaultY(x, layout) - 0.008, -zHalf));
    }
    for (let i = 1; i <= 8; i++) {
      const z = -zHalf + (zHalf * 2) * (i / 8);
      pts.push(new THREE.Vector3(xOuter, getVaultY(xOuter, layout) - 0.008, z));
    }
    for (let i = 1; i <= 8; i++) {
      const x = xOuter + (xInner - xOuter) * (i / 8);
      pts.push(new THREE.Vector3(x, getVaultY(x, layout) - 0.008, zHalf));
    }
    for (let i = 1; i < 8; i++) {
      const z = zHalf - (zHalf * 2) * (i / 8);
      pts.push(new THREE.Vector3(xInner, getVaultY(xInner, layout) - 0.008, z));
    }
    const loop = new THREE.CatmullRomCurve3(pts, true);
    const frameMesh = new THREE.Mesh(new THREE.TubeGeometry(loop, 64, 0.011, 10, true), materials.mahoganyPanel);
    return { frameMesh, xMid };
  };

  for (const bz of layout.bayZPositions) {
    for (const side of [-1, 1]) {
      const { frameMesh, xMid } = buildSideCofferFrame(side);
      frameMesh.position.z = bz;
      group.add(frameMesh);

      const med = sideMedallionGroupTemplate.clone();
      const my = getVaultY(xMid, layout) - 0.004;
      const dx = 0.02;
      const slope = (getVaultY(xMid + dx, layout) - getVaultY(xMid - dx, layout)) / (dx * 2);
      med.position.set(xMid, my, bz);
      med.rotation.z = Math.atan(slope);
      group.add(med);
    }
  }

  // Ornate central ceiling medallions & glowing Belle Époque frosted glass dome fixtures at each bay
  const brassRingGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.16, 0.02),
      new THREE.Vector2(0.24, 0.015),
      new THREE.Vector2(0.26, -0.012),
      new THREE.Vector2(0.22, -0.032),
      new THREE.Vector2(0.175, -0.034),
      new THREE.Vector2(0.165, -0.018)
    ],
    40
  );

  const domeGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.175, -0.024),
      new THREE.Vector2(0.165, -0.068),
      new THREE.Vector2(0.125, -0.105),
      new THREE.Vector2(0.065, -0.126),
      new THREE.Vector2(0.0, -0.132)
    ],
    36
  );

  const finialDropGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, -0.172),
      new THREE.Vector2(0.012, -0.155),
      new THREE.Vector2(0.024, -0.136),
      new THREE.Vector2(0.032, -0.126),
      new THREE.Vector2(0.0, -0.122)
    ],
    24
  );

  for (const bz of layout.bayZPositions) {
    const fixture = new THREE.Group();
    fixture.position.set(0, layout.ceilingCenterY - 0.008, bz);

    fixture.add(new THREE.Mesh(brassRingGeo, materials.brass));
    fixture.add(new THREE.Mesh(domeGeo, materials.ceilingDomeGlow));
    fixture.add(new THREE.Mesh(finialDropGeo, materials.brass));

    group.add(fixture);
  }

  return group;
}

/**
 * 5. Fore & aft luxury bulkhead walls with arched paneled vestibule doors,
 * oval etched glass, brass handles, and inlaid wood arches.
 */
function buildBulkheads(materials, layout) {
  const group = new THREE.Group();
  group.name = 'Bulkheads';

  const hw = layout.outerWallX;
  const dw = layout.doorWidth / 2;
  const doorStraightH = 1.66;
  const doorTopY = layout.doorHeight;
  const doorArchRise = doorTopY - doorStraightH;

  // Bulkhead wall shape following the exact barrel-vault profile at the top with arched doorway cutout
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-hw, 0);
  wallShape.lineTo(-dw, 0);
  wallShape.lineTo(-dw, doorStraightH);
  for (let i = 1; i <= 28; i++) {
    const a = Math.PI - (i / 28) * Math.PI;
    wallShape.lineTo(Math.cos(a) * dw, doorStraightH + Math.sin(a) * doorArchRise);
  }
  wallShape.lineTo(dw, 0);
  wallShape.lineTo(hw, 0);
  wallShape.lineTo(hw, layout.corniceSpringY);
  for (let i = 0; i <= 40; i++) {
    const x = hw - (i / 40) * (hw * 2);
    wallShape.lineTo(x, getVaultY(Math.min(layout.innerWallX, Math.abs(x)), layout) + 0.04);
  }
  wallShape.lineTo(-hw, 0);

  const bulkheadGeo = new THREE.ExtrudeGeometry(wallShape, {
    depth: 0.14,
    curveSegments: 32,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 3
  });
  bulkheadGeo.translate(0, 0, -0.07);
  scaleGeometryUVs(bulkheadGeo, 0.72);

  // Arched doorway frame surround
  const surroundShape = new THREE.Shape();
  const fw = dw + 0.085;
  surroundShape.moveTo(-fw, 0);
  surroundShape.lineTo(-dw, 0);
  surroundShape.lineTo(-dw, doorStraightH);
  for (let i = 1; i <= 28; i++) {
    const a = Math.PI - (i / 28) * Math.PI;
    surroundShape.lineTo(Math.cos(a) * dw, doorStraightH + Math.sin(a) * doorArchRise);
  }
  surroundShape.lineTo(dw, 0);
  surroundShape.lineTo(fw, 0);
  surroundShape.lineTo(fw, doorStraightH);
  for (let i = 1; i <= 28; i++) {
    const a = (i / 28) * Math.PI;
    surroundShape.lineTo(Math.cos(a) * fw, doorStraightH + Math.sin(a) * (doorArchRise + 0.085));
  }
  surroundShape.closePath();

  const surroundGeo = new THREE.ExtrudeGeometry(surroundShape, {
    depth: 0.18,
    curveSegments: 32,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 3
  });
  surroundGeo.translate(0, 0, -0.09);
  scaleGeometryUVs(surroundGeo, 0.9);

  // Arched vestibule door leaf with oval etched glass cutout
  const doorLeafW = dw - 0.012;
  const doorShape = new THREE.Shape();
  doorShape.moveTo(-doorLeafW, 0.012);
  doorShape.lineTo(doorLeafW, 0.012);
  doorShape.lineTo(doorLeafW, doorStraightH);
  for (let i = 1; i <= 28; i++) {
    const a = (i / 28) * Math.PI;
    doorShape.lineTo(Math.cos(a) * doorLeafW, doorStraightH + Math.sin(a) * (doorArchRise - 0.012));
  }
  doorShape.closePath();

  const ovalRx = 0.21;
  const ovalRy = 0.36;
  const ovalCenterY = 1.44;
  const ovalHole = new THREE.Path();
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const ox = Math.cos(a) * ovalRx;
    const oy = ovalCenterY + Math.sin(a) * ovalRy;
    if (i === 0) ovalHole.moveTo(ox, oy);
    else ovalHole.lineTo(ox, oy);
  }
  doorShape.holes.push(ovalHole);

  const doorGeo = new THREE.ExtrudeGeometry(doorShape, {
    depth: 0.048,
    curveSegments: 32,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.007,
    bevelSegments: 3
  });
  doorGeo.translate(0, 0, -0.024);
  scaleGeometryUVs(doorGeo, 0.85);

  // Brass oval bezel around the etched door glass
  const bezelShape = new THREE.Shape();
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const ox = Math.cos(a) * (ovalRx + 0.026);
    const oy = ovalCenterY + Math.sin(a) * (ovalRy + 0.026);
    if (i === 0) bezelShape.moveTo(ox, oy);
    else bezelShape.lineTo(ox, oy);
  }
  const bezelHole = new THREE.Path();
  for (let i = 0; i <= 36; i++) {
    const a = -(i / 36) * Math.PI * 2;
    const ox = Math.cos(a) * (ovalRx - 0.004);
    const oy = ovalCenterY + Math.sin(a) * (ovalRy - 0.004);
    if (i === 0) bezelHole.moveTo(ox, oy);
    else bezelHole.lineTo(ox, oy);
  }
  bezelShape.holes.push(bezelHole);
  const bezelGeo = new THREE.ExtrudeGeometry(bezelShape, {
    depth: 0.062,
    curveSegments: 32,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 3
  });
  bezelGeo.translate(0, 0, -0.031);

  // Oval etched glass pane
  const ovalGlassShape = new THREE.Shape();
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const ox = Math.cos(a) * ovalRx;
    const oy = ovalCenterY + Math.sin(a) * ovalRy;
    if (i === 0) ovalGlassShape.moveTo(ox, oy);
    else ovalGlassShape.lineTo(ox, oy);
  }
  const ovalGlassGeo = new THREE.ShapeGeometry(ovalGlassShape, 32);
  // Normalize UVs for oval glass
  const gPos = ovalGlassGeo.attributes.position;
  const gUv = ovalGlassGeo.attributes.uv;
  for (let i = 0; i < gPos.count; i++) {
    gUv.setXY(i, (gPos.getX(i) + ovalRx) / (ovalRx * 2), (gPos.getY(i) - (ovalCenterY - ovalRy)) / (ovalRy * 2));
  }
  gUv.needsUpdate = true;

  // Lower door raised mahogany plaque
  const lowerDoorPanelShape = new THREE.Shape();
  lowerDoorPanelShape.moveTo(-0.26, 0.18);
  lowerDoorPanelShape.lineTo(0.26, 0.18);
  lowerDoorPanelShape.lineTo(0.26, 0.78);
  lowerDoorPanelShape.lineTo(-0.26, 0.78);
  lowerDoorPanelShape.closePath();
  const lowerDoorPanelGeo = new THREE.ExtrudeGeometry(lowerDoorPanelShape, {
    depth: 0.064,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.012,
    bevelSegments: 4
  });
  lowerDoorPanelGeo.translate(0, 0, -0.032);
  scaleGeometryUVs(lowerDoorPanelGeo, 1.0);

  // Flanking bulkhead marquetry panels (left & right of the vestibule door) with clean planar UVs
  const flankW = 0.62;
  const flankH = 0.86;
  const flankPanelShape = new THREE.Shape();
  flankPanelShape.moveTo(-flankW / 2, -flankH / 2);
  flankPanelShape.lineTo(flankW / 2, -flankH / 2);
  flankPanelShape.lineTo(flankW / 2, flankH / 2);
  flankPanelShape.lineTo(-flankW / 2, flankH / 2);
  flankPanelShape.closePath();
  const flankPanelGeo = new THREE.ExtrudeGeometry(flankPanelShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.014,
    bevelSegments: 4
  });
  applyPlanarPanelUVs(flankPanelGeo, flankW, flankH, 0.65, 0.18, 0.18);

  // Crisp beveled gilt mitered picture frame for bulkhead marquetry panels
  const giltFrameShape = new THREE.Shape();
  const fwOuter = flankW / 2 + 0.032;
  const fhOuter = flankH / 2 + 0.032;
  giltFrameShape.moveTo(-fwOuter, -fhOuter);
  giltFrameShape.lineTo(fwOuter, -fhOuter);
  giltFrameShape.lineTo(fwOuter, fhOuter);
  giltFrameShape.lineTo(-fwOuter, fhOuter);
  giltFrameShape.closePath();
  const giltFrameHole = new THREE.Path();
  const fwInner = flankW / 2 + 0.006;
  const fhInner = flankH / 2 + 0.006;
  giltFrameHole.moveTo(-fwInner, -fhInner);
  giltFrameHole.lineTo(fwInner, -fhInner);
  giltFrameHole.lineTo(fwInner, fhInner);
  giltFrameHole.lineTo(-fwInner, fhInner);
  giltFrameHole.closePath();
  giltFrameShape.holes.push(giltFrameHole);

  const giltFrameGeo = new THREE.ExtrudeGeometry(giltFrameShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 3
  });

  // Lower bulkhead wainscot panel with its own clean planar UVs
  const lowFlankW = 0.56;
  const lowFlankH = 0.48;
  const lowFlankShape = new THREE.Shape();
  lowFlankShape.moveTo(-lowFlankW / 2, -lowFlankH / 2);
  lowFlankShape.lineTo(lowFlankW / 2, -lowFlankH / 2);
  lowFlankShape.lineTo(lowFlankW / 2, lowFlankH / 2);
  lowFlankShape.lineTo(-lowFlankW / 2, lowFlankH / 2);
  lowFlankShape.closePath();
  const lowFlankGeo = new THREE.ExtrudeGeometry(lowFlankShape, {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.012,
    bevelSegments: 4
  });
  applyPlanarPanelUVs(lowFlankGeo, lowFlankW, lowFlankH, 0.58, 0.2, 0.22);

  // Brass door lever handle & escutcheon
  const escutcheonGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.022, -0.09);
      s.lineTo(0.022, -0.09);
      s.lineTo(0.022, 0.09);
      s.lineTo(-0.022, 0.09);
      s.closePath();
      return s;
    })(),
    { depth: 0.01, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3 }
  );
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0.025),
    new THREE.Vector3(0, 0, 0.068),
    new THREE.Vector3(-0.09, 0, 0.072),
    new THREE.Vector3(-0.115, -0.006, 0.062)
  ]);
  const handleGeo = new THREE.TubeGeometry(handleCurve, 20, 0.009, 14, false);

  let foreDoorPivot = null;

  for (const end of [
    { z: layout.frontBulkheadZ, dir: 1 },
    { z: layout.backBulkheadZ, dir: -1 }
  ]) {
    const bh = new THREE.Group();
    bh.position.set(0, 0, end.z);
    if (end.dir === -1) bh.rotation.y = Math.PI;

    const wall = new THREE.Mesh(bulkheadGeo, materials.mahogany);
    enableShadows(wall, true, true);
    bh.add(wall);

    const surround = new THREE.Mesh(surroundGeo, materials.mahoganyPanel);
    enableShadows(surround, true, true);
    bh.add(surround);

    // Door assembly recessed slightly inside bulkhead, wrapped in hinge pivot on fore bulkhead
    const hingeX = -(dw - 0.012);
    const doorPivot = new THREE.Group();
    doorPivot.name = end.dir === 1 ? 'ForeVestibuleDoorPivot' : 'AftVestibuleDoorPivot';
    doorPivot.position.set(hingeX, 0, -0.015);

    const door = new THREE.Group();
    door.position.set(-hingeX, 0, 0);
    door.add(new THREE.Mesh(doorGeo, materials.mahogany));
    door.add(new THREE.Mesh(lowerDoorPanelGeo, materials.mahoganyPanel));
    door.add(new THREE.Mesh(bezelGeo, materials.brass));
    door.add(new THREE.Mesh(ovalGlassGeo, materials.etchedGlass));

    // Brass handle on interior side of door
    const esc = new THREE.Mesh(escutcheonGeo, materials.brass);
    esc.position.set(0.32, 0.98, 0.022);
    door.add(esc);

    const hdl = new THREE.Mesh(handleGeo, materials.brass);
    hdl.position.set(0.32, 1.0, 0.01);
    door.add(hdl);

    enableShadows(door, true, true);
    doorPivot.add(door);
    bh.add(doorPivot);
    if (end.dir === 1) {
      foreDoorPivot = doorPivot;
    }

    // Flanking upper and lower decorative wainscoting plaques on left & right of door
    for (const fx of [-0.94, 0.94]) {
      const upperPlaque = new THREE.Mesh(flankPanelGeo, materials.mahoganyPanel);
      upperPlaque.position.set(fx, 1.42, 0.065);
      enableShadows(upperPlaque, true, true);
      bh.add(upperPlaque);

      // Crisp mitered gilt frame around upper marquetry plaque
      const giltFrame = new THREE.Mesh(giltFrameGeo, materials.giltTrim);
      giltFrame.position.set(fx, 1.42, 0.078);
      bh.add(giltFrame);

      // Lower wainscot plaque
      const lowerPlaque = new THREE.Mesh(lowFlankGeo, materials.mahoganyPanel);
      lowerPlaque.position.set(fx, 0.44, 0.065);
      enableShadows(lowerPlaque, true, true);
      bh.add(lowerPlaque);
    }

    // Warm dim amber-lit vestibule alcove behind oval etched glass door
    const alcoveShape = new THREE.Shape();
    alcoveShape.moveTo(-dw - 0.22, 0);
    alcoveShape.lineTo(dw + 0.22, 0);
    alcoveShape.lineTo(dw + 0.22, doorTopY + 0.18);
    alcoveShape.lineTo(-dw - 0.22, doorTopY + 0.18);
    alcoveShape.closePath();
    const vestBack = new THREE.Mesh(
      new THREE.ExtrudeGeometry(alcoveShape, { depth: 0.06, bevelEnabled: false }),
      materials.mahoganyPanel
    );
    vestBack.position.set(0, 0, -0.52);
    bh.add(vestBack);

    // Glowing amber vestibule lantern sconce visible softly through oval etched door glass
    const vestLanternGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.06),
        new THREE.Vector2(0.055, -0.045),
        new THREE.Vector2(0.072, 0.0),
        new THREE.Vector2(0.055, 0.045),
        new THREE.Vector2(0.0, 0.06)
      ],
      24
    );
    const vestLantern = new THREE.Mesh(vestLanternGeo, materials.sconceGlowShade);
    vestLantern.position.set(0, 1.58, -0.42);
    bh.add(vestLantern);

    group.add(bh);
  }

  group.userData.foreDoorPivot = foreDoorPivot;
  return group;
}

/**
 * Builds the complete architectural shell of the Classic Luxury Dining Car.
 */
export function buildCoachShell(materials, layout = COACH_LAYOUT) {
  const coachGroup = new THREE.Group();
  coachGroup.name = 'CoachShell';

  coachGroup.add(buildFloorAndRunner(materials, layout));

  const sideWalls = new THREE.Group();
  sideWalls.name = 'SideWalls';
  for (const side of [-1, 1]) {
    for (const bz of layout.bayZPositions) {
      sideWalls.add(buildBayWallModule(materials, layout, bz, side));
    }
  }
  coachGroup.add(sideWalls);

  const interiorDetailGroup = new THREE.Group();
  interiorDetailGroup.name = 'InteriorHighPolyDetails';
  interiorDetailGroup.add(buildPilastersAndSconces(materials, layout));
  interiorDetailGroup.add(buildLongitudinalMoldingsAndRacks(materials, layout));
  interiorDetailGroup.add(buildVaultedCeiling(materials, layout));
  coachGroup.add(interiorDetailGroup);

  const bulkheads = buildBulkheads(materials, layout);
  coachGroup.add(bulkheads);
  coachGroup.userData.foreDoorPivot = bulkheads.userData.foreDoorPivot;
  coachGroup.userData.interiorDetailGroup = interiorDetailGroup;

  return coachGroup;
}
