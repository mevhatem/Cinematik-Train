import * as THREE from 'three';
import { COACH_LAYOUT } from './VagonGovde.js';

function makeCanvasTexture(size, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createTravelLabelTexture(city, bgHex, accentHex) {
  return makeCanvasTexture(512, (ctx, s) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 22;
    ctx.strokeRect(26, 26, s - 52, s - 52);
    ctx.lineWidth = 6;
    ctx.strokeRect(52, 52, s - 104, s - 104);

    ctx.fillStyle = accentHex;
    ctx.textAlign = 'center';
    ctx.font = 'bold 42px Georgia, serif';
    ctx.fillText('ORIENT-EXPRESS', s / 2, 138);

    ctx.fillStyle = '#20140d';
    ctx.font = 'bold 88px Georgia, serif';
    ctx.fillText(city, s / 2, 286);

    ctx.fillStyle = accentHex;
    ctx.font = 'italic 34px Georgia, serif';
    ctx.fillText('WAGONS-LITS · 1928', s / 2, 390);
  });
}

function createPlaidBlanketTexture() {
  return makeCanvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#6c1f24';
    ctx.fillRect(0, 0, s, s);
    const step = 64;
    ctx.fillStyle = 'rgba(22, 46, 36, 0.58)';
    for (let i = 0; i < s; i += step * 2) {
      ctx.fillRect(i, 0, step, s);
      ctx.fillRect(0, i, s, step);
    }
    ctx.fillStyle = 'rgba(218, 174, 96, 0.72)';
    for (let i = 12; i < s; i += step) {
      ctx.fillRect(i, 0, 6, s);
      ctx.fillRect(0, i, s, 6);
    }
  });
}

function createOilPaintingTexture(theme) {
  return makeCanvasTexture(512, (ctx, s) => {
    const grad = ctx.createLinearGradient(0, 0, 0, s);
    if (theme === 'alpine') {
      grad.addColorStop(0, '#2a224d');
      grad.addColorStop(0.45, '#b85b4c');
      grad.addColorStop(0.75, '#f2a45c');
      grad.addColorStop(1, '#3b241a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Sun & glowing sky
      ctx.fillStyle = '#ffe5a3';
      ctx.beginPath();
      ctx.arc(s * 0.38, s * 0.48, 44, 0, Math.PI * 2);
      ctx.fill();

      // Mountain silhouettes
      ctx.fillStyle = '#4f2b3a';
      ctx.beginPath();
      ctx.moveTo(0, s * 0.68);
      ctx.lineTo(s * 0.25, s * 0.42);
      ctx.lineTo(s * 0.55, s * 0.62);
      ctx.lineTo(s * 0.82, s * 0.36);
      ctx.lineTo(s, s * 0.58);
      ctx.lineTo(s, s);
      ctx.lineTo(0, s);
      ctx.fill();

      // Stone viaduct arch silhouette
      ctx.fillStyle = '#241412';
      ctx.fillRect(0, s * 0.68, s, 26);
      for (let x = 28; x < s; x += 96) {
        ctx.fillRect(x, s * 0.68, 28, s * 0.32);
      }
    } else if (theme === 'bosphorus') {
      grad.addColorStop(0, '#1e2749');
      grad.addColorStop(0.5, '#9d4c66');
      grad.addColorStop(0.78, '#f0a868');
      grad.addColorStop(1, '#1c2a3a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      ctx.fillStyle = '#ffd996';
      ctx.beginPath();
      ctx.arc(s * 0.65, s * 0.52, 38, 0, Math.PI * 2);
      ctx.fill();

      // Distant dome & minaret silhouette
      ctx.fillStyle = '#261824';
      ctx.beginPath();
      ctx.arc(s * 0.36, s * 0.64, 58, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(s * 0.24, s * 0.44, 14, 110);
      ctx.fillRect(s * 0.48, s * 0.42, 14, 120);

      // Shimmering water reflection
      ctx.fillStyle = '#28344c';
      ctx.fillRect(0, s * 0.68, s, s * 0.32);
      ctx.fillStyle = 'rgba(255, 206, 130, 0.55)';
      for (let y = s * 0.70; y < s; y += 14) {
        ctx.fillRect(s * 0.56 - (y - s * 0.68) * 0.3, y, 92, 5);
      }
    } else if (theme === 'poster') {
      grad.addColorStop(0, '#18243d');
      grad.addColorStop(0.6, '#2e4466');
      grad.addColorStop(1, '#121826');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      ctx.strokeStyle = '#e0b35e';
      ctx.lineWidth = 14;
      ctx.strokeRect(24, 24, s - 48, s - 48);

      ctx.fillStyle = '#f2b866';
      ctx.beginPath();
      ctx.arc(s * 0.5, s * 0.42, 110, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#182032';
      ctx.fillRect(s * 0.14, s * 0.50, s * 0.72, 68);
      ctx.fillStyle = '#f6e4bc';
      ctx.textAlign = 'center';
      ctx.font = 'bold 40px Georgia, serif';
      ctx.fillText('ORIENT-EXPRESS', s / 2, 112);
      ctx.font = 'bold 34px Georgia, serif';
      ctx.fillText('PARIS · CONSTANTINOPLE', s / 2, s - 74);
    } else {
      grad.addColorStop(0, '#221c3e');
      grad.addColorStop(0.45, '#864258');
      grad.addColorStop(0.75, '#e89860');
      grad.addColorStop(1, '#20321c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      ctx.fillStyle = '#382230';
      ctx.beginPath();
      ctx.moveTo(0, s * 0.68);
      ctx.lineTo(s * 0.32, s * 0.38);
      ctx.lineTo(s * 0.66, s * 0.58);
      ctx.lineTo(s, s * 0.40);
      ctx.lineTo(s, s);
      ctx.lineTo(0, s);
      ctx.fill();

      ctx.fillStyle = '#253d22';
      ctx.fillRect(0, s * 0.72, s, s * 0.28);
    }
  });
}

function createClockDialTexture() {
  return makeCanvasTexture(512, (ctx, s) => {
    const cx = s / 2;
    const cy = s / 2;
    ctx.fillStyle = '#f6ecd6';
    ctx.fillRect(0, 0, s, s);

    ctx.strokeStyle = '#2b1b12';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, 224, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 168, 0, Math.PI * 2);
    ctx.stroke();

    const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    ctx.fillStyle = '#24160e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px Georgia, serif';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.fillText(numerals[i], cx + Math.cos(a) * 194, cy + Math.sin(a) * 194);
    }

    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillStyle = '#5a3a22';
    ctx.fillText('WAGONS-LITS', cx, cy - 68);
    ctx.font = 'italic 18px Georgia, serif';
    ctx.fillText('PARIS', cx, cy + 74);
  });
}

function createMenuTexture() {
  return makeCanvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#f7ebd4';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#c59642';
    ctx.lineWidth = 14;
    ctx.strokeRect(22, 22, s - 44, s - 44);
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 42, s - 84, s - 84);

    ctx.fillStyle = '#7b252a';
    ctx.textAlign = 'center';
    ctx.font = 'bold 46px Georgia, serif';
    ctx.fillText('MENU DU JOUR', s / 2, 128);

    ctx.fillStyle = '#2b1b12';
    ctx.font = 'italic 28px Georgia, serif';
    ctx.fillText('Consommé Royale', s / 2, 215);
    ctx.fillText('Sole Meunière', s / 2, 275);
    ctx.fillText('Filet Rossini', s / 2, 335);
    ctx.fillText('Crème Brûlée', s / 2, 395);

    ctx.fillStyle = '#b48236';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText('1928 · ORIENT EXPRESS', s / 2, 456);
  });
}

function createNewspaperTexture() {
  return makeCanvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#e8dcc2';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#1e1915';
    ctx.textAlign = 'center';
    ctx.font = 'bold 54px Georgia, serif';
    ctx.fillText('LE MATIN', s / 2, 82);
    ctx.fillRect(36, 102, s - 72, 6);
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText('EXPRESS D’ORIENT · EDITION DU SOIR', s / 2, 140);
    ctx.fillStyle = '#3b332c';
    for (let col = 0; col < 3; col++) {
      const x = 44 + col * 148;
      for (let y = 178; y < 468; y += 22) {
        ctx.fillRect(x, y, 126, 8);
      }
    }
  });
}

function buildVintageSuitcase(materials, leatherMat, labelTex) {
  const g = new THREE.Group();
  const bodyGeo = new THREE.BoxGeometry(0.22, 0.17, 0.44);
  const body = new THREE.Mesh(bodyGeo, leatherMat);
  body.position.y = 0.085;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Leather straps & brass buckles
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x26140c, roughness: 0.72 });
  for (const sz of [-0.13, 0.13]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.232, 0.18, 0.028), strapMat);
    strap.position.set(0, 0.085, sz);
    g.add(strap);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.036, 0.034), materials.brass);
    buckle.position.set(0.114, 0.095, sz);
    g.add(buckle);
  }

  // Brass corner caps
  for (const sx of [-0.105, 0.105]) {
    for (const sy of [0.012, 0.158]) {
      for (const sz of [-0.212, 0.212]) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.028), materials.brass);
        cap.position.set(sx, sy, sz);
        g.add(cap);
      }
    }
  }

  // Leather handle on aisle-facing edge
  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.042, 0.008, 8, 16, Math.PI),
    strapMat
  );
  handle.rotation.z = -Math.PI / 2;
  handle.rotation.y = Math.PI / 2;
  handle.position.set(0.112, 0.085, 0);
  g.add(handle);

  // Vintage travel sticker label on top
  const labelMat = new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.65 });
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.085), labelMat);
  label.rotation.x = -Math.PI / 2;
  label.rotation.z = 0.18;
  label.position.set(-0.02, 0.172, 0.02);
  g.add(label);

  return g;
}

function buildHatbox(materials, labelTex) {
  const g = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({ color: 0xe6d6b8, roughness: 0.62 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x6f1e26, roughness: 0.68 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.135, 24), boxMat);
  body.position.y = 0.068;
  body.castShadow = true;
  g.add(body);

  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.122, 0.122, 0.032, 24), rimMat);
  lid.position.y = 0.128;
  lid.castShadow = true;
  g.add(lid);

  const tag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.085, 0.065),
    new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.65 })
  );
  tag.rotation.x = -Math.PI / 2;
  tag.position.set(0, 0.146, 0);
  g.add(tag);
  return g;
}

function buildFoldedBlanket(plaidMat) {
  const g = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const fold = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.044, 0.34), plaidMat);
    fold.position.set(0, 0.022 + i * 0.045, i * 0.008);
    fold.castShadow = true;
    fold.receiveShadow = true;
    g.add(fold);
  }
  return g;
}

function buildSeatedPassenger({ coatColor, hatType, hatColor, skinColor = 0xe4bca0, pose = 'read', newsTex = null }) {
  const p = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.78, metalness: 0.04 });
  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x222026, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.65 });
  const hatMat = new THREE.MeshStandardMaterial({ color: hatColor, roughness: 0.75 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x18110e, roughness: 0.55 });

  // Seated hips & thighs on cushion (top ~0.43m)
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.12, 0.24), trouserMat);
  hips.position.set(0, 0.46, 0.02);
  hips.castShadow = true;
  p.add(hips);

  for (const sx of [-0.085, 0.085]) {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.22, 6, 10), trouserMat);
    thigh.rotation.x = Math.PI / 2;
    thigh.position.set(sx, 0.46, 0.16);
    p.add(thigh);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.28, 6, 10), trouserMat);
    shin.position.set(sx, 0.24, 0.27);
    p.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.055, 0.14), shoeMat);
    shoe.position.set(sx, 0.04, 0.31);
    p.add(shoe);
  }

  // Tailored torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.165, 0.48, 12), coatMat);
  torso.scale.set(1.18, 1.0, 0.76);
  torso.position.set(0, 0.74, -0.02);
  torso.rotation.x = -0.10;
  torso.castShadow = true;
  p.add(torso);

  // Shoulders & upper arms
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.24, 6, 10), coatMat);
    arm.position.set(sx * 0.19, 0.78, 0.06);
    arm.rotation.x = 0.65;
    arm.rotation.z = sx * -0.12;
    arm.castShadow = true;
    p.add(arm);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.20, 6, 10), coatMat);
    forearm.position.set(sx * 0.14, 0.74, 0.24);
    forearm.rotation.x = 1.38;
    p.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), skinMat);
    hand.position.set(sx * 0.10, 0.77, 0.34);
    p.add(hand);
  }

  // Head pivot for gentle breathing / window gaze
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.04, -0.02);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.09, 10), skinMat);
  neck.position.y = 0.02;
  headPivot.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.098, 14, 12), skinMat);
  head.scale.set(0.92, 1.08, 0.96);
  head.position.y = 0.12;
  head.castShadow = true;
  headPivot.add(head);

  if (hatType === 'fedora') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.014, 18), hatMat);
    brim.position.set(0, 0.19, 0.01);
    brim.rotation.x = -0.06;
    headPivot.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.102, 0.095, 16), hatMat);
    crown.position.set(0, 0.235, 0);
    headPivot.add(crown);
  } else if (hatType === 'cloche') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.108, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hatMat);
    dome.position.set(0, 0.145, 0);
    headPivot.add(dome);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.014, 8, 20), hatMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 0.135, 0);
    headPivot.add(rim);
  }

  if (pose === 'gaze') {
    headPivot.rotation.y = -0.55; // Looking out starboard sunset window
    headPivot.rotation.x = -0.05;
  } else if (pose === 'read') {
    headPivot.rotation.x = 0.24;
    if (newsTex) {
      const newsMat = new THREE.MeshStandardMaterial({ map: newsTex, roughness: 0.85, side: THREE.DoubleSide });
      const paperL = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.24), newsMat);
      paperL.position.set(-0.08, 0.86, 0.36);
      paperL.rotation.set(-0.42, 0.22, 0);
      p.add(paperL);

      const paperR = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.24), newsMat);
      paperR.position.set(0.08, 0.86, 0.36);
      paperR.rotation.set(-0.42, -0.22, 0);
      p.add(paperR);
    }
  } else {
    headPivot.rotation.y = 0.14;
  }

  p.add(headPivot);
  return { group: p, headPivot, baseHeadRotX: headPivot.rotation.x, baseHeadRotY: headPivot.rotation.y };
}

/**
 * Builds the Living Luxury Dining Car Interior props, animated clock, 1920s passengers,
 * batched tabletop details, and [E]-interactive table lamps + fore vestibule door.
 */
export function buildLivingInteriorDetails(
  materials,
  layout = COACH_LAYOUT,
  { tableLamps = [], foreDoorPivot = null } = {}
) {
  const group = new THREE.Group();
  group.name = 'LivingInteriorDetails';

  // --- A) Luggage Rack Vintage Props (y = 2.055m on rack slats, |X| = 1.28m, strictly under ceiling ribs) ---
  const cognacLeather = new THREE.MeshStandardMaterial({ color: 0x7c3c1b, roughness: 0.56, metalness: 0.08 });
  const oxbloodLeather = new THREE.MeshStandardMaterial({ color: 0x5c1d22, roughness: 0.54, metalness: 0.08 });
  const espressoLeather = new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.60, metalness: 0.06 });
  const plaidMat = new THREE.MeshStandardMaterial({ map: createPlaidBlanketTexture(), roughness: 0.88 });

  const texParis = createTravelLabelTexture('PARIS', '#f4e3c0', '#8d2a24');
  const texVienna = createTravelLabelTexture('VIENNA', '#e8ecd8', '#29483b');
  const texIstanbul = createTravelLabelTexture('ISTANBUL', '#f6dfc6', '#9a541a');

  const rackSurfaceY = layout.luggageRackY + 0.036;
  const rackSpots = [
    { side: -1, bayZ: -4.8, dz: -0.18, type: 'suitcase', mat: cognacLeather, tex: texParis, rot: 0.05 },
    { side: -1, bayZ: -4.8, dz: 0.28, type: 'hatbox', tex: texParis, rot: 0.3 },
    { side: 1, bayZ: -4.8, dz: 0.0, type: 'blanket', rot: -0.06 },
    { side: -1, bayZ: -2.4, dz: 0.1, type: 'suitcase', mat: oxbloodLeather, tex: texVienna, rot: -0.04 },
    { side: 1, bayZ: -2.4, dz: -0.15, type: 'suitcase', mat: espressoLeather, tex: texIstanbul, rot: 0.04 },
    { side: 1, bayZ: -2.4, dz: 0.28, type: 'blanket', rot: 0.1 },
    { side: -1, bayZ: 0.0, dz: 0.18, type: 'hatbox', tex: texVienna, rot: -0.2 },
    { side: 1, bayZ: 2.4, dz: -0.1, type: 'suitcase', mat: cognacLeather, tex: texIstanbul, rot: -0.05 },
    { side: -1, bayZ: 4.8, dz: 0.12, type: 'suitcase', mat: oxbloodLeather, tex: texParis, rot: 0.03 },
    { side: 1, bayZ: 4.8, dz: -0.12, type: 'hatbox', tex: texIstanbul, rot: 0.4 }
  ];

  for (const sp of rackSpots) {
    let prop;
    if (sp.type === 'suitcase') prop = buildVintageSuitcase(materials, sp.mat, sp.tex);
    else if (sp.type === 'hatbox') prop = buildHatbox(materials, sp.tex);
    else prop = buildFoldedBlanket(plaidMat);

    prop.position.set(sp.side * 1.28, rackSurfaceY, sp.bayZ + sp.dz);
    prop.rotation.y = (sp.side > 0 ? Math.PI : 0) + sp.rot;
    group.add(prop);
  }

  // --- B) Bulkhead Framed Oil Paintings & Live Railway Clock ---
  const paintings = [
    { z: layout.frontBulkheadZ + 0.095, x: -0.94, rotY: 0, theme: 'alpine' },
    { z: layout.frontBulkheadZ + 0.095, x: 0.94, rotY: 0, theme: 'bosphorus' },
    { z: layout.backBulkheadZ - 0.095, x: -0.94, rotY: Math.PI, theme: 'poster' },
    { z: layout.backBulkheadZ - 0.095, x: 0.94, rotY: Math.PI, theme: 'dolomites' }
  ];

  const artFrameGeo = new THREE.BoxGeometry(0.56, 0.78, 0.018);
  const artCanvasGeo = new THREE.PlaneGeometry(0.49, 0.71);
  for (const art of paintings) {
    const frameGroup = new THREE.Group();
    frameGroup.position.set(art.x, 1.42, art.z);
    frameGroup.rotation.y = art.rotY;

    const frame = new THREE.Mesh(artFrameGeo, materials.mahogany);
    frame.castShadow = true;
    frameGroup.add(frame);

    const canvasMesh = new THREE.Mesh(
      artCanvasGeo,
      new THREE.MeshStandardMaterial({ map: createOilPaintingTexture(art.theme), roughness: 0.52 })
    );
    canvasMesh.position.z = 0.011;
    frameGroup.add(canvasMesh);
    group.add(frameGroup);
  }

  // Turned Brass & Ivory-Enamel Railway Clock above Fore Bulkhead Door (Z = -6.41, Y = 2.34)
  const clockGroup = new THREE.Group();
  clockGroup.name = 'RailwayWallClock';
  clockGroup.position.set(0, 2.34, layout.frontBulkheadZ + 0.095);

  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 12, 36), materials.brass);
  bezel.castShadow = true;
  clockGroup.add(bezel);

  const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 32), materials.mahogany);
  casing.rotation.x = Math.PI / 2;
  casing.position.z = -0.02;
  clockGroup.add(casing);

  const dial = new THREE.Mesh(
    new THREE.CircleGeometry(0.135, 32),
    new THREE.MeshStandardMaterial({ map: createClockDialTexture(), roughness: 0.42 })
  );
  dial.position.z = 0.004;
  clockGroup.add(dial);

  const hourHandPivot = new THREE.Group();
  hourHandPivot.position.z = 0.011;
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.068, 0.004), materials.brass);
  hourHand.position.y = 0.028;
  hourHandPivot.add(hourHand);
  clockGroup.add(hourHandPivot);

  const minuteHandPivot = new THREE.Group();
  minuteHandPivot.position.z = 0.014;
  const minuteHand = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.098, 0.004), materials.brass);
  minuteHand.position.y = 0.042;
  minuteHandPivot.add(minuteHand);
  clockGroup.add(minuteHandPivot);

  const clockCap = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), materials.brass);
  clockCap.position.z = 0.017;
  clockGroup.add(clockCap);
  group.add(clockGroup);

  // --- C) Tabletop Storytelling Micro-Details (InstancedMesh batched) ---
  const tableOffsetX = 0.96;
  const tableTopY = layout.tableHeightY + 0.005;
  const dummy = new THREE.Object3D();

  // Folded A-frame MENU DU JOUR card (2 angled panels merged)
  const menuTex = createMenuTexture();
  const menuMat = new THREE.MeshStandardMaterial({ map: menuTex, roughness: 0.55, side: THREE.DoubleSide });
  const m1 = new THREE.PlaneGeometry(0.078, 0.115);
  m1.rotateX(-0.22);
  m1.translate(0, 0.056, 0.016);
  const m2 = new THREE.PlaneGeometry(0.078, 0.115);
  m2.rotateY(Math.PI);
  m2.rotateX(0.22);
  m2.translate(0, 0.056, -0.016);
  // Build clean 4-tri A-frame menu geo
  const menuGeo = new THREE.BufferGeometry();
  const mPos = new Float32Array([
    -0.039, 0.0, 0.026,  0.039, 0.0, 0.026,   0.039, 0.112, 0.0,
    -0.039, 0.0, 0.026,  0.039, 0.112, 0.0, -0.039, 0.112, 0.0,
     0.039, 0.0, -0.026, -0.039, 0.0, -0.026, -0.039, 0.112, 0.0,
     0.039, 0.0, -0.026, -0.039, 0.112, 0.0,  0.039, 0.112, 0.0
  ]);
  const mUv = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1
  ]);
  menuGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  menuGeo.setAttribute('uv', new THREE.BufferAttribute(mUv, 2));
  menuGeo.computeVertexNormals();
  m1.dispose();
  m2.dispose();

  // Emerald-glass vintage wine bottle + gold foil neck
  const bottleGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.034, 0.0),
      new THREE.Vector2(0.035, 0.14),
      new THREE.Vector2(0.014, 0.19),
      new THREE.Vector2(0.013, 0.255),
      new THREE.Vector2(0.016, 0.26),
      new THREE.Vector2(0.0, 0.26)
    ],
    20
  );
  const bottleMat = new THREE.MeshPhysicalMaterial({
    color: 0x164224,
    roughness: 0.14,
    metalness: 0.05,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1
  });
  const labelWrapGeo = new THREE.CylinderGeometry(0.0358, 0.0358, 0.068, 16, 1, true, -1.1, 2.2);
  labelWrapGeo.translate(0, 0.088, 0);
  const labelWrapMat = new THREE.MeshStandardMaterial({ color: 0xf4e4c2, roughness: 0.65 });

  // Silver salt & pepper shakers
  const shakerGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.014, 0.0),
      new THREE.Vector2(0.016, 0.015),
      new THREE.Vector2(0.012, 0.048),
      new THREE.Vector2(0.014, 0.056),
      new THREE.Vector2(0.008, 0.065),
      new THREE.Vector2(0.0, 0.067)
    ],
    14
  );
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xe6e8ed, roughness: 0.22, metalness: 0.92 });

  // Porcelain teacup & saucer
  const cupGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.032, 0.003),
      new THREE.Vector2(0.055, 0.011),
      new THREE.Vector2(0.022, 0.010),
      new THREE.Vector2(0.026, 0.025),
      new THREE.Vector2(0.036, 0.058),
      new THREE.Vector2(0.033, 0.058),
      new THREE.Vector2(0.023, 0.016),
      new THREE.Vector2(0.0, 0.015)
    ],
    18
  );
  const porcelainMat = new THREE.MeshStandardMaterial({ color: 0xfaf5ea, roughness: 0.22, metalness: 0.04 });

  const menuMatrices = [];
  const bottleMatrices = [];
  const shakerMatrices = [];
  const cupMatrices = [];

  for (const side of [-1, 1]) {
    for (let bi = 0; bi < layout.bayZPositions.length; bi++) {
      const bz = layout.bayZPositions[bi];
      const baseRot = side === 1 ? Math.PI : 0;
      const cx = side * tableOffsetX;
      const sign = side === 1 ? -1 : 1;

      // Menu card placed near window-center edge
      dummy.position.set(cx - sign * 0.05, tableTopY, bz - sign * 0.01);
      dummy.rotation.set(0, baseRot + 0.55, 0);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      menuMatrices.push(dummy.matrix.clone());

      // Silver salt & pepper pair
      for (const [sx, sz] of [
        [-0.15, 0.02],
        [-0.19, -0.02]
      ]) {
        dummy.position.set(cx + sign * sx, tableTopY, bz + sign * sz);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        shakerMatrices.push(dummy.matrix.clone());
      }

      // Vintage wine bottle on 8 tables
      if ((bi + (side > 0 ? 1 : 0)) % 5 !== 4) {
        dummy.position.set(cx + sign * -0.19, tableTopY, bz + sign * 0.16);
        dummy.rotation.set(0, baseRot - 0.3, 0);
        dummy.updateMatrix();
        bottleMatrices.push(dummy.matrix.clone());
      }

      // Porcelain teacup & saucer on select tables
      if (bi === 0 || bi === 2 || bi === 4) {
        dummy.position.set(cx + sign * -0.02, tableTopY, bz + sign * 0.28);
        dummy.rotation.set(0, baseRot + 0.2, 0);
        dummy.updateMatrix();
        cupMatrices.push(dummy.matrix.clone());
      }
    }
  }

  const addInstanced = (geo, mat, mats, shadow = true) => {
    if (!mats.length) return;
    const inst = new THREE.InstancedMesh(geo, mat, mats.length);
    inst.castShadow = shadow;
    inst.receiveShadow = true;
    for (let i = 0; i < mats.length; i++) inst.setMatrixAt(i, mats[i]);
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  };

  addInstanced(menuGeo, menuMat, menuMatrices, true);
  addInstanced(bottleGeo, bottleMat, bottleMatrices, true);
  addInstanced(labelWrapGeo, labelWrapMat, bottleMatrices, false);
  addInstanced(shakerGeo, silverMat, shakerMatrices, true);
  addInstanced(cupGeo, porcelainMat, cupMatrices, true);

  // --- D) 3 Stylized 1920s Background Passengers (seated on front/rear bays, keeping center bay & aisle clear!) ---
  const newsTex = createNewspaperTexture();
  const passengers = [];

  const p1 = buildSeatedPassenger({
    coatColor: 0x2d323e,
    hatType: 'fedora',
    hatColor: 0x382820,
    pose: 'read',
    newsTex
  });
  p1.group.position.set(-0.93, 0, -4.8 + 0.65);
  p1.group.rotation.y = Math.PI; // Faces -Z toward table -4.8
  group.add(p1.group);
  passengers.push(p1);

  const p2 = buildSeatedPassenger({
    coatColor: 0x1e5c54,
    hatType: 'cloche',
    hatColor: 0xe6d6b8,
    pose: 'gaze'
  });
  p2.group.position.set(0.93, 0, 4.8 - 0.65);
  p2.group.rotation.y = 0; // Faces +Z toward table +4.8
  group.add(p2.group);
  passengers.push(p2);

  const p3 = buildSeatedPassenger({
    coatColor: 0x8b6844,
    hatType: 'fedora',
    hatColor: 0x4b3828,
    pose: 'tea'
  });
  p3.group.position.set(-0.93, 0, 4.8 + 0.65);
  p3.group.rotation.y = Math.PI;
  group.add(p3.group);
  passengers.push(p3);

  // --- E) [E] Interactive Table Lamps & Hinged Fore Vestibule Door ---
  const interactables = [];

  tableLamps.forEach((lamp, idx) => {
    interactables.push({
      id: `lamp_${idx}`,
      type: 'lamp',
      lamp,
      pos: lamp.localPos.clone(),
      getPrompt: () => (lamp.isOn ? '[E] Masa Lambasını Kapat' : '[E] Masa Lambasını Aç')
    });
  });

  const doorState = {
    pivot: foreDoorPivot,
    isOpen: false,
    angle: 0
  };
  if (foreDoorPivot) {
    interactables.push({
      id: 'fore_door',
      type: 'door',
      pos: new THREE.Vector3(0, 1.15, layout.frontBulkheadZ + 0.08),
      getPrompt: () => (doorState.isOpen ? '[E] Vagon Kapısını Kapat' : '[E] Vagon Kapısını Aç')
    });
  }

  function getNearestInteractable(localPos, maxDist = 1.85) {
    if (!localPos) return null;
    let best = null;
    let bestDist = maxDist;
    for (const item of interactables) {
      const dx = localPos.x - item.pos.x;
      const dz = localPos.z - item.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= bestDist) {
        bestDist = dist;
        best = item;
      }
    }
    if (!best) return null;
    return {
      id: best.id,
      type: best.type,
      label: best.getPrompt(),
      distance: bestDist,
      _ref: best
    };
  }

  function interact(item) {
    const target = item?._ref || interactables.find((it) => it.id === item?.id);
    if (!target) return false;

    if (target.type === 'lamp' && target.lamp) {
      target.lamp.isOn = !target.lamp.isOn;
      return true;
    }
    if (target.type === 'door') {
      doorState.isOpen = !doorState.isOpen;
      return true;
    }
    return false;
  }

  function update(dt, elapsed = 0) {
    // 1. Live Railway Wall Clock (starting near scenic 17:42 golden hour + advancing smoothly)
    const totalMinutes = 17 * 60 + 42 + elapsed * 0.25;
    const minAngle = -((totalMinutes % 60) / 60) * Math.PI * 2;
    const hourAngle = -(((totalMinutes / 60) % 12) / 12) * Math.PI * 2;
    minuteHandPivot.rotation.z = minAngle;
    hourHandPivot.rotation.z = hourAngle;

    // 2. Smooth Hinged Fore Vestibule Door swing (~74 deg inward into coach)
    if (doorState.pivot) {
      const targetAngle = doorState.isOpen ? -Math.PI * 0.41 : 0.0;
      doorState.angle += (targetAngle - doorState.angle) * Math.min(1, dt * 7.5);
      doorState.pivot.rotation.y = doorState.angle;
    }

    // 3. Smooth Table Lamp toggle fade
    for (const lamp of tableLamps) {
      const targetI = lamp.isOn ? lamp.baseIntensity : 0.0;
      const targetE = lamp.isOn ? lamp.baseEmissive : 0.0;
      lamp.light.intensity += (targetI - lamp.light.intensity) * Math.min(1, dt * 10.0);
      lamp.shadeMat.emissiveIntensity += (targetE - lamp.shadeMat.emissiveIntensity) * Math.min(1, dt * 10.0);
      if (lamp.isOn) {
        lamp.bulbMat.color.setHex(0xffe4ad);
      } else {
        lamp.bulbMat.color.setHex(0x463a2e);
      }
    }

    // 4. Subtle living micro-motion on background passengers
    for (let i = 0; i < passengers.length; i++) {
      const ps = passengers[i];
      ps.headPivot.rotation.x = ps.baseHeadRotX + Math.sin(elapsed * 0.8 + i * 2.1) * 0.025;
      ps.headPivot.rotation.y = ps.baseHeadRotY + Math.cos(elapsed * 0.55 + i * 1.7) * 0.035;
    }
  }

  return {
    group,
    update,
    getNearestInteractable,
    interact
  };
}
