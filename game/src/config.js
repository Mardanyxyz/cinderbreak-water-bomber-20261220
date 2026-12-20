// Cinderbreak tuning: one place for aircraft numbers, palettes and the three sorties.
// Everything is in metres, metres/second and degrees unless a name says otherwise.

export const VIEW = { width: 1280, height: 480, fovY: 1.02 };

export const AIRCRAFT = {
  name: "CB-9 Pelican",
  minSpeed: 34,          // below this the wing lets go
  cruiseSpeed: 72,
  maxSpeed: 104,
  scoopMinSpeed: 44,     // probes only bite inside this band
  scoopMaxSpeed: 78,
  scoopMaxHeight: 14,    // metres above the lake surface
  tankLitres: 6000,
  fillSeconds: 7,        // a full scoop run, lake permitting
  dropSeconds: 1.4,
  fuelMinutes: 14,
  maxBankDeg: 58,
  turnRateAtFullBank: 0.42, // rad/s
  climbAtFullPitch: 17,     // m/s before energy bleed
};

export const WORLD = {
  size: 6400,                       // playable square, centred on origin
  lake: { x: -1150, z: -350, rx: 1500, rz: 640, surfaceY: 4 },
  runway: { x: 1450, z: -1650, headingDeg: 0, length: 980, width: 46, surfaceY: 26 },
  village: { x: 980, z: 1050, radius: 330 },
  fireRidge: { x: 1250, z: 250 },
};

export const PALETTES = {
  noon: {
    skyTop: "#2e6fb4", skyMid: "#79b4dc", skyLow: "#cfe7f2", sun: "#fff3cf",
    fog: [178, 211, 230], fogNear: 900, fogFar: 4300,
    water: "#1d7f96", waterDeep: "#0f5b74", shore: "#c9b183",
    grass: "#6f9a4e", forest: "#2f6038", rock: "#8a7f74", snow: "#eef4f7",
    panel: "#17222c", panelEdge: "#2c3e4e", amber: "#ffb43a", cyan: "#5fe3e0",
  },
  dusk: {
    skyTop: "#2b3a6e", skyMid: "#b45a63", skyLow: "#f2a65e", sun: "#ffd9a0",
    fog: [214, 150, 120], fogNear: 800, fogFar: 3900,
    water: "#2a6d8c", waterDeep: "#173f5c", shore: "#b08a68",
    grass: "#5d7d45", forest: "#274d31", rock: "#7d6a63", snow: "#f3e2da",
    panel: "#1a1c28", panelEdge: "#3a3550", amber: "#ffc04a", cyan: "#6fe8e2",
  },
};

// Three sorties, three different decisions: learn the scoop, defend a line,
// then fly a gusting ember storm at dusk on a short fuel gauge.
export const MISSIONS = [
  {
    id: "first-smoke", title: "1 · FIRST SMOKE", palette: "noon",
    brief: "Lightning started five cells on the east ridge. Scoop from Lake Miren and put every cell out.",
    cells: 5, cellSpread: 520, wind: 2.5, gust: 0.4, fuel: 1.0,
    spreadSeconds: 95, parSeconds: 300, startWater: 0,
    goal: "Douse all 5 fire cells",
  },
  {
    id: "village-line", title: "2 · THE VILLAGE LINE", palette: "noon",
    brief: "The front is walking toward Brighthollow. Hold the line: no cell may reach the houses.",
    cells: 7, cellSpread: 760, wind: 5.5, gust: 1.1, fuel: 0.85,
    spreadSeconds: 62, parSeconds: 360, startWater: 0.5, protectVillage: true,
    goal: "Douse 7 cells · keep Brighthollow standing",
  },
  {
    id: "ember-storm", title: "3 · EMBER STORM", palette: "dusk",
    brief: "Dusk, nine cells, and the wind is throwing embers. Short fuel: every scoop run must count.",
    cells: 9, cellSpread: 980, wind: 8.5, gust: 2.6, fuel: 0.62,
    spreadSeconds: 48, parSeconds: 420, startWater: 1.0, protectVillage: true,
    goal: "Douse 9 cells before dark takes the valley",
  },
];

export const CONTROLS = [
  ["Mouse / ← →", "bank and turn"], ["Mouse / ↑ ↓", "pitch"],
  ["W / S or Shift / Ctrl", "throttle"], ["Space / click", "drop the load"],
  ["Fly low over the lake", "scoop (probes bite by themselves)"],
  ["Touch down gently", "land on the strip or lake to refuel + repair"],
  ["C", "camera: chase / cockpit"], ["P", "pause"], ["M", "mute"], ["R", "restart sortie"],
];

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
export function headingDeg(rad) {
  let d = Math.round((rad * 180) / Math.PI) % 360;
  if (d < 0) d += 360;
  return d;
}
