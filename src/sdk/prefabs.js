import * as THREE from 'three';
import { createFrame } from './geo.js';

const CYL8 = new THREE.CylinderGeometry(1, 1, 1, 8);
const ICO0 = new THREE.IcosahedronGeometry(1, 0);

function emitCyl(acc, f, matKey, lx, y0, lz, r, h, color) {
  const [wx, wy, wz] = f.toWorld(lx, y0 + h * 0.5, lz);
  acc.addGeo(matKey, CYL8, { x: wx, y: wy, z: wz, ry: f.rot, sx: r, sy: h, sz: r }, color);
}

function emitBall(acc, f, matKey, lx, cy, lz, r, sy, color) {
  const [wx, wy, wz] = f.toWorld(lx, cy, lz);
  acc.addGeo(matKey, ICO0, { x: wx, y: wy, z: wz, ry: f.rot + 0.4, sx: r, sy: r * sy, sz: r }, color);
}

export const PREFABS = {
  bench(acc, f, opts = {}) {
    const length = opts.length ?? 1.6;
    const depth = opts.depth ?? 0.52;
    const seatH = opts.seatH ?? 0.44;
    const backH = opts.backH ?? 0.84;
    const woodCol = opts.color ?? 0x9c6b3f;
    const legCol = opts.legColor ?? 0x454c54;
    const hw = length * 0.5, hd = depth * 0.5;

    acc.box('vertexSolid', -hw + 0.12, 0, -hd + 0.04, -hw + 0.2, seatH - 0.04, hd - 0.04, { color: legCol, frame: f });
    acc.box('vertexSolid', hw - 0.2, 0, -hd + 0.04, hw - 0.12, seatH - 0.04, hd - 0.04, { color: legCol, frame: f });
    acc.box('vertexSolid', -hw, seatH - 0.05, -hd, hw, seatH, hd, { color: woodCol, frame: f });
    acc.box('vertexSolid', -hw, seatH + 0.08, -hd, hw, backH, -hd + 0.06, { color: woodCol, frame: f });

    return { colliders: [{ ...f.aabb(-hw, 0, -hd, hw, backH, hd), role: opts.role ?? 'prop' }] };
  },

  streetLamp(acc, f, opts = {}) {
    const height = opts.height ?? 4.6;
    const armLen = opts.armLen ?? 0.9;
    const poleCol = opts.poleColor ?? 0x3b4248;
    const lampCol = opts.lampColor ?? 0xfff0c8;

    acc.box('vertexSolid', -0.14, 0, -0.14, 0.14, 0.25, 0.14, { color: poleCol, frame: f });
    emitCyl(acc, f, 'vertexSolid', 0, 0.25, 0, 0.07, height - 0.25, poleCol);
    acc.box('vertexSolid', -0.05, height - 0.12, 0, 0.05, height - 0.02, armLen, { color: poleCol, frame: f });
    acc.box('vertexSolid', -0.14, height - 0.16, armLen - 0.2, 0.14, height - 0.04, armLen + 0.2, { color: poleCol, frame: f });
    acc.box('vertexEmissive', -0.11, height - 0.19, armLen - 0.16, 0.11, height - 0.15, armLen + 0.16, { color: lampCol, frame: f });

    return { colliders: [{ ...f.aabb(-0.18, 0, -0.18, 0.18, height, 0.18), role: opts.role ?? 'prop' }] };
  },

  bollard(acc, f, opts = {}) {
    const height = opts.height ?? 0.85;
    const radius = opts.radius ?? 0.1;
    const color = opts.color ?? 0x4a525a;
    const stripeColor = opts.stripeColor ?? 0xf0c040;

    emitCyl(acc, f, 'vertexSolid', 0, 0, 0, radius, height - 0.16, color);
    emitCyl(acc, f, 'vertexEmissive', 0, height - 0.16, 0, radius * 1.03, 0.08, stripeColor);
    emitCyl(acc, f, 'vertexSolid', 0, height - 0.08, 0, radius, 0.08, color);

    return { colliders: [{ ...f.aabb(-radius, 0, -radius, radius, height, radius), role: opts.role ?? 'prop' }] };
  },

  vendingMachine(acc, f, opts = {}) {
    const width = opts.width ?? 1.1;
    const depth = opts.depth ?? 0.72;
    const height = opts.height ?? 1.92;
    const color = opts.color ?? 0x2b6cb0;
    const hw = width * 0.5, hd = depth * 0.5;

    acc.box('vertexSolid', -hw, 0, -hd, hw, height, hd - 0.03, { color, frame: f });
    acc.box('vertexSolid', -hw + 0.08, 0.12, hd - 0.03, hw - 0.08, 0.42, hd + 0.01, { color: 0x22262a, frame: f });
    acc.box('vertexEmissive', -hw + 0.1, 0.65, hd - 0.03, hw - 0.1, height - 0.15, hd + 0.01, { color: 0xdbeafe, frame: f });

    return { colliders: [{ ...f.aabb(-hw, 0, -hd, hw, height, hd), role: opts.role ?? 'prop' }] };
  },

  guardRail(acc, f, opts = {}) {
    const length = opts.length ?? 2.4;
    const height = opts.height ?? 0.95;
    const posts = Math.max(2, opts.posts ?? 3);
    const color = opts.color ?? 0xd0d5da;
    const hw = length * 0.5;

    for (let i = 0; i < posts; i++) {
      const px = -hw + 0.06 + ((length - 0.12) * i) / (posts - 1);
      acc.box('vertexSolid', px - 0.035, 0, -0.035, px + 0.035, height, 0.035, { color, frame: f });
    }
    acc.box('vertexSolid', -hw, height - 0.08, -0.04, hw, height, 0.04, { color, frame: f });
    acc.box('vertexSolid', -hw, height * 0.5, -0.03, hw, height * 0.56, 0.03, { color, frame: f });

    return { colliders: [{ ...f.aabb(-hw, 0, -0.08, hw, height, 0.08), role: opts.role ?? 'prop' }] };
  },

  treeSimple(acc, f, opts = {}) {
    const trunkH = opts.trunkH ?? 2.1;
    const trunkR = opts.trunkR ?? 0.16;
    const canopyR = opts.canopyR ?? 1.35;
    const trunkColor = opts.trunkColor ?? 0x6b4c35;
    const leafColor = opts.leafColor ?? 0x4d8240;

    emitCyl(acc, f, 'vertexSolid', 0, 0, 0, trunkR, trunkH, trunkColor);
    emitBall(acc, f, 'vertexSolid', 0, trunkH + canopyR * 0.65, 0, canopyR, 0.95, leafColor);
    emitBall(acc, f, 'vertexSolid', canopyR * 0.25, trunkH + canopyR * 1.15, -canopyR * 0.15, canopyR * 0.72, 0.9, leafColor);

    const cr = trunkR * 1.4;
    return { colliders: [{ ...f.aabb(-cr, 0, -cr, cr, trunkH, cr), role: opts.role ?? 'prop' }] };
  },

  stairRun(acc, f, opts = {}) {
    const steps = Math.max(1, opts.steps ?? 10);
    const width = opts.width ?? 2.4;
    const rise = opts.rise ?? 0.18;
    const run = opts.run ?? 0.30;
    const color = opts.color ?? 0xb8bcc0;
    const nosingColor = opts.nosingColor ?? 0x50565c;
    const hw = width * 0.5;
    const colliders = [];

    for (let i = 0; i < steps; i++) {
      const y0 = i * rise;
      const y1 = (i + 1) * rise;
      const z0 = i * run;
      const z1 = (i + 1) * run;
      const baseBottom = i === 0 ? 0 : Math.max(0, y0 - rise);
      acc.box('vertexSolid', -hw, baseBottom, z0, hw, y1, z1, { color, frame: f });
      acc.box('vertexSolid', -hw, y1 - 0.02, z0, hw, y1 + 0.002, z0 + Math.min(0.04, run * 0.25), { color: nosingColor, frame: f });
      colliders.push({ ...f.aabb(-hw, y0, z0, hw, y1, z1), role: 'stair' });
    }

    return { colliders };
  },

  escalatorRun(acc, f, opts = {}) {
    const steps = Math.max(1, opts.steps ?? 16);
    const width = opts.width ?? 1.2;
    const rise = opts.rise ?? 0.20;
    const run = opts.run ?? 0.32;
    const balustradeW = opts.balustradeW ?? 0.14;
    const balustradeH = opts.balustradeH ?? 0.92;
    const metalColor = opts.metalColor ?? 0x76808a;
    const stepColor = opts.stepColor ?? 0x4b5259;
    const hw = width * 0.5;
    const colliders = [];

    for (let i = 0; i < steps; i++) {
      const y0 = i * rise;
      const y1 = (i + 1) * rise;
      const z0 = i * run;
      const z1 = (i + 1) * run;
      const baseBottom = i === 0 ? 0 : Math.max(0, y0 - rise * 1.2);

      acc.box('metal', -hw, baseBottom, z0, hw, y1, z1, { color: stepColor, frame: f });
      colliders.push({ ...f.aabb(-hw, y0, z0, hw, y1, z1), role: 'stair' });

      for (const side of [-1, 1]) {
        const bx0 = side < 0 ? -hw - balustradeW : hw;
        const bx1 = side < 0 ? -hw : hw + balustradeW;
        acc.box('metal', bx0, baseBottom, z0, bx1, y1 + 0.32, z1, { color: metalColor, frame: f });
        acc.box('glass', bx0 + 0.03, y1 + 0.32, z0, bx1 - 0.03, y1 + balustradeH - 0.08, z1, { color: 0xffffff, frame: f });
        acc.box('vertexSolid', bx0, y1 + balustradeH - 0.08, z0, bx1, y1 + balustradeH, z1, { color: 0x22262a, frame: f });
      }
    }

    const totalY = steps * rise + balustradeH;
    const totalZ = steps * run;
    colliders.push({ ...f.aabb(-hw - balustradeW, 0, 0, -hw, totalY, totalZ), role: 'wall' });
    colliders.push({ ...f.aabb(hw, 0, 0, hw + balustradeW, totalY, totalZ), role: 'wall' });

    return { colliders };
  },

  counter(acc, f, opts = {}) {
    const width = opts.width ?? 2.4;
    const depth = opts.depth ?? 0.75;
    const height = opts.height ?? 1.05;
    const bodyColor = opts.bodyColor ?? 0xd8d2c5;
    const topColor = opts.topColor ?? 0x5c4632;
    const hw = width * 0.5, hd = depth * 0.5;

    acc.box('vertexSolid', -hw + 0.04, 0, -hd + 0.04, hw - 0.04, height - 0.06, hd - 0.04, { color: bodyColor, frame: f });
    acc.box('vertexSolid', -hw, height - 0.06, -hd, hw, height, hd, { color: topColor, frame: f });

    return { colliders: [{ ...f.aabb(-hw, 0, -hd, hw, height, hd), role: opts.role ?? 'prop' }] };
  },

  shelf(acc, f, opts = {}) {
    const width = opts.width ?? 1.8;
    const depth = opts.depth ?? 0.48;
    const height = opts.height ?? 2.0;
    const levels = Math.max(2, opts.levels ?? 4);
    const frameColor = opts.frameColor ?? 0x3b4248;
    const boardColor = opts.boardColor ?? 0xc49a6c;
    const hw = width * 0.5, hd = depth * 0.5;

    for (const sx of [-hw + 0.025, hw - 0.025]) {
      for (const sz of [-hd + 0.025, hd - 0.025]) {
        acc.box('vertexSolid', sx - 0.025, 0, sz - 0.025, sx + 0.025, height, sz + 0.025, { color: frameColor, frame: f });
      }
    }
    acc.box('vertexSolid', -hw + 0.03, 0.05, -hd, hw - 0.03, height - 0.05, -hd + 0.02, { color: frameColor, frame: f });
    for (let i = 0; i < levels; i++) {
      const sy = 0.14 + ((height - 0.28) * i) / (levels - 1);
      acc.box('vertexSolid', -hw + 0.02, sy - 0.025, -hd + 0.02, hw - 0.02, sy + 0.015, hd - 0.01, { color: boardColor, frame: f });
    }

    return { colliders: [{ ...f.aabb(-hw, 0, -hd, hw, height, hd), role: opts.role ?? 'prop' }] };
  },
};

/**
 * Place a parametric prefab inside `frame` at local `pose` ({ x, y, z, rot }) and emit geometry into `acc`.
 * Returns `{ colliders }` with world-space AABBs `{ minX, maxX, minZ, maxZ, y0, y1, role }`.
 */
export function placePrefab(kind, acc, frame, pose = {}, opts = {}) {
  const fn = PREFABS[kind];
  if (!fn) throw new Error(`Unknown prefab: ${kind}`);
  const baseFrame = frame || createFrame();
  const px = pose.x ?? 0, py = pose.y ?? 0, pz = pose.z ?? 0;
  const [wx, wy, wz] = baseFrame.toWorld(px, py, pz);
  const subFrame = createFrame({
    x: wx,
    y: wy,
    z: wz,
    rot: baseFrame.rot + (pose.rot ?? pose.ry ?? 0),
  });
  return fn(acc, subFrame, opts);
}
