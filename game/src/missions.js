// The courier contracts: ring threading, cargo drops and the graded landing,
// plus score, timer and win/lose judgement. Physics moves the plane; this
// module decides what the flying meant.
import { DIFFICULTIES, MISSIONS, RUNWAY, clamp } from './config.js';
import { EVENT, gradeLanding } from './physics.js';
import { onRunway, terrainHeight } from './world.js';

/** Fresh mission state for a chosen contract and difficulty. */
export function createMission(index, difficulty) {
  const def = MISSIONS[index];
  return {
    index, def, difficulty,
    state: 'briefing',           // briefing -> flying -> won | lost
    score: 0, elapsed: 0, message: '', messageUntil: 0,
    ringIndex: 0, ringsHit: 0, ringSide: 0,
    dropsDone: 0, crates: [], cargoLeft: def.kind === 'drops' ? 6 : 0,
    landed: false, landingGrade: null, serviced: 0,
    objective: def.brief,
  };
}

function say(mission, text, now, seconds = 3.2) {
  mission.message = text; mission.messageUntil = now + seconds;
}

/** The current target the HUD arrow and minimap point at, or null. */
export function currentTarget(mission, plane) {
  const def = mission.def;
  if (def.kind === 'rings' && mission.ringIndex < def.rings.length) {
    const r = def.rings[mission.ringIndex];
    return { x: r.x, y: r.y, z: r.z, label: `Ring ${mission.ringIndex + 1}/${def.rings.length}` };
  }
  if (def.kind === 'drops' && mission.dropsDone < def.drops.length) {
    const d = def.drops[mission.dropsDone];
    return { x: d.x, y: terrainHeight(d.x, d.z) + 10, z: d.z, label: d.name };
  }
  if (def.kind === 'landing' || mission.landed === false && (def.kind === 'rings' || def.kind === 'drops')
      && objectivesComplete(mission)) {
    return { x: RUNWAY.x, y: RUNWAY.elevation + 8, z: RUNWAY.touchdownZ, label: 'Land on the marks' };
  }
  return null;
}

export function objectivesComplete(mission) {
  const def = mission.def;
  if (def.kind === 'rings') return mission.ringIndex >= def.rings.length;
  if (def.kind === 'drops') return mission.dropsDone >= def.drops.length;
  return false;
}

/** Release a cargo crate: it keeps the plane's velocity and falls honestly. */
export function dropCargo(mission, plane, now) {
  if (mission.def.kind !== 'drops' || mission.cargoLeft <= 0 || plane.onGround) return false;
  mission.cargoLeft -= 1;
  mission.crates.push({
    x: plane.x, y: plane.y - 2, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed, vz: Math.cos(plane.heading) * plane.speed,
    vy: plane.verticalSpeed, landed: false, scored: false, spin: 0,
  });
  say(mission, `Crate away! ${mission.cargoLeft} left in the hold.`, now, 2.4);
  return true;
}

function updateCrates(mission, dt, now) {
  for (const crate of mission.crates) {
    if (crate.landed) continue;
    crate.vy -= 9.81 * dt;
    crate.vx *= (1 - dt * 0.9); crate.vz *= (1 - dt * 0.9); // parachute drag
    crate.vy = Math.max(crate.vy, -11);
    crate.x += crate.vx * dt; crate.z += crate.vz * dt; crate.y += crate.vy * dt;
    crate.spin += dt * 1.4;
    const ground = terrainHeight(crate.x, crate.z);
    if (crate.y <= ground + 1) {
      crate.y = ground + 1; crate.landed = true;
      const zone = mission.def.drops[mission.dropsDone];
      if (zone && !crate.scored) {
        const dist = Math.hypot(crate.x - zone.x, crate.z - zone.z);
        if (dist <= zone.r) {
          crate.scored = true; mission.dropsDone += 1;
          const points = Math.round(500 + (1 - dist / zone.r) * 500);
          mission.score += points;
          say(mission, `${zone.name}: delivered ${Math.round(dist)} m from centre, +${points}`, now, 4);
        } else {
          say(mission, `Missed ${zone.name} by ${Math.round(dist)} m. ${mission.cargoLeft} crates left.`, now, 4);
        }
      }
    }
  }
}

function updateRings(mission, plane, now) {
  const def = mission.def;
  if (mission.ringIndex >= def.rings.length) return;
  const ring = def.rings[mission.ringIndex];
  const next = def.rings[mission.ringIndex + 1] || { x: RUNWAY.x, y: 90, z: RUNWAY.touchdownZ };
  // Ring plane normal points from this ring toward the next objective.
  let nx = next.x - ring.x, ny = next.y - ring.y, nz = next.z - ring.z;
  const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
  const dx = plane.x - ring.x, dy = plane.y - ring.y, dz = plane.z - ring.z;
  const side = Math.sign(dx * nx + dy * ny + dz * nz);
  const radial = Math.hypot(dx - (dx * nx + dy * ny + dz * nz) * nx,
    dy - (dx * nx + dy * ny + dz * nz) * ny, dz - (dx * nx + dy * ny + dz * nz) * nz);
  if (mission.ringSide !== 0 && side !== 0 && side !== mission.ringSide && radial < ring.r) {
    const centred = 1 - radial / ring.r;
    const points = Math.round(350 + centred * 450 + clamp(plane.speed - 45, 0, 45) * 4);
    mission.score += points; mission.ringsHit += 1; mission.ringIndex += 1;
    mission.ringSide = 0;
    say(mission, centred > 0.8 ? `Dead centre! +${points}` : `Ring threaded, +${points}`, now, 3);
  } else if (Math.hypot(dx, dy, dz) < ring.r * 2.6) {
    mission.ringSide = side;
  } else {
    mission.ringSide = 0;
  }
}

/**
 * Per-step mission logic. `events` is the physics bitmask for this step.
 * Returns 'won'/'lost' on the step the contract resolves, else null.
 */
export function updateMission(mission, plane, events, dt, now) {
  if (mission.state !== 'flying') return null;
  mission.elapsed += dt;
  const def = mission.def;

  if (def.kind === 'rings') updateRings(mission, plane, now);
  if (def.kind === 'drops') updateCrates(mission, dt, now);

  if (events & EVENT.TOUCHDOWN) {
    const grade = gradeLanding(plane.lastTouchdown);
    mission.landingGrade = grade;
    say(mission, `Touchdown: ${grade.label} (${grade.points} pts)`, now, 4.5);
    if (def.kind === 'landing' || objectivesComplete(mission)) {
      mission.score += grade.points;
      mission.landed = true;
    }
  }
  if (events & EVENT.HARD_LANDING) say(mission, 'Heavy arrival — the airframe felt that.', now, 4);
  if (events & EVENT.FUEL_EMPTY) say(mission, 'Tanks dry! Glide for the runway or the apron.', now, 5);
  if (events & EVENT.REFUELLED && now - mission.serviced > 6) {
    mission.serviced = now;
    say(mission, 'Apron crew: refuelling and patching her up…', now, 3);
  }

  if (plane.crashed) {
    mission.state = 'lost';
    mission.objective = 'The Dawn Courier is down. The valley keeps the cargo.';
    return 'lost';
  }
  if (def.kind === 'drops' && mission.cargoLeft === 0
      && mission.crates.every((c) => c.landed) && !objectivesComplete(mission)) {
    mission.state = 'lost';
    mission.objective = 'Out of crates with yards still waiting.';
    return 'lost';
  }

  const stoppedOnRunway = plane.onGround && plane.speed < 2 && onRunway(plane.x, plane.z);
  const done = def.kind === 'landing'
    ? mission.landed && stoppedOnRunway
    : objectivesComplete(mission) && mission.landed && stoppedOnRunway;
  if (done) {
    const par = def.parSeconds || 0;
    const timeBonus = par ? Math.round(clamp((par - mission.elapsed) / par, 0, 1) * 800) : 0;
    const fuelBonus = Math.round(plane.fuel * 4);
    const damagePenalty = Math.round(plane.damage * 6);
    mission.score += timeBonus + fuelBonus - damagePenalty
      + (DIFFICULTIES[mission.difficulty]?.timeBonus || 0);
    mission.breakdown = { timeBonus, fuelBonus, damagePenalty };
    mission.state = 'won';
    mission.objective = 'Contract complete. Coffee at Emberwick is on the house.';
    return 'won';
  }

  // Refresh the one-line objective the HUD shows.
  const target = currentTarget(mission, plane);
  if (def.kind === 'free') mission.objective = 'Free flight — land on the apron to refuel.';
  else if (objectivesComplete(mission) && !mission.landed) mission.objective = 'Objectives done — land on the runway to finish.';
  else if (target) {
    const dist = Math.round(Math.hypot(plane.x - target.x, plane.z - target.z));
    mission.objective = `${target.label} · ${dist} m`;
  }
  return null;
}
