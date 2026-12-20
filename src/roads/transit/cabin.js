// Detailed hollow walk-in 3-car train cabins for LRT & Metro + Metro Tunnel Sleeve.
// Local car coordinates: +X = forward travel direction, +Z = right-hand side (platform side), +Y = up.
// Zero per-frame allocations; vertex-colored merged buffers keep draw calls & triangles well within
// MicroTown's B5 budgets (0 draw calls when hidden).

import { cjkFont, S, nameOf } from '../../core/i18n.js';

// ---------- Lightweight vertex-colored BufferGeometry accumulator ----------
class Bucket {
  constructor(colored = false) {
    this.colored = colored;
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = colored ? [] : null;
    this.idx = [];
    this.v = 0;
    this.r = 1; this.g = 1; this.b = 1;
  }

  rgbHex(hex) {
    this.r = ((hex >> 16) & 255) / 255;
    this.g = ((hex >> 8) & 255) / 255;
    this.b = (hex & 255) / 255;
    return this;
  }

  quad(p0, p1, p2, p3, nx, ny, nz, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const b = this.v;
    this.pos.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2],
    );
    for (let i = 0; i < 4; i++) {
      this.nor.push(nx, ny, nz);
      if (this.colored) this.col.push(this.r, this.g, this.b);
    }
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    this.v += 4;
  }

  box(x0, y0, z0, x1, y1, z1, skip = '') {
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    if (!skip.includes('u')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, 0, 0, dx, dz);
    if (!skip.includes('d')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0, 0, 0, dx, dz);
    if (!skip.includes('s')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, 0, 0, dx, dy);
    if (!skip.includes('n')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, 0, 0, dx, dy);
    if (!skip.includes('e')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, 0, 0, dz, dy);
    if (!skip.includes('w')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, 0, 0, dz, dy);
  }

  toGeometry(THREE) {
    if (this.v === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.colored) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

// ---------- Procedural textures (speckled anti-slip transit floor & LCD route board) ----------
function makeFloorTexture(THREE, isMetro) {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = isMetro ? '#69727c' : '#7b8590';
  g.fillRect(0, 0, 256, 256);

  g.strokeStyle = 'rgba(255,255,255,0.06)';
  g.lineWidth = 2;
  for (let i = 0; i < 256; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
  }

  let s = isMetro ? 90123 : 45678;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 650; i++) {
    const x = rnd() * 256, y = rnd() * 256, sz = 1 + rnd() * 2;
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(20,26,32,0.18)';
    g.fillRect(x, y, sz, sz);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.5, 0.5);
  return tex;
}

function createLcdDisplay(THREE) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 128;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const mat = new THREE.MeshBasicMaterial({ map: tex });
  let lastKey = '';

  function update(info) {
    const lineId = info.lineId || 'L1';
    const lineColor = info.lineColor || '#2aa86b';
    const curName = info.curStation ? nameOf(info.curStation) : '';
    const nextName = info.nextStation ? nameOf(info.nextStation) : '';
    const termName = info.terminus ? nameOf(info.terminus) : '';
    const state = info.state || 'move';
    const doorOpen = info.doorOpen > 0.25;
    const key = `${lineId}|${lineColor}|${curName}|${nextName}|${termName}|${state}|${doorOpen ? 1 : 0}`;
    if (key === lastKey) return;
    lastKey = key;

    const font = cjkFont();
    g.fillStyle = '#0d1520';
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = lineColor;
    g.fillRect(0, 0, 512, 8);

    g.fillStyle = lineColor;
    g.fillRect(14, 18, 86, 46);
    g.fillStyle = '#ffffff';
    g.font = `bold 28px ${font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(lineId, 57, 42);

    g.textAlign = 'left';
    let headline = '';
    let sub = '';
    if (state === 'dwell' && curName) {
      headline = doorOpen
        ? S(`当前站：${curName}  · 车门已开`, `NOW: ${curName} · Doors Open`, `停車中：${curName}・ドア開`)
        : S(`当前站：${curName}  · 即将发车`, `NOW: ${curName} · Departing`, `停車中：${curName}・発車間近`);
      sub = nextName
        ? S(`下一站：${nextName}`, `Next: ${nextName}`, `次は：${nextName}`)
        : (termName ? S(`终点站：${termName}`, `Terminus: ${termName}`, `終点：${termName}`) : '');
    } else {
      headline = nextName
        ? S(`下一站：${nextName}`, `NEXT: ${nextName}`, `次は：${nextName}`)
        : S('运行中', 'In Transit', '走行中');
      sub = termName
        ? S(`开往：${termName}`, `Bound for: ${termName}`, `行先：${termName}`)
        : '';
    }

    g.fillStyle = '#f4f8fc';
    g.font = `bold 27px ${font}`;
    g.fillText(headline, 114, 41, 384);

    g.fillStyle = '#182433';
    g.fillRect(14, 76, 484, 40);
    g.fillStyle = lineColor;
    g.fillRect(28, 94, 456, 4);

    const dots = [60, 190, 320, 450];
    for (let i = 0; i < dots.length; i++) {
      g.beginPath();
      g.arc(dots[i], 96, i === 1 ? 8 : 5, 0, Math.PI * 2);
      g.fillStyle = i < 1 ? '#6b7d90' : (i === 1 ? '#ffdd57' : '#e4eef8');
      g.fill();
    }
    g.fillStyle = '#b9d4ec';
    g.font = `600 18px ${font}`;
    g.textAlign = 'right';
    g.fillText(sub, 490, 97, 250);

    tex.needsUpdate = true;
  }

  update({ lineId: 'L1', lineColor: '#2aa86b', state: 'move' });
  return { mat, update };
}

// ---------- Cabin geometry specifications ----------
export const CABIN_SPECS = {
  lrt: {
    mode: 'lrt',
    len: 13.0,
    hl: 6.5,
    pitch: 13.4,
    w: 2.65,
    hw: 1.325,
    floorY: 0.50,
    sillY: 1.36,
    winTopY: 2.64,
    ceilY: 2.94,
    roofY: 3.24,
    doorXs: [-2.85, 2.85],
    doorHalfW: 0.72,
    doorSlide: 0.66,
    windows: [
      [-5.82, -3.65],
      [-2.05, -0.04],
      [0.04, 2.05],
      [3.65, 5.82],
    ],
    seats: [
      [-5.65, -3.75],
      [-1.95, 1.95],
      [3.75, 5.65],
    ],
    glassOpacity: 0.13,
    glassColor: 0xdcf0ff,
    seatColor: 0x2c6a9e,
    bodyColor: 0xf0f4f8,
    interiorEmissive: 0x1a222b,
    interiorEmissiveIntensity: 0.24,
  },
  metro: {
    mode: 'metro',
    len: 18.0,
    hl: 9.0,
    pitch: 18.4,
    w: 2.84,
    hw: 1.42,
    floorY: 0.60,
    sillY: 1.48,
    winTopY: 2.74,
    ceilY: 3.12,
    roofY: 3.48,
    doorXs: [-5.4, 0.0, 5.4],
    doorHalfW: 0.72,
    doorSlide: 0.66,
    windows: [
      [-8.25, -6.20],
      [-4.60, -0.80],
      [0.80, 4.60],
      [6.20, 8.25],
    ],
    seats: [
      [-8.05, -6.30],
      [-4.50, -0.90],
      [0.90, 4.50],
      [6.30, 8.05],
    ],
    glassOpacity: 0.28,
    glassColor: 0x1a2634,
    seatColor: 0x3b5878,
    bodyColor: 0xe2e7ec,
    interiorEmissive: 0x2a3440,
    interiorEmissiveIntensity: 0.42,
  },
};

function buildCarGroup(THREE, spec, mats, carIndex) {
  const { hl, hw, floorY, sillY, winTopY, ceilY, roofY, doorXs, doorHalfW, windows, seats } = spec;
  const isFront = carIndex === 2;
  const isRear = carIndex === 0;
  const wallT = 0.11;

  const car = new THREE.Group();
  car.name = `${spec.mode}_car_${carIndex}`;

  // Consolidated vertex-colored matte shell (body + interior lining + dark trim + seats + metal)
  const bMatte = new Bucket(true);
  const bStripe = new Bucket(false);  // dynamic line-color accent bands
  const bFloor = new Bucket(false);   // textured anti-slip floor
  const bLamp = new Bucket(true);     // emissive LED strips + headlights/taillights
  const bGlass = new Bucket(false);   // transparent side windows + cab windshields + closed left doors
  const bLcd = new Bucket(false);     // above-door LCD route displays

  // Platform-side (+Z) sliding doors only (2 animated groups per car: negLeaf, posLeaf)
  const bDoorPanel = [new Bucket(false), new Bucket(false)];
  const bDoorGlass = [new Bucket(false), new Bucket(false)];
  const bStrap = new Bucket(false);   // hanging hand straps (animated sway)

  const C_BODY = spec.bodyColor;
  const C_INT = 0xf4f7fa;
  const C_DARK = 0x2a3038;
  const C_METAL = 0xcfd7e0;
  const C_SEAT = spec.seatColor;
  const C_DOOR_CLOSED = spec.mode === 'metro' ? 0xcfd6dd : 0xe4eaf0;

  // 1. Undercarriage & bogies
  bMatte.rgbHex(C_DARK);
  bMatte.box(-hl + 0.25, 0.08, -hw + 0.18, hl - 0.25, floorY - 0.04, hw - 0.18);
  for (const bx of [-hl * 0.56, hl * 0.56]) {
    bMatte.box(bx - 1.25, 0.0, -hw + 0.12, bx + 1.25, 0.38, hw - 0.12);
  }

  // 2. Floor slab + textured interior floor
  bMatte.rgbHex(C_BODY).box(-hl, floorY - 0.06, -hw, hl, floorY, hw);
  bFloor.quad(
    [-hl + 0.05, floorY + 0.004, hw - 0.06],
    [hl - 0.05, floorY + 0.004, hw - 0.06],
    [hl - 0.05, floorY + 0.004, -hw + 0.06],
    [-hl + 0.05, floorY + 0.004, -hw + 0.06],
    0, 1, 0,
    0, 0, hl * 2, hw * 2,
  );
  for (const dx of doorXs) {
    for (const sg of [-1, 1]) {
      const z0 = sg > 0 ? hw - 0.24 : -hw + 0.06;
      const z1 = sg > 0 ? hw - 0.06 : -hw + 0.24;
      bStripe.box(dx - doorHalfW, floorY + 0.005, z0, dx + doorHalfW, floorY + 0.012, z1, 'd');
    }
  }

  // 3. Roof shell, ceiling, AC units & pantograph
  bMatte.rgbHex(C_BODY).box(-hl, ceilY + 0.06, -hw, hl, roofY, hw);
  bMatte.rgbHex(C_INT).box(-hl + 0.06, ceilY, -hw + wallT, hl - 0.06, ceilY + 0.06, hw - wallT, 'u');
  bMatte.rgbHex(C_DARK);
  for (const ax of [-hl * 0.42, hl * 0.42]) {
    bMatte.box(ax - 1.4, roofY, -0.82, ax + 1.4, roofY + 0.26, 0.82, 'd');
  }
  if (spec.mode === 'lrt' && carIndex === 1) {
    bMatte.rgbHex(C_METAL);
    bMatte.box(-0.9, roofY, -0.7, 0.9, roofY + 0.14, 0.7, 'd');
    bMatte.box(-0.65, roofY + 0.14, -0.04, 0.65, roofY + 0.92, 0.04);
    bMatte.box(-0.18, roofY + 0.88, -0.88, 0.18, roofY + 0.96, 0.88);
  }
  bLamp.rgbHex(0xfff9ee);
  for (const lz of [-0.52, 0.52]) {
    bLamp.box(-hl + 0.85, ceilY - 0.025, lz - 0.12, hl - 0.85, ceilY, lz + 0.12, 'u');
  }

  // 4. Side walls with real door & panoramic window cutouts
  const doorIntervals = doorXs.map((dx) => [dx - doorHalfW, dx + doorHalfW]).sort((a, b) => a[0] - b[0]);
  const solidSpans = [];
  let curX = -hl;
  for (const [d0, d1] of doorIntervals) {
    if (d0 > curX) solidSpans.push([curX, d0]);
    curX = d1;
  }
  if (curX < hl) solidSpans.push([curX, hl]);

  for (const sg of [-1, 1]) {
    const zOut = sg > 0 ? hw : -hw;
    const zIn = sg > 0 ? hw - wallT : -hw + wallT;
    const za = Math.min(zOut, zIn);
    const zb = Math.max(zOut, zIn);
    const ci0 = sg > 0 ? hw - wallT - 0.03 : -hw + wallT;
    const ci1 = sg > 0 ? hw - wallT : -hw + wallT + 0.03;

    bMatte.rgbHex(C_BODY).box(-hl, winTopY, za, hl, ceilY + 0.06, zb);
    bMatte.rgbHex(C_INT).box(-hl + 0.1, winTopY, ci0, hl - 0.1, ceilY, ci1);

    const s0 = sg > 0 ? hw : -hw - 0.018;
    const s1 = sg > 0 ? hw + 0.018 : -hw;
    bStripe.box(-hl, winTopY + 0.06, s0, hl, winTopY + 0.24, s1);

    for (const [sa, sb] of solidSpans) {
      bMatte.rgbHex(C_BODY).box(sa, floorY, za, sb, sillY, zb);
      bMatte.rgbHex(C_INT).box(sa + 0.02, floorY, ci0, sb - 0.02, sillY, ci1);
      bStripe.box(sa, floorY + 0.18, s0, sb, floorY + 0.56, s1);

      const winsInSpan = windows.filter(([wa, wb]) => wa >= sa - 0.01 && wb <= sb + 0.01);
      let px = sa;
      for (const [wa, wb] of winsInSpan) {
        if (wa > px + 0.005) {
          bMatte.rgbHex(C_BODY).box(px, sillY, za, wa, winTopY, zb);
          bMatte.rgbHex(C_INT).box(px, sillY, ci0, wa, winTopY, ci1);
        }
        const gz = sg > 0 ? hw - wallT * 0.45 : -hw + wallT * 0.45;
        bGlass.box(wa, sillY, gz - 0.01, wb, winTopY, gz + 0.01);
        bMatte.rgbHex(C_METAL).box(wa, sillY - 0.02, za, wb, sillY + 0.02, zb);
        px = wb;
      }
      if (px < sb - 0.005) {
        bMatte.rgbHex(C_BODY).box(px, sillY, za, sb, winTopY, zb);
        bMatte.rgbHex(C_INT).box(px, sillY, ci0, sb, winTopY, ci1);
      }
    }

    // Doors: +Z (platform side) uses animated plug-sliding door groups; -Z stays closed in static buffers
    const dzCenter = sg > 0 ? hw + 0.028 : -hw - 0.028;
    const dz0 = dzCenter - 0.024, dz1 = dzCenter + 0.024;
    for (const dx of doorXs) {
      for (let leaf = 0; leaf < 2; leaf++) {
        const bP = sg > 0 ? bDoorPanel[leaf] : bMatte.rgbHex(C_DOOR_CLOSED);
        const bG = sg > 0 ? bDoorGlass[leaf] : bGlass;
        const lx0 = leaf === 0 ? dx - doorHalfW - 0.02 : dx + 0.01;
        const lx1 = leaf === 0 ? dx - 0.01 : dx + doorHalfW + 0.02;
        const stW = 0.11;
        bP.box(lx0, floorY + 0.02, dz0, lx1, sillY + 0.06, dz1);
        bP.box(lx0, winTopY - 0.08, dz0, lx1, winTopY + 0.04, dz1);
        bP.box(lx0, sillY + 0.06, dz0, lx0 + stW, winTopY - 0.08, dz1);
        bP.box(lx1 - stW, sillY + 0.06, dz0, lx1, winTopY - 0.08, dz1);
        bG.box(lx0 + stW, sillY + 0.06, dzCenter - 0.008, lx1 - stW, winTopY - 0.08, dzCenter + 0.008);
      }

      // Above-door LCD display facing into cabin
      const lcdZ = sg > 0 ? hw - wallT - 0.036 : -hw + wallT + 0.036;
      const lcdY0 = winTopY + 0.03, lcdY1 = winTopY + 0.27, lcdHalf = 0.64;
      bMatte.rgbHex(C_DARK).box(dx - lcdHalf - 0.03, lcdY0 - 0.02, lcdZ - 0.015, dx + lcdHalf + 0.03, lcdY1 + 0.02, lcdZ + 0.015);
      if (sg > 0) {
        bLcd.quad(
          [dx + lcdHalf, lcdY0, lcdZ - 0.018], [dx - lcdHalf, lcdY0, lcdZ - 0.018],
          [dx - lcdHalf, lcdY1, lcdZ - 0.018], [dx + lcdHalf, lcdY1, lcdZ - 0.018],
          0, 0, -1, 0, 0, 1, 1,
        );
      } else {
        bLcd.quad(
          [dx - lcdHalf, lcdY0, lcdZ + 0.018], [dx + lcdHalf, lcdY0, lcdZ + 0.018],
          [dx + lcdHalf, lcdY1, lcdZ + 0.018], [dx - lcdHalf, lcdY1, lcdZ + 0.018],
          0, 0, 1, 0, 0, 1, 1,
        );
      }
    }

    // 5. Longitudinal padded bench seats + sleek square stainless grab poles
    for (const [sa, sb] of seats) {
      const seatDepth = 0.44;
      const zWall = sg > 0 ? hw - wallT - 0.02 : -hw + wallT + 0.02;
      const zFront = sg > 0 ? zWall - seatDepth : zWall + seatDepth;
      const sz0 = Math.min(zWall, zFront);
      const sz1 = Math.max(zWall, zFront);
      bMatte.rgbHex(C_DARK).box(sa + 0.04, floorY, sz0 + (sg > 0 ? 0.06 : 0), sb - 0.04, floorY + 0.38, sz1 - (sg < 0 ? 0.06 : 0));
      bMatte.rgbHex(C_SEAT).box(sa, floorY + 0.38, sz0, sb, floorY + 0.48, sz1);
      const bz0 = sg > 0 ? zWall - 0.09 : zWall;
      const bz1 = sg > 0 ? zWall : zWall + 0.09;
      bMatte.rgbHex(C_SEAT).box(sa, floorY + 0.48, bz0, sb, sillY - 0.03, bz1);
      bMatte.rgbHex(C_METAL);
      for (const px of [sa + 0.03, sb - 0.03]) {
        bMatte.box(px - 0.02, floorY + 0.38, sz0, px + 0.02, floorY + 0.96, sz1);
        const poleZ = sg > 0 ? zFront + 0.04 : zFront - 0.04;
        bMatte.box(px - 0.02, floorY, poleZ - 0.02, px + 0.02, ceilY, poleZ + 0.02, 'ud');
      }
    }

    // 6. Overhead handrails & hanging hand straps
    const railZ = sg > 0 ? hw - 0.62 : -hw + 0.62;
    const railY = floorY + 2.04;
    bMatte.rgbHex(C_METAL).box(-hl + 1.1, railY - 0.016, railZ - 0.016, hl - 1.1, railY + 0.016, railZ + 0.016);
    for (let hx = -hl + 1.8; hx <= hl - 1.8; hx += 3.2) {
      bMatte.box(hx - 0.014, railY, railZ - 0.014, hx + 0.014, ceilY, railZ + 0.014, 'ud');
    }
    for (let sx = -hl + 1.6; sx <= hl - 1.6; sx += 1.35) {
      bStrap.box(sx - 0.012, railY - 0.24, railZ - 0.008, sx + 0.012, railY, railZ + 0.008);
      bStrap.box(sx - 0.052, railY - 0.32, railZ - 0.014, sx + 0.052, railY - 0.23, railZ + 0.014);
    }
  }

  // 7. Front & Rear bulkheads / Driver cab windshields / Open gangways
  for (const { side, isCab } of [{ side: -1, isCab: isRear }, { side: 1, isCab: isFront }]) {
    const ex0 = side > 0 ? hl - 0.14 : -hl;
    const ex1 = side > 0 ? hl : -hl + 0.14;
    if (isCab) {
      const wHalf = hw - 0.24;
      bMatte.rgbHex(C_BODY);
      bMatte.box(ex0, floorY, -hw, ex1, sillY + 0.04, hw);
      bMatte.box(ex0, winTopY - 0.04, -hw, ex1, roofY, hw);
      bMatte.box(ex0, sillY + 0.04, -hw, ex1, winTopY - 0.04, -wHalf);
      bMatte.box(ex0, sillY + 0.04, wHalf, ex1, winTopY - 0.04, hw);
      const nx0 = side > 0 ? hl : -hl - 0.02;
      const nx1 = side > 0 ? hl + 0.02 : -hl;
      bStripe.box(nx0, floorY + 0.22, -hw + 0.06, nx1, floorY + 0.56, hw - 0.06);
      const gx = side > 0 ? hl - 0.07 : -hl + 0.07;
      bGlass.box(gx - 0.01, sillY + 0.04, -wHalf, gx + 0.01, winTopY - 0.04, wHalf);
      const cx0 = side > 0 ? hl - 0.72 : -hl + 0.14;
      const cx1 = side > 0 ? hl - 0.14 : -hl + 0.72;
      bMatte.rgbHex(C_DARK).box(cx0, floorY, -wHalf + 0.06, cx1, floorY + 0.84, wHalf - 0.06);
      bLamp.rgbHex(0x88d8ff).box(side > 0 ? cx0 + 0.08 : cx1 - 0.24, floorY + 0.84, -0.45, side > 0 ? cx0 + 0.24 : cx1 - 0.08, floorY + 0.88, 0.45);
      bLamp.rgbHex(side > 0 ? 0xfff8e6 : 0xff2828);
      for (const lz of [-hw + 0.34, hw - 0.34]) {
        bLamp.box(side > 0 ? hl - 0.02 : -hl - 0.03, floorY + 0.30, lz - 0.16, side > 0 ? hl + 0.03 : -hl + 0.02, floorY + 0.46, lz + 0.16);
      }
    } else {
      const gHalf = 0.74;
      const gTop = floorY + 2.15;
      bMatte.rgbHex(C_BODY);
      bMatte.box(ex0, floorY, -hw, ex1, ceilY + 0.06, -gHalf);
      bMatte.box(ex0, floorY, gHalf, ex1, ceilY + 0.06, hw);
      bMatte.box(ex0, gTop, -gHalf, ex1, ceilY + 0.06, gHalf);
      const bx0 = side > 0 ? hl : -hl - 0.24;
      const bx1 = side > 0 ? hl + 0.24 : -hl;
      bMatte.rgbHex(C_DARK);
      bMatte.box(bx0, floorY - 0.02, -gHalf - 0.08, bx1, floorY + 0.02, gHalf + 0.08);
      bMatte.box(bx0, gTop, -gHalf - 0.08, bx1, gTop + 0.10, gHalf + 0.08);
      bMatte.box(bx0, floorY, -gHalf - 0.08, bx1, gTop, -gHalf);
      bMatte.box(bx0, floorY, gHalf, bx1, gTop, gHalf + 0.08);
    }
  }

  const addMesh = (bucket, mat, cast = false, receive = false, renderOrder = 0) => {
    const geo = bucket.toGeometry(THREE);
    if (!geo) return null;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = receive;
    m.frustumCulled = false;
    if (renderOrder) m.renderOrder = renderOrder;
    car.add(m);
    return m;
  };

  addMesh(bMatte, mats.matte, true, true);
  addMesh(bStripe, mats.stripe, false, false);
  addMesh(bFloor, mats.floor, false, true);
  addMesh(bLamp, mats.lamp, false, false);
  addMesh(bLcd, mats.lcd, false, false);
  addMesh(bGlass, mats.glass, false, false, 2);

  // Platform-side (+Z) sliding doors: 2 animated groups (negLeaf, posLeaf)
  const doorGroups = [];
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Group();
    const pGeo = bDoorPanel[i].toGeometry(THREE);
    if (pGeo) {
      const pm = new THREE.Mesh(pGeo, mats.door);
      pm.frustumCulled = false;
      g.add(pm);
    }
    const gGeo = bDoorGlass[i].toGeometry(THREE);
    if (gGeo) {
      const gm = new THREE.Mesh(gGeo, mats.glass);
      gm.frustumCulled = false;
      gm.renderOrder = 3;
      g.add(gm);
    }
    car.add(g);
    doorGroups.push(g);
  }

  const strapPivot = new THREE.Group();
  const railY = floorY + 2.04;
  strapPivot.position.set(0, railY, 0);
  const strapGeo = bStrap.toGeometry(THREE);
  if (strapGeo) {
    strapGeo.translate(0, -railY, 0);
    const sm = new THREE.Mesh(strapGeo, mats.strap);
    sm.frustumCulled = false;
    strapPivot.add(sm);
  }
  car.add(strapPivot);

  return { car, doorGroups, strapPivot };
}

/** Create a complete 3-car walk-in detailed train ('lrt' or 'metro'). */
export function createDetailedTrain(THREE, mode = 'lrt') {
  const spec = CABIN_SPECS[mode] || CABIN_SPECS.lrt;
  const isMetro = mode === 'metro';
  const lcd = createLcdDisplay(THREE);
  const floorTex = makeFloorTexture(THREE, isMetro);

  const mats = {
    matte: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.56,
      metalness: 0.14,
      emissive: spec.interiorEmissive,
      emissiveIntensity: spec.interiorEmissiveIntensity,
    }),
    stripe: new THREE.MeshStandardMaterial({ color: isMetro ? 0xd6336c : 0x2aa86b, roughness: 0.45, metalness: 0.1 }),
    floor: new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.82,
      metalness: 0.04,
      emissive: 0x20262e,
      emissiveIntensity: isMetro ? 0.45 : 0.2,
    }),
    door: new THREE.MeshStandardMaterial({
      color: isMetro ? 0xcfd6dd : 0xe4eaf0,
      roughness: 0.38,
      metalness: 0.35,
      emissive: 0x161c24,
      emissiveIntensity: isMetro ? 0.3 : 0.14,
    }),
    strap: new THREE.MeshStandardMaterial({
      color: 0xd8dee4,
      roughness: 0.55,
      metalness: 0.05,
      emissive: 0x222830,
      emissiveIntensity: isMetro ? 0.35 : 0.18,
    }),
    lamp: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glass: new THREE.MeshStandardMaterial({
      color: spec.glassColor,
      transparent: true,
      opacity: spec.glassOpacity,
      roughness: 0.08,
      metalness: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    lcd: lcd.mat,
  };

  const root = new THREE.Group();
  root.name = `detailed_${mode}_train`;
  root.visible = false;

  const cars = [];
  for (let i = 0; i < 3; i++) {
    const built = buildCarGroup(THREE, spec, mats, i);
    root.add(built.car);
    cars.push(built);
  }

  const cabinLight = new THREE.PointLight(isMetro ? 0xeef5ff : 0xfffaf0, isMetro ? 1.8 : 1.1, 22, 1.4);
  cabinLight.position.set(0, spec.ceilY - 0.35, 0);
  cars[1].car.add(cabinLight);

  let curRight = -1, curColor = '';

  function setLineColor(hexStr) {
    if (!hexStr || hexStr === curColor) return;
    curColor = hexStr;
    mats.stripe.color.set(hexStr);
  }

  function setDoors(_leftOpen, rightOpen) {
    const r = Math.max(0, Math.min(1, rightOpen));
    if (Math.abs(r - curRight) < 0.001) return;
    curRight = r;
    const dr = r * spec.doorSlide;
    for (let i = 0; i < 3; i++) {
      const dg = cars[i].doorGroups;
      dg[0].position.x = -dr;
      dg[1].position.x = dr;
    }
  }

  function setStrapSway(swayRad) {
    for (let i = 0; i < 3; i++) {
      cars[i].strapPivot.rotation.z = swayRad;
    }
  }

  function setNightFactor(nf) {
    const boost = isMetro ? 0 : (0.18 * nf);
    mats.matte.emissiveIntensity = spec.interiorEmissiveIntensity + boost;
    cabinLight.intensity = isMetro ? 1.8 : (0.9 + 0.9 * nf);
  }

  setDoors(0, 0);

  return {
    root,
    spec,
    cars,
    setLineColor,
    setDoors,
    setStrapSway,
    setNightFactor,
    updateDisplay: lcd.update,
  };
}

/**
 * Dark underground tunnel sleeve that surrounds the Metro train between stations.
 * Sized to HALF_L = 30 m so switching at station distance >= 74 m aligns cleanly with
 * the ±44 m hollow station portal walls without poking into lit station halls.
 */
export function createTunnelSleeve(THREE) {
  const root = new THREE.Group();
  root.name = 'metro_tunnel_sleeve';
  root.visible = false;

  const HALF_L = 30;
  const HW = 2.55;
  const H = 4.35;

  const matWall = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.06,
    emissive: 0x090b0e,
    emissiveIntensity: 0.42,
  });
  const matLamp = new THREE.MeshBasicMaterial({ color: 0x7b96b0 });

  const bShell = new Bucket(true);
  bShell.rgbHex(0x16191e);
  bShell.quad([-HALF_L, 0, HW], [HALF_L, 0, HW], [HALF_L, 0, -HW], [-HALF_L, 0, -HW], 0, 1, 0);
  bShell.quad([-HALF_L, H, -HW], [HALF_L, H, -HW], [HALF_L, H, HW], [-HALF_L, H, HW], 0, -1, 0);
  bShell.quad([HALF_L, 0, HW], [-HALF_L, 0, HW], [-HALF_L, H, HW], [HALF_L, H, HW], 0, 0, -1);
  bShell.quad([-HALF_L, 0, -HW], [HALF_L, 0, -HW], [HALF_L, H, -HW], [-HALF_L, H, -HW], 0, 0, 1);
  bShell.quad([HALF_L, 0, -HW], [HALF_L, 0, HW], [HALF_L, H, HW], [HALF_L, H, -HW], -1, 0, 0);
  bShell.quad([-HALF_L, 0, HW], [-HALF_L, 0, -HW], [-HALF_L, H, -HW], [-HALF_L, H, HW], 1, 0, 0);

  // Horizontal dark cable conduits along both tunnel walls
  bShell.rgbHex(0x2a313a);
  for (const sg of [-1, 1]) {
    const z0 = sg > 0 ? HW - 0.14 : -HW + 0.02;
    const z1 = sg > 0 ? HW - 0.02 : -HW + 0.14;
    for (const py of [1.25, 1.55, 1.85]) {
      bShell.box(-HALF_L + 1, py, z0, HALF_L - 1, py + 0.07, z1);
    }
  }
  const shellMesh = new THREE.Mesh(bShell.toGeometry(THREE), matWall);
  shellMesh.frustumCulled = false;
  root.add(shellMesh);

  // Repeating concrete ribs + dim tunnel lamps shifting at true train speed
  const SEG = 16;
  const mover = new THREE.Group();
  const bRibs = new Bucket(true);
  bRibs.rgbHex(0x22262e);
  const bLamps = new Bucket(false);
  for (let rx = -32; rx <= 32; rx += SEG) {
    bRibs.box(rx - 0.22, 0, -HW, rx + 0.22, H, -HW + 0.22);
    bRibs.box(rx - 0.22, 0, HW - 0.22, rx + 0.22, H, HW);
    bRibs.box(rx - 0.22, H - 0.24, -HW, rx + 0.22, H, HW);
    const lx = rx + SEG * 0.5;
    for (const sg of [-1, 1]) {
      const lz0 = sg > 0 ? HW - 0.18 : -HW + 0.08;
      const lz1 = sg > 0 ? HW - 0.08 : -HW + 0.18;
      bLamps.box(lx - 0.65, 3.35, lz0, lx + 0.65, 3.46, lz1);
    }
  }
  const ribMesh = new THREE.Mesh(bRibs.toGeometry(THREE), matWall);
  ribMesh.frustumCulled = false;
  const lampMesh = new THREE.Mesh(bLamps.toGeometry(THREE), matLamp);
  lampMesh.frustumCulled = false;
  mover.add(ribMesh, lampMesh);
  root.add(mover);

  function update(worldU, dir, worldX, worldY, worldZ, visible) {
    root.visible = visible;
    if (!visible) return;
    root.position.set(worldX, worldY, worldZ);
    root.rotation.y = dir > 0 ? 0 : Math.PI;
    const phase = (((worldU * dir) % SEG) + SEG) % SEG;
    mover.position.x = -phase;
  }

  return { root, update };
}
