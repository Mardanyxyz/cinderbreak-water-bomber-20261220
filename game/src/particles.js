// One particle pool for smoke, flame tongues, scoop spray, the drop plume,
// embers and splash rings. World-space, billboarded by the renderer.
import { makeRng } from "./terrain.js";

export class ParticlePool {
  constructor(capacity = 2600, seed = 7) {
    this.items = [];
    this.capacity = capacity;
    this.rng = makeRng(seed);
  }
  spawn(kind, x, y, z, vx, vy, vz, life, size, grow = 0) {
    if (this.items.length >= this.capacity) this.items.shift();
    this.items.push({ kind, x, y, z, vx, vy, vz, life, maxLife: life,
      size, grow, phase: this.rng() * Math.PI * 2 });
  }
  burst(kind, x, y, z, count, spread, up, life, size, grow = 0) {
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2, r = this.rng() * spread;
      this.spawn(kind, x + Math.cos(a) * r * 0.3, y + this.rng() * 4, z + Math.sin(a) * r * 0.3,
        Math.cos(a) * r, up * (0.6 + this.rng() * 0.8), Math.sin(a) * r,
        life * (0.6 + this.rng() * 0.7), size * (0.7 + this.rng() * 0.7), grow);
    }
  }
  step(dt, windX, windZ) {
    const keep = [];
    for (const p of this.items) {
      p.life -= dt;
      if (p.life <= 0) continue;
      const drag = p.kind === "smoke" || p.kind === "steam" ? 0.25 : 0.6;
      p.vx += (windX - p.vx) * drag * dt;
      p.vz += (windZ - p.vz) * drag * dt;
      if (p.kind === "drop" || p.kind === "spray") p.vy -= 26 * dt;
      if (p.kind === "smoke") p.vy += 2.2 * dt;
      if (p.kind === "flame") p.vy += 6 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt;
      keep.push(p);
    }
    this.items = keep;
  }
  clear() { this.items = []; }
}

// Ambient emitters the director calls each frame: fire columns that lean with
// the wind, steam where a cell just died, spray off the scoop probes.
export function emitFireColumn(pool, cell, dt, windX, windZ, rng) {
  const rate = cell.intensity / 100;
  if (rng() < rate * dt * 26) {
    pool.spawn("flame", cell.x + (rng() - 0.5) * cell.radius * 1.1, cell.y + 4,
      cell.z + (rng() - 0.5) * cell.radius * 1.1,
      windX * 0.4, 15 + rng() * 17, windZ * 0.4, 0.75 + rng() * 0.6,
      15 + rng() * 20, -8);
  }
  if (rng() < rate * dt * 15) {
    pool.spawn("smoke", cell.x + (rng() - 0.5) * cell.radius, cell.y + 34 + rng() * 26,
      cell.z + (rng() - 0.5) * cell.radius,
      windX * 0.8, 11 + rng() * 8, windZ * 0.8, 4.5 + rng() * 3.5,
      34 + rng() * 30, 15);
  }
  if (rng() < rate * dt * 20) {
    pool.spawn("ember", cell.x + (rng() - 0.5) * cell.radius * 1.4, cell.y + 10 + rng() * 40,
      cell.z + (rng() - 0.5) * cell.radius * 1.4,
      windX * 1.7, 6 + rng() * 9, windZ * 1.7, 1.6 + rng() * 1.6, 2.4, 0);
  }
}

export function emitSteam(pool, cell, dt, rng) {
  if (cell.smoulder <= 0) return;
  cell.smoulder = Math.max(0, cell.smoulder - dt * 0.05);
  if (rng() < dt * 22 * cell.smoulder) {
    pool.spawn("steam", cell.x + (rng() - 0.5) * cell.radius, cell.y + 8,
      cell.z + (rng() - 0.5) * cell.radius, 0, 8 + rng() * 6, 0,
      3 + rng() * 2.5, 26 + rng() * 22, 13);
  }
}

export function emitScoopSpray(pool, plane, dt, rng) {
  if (plane.spray < 0.15) return;
  const back = { x: -Math.sin(plane.heading), z: -Math.cos(plane.heading) };
  const n = Math.round(plane.spray * dt * 190);
  for (let i = 0; i < n; i++) {
    const side = (rng() - 0.5) * 13;
    pool.spawn("spray",
      plane.x + back.x * 9 + Math.cos(plane.heading) * side, plane.y - 3,
      plane.z + back.z * 9 - Math.sin(plane.heading) * side,
      back.x * (16 + rng() * 22), 7 + rng() * 11, back.z * (16 + rng() * 22),
      0.65 + rng() * 0.55, 3.4 + rng() * 3.6, 7);
  }
}

export function emitDropPlume(pool, plane, dt, rng) {
  if (plane.dropping <= 0) return;
  const n = Math.round(dt * 260);
  for (let i = 0; i < n; i++) {
    const side = (rng() - 0.5) * 15;
    pool.spawn("drop",
      plane.x + Math.cos(plane.heading) * side, plane.y - 5,
      plane.z - Math.sin(plane.heading) * side,
      Math.sin(plane.heading) * plane.speed * 0.55 + (rng() - 0.5) * 5,
      -7 - rng() * 7,
      Math.cos(plane.heading) * plane.speed * 0.55 + (rng() - 0.5) * 5,
      2.6, 5 + rng() * 6, 10);
  }
}
