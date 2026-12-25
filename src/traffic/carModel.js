// =====================================================================
//  Procedural driveable vehicle model + 1st-person cockpit interior.
//  Zero external assets, zero per-frame allocations, hidden when unused.
//  Local coordinates match traffic.js: +Z forward, +X left, +Y up,
//  bottom-center grounded at y = 0.
// =====================================================================
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createDetailRig } from './driveRig.js';

function addBox(list, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, THREE) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
    g.applyMatrix4(m);
  }
  if (x || y || z) g.translate(x, y, z);
  list.push(g);
}

function addCyl(list, rt, rb, h, seg, x, y, z, rx, ry, rz, THREE) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rx || ry || rz) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
    g.applyMatrix4(m);
  }
  if (x || y || z) g.translate(x, y, z);
  list.push(g);
}

function makePlateTexture(THREE, text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = '#18479c';
  g.fillRect(0, 0, 256, 80);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 4;
  g.strokeRect(5, 5, 246, 70);
  g.fillStyle = '#ffffff';
  g.font = 'bold 42px system-ui, "PingFang SC", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 43);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDashCluster(THREE) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  let lastKey = '';

  function redraw(kmh, rpmFrac, gear, lightsOn, warning) {
    const spd = Math.max(0, Math.min(240, Math.round(kmh)));
    const rpmStep = Math.round(Math.max(0, Math.min(1, rpmFrac)) * 20);
    const key = `${spd}|${rpmStep}|${gear}|${lightsOn ? 1 : 0}|${warning ? 1 : 0}`;
    if (key === lastKey) return;
    lastKey = key;

    // Background bezel
    g.fillStyle = '#0b1018';
    g.fillRect(0, 0, 512, 160);
    g.strokeStyle = '#1f2c3f';
    g.lineWidth = 4;
    g.strokeRect(4, 4, 504, 152);

    // Subtle top accent line
    g.fillStyle = warning ? '#e59a24' : '#38bdf8';
    g.fillRect(16, 12, 480, 4);

    // Left: RPM segmented bar
    g.fillStyle = '#8fa4bd';
    g.font = '600 18px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText('RPM', 22, 44);
    for (let i = 0; i < 14; i++) {
      const active = (i + 1) / 14 <= rpmStep / 20;
      g.fillStyle = active ? (i >= 11 ? '#ef4444' : i >= 8 ? '#f59e0b' : '#38bdf8') : '#1c2635';
      g.fillRect(22 + i * 11, 56, 8, 52);
    }

    // Center: Digital speed readout
    g.fillStyle = '#f8fafc';
    g.font = '700 72px ui-monospace, SFMono-Regular, monospace';
    g.textAlign = 'center';
    g.fillText(String(spd), 275, 96);
    g.fillStyle = '#94a3b8';
    g.font = '600 20px system-ui, sans-serif';
    g.fillText('km/h', 275, 132);

    // Right: Gear indicator box
    g.fillStyle = '#162030';
    g.fillRect(388, 30, 96, 78);
    g.strokeStyle = gear === 'R' ? '#f59e0b' : gear === 'P' ? '#94a3b8' : '#38bdf8';
    g.lineWidth = 3;
    g.strokeRect(388, 30, 96, 78);
    g.fillStyle = gear === 'R' ? '#fbbf24' : '#f8fafc';
    g.font = '700 50px ui-monospace, monospace';
    g.textAlign = 'center';
    g.fillText(gear, 436, 84);

    // Status strip (lights / traffic warning)
    g.font = '600 18px system-ui, "PingFang SC", sans-serif';
    g.textAlign = 'left';
    g.fillStyle = lightsOn ? '#34d399' : '#334155';
    g.fillText(lightsOn ? 'HEADLIGHTS' : 'LIGHTS OFF', 22, 136);
    if (warning) {
      g.fillStyle = '#fbbf24';
      g.textAlign = 'right';
      g.fillText('NO PARKING', 488, 136);
    }
    tex.needsUpdate = true;
  }

  redraw(0, 0.1, 'P', false, false);
  return { tex, redraw };
}

function makeLightBeamTex(THREE) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 118, 6, 64, 62, 62);
  gr.addColorStop(0, 'rgba(255, 248, 220, 0.72)');
  gr.addColorStop(0.5, 'rgba(255, 245, 210, 0.25)');
  gr.addColorStop(1, 'rgba(255, 245, 210, 0.0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Create the detailed driveable car assembly (exterior + articulated wheels +
 * 1st-person cockpit + live instrument cluster + working lights).
 * Returns controller API with zero per-frame allocations.
 */
export function createDriveableCar(THREE, { drivingSide = 'right' } = {}) {
  const root = new THREE.Group();
  root.name = 'driveableCar';
  root.visible = false;

  // Body pivot lets suspension pitch/roll cleanly without moving wheels vertically off ground
  const legacy = new THREE.Group();        // the drawn car: seen from inside, and everywhere when the detailed models could not be loaded
  root.add(legacy);
  const chassis = new THREE.Group();
  legacy.add(chassis);

  // Driver lateral sign: in right-hand traffic driver sits on LEFT (+X); in left-hand traffic on RIGHT (-X)
  const driverSign = drivingSide === 'left' ? -1 : 1;

  // ---- Shared PBR Materials (varied roughness & metalness) ----
  const paintMat = new THREE.MeshStandardMaterial({
    color: 0xe6e8ec,
    roughness: 0.24,
    metalness: 0.48,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1b1e24,
    roughness: 0.72,
    metalness: 0.15,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd8dee6,
    roughness: 0.18,
    metalness: 0.88,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x16171a,
    roughness: 0.9,
    metalness: 0.04,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd2db,
    roughness: 0.22,
    metalness: 0.84,
  });
  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0x20242c,
    roughness: 0.82,
    metalness: 0.06,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x2e343e,
    roughness: 0.88,
    metalness: 0.02,
  });
  // Ultra-clear tinted glass so 3rd-person reads sleek AND 1st-person has crystal clear city view
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8fb4cc,
    roughness: 0.08,
    metalness: 0.25,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Emissive lights
  const headMat = new THREE.MeshBasicMaterial({ color: 0xd8dce2, toneMapped: false });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0x7a1212, toneMapped: false });
  const revMat = new THREE.MeshBasicMaterial({ color: 0x3b3f46, toneMapped: false });
  const hazardMat = new THREE.MeshBasicMaterial({ color: 0x452a08, toneMapped: false });

  // ---- 1. Painted Exterior Shell (merged) ----
  // Base sedan dimensions: L = 4.66 m, W = 1.84 m, H = 1.46 m; wheel radius = 0.34 m
  const paintParts = [];
  // Lower sills & door panels (left/right hollowed cabin so 1st-person sees cleanly inside!)
  addBox(paintParts, 1.80, 0.34, 1.32, 0, 0.62, 1.54, 0, 0, 0, THREE);       // front hood block
  addBox(paintParts, 1.66, 0.10, 1.18, 0, 0.81, 1.48, 0.07, 0, 0, THREE);    // sloped hood top
  addBox(paintParts, 1.80, 0.42, 1.06, 0, 0.66, -1.72, 0, 0, 0, THREE);      // rear trunk block
  addBox(paintParts, 1.72, 0.12, 0.88, 0, 0.88, -1.74, -0.05, 0, 0, THREE);  // trunk lid
  // Left & right side body walls (below beltline y = 0.90)
  addBox(paintParts, 0.12, 0.50, 2.16, 0.86, 0.65, -0.10, 0, 0, 0, THREE);
  addBox(paintParts, 0.12, 0.50, 2.16, -0.86, 0.65, -0.10, 0, 0, 0, THREE);
  // Subtle wheel-arch fenders
  addBox(paintParts, 0.14, 0.22, 0.82, 0.87, 0.72, 1.38, 0, 0, 0, THREE);
  addBox(paintParts, 0.14, 0.22, 0.82, -0.87, 0.72, 1.38, 0, 0, 0, THREE);
  addBox(paintParts, 0.14, 0.22, 0.82, 0.87, 0.72, -1.36, 0, 0, 0, THREE);
  addBox(paintParts, 0.14, 0.22, 0.82, -0.87, 0.72, -1.36, 0, 0, 0, THREE);
  // Roof panel & structural pillars (A, B, C pillars kept sleek for good 1st-person visibility)
  addBox(paintParts, 1.44, 0.06, 1.72, 0, 1.43, -0.22, 0, 0, 0, THREE);      // roof
  // A-pillars (front windshield frame)
  addBox(paintParts, 0.065, 0.68, 0.075, 0.74, 1.15, 0.74, -0.52, 0, 0.16, THREE);
  addBox(paintParts, 0.065, 0.68, 0.075, -0.74, 1.15, 0.74, -0.52, 0, -0.16, THREE);
  // B-pillars
  addBox(paintParts, 0.06, 0.56, 0.09, 0.76, 1.16, -0.20, 0, 0, 0.18, THREE);
  addBox(paintParts, 0.06, 0.56, 0.09, -0.76, 1.16, -0.20, 0, 0, -0.18, THREE);
  // C-pillars (rear)
  addBox(paintParts, 0.08, 0.62, 0.18, 0.74, 1.15, -1.16, 0.44, 0, 0.16, THREE);
  addBox(paintParts, 0.08, 0.62, 0.18, -0.74, 1.15, -1.16, 0.44, 0, -0.16, THREE);
  // Side mirrors (painted caps)
  addBox(paintParts, 0.20, 0.11, 0.13, 0.99, 0.95, 0.68, 0, 0, 0, THREE);
  addBox(paintParts, 0.20, 0.11, 0.13, -0.99, 0.95, 0.68, 0, 0, 0, THREE);

  const paintMesh = new THREE.Mesh(mergeGeometries(paintParts, false), paintMat);
  paintMesh.castShadow = true;
  paintMesh.receiveShadow = true;
  paintMesh.userData.noCollide = true;
  chassis.add(paintMesh);

  // ---- 2. Dark Exterior Trim, Bumpers, Grille, Underbody ----
  const trimParts = [];
  addBox(trimParts, 1.72, 0.14, 4.30, 0, 0.34, 0.02, 0, 0, 0, THREE);        // chassis floor pan
  addBox(trimParts, 1.84, 0.24, 0.22, 0, 0.42, 2.22, 0, 0, 0, THREE);        // front bumper
  addBox(trimParts, 1.84, 0.24, 0.22, 0, 0.42, -2.26, 0, 0, 0, THREE);       // rear bumper
  addBox(trimParts, 1.04, 0.22, 0.08, 0, 0.64, 2.21, 0, 0, 0, THREE);        // front grille
  addBox(trimParts, 1.78, 0.07, 1.98, 0, 0.32, 0.00, 0, 0, 0, THREE);        // side skirts
  addBox(trimParts, 0.08, 0.06, 0.12, 0.89, 0.92, 0.68, 0, 0, 0, THREE);     // mirror stalk L
  addBox(trimParts, 0.08, 0.06, 0.12, -0.89, 0.92, 0.68, 0, 0, 0, THREE);    // mirror stalk R
  // Windshield wipers resting at cowl
  addBox(trimParts, 0.56, 0.02, 0.025, 0.26, 0.88, 0.98, 0, 0.12, 0, THREE);
  addBox(trimParts, 0.56, 0.02, 0.025, -0.34, 0.88, 0.96, 0, 0.08, 0, THREE);
  const trimMesh = new THREE.Mesh(mergeGeometries(trimParts, false), trimMat);
  trimMesh.castShadow = true;
  trimMesh.userData.noCollide = true;
  chassis.add(trimMesh);

  // ---- 3. Chrome Accents (grille bars, door handles, exhaust tip) ----
  const chromeParts = [];
  addBox(chromeParts, 0.96, 0.025, 0.03, 0, 0.68, 2.245, 0, 0, 0, THREE);
  addBox(chromeParts, 0.96, 0.025, 0.03, 0, 0.60, 2.245, 0, 0, 0, THREE);
  addBox(chromeParts, 0.03, 0.035, 0.16, 0.93, 0.80, 0.08, 0, 0, 0, THREE);  // door handles
  addBox(chromeParts, 0.03, 0.035, 0.16, -0.93, 0.80, 0.08, 0, 0, 0, THREE);
  addBox(chromeParts, 0.03, 0.035, 0.16, 0.93, 0.80, -0.68, 0, 0, 0, THREE);
  addBox(chromeParts, 0.03, 0.035, 0.16, -0.93, 0.80, -0.68, 0, 0, 0, THREE);
  addCyl(chromeParts, 0.045, 0.045, 0.14, 10, -0.56, 0.34, -2.34, Math.PI / 2, 0, 0, THREE);
  const chromeMesh = new THREE.Mesh(mergeGeometries(chromeParts, false), chromeMat);
  chromeMesh.userData.noCollide = true;
  chassis.add(chromeMesh);

  // ---- 4. License Plates (fictional MicroTown 微A·8821) ----
  const plateTex = makePlateTexture(THREE, '微A·8821');
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
  const plateGeo = new THREE.PlaneGeometry(0.44, 0.13);
  const frontPlate = new THREE.Mesh(plateGeo, plateMat);
  frontPlate.position.set(0, 0.44, 2.335);
  frontPlate.userData.noCollide = true;
  chassis.add(frontPlate);
  const rearPlate = new THREE.Mesh(plateGeo, plateMat);
  rearPlate.position.set(0, 0.56, -2.375);
  rearPlate.rotation.y = Math.PI;
  rearPlate.userData.noCollide = true;
  chassis.add(rearPlate);

  // ---- 5. Transparent Glass Windows (clear panoramic view for 1st-person) ----
  const glassParts = [];
  // Front windshield
  addBox(glassParts, 1.42, 0.62, 0.02, 0, 1.15, 0.76, -0.56, 0, 0, THREE);
  // Rear window
  addBox(glassParts, 1.38, 0.56, 0.02, 0, 1.15, -1.16, 0.48, 0, 0, THREE);
  // Side windows
  addBox(glassParts, 0.02, 0.48, 1.62, 0.79, 1.16, -0.18, 0, 0, 0.16, THREE);
  addBox(glassParts, 0.02, 0.48, 1.62, -0.79, 1.16, -0.18, 0, 0, -0.16, THREE);
  const glassMesh = new THREE.Mesh(mergeGeometries(glassParts, false), glassMat);
  glassMesh.renderOrder = 2;
  glassMesh.userData.noCollide = true;
  chassis.add(glassMesh);

  // ---- 6. First-Person Cockpit Interior ----
  const cockpitParts = [];
  // Main dashboard across front cowl
  addBox(cockpitParts, 1.56, 0.24, 0.44, 0, 0.80, 0.72, 0, 0, 0, THREE);
  // Instrument binnacle hood directly in front of driver
  addBox(cockpitParts, 0.46, 0.12, 0.26, driverSign * 0.40, 0.94, 0.66, 0, 0, 0, THREE);
  // Center console tunnel + gear shifter base
  addBox(cockpitParts, 0.26, 0.28, 1.18, 0, 0.56, 0.18, 0, 0, 0, THREE);
  addBox(cockpitParts, 0.04, 0.14, 0.04, 0, 0.76, 0.34, 0.15, 0, 0, THREE); // shifter stalk
  // Interior roof liner & sun visors
  addBox(cockpitParts, 1.36, 0.03, 1.62, 0, 1.39, -0.22, 0, 0, 0, THREE);
  // Rear-view mirror hanging from upper windshield
  addBox(cockpitParts, 0.22, 0.06, 0.03, 0, 1.31, 0.62, 0, 0, 0, THREE);
  addBox(cockpitParts, 0.02, 0.08, 0.02, 0, 1.36, 0.64, 0, 0, 0, THREE);
  // Door inner armrests
  addBox(cockpitParts, 0.08, 0.14, 1.60, 0.76, 0.76, -0.10, 0, 0, 0, THREE);
  addBox(cockpitParts, 0.08, 0.14, 1.60, -0.76, 0.76, -0.10, 0, 0, 0, THREE);
  const cockpitMesh = new THREE.Mesh(mergeGeometries(cockpitParts, false), interiorMat);
  cockpitMesh.userData.noCollide = true;
  chassis.add(cockpitMesh);

  // Seats (driver + front passenger + rear bench)
  const seatParts = [];
  addBox(seatParts, 0.48, 0.12, 0.48, 0.40, 0.46, -0.14, 0, 0, 0, THREE);
  addBox(seatParts, 0.46, 0.54, 0.12, 0.40, 0.76, -0.36, -0.16, 0, 0, THREE);
  addBox(seatParts, 0.48, 0.12, 0.48, -0.40, 0.46, -0.14, 0, 0, 0, THREE);
  addBox(seatParts, 0.46, 0.54, 0.12, -0.40, 0.76, -0.36, -0.16, 0, 0, THREE);
  addBox(seatParts, 1.38, 0.16, 0.48, 0, 0.48, -0.86, 0, 0, 0, THREE);
  addBox(seatParts, 1.38, 0.50, 0.14, 0, 0.78, -1.08, -0.14, 0, 0, THREE);
  const seatMesh = new THREE.Mesh(mergeGeometries(seatParts, false), seatMat);
  seatMesh.userData.noCollide = true;
  chassis.add(seatMesh);

  // Live procedural CanvasTexture digital instrument cluster (facing driver toward -Z)
  const dash = makeDashCluster(THREE);
  const dashScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36, 0.115),
    new THREE.MeshBasicMaterial({ map: dash.tex, toneMapped: false })
  );
  dashScreen.position.set(driverSign * 0.40, 0.915, 0.525);
  dashScreen.rotation.y = Math.PI; // face driver sitting at negative Z looking toward +Z
  dashScreen.rotation.x = 0.14;
  dashScreen.userData.noCollide = true;
  chassis.add(dashScreen);

  // Center infotainment screen
  const navScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.14),
    new THREE.MeshBasicMaterial({ color: 0x13283d })
  );
  navScreen.position.set(0, 0.92, 0.505);
  navScreen.rotation.y = Math.PI;
  navScreen.userData.noCollide = true;
  chassis.add(navScreen);

  // Animated Steering Wheel Assembly (positioned on driver side)
  const steerCol = new THREE.Group();
  steerCol.position.set(driverSign * 0.40, 0.87, 0.34);
  steerCol.rotation.x = -0.34; // tilted ergonomically toward driver
  chassis.add(steerCol);

  const steerWheel = new THREE.Group();
  steerCol.add(steerWheel);
  const rimGeo = new THREE.TorusGeometry(0.165, 0.022, 10, 24);
  const wheelRim = new THREE.Mesh(rimGeo, trimMat);
  wheelRim.userData.noCollide = true;
  steerWheel.add(wheelRim);
  const spokeParts = [];
  addBox(spokeParts, 0.30, 0.032, 0.022, 0, -0.01, 0, 0, 0, 0, THREE);
  addBox(spokeParts, 0.042, 0.14, 0.022, 0, -0.08, 0, 0, 0, 0, THREE);
  addCyl(spokeParts, 0.058, 0.058, 0.036, 14, 0, 0, -0.008, Math.PI / 2, 0, 0, THREE);
  const wheelSpokes = new THREE.Mesh(mergeGeometries(spokeParts, false), interiorMat);
  wheelSpokes.userData.noCollide = true;
  steerWheel.add(wheelSpokes);
  // Subtle top-center alignment strip on steering wheel so rotation is crisp in 1st-person
  const topMark = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.045, 0.046), new THREE.MeshBasicMaterial({ color: 0xe11d48 }));
  topMark.position.set(0, 0.165, 0);
  topMark.userData.noCollide = true;
  steerWheel.add(topMark);

  // ---- 7. Working Lights (headlights, brake lights, reverse lights, hazard blinkers, road beam) ----
  const headParts = [];
  addBox(headParts, 0.34, 0.12, 0.06, 0.64, 0.68, 2.22, 0, 0, 0, THREE);
  addBox(headParts, 0.34, 0.12, 0.06, -0.64, 0.68, 2.22, 0, 0, 0, THREE);
  const headMesh = new THREE.Mesh(mergeGeometries(headParts, false), headMat);
  headMesh.userData.noCollide = true;
  chassis.add(headMesh);

  const tailParts = [];
  addBox(tailParts, 0.38, 0.13, 0.06, 0.64, 0.72, -2.26, 0, 0, 0, THREE);
  addBox(tailParts, 0.38, 0.13, 0.06, -0.64, 0.72, -2.26, 0, 0, 0, THREE);
  addBox(tailParts, 0.42, 0.035, 0.04, 0, 1.36, -1.24, 0, 0, 0, THREE); // high-mount 3rd brake light
  const tailMesh = new THREE.Mesh(mergeGeometries(tailParts, false), tailMat);
  tailMesh.userData.noCollide = true;
  chassis.add(tailMesh);

  const revParts = [];
  addBox(revParts, 0.14, 0.07, 0.05, 0.38, 0.70, -2.265, 0, 0, 0, THREE);
  addBox(revParts, 0.14, 0.07, 0.05, -0.38, 0.70, -2.265, 0, 0, 0, THREE);
  const revMesh = new THREE.Mesh(mergeGeometries(revParts, false), revMat);
  revMesh.userData.noCollide = true;
  chassis.add(revMesh);

  const hazParts = [];
  addBox(hazParts, 0.10, 0.08, 0.06, 0.84, 0.68, 2.21, 0, 0, 0, THREE);
  addBox(hazParts, 0.10, 0.08, 0.06, -0.84, 0.68, 2.21, 0, 0, 0, THREE);
  addBox(hazParts, 0.10, 0.08, 0.06, 0.84, 0.72, -2.25, 0, 0, 0, THREE);
  addBox(hazParts, 0.10, 0.08, 0.06, -0.84, 0.72, -2.25, 0, 0, 0, THREE);
  const hazMesh = new THREE.Mesh(mergeGeometries(hazParts, false), hazardMat);
  hazMesh.userData.noCollide = true;
  chassis.add(hazMesh);

  // Night / headlights road light pool (additive quad lying slightly above road)
  const beamTex = makeLightBeamTex(THREE);
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beamMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 16), beamMat);
  beamMesh.rotation.x = -Math.PI / 2;
  beamMesh.position.set(0, 0.06, 10.1);
  beamMesh.visible = false;
  beamMesh.userData.noCollide = true;
  root.add(beamMesh);

  // ---- 8. Four Articulated Wheels (Front Steer + All-Wheel Spin) ----
  const WHEEL_R = 0.34;
  const tireGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.23, 20);
  tireGeo.rotateZ(Math.PI / 2);

  const rimParts = [];
  addCyl(rimParts, 0.22, 0.22, 0.242, 14, 0, 0, 0, 0, 0, Math.PI / 2, THREE);
  // Cross spokes so wheel spin is unmistakably visible
  addBox(rimParts, 0.252, 0.36, 0.055, 0, 0, 0, 0, 0, 0, THREE);
  addBox(rimParts, 0.252, 0.055, 0.36, 0, 0, 0, 0, 0, 0, THREE);
  const wheelRimGeo = mergeGeometries(rimParts, false);

  function makeWheel(x, z) {
    const steerGrp = new THREE.Group();
    steerGrp.position.set(x, WHEEL_R, z);
    const spinGrp = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    tire.userData.noCollide = true;
    const rim = new THREE.Mesh(wheelRimGeo, rimMat);
    rim.userData.noCollide = true;
    spinGrp.add(tire, rim);
    steerGrp.add(spinGrp);
    legacy.add(steerGrp);
    return { steerGrp, spinGrp };
  }

  const wheels = {
    fl: makeWheel(0.84, 1.38),
    fr: makeWheel(-0.84, 1.38),
    rl: makeWheel(0.84, -1.36),
    rr: makeWheel(-0.84, -1.36),
  };

  // ---- 9. Optional SUV roof rack (toggled by applySpec) ----
  const rackParts = [];
  addBox(rackParts, 0.05, 0.06, 1.48, 0.62, 1.49, -0.24, 0, 0, 0, THREE);
  addBox(rackParts, 0.05, 0.06, 1.48, -0.62, 1.49, -0.24, 0, 0, 0, THREE);
  const suvRack = new THREE.Mesh(mergeGeometries(rackParts, false), trimMat);
  suvRack.visible = false;
  suvRack.userData.noCollide = true;
  chassis.add(suvRack);

  // ---- Dynamic State Updaters (zero allocations) ----
  let wheelSpin = 0;
  let curScaleX = 1, curScaleY = 1, curScaleZ = 1;

  const shellParts = [paintMesh, trimMesh, chromeMesh, frontPlate, rearPlate, glassMesh, headMesh, tailMesh, revMesh, hazMesh, suvRack, ...Object.values(wheels).map((w) => w.steerGrp)];
  const eye = new THREE.Vector3(), rig = createDetailRig(THREE, { headMat, tailMat, revMat, hazardMat });
  root.add(rig.root);
  let spec = null, inside = false;
  /** outside: the detailed body; inside: the drawn interior (cars), dashboard and seats (vans, trucks) or the rider's view (bikes) */
  function setView(first) {
    inside = first;
    const detailed = rig.ready, ride = spec?.view === 'ride';
    rig.root.visible = detailed && (!first || ride);
    legacy.visible = !detailed || (first && !ride);
    const shell = !detailed || spec?.view === 'car';
    for (const m of shellParts) m.visible = shell && (m !== suvRack || spec?.id === 'suv');
  }

  function applySpec({ vehicle, model = null, color = [0.9, 0.91, 0.93] } = {}) {
    spec = vehicle;
    const kind = vehicle.id === 'kei' ? 'kei' : vehicle.id.startsWith('suv') ? 'suv' : 'sedan';
    paintMat.color.setRGB(color[0], color[1], color[2]);
    rig.set(vehicle, model, color);
    legacy.position.set(0, 0, 0);
    eye.set(driverSign * vehicle.eye[0], vehicle.eye[1], vehicle.eye[2]);
    beamMesh.position.z = vehicle.L * 0.5 + 7.7;
    beamMesh.scale.x = Math.min(1, vehicle.W / 1.4);
    if (kind === 'kei') {
      curScaleX = 0.84; curScaleY = 1.04; curScaleZ = 0.76;
      suvRack.visible = false;
    } else if (kind === 'suv') {
      curScaleX = 1.06; curScaleY = 1.18; curScaleZ = 1.04;
      suvRack.visible = true;
    } else {
      curScaleX = 1.0; curScaleY = 1.0; curScaleZ = 1.0;
      suvRack.visible = false;
    }
    if (!rig.ready && vehicle.view !== 'car') { curScaleX = vehicle.W / 1.84; curScaleY = vehicle.H / 1.46; curScaleZ = vehicle.L / 4.66; }
    if (rig.ready && vehicle.view === 'cab') { curScaleX = curScaleY = curScaleZ = 1; legacy.position.set(eye.x - driverSign * 0.40, eye.y - 1.18, eye.z + 0.14); }
    legacy.scale.set(curScaleX, curScaleY, curScaleZ);
    setView(inside);
  }

  function updateVisuals({
    dt = 0,
    speed = 0,
    steer = 0,
    braking = false,
    reversing = false,
    lightsOn = false,
    nightFactor = 0,
    pitch = 0,
    roll = 0,
    gear = 'D',
    hazard = false,
    elapsed = 0,
    warning = false,
  }) {
    // Wheel spin & Ackermann-ish front steering
    wheelSpin += (speed / (WHEEL_R * curScaleY)) * dt;
    wheels.fl.steerGrp.rotation.y = steer;
    wheels.fr.steerGrp.rotation.y = steer;
    wheels.fl.spinGrp.rotation.x = wheelSpin;
    wheels.fr.spinGrp.rotation.x = wheelSpin;
    wheels.rl.spinGrp.rotation.x = wheelSpin;
    wheels.rr.spinGrp.rotation.x = wheelSpin;

    rig.update(speed * dt, steer, pitch, roll, lightsOn, braking, reversing, hazard);

    // Steering wheel rotates counter-clockwise (-Z) when turning left (+steer)
    steerWheel.rotation.z = -steer * 3.6;

    // Subtle suspension pitch & roll
    chassis.rotation.x = pitch;
    chassis.rotation.z = roll;

    // Headlights & road beam
    const hlBoost = lightsOn ? (1.4 + 2.4 * nightFactor) : 0.45;
    headMat.color.setRGB(hlBoost, hlBoost * 0.97, hlBoost * 0.88);
    beamMesh.visible = lightsOn && nightFactor > 0.08;
    beamMat.opacity = lightsOn ? (0.28 + 0.55 * nightFactor) : 0;

    // Brake & tail lights
    const tl = braking ? (1.3 + 5.5 * nightFactor) : lightsOn ? (0.85 + 1.8 * nightFactor) : 0.42;
    tailMat.color.setRGB(tl, tl * 0.08, tl * 0.06);

    // Reverse lights
    const rv = reversing ? (2.2 + 2.0 * nightFactor) : 0.25;
    revMat.color.setRGB(rv, rv, rv * 0.96);

    // Hazard flashers (when illegally stopped / tow countdown active)
    const blink = hazard && Math.sin(elapsed * 8.5) > 0;
    const hz = blink ? (2.8 + 2.5 * nightFactor) : 0.22;
    hazardMat.color.setRGB(hz, hz * 0.52, hz * 0.04);

    // Update procedural dashboard texture only when values change
    const kmh = Math.abs(speed) * 3.6;
    const rpmFrac = Math.min(1, 0.14 + (kmh / 82) * 0.82);
    dash.redraw(kmh, rpmFrac, gear, lightsOn, warning);
  }

  /** Local driver eye position (accounting for vehicle scale & drivingSide) */
  function getDriverEyeLocal(out) {
    return spec && spec.view !== 'car' && rig.ready ? out.copy(eye) : out.set(driverSign * 0.40 * curScaleX, 1.18 * curScaleY, -0.14 * curScaleZ);
  }

  /** Local seat center for third-person look target */
  function getTargetLocal(out) {
    return out.set(0, spec ? Math.max(1.0, spec.H * 0.72) : 1.12, 0.25);
  }

  return {
    root,
    driverSign,
    applySpec,
    setView,
    updateVisuals,
    getDriverEyeLocal,
    getTargetLocal,
  };
}
