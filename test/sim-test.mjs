// Deterministic headless tests for Cinderbreak's flight model and director.
// Run: node test/sim-test.mjs   (exit 1 on any failure)
import { MISSIONS, WORLD } from "../game/src/config.js";
import { terrainHeight, isOverLake, buildFireCells } from "../game/src/terrain.js";
import { newAircraft, stepFlight, dropEffectiveness, stallSpeed } from "../game/src/flight-model.js";
import { newSortie, stepDirector, resolveDrop, debriefGrade } from "../game/src/missions.js";

let passed = 0, failed = 0;
function check(name, cond, detail = "") {
  if (cond) { passed++; console.log(`ok   ${name}`); }
  else { failed++; console.log(`FAIL ${name} ${detail}`); }
}
const calm = { windX: 0, windZ: 0, gust: 0 };
const level = { bank: 0, pitch: 0, throttleDelta: 0, drop: false };

// Terrain sanity: lake basin below waterline, ridge high, strip bench flat.
check("lake basin carved", terrainHeight(WORLD.lake.x, WORLD.lake.z) < WORLD.lake.surfaceY);
check("east ridge rises", terrainHeight(2600, 400) > 420, `h=${terrainHeight(2600, 400)}`);
check("strip bench flat", Math.abs(terrainHeight(WORLD.runway.x, WORLD.runway.z)
  - WORLD.runway.surfaceY) < 2);
check("lake test", isOverLake(WORLD.lake.x, WORLD.lake.z) && !isOverLake(2000, 2000));

// Cruise: full throttle accelerates, closed throttle decays toward stall.
{
  const p = newAircraft(MISSIONS[0]); p.y = 600;
  for (let i = 0; i < 600; i++) stepFlight(p, { ...level, throttleDelta: 1 }, calm, 1 / 60);
  check("full throttle fast", p.speed > 82, `speed=${p.speed.toFixed(1)}`);
  const q = newAircraft(MISSIONS[0]); q.y = 900; q.throttle = 0;
  for (let i = 0; i < 900; i++) stepFlight(q, { ...level, throttleDelta: -1 }, calm, 1 / 60);
  check("idle decays to stall", q.stall || q.speed < stallSpeed(q) + 6, `speed=${q.speed.toFixed(1)}`);
  check("full tank stalls faster", stallSpeed({ ...q, water: 1, damage: 0 })
    > stallSpeed({ ...q, water: 0, damage: 0 }) + 7);
}

// Bank turns the aircraft; pitch trades speed for height.
{
  const p = newAircraft(MISSIONS[0]); p.y = 700; const h0 = p.heading;
  for (let i = 0; i < 240; i++) stepFlight(p, { ...level, bank: 1 }, calm, 1 / 60);
  check("bank turns right", p.heading > h0 + 0.5, `dh=${(p.heading - h0).toFixed(2)}`);
  const c = newAircraft(MISSIONS[0]); c.y = 500; const s0 = c.speed;
  for (let i = 0; i < 300; i++) stepFlight(c, { ...level, pitch: 1 }, calm, 1 / 60);
  check("climb spends speed", c.y > 560 && c.speed < s0 + 4, `y=${c.y.toFixed(0)} v=${c.speed.toFixed(1)}`);
}

// Scoop: low over the lake in the band fills the tank; too fast does not.
{
  const p = newAircraft(MISSIONS[0]);
  p.x = WORLD.lake.x - 900; p.z = WORLD.lake.z; p.y = 10; p.heading = Math.PI / 2;
  p.speed = 60; p.throttle = 0.95;
  for (let i = 0; i < 60 * 9; i++) stepFlight(p, level, calm, 1 / 60);
  check("scoop fills tank", p.water > 0.85, `water=${p.water.toFixed(2)}`);
  const f = newAircraft(MISSIONS[0]);
  f.x = WORLD.lake.x - 900; f.z = WORLD.lake.z; f.y = 10; f.heading = Math.PI / 2;
  f.speed = 96; f.throttle = 1;
  for (let i = 0; i < 180; i++) stepFlight(f, level, calm, 1 / 60);
  check("too fast to scoop", f.water < 0.05, `water=${f.water}`);
}

// Drop quality: low/slow/centred beats high/fast; a centred full drop kills a cell.
{
  const cells = buildFireCells(MISSIONS[0]);
  const cell = cells[0];
  const good = dropEffectiveness(
    { x: cell.x, z: cell.z, amount: 1, height: 60, speed: 55 }, cell);
  const bad = dropEffectiveness(
    { x: cell.x + 60, z: cell.z, amount: 1, height: 320, speed: 95 }, cell);
  check("low slow drop wins", good > 0.8 && bad < good * 0.55, `good=${good.toFixed(2)} bad=${bad.toFixed(2)}`);
  const state = newSortie(0);
  const target = state.cells[0];
  const r = resolveDrop(state, { x: target.x, z: target.z, amount: 1, height: 55, speed: 54 });
  check("centred drop douses cell", target.out && r.knockedOut >= 1,
    `intensity=${target.intensity.toFixed(0)}`);
  check("score awarded", state.score > 900, `score=${state.score}`);
}

// Landing: gentle on the strip touches down; steep into rock crashes.
{
  const p = newAircraft(MISSIONS[0]);
  p.x = WORLD.runway.x; p.z = WORLD.runway.z - 300; p.y = WORLD.runway.surfaceY + 4;
  p.heading = 0; p.speed = 48; p.vspeed = -2;
  let ev = { touchedDown: false };
  for (let i = 0; i < 240 && !p.landed; i++) {
    ev = stepFlight(p, { ...level, pitch: -0.35, throttleDelta: -0.4 }, calm, 1 / 60);
  }
  check("gentle strip landing", ev.touchedDown && p.landed && !p.crashed,
    `y=${p.y.toFixed(1)} v=${p.speed.toFixed(1)} vs=${p.vspeed.toFixed(1)}`);
  const r = newAircraft(MISSIONS[0]);
  r.x = 2400; r.z = 400; r.y = terrainHeight(2400, 400) + 2; r.speed = 88;
  const ev2 = stepFlight(r, { ...level, pitch: -1 }, calm, 1 / 30);
  check("rock arrival crashes", ev2.crashed && r.crashed);
}

// Director: all cells out wins with a grade; fire spread creeps village-ward.
{
  const state = newSortie(0);
  for (const c of state.cells) { c.out = true; c.intensity = 0; }
  stepDirector(state, { scooped: 0, dropLanded: null, touchedDown: false }, 1 / 60);
  check("all out wins", state.over && state.won);
  check("grade issued", ["S", "A", "B", "C"].includes(debriefGrade(state).grade));
  const s2 = newSortie(1);
  const before = Math.hypot(s2.cells[0].x - WORLD.village.x, s2.cells[0].z - WORLD.village.z);
  s2.spreadTimer = 0.01;
  stepDirector(s2, { scooped: 0, dropLanded: null, touchedDown: false }, 1 / 30);
  const after = Math.hypot(s2.cells[0].x - WORLD.village.x, s2.cells[0].z - WORLD.village.z);
  check("front creeps to village", after < before, `${before.toFixed(0)} -> ${after.toFixed(0)}`);
}

// Determinism: identical inputs give identical state (double-run requirement).
{
  const run = () => {
    const state = newSortie(2);
    for (let i = 0; i < 1800; i++) {
      const axes = { bank: Math.sin(i / 140), pitch: Math.cos(i / 200) * 0.5,
        throttleDelta: i % 300 < 150 ? 0.4 : -0.2, drop: i === 900 };
      const ev = stepFlight(state.plane, axes,
        { windX: state.wind.x, windZ: state.wind.z, gust: state.mission.gust }, 1 / 60);
      stepDirector(state, ev, 1 / 60);
    }
    return [state.plane.x, state.plane.y, state.plane.z, state.score,
      state.cells.map((c) => c.intensity.toFixed(3)).join(",")].join("|");
  };
  check("deterministic double run", run() === run());
}

// Mission table integrity.
check("three sorties, rising difficulty",
  MISSIONS.length === 3 && MISSIONS[2].cells > MISSIONS[0].cells
  && MISSIONS[2].fuel < MISSIONS[0].fuel);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
