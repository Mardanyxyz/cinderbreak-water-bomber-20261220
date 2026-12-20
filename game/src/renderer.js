// Chase-camera renderer: analytic terrain mesh with fog, lake glint, pine
// billboards, village, strip, fire columns and the drop target ring.
// Canvas 2D painter's algorithm; no assets, no network, deterministic per seed.
import { VIEW, WORLD, clamp, lerp } from "./config.js";
import { terrainHeight, lakeFactor, valueNoise, isOverRunway } from "./terrain.js";
import { drawAircraft, drawCockpitFrame } from "./aircraft-art.js";

export function makeCamera(plane, mode) {
  const back = mode === "cockpit" ? 2 : 50;
  const up = mode === "cockpit" ? 6 : 11;
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  const cam = {
    x: plane.x - fx * back, y: plane.y + up, z: plane.z - fz * back,
    heading: plane.heading, pitch: plane.pitch * 0.45 + (mode === "cockpit" ? 0.0 : 0.035),
    roll: plane.bank * 0.55, mode,
  };
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  cam.fwd = { x: fx * cp, y: sp, z: fz * cp };
  cam.right = { x: Math.cos(plane.heading), y: 0, z: -Math.sin(plane.heading) };
  cam.upv = {
    x: cam.right.y * cam.fwd.z - cam.right.z * cam.fwd.y,
    y: cam.right.z * cam.fwd.x - cam.right.x * cam.fwd.z,
    z: cam.right.x * cam.fwd.y - cam.right.y * cam.fwd.x,
  };
  cam.focal = (VIEW.height / 2) / Math.tan(VIEW.fovY / 2);
  return cam;
}

export function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const cz = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
  if (cz < 6) return null;
  let sx = (dx * cam.right.x + dy * cam.right.y + dz * cam.right.z) / cz * cam.focal;
  let sy = -(dx * cam.upv.x + dy * cam.upv.y + dz * cam.upv.z) / cz * cam.focal;
  const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
  const rx = sx * cr - sy * sr, ry = sx * sr + sy * cr;
  return { x: VIEW.width / 2 + rx, y: VIEW.height / 2 + ry, depth: cz,
    scale: cam.focal / cz };
}

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16)];
}
function mixFog(rgb, palette, depth) {
  const t = clamp((depth - palette.fogNear) / (palette.fogFar - palette.fogNear), 0, 1);
  const f = palette.fog;
  return `rgb(${Math.round(lerp(rgb[0], f[0], t))},${Math.round(lerp(rgb[1], f[1], t))},${Math.round(lerp(rgb[2], f[2], t))})`;
}
function shade(hex, k) {
  const [r, g, b] = hexRgb(hex);
  return [clamp(r * k, 0, 255), clamp(g * k, 0, 255), clamp(b * k, 0, 255)];
}

export function drawSky(ctx, cam, palette, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height * 0.72);
  grad.addColorStop(0, palette.skyTop); grad.addColorStop(0.55, palette.skyMid);
  grad.addColorStop(1, palette.skyLow);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Sun: fixed bearing, slides across the canopy as the pilot turns.
  let rel = 2.35 - cam.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.25) {
    const sx = VIEW.width / 2 + Math.tan(rel) * cam.focal;
    const sy = VIEW.height * 0.30 - cam.pitch * cam.focal * 0.7;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 190);
    glow.addColorStop(0, "rgba(255,243,207,.95)");
    glow.addColorStop(0.18, "rgba(255,220,150,.55)");
    glow.addColorStop(1, "rgba(255,220,150,0)");
    ctx.fillStyle = glow; ctx.fillRect(sx - 200, sy - 200, 400, 400);
    ctx.beginPath(); ctx.arc(sx, sy, 27, 0, Math.PI * 2);
    ctx.fillStyle = palette.sun; ctx.fill();
  }
  // Two far ridge silhouettes for depth before the mesh takes over.
  for (const [base, amp, alpha, seed] of [[0.565, 46, 0.34, 3], [0.60, 34, 0.5, 9]]) {
    ctx.beginPath(); ctx.moveTo(0, VIEW.height);
    for (let x = 0; x <= VIEW.width; x += 32) {
      const n = valueNoise(x * 1.4 + cam.heading * 900, seed * 300, 420, seed);
      ctx.lineTo(x, VIEW.height * base - n * amp + cam.pitch * 190);
    }
    ctx.lineTo(VIEW.width, VIEW.height); ctx.closePath();
    ctx.fillStyle = `rgba(70,104,128,${alpha})`; ctx.fill();
  }
  void time;
}

const clouds = [];
export function buildClouds(seed = 5) {
  clouds.length = 0;
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 42; i++) {
    clouds.push({ x: (rnd() * 2 - 1) * 3400, z: (rnd() * 2 - 1) * 3400,
      y: 780 + rnd() * 380, w: 190 + rnd() * 260, tone: rnd() });
  }
  return clouds;
}
function drawClouds(ctx, cam, palette) {
  const sorted = clouds
    .map((c) => ({ c, p: project(cam, c.x, c.y, c.z) }))
    .filter((o) => o.p && o.p.depth > 1150 && o.p.depth < 5200)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { c, p } of sorted) {
    const w = Math.min(c.w * p.scale, 230), h = w * 0.30;
    if (w < 8 || p.y < -40) continue;
    const alpha = clamp(0.55 - p.depth / 9000, 0.16, 0.48);
    ctx.save(); ctx.globalAlpha = alpha;
    for (const [ox, oy, r] of [[-0.32, 0.1, 0.34], [0, -0.08, 0.46], [0.34, 0.08, 0.36], [0.1, 0.16, 0.4]]) {
      const g = ctx.createRadialGradient(p.x + ox * w, p.y + oy * h, 2,
        p.x + ox * w, p.y + oy * h, r * w);
      g.addColorStop(0, "rgba(255,255,255,.62)");
      g.addColorStop(0.7, "rgba(238,246,250,.34)");
      g.addColorStop(1, "rgba(238,246,250,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * h, r * w, r * h * 1.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  void palette;
}

function groundColour(x, z, h, slope, palette, time) {
  const lf = lakeFactor(x, z);
  if (lf < 0.99 && h < 12) {
    const glint = valueNoise(x + time * 26, z, 90, 71);
    const base = glint > 0.78 ? "#9fd4de" : (valueNoise(x, z, 420, 67) > 0.5
      ? palette.water : palette.waterDeep);
    return shade(base, 0.92 + glint * 0.22);
  }
  if (lf < 1.12 && h < 26) return shade(palette.shore, 0.9 + valueNoise(x, z, 130, 73) * 0.2);
  if (isOverRunway(x, z, 4)) return shade("#4a5058", 0.95);
  const forestNoise = valueNoise(x, z, 640, 53);
  let base;
  if (h > 640) base = palette.snow;
  else if (h > 470 || slope > 0.62) base = palette.rock;
  else if (forestNoise > 0.42 && h > 40) base = palette.forest;
  else base = palette.grass;
  const patch = 0.76 + valueNoise(x, z, 210, 83) * 0.44
    + (valueNoise(x, z, 90, 97) > 0.72 ? 0.10 : 0);
  const sunShade = clamp(1.08 - slope * 0.35, 0.72, 1.12);
  return shade(base, patch * sunShade);
}

export function drawTerrain(ctx, cam, palette, time) {
  const step = 120, range = 2460;
  const gx = Math.round(cam.x / step) * step, gz = Math.round(cam.z / step) * step;
  const quads = [];
  for (let ix = -range; ix < range; ix += step) {
    for (let iz = -range; iz < range; iz += step) {
      const x = gx + ix, z = gz + iz;
      const cx = x + step / 2, cz = z + step / 2;
      const dist = Math.hypot(cx - cam.x, cz - cam.z);
      if (dist > range) continue;
      const corners = [[x, z], [x + step, z], [x + step, z + step], [x, z + step]];
      const pts = corners.map(([px, pz]) => {
        let h = terrainHeight(px, pz);
        if (lakeFactor(px, pz) < 0.99) h = Math.max(h, WORLD.lake.surfaceY);
        if (isOverRunway(px, pz, 4)) h = WORLD.runway.surfaceY;
        return project(cam, px, h, pz);
      });
      if (pts.some((p) => !p)) continue;
      if (pts.every((p) => p.x < -260 || p.x > VIEW.width + 260
        || p.y < -260 || p.y > VIEW.height + 260)) continue;
      const hMid = terrainHeight(cx, cz);
      const slope = Math.abs(terrainHeight(cx + 60, cz) - terrainHeight(cx - 60, cz)) / 120
        + Math.abs(terrainHeight(cx, cz + 60) - terrainHeight(cx, cz - 60)) / 120;
      quads.push({ pts, dist, colour: groundColour(cx, cz, hMid, slope, palette, time) });
    }
  }
  quads.sort((a, b) => b.dist - a.dist);
  for (const q of quads) {
    ctx.beginPath();
    ctx.moveTo(q.pts[0].x, q.pts[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(q.pts[i].x, q.pts[i].y);
    ctx.closePath();
    ctx.fillStyle = mixFog(q.colour, palette, q.dist);
    ctx.fill();
    // Hairline same-colour stroke hides mesh seams on the lake.
    ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.stroke();
  }
}

function drawGroundDisc(ctx, cam, x, y, z, radius, fill, alpha = 1) {
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.beginPath();
  for (let i = 0; i <= 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const px = x + Math.cos(a) * radius, pz = z + Math.sin(a) * radius;
    const p = project(cam, px, Math.max(terrainHeight(px, pz), y) + 1.5, pz);
    if (!p) { ctx.restore(); return; }
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
}

export function drawRunwayAndVillage(ctx, cam, palette, houses, time) {
  const r = WORLD.runway;
  const corners = [[-r.width / 2, -r.length / 2], [r.width / 2, -r.length / 2],
    [r.width / 2, r.length / 2], [-r.width / 2, r.length / 2]]
    .map(([dx, dz]) => project(cam, r.x + dx, r.surfaceY + 1.2, r.z + dz));
  if (corners.every(Boolean)) {
    ctx.beginPath(); ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath(); ctx.fillStyle = "#3d444d"; ctx.fill();
    // Centreline dashes, threshold bars and edge lights.
    for (let d = -r.length / 2 + 40; d < r.length / 2 - 30; d += 72) {
      const a = project(cam, r.x, r.surfaceY + 2, r.z + d);
      const b = project(cam, r.x, r.surfaceY + 2, r.z + d + 34);
      if (a && b) {
        ctx.strokeStyle = "rgba(255,255,255,.92)";
        ctx.lineWidth = clamp(3.4 * a.scale, 1, 7);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    for (const end of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        const a = project(cam, r.x + i * 8, r.surfaceY + 2, r.z + end * (r.length / 2 - 26));
        const b = project(cam, r.x + i * 8, r.surfaceY + 2, r.z + end * (r.length / 2 - 66));
        if (a && b) {
          ctx.strokeStyle = "#ffffff"; ctx.lineWidth = clamp(4.4 * a.scale, 1, 8);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
    for (let d = -r.length / 2; d <= r.length / 2; d += 82) {
      for (const sx of [-1, 1]) {
        const p = project(cam, r.x + sx * (r.width / 2 + 4), r.surfaceY + 3, r.z + d);
        if (p) {
          ctx.beginPath(); ctx.arc(p.x, p.y, clamp(2.6 * p.scale, 1.2, 5), 0, Math.PI * 2);
          ctx.fillStyle = (Math.floor(time * 2) + Math.round(d)) % 2 ? "#ffd76a" : "#fff2c4";
          ctx.fill();
        }
      }
    }
  }
  // Brighthollow: gabled houses with lit windows, sorted far to near.
  const drawn = houses.map((h) => ({ h, p: project(cam, h.x, h.y, h.z) }))
    .filter((o) => o.p && o.p.depth < 3400).sort((a, b) => b.p.depth - a.p.depth);
  for (const { h, p } of drawn) {
    const w = h.w * p.scale, hh = h.h * p.scale;
    if (w < 2) continue;
    const wall = h.tone > 0.5 ? "#e8dcc8" : "#d9c6a8";
    ctx.fillStyle = mixFog(shade(wall, 0.95), palette, p.depth);
    ctx.fillRect(p.x - w / 2, p.y - hh, w, hh);
    ctx.beginPath();
    ctx.moveTo(p.x - w * 0.62, p.y - hh); ctx.lineTo(p.x, p.y - hh * 1.55);
    ctx.lineTo(p.x + w * 0.62, p.y - hh); ctx.closePath();
    ctx.fillStyle = mixFog(shade(h.tone > 0.4 ? "#9c4a34" : "#6e4a3a", 1), palette, p.depth);
    ctx.fill();
    if (h.lit && w > 9) {
      ctx.fillStyle = "#ffd76a";
      ctx.fillRect(p.x - w * 0.28, p.y - hh * 0.62, w * 0.16, hh * 0.24);
      ctx.fillRect(p.x + w * 0.12, p.y - hh * 0.62, w * 0.16, hh * 0.24);
    }
  }
}

export function drawForest(ctx, cam, palette, trees, burntCells) {
  const near = [];
  for (const t of trees) {
    const d = Math.hypot(t.x - cam.x, t.z - cam.z);
    if (d > 2100 || d < 55) continue;
    near.push({ t, d });
  }
  near.sort((a, b) => b.d - a.d);
  const cap = 1050;
  for (let i = Math.max(0, near.length - cap); i < near.length; i++) {
    const { t, d } = near[i];
    const p = project(cam, t.x, t.y, t.z);
    if (!p || p.x < -60 || p.x > VIEW.width + 60) continue;
    let burnt = false;
    for (const cell of burntCells) {
      if (Math.hypot(cell.x - t.x, cell.z - t.z) < cell.radius * 1.05) { burnt = true; break; }
    }
    const hgt = Math.min(30 * t.s * p.scale, 118), wid = Math.min(11 * t.s * p.scale, 44);
    if (hgt < 2.5) continue;
    const base = burnt ? "#2a2320" : (t.tone > 0.55 ? "#2c5a34" : "#21492c");
    ctx.fillStyle = mixFog(shade(base, 0.9 + t.tone * 0.25), palette, d);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - hgt);
    ctx.lineTo(p.x - wid, p.y); ctx.lineTo(p.x + wid, p.y);
    ctx.closePath(); ctx.fill();
    if (hgt > 16 && !burnt) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - hgt * 1.18);
      ctx.lineTo(p.x - wid * 0.62, p.y - hgt * 0.52);
      ctx.lineTo(p.x + wid * 0.62, p.y - hgt * 0.52);
      ctx.closePath(); ctx.fill();
    }
  }
}

export function drawFireAndTargets(ctx, cam, palette, cells, activeCell, time) {
  for (const cell of cells) {
    const p = project(cam, cell.x, cell.y, cell.z);
    if (!p || p.depth > 4600) continue;
    drawGroundDisc(ctx, cam, cell.x, cell.y, cell.z, cell.radius * 1.12,
      cell.out ? "rgba(38,32,28,.72)" : "rgba(52,26,16,.58)");
    if (!cell.out) {
      // Flame glow: layered radial gradients, flickering with the cell phase.
      const flick = 0.86 + Math.sin(time * 9 + cell.phase) * 0.14;
      const r = cell.radius * 0.98 * p.scale * flick;
      const g = ctx.createRadialGradient(p.x, p.y - r * 0.32, 2, p.x, p.y - r * 0.32, r);
      g.addColorStop(0, "rgba(255,236,170,.95)");
      g.addColorStop(0.32, "rgba(255,140,40,.82)");
      g.addColorStop(0.66, "rgba(214,60,20,.42)");
      g.addColorStop(1, "rgba(160,30,10,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(p.x, p.y - r * 0.30, r, r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      // Individual flame tongues along the front.
      for (let i = 0; i < 9; i++) {
        const a = cell.phase + i * 0.72 + Math.sin(time * 3 + i) * 0.14;
        const fx = cell.x + Math.cos(a) * cell.radius * 0.62;
        const fz = cell.z + Math.sin(a) * cell.radius * 0.62;
        const fp = project(cam, fx, terrainHeight(fx, fz), fz);
        if (!fp) continue;
        const fh = (30 + Math.sin(time * 11 + i * 2.1 + cell.phase) * 11) * fp.scale;
        const fw = 13 * fp.scale;
        if (fh < 3) continue;
        const fg = ctx.createLinearGradient(fp.x, fp.y, fp.x, fp.y - fh);
        fg.addColorStop(0, "rgba(255,90,20,.95)");
        fg.addColorStop(0.55, "rgba(255,170,40,.9)");
        fg.addColorStop(1, "rgba(255,240,180,0)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(fp.x - fw, fp.y);
        ctx.quadraticCurveTo(fp.x - fw * 0.3, fp.y - fh * 0.6, fp.x + Math.sin(time * 7 + i) * fw * 0.5, fp.y - fh);
        ctx.quadraticCurveTo(fp.x + fw * 0.4, fp.y - fh * 0.55, fp.x + fw, fp.y);
        ctx.closePath(); ctx.fill();
      }
    }
  }
  // The active cell wears the target ring and a light beam: the "ring ahead"
  // the brief asks for, earned by the mission rather than decoration.
  if (activeCell && !activeCell.out) {
    const pulse = 1 + Math.sin(time * 3.2) * 0.06;
    const ringR = activeCell.radius * 1.28 * pulse;
    ctx.save();
    ctx.strokeStyle = "rgba(95,227,224,.98)"; ctx.lineWidth = 4.6;
    ctx.setLineDash([16, 10]); ctx.lineDashOffset = -time * 42;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const px = activeCell.x + Math.cos(a) * ringR;
      const pz = activeCell.z + Math.sin(a) * ringR;
      const p = project(cam, px, Math.max(terrainHeight(px, pz), activeCell.y) + 6, pz);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke(); ctx.setLineDash([]);
    const top = project(cam, activeCell.x, activeCell.y + 330, activeCell.z);
    const bot = project(cam, activeCell.x, activeCell.y + 8, activeCell.z);
    if (top && bot) {
      const beam = ctx.createLinearGradient(bot.x, bot.y, top.x, top.y);
      beam.addColorStop(0, "rgba(95,227,224,.34)"); beam.addColorStop(1, "rgba(95,227,224,0)");
      ctx.fillStyle = beam;
      const w = clamp(26 * bot.scale, 3, 30);
      ctx.beginPath();
      ctx.moveTo(bot.x - w, bot.y); ctx.lineTo(bot.x + w, bot.y);
      ctx.lineTo(top.x + w * 0.3, top.y); ctx.lineTo(top.x - w * 0.3, top.y);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  void palette;
}

// Orange scoop-lane buoys down the long axis of the lake.
export function drawScoopLane(ctx, cam, time) {
  const { lake } = WORLD;
  for (let i = -5; i <= 5; i++) {
    for (const sx of [-1, 1]) {
      const x = lake.x + i * 210, z = lake.z + sx * 120 + Math.sin(i * 1.3) * 18;
      const p = project(cam, x, lake.surfaceY + 2 + Math.sin(time * 2 + i) * 0.8, z);
      if (!p || p.depth > 3000) continue;
      const r = clamp(4.2 * p.scale, 1.4, 6);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = "#ff7a26"; ctx.fill();
      ctx.beginPath(); ctx.arc(p.x, p.y - r * 0.4, r * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = "#fff"; ctx.fill();
    }
  }
}

const PARTICLE_STYLE = {
  smoke: ["74,70,68", 0.25], steam: ["235,244,247", 0.42],
  flame: ["255,150,45", 0.8], ember: ["255,190,70", 0.95],
  spray: ["226,246,252", 0.55], drop: ["168,222,240", 0.6],
};
export function drawParticles(ctx, cam, pool) {
  const drawn = pool.items
    .map((p) => ({ p, s: project(cam, p.x, p.y, p.z) }))
    .filter((o) => o.s && o.s.depth > 26 && o.s.depth < 4600)
    .sort((a, b) => b.s.depth - a.s.depth);
  for (const { p, s } of drawn) {
    const [rgb, alpha] = PARTICLE_STYLE[p.kind] || PARTICLE_STYLE.smoke;
    const fade = clamp(p.life / p.maxLife, 0, 1);
    const cap = p.kind === "smoke" || p.kind === "steam" ? 86 : 30;
    const r = clamp(Math.max(p.size * s.scale, 0.8), 0, cap);
    if (p.kind === "smoke" || p.kind === "steam") {
      const g = ctx.createRadialGradient(s.x, s.y, 1, s.x, s.y, r);
      g.addColorStop(0, `rgba(${rgb},${alpha * fade})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = `rgba(${rgb},${alpha * Math.min(1, fade * 2)})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
}

export function drawAircraftShadow(ctx, cam, plane) {
  const ground = Math.max(terrainHeight(plane.x, plane.z),
    lakeFactor(plane.x, plane.z) < 0.99 ? WORLD.lake.surfaceY : -999);
  const height = plane.y - ground;
  if (height > 420) return;
  const p = project(cam, plane.x + 14, ground + 2, plane.z - 8);
  if (!p) return;
  const w = clamp(120 * p.scale, 8, 190) * (1 + height / 500);
  ctx.save();
  ctx.globalAlpha = clamp(0.34 - height / 1400, 0.05, 0.34);
  ctx.fillStyle = "#10202c";
  ctx.beginPath(); ctx.ellipse(p.x, p.y, w, w * 0.20, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Full frame: sky, world, particles, then the aircraft (or cockpit) on top.
export function renderWorld(ctx, state, palette, time) {
  const cam = makeCamera(state.plane, state.cameraMode);
  drawSky(ctx, cam, palette, time);
  drawClouds(ctx, cam, palette);
  drawTerrain(ctx, cam, palette, time);
  drawScoopLane(ctx, cam, time);
  drawRunwayAndVillage(ctx, cam, palette, state.houses, time);
  drawForest(ctx, cam, palette, state.trees, state.cells);
  drawFireAndTargets(ctx, cam, palette, state.cells, state.activeCell, time);
  drawAircraftShadow(ctx, cam, state.plane);
  drawParticles(ctx, cam, state.pool);
  if (state.cameraMode === "cockpit") {
    drawCockpitFrame(ctx, state.plane, VIEW, palette);
  } else {
    drawAircraft(ctx, state.plane,
      { cx: VIEW.width / 2, cy: VIEW.height * 0.685, scale: 1.0 }, palette, time);
  }
  // Heat shimmer vignette and damage smoke at the edges, game-feel juice.
  if (state.plane.heat > 0.12) {
    const g = ctx.createRadialGradient(VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.42,
      VIEW.width / 2, VIEW.height / 2, VIEW.width * 0.62);
    g.addColorStop(0, "rgba(255,90,20,0)");
    g.addColorStop(1, `rgba(255,80,16,${0.30 * state.plane.heat})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
  return cam;
}
