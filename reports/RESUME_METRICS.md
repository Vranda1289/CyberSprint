# CyberSprint — Verified Resume Metrics

All metrics below are directly backed by executed tests and reports in `reports/`. No numbers are fabricated or extrapolated beyond observed tests.

---

## Verified Metrics Reference

- **Automated Test Suite:** `87 / 87` Vitest tests passed (`100%` pass rate across `9` test files in `2.45s`), plus standalone 2-client `live-verification.js` and 5-client `functional-load-test.js`.
- **Single-Player Engine & Content:** `175` curated typing passages validated (`11` passage tests), deterministic seeded bot simulation (`7` bot tests), and `27` typing-state/mobile-IME unit tests.
- **Multiplayer Architecture:** Server-authoritative Node.js + Express + Socket.IO real-time room system (`2–5` players/room) with synchronized `3-2-1-GO!` countdown, shared passage distribution, server-clamped progress validation, live WPM/rank broadcasting, host migration, and automatic empty-room cleanup.
- **Local Socket.IO Load & Latency (`http://localhost:4000`):**
  - **100 concurrent clients** across **20 simultaneous 5-player rooms**: `100%` connection & room-operation success, `0` unexpected disconnects, `43.61ms` avg (`109.49ms` P95) acknowledgement latency.
  - **50 concurrent clients** across **10 simultaneous rooms**: `100%` success, `309.61ms` avg (`346.52ms` P95) connection latency, `30.55ms` avg (`95.66ms` P95) ack latency, `30.52 MB` peak V8 `heapUsed` returning to `21.71 MB` after cleanup (`0` leaked rooms).
- **Lighthouse (Live Production `https://cybersprint-sigma.vercel.app/`):**
  - **Desktop:** Performance **99**, Accessibility **98** (**100** locally post-fix), Best Practices **100**, SEO **100** (`0.7s` FCP, `0.9s` LCP, `0ms` TBT, `0.004` CLS).
  - **Mobile:** Performance **98**, Accessibility **98** (**100** locally post-fix), Best Practices **100**, SEO **100** (`1.8s` FCP, `2.2s` LCP, `30ms` TBT, `0` CLS).
- **Dependency Security:** `0` vulnerabilities (`npm audit` and `npm --prefix server audit --omit=dev` after patch-level remediation of `engine.io`, `ws`, and `socket.io-adapter`).

---

## Resume-Ready Bullet Points

- Built **CyberSprint**, a full-stack real-time multiplayer typing racing game using **React 18, Vite, Node.js, Express, and Socket.IO**, featuring both a deterministic **6-lane AI racing mode** and **2–5 player private rooms** with synchronized countdowns, shared passages, and live leaderboards.
- Engineered an **authoritative in-memory Socket.IO room & race engine** with server-side progress clamping, host authority migration, countdown abort handling, and automatic empty-room cleanup, verified by **87/87 automated tests (100% pass rate)** across 9 test suites.
- Load-tested the multiplayer WebSocket backend locally up to **100 concurrent clients across 20 simultaneous rooms** with **100% connection success**, **0 unexpected drops**, **30.55 ms average / 95.66 ms P95 ack latency at 50 clients**, and **43.61 ms average / 109.49 ms P95 ack latency at 100 clients**.
- Audited and optimized production web performance and accessibility, achieving **Lighthouse scores of 99 Performance / 100 Best Practices / 100 SEO on Desktop** (`0.7 s` FCP, `0.9 s` LCP, `0 ms` TBT) and **98 Performance / 100 Best Practices / 100 SEO on Mobile** (`0` CLS), while resolving WCAG heading-order and label-in-name issues to reach **100/100 Accessibility** locally and **0 npm security vulnerabilities**.
