// Instruments and screens: speed/altitude tapes, heading ribbon, artificial
// horizon, fuel and damage gauges, mission panel, valley minimap, warnings,
// and the title / pause / debrief overlays with their clickable buttons.
import { DIFFICULTIES, MISSIONS, PALETTE, RUNWAY, VIEW, WORLD, clamp, deg, lerp, wrapAngle } from './config.js';
import { riverX, terrainHeight } from './world.js';
import { currentTarget } from './missions.js';

const W = VIEW.width, H = VIEW.height;

function panel(ctx, x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(8,20,36,${alpha})`;
  ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
}
function text(ctx, str, x, y, size, colour = PALETTE.hud, align = 'left', weight = 600, mono = false) {
  ctx.fillStyle = colour; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.font = `${weight} ${size}px ${mono ? PALETTE.mono : PALETTE.font}`;
  ctx.fillText(str, x, y);
}

/** Vertical tape (speed left, altitude right) with a boxed readout. */
function drawTape(ctx, x, value, label, unit, step, colour, y0, y1) {
  const mid = (y0 + y1) / 2, pxPerUnit = 2.1;
  panel(ctx, x, y0 - 34, 86, y1 - y0 + 68, 0.55);
  text(ctx, label, x + 43, y0 - 12, 12, PALETTE.hudDim, 'center', 700);
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 3, y0, 80, y1 - y0); ctx.clip();
  const first = Math.floor((value - (mid - y0) / pxPerUnit) / step) * step;
  for (let v = first; v < value + (y1 - mid) / pxPerUnit + step; v += step) {
    if (v < 0) continue;
    const y = mid - (v - value) * pxPerUnit;
    ctx.strokeStyle = 'rgba(160,225,255,0.7)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + 58, y); ctx.lineTo(x + 76, y); ctx.stroke();
    text(ctx, `${v}`, x + 52, y + 5, 15, PALETTE.hud, 'right', 600, true);
  }
  ctx.restore();
  // Readout box with pointer.
  ctx.fillStyle = 'rgba(6,16,28,0.92)';
  ctx.strokeStyle = colour; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x + 6, mid - 21, 66, 42, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x + 72, mid - 8); ctx.lineTo(x + 84, mid); ctx.lineTo(x + 72, mid + 8);
  ctx.closePath(); ctx.fill();
  text(ctx, `${Math.round(value)}`, x + 39, mid + 8, 24, '#ffffff', 'center', 800, true);
  text(ctx, unit, x + 43, y1 + 26, 12, PALETTE.hudDim, 'center', 700);
}

function drawHeadingRibbon(ctx, plane) {
  const w = 430, x = W / 2 - w / 2, y = 16;
  panel(ctx, x, y, w, 52, 0.55);
  const headingDeg = deg(plane.heading);
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 6, y + 4, w - 12, 44); ctx.clip();
  for (let d = Math.floor((headingDeg - 70) / 10) * 10; d <= headingDeg + 70; d += 10) {
    const px = W / 2 + (d - headingDeg) * 3.1;
    const norm = ((d % 360) + 360) % 360;
    ctx.strokeStyle = 'rgba(160,225,255,0.75)'; ctx.lineWidth = norm % 30 === 0 ? 2.2 : 1.2;
    ctx.beginPath(); ctx.moveTo(px, y + 34); ctx.lineTo(px, y + (norm % 30 === 0 ? 22 : 28)); ctx.stroke();
    if (norm % 30 === 0) {
      const label = norm === 0 ? 'N' : norm === 90 ? 'E' : norm === 180 ? 'S' : norm === 270 ? 'W' : `${norm / 10}`;
      text(ctx, label, px, y + 18, 15, norm % 90 === 0 ? PALETTE.amber : PALETTE.hud, 'center', 800);
    }
  }
  ctx.restore();
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.moveTo(W / 2, y + 40); ctx.lineTo(W / 2 - 8, y + 52); ctx.lineTo(W / 2 + 8, y + 52);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(headingDeg)).padStart(3, '0')}°`, W / 2, y + 74, 17, '#ffffff', 'center', 800, true);
}

/** Artificial horizon with pitch ladder, bank pointer and flight-path marker. */
function drawHorizon(ctx, plane) {
  const cx = W / 2, cy = H * 0.762, r = 57;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.7, 0.7) * 150;
  const skyGrad = ctx.createLinearGradient(0, -r, 0, pitchPx);
  skyGrad.addColorStop(0, 'rgba(70,140,205,0.88)'); skyGrad.addColorStop(1, 'rgba(170,220,240,0.88)');
  ctx.fillStyle = skyGrad; ctx.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 1.6 + pitchPx);
  const gndGrad = ctx.createLinearGradient(0, pitchPx, 0, r);
  gndGrad.addColorStop(0, 'rgba(196,140,84,0.9)'); gndGrad.addColorStop(1, 'rgba(110,76,44,0.92)');
  ctx.fillStyle = gndGrad; ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6;
  for (const degPitch of [-20, -10, 10, 20]) {
    const y = pitchPx - degPitch * 2.6;
    const half = degPitch % 20 === 0 ? 34 : 22;
    ctx.beginPath(); ctx.moveTo(-half, y); ctx.lineTo(half, y); ctx.stroke();
    text(ctx, `${Math.abs(degPitch)}`, half + 14, y + 4, 11, '#ffffff', 'center', 700, true);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(160,225,255,0.8)'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  // Bank scale and pointer.
  for (const bank of [-60, -30, 0, 30, 60]) {
    const a = bank * Math.PI / 180 - Math.PI / 2;
    ctx.strokeStyle = 'rgba(220,245,255,0.85)'; ctx.lineWidth = bank === 0 ? 2.6 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r + 3), cy + Math.sin(a) * (r + 3));
    ctx.lineTo(cx + Math.cos(a) * (r + (bank === 0 ? 13 : 9)), cy + Math.sin(a) * (r + (bank === 0 ? 13 : 9)));
    ctx.stroke();
  }
  const pa = clamp(plane.roll, -1.1, 1.1) - Math.PI / 2;
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(pa) * (r + 16), cy + Math.sin(pa) * (r + 16));
  ctx.lineTo(cx + Math.cos(pa + 0.09) * (r + 4), cy + Math.sin(pa + 0.09) * (r + 4));
  ctx.lineTo(cx + Math.cos(pa - 0.09) * (r + 4), cy + Math.sin(pa - 0.09) * (r + 4));
  ctx.closePath(); ctx.fill();
  // Fixed aircraft symbol.
  ctx.strokeStyle = PALETTE.amber; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 46, cy); ctx.lineTo(cx - 16, cy); ctx.lineTo(cx - 16, cy + 9);
  ctx.moveTo(cx + 46, cy); ctx.lineTo(cx + 16, cy); ctx.lineTo(cx + 16, cy + 9);
  ctx.stroke(); ctx.lineCap = 'butt';
  ctx.fillStyle = PALETTE.amber;
  ctx.beginPath(); ctx.arc(cx, cy, 3.6, 0, Math.PI * 2); ctx.fill();
}

function drawGaugeBar(ctx, x, y, w, label, frac, colour, valueText) {
  text(ctx, label, x, y - 5, 12, PALETTE.hudDim, 'left', 700);
  text(ctx, valueText, x + w, y - 5, 12, PALETTE.hud, 'right', 700, true);
  ctx.fillStyle = 'rgba(10,26,42,0.85)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 13, 6); ctx.fill();
  ctx.fillStyle = colour;
  if (frac > 0.01) {
    ctx.beginPath(); ctx.roundRect(x + 1.5, y + 1.5, (w - 3) * clamp(frac, 0, 1), 10, 5); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(140,220,255,0.45)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x, y, w, 13, 6); ctx.stroke();
}

function drawMinimap(ctx, plane, mission) {
  const size = 196, x = W - size - 18, y = 84;
  panel(ctx, x - 8, y - 8, size + 16, size + 34, 0.66);
  text(ctx, 'AURORA VALLEY', x + size / 2, y + size + 20, 12, PALETTE.hudDim, 'center', 800);
  const scale = size / 4600;
  const mx = (wx) => x + size / 2 + wx * scale;
  const my = (wz) => y + size / 2 - wz * scale;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 8); ctx.clip();
  ctx.fillStyle = '#2c6e8f'; ctx.fillRect(x, y, size, size);            // sea
  ctx.fillStyle = '#4d7d4a';                                            // land mass
  ctx.beginPath();
  ctx.moveTo(mx(-820), y);
  for (let wz = 2300; wz >= -2300; wz -= 200) ctx.lineTo(mx(-820 + Math.sin(wz * 0.0012) * 130), my(wz));
  ctx.lineTo(x + size, y + size); ctx.lineTo(x + size, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6d7f63';                                            // eastern mountains
  ctx.beginPath();
  ctx.moveTo(mx(1250), y);
  for (let wz = 2300; wz >= -2300; wz -= 230) ctx.lineTo(mx(1250 + Math.sin(wz * 0.0016 + 2) * 220), my(wz));
  ctx.lineTo(x + size, y + size); ctx.lineTo(x + size, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3f8fb5';                                            // lake
  ctx.beginPath(); ctx.arc(mx(WORLD.lake.x), my(WORLD.lake.z), WORLD.lake.radius * scale, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#57b6d9'; ctx.lineWidth = 3;                       // river
  ctx.beginPath();
  for (let wz = -2300; wz <= 2300; wz += 120) {
    const px = mx(riverX(wz)), py = my(wz);
    if (wz === -2300) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  for (const place of [WORLD.town, WORLD.harbour, WORLD.village]) {   // towns
    ctx.fillStyle = 'rgba(255,205,110,0.9)';
    ctx.beginPath(); ctx.arc(mx(place.x), my(place.z), 4.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#e8f2f6'; ctx.lineWidth = 3.4;                     // runway
  ctx.beginPath(); ctx.moveTo(mx(0), my(RUNWAY.zMin)); ctx.lineTo(mx(0), my(RUNWAY.zMax)); ctx.stroke();
  if (mission?.def.kind === 'rings') {
    mission.def.rings.forEach((ring, i) => {
      ctx.strokeStyle = i < mission.ringIndex ? 'rgba(125,255,176,0.6)'
        : i === mission.ringIndex ? PALETTE.gold : 'rgba(110,225,255,0.75)';
      ctx.lineWidth = i === mission.ringIndex ? 2.6 : 1.6;
      ctx.beginPath(); ctx.arc(mx(ring.x), my(ring.z), i === mission.ringIndex ? 7 : 5, 0, Math.PI * 2); ctx.stroke();
    });
  }
  if (mission?.def.kind === 'drops') {
    mission.def.drops.forEach((zone, i) => {
      ctx.strokeStyle = i === mission.dropsDone ? PALETTE.magenta : 'rgba(255,138,216,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(mx(zone.x), my(zone.z), 7, 0, Math.PI * 2); ctx.stroke();
    });
  }
  // The plane, as a heading arrow.
  ctx.save();
  ctx.translate(mx(plane.x), my(plane.z)); ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = PALETTE.planeStripe; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6.5, 7);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = 'rgba(140,220,255,0.5)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 8); ctx.stroke();
  text(ctx, 'N', x + size - 13, y + 18, 14, PALETTE.amber, 'center', 800);
  text(ctx, 'EMBERWICK', mx(WORLD.town.x), my(WORLD.town.z) - 9, 9.5, 'rgba(255,230,180,0.95)', 'center', 800);
  text(ctx, 'HARBOUR', mx(WORLD.harbour.x), my(WORLD.harbour.z) - 9, 9.5, 'rgba(255,230,180,0.95)', 'center', 800);
}

function drawMissionPanel(ctx, plane, mission, now, hideMessage = false) {
  const x = 18, y = 84, w = 318;
  panel(ctx, x, y, w, 148, 0.66);
  text(ctx, mission.def.name.toUpperCase(), x + 16, y + 28, 16, PALETTE.amber, 'left', 800);
  text(ctx, DIFFICULTIES[mission.difficulty].label, x + w - 16, y + 28, 13, PALETTE.hudDim, 'right', 700);
  // Objective, wrapped by hand to two lines.
  const words = mission.objective.split(' ');
  let line = '', ly = y + 54;
  for (const word of words) {
    if ((line + word).length > 38 && line) { text(ctx, line, x + 16, ly, 15, '#ffffff'); ly += 20; line = ''; }
    line += `${word} `;
  }
  if (line) text(ctx, line.trim(), x + 16, ly, 15, '#ffffff');
  const mins = Math.floor(mission.elapsed / 60), secs = Math.floor(mission.elapsed % 60);
  text(ctx, `SCORE ${mission.score}`, x + 16, y + 128, 19, PALETTE.gold, 'left', 800, true);
  text(ctx, `${mins}:${String(secs).padStart(2, '0')}`, x + w - 16, y + 128, 19, PALETTE.hud, 'right', 800, true);
  if (mission.def.kind === 'drops') {
    text(ctx, `CRATES ${mission.cargoLeft} · DROPPED ${mission.dropsDone}/3`, x + 16, y + 104, 13, PALETTE.magenta, 'left', 700, true);
  }
  if (mission.def.kind === 'rings') {
    for (let i = 0; i < mission.def.rings.length; i += 1) {
      ctx.fillStyle = i < mission.ringIndex ? PALETTE.good : i === mission.ringIndex ? PALETTE.gold : 'rgba(140,200,230,0.4)';
      ctx.beginPath(); ctx.arc(x + 24 + i * 24, y + 98, 7, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (!hideMessage && mission.message && now < mission.messageUntil) {
    const mw = 560;
    panel(ctx, W / 2 - mw / 2, 104, mw, 44, 0.62);
    text(ctx, mission.message, W / 2, 132, 19, '#ffffff', 'center', 700);
  }
}

function drawWarnings(ctx, plane, t) {
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL — nose down, add power', PALETTE.danger]);
  if (!plane.onGround && plane.fuel <= 0) warnings.push(['ENGINE OUT — glide!', PALETTE.danger]);
  else if (plane.fuel < 18) warnings.push(['LOW FUEL — apron refuels you', PALETTE.amber]);
  if (plane.damage > 55) warnings.push(['AIRFRAME DAMAGE — land gently', PALETTE.danger]);
  if (!plane.onGround && !plane.gearDown && plane.y - terrainHeight(plane.x, plane.z) < 90) {
    warnings.push(['GEAR UP — press G', PALETTE.amber]);
  }
  warnings.slice(0, 2).forEach(([msg, colour], i) => {
    if ((t * 1.6 + i * 0.5) % 1 > 0.82) return; // blink, but mostly on
    const y = 168 + i * 42;
    panel(ctx, W / 2 - 230, y - 27, 460, 38, 0.6);
    text(ctx, msg, W / 2, y, 19, colour, 'center', 800);
  });
}

/** Diamond marker + range on the current objective, clamped to the screen. */
function drawTargetMarker(ctx, cam, plane, mission) {
  const target = currentTarget(mission, plane);
  if (!target) return;
  const p = cam.project(target.x, target.y, target.z);
  const dist = Math.hypot(plane.x - target.x, plane.y - target.y, plane.z - target.z);
  let mx, my;
  if (p && p.x > 30 && p.x < W - 30 && p.y > 30 && p.y < H - 30) { mx = p.x; my = p.y; } else {
    const bearing = wrapAngle(Math.atan2(target.x - plane.x, target.z - plane.z) - plane.heading);
    mx = W / 2 + clamp(Math.sin(bearing), -1, 1) * (W / 2 - 90);
    my = clamp(H / 2 - (target.y - plane.y) * 0.55, 120, H - 170);
    if (Math.abs(bearing) > Math.PI * 0.75) my = H - 190;
  }
  ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(mx, my - 17); ctx.lineTo(mx + 17, my); ctx.lineTo(mx, my + 17); ctx.lineTo(mx - 17, my);
  ctx.closePath(); ctx.stroke();
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath(); ctx.arc(mx, my, 3, 0, Math.PI * 2); ctx.fill();
  text(ctx, `${Math.round(dist)} m`, mx, my + 38, 15, PALETTE.gold, 'center', 800, true);
}

/** Full instrument set for flight (and the cover screenshot). */
export function drawHud(ctx, cam, plane, mission, view, now, t) {
  drawHeadingRibbon(ctx, plane);
  drawTape(ctx, 26, plane.speed * 1.944, 'SPEED', 'knots', 20, PALETTE.hud, 274, 500);
  const altitudeFt = Math.max(0, (plane.y - RUNWAY.elevation) * 3.281);
  drawTape(ctx, W - 112, altitudeFt, 'ALTITUDE', 'feet', 100, PALETTE.amber, 352, 542);
  // Vertical speed readout under the altitude tape.
  const vsFpm = Math.round(plane.verticalSpeed * 196.85);
  text(ctx, `${vsFpm >= 0 ? '+' : ''}${vsFpm} fpm`, W - 69, 596, 15,
    vsFpm < -900 ? PALETTE.danger : PALETTE.hud, 'center', 700, true);
  text(ctx, `AGL ${Math.max(0, Math.round(plane.y - terrainHeight(plane.x, plane.z)))} m`,
    W - 69, 620, 14, PALETTE.hudDim, 'center', 700, true);

  if (view.camera !== 'cockpit') drawHorizon(ctx, plane);
  drawMissionPanel(ctx, plane, mission, now, !!view.banner);
  drawMinimap(ctx, plane, mission);

  // Engine and airframe gauges, bottom left.
  const gx = 26, gw = 218;
  panel(ctx, gx - 8, H - 168, gw + 16, 152, 0.6);
  drawGaugeBar(ctx, gx, H - 128, gw, 'THROTTLE', plane.throttle, PALETTE.amber, `${Math.round(plane.throttle * 100)}%`);
  drawGaugeBar(ctx, gx, H - 92, gw, 'FUEL', plane.fuel / 100,
    plane.fuel < 18 ? PALETTE.danger : PALETTE.good, `${Math.round(plane.fuel)} L`);
  drawGaugeBar(ctx, gx, H - 56, gw, 'AIRFRAME', 1 - plane.damage / 100,
    plane.damage > 55 ? PALETTE.danger : PALETTE.hud, `${Math.round(100 - plane.damage)}%`);
  text(ctx, `GEAR ${plane.gearDown ? 'DOWN' : 'UP'} · FLAPS ${plane.flaps ? 'DOWN' : 'UP'}${plane.brake ? ' · BRAKE' : ''}`,
    gx, H - 24, 13, plane.gearDown ? PALETTE.good : PALETTE.hudDim, 'left', 800, true);

  // Controls reminder, bottom right, fading once airborne and settled.
  if (view.showHelp) {
    const lines = [
      '↑↓ / W S pitch · ←→ / A D bank', 'Shift/Ctrl or +/− throttle',
      'F flaps · G gear · Space brake', 'B drop crate · C camera · P pause',
    ];
    panel(ctx, W - 452, H - 138, 312, 122, 0.55);
    lines.forEach((line, i) => text(ctx, line, W - 436, H - 106 + i * 27, 15, PALETTE.hud));
  }
  drawTargetMarker(ctx, cam, plane, mission);
  drawWarnings(ctx, plane, t);
  if (view.banner) drawBanner(ctx, view.banner);
}

/** Tasteful title strip over live flight (cover shot / mission start). */
export function drawBanner(ctx, banner) {
  ctx.save();
  ctx.shadowColor = 'rgba(4,10,20,0.85)'; ctx.shadowBlur = 14;
  text(ctx, 'AURORA RUNWAY', W / 2, 168, 56, '#ffffff', 'center', 900);
  text(ctx, banner, W / 2, 204, 22, PALETTE.amber, 'center', 700);
  text(ctx, 'Dawn courier flights over a coastal valley — rings, cargo and one greased landing',
    W / 2, 230, 16, '#eaf7ff', 'center', 600);
  ctx.restore();
}

function button(ctx, view, x, y, w, h, label, action, accent = false) {
  ctx.fillStyle = accent ? 'rgba(228,87,46,0.9)' : 'rgba(16,38,60,0.88)';
  ctx.strokeStyle = accent ? '#ffb59a' : PALETTE.panelEdge; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 7, 19, '#ffffff', 'center', 700);
  view.buttons.push({ x, y, w, h, action });
}

/** Title screen: live valley behind, contract board in front. */
export function drawTitle(ctx, view, best) {
  const grad = ctx.createLinearGradient(0, 0, W * 0.62, 0);
  grad.addColorStop(0, 'rgba(7,16,30,0.88)'); grad.addColorStop(1, 'rgba(7,16,30,0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W * 0.68, H);
  text(ctx, 'AURORA', 64, 118, 76, '#ffffff', 'left', 900);
  text(ctx, 'RUNWAY', 64, 190, 76, PALETTE.amber, 'left', 900);
  text(ctx, 'Dawn Courier — one little aeroplane, one coastal valley,', 66, 228, 19, PALETTE.hud);
  text(ctx, 'and the aurora still burning overhead.', 66, 254, 19, PALETTE.hud);
  if (best > 0) text(ctx, `Best contract score: ${best}`, 66, 288, 17, PALETTE.gold, 'left', 700, true);

  MISSIONS.forEach((mission, i) => {
    const y = 316 + i * 66;
    button(ctx, view, 64, y, 452, 54, mission.name, `mission:${i}`, i === view.selectedMission);
    ctx.save();
    ctx.shadowColor = 'rgba(4,10,20,0.9)'; ctx.shadowBlur = 6;
    text(ctx, mission.brief, 532, y + 24, 14.5, 'rgba(235,248,255,0.96)');
    ctx.restore();
  });
  text(ctx, 'Weather:', 66, 612, 17, PALETTE.hudDim, 'left', 700);
  DIFFICULTIES.forEach((d, i) => {
    button(ctx, view, 150 + i * 158, 584, 146, 42, d.label, `difficulty:${i}`, i === view.difficulty);
  });
  text(ctx, 'Keys 1–4 pick a contract · D weather · drag mouse to steer · wheel = throttle',
    66, 664, 15, PALETTE.hudDim);
  text(ctx, '↑↓ pitch · ←→ bank · Shift/Ctrl throttle · F flaps · G gear · Space brake · B drop · C camera',
    66, 690, 15, PALETTE.hudDim);
}

export function drawPause(ctx, view) {
  ctx.fillStyle = 'rgba(6,14,26,0.62)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 250, 190, 500, 330, 0.9);
  text(ctx, 'PAUSED', W / 2, 262, 44, '#ffffff', 'center', 900);
  text(ctx, 'The aurora waits for no one. Well, just this once.', W / 2, 298, 16, PALETTE.hudDim, 'center');
  button(ctx, view, W / 2 - 170, 330, 340, 52, 'Resume flight (P)', 'resume', true);
  button(ctx, view, W / 2 - 170, 396, 340, 52, 'Restart contract (R)', 'restart');
  button(ctx, view, W / 2 - 170, 462, 340, 52, 'Back to contract board', 'menu');
}

export function drawDebrief(ctx, view, mission, plane, best) {
  ctx.fillStyle = 'rgba(6,14,26,0.55)'; ctx.fillRect(0, 0, W, H);
  const won = mission.state === 'won';
  panel(ctx, W / 2 - 300, 128, 600, 452, 0.92);
  text(ctx, won ? 'CONTRACT COMPLETE' : 'CONTRACT LOST', W / 2, 196, 42,
    won ? PALETTE.good : PALETTE.danger, 'center', 900);
  text(ctx, mission.objective, W / 2, 232, 17, PALETTE.hud, 'center');
  const rows = [
    ['Final score', `${mission.score}`],
    ['Time', `${Math.floor(mission.elapsed / 60)}:${String(Math.floor(mission.elapsed % 60)).padStart(2, '0')}`],
    ['Fuel remaining', `${Math.round(plane.fuel)} L`],
    ['Airframe', `${Math.round(100 - plane.damage)}%`],
  ];
  if (mission.landingGrade) rows.push(['Landing', `${mission.landingGrade.label} · ${mission.landingGrade.points} pts`]);
  if (mission.breakdown) {
    rows.push(['Time bonus', `+${mission.breakdown.timeBonus}`]);
    rows.push(['Fuel bonus', `+${mission.breakdown.fuelBonus}`]);
    if (mission.breakdown.damagePenalty) rows.push(['Damage', `−${mission.breakdown.damagePenalty}`]);
  }
  rows.forEach(([label, value], i) => {
    const y = 282 + i * 34;
    text(ctx, label, W / 2 - 230, y, 18, PALETTE.hudDim);
    text(ctx, value, W / 2 + 230, y, 18, '#ffffff', 'right', 700, true);
  });
  if (best > 0) text(ctx, `Best score: ${best}`, W / 2, 282 + rows.length * 34 + 6, 16, PALETTE.gold, 'center', 700, true);
  button(ctx, view, W / 2 - 270, 500, 260, 52, 'Fly it again (R)', 'restart', true);
  button(ctx, view, W / 2 + 10, 500, 260, 52, 'Contract board', 'menu');
}

export { lerp };
