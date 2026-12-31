// Made by Farbod Yekta.
// Seismic Waveform & Structural Resonance Lab - structural dynamics engine.
// Planar shear-building model with optional roof tuned mass damper (TMD),
// Newmark-beta average-acceleration time integration, modal analysis (Jacobi),
// and elastic pseudo-acceleration response spectra.

export const G = 9.80665;

export interface BuildingParams {
  stories: number;
  storyHeight: number;
  floorMass: number;
  storyStiffness: number;
  dampingRatio: number;
  tmdEnabled: boolean;
  tmdMassRatio: number;
  tmdDamping: number;
  tmdTuning: number;
}

export interface GroundMotion {
  id: string;
  name: string;
  dt: number;
  acc: Float64Array;
  pga: number;
  duration: number;
}

export interface Model {
  n: number;
  stories: number;
  storyStiffness: number;
  M: number[];
  K: number[][];
  C: number[][];
  influence: number[];
  omega1: number;
  tmd?: { k: number; c: number; m: number };
}

export interface Response {
  dt: number;
  t: Float64Array;
  disp: Float64Array[];
  drift: Float64Array[];
  baseShear: Float64Array;
  peakDrift: number[];
  peakDisp: number[];
  peakRoof: number;
  peakBaseShear: number;
  peakTmdStroke: number;
  maxDrift: number;
}

export const DEFAULT_BUILDING: BuildingParams = {
  stories: 10, storyHeight: 3.6, floorMass: 420000, storyStiffness: 4.2e8,
  dampingRatio: 0.05, tmdEnabled: false, tmdMassRatio: 0.03, tmdDamping: 0.08, tmdTuning: 1.0,
};

function zeros(n: number, m: number): number[][] {
  return Array.from({ length: n }, () => new Array(m).fill(0));
}

/** Symmetric Jacobi eigenvalue algorithm. Eigenvalues ascending; eigenvectors are columns. */
export function jacobiEigen(Ain: number[][]): { values: number[]; vectors: number[][] } {
  const n = Ain.length;
  const A = Ain.map((r) => r.slice());
  const V = zeros(n, n);
  for (let i = 0; i < n; i++) V[i][i] = 1;
  for (let sweep = 0; sweep < 120; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] * A[p][q];
    if (off < 1e-24) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        const tt = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(tt * tt + 1);
        const s = tt * c;
        for (let k = 0; k < n; k++) {
          const akp = A[k][p], akq = A[k][q];
          A[k][p] = c * akp - s * akq;
          A[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = A[p][k], aqk = A[q][k];
          A[p][k] = c * apk - s * aqk;
          A[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = V[k][p], vkq = V[k][q];
          V[k][p] = c * vkp - s * vkq;
          V[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => A[a][a] - A[b][b]);
  return { values: idx.map((i) => A[i][i]), vectors: Array.from({ length: n }, (_, r) => idx.map((i) => V[r][i])) };
}

export function buildModel(p: BuildingParams): Model {
  const ns = p.stories;
  const Kb = zeros(ns, ns);
  for (let i = 0; i < ns; i++) {
    // DOF i is floor i+1; the spring of story i+1 connects floor i to floor i-1 (ground for i = 0).
    Kb[i][i] += p.storyStiffness;
    if (i > 0) { Kb[i - 1][i - 1] += p.storyStiffness; Kb[i][i - 1] -= p.storyStiffness; Kb[i - 1][i] -= p.storyStiffness; }
  }
  const bare = jacobiEigen(Kb.map((row) => row.map((v) => v / p.floorMass)));
  const omega1 = Math.sqrt(Math.max(bare.values[0], 1e-12));
  const omega2 = Math.sqrt(Math.max(bare.values[Math.min(1, ns - 1)], omega1 * omega1));

  const n = p.tmdEnabled ? ns + 1 : ns;
  const M = new Array(n).fill(p.floorMass);
  const K = zeros(n, n);
  for (let i = 0; i < ns; i++) for (let j = 0; j < ns; j++) K[i][j] = Kb[i][j];
  let tmd: Model['tmd'];
  const C = zeros(n, n);
  const z = p.dampingRatio;
  const a0 = (2 * z * omega1 * omega2) / (omega1 + omega2);
  const a1 = (2 * z) / (omega1 + omega2);
  for (let i = 0; i < ns; i++) {
    C[i][i] += a0 * p.floorMass;
    for (let j = 0; j < ns; j++) C[i][j] += a1 * Kb[i][j];
  }
  if (p.tmdEnabled) {
    const mt = p.tmdMassRatio * ns * p.floorMass;
    const wt = p.tmdTuning * omega1;
    const kt = mt * wt * wt;
    const ct = 2 * p.tmdDamping * mt * wt;
    M[ns] = mt;
    K[ns - 1][ns - 1] += kt; K[ns][ns] += kt; K[ns - 1][ns] -= kt; K[ns][ns - 1] -= kt;
    C[ns - 1][ns - 1] += ct; C[ns][ns] += ct; C[ns - 1][ns] -= ct; C[ns][ns - 1] -= ct;
    tmd = { k: kt, c: ct, m: mt };
  }
  return { n, stories: ns, storyStiffness: p.storyStiffness, M, K, C, influence: new Array(n).fill(1), omega1, tmd };
}

export interface Modes { omega: number[]; freq: number[]; period: number[]; shapes: number[][]; participation: number[]; massRatio: number[]; }

export function modalAnalysis(model: Model): Modes {
  const n = model.n;
  const A = zeros(n, n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) A[i][j] = model.K[i][j] / Math.sqrt(model.M[i] * model.M[j]);
  const e = jacobiEigen(A);
  const omega: number[] = [], shapes: number[][] = [], participation: number[] = [], massRatio: number[] = [];
  const totalMass = model.M.reduce((a, b) => a + b, 0);
  for (let m = 0; m < n; m++) {
    const w = Math.sqrt(Math.max(e.values[m], 0));
    const phi = e.vectors.map((row, i) => row[m] / Math.sqrt(model.M[i]));
    let L = 0, Mp = 0;
    for (let i = 0; i < n; i++) { L += phi[i] * model.M[i] * model.influence[i]; Mp += phi[i] * model.M[i] * phi[i]; }
    const roof = phi[model.stories - 1] || 1;
    omega.push(w);
    shapes.push(phi.map((v) => v / roof));
    participation.push(L / Mp);
    massRatio.push((L * L) / Mp / totalMass);
  }
  return { omega, freq: omega.map((w) => w / (2 * Math.PI)), period: omega.map((w) => (2 * Math.PI) / w), shapes, participation, massRatio };
}

function matVec(A: number[][], x: ArrayLike<number>): Float64Array {
  const out = new Float64Array(A.length);
  for (let i = 0; i < A.length; i++) { let s = 0; const r = A[i]; for (let j = 0; j < r.length; j++) s += r[j] * x[j]; out[i] = s; }
  return out;
}

export function solve(Ain: number[][], bin: ArrayLike<number>): Float64Array {
  const n = Ain.length;
  const A = Ain.map((r, i) => [...r, bin[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = A[r][n];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}

/** Newmark average-acceleration (beta = 1/4, gamma = 1/2) integration. */
export function simulate(model: Model, gm: GroundMotion, storyHeight: number): Response {
  const n = model.n, N = gm.acc.length, dt = gm.dt;
  const beta = 0.25, gamma = 0.5;
  const c1 = 1 / (beta * dt * dt), c2 = gamma / (beta * dt);
  const Keff = zeros(n, n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) Keff[i][j] = model.K[i][j] + (i === j ? c1 * model.M[i] : 0) + c2 * model.C[i][j];
  let u: ArrayLike<number> = new Float64Array(n);
  let v: ArrayLike<number> = new Float64Array(n);
  const P0 = new Float64Array(n);
  for (let i = 0; i < n; i++) P0[i] = -model.M[i] * model.influence[i] * gm.acc[0];
  let a: ArrayLike<number> = solve(model.M.map((m, i) => Array.from({ length: n }, (_, j) => (i === j ? m : 0))), P0);
  const disp = Array.from({ length: n }, () => new Float64Array(N));
  const t = new Float64Array(N);
  for (let s = 1; s < N; s++) {
    t[s] = s * dt;
    const rhs = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      rhs[i] = -model.M[i] * model.influence[i] * gm.acc[s] + model.M[i] * (c1 * u[i] + v[i] / (beta * dt) + (1 / (2 * beta) - 1) * a[i]);
    }
    const tmp = new Float64Array(n);
    for (let i = 0; i < n; i++) tmp[i] = c2 * u[i] + (gamma / beta - 1) * v[i] + dt * (gamma / (2 * beta) - 1) * a[i];
    const Cd = matVec(model.C, tmp);
    for (let i = 0; i < n; i++) rhs[i] += Cd[i];
    const un = solve(Keff, rhs);
    const an = new Float64Array(n), vn = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      an[i] = c1 * (un[i] - u[i]) - v[i] / (beta * dt) - (1 / (2 * beta) - 1) * a[i];
      vn[i] = v[i] + dt * ((1 - gamma) * a[i] + gamma * an[i]);
    }
    u = un; v = vn; a = an;
    for (let i = 0; i < n; i++) disp[i][s] = un[i];
  }
  const ns = model.stories;
  const drift = Array.from({ length: ns }, () => new Float64Array(N));
  const peakDrift = new Array(ns).fill(0), peakDisp = new Array(ns).fill(0);
  const baseShear = new Float64Array(N);
  let peakRoof = 0, peakBaseShear = 0, peakTmdStroke = 0;
  for (let s = 0; s < N; s++) {
    for (let i = 0; i < ns; i++) {
      const below = i === 0 ? 0 : disp[i - 1][s];
      drift[i][s] = (disp[i][s] - below) / storyHeight;
      peakDrift[i] = Math.max(peakDrift[i], Math.abs(drift[i][s]));
      peakDisp[i] = Math.max(peakDisp[i], Math.abs(disp[i][s]));
    }
    baseShear[s] = model.storyStiffness * disp[0][s];
    peakBaseShear = Math.max(peakBaseShear, Math.abs(baseShear[s]));
    peakRoof = Math.max(peakRoof, Math.abs(disp[ns - 1][s]));
    if (n > ns) peakTmdStroke = Math.max(peakTmdStroke, Math.abs(disp[ns][s] - disp[ns - 1][s]));
  }
  return { dt, t, disp, drift, baseShear, peakDrift, peakDisp, peakRoof, peakBaseShear, peakTmdStroke, maxDrift: Math.max(...peakDrift) };
}

// ---------------------------------------------------------------- ground motions

function mulberry32(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r: () => number) {
  const u = Math.max(r(), 1e-12), v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export interface RecordSpec { id: string; name: string; duration: number; pga: number; fg: number; zg: number; t1: number; t2: number; seed: number; pro: boolean; note: string; }

/** Synthetic spectrum-compatible accelerograms shaped after well-known records (not the recorded traces themselves). */
export const RECORDS: RecordSpec[] = [
  { id: 'elcentro', name: 'El Centro 1940 (synthetic)', duration: 32, pga: 0.32, fg: 2.4, zg: 0.45, t1: 2.0, t2: 11, seed: 1940, pro: false, note: 'Imperial Valley, firm soil' },
  { id: 'kobe', name: 'Kobe 1995 (synthetic)', duration: 24, pga: 0.82, fg: 1.4, zg: 0.35, t1: 3.0, t2: 9, seed: 1995, pro: true, note: 'Near-fault pulse, JMA' },
  { id: 'northridge', name: 'Northridge 1994 (synthetic)', duration: 28, pga: 0.57, fg: 2.0, zg: 0.4, t1: 2.5, t2: 10, seed: 1994, pro: true, note: 'Sylmar station character' },
  { id: 'sweep', name: 'Harmonic sweep 0.2–5 Hz', duration: 40, pga: 0.25, fg: 0, zg: 0, t1: 0, t2: 0, seed: 7, pro: false, note: 'Resonance search' },
];

function envelope(t: number, t1: number, t2: number, T: number) {
  if (t < t1) return (t / t1) * (t / t1);
  if (t < t2) return 1;
  return Math.exp(-0.35 * (t - t2) * (3 / Math.max(T - t2, 1)) * 3);
}

export function makeRecord(spec: RecordSpec, dt = 0.01, scale = 1): GroundMotion {
  const N = Math.round(spec.duration / dt) + 1;
  const acc = new Float64Array(N);
  if (spec.id === 'sweep') {
    const f0 = 0.2, f1 = 5.0;
    for (let i = 0; i < N; i++) {
      const t = i * dt;
      const k = (f1 - f0) / spec.duration;
      const phase = 2 * Math.PI * (f0 * t + 0.5 * k * t * t);
      const ramp = Math.min(1, t / 2) * Math.min(1, (spec.duration - t) / 2);
      acc[i] = Math.sin(phase) * ramp;
    }
  } else {
    const r = mulberry32(spec.seed);
    // Kanai-Tajimi filtered white noise (second-order ground filter) shaped by a Jennings envelope.
    const wg = 2 * Math.PI * spec.fg, zg = spec.zg;
    let x = 0, xd = 0;
    const h = dt;
    for (let i = 0; i < N; i++) {
      const w = gauss(r);
      const xdd = w - 2 * zg * wg * xd - wg * wg * x;
      xd += h * xdd; x += h * xd;
      const t = i * dt;
      acc[i] = (2 * zg * wg * xd + wg * wg * x) * envelope(t, spec.t1, spec.t2, spec.duration);
    }
    // baseline correction: remove mean and linear trend
    let mean = 0;
    for (let i = 0; i < N; i++) mean += acc[i];
    mean /= N;
    for (let i = 0; i < N; i++) acc[i] -= mean;
  }
  let peak = 0;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(acc[i]));
  const target = spec.pga * G * scale;
  for (let i = 0; i < N; i++) acc[i] *= target / (peak || 1);
  return { id: spec.id, name: spec.name, dt, acc, pga: spec.pga * scale, duration: spec.duration };
}

/** Elastic pseudo-acceleration spectrum Sa(T) in g for  damping ratio z. */
export function responseSpectrum(gm: GroundMotion, periods: number[], z = 0.05): number[] {
  const dt = gm.dt, N = gm.acc.length;
  return periods.map((T) => {
    if (T <= 0) return gm.pga;
    const w = (2 * Math.PI) / T;
    const beta = 0.25, gamma = 0.5;
    const k = w * w, c = 2 * z * w;
    const c1 = 1 / (beta * dt * dt), c2 = gamma / (beta * dt);
    const keff = k + c1 + c2 * c;
    let u = 0, v = 0, a = -gm.acc[0];
    let umax = 0;
    for (let s = 1; s < N; s++) {
      const rhs = -gm.acc[s] + (c1 * u + v / (beta * dt) + (1 / (2 * beta) - 1) * a) + c * (c2 * u + (gamma / beta - 1) * v + dt * (gamma / (2 * beta) - 1) * a);
      const un = rhs / keff;
      const an = c1 * (un - u) - v / (beta * dt) - (1 / (2 * beta) - 1) * a;
      v = v + dt * ((1 - gamma) * a + gamma * an);
      a = an; u = un;
      umax = Math.max(umax, Math.abs(u));
    }
    return (w * w * umax) / G;
  });
}

export function spectrumPeriods(count = 60, tMin = 0.05, tMax = 4): number[] {
  return Array.from({ length: count }, (_, i) => tMin * Math.pow(tMax / tMin, i / (count - 1)));
}
