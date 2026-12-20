// Sortie director: wind, fire spread, scoring, win/lose and the debrief grade.
// A sortie is decisions: scoop far and safe, or drop close and hot; spend fuel
// on another pass, or put her on the strip and repair.
import { MISSIONS, WORLD, clamp } from "./config.js";
import { buildFireCells, buildForest, buildVillage, makeRng, nearestLiveCell,
  terrainHeight } from "./terrain.js";
import { newAircraft, applyDropToCells, heatExposure } from "./flight-model.js";
import { ParticlePool } from "./particles.js";

export function newSortie(missionIndex, seed = 2026) {
  const mission = MISSIONS[missionIndex];
  const cells = buildFireCells(mission, seed + missionIndex * 977);
  const state = {
    mission, missionIndex, seed,
    plane: newAircraft(mission),
    cells, trees: buildForest(), houses: buildVillage(),
    pool: new ParticlePool(2600, seed),
    rng: makeRng(seed * 31 + missionIndex),
    elapsed: 0, score: 0, drops: 0, scoops: 0, bestDrop: 0,
    cellsOutAtStart: 0, spreadTimer: mission.spreadSeconds,
    nextSpreadIn: mission.spreadSeconds,
    wind: { x: 0, z: 0 }, windBase: mission.wind, gust: mission.gust,
    windAngle: 2.2 + missionIndex * 0.5,
    activeCell: null, popups: [], banner: null, bannerAge: 0,
    over: false, won: false, loseReason: "", cameraMode: "chase",
    refuelled: 0, villageBurned: false,
  };
  updateWind(state, 0);
  state.activeCell = nearestLiveCell(cells, state.plane.x, state.plane.z)?.cell ?? null;
  return state;
}

export function updateWind(state, dt) {
  // Wind veers slowly and gusts; the HUD readout is the pilot's drop computer.
  state.windAngle += Math.sin(state.elapsed * 0.05) * 0.02 * dt * 10;
  const gustFactor = 1 + Math.sin(state.elapsed * 0.9) * state.gust * 0.22
    + Math.sin(state.elapsed * 2.7) * state.gust * 0.10;
  const speed = state.windBase * gustFactor;
  state.wind.x = Math.sin(state.windAngle) * speed;
  state.wind.z = Math.cos(state.windAngle) * speed;
}

export function popup(state, text, colour = "#ffe9b0") {
  state.popups.push({ text, colour, age: 0 });
  if (state.popups.length > 3) state.popups.shift();
}
export function banner(state, title, sub) {
  state.banner = { title, sub }; state.bannerAge = 0;
}

// Called when the tank doors open: score the plume, steam the dead cells.
export function resolveDrop(state, drop) {
  state.drops++;
  const before = state.cells.filter((c) => c.out).length;
  const { total, best } = applyDropToCells(drop, state.cells);
  const after = state.cells.filter((c) => c.out).length;
  state.bestDrop = Math.max(state.bestDrop, best);
  const points = Math.round(total * 6 + best * 420);
  state.score += points;
  if (after > before) {
    state.score += (after - before) * 900;
    popup(state, after - before > 1 ? `DOUBLE KNOCKOUT +${points + 1800}`
      : `CELL OUT +${points + 900}`, "#8fe3a8");
    banner(state, "CELL OUT", `${after} of ${state.cells.length} cells doused`);
  } else if (best > 0.55) popup(state, `DIRECT HIT +${points}`, "#bfe6f2");
  else if (best > 0.18) popup(state, `GOOD SOAK +${points}`, "#cfe6f5");
  else if (total > 0) popup(state, `GLANCING +${points}`, "#e8dcc8");
  else popup(state, "MISSED — WATCH THE WIND", "#ff9a6a");
  return { total, best, knockedOut: after - before };
}

// One director tick after the flight step. Returns event names for sound/FX.
export function stepDirector(state, flightEvents, dt) {
  const events = [];
  if (state.over) return events;
  state.elapsed += dt;
  updateWind(state, dt);
  for (const pop of state.popups) pop.age += dt;
  state.popups = state.popups.filter((p) => p.age < 1.7);
  if (state.banner) {
    state.bannerAge += dt;
    if (state.bannerAge > 2.6) state.banner = null;
  }
  if (flightEvents.scooped > 0 && state.plane.water >= 0.999
    && state.scoops < Math.floor(state.elapsed)) { /* counted below */ }
  if (flightEvents.dropLanded) {
    const r = resolveDrop(state, flightEvents.dropLanded);
    events.push("drop");
    if (r.knockedOut > 0) events.push("cellOut");
  }
  if (flightEvents.touchedDown) {
    // A gentle arrival buys fuel and repairs: the sortie's pit stop.
    state.plane.fuel = Math.min(1, state.plane.fuel + 0.55);
    state.plane.damage = Math.max(0, state.plane.damage - 45);
    state.refuelled++;
    popup(state, "REFUELLED · PATCHED UP", "#8fe3a8");
    events.push("touchdown");
  }
  if (flightEvents.hardLanding) { popup(state, "HARD ARRIVAL — HULL HURT", "#ff9a6a"); events.push("thud"); }

  // Heat over the column chews the hull; respect the fire.
  const heat = heatExposure(state.plane, state.cells);
  state.plane.heat = heat;
  if (heat > 0.55) state.plane.damage += (heat - 0.5) * dt * 9;

  // The front walks: live cells creep toward Brighthollow and can jump.
  state.spreadTimer -= dt;
  state.nextSpreadIn = Math.max(0, state.spreadTimer);
  if (state.spreadTimer <= 0) {
    state.spreadTimer = state.mission.spreadSeconds;
    const v = WORLD.village;
    for (const cell of state.cells) {
      if (cell.out) continue;
      const dx = v.x - cell.x, dz = v.z - cell.z;
      const d = Math.hypot(dx, dz) || 1;
      const creep = 46 + state.rng() * 40;
      cell.x += (dx / d) * creep + state.wind.x * 4;
      cell.z += (dz / d) * creep + state.wind.z * 4;
      cell.y = terrainHeight(cell.x, cell.z);
      cell.intensity = clamp(cell.intensity + 9, 0, 130);
      cell.radius = clamp(cell.radius + 7, 90, 210);
    }
    banner(state, "THE FRONT MOVES", "the fireline crept toward Brighthollow");
    events.push("spread");
  }

  state.activeCell = nearestLiveCell(state.cells, state.plane.x, state.plane.z)?.cell ?? null;

  const allOut = state.cells.every((c) => c.out);
  if (allOut) {
    state.over = true; state.won = true;
    const timeBonus = Math.max(0, Math.round((state.mission.parSeconds - state.elapsed) * 4));
    state.score += 1500 + timeBonus + Math.round(state.plane.fuel * 500)
      + Math.round((100 - state.plane.damage) * 6);
    events.push("won");
  } else if (state.plane.crashed) {
    state.over = true; state.won = false;
    state.loseReason = "The Pelican went down in the valley.";
    events.push("lost");
  } else if (state.plane.damage >= 100) {
    state.over = true; state.won = false; state.plane.crashed = true;
    state.loseReason = "Heat and hard arrivals broke the hull.";
    events.push("lost");
  } else if (state.mission.protectVillage) {
    const v = WORLD.village;
    const reached = state.cells.some((c) => !c.out
      && Math.hypot(c.x - v.x, c.z - v.z) < v.radius * 0.72);
    if (reached) {
      state.over = true; state.won = false; state.villageBurned = true;
      state.loseReason = "The front reached Brighthollow's roofs.";
      events.push("lost");
    }
  }
  if (!state.over && state.plane.fuel <= 0 && state.plane.landed
    && state.plane.speed < 2 && !state.cells.every((c) => c.out)) {
    // Dry and parked with fire still burning: refuel already applied on
    // touchdown, so this only bites after a second dry arrival.
    if (state.refuelled > 2) {
      state.over = true; state.won = false;
      state.loseReason = "Out of fuel, out of sorties.";
      events.push("lost");
    }
  }
  return events;
}

export function debriefGrade(state) {
  if (!state.won) return { grade: "—", line: state.loseReason };
  const ratio = state.score / (state.cells.length * 2100 + 2200);
  const grade = ratio > 0.92 ? "S" : ratio > 0.74 ? "A" : ratio > 0.55 ? "B" : "C";
  const line = grade === "S" ? "Textbook water bombing. The valley owes you a lake."
    : grade === "A" ? "Clean drops, calm hands. Brighthollow sleeps tonight."
    : grade === "B" ? "The fire is out. The paint is optional."
    : "Out is out. Bring her home and hose off the soot.";
  return { grade, line };
}

export function loadProgress() {
  try {
    return JSON.parse(localStorage.getItem("cinderbreak-progress") || "{}");
  } catch { return {}; }
}
export function saveProgress(progress) {
  try { localStorage.setItem("cinderbreak-progress", JSON.stringify(progress)); } catch { /* private mode */ }
}
