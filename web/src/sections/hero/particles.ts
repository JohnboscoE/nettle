/**
 * Pure shape math for the hero particle animation. No three.js imports here:
 * everything is deterministic (seeded) and returns plain Float32Arrays.
 */

export type Stage = 0 | 1 | 2;
export const STAGE_COUNT = 3;

export const DESKS = ['A', 'B', 'C', 'D', 'E'] as const;
/** Node index of the central settlement pool (desks are 0..4). */
export const POOL = 5;

export interface Flow {
  from: number;
  to: number;
  amount: number; // USD
}

/** Obligations (debtor -> creditor), sample data from the design brief. */
export const OBLIGATIONS: readonly Flow[] = [
  { from: 0, to: 1, amount: 800_000 },
  { from: 1, to: 2, amount: 800_000 },
  { from: 2, to: 3, amount: 800_000 },
  { from: 3, to: 4, amount: 800_000 },
  { from: 4, to: 0, amount: 800_000 },
  { from: 0, to: 2, amount: 100_000 },
  { from: 3, to: 0, amount: 20_000 },
  { from: 1, to: 4, amount: 80_000 },
];

/** Net payments drawn through the pool. */
export const NET_FLOWS: readonly Flow[] = [
  { from: 0, to: POOL, amount: 80_000 },
  { from: 1, to: POOL, amount: 80_000 },
  { from: 3, to: POOL, amount: 20_000 },
  { from: POOL, to: 2, amount: 100_000 },
  { from: POOL, to: 4, amount: 80_000 },
];

export const GROSS_TOTAL = OBLIGATIONS.reduce((s, f) => s + f.amount, 0); // 4,200,000
/** What actually moves: everything paid into the pool. */
export const NET_TOTAL = NET_FLOWS.filter((f) => f.to === POOL).reduce((s, f) => s + f.amount, 0); // 180,000
export const REDUCTION_PCT = (1 - NET_TOTAL / GROSS_TOTAL) * 100; // 95.714...

export const COLORS = {
  amber: [0.961, 0.694, 0.298],
  mint: [0.369, 0.918, 0.831],
  cipher: [0.545, 0.584, 0.659],
} as const;

const NODE_PARTICLES = 90; // per node (5 desks + pool)
const NODE_TOTAL = NODE_PARTICLES * 6;
const NET_ACTIVE_FRACTION = 0.3;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Desk ring (slightly tilted) + pool at the origin. 6 xyz triples. */
export function nodePositions(): Float32Array {
  const out = new Float32Array(18);
  const R = 3.4;
  const tilt = 0.5;
  for (let k = 0; k < 5; k++) {
    const ang = Math.PI / 2 - (k * 2 * Math.PI) / 5;
    const x = R * Math.cos(ang);
    const y = R * Math.sin(ang);
    out[k * 3] = x;
    out[k * 3 + 1] = y * Math.cos(tilt);
    out[k * 3 + 2] = y * Math.sin(tilt);
  }
  return out; // pool = 0,0,0
}

/**
 * Quadratic bezier control points for each flow (9 floats: p0,p1,p2).
 * Gross: the five cycle arcs bow clearly OUTWARD from the ring; the three
 * cross obligations curve through the interior as chords so crossings show.
 */
export function curvesFor(flows: readonly Flow[], nodes: Float32Array, kind: 'gross' | 'net'): Float32Array {
  const out = new Float32Array(flows.length * 9);
  const CHORD_SIDE = [1, 1, -1]; // per cross obligation: which side the chord bows to
  flows.forEach((f, i) => {
    const a = [nodes[f.from * 3], nodes[f.from * 3 + 1], nodes[f.from * 3 + 2]];
    const b = [nodes[f.to * 3], nodes[f.to * 3 + 1], nodes[f.to * 3 + 2]];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    let c: number[];
    if (kind === 'gross' && f.amount >= 800_000) {
      const len = Math.hypot(mid[0], mid[1], mid[2]) || 1;
      const bulge = 1.9;
      c = [mid[0] + (mid[0] / len) * bulge, mid[1] + (mid[1] / len) * bulge, mid[2] + (mid[2] / len) * bulge];
    } else if (kind === 'gross') {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dl = Math.hypot(dx, dy) || 1;
      const side = CHORD_SIDE[(i - 5) % 3] * 2.4;
      c = [mid[0] * 0.2 - (dy / dl) * side, mid[1] * 0.2 + (dx / dl) * side, mid[2] * 0.2 + CHORD_SIDE[(i - 5) % 3] * 0.6];
    } else {
      const len = Math.hypot(mid[0], mid[1]) || 1;
      const lift = i % 2 ? 0.35 : -0.35;
      c = [mid[0] + (mid[0] / len) * 0.25, mid[1] + (mid[1] / len) * 0.25, mid[2] + lift];
    }
    out.set(a, i * 9);
    out.set(c, i * 9 + 3);
    out.set(b, i * 9 + 6);
  });
  return out;
}

export interface Model {
  n: number;
  nodes: Float32Array;
  grossCurves: Float32Array;
  netCurves: Float32Array;
  grossArc: Int16Array; // arc index, -1 = node particle
  netFlow: Int16Array; // flow index, -1 = dust, -2 = node particle
  t0: Float32Array;
  t1: Float32Array;
  speed: Float32Array;
  jit: Float32Array; // 3n, roughly gaussian in [-1,1]
  dir: Float32Array; // 3n unit vectors (cloud)
  cloudR: Float32Array;
  dust: Float32Array; // 3n
  bright: Float32Array;
  phase: Float32Array;
  delay: Float32Array; // morph stagger 0..1
}

function pick(cum: number[], u: number): number {
  for (let i = 0; i < cum.length; i++) if (u <= cum[i]) return i;
  return cum.length - 1;
}

export function createModel(n: number, seed = 1337): Model {
  const rnd = mulberry32(seed);
  const nodes = nodePositions();
  const m: Model = {
    n,
    nodes,
    grossCurves: curvesFor(OBLIGATIONS, nodes, 'gross'),
    netCurves: curvesFor(NET_FLOWS, nodes, 'net'),
    grossArc: new Int16Array(n),
    netFlow: new Int16Array(n),
    t0: new Float32Array(n),
    t1: new Float32Array(n),
    speed: new Float32Array(n),
    jit: new Float32Array(n * 3),
    dir: new Float32Array(n * 3),
    cloudR: new Float32Array(n),
    dust: new Float32Array(n * 3),
    bright: new Float32Array(n),
    phase: new Float32Array(n),
    delay: new Float32Array(n),
  };
  // gross arcs get a floor weight so the small cross obligations stay visible
  const cumulative = (flows: readonly Flow[], floor = 0) => {
    const wt = (f: Flow) => Math.max(f.amount, floor);
    const total = flows.reduce((s, f) => s + wt(f), 0);
    let acc = 0;
    return flows.map((f) => (acc += wt(f) / total));
  };
  const cumG = cumulative(OBLIGATIONS, 300_000);
  const cumN = cumulative(NET_FLOWS);
  const nodeTotal = Math.min(NODE_TOTAL, n);
  for (let i = 0; i < n; i++) {
    const isNode = i < nodeTotal;
    m.grossArc[i] = isNode ? -1 : pick(cumG, rnd());
    m.netFlow[i] = isNode ? -2 : rnd() < NET_ACTIVE_FRACTION ? pick(cumN, rnd()) : -1;
    m.t0[i] = rnd();
    m.t1[i] = rnd();
    m.speed[i] = 0.1 + rnd() * 0.07;
    for (let a = 0; a < 3; a++) m.jit[i * 3 + a] = rnd() + rnd() - 1;
    // uniform direction on a sphere
    const z = rnd() * 2 - 1;
    const th = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    m.dir[i * 3] = r * Math.cos(th);
    m.dir[i * 3 + 1] = r * Math.sin(th);
    m.dir[i * 3 + 2] = z;
    m.cloudR[i] = 2.3 + rnd() * 1.1;
    // dust: wide shell
    const dz = rnd() * 2 - 1;
    const dth = rnd() * Math.PI * 2;
    const dr = Math.sqrt(1 - dz * dz);
    const R = 3 + rnd() * 4.5;
    m.dust[i * 3] = dr * Math.cos(dth) * R;
    m.dust[i * 3 + 1] = dr * Math.sin(dth) * R;
    m.dust[i * 3 + 2] = dz * R;
    m.bright[i] = 0.55 + rnd() * 0.45;
    m.phase[i] = rnd() * Math.PI * 2;
    m.delay[i] = rnd();
  }
  return m;
}

function bezier(c: Float32Array, o: number, t: number, out: number[]): void {
  const u = 1 - t;
  const a = u * u;
  const b = 2 * u * t;
  const d = t * t;
  out[0] = a * c[o] + b * c[o + 3] + d * c[o + 6];
  out[1] = a * c[o + 1] + b * c[o + 4] + d * c[o + 7];
  out[2] = a * c[o + 2] + b * c[o + 5] + d * c[o + 8];
}

const MAX_AMOUNT = 800_000;
const widthFor = (amount: number) => 0.05 + 0.22 * Math.sqrt(amount / MAX_AMOUNT);

/**
 * Fill positions (xyz) and premultiplied colours (rgb; additive blending, so
 * brightness doubles as alpha) for one stage at `time` seconds.
 */
export function fillStage(m: Model, stage: Stage, time: number, pos: Float32Array, col: Float32Array): void {
  const p = [0, 0, 0];
  const amber = COLORS.amber;
  const mint = COLORS.mint;
  const cipher = COLORS.cipher;
  for (let i = 0; i < m.n; i++) {
    const i3 = i * 3;
    const br = m.bright[i];
    let x = 0, y = 0, z = 0, k = 0;
    let c: readonly number[] = amber;
    if (stage === 0) {
      if (i < NODE_TOTAL) {
        const node = Math.floor(i / NODE_PARTICLES);
        if (node === POOL) {
          k = 0;
        } else {
          x = m.nodes[node * 3] + m.jit[i3] * 0.16;
          y = m.nodes[node * 3 + 1] + m.jit[i3 + 1] * 0.16;
          z = m.nodes[node * 3 + 2] + m.jit[i3 + 2] * 0.16;
          k = 1.9;
        }
      } else {
        const arc = m.grossArc[i];
        const t = (m.t0[i] + m.speed[i] * time) % 1;
        bezier(m.grossCurves, arc * 9, t, p);
        const w = widthFor(OBLIGATIONS[arc].amount) * 0.7;
        x = p[0] + m.jit[i3] * w;
        y = p[1] + m.jit[i3 + 1] * w;
        z = p[2] + m.jit[i3 + 2] * w;
        // a pulse train travelling debtor -> creditor makes direction legible
        const wave = 0.5 + 0.5 * Math.cos(Math.PI * 2 * (3 * t - 0.5 * time));
        k = (0.4 + 0.75 * wave) * br;
      }
    } else if (stage === 1) {
      const sh = 1 + 0.06 * Math.sin(time * 1.4 + m.phase[i]);
      const r = m.cloudR[i] * sh;
      x = m.dir[i3] * r;
      y = m.dir[i3 + 1] * r;
      z = m.dir[i3 + 2] * r;
      // gentle swirl so the cloud reads as noise, not a static ball
      const sw = time * 0.15;
      const cs = Math.cos(sw), sn = Math.sin(sw);
      const rx = x * cs - z * sn;
      z = x * sn + z * cs;
      x = rx;
      c = [
        cipher[0] * 0.8 + amber[0] * 0.2,
        cipher[1] * 0.8 + amber[1] * 0.2,
        cipher[2] * 0.8 + amber[2] * 0.2,
      ];
      k = (0.3 + 0.35 * (0.5 + 0.5 * Math.sin(time * 2.1 + m.phase[i] * 3))) * br;
    } else {
      c = mint;
      const flow = m.netFlow[i];
      if (flow === -2) {
        const node = Math.floor(i / NODE_PARTICLES);
        const s = node === POOL ? 0.26 : 0.16;
        x = m.nodes[node * 3] + m.jit[i3] * s;
        y = m.nodes[node * 3 + 1] + m.jit[i3 + 1] * s;
        z = m.nodes[node * 3 + 2] + m.jit[i3 + 2] * s;
        k = node === POOL ? 1.9 : 1.7;
      } else if (flow >= 0) {
        const t = (m.t1[i] + m.speed[i] * time) % 1;
        bezier(m.netCurves, flow * 9, t, p);
        const w = widthFor(NET_FLOWS[flow].amount) * 0.9;
        x = p[0] + m.jit[i3] * w;
        y = p[1] + m.jit[i3 + 1] * w;
        z = p[2] + m.jit[i3 + 2] * w;
        const wave = 0.5 + 0.5 * Math.cos(Math.PI * 2 * (3 * t - 0.5 * time));
        k = (0.55 + 0.6 * wave) * br;
      } else {
        x = m.dust[i3] + Math.sin(time * 0.2 + m.phase[i]) * 0.15;
        y = m.dust[i3 + 1] + Math.cos(time * 0.17 + m.phase[i]) * 0.15;
        z = m.dust[i3 + 2];
        k = 0.035 * br;
      }
    }
    pos[i3] = x;
    pos[i3 + 1] = y;
    pos[i3 + 2] = z;
    col[i3] = c[0] * k;
    col[i3 + 1] = c[1] * k;
    col[i3 + 2] = c[2] * k;
  }
}

export interface StageTargets {
  positions: Float32Array;
  colors: Float32Array;
}

/** Deterministic snapshot (time = 0) of all three stages; equal particle count. */
export function stageTargets(n: number, seed = 1337): [StageTargets, StageTargets, StageTargets] {
  const m = createModel(n, seed);
  const mk = (s: Stage): StageTargets => {
    const positions = new Float32Array(n * 3);
    const colors = new Float32Array(n * 3);
    fillStage(m, s, 0, positions, colors);
    return { positions, colors };
  };
  return [mk(0), mk(1), mk(2)];
}

export const STAGES = [
  { key: 'tangle', label: 'Tangle', caption: 'Gross obligations · $4,200,000', color: '#f5b14c' },
  { key: 'encrypted', label: 'Encrypted', caption: 'Encrypted on-chain · nobody sees the graph', color: '#8b95a8' },
  { key: 'net', label: 'Net', caption: 'Net settlement · $180,000', color: '#5eead4' },
] as const;

export const HOLD_SECONDS = 4;
export const MORPH_SECONDS = 1.6;
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
