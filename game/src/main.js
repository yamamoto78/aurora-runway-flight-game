// Aurora Runway — Dawn Courier. Boot, the fixed-step game loop, screen
// flow (contract board -> flight -> pause -> debrief) and wiring between
// input, physics, missions, renderer, HUD and sound.
import { BEST_KEY, DIFFICULTIES, STEP, VIEW } from './config.js';
import { buildWorld } from './world.js';
import { EVENT, createPlane, placeOnFinal, stepPlane } from './physics.js';
import { createMission, dropCargo, updateMission } from './missions.js';
import { drawScene } from './render.js';
import { drawDebrief, drawHud, drawPause, drawTitle } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { runAutotest, stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const world = buildWorld();
const input = createInput(canvas);
const audio = createAudio();

let best = 0;
try { best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch { best = 0; }

const view = {
  screen: 'title', camera: 'chase', buttons: [], banner: null,
  selectedMission: 0, difficulty: 0, showHelp: true, shake: 0, trail: [],
};
let plane = createPlane();
let mission = createMission(0, 0);
let clock = 0;          // seconds of flight time (drives wind and animation)
let bannerUntil = 0;
let helpUntil = 0;
let trailTimer = 0;
let statusTimer = 0;

function announce(message) { statusEl.textContent = message; }

function startMission(index, difficulty) {
  view.selectedMission = index; view.difficulty = difficulty;
  plane = createPlane();
  mission = createMission(index, difficulty);
  plane.fuel = DIFFICULTIES[difficulty].fuel;
  if (mission.def.start === 'final') placeOnFinal(plane, 1500, 150, 44);
  mission.state = 'flying';
  view.screen = 'flying';
  view.camera = 'chase';
  view.trail = [];
  clock = 0;
  view.banner = mission.def.name;
  bannerUntil = 3.6;
  helpUntil = 16;
  announce(`${mission.def.name}. ${mission.def.brief}`);
}

function toMenu() {
  view.screen = 'title';
  plane = createPlane();
  mission = createMission(view.selectedMission, view.difficulty);
  view.banner = null;
  announce('Aurora Runway contract board. Choose a mission.');
}

function handleAction(action) {
  audio.start(); audio.click();
  if (action.startsWith('mission:')) startMission(Number(action.slice(8)), view.difficulty);
  else if (action.startsWith('difficulty:')) view.difficulty = Number(action.slice(11));
  else if (action === 'resume') view.screen = 'flying';
  else if (action === 'restart') startMission(view.selectedMission, view.difficulty);
  else if (action === 'menu') toMenu();
}

function handlePressed(pressed) {
  if (pressed.size) audio.start();
  if (pressed.has('KeyM')) announce(audio.toggleMute() ? 'Sound muted.' : 'Sound on.');
  if (view.screen === 'title') {
    for (let i = 0; i < 4; i += 1) {
      if (pressed.has(`Digit${i + 1}`)) view.selectedMission = i;
    }
    if (pressed.has('KeyD')) view.difficulty = (view.difficulty + 1) % DIFFICULTIES.length;
    if (pressed.has('Enter') || pressed.has('Space')) startMission(view.selectedMission, view.difficulty);
    return;
  }
  if (pressed.has('KeyP') || pressed.has('Escape')) {
    if (view.screen === 'flying') view.screen = 'paused';
    else if (view.screen === 'paused') view.screen = 'flying';
  }
  if (pressed.has('KeyR') && view.screen !== 'title') startMission(view.selectedMission, view.difficulty);
  if (view.screen !== 'flying') return;
  if (pressed.has('KeyC')) view.camera = view.camera === 'chase' ? 'cockpit' : 'chase';
  if (pressed.has('KeyF')) plane.flaps = plane.flaps ? 0 : 1;
  if (pressed.has('KeyG') && !plane.onGround) plane.gearDown = !plane.gearDown;
  if (pressed.has('KeyB') && dropCargo(mission, plane, clock)) audio.drop();
}

function stepSimulation(dt) {
  clock += dt;
  const controls = input.poll();
  const events = stepPlane(plane, controls, dt, mission.difficulty, clock);
  const ringsBefore = mission.ringsHit;
  const outcome = updateMission(mission, plane, events, dt, clock);

  if (mission.ringsHit > ringsBefore) audio.ring();
  if (events & EVENT.TOUCHDOWN) {
    audio.touchdown(plane.lastTouchdown.sinkRate < 1.6);
    view.shake = Math.min(0.5, plane.lastTouchdown.sinkRate * 0.09);
  }
  if (events & EVENT.HARD_LANDING) { audio.thud(); view.shake = 0.8; }
  if (events & EVENT.CRASH) { audio.thud(); view.shake = 1.4; }
  if (plane.stalled || (plane.fuel <= 0 && !plane.onGround)) audio.warning(clock);
  view.shake = Math.max(0, view.shake - dt * 2.4);

  // Exhaust puffs trail behind a working engine.
  trailTimer -= dt;
  if (trailTimer <= 0 && plane.rpm > 0.35 && plane.speed > 12) {
    trailTimer = 0.055;
    view.trail.push({
      x: plane.x - Math.sin(plane.heading) * 5, y: plane.y - 0.4,
      z: plane.z - Math.cos(plane.heading) * 5, r: 0.7, alpha: 0.16,
    });
    if (view.trail.length > 80) view.trail.shift();
  }
  for (const puff of view.trail) { puff.r += dt * 2.6; puff.alpha -= dt * 0.14; puff.y += dt * 1.2; }
  view.trail = view.trail.filter((p) => p.alpha > 0.01);

  if (outcome) {
    view.screen = 'debrief';
    if (outcome === 'won') {
      audio.win();
      if (mission.score > best) {
        best = mission.score;
        try { localStorage.setItem(BEST_KEY, String(best)); } catch { /* private mode */ }
      }
    } else audio.lose();
    announce(`${mission.objective} Final score ${mission.score}.`);
  }
  statusTimer -= dt;
  if (statusTimer <= 0) {
    statusTimer = 4;
    announce(`${mission.objective} Speed ${Math.round(plane.speed * 1.944)} knots, `
      + `altitude ${Math.max(0, Math.round(plane.y - 12))} metres, fuel ${Math.round(plane.fuel)} litres.`);
  }
}

function render(now) {
  view.buttons = [];
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== VIEW.width * dpr) {
    canvas.width = VIEW.width * dpr; canvas.height = VIEW.height * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  view.showHelp = clock < helpUntil;
  view.banner = view.screen === 'flying' && clock < bannerUntil ? view.banner : null;
  const cam = drawScene(ctx, world, plane, mission, view, now);
  if (view.screen === 'title') drawTitle(ctx, view, best);
  else {
    drawHud(ctx, cam, plane, mission, view, clock, now);
    if (view.screen === 'paused') drawPause(ctx, view);
    if (view.screen === 'debrief') drawDebrief(ctx, view, mission, plane, best);
  }
}

// ---- boot modes ---------------------------------------------------------------

const shotName = params.get('shot');
if (params.has('autotest')) {
  const results = runAutotest();
  const passed = results.filter((r) => r.pass).length;
  const summary = `AUTOTEST ${passed}/${results.length} `
    + results.map((r) => `${r.pass ? 'PASS' : 'FAIL'} ${r.name} (${r.detail})`).join(' · ');
  document.title = summary;
  const node = document.getElementById('autotest');
  node.hidden = false; node.textContent = summary;
  console.log(summary);
  render(0);
} else if (shotName) {
  const staged = stageShot(shotName);
  plane = staged.plane; mission = staged.mission;
  view.screen = 'flying'; view.camera = staged.camera;
  view.banner = staged.banner; bannerUntil = Infinity; clock = staged.now;
  helpUntil = shotName === 'landing' ? Infinity : 0;
  render(staged.t); // one deterministic frame; no loop, no drift
  announce(`Screenshot scene ${shotName}: ${mission.objective}`);
} else {
  let last = performance.now();
  let accumulator = 0;
  const frame = (nowMs) => {
    requestAnimationFrame(frame);
    const frameDt = Math.min((nowMs - last) / 1000, 0.1);
    last = nowMs;
    handlePressed(input.takePressed());
    for (const click of input.takeClicks()) {
      const hit = view.buttons.find((b) => click.x >= b.x && click.x <= b.x + b.w
        && click.y >= b.y && click.y <= b.y + b.h);
      if (hit) handleAction(hit.action);
    }
    if (view.screen === 'flying') {
      accumulator += frameDt;
      while (accumulator >= STEP) { stepSimulation(STEP); accumulator -= STEP; }
    }
    audio.update(plane, view.screen === 'flying');
    render(nowMs / 1000);
  };
  requestAnimationFrame(frame);
  announce('Aurora Runway. Choose a contract to begin.');
}
