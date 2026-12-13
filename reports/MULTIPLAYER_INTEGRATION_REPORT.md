# CyberSprint — Multiplayer Integration Test Report

- **Testing Date:** 2026-12-13
- **Environment:** Windows, Node.js v22.18.0, Local Backend (`http://localhost:4000`), Vitest v4.1.12
- **Suites Executed:** `scripts/functional-load-test.js`, `tests/live-verification.js`, `tests/multiplayer.test.js`, `tests/phase2-race.test.js`, `tests/roomManager.test.js`
- **Status:** **PASS**

---

## Summary Table of Integration Activities

| Activity | Clients | Expected Result | Actual Result | Verification Scope | Status |
| :--- | :---: | :--- | :--- | :--- | :---: |
| Controlled 5-Player Race (`scripts/functional-load-test.js`) | 5 | Create, join 4, `[3,2,1,'GO!']` countdown, shared passage, staggered progress, identical leaderboard, host transfer, room cleanup | Passed in `6016.37 ms`; `14` progress broadcasts/client; `5` `player-finished` events; identical standings; host transferred to `Player2`; `activeRooms: 0` | Local (`localhost:4000`) | **PASS** |
| Phase 1 Live Verification (`tests/live-verification.js`) | 2 | `/health` check, room create, join, real-time lobby update | Passed cleanly (room `FKDLNP`, 2 players synced) | Local (ephemeral server) | **PASS** |
| Phase 1 Lifecycle Suite (`tests/multiplayer.test.js`) | 1–6 | Room creation, 5-max capacity, 6th rejected, duplicate nick rejected, host-only start, host transfer, cleanup | `10 / 10` tests passed (`303 ms`) | Local (Vitest) | **PASS** |
| Phase 2 Synchronized Race (`tests/phase2-race.test.js`) | 2–3 | 3-player race, duplicate start blocked, server clamping, play-again, countdown abort, mid-race host disconnect | `3 / 3` tests passed (`619 ms`) | Local (Vitest) | **PASS** |
| RoomManager Unit Suite (`tests/roomManager.test.js`) | — | Nickname rules, unique colors, case-insensitive dup check, host migration, status transitions | `7 / 7` tests passed (`19 ms`) | Local (Vitest) | **PASS** |
| Live Production Multi-Tab Smoke (`https://cybersprint-sigma.vercel.app/`) | 2 Chrome tabs | Create room, join room, Start Race transitions to shared countdown, track, passage, and unlocked typing | Passed cleanly (`KH8HVP`, `2 / 5`, `laneCount: 2`, `passageLen: 168`, `inputDisabled: false`, 0 console/network errors) | Production (2 tabs, 1 machine) | **PASS** |

---

## Detailed Functional Race Trace (`scripts/functional-load-test.js`)
1. `/health` before: `{"status":"ok","uptime":93,"activeRooms":0}`.
2. 5 clients connected (`15.08ms` – `44.59ms`).
3. Host created room `EXTH7N` (`ack=2.24ms`), 4 guests joined (`activeRooms: 1`).
4. Host emitted `start-race` (`ack=4.77ms`); all 5 clients received `[3, 2, 1, 'GO!']` and identical 166-char passage.
5. Staggered typing updates produced `14` `race-progress` broadcasts/client, `5` `player-finished` events, and identical ranked leaderboard (`#1 FuncGuest1`, `#2 FuncHost`, `#3 FuncGuest2`, `#4 FuncGuest3`, `#5 FuncGuest4`).
6. Host disconnected ➔ `Player2` received `host-changed`. Remaining clients disconnected ➔ `/health` reported `activeRooms: 0`.
