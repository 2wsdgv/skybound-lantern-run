// Skybound: Lantern Run — flight model and mission rules.
// Pure logic, no DOM: the browser drives it from main.js, the Node tests
// drive it directly. Classic script in the browser (window.SkyLogic),
// CommonJS under Node, so file:// play needs no module loader.
(function (global) {
  'use strict';

  const World = global.SkyWorld
    || (typeof require !== 'undefined' ? require('./world.js') : null);

  const STALL_SPEED = 27;      // m/s; below this the wing lets go
  const MAX_SPEED = 104;       // m/s, airframe starts to complain
  const START_TIME = 300;      // seconds of dusk light for the sortie
  const RING_TIME_BONUS = 9;   // seconds of light each ring buys back

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function newGame(seed) {
    const rings = World.buildCourse();
    return {
      phase: 'title',           // title | flying | landed | won | lost
      seed: seed || 1,
      time: 0,                  // seconds since take-off
      timeLeft: START_TIME,
      // Aircraft state. Heading 0 = north (+z), pitch + = nose up,
      // roll + = banked right. Speed is true airspeed in m/s.
      x: 0, y: World.RUNWAY.elevation + 2, z: -420,
      heading: 0, pitch: 0, roll: 0,
      speed: 0, throttle: 0, verticalSpeed: 0,
      fuel: 100, hull: 100, score: 0,
      rings, ringIndex: 0, ringsFlown: 0,
      lanterns: World.buildLanterns(rings), lanternsTaken: 0,
      combo: 0, bestCombo: 0, centreHits: 0,
      stalled: false, engineOut: false, onGround: true,
      wind: 0, gustPhase: (seed || 1) * 1.7,
      landings: 0, bestLanding: null, distance: 0,
      message: '', messageTime: 0,
      events: [],               // drained by main.js for sound + toasts
      endReason: '', grade: '',
      prevRingSide: null,
    };
  }

  function emit(state, type, text, points) {
    state.events.push({ type, text: text || '', points: points || 0 });
    if (text) { state.message = text; state.messageTime = 3.2; }
  }

  function startSortie(state) {
    const fresh = newGame(state.seed);
    Object.assign(state, fresh);
    state.phase = 'flying';
    state.throttle = 0.85;
    emit(state, 'start', 'Rolling! Climb out and chase the gold ring.');
    return state;
  }

  // Where the nose points, as a unit vector.
  function forwardVector(state) {
    const cp = Math.cos(state.pitch);
    return {
      x: Math.sin(state.heading) * cp,
      y: Math.sin(state.pitch),
      z: Math.cos(state.heading) * cp,
    };
  }

  function groundBelow(state) {
    return World.terrainHeight(state.x, state.z);
  }

  function altitudeAgl(state) {
    return state.y - groundBelow(state);
  }

  // Bearing (radians, 0 = north) and range to the next ring.
  function ringGuidance(state) {
    const ring = state.rings[state.ringIndex];
    if (!ring) return null;
    const dx = ring.x - state.x, dy = ring.y - state.y, dz = ring.z - state.z;
    return {
      ring,
      bearing: Math.atan2(dx, dz),
      range: Math.hypot(dx, dy, dz),
      relativeBearing: wrapAngle(Math.atan2(dx, dz) - state.heading),
      heightDelta: dy,
    };
  }

  function gradeFor(state) {
    const s = state.score;
    if (s >= 11500) return 'S — Lantern Legend';
    if (s >= 9500) return 'A — Dusk Ace';
    if (s >= 7500) return 'B — Harbour Pilot';
    if (s >= 5500) return 'C — Steady Hand';
    return 'D — Home Safe';
  }

  function finishWin(state) {
    state.phase = 'won';
    const timeBonus = Math.round(state.timeLeft) * 10;
    const hullBonus = Math.round(state.hull) * 8;
    const fuelBonus = Math.round(state.fuel) * 4;
    state.score += timeBonus + hullBonus + fuelBonus;
    state.endReason = 'All twelve rings flown and home before dark.';
    state.grade = gradeFor(state);
    emit(state, 'win', 'Touchdown! The lanterns are lit.');
  }

  function finishLoss(state, reason) {
    if (state.phase === 'lost' || state.phase === 'won') return;
    state.phase = 'lost';
    state.endReason = reason;
    state.grade = gradeFor(state);
    emit(state, 'crash', reason);
  }

  // Touchdown judgement: gentle on the strip is a landing, anything
  // else bends the aeroplane. Returns 'landed' | 'bounced' | 'crashed'.
  function judgeTouchdown(state) {
    const onStrip = World.isOnRunway(state.x, state.z, 6);
    const sink = -state.verticalSpeed;
    const wingsLevel = Math.abs(state.roll) < 0.32;
    const aligned = Math.abs(wrapAngle(state.heading)) < 0.45
                 || Math.abs(wrapAngle(state.heading - Math.PI)) < 0.45;
    if (!onStrip) {
      const inSea = groundBelow(state) < 1;
      finishLoss(state, inSea
        ? 'You ditched in the harbour. The lanterns went out.'
        : 'You put her down in the rough and broke the gear.');
      return 'crashed';
    }
    if (sink > 13 || !wingsLevel || state.speed > 82) {
      finishLoss(state, 'Too hard, too fast — the airframe gave up.');
      return 'crashed';
    }
    if (sink > 6.5 || !aligned) {
      state.hull -= 24;
      state.y = groundBelow(state) + 7;
      state.pitch = Math.max(state.pitch, 0.06);
      state.verticalSpeed = 2.5;
      emit(state, 'bounce', 'Bounced! Hull ' + Math.max(0, Math.round(state.hull)) + '%. Go around or settle her.');
      if (state.hull <= 0) finishLoss(state, 'One bounce too many.');
      return 'bounced';
    }
    // A proper landing.
    state.onGround = true;
    state.y = World.RUNWAY.elevation + 2;
    state.pitch = 0; state.roll = 0; state.verticalSpeed = 0;
    state.landings += 1;
    const smoothness = clamp(1 - sink / 6.5, 0, 1);
    const centreline = clamp(1 - Math.abs(state.x) / (World.RUNWAY.width / 2), 0, 1);
    const points = Math.round(150 + smoothness * 350 + centreline * 200);
    state.score += points;
    if (!state.bestLanding || points > state.bestLanding) state.bestLanding = points;
    if (state.ringIndex >= state.rings.length) {
      finishWin(state);
    } else {
      state.phase = 'landed';
      emit(state, 'landed',
        'Down safe (+' + points + '). Refuelling — throttle up to fly on.', points);
    }
    return 'landed';
  }

  function checkRing(state, prevX, prevY, prevZ) {
    const ring = state.rings[state.ringIndex];
    if (!ring) return;
    const side = (px, py, pz) =>
      (px - ring.x) * ring.nx + (py - ring.y) * ring.ny + (pz - ring.z) * ring.nz;
    const before = side(prevX, prevY, prevZ);
    const after = side(state.x, state.y, state.z);
    if (before === 0 || Math.sign(before) === Math.sign(after)) return;
    // Interpolate the crossing point and measure off-centre distance.
    const t = before / (before - after);
    const cx = prevX + (state.x - prevX) * t;
    const cy = prevY + (state.y - prevY) * t;
    const cz = prevZ + (state.z - prevZ) * t;
    const off = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
    if (off <= ring.radius) {
      const centred = 1 - off / ring.radius;
      state.combo += 1;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      if (centred > 0.72) state.centreHits += 1;
      const points = Math.round((450 + centred * 550) * (1 + (state.combo - 1) * 0.12));
      state.score += points;
      state.ringIndex += 1;
      state.ringsFlown += 1;
      state.timeLeft += RING_TIME_BONUS;
      state.fuel = clamp(state.fuel + 3, 0, 100);
      const label = centred > 0.72 ? 'Dead centre!' : centred > 0.4 ? 'Through!' : 'Clipped the edge — through!';
      const next = state.ringIndex >= state.rings.length
        ? ' Course complete — bring her home to the runway.'
        : ' Ring ' + (state.ringIndex + 1) + ' of ' + state.rings.length + ' is lit.';
      emit(state, 'ring', label + ' +' + points + '.' + next, points);
    } else if (off <= ring.radius * 2.6) {
      state.combo = 0;
      emit(state, 'miss', 'Missed the ring — circle back, it is still lit.');
    }
  }

  function checkLanterns(state) {
    for (const lamp of state.lanterns) {
      if (lamp.taken) continue;
      const d = Math.hypot(lamp.x - state.x, lamp.y - state.y, lamp.z - state.z);
      if (d < 34) {
        lamp.taken = true;
        state.lanternsTaken += 1;
        state.score += 150;
        state.fuel = clamp(state.fuel + 5, 0, 100);
        emit(state, 'lantern', 'Lantern gathered +150, fuel topped up.', 150);
      }
    }
  }

  // One simulation step. input: {pitch, roll, throttle} each -1..1
  // (pitch +1 = pull up, roll +1 = bank right, throttle = rate of change),
  // plus optional boost boolean. dt in seconds.
  function step(state, input, dt) {
    if (state.phase !== 'flying' && state.phase !== 'landed') return state;
    dt = clamp(dt, 0, 0.05);
    state.time += dt;
    if (state.messageTime > 0) state.messageTime -= dt;

    const prevX = state.x, prevY = state.y, prevZ = state.z;

    // Throttle and engine.
    state.throttle = clamp(state.throttle + (input.throttle || 0) * dt * 0.55, 0, 1);
    if (state.fuel > 0) {
      state.fuel = Math.max(0, state.fuel - dt * (0.55 + state.throttle * 1.5));
      if (state.fuel === 0 && !state.engineOut) {
        state.engineOut = true;
        emit(state, 'fuel', 'Tank dry — glide her home, pilot.');
      }
    }
    const thrust = state.engineOut ? 0 : state.throttle;

    // Airspeed: engine pulls toward a throttle speed, gravity trades
    // height for speed in a dive and bleeds it in a climb.
    const targetSpeed = 16 + thrust * 74 + (input.boost && !state.engineOut ? 12 : 0);
    const gravityTrade = -Math.sin(state.pitch) * 21;
    state.speed += ((targetSpeed - state.speed) * 0.32 + gravityTrade) * dt;
    state.speed = clamp(state.speed, 0, 128);

    // Controls bite harder with airflow; a stall makes them mushy and
    // drops the nose whether the pilot likes it or not.
    const authority = clamp(state.speed / 46, 0.25, 1.15);
    state.stalled = !state.onGround && state.speed < STALL_SPEED;
    const pitchInput = clamp(input.pitch || 0, -1, 1);
    const rollInput = clamp(input.roll || 0, -1, 1);
    if (state.onGround) {
      state.pitch += pitchInput * dt * 0.5 * authority;
      state.pitch = clamp(state.pitch, -0.05, 0.32);
      state.roll *= Math.max(0, 1 - dt * 6);
      // Rudder steering while rolling.
      state.heading += rollInput * dt * clamp(state.speed / 22, 0, 1) * 0.55;
    } else {
      state.pitch += pitchInput * dt * 0.85 * authority;
      if (state.stalled) state.pitch -= dt * 0.55;
      state.pitch += (0 - state.pitch) * dt * 0.12; // gentle stability
      state.pitch = clamp(state.pitch, -0.95, 0.62);
      state.roll += rollInput * dt * 2.1 * authority;
      state.roll += (0 - state.roll) * dt * 0.55;   // dihedral
      state.roll = clamp(state.roll, -1.25, 1.25);
      // Banked lift turns the aeroplane.
      const turnRate = Math.tan(state.roll) * 9.81 / Math.max(24, state.speed);
      state.heading = wrapAngle(state.heading + clamp(turnRate, -0.85, 0.85) * dt);
    }

    // Move along the nose; a stalled wing also sinks.
    const fwd = forwardVector(state);
    state.verticalSpeed = fwd.y * state.speed - (state.stalled ? 7.5 : 0);
    state.x += fwd.x * state.speed * dt;
    state.z += fwd.z * state.speed * dt;
    state.y += state.verticalSpeed * dt;
    state.distance += state.speed * dt;

    // Dusk wind: a slow veering push the pilot must crab against.
    state.wind = Math.sin(state.time * 0.11 + state.gustPhase) * 4.5
               + Math.sin(state.time * 0.47 + state.gustPhase * 2) * 1.8;
    if (!state.onGround) {
      state.x += state.wind * dt * 0.8;
      state.z += Math.cos(state.time * 0.09 + state.gustPhase) * dt * 2.2;
    }

    // Overspeed shakes the airframe apart.
    if (state.speed > MAX_SPEED) {
      state.hull -= (state.speed - MAX_SPEED) * dt * 0.55;
      if (state.hull <= 0) { finishLoss(state, 'She broke up in the dive.'); return state; }
    }

    const ground = groundBelow(state);
    if (state.onGround) {
      state.y = ground + 2;
      state.verticalSpeed = 0;
      // Lift off once there is flying speed and the nose is up, or the
      // pilot hauls back at rotation speed.
      if (state.speed > 34 && (state.pitch > 0.1 || pitchInput > 0.4)) {
        state.onGround = false;
        state.phase = 'flying';
        state.pitch = Math.max(state.pitch, 0.14);
        emit(state, 'takeoff', 'Airborne! Gold ring is your mark.');
      } else if (!World.isOnRunway(state.x, state.z, 30) && state.speed > 12) {
        finishLoss(state, 'You ran off the strip into the rough.');
        return state;
      }
      // Ground crew: fuel and patches while you sit on the strip.
      if (state.phase === 'landed') {
        state.fuel = clamp(state.fuel + dt * 16, 0, 100);
        state.hull = clamp(state.hull + dt * 9, 0, 100);
        if (state.fuel > 4) state.engineOut = false;
      }
    } else if (state.y <= ground + 2) {
      state.y = ground + 2;
      judgeTouchdown(state);
      if (state.phase === 'lost' || state.phase === 'won') return state;
    }

    if (!state.onGround) {
      checkRing(state, prevX, prevY, prevZ);
      checkLanterns(state);
    }

    // The light is going.
    state.timeLeft -= dt;
    if (state.timeLeft <= 0 && state.phase === 'flying') {
      state.timeLeft = 0;
      finishLoss(state, 'Darkness caught you over the water.');
    }
    return state;
  }

  const api = {
    STALL_SPEED, MAX_SPEED, START_TIME, RING_TIME_BONUS,
    clamp, wrapAngle, newGame, startSortie, step,
    forwardVector, groundBelow, altitudeAgl, ringGuidance, gradeFor,
  };
  global.SkyLogic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
