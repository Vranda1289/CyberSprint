# CyberSprint — Socket.IO Load Test Report

- **Testing Date:** 2026-12-13
- **Environment (Local):** Windows, Node.js v22.18.0, Express + Socket.IO Server v4.8.4 (`http://localhost:4000`), `socket.io-client` (`transports: ['polling', 'websocket']`)
- **Test Utilities:** `scripts/load-test.js`, `scripts/stability-probe.js`
- **Scope:** **Locally Verified** (live production server was NOT load-tested)
- **Status:** **PASS** (10, 25, 50, and exploratory 100 concurrent clients all succeeded at 100% with 0 errors and 0 room leaks)

---

## Summary Table of Staged Local Load Tests (`scripts/load-test.js`)

| Stage | Target Clients | Connected | Success % | Rooms (5/room) | Joins OK / Fail | Avg Conn (ms) | P50 Conn (ms) | P95 Conn (ms) | P99 Conn (ms) | Avg Ack (ms) | P95 Ack (ms) | Unexpected Drops | Result |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Stage 1 | 10 | 10 | 100% | 2 / 2 (0 fail) | 8 / 0 | 112.44 | 114.15 | 118.83 | 118.83 | 27.55 | 97.77 | 0 | **PASS** |
| Stage 2 | 25 | 25 | 100% | 5 / 5 (0 fail) | 20 / 0 | 261.49 | 259.93 | 273.81 | 279.28 | 27.09 | 95.25 | 0 | **PASS** |
| Stage 3 | 50 | 50 | 100% | 10 / 10 (0 fail) | 40 / 0 | 309.61 | 307.21 | 346.52 | 346.88 | 30.55 | 95.66 | 0 | **PASS** |
| Stage 4 (Exploratory) | 100 | 100 | 100% | 20 / 20 (0 fail) | 80 / 0 | 679.19 | 701.13 | 748.55 | 749.29 | 43.61 | 109.49 | 0 | **PASS** |

---

## Detailed Stage Breakdown (`http://localhost:4000`, PID `24044`)

### Stage 1: 10 Simultaneous Clients (2 Rooms)
- **Expected Result:** 10/10 connect, 2 rooms created, 8 joins succeed, `/health` reports `activeRooms: 2` at peak and `0` after cleanup.
- **Actual Result:** 10/10 connected (100%), 2/2 rooms created, 8/8 joins ok. `activeRooms`: `0` ➔ `2` ➔ `0`.
- **`/health` Latency:** before `61.90ms`, peak `6.78ms`, after `3.76ms`.
- **Server Process RSS:** `48.80 MB` ➔ `52.19 MB` (peak) ➔ `52.36 MB` (after); CPU `0.875s` ➔ `0.953s`.
- **Stage Duration:** `13,555.77 ms` | **Status:** **PASS**

### Stage 2: 25 Simultaneous Clients (5 Rooms)
- **Expected Result:** 25/25 connect, 5 rooms created, 20 joins succeed, `activeRooms` returns to `0`.
- **Actual Result:** 25/25 connected (100%), 5/5 rooms created, 20/20 joins ok. `activeRooms`: `0` ➔ `5` ➔ `0`.
- **`/health` Latency:** before `5.22ms`, peak `5.74ms`, after `2.57ms`.
- **Server Process RSS:** `52.37 MB` ➔ `53.20 MB` (peak) ➔ `53.20 MB` (after); CPU `0.953s` ➔ `1.266s`.
- **Stage Duration:** `14,386.35 ms` | **Status:** **PASS**

### Stage 3: 50 Simultaneous Clients (10 Rooms)
- **Expected Result:** 50/50 connect, 10 rooms created, 40 joins succeed, `activeRooms` returns to `0`.
- **Actual Result:** 50/50 connected (100%), 10/10 rooms created, 40/40 joins ok. `activeRooms`: `0` ➔ `10` ➔ `0`.
- **`/health` Latency:** before `3.77ms`, peak `3.92ms`, after `5.07ms`.
- **Server Process RSS:** `53.20 MB` ➔ `55.64 MB` (after); CPU `1.281s` ➔ `1.578s`.
- **Stage Duration:** `15,615.19 ms` | **Status:** **PASS**

### Stage 4 (Exploratory): 100 Simultaneous Clients (20 Rooms)
- **Expected Result:** Evaluate behavior at 100 simultaneous connections on localhost without crashing or dropping rooms.
- **Actual Result:** 100/100 connected (100%), 20/20 rooms created, 80/80 joins ok, `0` unexpected drops. `activeRooms`: `0` ➔ `20` ➔ `0`.
- **`/health` Latency:** before `5.85ms`, peak `2.07ms`, after `2.85ms`.
- **Stage Duration:** `16,190.07 ms` | **Status:** **PASS**

---

## In-Process V8 Heap & CPU Stability Probe (`scripts/stability-probe.js`)

| Stage | Clients | Rooms | Health Latency (ms) | Peak RSS (MB) | Peak Heap Total (MB) | Peak Heap Used (MB) | After Cleanup Heap Used (MB) | Peak CPU % | Active Rooms After |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Baseline | 0 | 0 | — | 55.07 | 19.79 | 13.77 | — | 0% | 0 |
| Stage 1 | 10 | 2 | 32.00 | 65.21 | 31.24 | 16.21 | 17.46 | 65.77% | 0 |
| Stage 2 | 25 | 5 | 3.18 | 72.77 | 33.74 | 19.14 | 21.35 | 93.29% | 0 |
| Stage 3 | 50 | 10 | 3.94 | 88.17 | 53.74 | 30.52 | 21.71 | 117.67% | 0 |

---

## Observations & Recommendations
- **Errors:** `0` connection errors, `0` ack timeouts, `0` unexpected disconnects across all 185 total test connections across stages.
- **Observations:** Handshake latency grows linearly under simultaneous burst connections (`112.44ms` avg at 10 ➔ `679.19ms` avg at 100) while Socket.IO ack latency remains low (`27.55ms` ➔ `43.61ms` avg, `109.49ms` P95 at 100 clients).
- **Important Caveat:** These 10–100 client figures reflect **local Node.js loopback capacity** only and must not be claimed as production Render tier capacity.
