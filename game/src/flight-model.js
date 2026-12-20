// The CB-9 Pelican flight model: arcade-honest energy flying. Throttle buys
// speed, pitch spends it, a full tank raises the stall, scooping drags, and
// the wind shoves the drop plume sideways. Pure functions: unit-tested in Node.
import { AIRCRAFT, WORLD, clamp, lerp, wrapAngle } from "./config.js";
import { groundHeight, isOverLake, isOverRunway, terrainHeight } from "./terrain.js";

export function newAircraft(mission) {
  return {
    x: WORLD.lake.x - 500, y: 260, z: WORLD.lake.z - 1500,
    heading: 0.5, pitch: 0.02, bank: 0, speed: 68, vspeed: 0,
    throttle: 0.72, water: mission.startWater, fuel: mission.fuel,
    damage: 0, scooping: false, dropping: 0, landed: false, crashed: false,
    stall: false, spray: 0, heat: 0, propPhase: 0, time: 0,
  };
}

export function stallSpeed(plane) {
  return AIRCRAFT.minSpeed + plane.water * 9 + plane.damage * 0.05;
}

// One simulation step. input: {bank, pitch, throttleDelta, drop} each -1..1.
// env: {windX, windZ, gust} from the mission director. Returns event flags.
export function stepFlight(plane, input, env, dt) {
  const ev = { scooped: 0, dropStarted: false, dropLanded: null, hardLanding: false,
    crashed: false, touchedDown: false, stallWarning: false };
  if (plane.crashed) return ev;
  plane.time += dt;
  plane.propPhase += dt * (14 + plane.throttle * 46);

  if (plane.landed) {
    plane.speed = Math.max(0, plane.speed - dt * 16);
    plane.x += Math.sin(plane.heading) * plane.speed * dt;
    plane.z += Math.cos(plane.heading) * plane.speed * dt;
    plane.y = groundHeight(plane.x, plane.z) + 3;
    plane.bank = lerp(plane.bank, 0, dt * 3);
    plane.pitch = lerp(plane.pitch, 0, dt * 3);
    if (plane.throttle > 0.82 && plane.speed > 30) plane.landed = false; // take off again
    plane.throttle = clamp(plane.throttle + input.throttleDelta * dt * 0.55, 0, 1);
    return ev;
  }

  // Controls answer at every speed, but authority fades near the stall.
  const authority = clamp((plane.speed - 22) / 34, 0.25, 1);
  const targetBank = clamp(input.bank, -1, 1) * (AIRCRAFT.maxBankDeg * Math.PI / 180);
  plane.bank = lerp(plane.bank, targetBank, 1 - Math.exp(-dt * 3.4));
  const targetPitch = clamp(input.pitch, -1, 1) * 0.42;
  plane.pitch = lerp(plane.pitch, targetPitch, 1 - Math.exp(-dt * 2.6));
  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (plane.fuel <= 0) plane.throttle = 0;

  const turn = Math.sin(plane.bank) * AIRCRAFT.turnRateAtFullBank * authority
    * clamp(58 / Math.max(plane.speed, 30), 0.62, 1.25);
  plane.heading = wrapAngle(plane.heading + turn * dt);

  // Energy: thrust, drag (more with a full tank and probes down), gravity trade.
  const thrust = plane.throttle * 27;
  const drag = 0.0032 * plane.speed * plane.speed * (1 + plane.water * 0.35)
    + (plane.scooping ? 7.5 : 0) + Math.abs(Math.sin(plane.bank)) * 2.2;
  const gravityTrade = -Math.sin(plane.pitch) * 24;
  plane.speed = clamp(plane.speed + (thrust - drag + gravityTrade) * dt, 12, AIRCRAFT.maxSpeed + 14);

  plane.stall = plane.speed < stallSpeed(plane);
  ev.stallWarning = plane.stall;
  const lift = plane.stall ? -13 - (stallSpeed(plane) - plane.speed) * 0.7 : 0;
  const gustLift = env.gust * Math.sin(plane.time * 1.7 + plane.x * 0.004) * 2.4;
  plane.vspeed = Math.sin(plane.pitch) * plane.speed * 0.62 + lift + gustLift
    - plane.water * 1.1;
  plane.x += (Math.sin(plane.heading) * plane.speed + env.windX * 0.35) * dt;
  plane.z += (Math.cos(plane.heading) * plane.speed + env.windZ * 0.35) * dt;
  plane.y += plane.vspeed * dt;
  plane.y = Math.min(plane.y, 1450);

  // Fuel burns with throttle; a dry tank turns the sortie into a glide home.
  plane.fuel = Math.max(0, plane.fuel - dt * (0.25 + plane.throttle * 1.15)
    / (AIRCRAFT.fuelMinutes * 60));

  // Scooping: low, level, in the speed band, over open water. The probes bite
  // by themselves; the pilot's job is holding the line while drag builds.
  const overLake = isOverLake(plane.x, plane.z);
  const heightAboveWater = plane.y - WORLD.lake.surfaceY;
  const canScoop = overLake && heightAboveWater < AIRCRAFT.scoopMaxHeight
    && heightAboveWater > -2 && plane.speed > AIRCRAFT.scoopMinSpeed
    && plane.speed < AIRCRAFT.scoopMaxSpeed && Math.abs(plane.bank) < 0.22
    && plane.water < 1;
  plane.scooping = canScoop;
  plane.spray = lerp(plane.spray, canScoop ? 1 : 0, dt * 5);
  if (canScoop) {
    const gained = dt / AIRCRAFT.fillSeconds;
    plane.water = clamp(plane.water + gained, 0, 1);
    ev.scooped = gained;
    plane.y = lerp(plane.y, WORLD.lake.surfaceY + 5, dt * 2.2);
  }

  // Drop: doors open for dropSeconds; the plume lands downwind of the release
  // point, lower and slower being tighter. Accuracy is the whole game.
  if (input.drop && plane.water > 0.04 && plane.dropping <= 0) {
    plane.dropping = AIRCRAFT.dropSeconds;
    ev.dropStarted = true;
    const fall = Math.sqrt(Math.max(plane.y - groundHeight(plane.x, plane.z), 4) / 9.8);
    ev.dropLanded = {
      x: plane.x + Math.sin(plane.heading) * plane.speed * fall * 0.72 + env.windX * fall * 1.6,
      z: plane.z + Math.cos(plane.heading) * plane.speed * fall * 0.72 + env.windZ * fall * 1.6,
      amount: plane.water, height: plane.y - groundHeight(plane.x, plane.z),
      speed: plane.speed,
    };
  }
  if (plane.dropping > 0) {
    plane.dropping -= dt;
    plane.water = clamp(plane.water - dt / AIRCRAFT.dropSeconds, 0, 1);
  }

  // Ground contact: lake and strip forgive a gentle arrival; rock does not.
  const ground = groundHeight(plane.x, plane.z);
  if (plane.y <= ground + 3) {
    const gentle = plane.vspeed > -6.5 && plane.speed < 62 && Math.abs(plane.bank) < 0.3;
    const surfaceOk = overLake || isOverRunway(plane.x, plane.z, 26);
    if (gentle && surfaceOk) {
      plane.landed = true; plane.y = ground + 3; plane.vspeed = 0;
      ev.touchedDown = true;
    } else if (gentle && terrainHeight(plane.x, plane.z) < 60) {
      plane.damage += 34; plane.landed = true; plane.y = ground + 3;
      ev.hardLanding = true; ev.touchedDown = true;
      if (plane.damage >= 100) { plane.crashed = true; ev.crashed = true; }
    } else {
      plane.crashed = true; plane.y = ground + 2; ev.crashed = true;
    }
  }
  return ev;
}

// How much of a drop actually lands on a fire cell: full marks for a low,
// slow, centred release; a high fast one mostly mists the ridge.
export function dropEffectiveness(drop, cell) {
  const d = Math.hypot(drop.x - cell.x, drop.z - cell.z);
  const reach = cell.radius * 1.55;
  if (d > reach) return 0;
  const centred = 1 - d / reach;
  const heightFactor = clamp(1.25 - drop.height / 260, 0.3, 1);
  const speedFactor = clamp(1.2 - Math.max(0, drop.speed - 58) / 70, 0.45, 1);
  return clamp(centred * heightFactor * speedFactor, 0, 1) * drop.amount;
}

export function applyDropToCells(drop, cells) {
  let total = 0, best = 0;
  for (const cell of cells) {
    if (cell.out) continue;
    const eff = dropEffectiveness(drop, cell);
    if (eff <= 0) continue;
    const doused = eff * 118;
    cell.intensity -= doused;
    total += doused; best = Math.max(best, eff);
    if (cell.intensity <= 0) { cell.intensity = 0; cell.out = true; cell.smoulder = 1; }
  }
  return { total, best };
}

// Heat and turbulence over a live cell punish greedy low passes.
export function heatExposure(plane, cells) {
  let heat = 0;
  for (const cell of cells) {
    if (cell.out) continue;
    const d = Math.hypot(cell.x - plane.x, cell.z - plane.z);
    const above = plane.y - cell.y;
    if (d < cell.radius * 1.3 && above < 150) {
      heat += (1 - d / (cell.radius * 1.3)) * (1 - Math.max(above, 0) / 150)
        * (cell.intensity / 100);
    }
  }
  return clamp(heat, 0, 1.4);
}
