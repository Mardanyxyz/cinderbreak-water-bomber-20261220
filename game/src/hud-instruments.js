// Lit instruments and HUD: speed/altitude tapes, heading ribbon, round gauges
// (airspeed, altimeter, compass, VSI, fuel, water), objective card, minimap
// and warning annunciators. Everything the brief asks the HUD to show.
import { VIEW, WORLD, AIRCRAFT, clamp, headingDeg } from "./config.js";
import { stallSpeed } from "./flight-model.js";

function panel(ctx, x, y, w, h, palette, alpha = 0.78) {
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = palette.panel; ctx.fill();
  ctx.strokeStyle = palette.panelEdge; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
}
function text(ctx, str, x, y, size, colour, align = "left", weight = "600") {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = "middle";
  ctx.fillStyle = colour; ctx.fillText(str, x, y);
}

export function drawHeadingRibbon(ctx, plane, palette) {
  const w = 430, x = VIEW.width / 2 - w / 2, y = 14, h = 34;
  panel(ctx, x, y, w, h, palette, 0.72);
  const hdg = headingDeg(plane.heading);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 8); ctx.clip();
  for (let degRaw = Math.ceil((hdg - 60) / 5) * 5; degRaw <= hdg + 60; degRaw += 5) {
    const d = degRaw - hdg;
    const deg = ((degRaw % 360) + 360) % 360;
    const px = VIEW.width / 2 + d * 3.4;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? "#eaf4f9" : "rgba(234,244,249,.45)";
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(px, y + h - 6);
    ctx.lineTo(px, y + h - (major ? 16 : 11)); ctx.stroke();
    if (major) {
      const label = deg === 0 ? "N" : deg === 90 ? "E" : deg === 180 ? "S"
        : deg === 270 ? "W" : String(deg / 10).padStart(2, "0");
      text(ctx, label, px, y + 11, 12, deg === 0 ? palette.amber : "#eaf4f9", "center", "700");
    }
  }
  ctx.restore();
  // Lubber line and digital heading.
  ctx.beginPath();
  ctx.moveTo(VIEW.width / 2 - 7, y + 2); ctx.lineTo(VIEW.width / 2 + 7, y + 2);
  ctx.lineTo(VIEW.width / 2, y + 11); ctx.closePath();
  ctx.fillStyle = palette.amber; ctx.fill();
  panel(ctx, VIEW.width / 2 - 34, y + h + 4, 68, 24, palette, 0.85);
  text(ctx, `${String(hdg).padStart(3, "0")}°`, VIEW.width / 2, y + h + 16, 15,
    palette.cyan, "center", "800");
}

function tape(ctx, x, y, h, value, step, format, palette, dangerBelow = null) {
  panel(ctx, x, y, 74, h, palette, 0.72);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 2, y + 2, 70, h - 4, 8); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let i = -6; i <= 6; i++) {
    const v = base + i * step;
    if (v < 0) continue;
    const py = y + h / 2 - (v - value) / step * 26;
    ctx.strokeStyle = "rgba(234,244,249,.55)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 8, py); ctx.lineTo(x + 20, py); ctx.stroke();
    text(ctx, format(v), x + 66, py, 12,
      dangerBelow !== null && v < dangerBelow ? "#ff6a55" : "#eaf4f9", "right", "600");
  }
  if (dangerBelow !== null) {
    const py = y + h / 2 - (dangerBelow - value) / step * 26;
    ctx.fillStyle = "rgba(255,70,50,.35)";
    ctx.fillRect(x + 2, Math.max(py, y), 70, y + h - Math.max(py, y));
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(x + 74, y + h / 2 - 9); ctx.lineTo(x + 88, y + h / 2);
  ctx.lineTo(x + 74, y + h / 2 + 9); ctx.closePath();
  ctx.fillStyle = palette.amber; ctx.fill();
  panel(ctx, x - 2, y + h / 2 - 15, 78, 30, palette, 0.92);
  text(ctx, format(Math.round(value)), x + 37, y + h / 2, 17, palette.cyan, "center", "800");
}

export function drawGauge(ctx, x, y, r, label, valueText, fraction, palette, warn = false) {
  const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.15, x, y, r);
  grad.addColorStop(0, "#2b3d4c"); grad.addColorStop(1, "#0e171f");
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = warn ? "#ff5a3c" : palette.panelEdge; ctx.lineWidth = 2.4; ctx.stroke();
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  for (let i = 0; i <= 10; i++) {
    const a = a0 + (a1 - a0) * (i / 10);
    ctx.strokeStyle = i >= 8 ? "#ff8a5c" : "rgba(234,244,249,.8)";
    ctx.lineWidth = i % 5 === 0 ? 2.2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
    ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  const na = a0 + (a1 - a0) * clamp(fraction, 0, 1);
  ctx.strokeStyle = palette.amber; ctx.lineWidth = 3; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(na) * r * 0.74, y + Math.sin(na) * r * 0.74); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * 0.13, 0, Math.PI * 2);
  ctx.fillStyle = "#e8eef2"; ctx.fill();
  text(ctx, label, x, y + r * 0.52, Math.max(9, r * 0.30), "#9fc3d8", "center", "700");
  text(ctx, valueText, x, y - r * 0.42, Math.max(10, r * 0.36),
    warn ? "#ff8a6a" : palette.cyan, "center", "800");
  // Glass glint.
  ctx.save(); ctx.globalAlpha = 0.16; ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.ellipse(x - r * 0.34, y - r * 0.44, r * 0.42, r * 0.2, -0.6, 0, Math.PI * 2);
  ctx.fill(); ctx.restore();
}

export function drawInstrumentCluster(ctx, plane, palette) {
  const y = VIEW.height - 52;
  panel(ctx, 14, y - 44, 318, 92, palette, 0.80);
  drawGauge(ctx, 62, y, 38, "KT", String(Math.round(plane.speed * 1.94)),
    plane.speed / 115, palette, plane.stall);
  drawGauge(ctx, 146, y, 38, "ALT m", String(Math.max(0, Math.round(plane.y))),
    plane.y / 1200, palette);
  drawGauge(ctx, 230, y, 38, "VSI", `${plane.vspeed >= 0 ? "+" : ""}${plane.vspeed.toFixed(0)}`,
    0.5 + plane.vspeed / 44, palette, plane.vspeed < -14);
  drawGauge(ctx, 300, y, 30, "THR", `${Math.round(plane.throttle * 100)}%`,
    plane.throttle, palette);
  // Right cluster: the two gauges that run the sortie — water and fuel.
  panel(ctx, VIEW.width - 332, y - 44, 318, 92, palette, 0.80);
  drawGauge(ctx, VIEW.width - 284, y, 38, "WATER",
    `${Math.round(plane.water * AIRCRAFT.tankLitres)}L`, plane.water, palette,
    plane.water < 0.05);
  drawGauge(ctx, VIEW.width - 200, y, 38, "FUEL", `${Math.round(plane.fuel * 100)}%`,
    plane.fuel, palette, plane.fuel < 0.18);
  drawGauge(ctx, VIEW.width - 116, y, 38, "HULL", `${Math.round(100 - plane.damage)}%`,
    1 - plane.damage / 100, palette, plane.damage > 55);
  drawGauge(ctx, VIEW.width - 46, y, 30, "HDG",
    `${String(headingDeg(plane.heading)).padStart(3, "0")}°`,
    headingDeg(plane.heading) / 360, palette);
}

export function drawObjectiveCard(ctx, state, palette) {
  const m = state.mission;
  panel(ctx, 14, 14, 330, 104, palette, 0.80);
  text(ctx, m.title, 28, 34, 16, palette.amber, "left", "800");
  text(ctx, m.goal, 28, 56, 13, "#eaf4f9", "left", "600");
  const out = state.cells.filter((c) => c.out).length;
  for (let i = 0; i < state.cells.length; i++) {
    const x = 34 + i * 26, y = 84;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = state.cells[i].out ? "#3fae6a" : "#e8541d"; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1.4; ctx.stroke();
    text(ctx, state.cells[i].out ? "✓" : "▲", x, y + 0.5, 10, "#fff", "center", "800");
  }
  text(ctx, `${out}/${state.cells.length} out`, 34 + state.cells.length * 26 + 8, 84,
    13, "#cfe6f5", "left", "700");
  const mm = Math.floor(state.elapsed / 60), ss = Math.floor(state.elapsed % 60);
  text(ctx, `⏱ ${mm}:${String(ss).padStart(2, "0")}   SCORE ${state.score}`,
    328, 34, 13, palette.cyan, "right", "800");
  if (state.nextSpreadIn !== null && state.nextSpreadIn < 30) {
    text(ctx, `fire spreads in ${Math.ceil(state.nextSpreadIn)}s`, 328, 56, 12,
      "#ff9a6a", "right", "700");
  }
}

export function drawMinimap(ctx, state, palette) {
  const w = 196, h = 136, x = VIEW.width - w - 14, y = 14;
  panel(ctx, x, y, w, h, palette, 0.80);
  const sx = (wx) => x + 10 + ((wx + 3200) / 6400) * (w - 20);
  const sz = (wz) => y + h - 10 - ((wz + 3200) / 6400) * (h - 20);
  // Lake, strip, village.
  ctx.beginPath();
  ctx.ellipse(sx(WORLD.lake.x), sz(WORLD.lake.z),
    (WORLD.lake.rx / 6400) * (w - 20), (WORLD.lake.rz / 6400) * (h - 20), 0, 0, Math.PI * 2);
  ctx.fillStyle = "#2a93ad"; ctx.fill();
  text(ctx, "LAKE MIREN", sx(WORLD.lake.x), sz(WORLD.lake.z), 9, "#dff4fa", "center", "700");
  ctx.strokeStyle = "#e8eef2"; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx(WORLD.runway.x), sz(WORLD.runway.z - WORLD.runway.length / 2));
  ctx.lineTo(sx(WORLD.runway.x), sz(WORLD.runway.z + WORLD.runway.length / 2));
  ctx.stroke();
  text(ctx, "STRIP", sx(WORLD.runway.x) + 4, sz(WORLD.runway.z), 9, "#eaf4f9", "left", "700");
  ctx.beginPath(); ctx.arc(sx(WORLD.village.x), sz(WORLD.village.z), 7, 0, Math.PI * 2);
  ctx.fillStyle = "#ffd76a"; ctx.fill();
  text(ctx, "BRIGHTHOLLOW", sx(WORLD.village.x) - 34, sz(WORLD.village.z) - 13, 9,
    "#ffe9b0", "center", "700");
  // Fire cells pulse; the active one gets the cyan ring, as in the world.
  for (const cell of state.cells) {
    const px = sx(cell.x), py = sz(cell.z);
    ctx.beginPath(); ctx.arc(px, py, cell.out ? 4 : 6.5, 0, Math.PI * 2);
    ctx.fillStyle = cell.out ? "#3fae6a" : "#ff5a26"; ctx.fill();
    if (state.activeCell === cell && !cell.out) {
      ctx.beginPath(); ctx.arc(px, py, 11 + Math.sin(state.elapsed * 4) * 2, 0, Math.PI * 2);
      ctx.strokeStyle = palette.cyan; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  // Own ship: a little Pelican wedge pointing along heading.
  const px = sx(state.plane.x), py = sz(state.plane.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(state.plane.heading);
  ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4);
  ctx.lineTo(-7, 8); ctx.closePath();
  ctx.fillStyle = "#ffffff"; ctx.fill();
  ctx.strokeStyle = "#f06423"; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  text(ctx, "N ↑", x + w - 24, y + 14, 11, "#eaf4f9", "center", "800");
}

export function drawWarnings(ctx, state, palette, time) {
  const plane = state.plane, msgs = [];
  if (plane.stall && !plane.landed) msgs.push(["STALL — NOSE DOWN, ADD POWER", "#ff5a3c"]);
  else if (plane.scooping) msgs.push([`SCOOPING · ${Math.round(plane.water * 100)}%`, palette.cyan]);
  else if (plane.dropping > 0) msgs.push(["LOAD AWAY", "#bfe6f2"]);
  if (plane.fuel < 0.18 && plane.fuel > 0) msgs.push(["FUEL LOW — STRIP OR LAKE", palette.amber]);
  if (plane.fuel <= 0) msgs.push(["FLAMEOUT — GLIDE HER HOME", "#ff5a3c"]);
  if (plane.heat > 0.45) msgs.push(["HEAT! CLIMB OUT OF THE COLUMN", "#ff8a3c"]);
  if (plane.landed) msgs.push(["ON THE SURFACE — THROTTLE UP TO FLY · refuel/repair done", "#8fe3a8"]);
  msgs.slice(0, 2).forEach(([msg, colour], i) => {
    const blink = msg.startsWith("STALL") && Math.floor(time * 5) % 2 === 0;
    panel(ctx, VIEW.width / 2 - 215, 96 + i * 36, 430, 30, palette, blink ? 0.95 : 0.82);
    text(ctx, msg, VIEW.width / 2, 111 + i * 36, 15, colour, "center", "800");
  });
  // Score popups float up from mid-screen.
  for (const pop of state.popups) {
    const t = pop.age / 1.6;
    ctx.save(); ctx.globalAlpha = clamp(1.4 - t, 0, 1);
    text(ctx, pop.text, VIEW.width / 2, 168 - t * 44, 24, pop.colour, "center", "900");
    ctx.restore();
  }
}

export function drawHud(ctx, state, palette, time) {
  drawHeadingRibbon(ctx, state.plane, palette);
  tape(ctx, 20, 196, 150, state.plane.speed * 1.94, 20,
    (v) => String(v), palette, stallSpeed(state.plane) * 1.94);
  text(ctx, "KT", 57, 182, 12, "#9fc3d8", "center", "800");
  tape(ctx, VIEW.width - 94, 196, 150, Math.max(0, state.plane.y), 100,
    (v) => String(v), palette);
  text(ctx, "ALT m", VIEW.width - 57, 182, 12, "#9fc3d8", "center", "800");
  drawObjectiveCard(ctx, state, palette);
  drawMinimap(ctx, state, palette);
  drawInstrumentCluster(ctx, state.plane, palette);
  drawWarnings(ctx, state, palette, time);
  // Wind readout: the drop pilot's best friend.
  panel(ctx, VIEW.width / 2 - 104, VIEW.height - 40, 208, 28, palette, 0.78);
  const windFrom = headingDeg(Math.atan2(-state.wind.x, -state.wind.z));
  text(ctx, `WIND ${String(windFrom).padStart(3, "0")}° / ${Math.round(Math.hypot(state.wind.x, state.wind.z) * 1.94)} KT`,
    VIEW.width / 2, VIEW.height - 26, 13, "#cfe6f5", "center", "700");
}
