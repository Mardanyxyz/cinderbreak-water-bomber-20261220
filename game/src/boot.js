// Cinderbreak boot: screens (title / sortie / pause / debrief), the fixed-step
// loop, deterministic screenshot scenes (?shot=cover|scoop|strip|dusk), and
// wiring between input, flight model, director, renderer, HUD and sound.
import { VIEW, PALETTES, MISSIONS, CONTROLS, clamp } from "./config.js";
import { terrainHeight } from "./terrain.js";
import { stepFlight } from "./flight-model.js";
import { newSortie, stepDirector, debriefGrade, loadProgress, saveProgress, banner } from "./missions.js";
import { renderWorld, buildClouds } from "./renderer.js";
import { drawHud } from "./hud-instruments.js";
import { emitFireColumn, emitSteam, emitScoopSpray, emitDropPlume } from "./particles.js";
import { Input } from "./input.js";
import { SoundBank } from "./audio.js";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const input = new Input(canvas);
const sound = new SoundBank();
buildClouds();
document.getElementById("boot-note")?.remove();

const params = new URLSearchParams(location.search);
const shot = params.get("shot");
let screen = "title";           // title | fly | debrief
let missionIndex = 0;
let state = newSortie(0);
let progress = loadProgress();
let paused = false;
let debriefAt = 0;
let titleTime = 0;
let hornCooldown = 0;

function startSortie(index) {
  missionIndex = index;
  state = newSortie(index);
  screen = "fly"; paused = false;
  banner(state, state.mission.title, state.mission.brief);
  sound.ensure();
}

function palette() { return PALETTES[state.mission.palette]; }

function emitAmbient(dt) {
  for (const cell of state.cells) {
    const d = Math.hypot(cell.x - state.plane.x, cell.z - state.plane.z);
    if (d > 4200) continue;
    if (!cell.out) emitFireColumn(state.pool, cell, dt, state.wind.x, state.wind.z, state.rng);
    else emitSteam(state.pool, cell, dt, state.rng);
  }
  emitScoopSpray(state.pool, state.plane, dt, state.rng);
  emitDropPlume(state.pool, state.plane, dt, state.rng);
  state.pool.step(dt, state.wind.x, state.wind.z);
}

function stepSortie(dt) {
  const axes = input.axes();
  if (input.take("c")) state.cameraMode = state.cameraMode === "chase" ? "cockpit" : "chase";
  if (input.take("p")) paused = !paused;
  if (input.take("m")) sound.toggleMute();
  if (input.take("r")) { startSortie(missionIndex); return; }
  if (paused) return;
  const env = { windX: state.wind.x, windZ: state.wind.z, gust: state.mission.gust };
  const wasScooping = state.plane.scooping;
  const ev = stepFlight(state.plane, axes, env, dt);
  if (ev.scooped > 0 && state.plane.water >= 0.999 && wasScooping) {
    state.scoops++;
    state.score += 120;
  }
  const events = stepDirector(state, ev, dt);
  emitAmbient(dt);
  sound.update(state.plane, state.plane.heat);
  hornCooldown -= dt;
  if (ev.stallWarning && hornCooldown <= 0) { sound.horn(); hornCooldown = 0.9; }
  for (const e of events) {
    if (e === "drop") sound.dropWhoosh();
    if (e === "cellOut") sound.cellOut();
    if (e === "thud" || e === "touchdown") sound.thud();
    if (e === "won" || e === "lost") {
      debriefAt = state.elapsed + 1.5;
      if (e === "lost") {
        state.pool.burst("flame", state.plane.x, state.plane.y + 4, state.plane.z,
          46, 26, 22, 1.3, 15, -6);
        state.pool.burst("smoke", state.plane.x, state.plane.y + 10, state.plane.z,
          30, 16, 15, 4, 24, 16);
        sound.thud();
      }
      const key = state.mission.id;
      const prev = progress[key] || {};
      if (state.won) {
        progress[key] = { best: Math.max(prev.best || 0, state.score),
          grade: debriefGrade(state).grade };
        progress.unlocked = Math.max(progress.unlocked || 0, missionIndex + 1);
        saveProgress(progress);
      }
    }
  }
  if (state.over && state.elapsed >= debriefAt) screen = "debrief";
}

// Title backdrop: the Pelican on a lazy circuit over lake and fireline.
function stepTitle(dt) {
  titleTime += dt;
  const p = state.plane;
  p.heading += dt * 0.085;
  p.bank = 0.34; p.pitch = 0.03; p.speed = 70; p.throttle = 0.7;
  p.x += Math.sin(p.heading) * p.speed * dt;
  p.z += Math.cos(p.heading) * p.speed * dt;
  p.y = 430 + Math.sin(titleTime * 0.24) * 55;
  p.propPhase += dt * 40;
  state.elapsed += dt;
  emitAmbient(dt);
  if (Math.hypot(p.x, p.z) > 2300) p.heading += dt * 0.5;
}

function panel(x, y, w, h, alpha = 0.84) {
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14);
  ctx.fillStyle = "#101c26"; ctx.fill();
  ctx.strokeStyle = "rgba(255,180,58,.55)"; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
}
function text(str, x, y, size, colour, align = "left", weight = "600") {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = "middle";
  ctx.fillStyle = colour; ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxWidth, lineHeight, size, colour, align = "left") {
  const words = str.split(" ");
  let line = "", yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(line, x, yy, size, colour, align); line = word; yy += lineHeight;
    } else line = trial;
  }
  if (line) text(line, x, yy, size, colour, align);
  return yy;
}

const cardRects = [];
function drawTitle() {
  renderWorld(ctx, state, palette(), titleTime);
  // Left title block over a soft scrim; the aircraft stays in frame right.
  const scrim = ctx.createLinearGradient(0, 0, 760, 0);
  scrim.addColorStop(0, "rgba(8,16,24,.82)"); scrim.addColorStop(1, "rgba(8,16,24,0)");
  ctx.fillStyle = scrim; ctx.fillRect(0, 0, 760, VIEW.height);
  text("CINDERBREAK", 44, 74, 64, "#ffffff", "left", "900");
  text("ALPINE WATER BOMBER", 47, 116, 21, "#ffb43a", "left", "800");
  wrap("Scoop six tonnes from Lake Miren, thread the smoke, and lay the water "
    + "exactly on the fireline. Three sorties, one stubborn Pelican.",
    47, 152, 500, 24, 16, "#dceef7");
  cardRects.length = 0;
  MISSIONS.forEach((m, i) => {
    const x = 44 + i * 238, y = 268, w = 224, h = 118;
    const locked = i > (progress.unlocked || 0);
    cardRects.push({ x, y, w, h, i, locked });
    panel(x, y, w, h, locked ? 0.55 : 0.88);
    text(m.title, x + 16, y + 24, 16, locked ? "#8aa2b2" : "#ffb43a", "left", "800");
    wrap(locked ? "Finish the previous sortie to unlock." : m.goal,
      x + 16, y + 52, w - 30, 19, 13.5, "#eaf4f9");
    const best = progress[m.id];
    text(locked ? "🔒 LOCKED" : best ? `BEST ${best.best} · GRADE ${best.grade}`
      : `press ${i + 1} or click`, x + 16, y + h - 20, 12.5,
      locked ? "#8aa2b2" : "#5fe3e0", "left", "700");
  });
  text("Mouse steers · W/S throttle · Space drops · skim the lake to scoop · C camera · M mute",
    47, 428, 14.5, "#cfe6f5", "left", "600");
}

function drawBanner() {
  if (!state.banner) return;
  const t = state.bannerAge;
  const alpha = clamp(Math.min(t * 3, (2.6 - t) * 2), 0, 1);
  ctx.save(); ctx.globalAlpha = alpha;
  panel(VIEW.width / 2 - 330, 138, 660, 74, 0.86);
  text(state.banner.title, VIEW.width / 2, 164, 27, "#ffb43a", "center", "900");
  text(state.banner.sub, VIEW.width / 2, 194, 14.5, "#eaf4f9", "center", "600");
  ctx.restore();
}

function drawDebrief() {
  renderWorld(ctx, state, palette(), state.elapsed);
  drawHud(ctx, state, palette(), state.elapsed);
  panel(VIEW.width / 2 - 320, 74, 640, 332, 0.92);
  const { grade, line } = debriefGrade(state);
  text(state.won ? "VALLEY SAVED" : "SORTIE LOST", VIEW.width / 2, 116, 38,
    state.won ? "#8fe3a8" : "#ff8a6a", "center", "900");
  wrap(line, VIEW.width / 2, 156, 560, 24, 16, "#eaf4f9", "center");
  if (state.won) {
    ctx.beginPath(); ctx.arc(VIEW.width / 2, 232, 42, 0, Math.PI * 2);
    ctx.fillStyle = "#ffb43a"; ctx.fill();
    text(grade, VIEW.width / 2, 234, 52, "#22160a", "center", "900");
  }
  const mm = Math.floor(state.elapsed / 60), ss = Math.floor(state.elapsed % 60);
  const out = state.cells.filter((c) => c.out).length;
  text(`SCORE ${state.score}   ·   ${out}/${state.cells.length} cells out   ·   `
    + `${state.drops} drops   ·   best drop ${Math.round(state.bestDrop * 100)}%   ·   `
    + `${mm}:${String(ss).padStart(2, "0")}`,
    VIEW.width / 2, 306, 16, "#5fe3e0", "center", "800");
  text(missionIndex < 2 && state.won ? "Enter — next sortie · R — fly it again · Esc — title"
    : "Enter / R — fly again · Esc — title",
    VIEW.width / 2, 352, 15, "#cfe6f5", "center", "700");
}

function drawPause() {
  panel(VIEW.width / 2 - 300, 92, 600, 300, 0.92);
  text("PAUSED — CONTROLS", VIEW.width / 2, 126, 26, "#ffb43a", "center", "900");
  CONTROLS.forEach(([key, what], i) => {
    text(key, VIEW.width / 2 - 270, 162 + i * 24, 14.5, "#5fe3e0", "left", "700");
    text(what, VIEW.width / 2 - 40, 162 + i * 24, 14.5, "#eaf4f9", "left", "600");
  });
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - (frame.last || now)) / 1000, 0, 0.05);
  frame.last = now;
  if (screen === "title") {
    stepTitle(dt);
    for (let i = 0; i < 3; i++) {
      if (input.take(String(i + 1)) && i <= (progress.unlocked || 0)) startSortie(i);
    }
    if (input.take("click")) {
      const mx = (input.mouse.x + 1) / 2 * VIEW.width;
      const my = (input.mouse.y + 1) / 2 * VIEW.height;
      for (const card of cardRects) {
        if (!card.locked && mx >= card.x && mx <= card.x + card.w
          && my >= card.y && my <= card.y + card.h) startSortie(card.i);
      }
    }
    drawTitle();
  } else if (screen === "fly") {
    if (input.take("escape")) { screen = "title"; state = newSortie(0); return; }
    // Two half-steps keep the flight model calm at low frame rates.
    stepSortie(dt / 2); stepSortie(dt / 2);
    renderWorld(ctx, state, palette(), state.elapsed);
    drawHud(ctx, state, palette(), state.elapsed);
    drawBanner();
    if (paused) drawPause();
  } else if (screen === "debrief") {
    emitAmbient(dt);
    if (input.take("escape")) { screen = "title"; state = newSortie(0); return; }
    if (input.take("enter")) {
      startSortie(state.won && missionIndex < 2 ? missionIndex + 1 : missionIndex);
      return;
    }
    if (input.take("r")) { startSortie(missionIndex); return; }
    drawDebrief();
  }
}

// Deterministic screenshot scenes: real game state, seeded particles, frozen
// at the moment that sells the sortie. Used by shots.json, never in play.
function stageShot(name) {
  const missionFor = { cover: 1, scoop: 0, strip: 1, dusk: 2 };
  state = newSortie(missionFor[name] ?? 0);
  screen = "fly";
  const p = state.plane;
  const cell = state.cells[2] || state.cells[0];
  state.activeCell = cell;
  if (name === "cover") {
    p.x = cell.x - 640; p.z = cell.z - 270; p.y = cell.y + 128;
    p.heading = Math.atan2(cell.x - p.x, cell.z - p.z);
    p.speed = 65; p.throttle = 0.78; p.water = 0.62; p.dropping = 1.05;
    p.bank = 0.10; p.pitch = -0.05; p.fuel = 0.71;
    state.score = 4860; state.elapsed = 187;
    state.popups.push({ text: "DIRECT HIT +1240", colour: "#bfe6f2", age: 0.35 });
  } else if (name === "scoop") {
    p.x = -1750; p.z = -350; p.y = 12; p.heading = Math.PI / 2 + 0.06;
    p.speed = 61; p.throttle = 0.86; p.water = 0.46; p.spray = 1; p.scooping = true;
    p.bank = -0.05; p.pitch = 0.01; p.fuel = 0.83;
    state.score = 1320; state.elapsed = 96;
  } else if (name === "strip") {
    p.x = 1450 - 46; p.z = -1650 - 840; p.y = 168; p.heading = 0.045;
    p.speed = 54; p.throttle = 0.42; p.water = 0.08; p.bank = 0.07; p.pitch = -0.06;
    p.fuel = 0.16; p.damage = 22;
    state.score = 7240; state.elapsed = 301;
    state.popups.push({ text: "REFUELLED · PATCHED UP", colour: "#8fe3a8", age: 0.5 });
  } else if (name === "dusk") {
    p.x = cell.x - 720; p.z = cell.z - 430; p.y = cell.y + 210;
    p.heading = Math.atan2(cell.x - p.x, cell.z - p.z) + 0.10;
    p.speed = 74; p.throttle = 0.9; p.water = 0.94; p.bank = 0.34; p.pitch = 0.04;
    p.fuel = 0.44; p.heat = 0.3;
    state.score = 9180; state.elapsed = 264;
  }
  p.propPhase = 1.7;
  // Pre-roll the particle field so smoke columns stand at full height.
  for (let i = 0; i < 150; i++) emitAmbient(1 / 30);
  renderWorld(ctx, state, palette(), state.elapsed);
  drawHud(ctx, state, palette(), state.elapsed);
  drawBanner();
  window.__cinderbreakShot = name;
}

if (shot) {
  stageShot(shot);
} else {
  state.plane.x = -1500; state.plane.z = -1250; state.plane.y = 430;
  state.plane.heading = 0.8;
  requestAnimationFrame(frame);
}
window.__cinderbreak = { get state() { return state; }, startSortie, terrainHeight };
