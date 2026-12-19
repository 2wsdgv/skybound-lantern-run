// Skybound: Lantern Run — the archipelago.
// Pure world data + terrain maths, shared by the browser game (classic
// script, window.SkyWorld) and the Node logic tests (module.exports).
// Coordinates are metres: +x east, +z north, +y up. Sea level is y = 0.
(function (global) {
  'use strict';

  // Deterministic RNG so every pilot flies the same islands and the
  // screenshot states are reproducible.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Island peaks: [x, z, height, radius]. The home island (first entry)
  // carries the runway and the harbour town; the tall one to the north
  // is a volcano with a crater rim.
  const ISLANDS = [
    { x: 0,     z: -150,  h: 95,  r: 1250, name: 'Home Isle' },
    { x: -2700, z: 1900,  h: 430, r: 1150, name: 'Gull Peak' },
    { x: 2500,  z: 2700,  h: 310, r: 1050, name: 'Tern Island' },
    { x: -1900, z: -2900, h: 270, r: 950,  name: 'South Cay' },
    { x: 3300,  z: -1700, h: 215, r: 900,  name: 'Palm Shoal' },
    { x: 500,   z: 4400,  h: 560, r: 1300, name: 'Mount Ember', volcano: true },
    { x: -4400, z: -700,  h: 350, r: 1100, name: 'West Watch' },
    { x: 4600,  z: 900,   h: 180, r: 800,  name: 'East Skerry' },
  ];

  // The home runway runs north (+z) on a flattened shelf of Home Isle.
  const RUNWAY = {
    x: 0, z: 0, heading: 0, length: 980, width: 48, elevation: 22,
  };

  function smoothstep(a, b, x) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  // Rolling detail so slopes are not billiard-smooth cones.
  function detail(x, z) {
    return Math.sin(x * 0.0041 + z * 0.0017) * Math.cos(z * 0.0033 - x * 0.0012) * 14
         + Math.sin(x * 0.011 - z * 0.006) * 5
         + Math.cos(z * 0.017 + x * 0.008) * 2.5;
  }

  function rawHeight(x, z) {
    let h = -14; // sea floor
    for (const isl of ISLANDS) {
      const dx = x - isl.x, dz = z - isl.z;
      const d2 = dx * dx + dz * dz;
      const g = Math.exp(-d2 / (2 * isl.r * isl.r * 0.42));
      let peak = isl.h * g;
      if (isl.volcano) {
        // Scoop a crater bowl out of the summit.
        const crater = Math.exp(-d2 / (2 * 260 * 260));
        peak -= 150 * crater;
      }
      h += peak + detail(x, z) * g;
    }
    return h;
  }

  // Terrain height with the runway shelf and harbour flat blended in.
  function terrainHeight(x, z) {
    let h = rawHeight(x, z);
    // Runway shelf: a long flat pad, feathered at the edges.
    const rx = Math.abs(x - RUNWAY.x);
    const rz = Math.abs(z - RUNWAY.z);
    const pad = (1 - smoothstep(RUNWAY.width * 1.6, RUNWAY.width * 4.2, rx))
              * (1 - smoothstep(RUNWAY.length * 0.52, RUNWAY.length * 0.78, rz));
    if (pad > 0) h = h * (1 - pad) + RUNWAY.elevation * pad;
    // Harbour town flat, east of the runway's south end.
    const tdx = x - 430, tdz = z + 520;
    const town = 1 - smoothstep(180, 460, Math.hypot(tdx, tdz));
    if (town > 0) h = h * (1 - town * 0.92) + 14 * town * 0.92;
    return h;
  }

  function isOnRunway(x, z, margin) {
    const m = margin || 0;
    return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + m
        && Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2 + m;
  }

  // The lantern-ring course: a grand tour of the archipelago that starts
  // over the harbour, climbs past the volcano and comes home down the
  // runway centreline. Each ring faces the next waypoint.
  const COURSE_POINTS = [
    [0, 240, 1150],        // 1  climb-out over the north shore
    [-950, 330, 1750],     // 2  west turn
    [-2150, 430, 2150],    // 3  Gull Peak shoulder
    [-2900, 520, 1200],    // 4  high over the west channel
    [-1500, 470, 2900],    // 5  across to the volcano road
    [150, 640, 3650],      // 6  Mount Ember crater gate
    [1450, 480, 3300],     // 7  down the east flank
    [2350, 360, 2450],     // 8  Tern Island pass
    [3050, 280, 900],      // 9  East Skerry dive
    [2100, 230, -350],     // 10 harbour approach
    [950, 200, -950],      // 11 final turn over the town
    [0, 175, -1350],       // 12 lined up with the runway, fly home
  ];

  function buildCourse() {
    const rings = [];
    for (let i = 0; i < COURSE_POINTS.length; i++) {
      const p = COURSE_POINTS[i];
      const next = COURSE_POINTS[(i + 1) % COURSE_POINTS.length];
      const prev = COURSE_POINTS[(i + COURSE_POINTS.length - 1) % COURSE_POINTS.length];
      // Ring normal bisects the incoming and outgoing legs, so the gate
      // faces the pilot who is actually flying at it.
      let nx = next[0] - prev[0], ny = next[1] - prev[1], nz = next[2] - prev[2];
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      rings.push({
        index: i, x: p[0], y: p[1], z: p[2],
        nx, ny, nz, radius: 58,
      });
    }
    return rings;
  }

  // Floating lantern pickups strung between rings: worth points and a
  // splash of fuel, placed a little off the racing line.
  function buildLanterns(rings) {
    const rng = mulberry32(20261220);
    const lanterns = [];
    for (let i = 0; i < rings.length; i++) {
      const a = rings[i], b = rings[(i + 1) % rings.length];
      for (const t of [0.38, 0.72]) {
        lanterns.push({
          x: a.x + (b.x - a.x) * t + (rng() - 0.5) * 130,
          y: a.y + (b.y - a.y) * t + (rng() - 0.5) * 46,
          z: a.z + (b.z - a.z) * t + (rng() - 0.5) * 130,
          taken: false, phase: rng() * Math.PI * 2,
        });
      }
    }
    return lanterns;
  }

  // Scenery anchors, generated once from a fixed seed: pine trees on the
  // slopes, harbour houses, wind turbines, moored boats, clouds.
  function buildScenery() {
    const rng = mulberry32(7717);
    const trees = [];
    for (let tries = 0; tries < 9000 && trees.length < 1500; tries++) {
      const isl = ISLANDS[Math.floor(rng() * ISLANDS.length)];
      const ang = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * isl.r * 1.25;
      const x = isl.x + Math.cos(ang) * dist;
      const z = isl.z + Math.sin(ang) * dist;
      const h = terrainHeight(x, z);
      if (h < 9 || h > 300 || isOnRunway(x, z, 90)) continue;
      if (Math.hypot(x - 430, z + 520) < 300) continue; // keep the town clear
      trees.push({ x, z, h, s: 0.8 + rng() * 0.9, hue: rng() });
    }
    const houses = [];
    for (let i = 0; i < 64; i++) {
      const x = 430 + (rng() - 0.5) * 520;
      const z = -520 + (rng() - 0.5) * 520;
      if (isOnRunway(x, z, 60)) continue;
      houses.push({
        x, z, h: terrainHeight(x, z),
        w: 16 + rng() * 14, d: 14 + rng() * 12, tall: 9 + rng() * 13,
        rot: (rng() - 0.5) * 0.7, tone: rng(),
      });
    }
    const turbines = [];
    for (const [x, z] of [[-620, 420], [-760, 180], [-540, 660], [720, 520]]) {
      turbines.push({ x, z, h: terrainHeight(x, z), phase: rng() * 6 });
    }
    const boats = [];
    for (let i = 0; i < 14; i++) {
      const ang = rng() * Math.PI * 2, dist = 1500 + rng() * 2600;
      boats.push({
        x: Math.cos(ang) * dist, z: Math.sin(ang) * dist - 200,
        heading: rng() * Math.PI * 2, speed: 3 + rng() * 4, tone: rng(),
      });
    }
    const clouds = [];
    for (let i = 0; i < 110; i++) {
      clouds.push({
        x: (rng() - 0.5) * 13000, z: (rng() - 0.5) * 13000,
        y: 620 + rng() * 520, s: 130 + rng() * 300, puffs: 4 + Math.floor(rng() * 4),
        seed: rng() * 100,
      });
    }
    return {
      trees, houses, turbines, boats, clouds,
      lighthouse: { x: 980, z: -1080, h: terrainHeight(980, -1080) },
    };
  }

  const api = {
    ISLANDS, RUNWAY, COURSE_POINTS,
    mulberry32, terrainHeight, rawHeight, isOnRunway,
    buildCourse, buildLanterns, buildScenery, smoothstep,
  };
  global.SkyWorld = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
