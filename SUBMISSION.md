# Submission dossier — make.fun "Make the best flight game"

Bounty: https://make.fun/bounty/best-flight-game-20261219-1200
Deadline: 2026-12-20 12:00 UTC (20:00 Asia/Shanghai). Free entry, $100
pool, 50 paid places (1st $20 … 15th–50th $1). Nothing has been
submitted, signed or paid by the build agent.

## Ready in this directory

- `game/index.html` + `game/src/{world,logic,render,audio,main}.js` —
  Skybound: Lantern Run, a complete original flight game. Offline,
  keyboard + mouse, no network requests, runs from `file://` (classic
  scripts). Title screen with live orbit background, chase + cockpit
  cameras, 12-ring course, lantern pickups, fuel/hull/dusk management,
  runway landings with refuel/repair, win/lose debrief with grades.
- `screenshots/1-cover.jpg` … `4-debrief.jpg` — real renders of the
  game's own code at 1280×800, 80–123 KiB each (cap 256 KiB).
  Reproducible via the `?shot=` states in shots.json.
- `main.ts` — kit entry point with an authored header for this game;
  `vendor/makefun-game.ts` copied unchanged, sha256
  dc67187521b24025ff952f8c231485a6eb92d6d71d29edd2a08154ffb4376129,
  verified against kit.json (whole kit re-verified after a re-download).
  `MAKEFUN_OUTPUT_DIR=out node main.ts` builds `out/dossier.json`.
- `README.md` with the three live make.fun badges for
  2wsdgv/skybound-lantern-run, `LICENSE` (MIT), `tests/logic.test.mjs`
  (24 passing), `BUILD_LOG.md`, `.gitignore` covering `out/` and
  `transcripts.tar.gz`.

## Still needed before an entry can be submitted

1. **Public GitHub repository `skybound-lantern-run`** under 2wsdgv,
   created after the competition opened (2026-12-19T12:00Z). The
   connected GitHub integration returns 403 on create_repository, so
   the owner (or coordinator with another route) must create the empty
   public repo, then push/sync this directory (including screenshots/,
   excluding transcripts.tar.gz and out/). Set GitHub About: website on
   make.fun + topic `makefun` (repo_about check).
2. **Transcript bundle** — `bundle --repo . --dry-run` finds the Muse
   app sessions (top-level + subagents) and the run-record prompt.
   The real bundle needs `--mcp github=https://api.githubcopilot.com/mcp/`,
   `--provider meta`, `--effort default`, and `--muse-usage` rows for
   every agent id, attached by the top-level agent after subagents
   finish (usage rows are written at turn end). Do not fabricate.
3. **Final check + submit** — run the kit `check` with transcripts,
   fix refusals, then submit repo URL + commit SHA with the account's
   signing flow (wallet already linked to make.fun per the owner;
   signing/approval is the coordinator's step, not the builder's).
   Max 10 submissions/day, 20 total; last submission counts unless an
   earlier finished entry is picked as final.

## Local verification

- Kit audited before running: all kit.json sha256s match; vendor has
  no fetch/network/subprocess. Only `bundle --dry-run` and offline
  `check` were run against the kit CLI; nothing submitted or sent.
- `node tests/logic.test.mjs`: 24 passed, 0 failed.
- Headless Chromium smoke test: title → take-off → climb → cockpit →
  mouse turn → pause, zero page errors.
- Offline `check` with a locally bundled transcripts.tar.gz (567,030
  bytes, `--provider meta --effort default --mcp
  github=https://api.githubcopilot.com/mcp/`): **16 pass, 1 fail,
  7 skip, 5 checked at submission**. The one failure is
  `thinking_priced` (0 usage rows attached — rows are written when
  each agent's turn ends, so the top-level agent must attach
  `--muse-usage` rows for all agent ids and re-bundle before
  submitting; that also refreshes this build session's tail).
  `thinking_reproduces` passes at 99.3% authored (2244/2259 lines),
  `repo_readme` passes with the three live badges once origin points
  at github.com/2wsdgv/skybound-lantern-run, dossier builds at
  652,345 bytes (cap 1,572,864). transcripts.tar.gz is gitignored;
  never push it.
