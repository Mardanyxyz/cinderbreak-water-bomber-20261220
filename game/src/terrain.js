// The valley of Lake Miren: an analytic heightfield (no assets), the lake,
// the Brighthollow strip, the village, pine stands and the fire cells.
// Deterministic from a seed so a sortie can be replayed and tested headlessly.
import { WORLD, clamp, lerp, smoothstep } from "./config.js";

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// Value noise on a coarse lattice, bilinearly smoothed; two octaves are plenty
// at chase-camera distance and keep the ridge silhouettes readable.
const lattice = new Map();
function latticeValue(ix, iz, seed) {
  const key = (ix * 73856093) ^ (iz * 19349663) ^ (seed * 83492791);
  let v = lattice.get(key);
  if (v === undefined) {
    let h = key >>> 0;
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    h = Math.imul(h ^ (h >>> 13), 3266489917);
    v = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    if (lattice.size > 60000) lattice.clear();
    lattice.set(key, v);
  }
  return v;
}
export function valueNoise(x, z, scale, seed) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = latticeValue(ix, iz, seed), b = latticeValue(ix + 1, iz, seed);
  const c = latticeValue(ix, iz + 1, seed), d = latticeValue(ix + 1, iz + 1, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}

export function lakeFactor(x, z) {
  const { lake } = WORLD;
  const dx = (x - lake.x) / lake.rx, dz = (z - lake.z) / lake.rz;
  return Math.sqrt(dx * dx + dz * dz); // <1 is open water
}
export function isOverLake(x, z) { return lakeFactor(x, z) < 0.97; }

export function runwayLocal(x, z) {
  const r = WORLD.runway;
  return { along: z - r.z, across: x - r.x }; // strip runs due north
}
export function isOverRunway(x, z, pad = 0) {
  const r = WORLD.runway, p = runwayLocal(x, z);
  return Math.abs(p.along) < r.length / 2 + pad && Math.abs(p.across) < r.width / 2 + pad;
}

// Height in metres. Ridges rise east and north, the lake basin is carved flat,
// the strip and village sit on graded benches so landings read fairly.
export function terrainHeight(x, z) {
  const east = smoothstep(300, 2900, x);
  const north = smoothstep(900, 3000, z);
  const west = smoothstep(-2100, -3100, x);
  let h = 26
    + east * east * 620 + north * north * 540 + west * west * 380
    + valueNoise(x, z, 1500, 7) * 210
    + valueNoise(x, z, 520, 13) * 88
    + valueNoise(x, z, 170, 29) * 22;
  h += Math.max(0, valueNoise(x + 900, z - 400, 900, 41) - 0.62) * 520; // craggy shoulders
  const lf = lakeFactor(x, z);
  if (lf < 1.35) h = lerp(-14, h, smoothstep(0.92, 1.35, lf));
  const rp = runwayLocal(x, z);
  const rDist = Math.max(Math.abs(rp.along) - WORLD.runway.length / 2, Math.abs(rp.across) - 90);
  if (rDist < 260) h = lerp(WORLD.runway.surfaceY, h, smoothstep(0, 260, rDist));
  const v = WORLD.village;
  const vDist = Math.hypot(x - v.x, z - v.z);
  if (vDist < 560) h = lerp(150, h, smoothstep(240, 560, vDist));
  return h;
}
export function groundHeight(x, z) {
  return Math.max(terrainHeight(x, z), isOverLake(x, z) ? WORLD.lake.surfaceY : -999);
}
export function terrainSlope(x, z) {
  const e = 26;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

// Pine stands: precomputed points the renderer billboards; density follows
// altitude and slope so the forest stops where the rock starts.
export function buildForest(seed = 1234, count = 5200) {
  const rng = makeRng(seed), trees = [];
  let guard = 0;
  while (trees.length < count && guard++ < count * 14) {
    const x = (rng() * 2 - 1) * 3050, z = (rng() * 2 - 1) * 3050;
    const h = terrainHeight(x, z);
    if (h < 14 || h > 560 || isOverLake(x, z) || isOverRunway(x, z, 70)) continue;
    const v = WORLD.village;
    if (Math.hypot(x - v.x, z - v.z) < 300) continue;
    if (terrainSlope(x, z) > 0.85) continue;
    if (valueNoise(x, z, 700, 53) < 0.34) continue; // clearings and meadows
    trees.push({ x, z, y: h, s: 0.75 + rng() * 0.9, tone: rng() });
  }
  return trees;
}

export function buildVillage(seed = 99) {
  const rng = makeRng(seed), houses = [], v = WORLD.village;
  for (let i = 0; i < 46; i++) {
    const a = rng() * Math.PI * 2, r = 40 + Math.pow(rng(), 0.7) * 250;
    const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r * 0.8;
    houses.push({ x, z, y: terrainHeight(x, z), w: 16 + rng() * 14, d: 13 + rng() * 10,
      h: 9 + rng() * 7, rot: rng() * Math.PI, tone: rng(), lit: rng() > 0.45 });
  }
  return houses;
}

// Fire cells for a sortie: a broken front on the east ridge, walking west
// (toward the village and the lake) when the spread timer fires.
export function buildFireCells(mission, seed = 2026) {
  const rng = makeRng(seed + mission.cells * 131), cells = [];
  const c = WORLD.fireRidge;
  for (let i = 0; i < mission.cells; i++) {
    const t = mission.cells === 1 ? 0.5 : i / (mission.cells - 1);
    const x = c.x + (rng() - 0.5) * mission.cellSpread * 0.55 - t * 160;
    const z = c.z + (t - 0.5) * mission.cellSpread * 1.7 + (rng() - 0.5) * 190;
    cells.push({
      id: i, x, z, y: terrainHeight(x, z),
      intensity: 62 + rng() * 38, radius: 105 + rng() * 55,
      out: false, smoulder: 0, phase: rng() * Math.PI * 2,
    });
  }
  return cells;
}

export function nearestLiveCell(cells, x, z) {
  let best = null, bestD = Infinity;
  for (const cell of cells) {
    if (cell.out) continue;
    const d = Math.hypot(cell.x - x, cell.z - z);
    if (d < bestD) { bestD = d; best = cell; }
  }
  return best ? { cell: best, distance: bestD } : null;
}

export function clampToWorld(p) {
  const lim = WORLD.size / 2 - 120;
  p.x = clamp(p.x, -lim, lim);
  p.z = clamp(p.z, -lim, lim);
}
