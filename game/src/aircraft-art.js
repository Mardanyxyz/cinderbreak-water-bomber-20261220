// The CB-9 Pelican drawn from chase view: high wing, twin props with blur
// discs, boat hull, orange rescue livery, tank doors that open on the drop.
// Vector shapes only, so she stays crisp at any window size.
import { clamp } from "./config.js";

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
function ellipse(ctx, x, y, rx, ry, fill, alpha = 1) {
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill; ctx.fill(); ctx.restore();
}

// view: {cx, cy, scale} anchor; plane supplies bank/pitch/prop/throttle state.
export function drawAircraft(ctx, plane, view, palette, time) {
  const bob = Math.sin(time * 2.1) * 2.2 + (plane.stall ? Math.sin(time * 31) * 2.6 : 0);
  const cx = view.cx, cy = view.cy + bob - plane.pitch * 46;
  const s = view.scale;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.bank * 0.92);
  ctx.scale(s, s);

  // Soft shadow blob is drawn by the renderer on the ground; here the airframe.
  // Tailplane and fin first (furthest from the chase camera's eye line).
  poly(ctx, [[-64, 30], [-26, 20], [26, 20], [64, 30], [58, 39], [-58, 39]], "#d8dee2");
  poly(ctx, [[-64, 30], [-42, 25], [-40, 37], [-58, 39]], "#f06423");
  poly(ctx, [[64, 30], [42, 25], [40, 37], [58, 39]], "#f06423");
  poly(ctx, [[-7, 22], [0, -34], [9, 22]], "#e8541d");           // fin
  poly(ctx, [[-7, 22], [0, -34], [2, 22]], "#ff7a33");
  ctx.fillStyle = "#fff"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
  ctx.fillText("09", 1, 8);

  // Wing: long, slightly tapered, orange tips and dark walkway stripes.
  const wingY = -16 + Math.sin(time * 1.3) * 1.2;
  poly(ctx, [[-238, wingY + 16], [-52, wingY - 8], [52, wingY - 8], [238, wingY + 16],
    [226, wingY + 30], [-226, wingY + 30]], "#eef1f3");
  poly(ctx, [[-238, wingY + 16], [-168, wingY + 4], [-162, wingY + 29], [-226, wingY + 30]], "#f06423");
  poly(ctx, [[238, wingY + 16], [168, wingY + 4], [162, wingY + 29], [226, wingY + 30]], "#f06423");
  poly(ctx, [[-150, wingY + 2], [-58, wingY - 6], [-56, wingY + 2], [-148, wingY + 12]], "#39434c");
  poly(ctx, [[150, wingY + 2], [58, wingY - 6], [56, wingY + 2], [148, wingY + 12]], "#39434c");
  // Aileron hinge lines and flap tracks: the "built, not drawn" detail.
  ctx.strokeStyle = "rgba(40,52,62,.45)"; ctx.lineWidth = 1.6;
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(sx * 70, wingY + 12); ctx.lineTo(sx * 222, wingY + 24); ctx.stroke();
    for (const fx of [96, 140, 184]) {
      ctx.beginPath(); ctx.moveTo(sx * fx, wingY + 6 + fx * 0.045);
      ctx.lineTo(sx * fx, wingY + 22 + fx * 0.045); ctx.stroke();
    }
  }
  // Navigation lights: red port, green starboard, white tail strobe.
  const strobe = (time % 1.1) < 0.07;
  ellipse(ctx, -236, wingY + 22, 5, 5, "#ff3b30", 0.95);
  ellipse(ctx, 236, wingY + 22, 5, 5, "#2ee66b", 0.95);
  if (strobe) ellipse(ctx, 0, 34, 7, 7, "#ffffff", 0.9);

  // Engine nacelles and prop blur discs with a hint of individual blades.
  for (const sx of [-1, 1]) {
    const ex = sx * 104, ey = wingY + 4;
    ellipse(ctx, ex, ey + 16, 17, 30, "#2c363f");
    ellipse(ctx, ex, ey + 8, 15, 24, "#46525d");
    ellipse(ctx, ex, ey - 4, 12, 13, "#f06423");
    const blur = 0.05 + plane.throttle * 0.09;
    ellipse(ctx, ex, ey - 8, 46, 46, "#dfe9ee", blur);
    ctx.save(); ctx.translate(ex, ey - 8); ctx.rotate(plane.propPhase * sx);
    ctx.strokeStyle = "rgba(24,30,36,.55)"; ctx.lineWidth = 5; ctx.lineCap = "round";
    for (let b = 0; b < 3; b++) {
      const a = (b / 3) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 43, Math.sin(a) * 43); ctx.stroke();
    }
    ctx.restore();
    ellipse(ctx, ex, ey - 8, 6, 6, "#ffb43a");
    // Exhaust shimmer under each nacelle at high throttle.
    if (plane.throttle > 0.65) {
      ellipse(ctx, ex + sx * 6, ey + 48, 7, 16, "#cfd8dc", 0.16 + plane.throttle * 0.1);
    }
  }

  // Fuselage: boat hull seen from behind-above, spine highlight, cheatline.
  const hull = ctx.createLinearGradient(-46, 0, 46, 0);
  hull.addColorStop(0, "#c3ccd2"); hull.addColorStop(0.42, "#f4f6f7");
  hull.addColorStop(0.58, "#ffffff"); hull.addColorStop(1, "#aeb9c0");
  poly(ctx, [[-30, -34], [30, -34], [44, 6], [34, 52], [12, 74], [-12, 74], [-34, 52], [-44, 6]], hull);
  poly(ctx, [[-44, 6], [44, 6], [40, 26], [-40, 26]], "#f06423");       // cheatline band
  poly(ctx, [[-40, 26], [40, 26], [34, 52], [12, 74], [-12, 74], [-34, 52]], "#39434c"); // hull step
  // Cockpit glazing with sky reflection and two lit instrument glints.
  poly(ctx, [[-27, -34], [27, -34], [33, -12], [-33, -12]], "#17384a");
  poly(ctx, [[-27, -34], [-4, -34], [-14, -12], [-33, -12]], "#7fc4dd");
  poly(ctx, [[8, -34], [27, -34], [33, -12], [16, -12]], "#4d87a3");
  ellipse(ctx, -13, -19, 3.2, 2.2, palette.cyan, 0.95);
  ellipse(ctx, 13, -19, 3.2, 2.2, palette.amber, 0.95);
  // Cabin windows marching down the hull sides.
  for (let i = 0; i < 4; i++) {
    ellipse(ctx, -37 + i * 1.5, -2 + i * 9, 4.4, 3.4, "#24485c");
    ellipse(ctx, 37 - i * 1.5, -2 + i * 9, 4.4, 3.4, "#24485c");
  }
  // Tank doors: shut lines normally, swung open while the load leaves.
  const open = plane.dropping > 0 ? clamp(plane.dropping / 0.35, 0, 1) : 0;
  ctx.strokeStyle = "rgba(20,26,32,.6)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, 30); ctx.lineTo(0, 66); ctx.stroke();
  if (open > 0) {
    poly(ctx, [[0, 32], [-26 * open - 4, 52], [-8, 68], [0, 66]], "#222b33");
    poly(ctx, [[0, 32], [26 * open + 4, 52], [8, 68], [0, 66]], "#222b33");
    ellipse(ctx, 0, 74, 17, 9, "#bfe6f2", 0.75);
  }
  // Scoop probes tucked under the hull step, spray root when they bite.
  for (const sx of [-1, 1]) {
    poly(ctx, [[sx * 14, 58], [sx * 20, 58], [sx * 17, 78]], "#222b33");
  }
  if (plane.spray > 0.1) {
    ellipse(ctx, 0, 82, 42 * plane.spray, 10, "#eaf7fb", 0.55 * plane.spray);
  }
  // Registration and rescue titles, small but legible in the cover shot.
  ctx.fillStyle = "#22303b"; ctx.font = "bold 13px sans-serif";
  ctx.fillText("CINDERBREAK 09", 0, -40);
  ctx.fillStyle = "#ffffff"; ctx.font = "bold 10px sans-serif";
  ctx.fillText("RESCUE · FIRE", 0, 20);
  ctx.restore();
}

// Cockpit frame for camera C: glareshield, pillars and a lit panel edge.
// The gauges themselves live in hud-instruments.js.
export function drawCockpitFrame(ctx, plane, view, palette) {
  const { width: W, height: H } = view;
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-plane.bank * 0.35);
  ctx.translate(-W / 2, -H / 2);
  const dashY = H - 118;
  const grad = ctx.createLinearGradient(0, dashY - 30, 0, H);
  grad.addColorStop(0, palette.panelEdge); grad.addColorStop(0.18, palette.panel);
  grad.addColorStop(1, "#0c1218");
  ctx.beginPath();
  ctx.moveTo(-40, H + 40); ctx.lineTo(-40, dashY + 34);
  ctx.quadraticCurveTo(W * 0.5, dashY - 46, W + 40, dashY + 34);
  ctx.lineTo(W + 40, H + 40); ctx.closePath();
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = "rgba(255,180,58,.5)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-40, dashY + 34);
  ctx.quadraticCurveTo(W * 0.5, dashY - 46, W + 40, dashY + 34); ctx.stroke();
  // Pillars with rivet dots.
  for (const sx of [0, 1]) {
    const x = sx ? W - 64 : 64;
    poly(ctx, [[x - 30, -20], [x + 16, -20], [x + (sx ? -34 : 34), dashY + 20],
      [x + (sx ? -78 : 78), dashY + 20]], palette.panel);
    ctx.fillStyle = "rgba(255,255,255,.35)";
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.arc(x + (sx ? -1 : 1) * i * 4.4, 26 + i * 52, 2.1, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Compass card housing on the glareshield centre.
  ellipse(ctx, W / 2, dashY - 6, 30, 17, "#0d151d");
  ellipse(ctx, W / 2, dashY - 8, 24, 12, "#1d3a4a");
  ctx.restore();
}
