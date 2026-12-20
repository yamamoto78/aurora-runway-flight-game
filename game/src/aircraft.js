// The aeroplane herself: a little low-wing courier built from shaded 3D
// facets (fuselage rings, tapered wings, canopy, spinning prop, gear that
// folds away), plus the cockpit frame and instrument panel for cockpit view.
import { PALETTE, clamp, deg } from './config.js';

const SUN = (() => { const v = [0.62, 0.4, 0.46]; const l = Math.hypot(...v); return v.map((n) => n / l); })();

/** Orthonormal basis of the airframe: right, up and nose-forward vectors. */
export function planeBasis(plane) {
  const sh = Math.sin(plane.heading), ch = Math.cos(plane.heading);
  const sp = Math.sin(plane.pitch), cp = Math.cos(plane.pitch);
  const fwd = [sh * cp, sp, ch * cp];
  const right0 = [ch, 0, -sh];
  const up0 = [
    fwd[1] * right0[2] - fwd[2] * right0[1],
    fwd[2] * right0[0] - fwd[0] * right0[2],
    fwd[0] * right0[1] - fwd[1] * right0[0],
  ];
  const cr = Math.cos(plane.roll), sr = Math.sin(plane.roll);
  const right = right0.map((v, i) => v * cr - up0[i] * sr);
  const up = up0.map((v, i) => v * cr + right0[i] * sr);
  return { right, up, fwd };
}

/** Local airframe point (x right, y up, z nose) to world coordinates. */
export function localToWorld(plane, basis, p) {
  return [
    plane.x + basis.right[0] * p[0] + basis.up[0] * p[1] + basis.fwd[0] * p[2],
    plane.y + basis.right[1] * p[0] + basis.up[1] * p[1] + basis.fwd[1] * p[2],
    plane.z + basis.right[2] * p[0] + basis.up[2] * p[1] + basis.fwd[2] * p[2],
  ];
}

const rgbCache = new Map();
function shade(hex, amount) {
  if (!rgbCache.has(hex)) {
    rgbCache.set(hex, [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  }
  const [r, g, b] = rgbCache.get(hex);
  const warm = 1 + amount * 0.06; // dawn light warms the lit side
  return `rgb(${clamp(r * amount * warm, 0, 255) | 0},${clamp(g * amount, 0, 255) | 0},${clamp(b * amount * (2 - warm), 0, 255) | 0})`;
}

/** Build the facet list once per frame (gear/flaps/prop move, so no caching). */
function buildFaces(plane, t) {
  const faces = [];
  const add = (points, colour, alpha = 1) => faces.push({ points, colour, alpha });

  // Fuselage: rings from tail cone to spinner backplate.
  const rings = [
    [-4.9, 0.16, 0.34], [-4.2, 0.34, 0.3], [-3.0, 0.52, 0.22], [-1.4, 0.68, 0.1],
    [0.4, 0.78, 0.02], [1.8, 0.8, 0.0], [3.1, 0.72, -0.04], [4.1, 0.58, -0.05], [4.75, 0.4, -0.05],
  ]; // [z, radius, centreY]
  const SEG = 10;
  for (let r = 0; r < rings.length - 1; r += 1) {
    for (let s = 0; s < SEG; s += 1) {
      const a0 = (s / SEG) * Math.PI * 2, a1 = ((s + 1) / SEG) * Math.PI * 2;
      const pt = (ring, a) => [Math.cos(a) * ring[1] * 0.92, ring[2] + Math.sin(a) * ring[1], ring[0]];
      // The orange cheatline runs along the flank at ring height.
      const flank = Math.abs(Math.sin((a0 + a1) / 2)) < 0.34 && rings[r][0] > -3.4 && rings[r][0] < 3.4;
      add([pt(rings[r], a0), pt(rings[r], a1), pt(rings[r + 1], a1), pt(rings[r + 1], a0)],
        flank ? PALETTE.planeStripe : PALETTE.planeBody);
    }
  }

  // Wings: tapered, slight dihedral, orange tips, aileron split line.
  for (const side of [-1, 1]) {
    const root = 0.55, tip = 6.6, yRoot = -0.34, yTip = 0.06, thick = 0.13;
    const corner = (x, z, dy) => [side * x, (x < 2 ? yRoot : yTip) + dy, z];
    const top = [corner(root, 1.35, thick), corner(tip, 0.72, thick), corner(tip, -0.62, thick), corner(root, -1.05, thick)];
    const bot = top.map((p) => [p[0], p[1] - thick * 2, p[2]]);
    add(top, PALETTE.planeBody); add([...bot].reverse(), '#cfd6da');
    add([top[1], top[2], bot[2], bot[1]], PALETTE.planeStripe);       // tip cap
    add([top[0], top[1], bot[1], bot[0]], PALETTE.planeAccent);       // leading edge
    add([top[2], top[3], bot[3], bot[2]], '#9fb2ba');                 // trailing edge
    // Flap / aileron panel, droops with the flap lever.
    const droop = plane.flaps * 0.3;
    const fx0 = 0.8, fx1 = 3.4;
    add([[side * fx0, yRoot - 0.02, -1.05], [side * fx1, yTip - 0.18, -0.86],
      [side * fx1, yTip - 0.18 - droop, -1.3], [side * fx0, yRoot - 0.02 - droop, -1.52]],
      PALETTE.planeAccent);
    // Wingtip navigation light: red port, green starboard, blinking strobe.
    const strobe = (t % 1.1) < 0.07;
    add([[side * tip, yTip, 0.1], [side * (tip + 0.16), yTip, 0.02], [side * tip, yTip, -0.12]],
      strobe ? '#ffffff' : (side < 0 ? '#ff4444' : '#33ff77'));
  }

  // Tailplane and fin with the courier's orange flash.
  for (const side of [-1, 1]) {
    add([[side * 0.2, 0.42, -3.9], [side * 2.5, 0.55, -4.25], [side * 2.5, 0.55, -4.95], [side * 0.2, 0.42, -4.9]],
      PALETTE.planeBody);
  }
  add([[0, 0.4, -3.55], [0, 1.95, -4.35], [0, 1.95, -4.95], [0, 0.4, -4.95]], PALETTE.planeAccent);
  add([[0.03, 1.15, -4.05], [0.03, 1.9, -4.4], [0.03, 1.9, -4.9], [0.03, 1.15, -4.9]], PALETTE.planeStripe);
  add([[-0.03, 1.15, -4.05], [-0.03, 1.15, -4.9], [-0.03, 1.9, -4.9], [-0.03, 1.9, -4.4]], PALETTE.planeStripe);

  // Canopy: faceted bubble, dawn glass.
  const canopyRings = [[0.1, 0.52, 0.52], [0.9, 0.6, 0.66], [1.7, 0.55, 0.6], [2.35, 0.34, 0.38]];
  for (let r = 0; r < canopyRings.length - 1; r += 1) {
    for (let s = 0; s < 6; s += 1) {
      const a0 = (s / 6) * Math.PI, a1 = ((s + 1) / 6) * Math.PI;
      const pt = (ring, a) => [Math.cos(a) * ring[1], ring[2] + Math.sin(a) * ring[1] * 0.72, ring[0]];
      add([pt(canopyRings[r], a0), pt(canopyRings[r], a1), pt(canopyRings[r + 1], a1), pt(canopyRings[r + 1], a0)],
        s === 2 ? '#cfeaf2' : '#3d6a82', 0.92);
    }
  }

  // Landing gear: legs, spats and wheels when down; tucked doors when up.
  if (plane.gearDown) {
    for (const side of [-1, 1]) {
      add([[side * 1.15, -0.42, 0.55], [side * 1.32, -0.42, 0.55], [side * 1.42, -1.42, 0.5], [side * 1.25, -1.42, 0.5]], '#5a6a72');
      const wheel = [];
      for (let s = 0; s < 8; s += 1) {
        const a = (s / 8) * Math.PI * 2;
        wheel.push([side * 1.34, -1.48 + Math.sin(a) * 0.34, 0.5 + Math.cos(a) * 0.34]);
      }
      add(wheel, '#22262b');
      add([[side * 1.34, -1.48, 0.16], [side * 1.34, -1.48, 0.84], [side * 1.34, -1.14, 0.5]], '#8fa3ad');
    }
    add([[0, -0.5, 3.3], [0.12, -0.5, 3.3], [0.12, -1.35, 3.35], [0, -1.35, 3.35]], '#5a6a72');
    const nose = [];
    for (let s = 0; s < 8; s += 1) {
      const a = (s / 8) * Math.PI * 2;
      nose.push([0.06, -1.42 + Math.sin(a) * 0.27, 3.35 + Math.cos(a) * 0.27]);
    }
    add(nose, '#22262b');
  } else {
    add([[-1.5, -0.52, 0.9], [1.5, -0.52, 0.9], [1.5, -0.52, 0.05], [-1.5, -0.52, 0.05]], '#b9c4ca');
  }

  // Spinner and the blurred prop disc, blades ghosting through it.
  add([[0, 0.32, 4.72], [0.3, -0.05, 4.72], [0, -0.42, 4.72], [-0.3, -0.05, 4.72], [0, -0.05, 5.35]], PALETTE.planeStripe);
  return faces;
}

/** Draw the plane through the camera projection, painter-sorted by facet. */
export function drawAircraft(ctx, cam, plane, t) {
  const basis = planeBasis(plane);
  const faces = buildFaces(plane, t);
  const drawn = [];
  for (const face of faces) {
    const world = face.points.map((p) => localToWorld(plane, basis, p));
    const proj = world.map((p) => cam.project(p[0], p[1], p[2]));
    if (proj.some((p) => !p)) continue;
    // Face normal for dawn shading.
    const [a, b, c] = world;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const nl = Math.hypot(...n) || 1; n = n.map((x) => x / nl);
    const lit = 0.74 + 0.5 * Math.abs(n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]);
    const depth = proj.reduce((sum, p) => sum + p.d, 0) / proj.length;
    drawn.push({ proj, depth, colour: shade(face.colour, lit), alpha: face.alpha });
  }
  drawn.sort((a, b) => b.depth - a.depth);
  for (const face of drawn) {
    ctx.globalAlpha = face.alpha;
    ctx.fillStyle = face.colour;
    ctx.beginPath();
    face.proj.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,40,60,0.18)'; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Propeller: translucent disc plus two ghost blades at the live angle.
  const centre = cam.project(...localToWorld(plane, basis, [0, -0.05, 4.95]));
  const rim = cam.project(...localToWorld(plane, basis, [0, 1.55, 4.95]));
  if (centre && rim) {
    const radius = Math.hypot(rim.x - centre.x, rim.y - centre.y);
    const disc = ctx.createRadialGradient(centre.x, centre.y, radius * 0.1, centre.x, centre.y, radius);
    disc.addColorStop(0, 'rgba(30,36,44,0.05)');
    disc.addColorStop(0.85, `rgba(30,36,44,${0.10 + plane.rpm * 0.16})`);
    disc.addColorStop(1, 'rgba(30,36,44,0.02)');
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(centre.x, centre.y, radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(24,30,38,${0.25 + plane.rpm * 0.4})`;
    ctx.lineWidth = Math.max(2, radius * 0.09); ctx.lineCap = 'round';
    for (const offset of [0, Math.PI]) {
      const a = plane.propAngle + offset;
      const tip = cam.project(...localToWorld(plane, basis,
        [Math.cos(a) * 1.5, -0.05 + Math.sin(a) * 1.5, 4.95]));
      if (tip) { ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(tip.x, tip.y); ctx.stroke(); }
    }
    ctx.lineCap = 'butt';
  }
  // Beacon pulse on the fin.
  if ((t % 1.4) < 0.12) {
    const beacon = cam.project(...localToWorld(plane, basis, [0, 2.0, -4.65]));
    if (beacon) {
      const glow = ctx.createRadialGradient(beacon.x, beacon.y, 0, beacon.x, beacon.y, 16);
      glow.addColorStop(0, 'rgba(255,70,60,0.9)'); glow.addColorStop(1, 'rgba(255,70,60,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(beacon.x, beacon.y, 16, 0, Math.PI * 2); ctx.fill();
    }
  }
}

/** Cockpit view furniture: glareshield, pillars, yoke and lit round gauges. */
export function drawCockpit(ctx, plane, w, h, t) {
  const horizonDip = clamp(-plane.pitch, -0.5, 0.5) * h * 0.22;
  // Window pillars and roof.
  ctx.fillStyle = '#14202e';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(w * 0.16, 0); ctx.lineTo(w * 0.055, h * 0.72); ctx.lineTo(0, h * 0.78);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 0); ctx.lineTo(w * 0.84, 0); ctx.lineTo(w * 0.945, h * 0.72); ctx.lineTo(w, h * 0.78);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.045);
  ctx.fillRect(w * 0.495, 0, w * 0.01, h * 0.17); // centre post
  // Nose cowl and prop arc low in the windscreen.
  ctx.fillStyle = PALETTE.planeAccent;
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.86 + horizonDip * 0.3, w * 0.17, h * 0.13, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(20,26,34,${0.1 + plane.rpm * 0.18})`;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(w / 2, h * 0.78 + horizonDip * 0.3, h * 0.21, Math.PI * 1.18, Math.PI * 1.82); ctx.stroke();

  // Instrument panel.
  const panelY = h * 0.74;
  const grad = ctx.createLinearGradient(0, panelY, 0, h);
  grad.addColorStop(0, '#1d2c3c'); grad.addColorStop(1, '#0d1622');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h); ctx.lineTo(0, panelY + 26);
  ctx.quadraticCurveTo(w / 2, panelY - 34, w, panelY + 26);
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,255,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, panelY + 26); ctx.quadraticCurveTo(w / 2, panelY - 34, w, panelY + 26); ctx.stroke();

  const gauge = (cx, cy, r, label, value, min, max, unit, dangerFrom = null) => {
    ctx.fillStyle = '#0a141f';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(160,225,255,0.65)'; ctx.lineWidth = 2; ctx.stroke();
    for (let i = 0; i <= 10; i += 1) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.strokeStyle = dangerFrom !== null && min + (max - min) * i / 10 >= dangerFrom ? PALETTE.danger : PALETTE.hudDim;
      ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
      ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
    const frac = clamp((value - min) / (max - min), 0, 1);
    const na = Math.PI * 0.75 + frac * Math.PI * 1.5;
    ctx.strokeStyle = PALETTE.amber; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(na) * r * 0.8, cy + Math.sin(na) * r * 0.8); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = PALETTE.hud; ctx.textAlign = 'center';
    ctx.font = `600 ${Math.round(r * 0.34)}px ${PALETTE.mono}`;
    ctx.fillText(`${Math.round(value)}${unit}`, cx, cy + r * 0.52);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = `600 ${Math.round(r * 0.26)}px ${PALETTE.font}`;
    ctx.fillText(label, cx, cy - r * 0.38);
  };
  const gy = panelY + h * 0.115, gr = h * 0.072;
  gauge(w * 0.265, gy, gr, 'AIRSPEED', plane.speed * 1.944, 0, 220, 'kt');
  gauge(w * 0.39, gy, gr, 'ALTITUDE', Math.max(0, (plane.y - 12) * 3.281), 0, 3000, 'ft');
  gauge(w * 0.61, gy, gr, 'RPM', plane.rpm * 2600, 0, 2800, '', 2500);
  gauge(w * 0.735, gy, gr, 'FUEL', plane.fuel, 0, 100, '%');
  // Compass card between the gauges.
  ctx.fillStyle = '#0a141f';
  ctx.beginPath(); ctx.arc(w * 0.5, gy, gr, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(160,225,255,0.65)'; ctx.stroke();
  ctx.save();
  ctx.translate(w * 0.5, gy); ctx.rotate(-plane.heading);
  ctx.fillStyle = PALETTE.hud; ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(gr * 0.42)}px ${PALETTE.font}`;
  for (const [label, a] of [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', Math.PI * 1.5]]) {
    ctx.fillText(label, Math.sin(a) * gr * 0.62, -Math.cos(a) * gr * 0.62 + gr * 0.16);
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, gy - gr * 0.95); ctx.lineTo(w * 0.5 - 6, gy - gr * 0.72); ctx.lineTo(w * 0.5 + 6, gy - gr * 0.72);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.hud; ctx.textAlign = 'center';
  ctx.font = `600 ${Math.round(gr * 0.3)}px ${PALETTE.mono}`;
  ctx.fillText(`${String(Math.round(deg(plane.heading))).padStart(3, '0')}°`, w * 0.5, gy + gr + 24);
  // Yoke, turning with the ailerons.
  ctx.save();
  ctx.translate(w * 0.5, h * 1.09); ctx.rotate(clamp(plane.roll, -1, 1) * 0.5);
  ctx.strokeStyle = '#2c3e50'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, w * 0.068, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  ctx.restore(); ctx.lineCap = 'butt';
  // Gear lights: three greens when down and locked.
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = plane.gearDown ? PALETTE.good : '#3a2c22';
    ctx.beginPath(); ctx.arc(w * 0.845 + i * 26, panelY + 44, 8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = PALETTE.hudDim; ctx.textAlign = 'left';
  ctx.font = `600 13px ${PALETTE.font}`;
  ctx.fillText('GEAR', w * 0.845 - 4, panelY + 26);
  if ((t % 1) < 0.6 && plane.stalled) {
    ctx.fillStyle = PALETTE.danger; ctx.textAlign = 'center';
    ctx.font = `800 30px ${PALETTE.font}`;
    ctx.fillText('STALL', w / 2, h * 0.3);
  }
}
