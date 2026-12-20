// Deterministic screenshot scenes (?shot=cover|rings|landing|mission) and
// the scripted self-test (?autotest=1). Each scene stages the real plane,
// mission and HUD mid-flight so a screenshot is a frame of the actual game.
import { RUNWAY, STEP } from './config.js';
import { createPlane, placeOnFinal, stepPlane, gradeLanding } from './physics.js';
import { createMission, dropCargo, updateMission } from './missions.js';

function airborne(plane, x, y, z, heading, pitch, roll, speed, throttle) {
  Object.assign(plane, {
    x, y, z, heading, pitch, roll, speed, throttle,
    rpm: 0.25 + throttle * 0.75, onGround: false, gearDown: false, flaps: 0,
    verticalSpeed: speed * Math.sin(pitch),
  });
  return plane;
}

/**
 * Stage a named scene. Returns {plane, mission, camera, banner, t} with a
 * fixed clock so the same URL always renders the same frame.
 */
export function stageShot(name) {
  const plane = createPlane();
  let mission, camera = 'chase', banner = null;
  const now = 100;

  if (name === 'rings') {
    // Banked hard, threading ring 3 over Emberwick and the river.
    mission = createMission(0, 1);
    mission.state = 'flying'; mission.ringIndex = 2; mission.ringsHit = 2;
    mission.score = 1740; mission.elapsed = 97;
    mission.objective = 'Ring 3/8 · 420 m';
    mission.message = 'Bank for ring 3 over Emberwick'; mission.messageUntil = now + 10;
    airborne(plane, 556, 170, 816, 0.6, 0.05, 0.58, 67, 0.78);
    plane.fuel = 81; plane.camDist = 22;
  } else if (name === 'landing') {
    // Short final in a sea breeze: gear down, flaps down, PAPI two-and-two.
    mission = createMission(2, 1);
    mission.state = 'flying'; mission.elapsed = 64; mission.score = 0;
    mission.objective = 'Land on the marks · 380 m';
    mission.message = 'Two whites, two reds — on the glidepath. Flare gently.';
    mission.messageUntil = now + 10;
    placeOnFinal(plane, 380, 23, 41);
    plane.roll = 0.09; plane.fuel = 57; plane.camDist = 19;
  } else if (name === 'mission') {
    // Cockpit view on the courier contract, town and river ahead, gauges lit.
    mission = createMission(1, 1);
    mission.state = 'flying'; mission.dropsDone = 1; mission.cargoLeft = 5;
    mission.score = 920; mission.elapsed = 141;
    mission.objective = 'Harbour pier · 860 m';
    mission.message = 'Emberwick yard: delivered 18 m from centre, +884';
    mission.messageUntil = now + 10;
    airborne(plane, -175, 262, -255, -2.57, -0.03, -0.24, 64, 0.66);
    plane.fuel = 63; plane.damage = 18;
    camera = 'cockpit';
  } else {
    // Cover: climbing out over the runway at dawn, first ring ahead,
    // sea to port, Emberwick and the river to starboard, aurora overhead.
    mission = createMission(0, 0);
    mission.state = 'flying'; mission.elapsed = 38; mission.score = 0;
    mission.objective = 'Ring 1/8 · 1,010 m';
    mission.message = 'Thread the aurora rings, then bring her home.';
    mission.messageUntil = now + 10;
    airborne(plane, -262, 146, -82, 0.26, 0.07, -0.16, 59, 0.74);
    plane.fuel = 94; plane.camDist = 18;
    banner = 'Dawn Courier · Ring Run';
  }
  plane.propAngle = 0.7;
  return { plane, mission, camera, banner, t: 12.34, now };
}

/**
 * Scripted simulation checks: takeoff roll and climb, a ring pass, a cargo
 * drop, an autopilot landing, a deliberate crash and fuel burn. Returns a
 * list of {name, pass, detail}; the caller prints it and sets the title.
 */
export function runAutotest() {
  const results = [];
  const check = (name, pass, detail) => results.push({ name, pass: !!pass, detail });
  const idle = { pitch: 0, roll: 0, throttleDelta: 0, brake: false };

  // 1. Takeoff: full power, rotate at speed, climb away.
  {
    const plane = createPlane(); plane.throttle = 1;
    let airborneAt = -1;
    for (let i = 0; i < 60 * 45; i += 1) {
      const input = { ...idle, pitch: plane.speed > 32 ? 0.85 : 0 };
      stepPlane(plane, input, STEP, 0, i * STEP);
      if (!plane.onGround && airborneAt < 0) airborneAt = i * STEP;
      if (airborneAt > 0 && plane.y > RUNWAY.elevation + 70) break;
    }
    check('takeoff', airborneAt > 0 && plane.y > RUNWAY.elevation + 70 && !plane.crashed,
      `airborne at ${airborneAt.toFixed(1)}s, alt ${Math.round(plane.y - RUNWAY.elevation)} m, speed ${Math.round(plane.speed)} m/s`);
  }

  // 2. Ring pass: fly straight through ring 1 and score.
  {
    const plane = createPlane(); const mission = createMission(0, 0);
    mission.state = 'flying';
    airborne(plane, 0, 150, 700, 0, 0, 0, 60, 0.7);
    for (let i = 0; i < 60 * 8 && mission.ringIndex === 0; i += 1) {
      const events = stepPlane(plane, idle, STEP, 0, i * STEP);
      updateMission(mission, plane, events, STEP, i * STEP);
    }
    check('ring-pass', mission.ringIndex === 1 && mission.score > 0,
      `rings ${mission.ringIndex}/8, score ${mission.score}`);
  }

  // 3. Cargo drop onto the Emberwick yard.
  {
    const plane = createPlane(); const mission = createMission(1, 0);
    mission.state = 'flying';
    airborne(plane, 760, 120, 892, 0, 0, 0, 38, 0.5);
    dropCargo(mission, plane, 0);
    for (let i = 0; i < 60 * 20 && mission.dropsDone === 0; i += 1) {
      const events = stepPlane(plane, idle, STEP, 0, i * STEP);
      updateMission(mission, plane, events, STEP, i * STEP);
    }
    check('cargo-drop', mission.dropsDone === 1, `delivered ${mission.dropsDone}/3, score ${mission.score}`);
  }

  // 4. Autopilot landing from final: hold glidepath, flare, touch down.
  {
    const plane = placeOnFinal(createPlane(), 1500, 120, 44);
    const mission = createMission(2, 0); mission.state = 'flying';
    let touched = false;
    for (let i = 0; i < 60 * 90; i += 1) {
      const distToAim = Math.max(RUNWAY.touchdownZ - plane.z, 0);
      const wantHeight = RUNWAY.elevation + 1.55 + distToAim * 0.052;
      const heightError = plane.y - wantHeight;
      const wantSink = plane.y - RUNWAY.elevation < 7 ? -0.85 : -2.6 - heightError * 0.02;
      const pitchInput = Math.max(-1, Math.min(1, (wantSink - plane.verticalSpeed) * 0.35));
      const wantHeading = Math.atan2(-plane.x, Math.max(distToAim, 120));
      const headingError = Math.atan2(Math.sin(wantHeading - plane.heading), Math.cos(wantHeading - plane.heading));
      const rollInput = Math.max(-1, Math.min(1, headingError * 2.2 - plane.roll * 1.4));
      plane.throttle = plane.onGround ? 0 : Math.max(0, Math.min(1, plane.throttle + (41 - plane.speed) * 0.004));
      const events = stepPlane(plane, { pitch: pitchInput, roll: rollInput, throttleDelta: 0, brake: plane.onGround }, STEP, 0, i * STEP);
      updateMission(mission, plane, events, STEP, i * STEP);
      if (plane.onGround && i > 60) { touched = true; if (plane.speed < 2) break; }
      if (plane.crashed) break;
    }
    const grade = gradeLanding(plane.lastTouchdown);
    check('landing', touched && !plane.crashed && grade.points > 250,
      `${grade.label}, ${grade.points} pts, sink ${plane.lastTouchdown?.sinkRate.toFixed(1)} m/s`);
  }

  // 5. Crash case: steep, fast, gear up into the valley floor.
  {
    const plane = createPlane();
    airborne(plane, 400, 90, 0, 0, -0.55, 0.4, 88, 0.2);
    for (let i = 0; i < 60 * 10 && !plane.crashed; i += 1) stepPlane(plane, idle, STEP, 0, i * STEP);
    check('crash-detected', plane.crashed && plane.damage >= 100, `damage ${Math.round(plane.damage)}%`);
  }

  // 6. Fuel burns with throttle and the engine dies on empty.
  {
    const plane = createPlane(); plane.throttle = 1; plane.fuel = 2;
    airborne(plane, 0, 400, 0, 0, 0, 0, 62, 1);
    const before = plane.fuel;
    for (let i = 0; i < 60 * 30; i += 1) stepPlane(plane, idle, STEP, 0, i * STEP);
    check('fuel-burn', before > plane.fuel && plane.fuel === 0 && plane.rpm < 0.2,
      `fuel ${before} -> ${plane.fuel.toFixed(1)} L, rpm ${plane.rpm.toFixed(2)}`);
  }

  return results;
}
