// Flight model: a forgiving arcade aeroplane with real consequences.
// Throttle buys speed, pitch trades speed for height, bank turns, flaps and
// the airbrake buy a slow steep approach, and the ground always collects.
import { DIFFICULTIES, GRAVITY, PLANE, RUNWAY, WORLD, clamp, wrapAngle } from './config.js';
import { onApron, onRunway, terrainHeight } from './world.js';

export const EVENT = {
  NONE: 0, LIFTOFF: 1, TOUCHDOWN: 2, HARD_LANDING: 4, CRASH: 8,
  STALL: 16, FUEL_EMPTY: 32, REFUELLED: 64,
};

/** A fresh aeroplane parked at the threshold, engine idling, ready to roll. */
export function createPlane() {
  return {
    x: 0, y: RUNWAY.elevation + PLANE.gearHeight, z: RUNWAY.thresholdZ + 30,
    heading: 0, pitch: 0, roll: 0, speed: 0, verticalSpeed: 0,
    throttle: 0, rpm: 0.12, fuel: 100, damage: 0,
    gearDown: true, flaps: 0, brake: false, onGround: true,
    stalled: false, crashed: false, propAngle: 0, rudder: 0,
    lastTouchdown: null, flightSeconds: 0, distanceFlown: 0,
  };
}

/** Put the plane on a stabilised final approach (landing mission / shots). */
export function placeOnFinal(plane, distanceOut = 1500, height = 165, speed = 44) {
  plane.x = 26; plane.z = RUNWAY.touchdownZ - distanceOut;
  plane.y = RUNWAY.elevation + height;
  plane.heading = 0.02; plane.pitch = -0.055; plane.roll = 0.03;
  plane.speed = speed; plane.throttle = 0.34; plane.rpm = 0.4;
  plane.gearDown = true; plane.flaps = 1; plane.onGround = false;
  plane.verticalSpeed = -2.4;
  return plane;
}

/** Wind vector for a difficulty at time t: steady crosswind plus gusts. */
export function windAt(difficulty, t) {
  const d = DIFFICULTIES[difficulty] || DIFFICULTIES[0];
  const gust = Math.sin(t * 0.9) * 0.6 + Math.sin(t * 2.3 + 1.7) * 0.4;
  return { x: d.wind + gust * d.gust * 2.2, z: d.wind * 0.25, lift: gust * d.gust * 0.9 };
}

function groundLevel(plane) {
  return Math.max(terrainHeight(plane.x, plane.z), WORLD.seaLevel);
}

/**
 * Advance the plane one fixed step. `input` is {pitch, roll, throttleDelta,
 * brake} with pitch/roll in -1..1 (positive pitch = nose up, positive roll =
 * bank right). Returns an EVENT bitmask for sound, scoring and messages.
 */
export function stepPlane(plane, input, dt, difficulty = 0, t = 0) {
  if (plane.crashed) return EVENT.NONE;
  let events = EVENT.NONE;
  const wind = windAt(difficulty, t);

  // Throttle lever and engine spool.
  plane.throttle = clamp(plane.throttle + (input.throttleDelta || 0) * dt, 0, 1);
  const engineTarget = plane.fuel > 0 ? 0.12 + plane.throttle * 0.88 : 0;
  plane.rpm += clamp(engineTarget - plane.rpm, -dt * 0.9, dt * 0.55);
  if (plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - PLANE.fuelBurn * (0.15 + plane.throttle) * dt);
    if (plane.fuel === 0) events |= EVENT.FUEL_EMPTY;
  }
  plane.propAngle = (plane.propAngle + plane.rpm * 55 * dt) % (Math.PI * 2);
  plane.brake = !!input.brake;

  // Control authority grows with airspeed; on the ground the rudder steers.
  const authority = clamp(plane.speed / 42, 0.18, 1);
  if (plane.onGround) {
    plane.rudder = clamp((input.roll || 0), -1, 1);
    if (plane.speed > 4) plane.heading += plane.rudder * clamp(plane.speed / 55, 0, 0.5) * dt * (plane.speed > 30 ? 0.35 : 1);
    plane.roll += (0 - plane.roll) * Math.min(1, dt * 6);
    // Elevator can lift the nose once there is airflow; before that it stays put.
    const wantPitch = plane.speed > PLANE.rotateSpeed - 6 ? clamp(input.pitch, -0.2, 1) * 0.24 : 0;
    plane.pitch += clamp(wantPitch - plane.pitch, -dt * 0.8, dt * 0.8);
  } else {
    plane.pitch = clamp(plane.pitch + (input.pitch || 0) * PLANE.pitchRate * authority * dt, -PLANE.maxPitch, PLANE.maxPitch);
    plane.roll = clamp(plane.roll + (input.roll || 0) * PLANE.rollRate * authority * dt, -PLANE.maxRoll, PLANE.maxRoll);
    if (!input.roll) plane.roll += (0 - plane.roll) * Math.min(1, dt * 0.55); // gentle self-levelling
    if (!input.pitch) plane.pitch += (0 - plane.pitch) * Math.min(1, dt * 0.22);
    // Banked lift is what turns an aeroplane.
    plane.heading += (GRAVITY * Math.tan(plane.roll) / Math.max(plane.speed, 26)) * dt;
    plane.heading = wrapAngle(plane.heading);
  }

  // Longitudinal forces: thrust, drag, gravity along the flight path.
  const thrust = plane.rpm * PLANE.thrustAccel;
  const drag = PLANE.dragK * plane.speed * plane.speed
    + plane.flaps * PLANE.flapDrag + (plane.brake && !plane.onGround ? PLANE.brakeDrag : 0)
    + (plane.gearDown ? 0.35 : 0);
  let accel = thrust - drag - (plane.onGround ? 0 : GRAVITY * Math.sin(plane.pitch));
  if (plane.onGround) {
    const rolling = plane.brake ? 5.2 : 0.55;
    accel -= rolling * Math.sign(plane.speed || 1);
    if (plane.speed <= 0.4 && plane.throttle < 0.08) accel = Math.min(accel, 0);
  }
  plane.speed = clamp(plane.speed + accel * dt, 0, PLANE.maxSpeed);

  // Lift: below stall speed (flaps lower it) the wing lets go.
  const stall = PLANE.stallSpeed - plane.flaps * 5;
  const wasStalled = plane.stalled;
  plane.stalled = !plane.onGround && plane.speed < stall;
  if (plane.stalled && !wasStalled) events |= EVENT.STALL;
  let sink = 0;
  if (plane.stalled) {
    sink = (stall - plane.speed) * 0.55 + 2.5;
    plane.pitch = clamp(plane.pitch - dt * 0.5, -0.5, PLANE.maxPitch); // nose drops
  }

  // Integrate position; wind pushes the airframe over the ground.
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  if (plane.onGround) {
    plane.x += (fx * plane.speed + wind.x * 0.12) * dt;
    plane.z += (fz * plane.speed + wind.z * 0.12) * dt;
    plane.y = groundLevel(plane) + PLANE.gearHeight;
    plane.verticalSpeed = 0;
    // Lift off when the wing can hold her and the nose is up — or she runs
    // out of runway and gets airborne anyway, badly.
    const canFly = plane.speed > stall + 4 && plane.pitch > 0.055;
    const forced = plane.speed > stall + 13 && plane.pitch > 0.02 && !onRunway(plane.x, plane.z);
    if (canFly || forced) {
      plane.onGround = false;
      plane.verticalSpeed = plane.speed * Math.sin(Math.max(plane.pitch, 0.04));
      events |= EVENT.LIFTOFF;
    }
  } else {
    plane.verticalSpeed = plane.speed * Math.sin(plane.pitch) - sink + wind.lift * 0.35;
    plane.x += (fx * plane.speed * Math.cos(plane.pitch) + wind.x) * dt;
    plane.z += (fz * plane.speed * Math.cos(plane.pitch) + wind.z) * dt;
    plane.y += plane.verticalSpeed * dt;
    plane.flightSeconds += dt;
    plane.distanceFlown += plane.speed * dt;
    // Soft valley edge: nudge the heading back toward the airfield.
    const distHome = Math.hypot(plane.x, plane.z);
    if (distHome > WORLD.bound) {
      const home = Math.atan2(-plane.x, -plane.z);
      plane.heading += clamp(wrapAngle(home - plane.heading), -dt * 0.25, dt * 0.25);
    }
    events |= settleOnGround(plane);
  }

  // Parked on the apron: fuel and repairs, slowly, at a score cost handled
  // by the mission layer. This is the fuel/damage decision loop.
  if (plane.onGround && plane.speed < 1.5 && onApron(plane.x, plane.z)) {
    if (plane.fuel < 100 || plane.damage > 0) {
      plane.fuel = Math.min(100, plane.fuel + dt * 7);
      plane.damage = Math.max(0, plane.damage - dt * 4);
      events |= EVENT.REFUELLED;
    }
  }
  if (plane.damage >= 100 && !plane.crashed) { plane.crashed = true; events |= EVENT.CRASH; }
  return events;
}

/** Ground contact from the air: landing, bounce, scrape or crash. */
function settleOnGround(plane) {
  const ground = groundLevel(plane);
  const floorY = ground + PLANE.gearHeight;
  if (plane.y > floorY) return EVENT.NONE;
  const sinkRate = -plane.verticalSpeed;
  const paved = onRunway(plane.x, plane.z) || onApron(plane.x, plane.z);
  const aligned = Math.abs(wrapAngle(plane.heading)) < 0.16 || Math.abs(Math.abs(wrapAngle(plane.heading)) - Math.PI) < 0.16;
  const bankOk = Math.abs(plane.roll) < 0.3;
  plane.lastTouchdown = {
    sinkRate, speed: plane.speed, x: plane.x, z: plane.z,
    centreline: Math.abs(plane.x - RUNWAY.x), paved, gearDown: plane.gearDown,
  };
  if (!plane.gearDown || !bankOk || sinkRate > 7.5 || plane.speed > 78 || (!paved && sinkRate > 3.2)) {
    plane.damage = Math.min(100, plane.damage + (sinkRate > 7.5 || !plane.gearDown ? 100 : 55));
    plane.y = floorY; plane.onGround = true; plane.speed *= 0.35;
    plane.pitch = Math.min(plane.pitch, 0.02);
    return plane.damage >= 100 ? EVENT.CRASH : EVENT.HARD_LANDING;
  }
  // A real landing. Rough ones bend things; gentle ones are the whole game.
  let events = EVENT.TOUCHDOWN;
  if (sinkRate > 3.4 || !aligned) { plane.damage = Math.min(100, plane.damage + 14); events |= EVENT.HARD_LANDING; }
  else if (sinkRate > 2.2) plane.damage = Math.min(100, plane.damage + 4);
  plane.y = floorY;
  plane.onGround = true;
  plane.verticalSpeed = 0;
  plane.pitch = Math.min(plane.pitch, 0.05);
  return events;
}

/** Grade a touchdown for the debrief: label plus 0..1000 points. */
export function gradeLanding(td) {
  if (!td || !td.paved) return { label: 'Off the pavement', points: 0 };
  if (!td.gearDown) return { label: 'Gear-up arrival', points: 0 };
  let points = 1000;
  points -= Math.max(0, td.sinkRate - 0.8) * 190;
  points -= td.centreline * 9;
  points -= Math.max(0, td.speed - 42) * 11;
  const inZone = td.z > RUNWAY.touchdownZ - 170 && td.z < RUNWAY.touchdownZ + 330;
  if (!inZone) points -= 260;
  points = Math.round(clamp(points, 0, 1000));
  const label = points >= 880 ? 'Greased it!' : points >= 680 ? 'Smooth arrival'
    : points >= 450 ? 'Firm, but fair' : points >= 200 ? 'Heavy landing' : 'You bent something';
  return { label, points, inZone };
}
