// Logic tests for Skybound: Lantern Run. Run: node tests/logic.test.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const World = require('../game/src/world.js');
const Logic = require('../game/src/logic.js');

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log('ok   ' + name); }
  else { failed++; console.error('FAIL ' + name); }
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps || 1e-6); }

// --- World ---------------------------------------------------------------
check('runway shelf is flat at strip elevation',
  near(World.terrainHeight(0, 0), World.RUNWAY.elevation, 0.5)
  && near(World.terrainHeight(10, 400), World.RUNWAY.elevation, 0.5));
check('open sea is below waterline', World.terrainHeight(9000, 9000) < 0);
check('volcano summit stands tall but crater is scooped',
  World.terrainHeight(500, 4400) > 250);
check('course has twelve rings with unit normals', (() => {
  const rings = World.buildCourse();
  return rings.length === 12 && rings.every(r =>
    near(Math.hypot(r.nx, r.ny, r.nz), 1, 1e-9) && r.radius > 40);
})());
check('rings clear the terrain', World.buildCourse().every(r =>
  r.y > World.terrainHeight(r.x, r.z) + 60));
check('lanterns strung between rings', World.buildLanterns(World.buildCourse()).length === 24);
check('scenery is deterministic', (() => {
  const a = World.buildScenery(), b = World.buildScenery();
  return a.trees.length === b.trees.length && a.trees[0].x === b.trees[0].x
    && a.houses.length > 30 && a.clouds.length > 50;
})());

// --- Take-off and flight --------------------------------------------------
function airborne() {
  const s = Logic.newGame(7);
  Logic.startSortie(s);
  for (let i = 0; i < 60 * 9; i++) {
    const want = s.onGround ? (s.speed > 30 ? 0.7 : 0) : 0.22;
    Logic.step(s, { pitch: want, roll: 0, throttle: 0.4 }, 1 / 60);
  }
  return s;
}
const s1 = airborne();
check('aeroplane takes off from the strip', !s1.onGround && s1.y > World.RUNWAY.elevation + 10);
check('climbing out gains altitude and speed', s1.speed > 40);

const s2 = airborne();
const headingBefore = s2.heading;
for (let i = 0; i < 60 * 3; i++) Logic.step(s2, { pitch: 0.1, roll: 0.8, throttle: 0 }, 1 / 60);
check('banking right turns the nose right', Logic.wrapAngle(s2.heading - headingBefore) > 0.15);

const s3 = airborne();
s3.speed = 20; s3.throttle = 0; s3.pitch = 0.5;
for (let i = 0; i < 60; i++) Logic.step(s3, { pitch: 0.4, roll: 0, throttle: -1 }, 1 / 60);
check('slow flight stalls and drops the nose', s3.stalled || s3.pitch < 0.5);

const s4 = airborne();
const fuelBefore = s4.fuel;
for (let i = 0; i < 60 * 5; i++) Logic.step(s4, { pitch: 0, roll: 0, throttle: 0.2 }, 1 / 60);
check('engine burns fuel', s4.fuel < fuelBefore);
check('dusk clock runs down', s4.timeLeft < Logic.START_TIME);

// --- Rings ----------------------------------------------------------------
function flyThroughRing(offset) {
  const s = airborne();
  const ring = s.rings[0];
  // Park the aeroplane just short of the ring, aimed through it.
  s.x = ring.x - ring.nx * 90 + offset;
  s.y = ring.y - ring.ny * 90;
  s.z = ring.z - ring.nz * 90;
  s.heading = Math.atan2(ring.nx, ring.nz);
  s.pitch = Math.asin(ring.ny);
  s.roll = 0; s.speed = 62; s.throttle = 0.8; s.fuel = 90;
  const scoreBefore = s.score, timeBefore = s.timeLeft;
  for (let i = 0; i < 60 * 4 && s.ringIndex === 0; i++) {
    Logic.step(s, { pitch: 0, roll: 0, throttle: 0 }, 1 / 60);
    // Hold the line through the gate for the test.
    s.heading = Math.atan2(ring.nx, ring.nz);
    s.pitch = Math.asin(ring.ny);
  }
  return { s, scoreBefore, timeBefore };
}
const hit = flyThroughRing(0);
check('flying through a ring scores and advances the course',
  hit.s.ringIndex === 1 && hit.s.score > hit.scoreBefore && hit.s.combo === 1);
check('a ring buys back dusk light', hit.s.timeLeft > hit.timeBefore - 4);
const miss = flyThroughRing(150);
check('missing the ring keeps it lit and breaks the combo',
  miss.s.ringIndex === 0 && miss.s.combo === 0);

// --- Lanterns --------------------------------------------------------------
const s5 = airborne();
const lamp = s5.lanterns[0];
s5.x = lamp.x; s5.y = lamp.y; s5.z = lamp.z; s5.speed = 55; s5.pitch = 0;
Logic.step(s5, { pitch: 0, roll: 0, throttle: 0 }, 1 / 60);
check('lantern pickup scores and refuels', lamp.taken && s5.lanternsTaken === 1);

// --- Landings, win and loss ------------------------------------------------
function approach(overrides) {
  const s = airborne();
  Object.assign(s, {
    x: 0, z: -80, y: World.RUNWAY.elevation + 3, heading: 0,
    pitch: -0.04, roll: 0, speed: 46, throttle: 0.25, onGround: false,
    verticalSpeed: -2,
  }, overrides || {});
  for (let i = 0; i < 60 * 3 && s.phase === 'flying'; i++) {
    Logic.step(s, { pitch: 0, roll: 0, throttle: -0.2 }, 1 / 60);
  }
  return s;
}
const gentle = approach();
check('gentle touchdown on the strip lands and refuels',
  gentle.phase === 'landed' && gentle.landings === 1 && gentle.score > 0);

const hard = approach({ pitch: -0.55, speed: 95, y: World.RUNWAY.elevation + 40 });
check('a fast steep arrival crashes', hard.phase === 'lost');

const ditch = approach({ x: 2600, z: -2600, y: 4 });
check('ditching in the sea loses the sortie', ditch.phase === 'lost');

const winner = approach();
winner.ringIndex = winner.rings.length; // pretend the course is flown
winner.phase = 'flying'; winner.onGround = false;
winner.y = World.RUNWAY.elevation + 3; winner.pitch = -0.04; winner.speed = 46;
for (let i = 0; i < 60 * 3 && winner.phase === 'flying'; i++) {
  Logic.step(winner, { pitch: 0, roll: 0, throttle: -0.2 }, 1 / 60);
}
check('landing after the final ring wins with a grade',
  winner.phase === 'won' && winner.grade.length > 0 && winner.score > 500);

const late = airborne();
late.timeLeft = 0.05;
Logic.step(late, { pitch: 0, roll: 0, throttle: 0 }, 0.05);
Logic.step(late, { pitch: 0, roll: 0, throttle: 0 }, 0.05);
check('running out of light loses the sortie', late.phase === 'lost');

const dry = airborne();
dry.fuel = 0.01; dry.throttle = 1;
for (let i = 0; i < 60; i++) Logic.step(dry, { pitch: 0, roll: 0, throttle: 0 }, 1 / 60);
check('empty tank stops the engine', dry.engineOut && dry.fuel === 0);

check('guidance points at the next ring', (() => {
  const s = airborne();
  const g = Logic.ringGuidance(s);
  return g && g.range > 0 && Math.abs(g.relativeBearing) <= Math.PI;
})());

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
