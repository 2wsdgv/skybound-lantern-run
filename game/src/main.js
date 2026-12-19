// Skybound: Lantern Run — entry point.
// Wires keyboard + mouse to the flight model, runs the frame loop,
// drains game events into sound and particles, and provides the
// deterministic ?shot= states the screenshots are taken from.
(function () {
  'use strict';
  const World = window.SkyWorld;
  const Logic = window.SkyLogic;
  const canvas = document.getElementById('game');
  const status = document.getElementById('status');
  const renderer = window.SkyRender.create(canvas);
  const audio = window.SkyAudio.create();

  const params = new URLSearchParams(window.location.search);
  const seed = parseInt(params.get('seed') || '7', 10) || 7;
  const shot = params.get('shot');

  const state = Logic.newGame(seed);
  let mode = 'chase';           // chase | cockpit | orbit (title)
  let paused = false;
  let viewTime = 0;
  let snapCamera = true;

  const keys = {};
  const mouse = { x: 0, y: 0, active: false, down: false };
  let wheelThrottle = 0;

  function announce(text) { if (status) status.textContent = text; }

  function startGame() {
    audio.ensure();
    Logic.startSortie(state);
    mode = 'chase';
    paused = false;
    snapCamera = true;
    announce('Sortie started. Rolling down runway 36.');
  }

  function handleEvents() {
    for (const ev of state.events.splice(0)) {
      audio.event(ev.type);
      if (ev.text) announce(ev.text);
      if (ev.type === 'ring') {
        const ring = state.rings[state.ringIndex - 1];
        if (ring) renderer.burst(ring.x, ring.y, ring.z, '#ffd34d', 34);
      } else if (ev.type === 'lantern') {
        renderer.burst(state.x, state.y, state.z, '#ffb84d', 18);
      } else if (ev.type === 'crash' || ev.type === 'bounce') {
        renderer.burst(state.x, state.y + 2, state.z, '#c8b8a0', 30);
      } else if (ev.type === 'win') {
        renderer.burst(state.x, state.y + 14, state.z, '#ffd34d', 60);
        renderer.burst(state.x, state.y + 22, state.z, '#ff9d5c', 40);
      }
    }
  }

  function readInput() {
    let pitch = 0, roll = 0, throttle = 0;
    if (keys['arrowup'] || keys['w']) pitch += 0.85;
    if (keys['arrowdown'] || keys['s']) pitch -= 0.85;
    if (keys['arrowleft'] || keys['a']) roll -= 0.9;
    if (keys['arrowright'] || keys['d']) roll += 0.9;
    if (keys['shift']) throttle += 1;
    if (keys['control']) throttle -= 1;
    if (keys['r']) throttle += 1;
    if (keys['f']) throttle -= 1;
    // Mouse as a stick: offset from centre banks and pitches.
    if (mouse.active && (state.phase === 'flying' || state.phase === 'landed')) {
      const dead = 0.06;
      if (Math.abs(mouse.x) > dead) roll += mouse.x * 1.15;
      if (Math.abs(mouse.y) > dead) pitch += -mouse.y * 1.05;
    }
    throttle += wheelThrottle;
    wheelThrottle = 0;
    return {
      pitch: Logic.clamp(pitch, -1, 1),
      roll: Logic.clamp(roll, -1, 1),
      throttle: Logic.clamp(throttle, -1.6, 1.6),
      boost: !!keys[' '],
    };
  }

  // Exhaust puffs and wingtip trails, spawned from the flight state.
  let puffTimer = 0;
  function spawnTrail(dt) {
    if (state.phase !== 'flying' || state.onGround) return;
    puffTimer -= dt;
    if (puffTimer > 0) return;
    puffTimer = 0.05;
    if (state.throttle > 0.25 && !state.engineOut) {
      renderer.burst(state.x, state.y - 1, state.z, 'rgba(240,230,215,0.5)', 1);
    }
    if (Math.abs(state.roll) > 0.55 && state.speed > 52) {
      const side = Math.sign(state.roll);
      const rx = Math.cos(state.heading), rz = -Math.sin(state.heading);
      renderer.burst(state.x + rx * side * 13, state.y, state.z + rz * side * 13,
                     'rgba(255,255,255,0.65)', 2);
    }
  }

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (shot) dt = 1 / 60; // deterministic screenshot states
    viewTime += dt;

    if (state.phase === 'title') mode = 'orbit';
    else if (mode === 'orbit') mode = 'chase';

    if (!paused && !shot) {
      // Sub-step the physics so fast flight cannot tunnel through rings.
      const steps = 3;
      for (let i = 0; i < steps; i++) Logic.step(state, readInput(), dt / steps);
      handleEvents();
      spawnTrail(dt);
    }
    audio.update(state, !paused && (state.phase === 'flying' || state.phase === 'landed'));
    renderer.draw(state, {
      mode, time: viewTime, dt, paused, snap: snapCamera,
    });
    snapCamera = false;
  }

  // ---- input events ---------------------------------------------------------
  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    keys[key] = true;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
    if (key === 'enter' && state.phase === 'title') startGame();
    else if (key === 'enter' && (state.phase === 'won' || state.phase === 'lost')) startGame();
    else if (key === 'c' && state.phase !== 'title') {
      mode = mode === 'cockpit' ? 'chase' : 'cockpit';
      snapCamera = true;
      announce(mode === 'cockpit' ? 'Cockpit view.' : 'Chase view.');
    } else if ((key === 'p' || key === 'escape') && state.phase === 'flying') {
      paused = !paused;
    } else if (key === 'm') {
      announce(audio.toggleMute() ? 'Sound off.' : 'Sound on.');
    } else if (key === 'r' && (state.phase === 'won' || state.phase === 'lost' || paused)) {
      startGame();
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

  canvas.addEventListener('mousemove', (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
    mouse.active = true;
  });
  canvas.addEventListener('mouseleave', () => { mouse.active = false; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    wheelThrottle += e.deltaY < 0 ? 0.55 : -0.55;
  }, { passive: false });
  canvas.addEventListener('mousedown', (e) => {
    audio.ensure();
    mouse.down = true;
    for (const b of renderer.buttons) {
      if (e.clientX >= b.x && e.clientX <= b.x + b.w
          && e.clientY >= b.y && e.clientY <= b.y + b.h) {
        if (b.id === 'start' || b.id === 'restart') startGame();
        else if (b.id === 'resume') paused = false;
        return;
      }
    }
    if (state.phase === 'flying') keys[' '] = true; // hold mouse = boost
  });
  window.addEventListener('mouseup', () => {
    mouse.down = false;
    keys[' '] = false;
  });
  // Touch: drag to steer, tap buttons via the same click path.
  canvas.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    mouse.x = (t.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (t.clientY / window.innerHeight) * 2 - 1;
    mouse.active = true;
    e.preventDefault();
  }, { passive: false });

  // ---- deterministic screenshot states --------------------------------------
  function pose(overrides) {
    Logic.startSortie(state);
    Object.assign(state, {
      onGround: false, throttle: 0.82, fuel: 78, hull: 96,
      score: 0, timeLeft: 252, message: '', messageTime: 0, events: [],
    }, overrides);
    snapCamera = true;
  }
  if (shot === 'cover') {
    // Chase view south of the harbour, gold ring ahead, town and the
    // runway beyond, lanterns strung along the line.
    pose({
      x: 380, y: 295, z: 180, heading: -0.18, pitch: 0.02, roll: 0.22,
      speed: 66, ringIndex: 0, ringsFlown: 0, score: 0, combo: 0,
    });
    viewTime = 14.2;
  } else if (shot === 'cockpit') {
    pose({
      x: -380, y: 575, z: 3120, heading: 0.8, pitch: 0.04, roll: 0.28,
      speed: 71, ringIndex: 5, ringsFlown: 5, score: 5120, combo: 4,
      lanternsTaken: 7, fuel: 64, timeLeft: 214,
    });
    mode = 'cockpit';
    viewTime = 41.7;
  } else if (shot === 'landing') {
    // On final for runway 36, PAPI lit, town to the right.
    pose({
      x: 300, y: 190, z: -1450, heading: -0.05, pitch: -0.06, roll: -0.14,
      speed: 44, throttle: 0.34, ringIndex: 12, ringsFlown: 12,
      score: 10240, lanternsTaken: 17, fuel: 31, timeLeft: 96,
      message: 'Course complete — bring her home to the runway.', messageTime: 3,
    });
    viewTime = 88.4;
  } else if (shot === 'debrief') {
    pose({
      x: 0, y: World.RUNWAY.elevation + 2, z: 120, heading: 0, pitch: 0, roll: 0,
      speed: 0, throttle: 0, onGround: true, ringIndex: 12, ringsFlown: 12,
      score: 12180, lanternsTaken: 19, centreHits: 5, bestCombo: 7,
      landings: 2, bestLanding: 640, distance: 21400, time: 286,
      fuel: 24, hull: 88, timeLeft: 74,
    });
    state.phase = 'won';
    state.endReason = 'All twelve rings flown and home before dark.';
    state.grade = Logic.gradeFor(state);
    viewTime = 120.5;
  } else if (shot === 'title') {
    viewTime = 6.3;
  }
  if (shot && shot !== 'title' && mode !== 'cockpit') mode = 'chase';

  announce('Skybound: Lantern Run. Press Enter or click Take Off.');
  requestAnimationFrame(frame);
})();
