// The valley at dawn, projected honestly: a painter-sorted terrain mesh with
// sun shading and fog, river, town, harbour, runway and aurora rings, all
// through one pinhole camera the HUD and aircraft share.
import { PALETTE, RUNWAY, VIEW, WORLD, clamp, lerp } from './config.js';
import { riverX, terrainColour, terrainHeight } from './world.js';
import { drawAircraft, drawCockpit } from './aircraft.js';

const SUN_DIR = [0.78, 0.21, 0.42]; // low in the east-north-east
const FOG = [233, 191, 167];

/**
 * Chase or cockpit camera for the plane. Returns project(x,y,z) giving
 * screen {x, y, d:depth, s:pixels-per-metre} or null behind the lens.
 */
export function makeCamera(plane, mode, w, h, t = 0, shake = 0) {
  const sh = Math.sin(plane.heading), ch = Math.cos(plane.heading);
  let pos, pitch, roll;
  if (mode === 'cockpit') {
    pos = [plane.x + sh * 1.4, plane.y + 1.25, plane.z + ch * 1.4];
    pitch = plane.pitch; roll = plane.roll;
  } else {
    const dist = plane.camDist || 25;
    const backPitch = plane.pitch * 0.55;
    pos = [
      plane.x - sh * Math.cos(backPitch) * dist,
      plane.y + 5.0 - Math.sin(backPitch) * dist * 0.5,
      plane.z - ch * Math.cos(backPitch) * dist,
    ];
    pitch = plane.pitch * 0.62 - 0.14; roll = plane.roll * 0.55;
  }
  if (shake > 0) {
    pos[0] += Math.sin(t * 47) * shake; pos[1] += Math.cos(t * 53) * shake;
  }
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const fwd = [sh * cp, sp, ch * cp];
  const right0 = [ch, 0, -sh];
  const up0 = [
    fwd[1] * right0[2] - fwd[2] * right0[1],
    fwd[2] * right0[0] - fwd[0] * right0[2],
    fwd[0] * right0[1] - fwd[1] * right0[0],
  ];
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right = right0.map((v, i) => v * cr - up0[i] * sr);
  const up = up0.map((v, i) => v * cr + right0[i] * sr);
  const focal = (h / 2) / Math.tan(VIEW.fov / 2);
  return {
    pos, fwd, right, up, focal, w, h,
    project(x, y, z) {
      const dx = x - pos[0], dy = y - pos[1], dz = z - pos[2];
      const d = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
      if (d < 1.2) return null;
      const rx = dx * right[0] + dy * right[1] + dz * right[2];
      const uy = dx * up[0] + dy * up[1] + dz * up[2];
      return { x: w / 2 + (rx / d) * focal, y: h / 2 - (uy / d) * focal, d, s: focal / d };
    },
  };
}

function fogged(rgb, dist, amount = 1) {
  const f = (1 - Math.exp(-dist / 3300)) * amount;
  return `rgb(${lerp(rgb[0], FOG[0], f) | 0},${lerp(rgb[1], FOG[1], f) | 0},${lerp(rgb[2], FOG[2], f) | 0})`;
}
function poly(ctx, points, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.fill();
}

// ---- sky ---------------------------------------------------------------------

function drawSky(ctx, cam, plane, t) {
  const { w, h } = cam;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#131c3f');
  grad.addColorStop(0.34, '#2c3e6e');
  grad.addColorStop(0.55, '#7a6a9e');
  grad.addColorStop(0.72, '#e8907c');
  grad.addColorStop(0.86, '#ffc98a');
  grad.addColorStop(1, '#ffe3ae');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);

  // Stars fading out toward the dawn, drifting with heading parallax.
  const shift = -plane.heading * 160;
  for (let i = 0; i < 130; i += 1) {
    const sx = ((i * 173.3 + shift) % (w + 40) + w + 40) % (w + 40) - 20;
    const sy = ((i * 97.7) % (h * 0.42));
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.8 + i * 1.7));
    ctx.fillStyle = `rgba(255,255,255,${(0.75 - sy / (h * 0.55)) * tw})`;
    ctx.fillRect(sx, sy, i % 7 === 0 ? 2.2 : 1.3, i % 7 === 0 ? 2.2 : 1.3);
  }

  // Aurora ribbons — the valley's namesake — waving slowly overhead.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let band = 0; band < 3; band += 1) {
    const baseY = h * (0.09 + band * 0.08);
    const gradA = ctx.createLinearGradient(0, baseY - 30, 0, baseY + 90);
    const hue = band === 1 ? '150,110,255' : '70,255,180';
    gradA.addColorStop(0, `rgba(${hue},0)`);
    gradA.addColorStop(0.45, `rgba(${hue},${0.22 - band * 0.045})`);
    gradA.addColorStop(1, `rgba(${hue},0)`);
    ctx.fillStyle = gradA;
    ctx.beginPath();
    for (let x = -40; x <= w + 40; x += 32) {
      const y = baseY + Math.sin(x * 0.004 + t * 0.22 + band * 1.9 + plane.heading * 1.4) * 26
        + Math.sin(x * 0.011 - t * 0.13) * 9;
      if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let x = w + 40; x >= -40; x -= 32) {
      const y = baseY + 54 + Math.sin(x * 0.004 + t * 0.22 + band * 1.9 + plane.heading * 1.4) * 30;
      ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();

  // The sun itself, low over the eastern ridge, with a warm halo.
  const sun = cam.project(cam.pos[0] + SUN_DIR[0] * 9000, cam.pos[1] + SUN_DIR[1] * 9000, cam.pos[2] + SUN_DIR[2] * 9000);
  if (sun && sun.x > -300 && sun.x < w + 300 && sun.y > -200 && sun.y < h + 200) {
    const halo = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, 330);
    halo.addColorStop(0, 'rgba(255,236,190,0.95)');
    halo.addColorStop(0.12, 'rgba(255,196,120,0.55)');
    halo.addColorStop(1, 'rgba(255,160,110,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 330, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3d0';
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 30, 0, Math.PI * 2); ctx.fill();
  }
}

// ---- terrain -----------------------------------------------------------------

const heightCache = new Map();
function cachedHeight(x, z) {
  const key = `${x},${z}`;
  let h = heightCache.get(key);
  if (h === undefined) {
    if (heightCache.size > 90000) heightCache.clear();
    h = terrainHeight(x, z);
    heightCache.set(key, h);
  }
  return h;
}

function drawTerrain(ctx, cam, t) {
  const STEP_M = 58, RANGE = 3050;
  const x0 = Math.floor((cam.pos[0] - RANGE) / STEP_M) * STEP_M;
  const z0 = Math.floor((cam.pos[2] - RANGE) / STEP_M) * STEP_M;
  const n = Math.ceil((RANGE * 2) / STEP_M) + 1;
  const heights = new Float32Array(n * n);
  for (let iz = 0; iz < n; iz += 1) {
    for (let ix = 0; ix < n; ix += 1) {
      heights[iz * n + ix] = cachedHeight(x0 + ix * STEP_M, z0 + iz * STEP_M);
    }
  }
  const quads = [];
  for (let iz = 0; iz < n - 1; iz += 1) {
    for (let ix = 0; ix < n - 1; ix += 1) {
      const cx = x0 + (ix + 0.5) * STEP_M, cz = z0 + (iz + 0.5) * STEP_M;
      const dist = Math.hypot(cx - cam.pos[0], cz - cam.pos[2]);
      if (dist > RANGE) continue;
      const h00 = heights[iz * n + ix], h10 = heights[iz * n + ix + 1];
      const h01 = heights[(iz + 1) * n + ix], h11 = heights[(iz + 1) * n + ix + 1];
      const avg = (h00 + h10 + h01 + h11) / 4;
      const vy = (hh) => Math.max(hh, WORLD.seaLevel);
      const corners = [
        cam.project(x0 + ix * STEP_M, vy(h00), z0 + iz * STEP_M),
        cam.project(x0 + (ix + 1) * STEP_M, vy(h10), z0 + iz * STEP_M),
        cam.project(x0 + (ix + 1) * STEP_M, vy(h11), z0 + (iz + 1) * STEP_M),
        cam.project(x0 + ix * STEP_M, vy(h01), z0 + (iz + 1) * STEP_M),
      ];
      if (corners.some((p) => !p)) continue;
      if (corners.every((p) => p.x < -80 || p.x > cam.w + 80 || p.y < -80 || p.y > cam.h + 80)) continue;
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / STEP_M;
      let rgb = terrainColour(cx, cz, avg, slope);
      // Sun shading from the height gradient.
      const gx = (h10 + h11 - h00 - h01) / (2 * STEP_M);
      const gz = (h01 + h11 - h00 - h10) / (2 * STEP_M);
      const inv = 1 / Math.hypot(gx, 1, gz);
      const lit = clamp(0.74 + 0.55 * ((-gx * SUN_DIR[0] + SUN_DIR[1] - gz * SUN_DIR[2]) * inv), 0.45, 1.18);
      const jitter = 0.98 + 0.035 * Math.abs(Math.sin(cx * 12.9898 + cz * 78.233));
      rgb = rgb.map((v) => clamp(v * lit * jitter, 0, 255));
      if (avg < WORLD.seaLevel + 0.6) {
        // Water: dawn glitter path and slow swell bands.
        const glitter = Math.max(0, Math.sin(cx * 0.045 + cz * 0.03 + t * 1.6)) ** 6;
        rgb = [rgb[0] + glitter * 130, rgb[1] + glitter * 95, rgb[2] + glitter * 55];
      }
      quads.push({ corners, dist, fill: fogged(rgb, dist) });
    }
  }
  quads.sort((a, b) => b.dist - a.dist);
  for (const quad of quads) poly(ctx, quad.corners, quad.fill);

  // The river ribbon, laid over its floodplain.
  const riverPts = [];
  for (let z = cam.pos[2] - 2800; z <= cam.pos[2] + 2800; z += 110) {
    const cx = riverX(z);
    if (Math.abs(cx - cam.pos[0]) > 3000) continue;
    const y = Math.max(terrainHeight(cx, z), WORLD.seaLevel) + 0.7;
    const left = cam.project(cx - 17, y, z), right = cam.project(cx + 17, y, z);
    if (left && right) riverPts.push({ left, right, dist: left.d });
  }
  riverPts.sort((a, b) => b.dist - a.dist);
  ctx.lineCap = 'round';
  for (let i = 0; i < riverPts.length - 1; i += 1) {
    const a = riverPts[i], b = riverPts[i + 1];
    if (Math.abs(a.left.x - b.left.x) > cam.w) continue;
    const shimmer = 0.5 + 0.5 * Math.sin(t * 2 + i * 1.3);
    poly(ctx, [a.left, a.right, b.right, b.left],
      fogged([38 + shimmer * 34, 116 + shimmer * 36, 150], a.dist, 0.9));
  }
  ctx.lineCap = 'butt';
  drawRoads(ctx, cam);
}

/** Valley roads: airfield to Emberwick, the harbour and North Hollow. */
function drawRoads(ctx, cam) {
  const routes = [
    [[70, -40], [420, 320], [WORLD.town.x - 60, WORLD.town.z - 80]],
    [[-40, -300], [-380, -620], [WORLD.harbour.x + 70, WORLD.harbour.z + 60]],
    [[WORLD.town.x - 120, WORLD.town.z + 120], [180, 1620], [WORLD.village.x + 60, WORLD.village.z - 40]],
    [[30, 420], [260, 900], [riverX(1250) - 40, 1250]],
  ];
  for (const [a, ctrl, b] of routes) {
    let prev = null;
    for (let i = 0; i <= 26; i += 1) {
      const t = i / 26, u = 1 - t;
      const x = u * u * a[0] + 2 * u * t * ctrl[0] + t * t * b[0];
      const z = u * u * a[1] + 2 * u * t * ctrl[1] + t * t * b[1];
      const dx = 2 * u * (ctrl[0] - a[0]) + 2 * t * (b[0] - ctrl[0]);
      const dz = 2 * u * (ctrl[1] - a[1]) + 2 * t * (b[1] - ctrl[1]);
      const len = Math.hypot(dx, dz) || 1;
      const px = -dz / len * 5.5, pz = dx / len * 5.5;
      const y = Math.max(terrainHeight(x, z), WORLD.seaLevel) + 0.55;
      const left = cam.project(x - px, y, z - pz);
      const right = cam.project(x + px, y, z + pz);
      const point = left && right ? { left, right } : null;
      if (prev && point) {
        poly(ctx, [prev.left, prev.right, point.right, point.left],
          fogged([86, 82, 78], prev.left.d, 0.8));
      }
      prev = point;
    }
  }
}

// ---- built things --------------------------------------------------------------

function drawBox(ctx, cam, cx, baseY, cz, w, h, d, rot, wall, roof, litWindows, t) {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const corner = (lx, ly, lz) => cam.project(cx + lx * cos - lz * sin, baseY + ly, cz + lx * sin + lz * cos);
  const b = [corner(-w / 2, 0, -d / 2), corner(w / 2, 0, -d / 2), corner(w / 2, 0, d / 2), corner(-w / 2, 0, d / 2)];
  const tp = [corner(-w / 2, h, -d / 2), corner(w / 2, h, -d / 2), corner(w / 2, h, d / 2), corner(-w / 2, h, d / 2)];
  if ([...b, ...tp].some((p) => !p)) return;
  const dist = b[0].d;
  const shadeWall = (f) => {
    const n = parseInt(wall.slice(1), 16);
    return fogged([((n >> 16) & 255) * f, ((n >> 8) & 255) * f, (n & 255) * f], dist);
  };
  // Only the two walls facing the camera (by screen winding) plus the roof.
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    const area = (b[j].x - b[i].x) * (tp[i].y - b[i].y) - (tp[i].x - b[i].x) * (b[j].y - b[i].y);
    if (area > 0) continue;
    poly(ctx, [b[i], b[j], tp[j], tp[i]], shadeWall(i % 2 ? 0.82 : 1.02));
    if (litWindows && dist < 1150) {
      ctx.fillStyle = `rgba(255,205,110,${0.75 + 0.25 * Math.sin(t * 2 + cx)})`;
      const cols = Math.max(1, Math.round(w / 7)), rows = Math.max(1, Math.round(h / 7));
      for (let rI = 0; rI < rows; rI += 1) {
        for (let cI = 0; cI < cols; cI += 1) {
          if ((rI * 7 + cI * 3 + Math.round(cx)) % 3 === 0) continue;
          const fx = (cI + 0.5) / cols, fy = (rI + 0.55) / (rows + 0.4);
          const wx = lerp(lerp(b[i].x, b[j].x, fx), lerp(tp[i].x, tp[j].x, fx), fy);
          const wy = lerp(lerp(b[i].y, b[j].y, fx), lerp(tp[i].y, tp[j].y, fx), fy);
          const s = clamp(tp[0].s * 1.5, 1, 5);
          ctx.fillRect(wx - s / 2, wy - s / 2, s, s * 1.25);
        }
      }
    }
  }
  // Pitched roof: ridge along the long axis.
  const ridgeA = corner(-w / 2, h + h * 0.34, 0), ridgeB = corner(w / 2, h + h * 0.34, 0);
  if (ridgeA && ridgeB) {
    const n = parseInt(roof.slice(1), 16);
    const roofRgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    poly(ctx, [tp[0], tp[1], ridgeB, ridgeA], fogged(roofRgb.map((v) => v * 1.12), dist));
    poly(ctx, [tp[2], tp[3], ridgeA, ridgeB], fogged(roofRgb.map((v) => v * 0.78), dist));
    poly(ctx, [tp[1], tp[2], ridgeB], fogged(roofRgb.map((v) => v * 0.92), dist));
    poly(ctx, [tp[3], tp[0], ridgeA], fogged(roofRgb.map((v) => v * 0.92), dist));
  }
}

function drawRunway(ctx, cam, plane, t) {
  const y = RUNWAY.elevation + 0.25;
  for (let z = RUNWAY.zMin; z < RUNWAY.zMax; z += 140) {
    const seg = [
      cam.project(-RUNWAY.halfWidth, y, z), cam.project(RUNWAY.halfWidth, y, z),
      cam.project(RUNWAY.halfWidth, y, z + 140), cam.project(-RUNWAY.halfWidth, y, z + 140),
    ];
    if (seg.every(Boolean)) poly(ctx, seg, fogged([52, 56, 62], seg[0].d, 0.55));
  }
  // Apron and taxiway.
  const apronPts = [];
  for (let i = 0; i <= 20; i += 1) {
    const a = (i / 20) * Math.PI * 2;
    const p = cam.project(RUNWAY.apron.x + Math.cos(a) * RUNWAY.apron.radius, y, RUNWAY.apron.z + Math.sin(a) * RUNWAY.apron.radius);
    if (p) apronPts.push(p);
  }
  if (apronPts.length > 8) poly(ctx, apronPts, fogged([66, 70, 76], apronPts[0].d, 0.55));
  const taxi = [cam.project(20, y, -170), cam.project(86, y, -170), cam.project(86, y, -70), cam.project(20, y, -70)];
  if (taxi.every(Boolean)) poly(ctx, taxi, fogged([60, 64, 70], taxi[0].d, 0.55));

  const quad = (x0, z0, x1, z1, fill) => {
    const pts = [cam.project(x0, y + 0.12, z0), cam.project(x1, y + 0.12, z0),
      cam.project(x1, y + 0.12, z1), cam.project(x0, y + 0.12, z1)];
    if (pts.every(Boolean)) poly(ctx, pts, fill);
  };
  // Edge lines, threshold piano keys, centreline dashes, touchdown marks.
  for (let z = RUNWAY.zMin; z < RUNWAY.zMax; z += 140) {
    quad(-RUNWAY.halfWidth + 1, z, -RUNWAY.halfWidth + 2.2, z + 140, 'rgba(240,244,248,0.85)');
    quad(RUNWAY.halfWidth - 2.2, z, RUNWAY.halfWidth - 1, z + 140, 'rgba(240,244,248,0.85)');
  }
  for (let i = 0; i < 8; i += 1) {
    const x = -17.5 + i * 5;
    quad(x, RUNWAY.zMin + 14, x + 2.6, RUNWAY.zMin + 62, 'rgba(245,248,250,0.95)');
    quad(x, RUNWAY.zMax - 62, x + 2.6, RUNWAY.zMax - 14, 'rgba(245,248,250,0.8)');
  }
  for (let z = RUNWAY.zMin + 90; z < RUNWAY.zMax - 80; z += 64) {
    quad(-0.9, z, 0.9, z + 34, 'rgba(245,248,250,0.92)');
  }
  for (const side of [-1, 1]) {
    quad(side * 7 - 1.6, RUNWAY.touchdownZ - 26, side * 7 + 1.6, RUNWAY.touchdownZ + 26, 'rgba(255,217,94,0.95)');
    quad(side * 7 - 1.2, RUNWAY.touchdownZ + 120, side * 7 + 1.2, RUNWAY.touchdownZ + 152, 'rgba(245,248,250,0.85)');
  }
  // Runway numbers, laid on the pavement.
  const numPos = cam.project(0, y + 0.2, RUNWAY.zMin + 118);
  const numDir = cam.project(0, y + 0.2, RUNWAY.zMin + 150);
  if (numPos && numDir && numPos.d < 1400) {
    ctx.save();
    ctx.translate(numPos.x, numPos.y);
    ctx.rotate(Math.atan2(numDir.y - numPos.y, numDir.x - numPos.x) + Math.PI / 2);
    ctx.fillStyle = 'rgba(245,248,250,0.95)';
    ctx.font = `800 ${clamp(numPos.s * 26, 8, 52)}px ${PALETTE.font}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('36', 0, 0);
    ctx.restore();
  }
  // Edge lights and threshold greens.
  for (let z = RUNWAY.zMin; z <= RUNWAY.zMax; z += 80) {
    for (const side of [-1, 1]) {
      const p = cam.project(side * (RUNWAY.halfWidth + 3), y + 0.8, z);
      if (!p || p.d > 2200) continue;
      const r = clamp(p.s * 0.55, 1, 4.5);
      ctx.fillStyle = z === RUNWAY.zMin ? '#51ff8a' : 'rgba(255,220,150,0.95)';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // PAPI glidepath lights beside the touchdown zone: two white, two red = on slope.
  const glide = Math.atan2(Math.max(plane.y - RUNWAY.elevation, 0),
    Math.max(RUNWAY.touchdownZ - plane.z, 1)) * 180 / Math.PI;
  const whites = plane.z < RUNWAY.touchdownZ ? clamp(Math.round((glide - 1.6) / 0.9), 0, 4) : 2;
  for (let i = 0; i < 4; i += 1) {
    const p = cam.project(-RUNWAY.halfWidth - 9 - i * 4.5, y + 1, RUNWAY.touchdownZ);
    if (!p) continue;
    const r = clamp(p.s * 0.8, 1.5, 6);
    ctx.fillStyle = i < whites ? '#ffffff' : '#ff4030';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  // Approach lights marching south from the threshold, strobing in sequence.
  for (let i = 1; i <= 8; i += 1) {
    const z = RUNWAY.zMin - i * 42;
    const p = cam.project(0, RUNWAY.elevation + 1.2, z);
    if (!p || p.d > 2400) continue;
    const strobe = ((t * 1.4 + i * 0.14) % 1) < 0.16;
    ctx.fillStyle = strobe ? '#ffffff' : 'rgba(255,240,200,0.85)';
    ctx.shadowColor = '#fff2c8'; ctx.shadowBlur = strobe ? 16 : 6;
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 0.7, 1.4, 5), 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    if (i === 4) {
      for (const side of [-1, 1]) {
        const bar = cam.project(side * 14, RUNWAY.elevation + 1.2, z);
        if (bar) {
          ctx.fillStyle = 'rgba(255,240,200,0.9)';
          ctx.beginPath(); ctx.arc(bar.x, bar.y, clamp(bar.s * 0.6, 1.2, 4), 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }
  // Windsock by the apron, streaming with the breeze.
  const poleBase = cam.project(52, y, 60), poleTop = cam.project(52, y + 9, 60);
  if (poleBase && poleTop) {
    ctx.strokeStyle = '#dfe6ea'; ctx.lineWidth = Math.max(1, poleBase.s * 0.22);
    ctx.beginPath(); ctx.moveTo(poleBase.x, poleBase.y); ctx.lineTo(poleTop.x, poleTop.y); ctx.stroke();
    const sockEnd = cam.project(52 + 7.5, y + 8.2 + Math.sin(t * 3) * 0.5, 60 + 2);
    if (sockEnd) {
      ctx.strokeStyle = '#ff7a33'; ctx.lineWidth = Math.max(2, poleBase.s * 0.75); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(poleTop.x, poleTop.y); ctx.lineTo(sockEnd.x, sockEnd.y); ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }
}

function drawRing(ctx, cam, ring, state, t, index) {
  // Ring faces the incoming pilot: its plane is perpendicular to travel.
  const pts = [];
  for (let i = 0; i <= 40; i += 1) {
    const a = (i / 40) * Math.PI * 2;
    const p = cam.project(ring.x + Math.cos(a) * ring.r, ring.y + Math.sin(a) * ring.r, ring.z);
    if (!p) return;
    pts.push(p);
  }
  const dist = pts[0].d;
  const pulse = state === 'next' ? 0.75 + 0.25 * Math.sin(t * 4) : 1;
  const colour = state === 'next' ? `rgba(255,217,94,${pulse})`
    : state === 'done' ? 'rgba(125,255,176,0.3)' : 'rgba(110,225,255,0.38)';
  // Beacon pillar so the ring can be found across the valley.
  if (state === 'next') {
    const ground = terrainHeight(ring.x, ring.z);
    const top = cam.project(ring.x, ring.y, ring.z);
    const bottom = cam.project(ring.x, ground, ring.z);
    if (top && bottom) {
      const grad = ctx.createLinearGradient(top.x, top.y, bottom.x, bottom.y);
      grad.addColorStop(0, 'rgba(255,217,94,0.4)'); grad.addColorStop(1, 'rgba(255,217,94,0)');
      ctx.strokeStyle = grad; ctx.lineWidth = clamp(top.s * 3, 2, 14);
      ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(bottom.x, bottom.y); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,217,94,0.10)';
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = clamp(pts[0].s * 2.7, 2.5, 16);
  ctx.shadowColor = colour; ctx.shadowBlur = state === 'next' ? 18 : 7;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.stroke();
  ctx.shadowBlur = 0;
  // Chevrons flowing around the rim show the way through.
  if (state === 'next' && dist < 1600) {
    ctx.fillStyle = '#fff3c4';
    for (let i = 0; i < 6; i += 1) {
      const a = t * 1.6 + i * Math.PI / 3;
      const p = cam.project(ring.x + Math.cos(a) * ring.r, ring.y + Math.sin(a) * ring.r, ring.z);
      if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 1.1, 2, 7), 0, Math.PI * 2); ctx.fill(); }
    }
    const centre = cam.project(ring.x, ring.y + ring.r + 12, ring.z);
    if (centre) {
      ctx.font = `800 ${clamp(centre.s * 15, 13, 34)}px ${PALETTE.font}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.gold;
      ctx.fillText(`${index + 1}`, centre.x, centre.y);
    }
  }
}

function drawDropZone(ctx, cam, zone, state, t) {
  const ground = terrainHeight(zone.x, zone.z) + 0.8;
  const pts = [];
  for (let i = 0; i <= 36; i += 1) {
    const a = (i / 36) * Math.PI * 2;
    const p = cam.project(zone.x + Math.cos(a) * zone.r, ground, zone.z + Math.sin(a) * zone.r);
    if (!p) return;
    pts.push(p);
  }
  const colour = state === 'next' ? 'rgba(255,138,216,0.95)' : 'rgba(255,138,216,0.35)';
  ctx.strokeStyle = colour; ctx.lineWidth = clamp(pts[0].s * 1.6, 2, 10);
  ctx.setLineDash([14, 9]); ctx.lineDashOffset = -t * 30;
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
  if (state === 'next') {
    const centre = cam.project(zone.x, ground + 4, zone.z);
    const top = cam.project(zone.x, ground + 190, zone.z);
    if (centre && top) {
      const grad = ctx.createLinearGradient(top.x, top.y, centre.x, centre.y);
      grad.addColorStop(0, 'rgba(255,138,216,0)'); grad.addColorStop(1, 'rgba(255,138,216,0.4)');
      ctx.strokeStyle = grad; ctx.lineWidth = clamp(centre.s * 4, 2, 16);
      ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(centre.x, centre.y); ctx.stroke();
      ctx.font = `700 ${clamp(centre.s * 13, 12, 26)}px ${PALETTE.font}`;
      ctx.textAlign = 'center'; ctx.fillStyle = PALETTE.magenta;
      ctx.fillText(zone.name, centre.x, centre.y - 10);
    }
  }
}

function drawCrate(ctx, cam, crate) {
  const p = cam.project(crate.x, crate.y, crate.z);
  if (!p) return;
  const s = clamp(p.s * 2.4, 2, 26);
  if (!crate.landed) {
    ctx.fillStyle = 'rgba(255,150,80,0.92)';
    ctx.beginPath(); ctx.arc(p.x, p.y - s * 1.9, s * 1.15, Math.PI, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,220,0.8)'; ctx.lineWidth = 1;
    for (const dx of [-1, 0, 1]) {
      ctx.beginPath(); ctx.moveTo(p.x + dx * s * 1.1, p.y - s * 1.9); ctx.lineTo(p.x, p.y); ctx.stroke();
    }
  }
  ctx.fillStyle = crate.scored ? '#57b06a' : '#a9713d';
  ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
  ctx.strokeStyle = 'rgba(60,35,15,0.8)'; ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
}

function drawCloud(ctx, cam, cloud, t) {
  const cx = cloud.x + ((t * cloud.drift) % 400);
  const centre = cam.project(cx, cloud.y, cloud.z);
  if (!centre || centre.d > 5200) return;
  const baseR = cloud.r * centre.s;
  if (baseR < 4) return;
  for (let i = 0; i < cloud.puffs; i += 1) {
    const a = cloud.seed + i * 2.4;
    const px = centre.x + Math.cos(a) * baseR * 0.55;
    const py = centre.y + Math.sin(a * 1.7) * baseR * 0.13;
    const pr = baseR * (0.42 + 0.16 * Math.sin(a * 3));
    const grad = ctx.createRadialGradient(px, py - pr * 0.35, pr * 0.1, px, py, pr);
    grad.addColorStop(0, 'rgba(255,220,205,0.5)');
    grad.addColorStop(0.55, 'rgba(235,205,220,0.26)');
    grad.addColorStop(1, 'rgba(220,190,220,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(px, py, pr * 1.5, pr * 0.62, 0, 0, Math.PI * 2); ctx.fill();
  }
}

/**
 * Draw the whole scene for one frame. `view` carries the mission dressing
 * (rings/zones/crates) and the exhaust trail; HUD is drawn separately.
 */
export function drawScene(ctx, world, plane, mission, view, t) {
  const cam = makeCamera(plane, view.camera, VIEW.width, VIEW.height, t, view.shake || 0);
  drawSky(ctx, cam, plane, t);
  const horizonPt = cam.project(cam.pos[0] + cam.fwd[0] * 4000, cam.pos[1], cam.pos[2] + cam.fwd[2] * 4000);
  const horizonY = horizonPt ? Math.min(horizonPt.y, VIEW.height) : VIEW.height * 0.55;
  const groundFill = ctx.createLinearGradient(0, horizonY, 0, VIEW.height);
  groundFill.addColorStop(0, `rgb(${FOG[0]},${FOG[1]},${FOG[2]})`);
  groundFill.addColorStop(1, fogged([58, 96, 58], 120));
  ctx.fillStyle = groundFill;
  ctx.fillRect(0, Math.max(horizonY, 0), VIEW.width, VIEW.height - Math.max(horizonY, 0));
  // Distant sea plane west, so the water reaches the horizon past the mesh.
  for (let z = -5200; z < 5200; z += 520) {
    const sea = [
      cam.project(-6800, WORLD.seaLevel, z), cam.project(-720, WORLD.seaLevel, z),
      cam.project(-720, WORLD.seaLevel, z + 520), cam.project(-6800, WORLD.seaLevel, z + 520),
    ];
    if (sea.every(Boolean)) poly(ctx, sea, fogged([34, 96, 128], Math.min(sea[1].d, 3200), 0.5));
  }
  drawTerrain(ctx, cam, t);
  drawRunway(ctx, cam, plane, t);

  // Collect everything standing on the ground, far to near.
  const items = [];
  for (const house of world.houses) {
    const d = Math.hypot(house.x - cam.pos[0], house.z - cam.pos[2]);
    if (d < 2600) items.push({ d, draw: () => drawBox(ctx, cam, house.x, house.y, house.z, house.w, house.h, house.d, house.rot, house.wall, house.roof, house.lit, t) });
  }
  for (const tree of world.trees) {
    const d = Math.hypot(tree.x - cam.pos[0], tree.z - cam.pos[2]);
    if (d > 2000) continue;
    items.push({
      d, draw: () => {
        const base = cam.project(tree.x, tree.y, tree.z);
        const top = cam.project(tree.x, tree.y + 19 * tree.s, tree.z);
        if (!base || !top) return;
        const wHalf = clamp(base.s * 5.2 * tree.s, 1, 34);
        const green = fogged([34 + tree.tone * 26, 86 + tree.tone * 34, 48], d);
        ctx.fillStyle = green;
        for (let layer = 0; layer < 3; layer += 1) {
          const ly = lerp(base.y, top.y, layer / 3);
          const lw = wHalf * (1 - layer * 0.26);
          ctx.beginPath();
          ctx.moveTo(base.x - lw, ly); ctx.lineTo(base.x + lw, ly);
          ctx.lineTo(base.x, lerp(base.y, top.y, (layer + 1.15) / 3));
          ctx.closePath(); ctx.fill();
        }
      },
    });
  }
  // Church tower with spire, hangars by the apron, lighthouse and boats.
  const tower = world.tower;
  items.push({
    d: Math.hypot(tower.x - cam.pos[0], tower.z - cam.pos[2]),
    draw: () => {
      drawBox(ctx, cam, tower.x, tower.y, tower.z, 15, tower.h, 15, 0.3, '#e6d9bd', '#4c5a68', true, t);
      const spireBase = cam.project(tower.x, tower.y + tower.h + 6, tower.z);
      const spireTop = cam.project(tower.x, tower.y + tower.h + 30, tower.z);
      if (spireBase && spireTop) {
        ctx.fillStyle = '#37505e';
        ctx.beginPath();
        ctx.moveTo(spireBase.x - 13 * spireBase.s, spireBase.y);
        ctx.lineTo(spireBase.x + 13 * spireBase.s, spireBase.y);
        ctx.lineTo(spireTop.x, spireTop.y);
        ctx.closePath(); ctx.fill();
      }
    },
  });
  for (const [hx, hz] of [[150, -190], [150, -60], [150, 70]]) {
    items.push({
      d: Math.hypot(hx - cam.pos[0], hz - cam.pos[2]),
      draw: () => drawBox(ctx, cam, hx, RUNWAY.elevation, hz, 44, 15, 34, 0, '#9db4be', '#5d7280', false, t),
    });
  }
  const lh = world.lighthouse;
  items.push({
    d: Math.hypot(lh.x - cam.pos[0], lh.z - cam.pos[2]),
    draw: () => {
      for (let i = 0; i < 5; i += 1) {
        drawBox(ctx, cam, lh.x, lh.y + i * (lh.h / 5), lh.z, 11 - i * 1.1, lh.h / 5, 11 - i * 1.1, 0.2,
          i % 2 ? '#d64541' : '#f2ead8', '#333c44', false, t);
      }
      const lamp = cam.project(lh.x, lh.y + lh.h + 4, lh.z);
      if (lamp) {
        const beamA = t * 0.45;
        const beamEnd = cam.project(lh.x + Math.sin(beamA) * 620, lh.y + lh.h - 26, lh.z + Math.cos(beamA) * 620);
        if (beamEnd) {
          const grad = ctx.createLinearGradient(lamp.x, lamp.y, beamEnd.x, beamEnd.y);
          grad.addColorStop(0, 'rgba(255,244,190,0.5)'); grad.addColorStop(1, 'rgba(255,244,190,0)');
          ctx.strokeStyle = grad; ctx.lineWidth = clamp(lamp.s * 7, 2, 26); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(lamp.x, lamp.y); ctx.lineTo(beamEnd.x, beamEnd.y); ctx.stroke();
          ctx.lineCap = 'butt';
        }
        ctx.fillStyle = '#fff6cf';
        ctx.beginPath(); ctx.arc(lamp.x, lamp.y, clamp(lamp.s * 2.2, 2, 8), 0, Math.PI * 2); ctx.fill();
      }
    },
  });
  for (const boat of world.boats) {
    items.push({
      d: Math.hypot(boat.x - cam.pos[0], boat.z - cam.pos[2]),
      draw: () => {
        const hull = cam.project(boat.x, WORLD.seaLevel + 1.6, boat.z);
        const mast = cam.project(boat.x, WORLD.seaLevel + 17 * boat.s, boat.z);
        if (!hull || !mast) return;
        ctx.fillStyle = fogged([240, 238, 230], hull.d);
        ctx.beginPath();
        ctx.moveTo(hull.x - 9 * hull.s * boat.s, hull.y);
        ctx.lineTo(hull.x + 9 * hull.s * boat.s, hull.y);
        ctx.lineTo(hull.x + 5 * hull.s * boat.s, hull.y + 3.4 * hull.s);
        ctx.lineTo(hull.x - 5 * hull.s * boat.s, hull.y + 3.4 * hull.s);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,246,230,0.92)';
        ctx.beginPath();
        ctx.moveTo(mast.x, mast.y); ctx.lineTo(mast.x, hull.y);
        ctx.lineTo(mast.x + 8 * hull.s * boat.s, hull.y);
        ctx.closePath(); ctx.fill();
      },
    });
  }
  items.sort((a, b) => b.d - a.d);
  for (const item of items) item.draw();

  // Mission dressing floats above the ground clutter.
  if (mission?.def.kind === 'rings') {
    mission.def.rings.forEach((ring, i) => {
      drawRing(ctx, cam, ring, i < mission.ringIndex ? 'done' : i === mission.ringIndex ? 'next' : 'later', t, i);
    });
  }
  if (mission?.def.kind === 'drops') {
    mission.def.drops.forEach((zone, i) => {
      drawDropZone(ctx, cam, zone, i === mission.dropsDone ? 'next' : 'later', t);
    });
    for (const crate of mission.crates) drawCrate(ctx, cam, crate);
  }

  // Dawn birds circling the river bend.
  ctx.strokeStyle = 'rgba(24,32,48,0.8)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (const bird of world.birds) {
    const a = t * 0.14 + bird.phase;
    const bx = 520 + Math.cos(a) * bird.radius, bz = 620 + Math.sin(a) * bird.radius;
    const p = cam.project(bx, bird.height + Math.sin(t * 0.7 + bird.phase) * 6, bz);
    if (!p || p.d > 1500) continue;
    const flap = Math.sin(t * 9 + bird.phase * 4) * clamp(p.s * 2.2, 1, 7);
    const wing = clamp(p.s * 3.4, 2, 11);
    ctx.beginPath();
    ctx.moveTo(p.x - wing, p.y - flap); ctx.quadraticCurveTo(p.x, p.y + 2, p.x + wing, p.y - flap);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';

  for (const cloud of world.clouds) drawCloud(ctx, cam, cloud, t);

  // Exhaust trail puffs behind the plane.
  if (view.trail) {
    for (const puff of view.trail) {
      const p = cam.project(puff.x, puff.y, puff.z);
      if (!p) continue;
      ctx.fillStyle = `rgba(255,240,230,${puff.alpha})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * puff.r, 1, 30), 0, Math.PI * 2); ctx.fill();
    }
  }

  // Ground shadow: the pilot's height cue on final.
  const groundY = Math.max(terrainHeight(plane.x, plane.z), WORLD.seaLevel) + 0.4;
  const heightAbove = plane.y - groundY;
  if (heightAbove < 260) {
    const centre = cam.project(plane.x + heightAbove * 0.35, groundY, plane.z - heightAbove * 0.18);
    if (centre) {
      ctx.fillStyle = `rgba(10,24,20,${clamp(0.42 - heightAbove / 700, 0.06, 0.42)})`;
      ctx.beginPath();
      ctx.ellipse(centre.x, centre.y, clamp(centre.s * 7, 3, 90), clamp(centre.s * 2.2, 1, 30),
        -plane.roll * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (view.camera === 'cockpit') drawCockpit(ctx, plane, VIEW.width, VIEW.height, t);
  else drawAircraft(ctx, cam, plane, t);
  return cam;
}
