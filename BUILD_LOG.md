# Build log — Skybound: Lantern Run

Human-readable build record. This is NOT a session transcript and must not
be submitted as one; the transcript bundle is made with the kit CLI.

- 2026-12-20 ~01:50 Asia/Shanghai: read the bounty page ("Make the best
  flight game", best-flight-game-20261219-1200, $100 / 50 places / min $1,
  deadline 2026-12-20 20:00 Asia/Shanghai) and the previous card-game
  entry's SUBMISSION.md / BUILD_LOG.md for kit structure and lessons
  (classic scripts for file://, README live badges, transcript bundle).
- Downloaded the official kit, verified every file's sha256 against
  kit.json (all match; vendor/makefun-game.ts dc671875…6129), grepped the
  vendor library — no network or subprocess calls. Read RULES.txt:
  chase/cockpit view over recognisable terrain, aircraft in frame with
  instruments lit, runway or target ring ahead, altitude/speed/heading
  HUD; 3–4 screenshots ≤256 KiB; ≥30% authored lines; README badges and
  GitHub About (website on make.fun, topic `makefun`) required.
- Wrote the game from scratch in this session, split by job:
  `game/src/world.js` (island heightfield, runway shelf, 12-ring course,
  lanterns, seeded scenery), `logic.js` (flight model: take-off, banked
  turns, stall, fuel/hull/dusk clocks, ring detection, touchdown
  judgement, win/lose grades), `render.js` (software 3D on 2D canvas:
  painter-sorted terrain, chase plane, cockpit gauges, HUD with compass
  tape, speed/altitude tapes and minimap), `audio.js` (synthesised
  engine/wind/chimes), `main.js` (keyboard + mouse stick, wheel throttle,
  camera toggle, pause, deterministic `?shot=` states).
- Tests first for the rules that matter: `node tests/logic.test.mjs`
  → 24 passed (terrain/course sanity, take-off, turn, stall, ring
  hit/miss, lantern, gentle/hard/ditched landings, win/loss).
- Screenshots rendered headlessly (Playwright Chromium, installed free
  via npm; the system Chrome refused headless use) at 1280×800 from the
  game's own `?shot=` states: cover (chase view, gold ring + coast),
  cockpit (lit gauges, crater ring ahead), landing (final for runway 36,
  town and approach lights), debrief (win grade + stats). Each JPEG
  80–123 KiB, under the 256 KiB cap. Iterated three rounds on ring
  orientation (bisector normals), terrain colours, HUD overlaps and
  camera poses so the runway/ring actually read in frame.
- Smoke test in the same browser: title → Enter → take-off roll →
  climb → cockpit toggle → mouse turn → pause, zero page errors.
- README with the competition's three live make.fun badges for
  2wsdgv/skybound-lantern-run, MIT LICENSE, shots.json, .gitignore
  (out/, transcripts.tar.gz). main.ts header rewritten for this game;
  vendor/makefun-game.ts byte-identical to the kit.
- GitHub: the connected GitHub integration cannot create repositories
  (403 "Resource not accessible by integration", confirmed live), so the
  public repo `skybound-lantern-run` still needs creating by the account
  owner; the local repo is committed and ready to push/sync.
- Transcript bundle dry-run finds the Muse app sessions and the run
  record prompt; a real bundle still needs --mcp, --provider, --effort
  and --muse-usage rows, which the coordinating (top-level) agent must
  attach after all subagents finish. Nothing was submitted, signed,
  registered or paid by the build agent.
