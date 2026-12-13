# CyberSprint — Negative & Edge-Case Test Report

- **Testing Date:** 2026-12-13
- **Environment:** Windows, Node.js v22.18.0, Vitest v4.1.12 (`tests/edge-cases.test.js`, `tests/multiplayer.test.js`, `tests/phase2-race.test.js`)
- **Status:** **PASS** (All 18 required scenarios tested; 0 server crashes, 0 room leaks)

---

## Phase 4 — Complete 18-Scenario Coverage Matrix

| # | Scenario | Clients | Expected Result | Actual Result | Status |
| :---: | :--- | :---: | :--- | :--- | :---: |
| 1 | Room creation | 1 | Unique 6-char code, host assigned | Verified (`multiplayer.test.js`, `roomManager.test.js`) | **PASS** |
| 2 | Joining an existing room | 2 | Guest joins, `room-updated` broadcast | Verified (`multiplayer.test.js`) | **PASS** |
| 3 | Maximum five-player capacity | 5 | 5 players join cleanly with unique colors | Verified (`multiplayer.test.js`, `roomManager.test.js`) | **PASS** |
| 4 | Sixth player rejection | 6 | 6th player rejected (`Room is full`) | Rejected cleanly (`edge-cases.test.js`, `multiplayer.test.js`) | **PASS** |
| 5 | Shared countdown synchronization | 3 | All clients receive `[3, 2, 1, 'GO!']` | Verified (`phase2-race.test.js`, `functional-load-test.js`) | **PASS** |
| 6 | Shared passage consistency | 3 | Identical passage object across all clients | Verified (`phase2-race.test.js`) | **PASS** |
| 7 | Real-time typing progress | 3–5 | Progress broadcasts update all clients | Verified (`phase2-race.test.js`, `functional-load-test.js`) | **PASS** |
| 8 | Player finishing events | 5 | `player-finished` emitted per finisher | Verified (`functional-load-test.js`) | **PASS** |
| 9 | Consistent leaderboard | 3–5 | Byte-identical ranked standings everywhere | Verified (`phase2-race.test.js`, `functional-load-test.js`) | **PASS** |
| 10 | Disconnect handling | 2–3 | Lobby, countdown, and mid-race disconnects handled | Verified (`edge-cases.test.js`, `phase2-race.test.js`) | **PASS** |
| 11 | Host transfer | 3 | Next connected player promoted (`host-changed`) | Verified in lobby and mid-race | **PASS** |
| 12 | Play Again | 3 | Host-only reset to `waiting`, non-host blocked | Verified (`phase2-race.test.js`, `edge-cases.test.js`) | **PASS** |
| 13 | Room cleanup | 1–5 | Room & timers cleared when empty | Verified (`edge-cases.test.js`, `load-test.js`) | **PASS** |
| 14 | Invalid room code | 1 | Non-string, empty, and nonexistent codes rejected | Rejected cleanly (`edge-cases.test.js`) | **PASS** |
| 15 | Duplicate or invalid player actions | 1–3 | Invalid/long/empty/dup nicknames, solo/guest start, guest play-again, pre-race/NaN/spoofed progress rejected | All rejected safely (`edge-cases.test.js`) | **PASS** |
| 16 | Repeated connection/disconnection | 2 | 5 consecutive join/disconnect cycles leave room clean | Passed cleanly (`edge-cases.test.js`) | **PASS** |
| 17 | Empty-room cleanup | 1 | Last player disconnect deletes room (`null`) | Verified (`edge-cases.test.js`) | **PASS** |
| 18 | Reconnection behavior | 2 | Transport `connectionStateRecovery` vs room membership | Transport recovery succeeds (`recovered: true`, same `socket.id`), **while `RoomManager` removes player immediately on `disconnect`** (documented known limitation) | **PASS (With Limitation)** |

---

## Observations & Known Limitation
- **`tests/edge-cases.test.js` Execution:** `8 / 8` test blocks passed in `792 ms`.
- **Reconnection Limitation Found:** Socket.IO's `connectionStateRecovery` (`server/src/server.js`) preserves the socket ID across brief transport drops, but `socketHandlers.js` calls `handleLeave()` immediately inside `socket.on('disconnect')`, which deletes the player from `RoomManager`. Thus, transient drops require rejoining the room after reconnect.
