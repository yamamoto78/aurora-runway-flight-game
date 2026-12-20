// Aurora Runway — Dawn Courier. Every tuning number, colour and mission
// definition in one place, so the simulation, renderer and HUD never disagree.
// World axes: x east, y up, z north. Heading 0 faces north, positive turns east.
// Distances are metres, speeds metres per second, angles radians unless named.

export const VIEW = { width: 1280, height: 720, fov: 1.22 };
export const STEP = 1 / 60;
export const GRAVITY = 9.81;

export const PLANE = {
  wingspan: 13.2,
  length: 9.8,
  stallSpeed: 24,        // below this the wing stops holding the nose up
  rotateSpeed: 31,       // sensible lift-off speed on the runway
  maxSpeed: 118,
  cruiseSpeed: 62,
  thrustAccel: 11.5,     // full-throttle acceleration before drag
  dragK: 0.00082,        // parasite drag: accel lost = dragK * v^2
  flapDrag: 1.9,
  brakeDrag: 3.4,
  pitchRate: 0.62,       // rad/s at full elevator
  rollRate: 1.85,        // rad/s at full aileron
  maxPitch: 0.72,
  maxRoll: 1.25,
  gearHeight: 1.55,      // fuselage centre above the ground when parked
  fuelCapacity: 100,     // litres, shown as a gauge percentage
  fuelBurn: 0.34,        // litres per second at full throttle
};

export const RUNWAY = {
  x: 0, zMin: -560, zMax: 560, halfWidth: 23, elevation: 12,
  thresholdZ: -470, touchdownZ: -330, // aiming point for a northbound landing
  apron: { x: 78, z: -120, radius: 64 },
};

export const WORLD = {
  bound: 3400,           // soft edge of the valley; the plane is turned back gently
  seaLevel: 2,
  town: { x: 760, z: 980, radius: 330, name: 'Emberwick' },
  harbour: { x: -640, z: -980, radius: 250, name: 'Saltmarsh Harbour' },
  village: { x: -420, z: 1750, radius: 210, name: 'North Hollow' },
  lake: { x: 1250, z: -1250, radius: 300 },
};

export const DIFFICULTIES = [
  { id: 'calm', label: 'Calm dawn', wind: 1.5, gust: 0.25, fuel: 100, timeBonus: 0 },
  { id: 'breezy', label: 'Sea breeze', wind: 5.5, gust: 0.8, fuel: 88, timeBonus: 250 },
  { id: 'storm', label: 'Aurora storm', wind: 10, gust: 1.7, fuel: 76, timeBonus: 600 },
];

// The three courier contracts plus free flight. Ring and drop coordinates are
// authored here so missions.js only has to run the rules, not invent geography.
export const MISSIONS = [
  {
    id: 'rings', name: '1 · Dawn Ring Run', kind: 'rings',
    brief: 'Thread all 8 aurora rings over the valley, then land for a bonus.',
    start: 'runway', parSeconds: 240,
    rings: [
      { x: 0, y: 150, z: 900, r: 43 }, { x: 380, y: 210, z: 1500, r: 40 },
      { x: 820, y: 175, z: 1150, r: 38 }, { x: 980, y: 260, z: 420, r: 38 },
      { x: 520, y: 320, z: -260, r: 38 }, { x: -160, y: 250, z: -980, r: 40 },
      { x: -760, y: 190, z: -620, r: 38 }, { x: -430, y: 160, z: 260, r: 42 },
    ],
  },
  {
    id: 'courier', name: '2 · Courier Drops', kind: 'drops',
    brief: 'Drop a crate (B) into each glowing yard: town, harbour, village. Low and slow wins.',
    start: 'runway', parSeconds: 300,
    drops: [
      { x: 760, z: 980, r: 85, name: 'Emberwick yard' },
      { x: -640, z: -980, r: 85, name: 'Harbour pier' },
      { x: -420, z: 1750, r: 80, name: 'North Hollow green' },
    ],
  },
  {
    id: 'landing', name: '3 · Greased Landing', kind: 'landing',
    brief: 'You are on final in a crosswind. Touch down gently on the marks and stop on the runway.',
    start: 'final', parSeconds: 120,
  },
  {
    id: 'free', name: '4 · Free Flight', kind: 'free',
    brief: 'No contract. Chase the aurora, buzz the town, practise landings.',
    start: 'runway', parSeconds: 0,
  },
];

export const PALETTE = {
  ink: '#0b1626', panel: 'rgba(8,20,36,0.72)', panelEdge: 'rgba(140,220,255,0.55)',
  hud: '#bff3ff', hudDim: '#7fb8cc', amber: '#ffc46b', gold: '#ffd95e',
  danger: '#ff6b5e', good: '#7dffb0', magenta: '#ff8ad8',
  planeBody: '#f4f1e8', planeStripe: '#e4572e', planeAccent: '#175676',
  font: '"Segoe UI", system-ui, -apple-system, sans-serif',
  mono: '"Cascadia Mono", "Consolas", monospace',
};

export const BEST_KEY = 'aurora-runway.best';
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const deg = (rad) => ((rad * 180 / Math.PI) % 360 + 360) % 360;
