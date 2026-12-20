// The coastal valley: one analytic height field (so physics, renderer and
// minimap all agree) plus the seeded set dressing — houses, pines, clouds,
// harbour boats and the river that ties the map together.
import { RUNWAY, WORLD, clamp, lerp } from './config.js';

/** Deterministic hash noise: same seed, same valley, every load. */
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0; h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function valueNoise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  return lerp(
    lerp(hash2(ix, iz), hash2(ix + 1, iz), sx),
    lerp(hash2(ix, iz + 1), hash2(ix + 1, iz + 1), sx), sz);
}
/** Seeded stream for placing houses and trees once at boot. */
export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/** The river centreline: a lazy S running north past Emberwick. */
export function riverX(z) { return 470 + 270 * Math.sin(z * 0.00085 + 0.9) + 90 * Math.sin(z * 0.0021); }

function smoothstep(a, b, v) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

/**
 * Ground height at (x, z). Sea floor west, a flat valley floor around the
 * runway and river, Emberwick's shelf to the east, and real mountains on the
 * eastern and northern rims so the horizon always has a silhouette.
 */
export function terrainHeight(x, z) {
  // Rolling base hills, two octaves.
  let h = 16 + 26 * valueNoise(x, z, 620) + 9 * valueNoise(x + 900, z - 400, 210);
  // Eastern mountain wall and northern rim.
  const east = smoothstep(1150, 2600, x);
  h += east * east * (470 + 260 * valueNoise(x, z, 480));
  const north = smoothstep(1900, 3200, z);
  h += north * north * (360 + 220 * valueNoise(x - 700, z, 520));
  const south = smoothstep(-2100, -3300, z);
  h += south * south * 150;
  // Western headland, then the sea takes over.
  h += smoothstep(-1250, -2100, x) * 60;
  const sea = smoothstep(-780, -1450, x);
  h = lerp(h, -14 + 6 * valueNoise(x, z, 300), sea);
  // The lake basin south-east.
  const lakeD = Math.hypot(x - WORLD.lake.x, z - WORLD.lake.z);
  h = lerp(1.2, h, smoothstep(WORLD.lake.radius * 0.72, WORLD.lake.radius * 1.25, lakeD));
  // River carves its floodplain.
  const riverD = Math.abs(x - riverX(z));
  h = lerp(9.5, h, smoothstep(38, 230, riverD));
  // Town, harbour and village shelves.
  for (const place of [WORLD.town, WORLD.harbour, WORLD.village]) {
    const d = Math.hypot(x - place.x, z - place.z);
    h = lerp(15, h, smoothstep(place.radius * 0.55, place.radius * 1.15, d));
  }
  // Airfield plateau: runway, apron and taxiway sit dead flat.
  const fieldD = Math.max(Math.abs(x - 30) - 150, Math.abs(z) - 760);
  h = lerp(RUNWAY.elevation, h, smoothstep(0, 300, fieldD));
  return h;
}

/** True when (x, z) is on the paved runway strip itself. */
export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth && z >= RUNWAY.zMin && z <= RUNWAY.zMax;
}
export function onApron(x, z) {
  return Math.hypot(x - RUNWAY.apron.x, z - RUNWAY.apron.z) <= RUNWAY.apron.radius;
}

/** Biome colour for a terrain quad, before sun shading and fog. */
export function terrainColour(x, z, h, slope) {
  if (h < WORLD.seaLevel + 0.6) return [24, 92, 122];              // water
  if (h < 6.5) return [214, 190, 140];                              // sand
  if (h > 345) return [242, 245, 250];                              // snowcap
  if (slope > 0.5 || h > 235) return [118, 108, 102];               // bare rock
  if (h > 150) return [92, 106, 88];                                // alpine scrub
  const patch = valueNoise(x + 3000, z + 3000, 185);
  if (h < 72 && patch > 0.76) return [205, 172, 92];                // wheat field
  if (h < 72 && patch > 0.63) return [156, 118, 76];                // ploughed field
  if (h < 62 && patch < 0.24) return [96, 152, 78];                 // bright meadow
  const forest = valueNoise(x - 2000, z + 1000, 420);
  if (forest > 0.55) return [44, 92, 58];                           // pine forest
  return [74, 128, 70];                                             // valley grass
}

// ---- set dressing, generated once -------------------------------------------

function scatterHouses(rng, place, count, palette) {
  const houses = [];
  for (let i = 0; i < count; i += 1) {
    const a = rng() * Math.PI * 2;
    const r = place.radius * Math.sqrt(rng()) * 0.82;
    const x = place.x + Math.cos(a) * r, z = place.z + Math.sin(a) * r;
    if (Math.abs(x - riverX(z)) < 55) continue;
    houses.push({
      x, z, y: terrainHeight(x, z), w: 13 + rng() * 12, d: 11 + rng() * 10,
      h: 8 + rng() * 13, rot: Math.round(rng() * 3) * Math.PI / 2 + (rng() - 0.5) * 0.2,
      wall: palette[Math.floor(rng() * palette.length)],
      roof: ['#8a4a3a', '#5d6b7a', '#7a3b2e', '#4c5a68'][Math.floor(rng() * 4)],
      lit: rng() > 0.35,
    });
  }
  return houses;
}

function scatterTrees(rng, count) {
  const trees = [];
  let guard = 0;
  while (trees.length < count && guard < count * 8) {
    guard += 1;
    const x = (rng() * 2 - 1) * 2900, z = (rng() * 2 - 1) * 3000;
    const h = terrainHeight(x, z);
    if (h < 7 || h > 215) continue;
    if (Math.abs(x) < 190 && Math.abs(z) < 820) continue;          // keep the field clear
    if (Math.hypot(x - WORLD.town.x, z - WORLD.town.z) < 250) continue;
    if (Math.abs(x - riverX(z)) < 42) continue;
    trees.push({ x, z, y: h, s: 0.8 + rng() * 0.9, tone: rng() });
  }
  return trees;
}

function scatterClouds(rng, count) {
  const clouds = [];
  for (let i = 0; i < count; i += 1) {
    clouds.push({
      x: (rng() * 2 - 1) * 3200, y: 540 + rng() * 300, z: (rng() * 2 - 1) * 3200,
      r: 105 + rng() * 165, drift: 1.5 + rng() * 2.5, puffs: 4 + Math.floor(rng() * 3),
      seed: rng() * 100,
    });
  }
  return clouds;
}

/** Everything static the renderer draws, built from one seed. */
export function buildWorld(seed = 20261219) {
  const rng = makeRng(seed);
  const houses = [
    ...scatterHouses(rng, WORLD.town, 95, ['#e8dcc4', '#d9c6a5', '#cfe0e8', '#e6c9b8', '#f2ead8']),
    ...scatterHouses(rng, WORLD.harbour, 46, ['#dfe8ee', '#e8dcc4', '#bcd2de', '#f2ead8']),
    ...scatterHouses(rng, WORLD.village, 38, ['#e8dcc4', '#d9c6a5', '#e6c9b8']),
  ];
  // A church tower in Emberwick and a lighthouse on the harbour point:
  // the two landmarks a pilot actually navigates by.
  const tower = { x: WORLD.town.x - 40, z: WORLD.town.z + 60, y: terrainHeight(WORLD.town.x - 40, WORLD.town.z + 60), h: 52 };
  const lighthouse = { x: -880, z: -1180, y: Math.max(terrainHeight(-880, -1180), 4), h: 44 };
  const boats = [];
  for (let i = 0; i < 9; i += 1) {
    boats.push({ x: -980 - rng() * 500, z: -1500 + rng() * 1100, rot: rng() * Math.PI * 2, s: 0.8 + rng() * 0.7 });
  }
  return {
    houses, tower, lighthouse, boats,
    trees: scatterTrees(rng, 1150),
    clouds: scatterClouds(rng, 26),
    birds: Array.from({ length: 14 }, (_, i) => ({ phase: i * 0.7, radius: 120 + (i % 5) * 36, height: 150 + (i % 4) * 26 })),
  };
}
