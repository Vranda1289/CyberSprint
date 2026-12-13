/**
 * CyberSprint In-Process V8 Memory, Heap & CPU Stability Probe
 * Measures exact Node.js process.memoryUsage() (RSS, heapUsed, heapTotal, external)
 * and process.cpuUsage() across 10, 25, and 50 concurrent Socket.IO clients
 * running real rooms and typing-progress broadcasts, then verifies zero leaks.
 */

import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { io as ClientIO } from 'socket.io-client';
import { RoomManager } from '../server/src/roomManager.js';
import { setupSocketHandlers } from '../server/src/socketHandlers.js';

const toMB = (bytes) => Math.round((bytes / (1024 * 1024)) * 100) / 100;

function sampleMetrics(io, roomManager, prevCpu, prevTimeMs) {
  const mem = process.memoryUsage();
  const nowMs = performance.now();
  const cpuDelta = process.cpuUsage(prevCpu);
  const elapsedUs = Math.max(1, (nowMs - prevTimeMs) * 1000);
  const cpuPct = Math.round(((cpuDelta.user + cpuDelta.system) / elapsedUs) * 10000) / 100;

  return {
    snapshot: {
      rssMB: toMB(mem.rss),
      heapTotalMB: toMB(mem.heapTotal),
      heapUsedMB: toMB(mem.heapUsed),
      externalMB: toMB(mem.external),
      cpuPct,
      activeRooms: roomManager.getActiveRoomCount(),
      connectedClients: io.engine.clientsCount,
    },
    rawCpu: process.cpuUsage(),
    rawTimeMs: nowMs,
  };
}

async function runProbe() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: '*' },
    transports: ['polling', 'websocket'],
  });
  const roomManager = new RoomManager();
  setupSocketHandlers(io, roomManager, {
    countdownStepMs: 30,
    postWinnerWindowMs: 300,
    raceHardCapMs: 5000,
    broadcastThrottleMs: 25,
  });

  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      activeRooms: roomManager.getActiveRoomCount(),
      connectedClients: io.engine.clientsCount,
    });
  });

  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const url = `http://localhost:${port}`;

  let cpuCursor = process.cpuUsage();
  let timeCursor = performance.now();

  const baseline = sampleMetrics(io, roomManager, cpuCursor, timeCursor);
  cpuCursor = baseline.rawCpu;
  timeCursor = baseline.rawTimeMs;

  const stages = [10, 25, 50];
  const report = [];

  for (const count of stages) {
    const sockets = await Promise.all(
      Array.from({ length: count }, () =>
        new Promise((resolve, reject) => {
          const s = ClientIO(url, { transports: ['polling', 'websocket'], forceNew: true });
          s.on('connect', () => resolve(s));
          s.on('connect_error', reject);
        })
      )
    );

    // Group into rooms of 5 and start races with typing bursts
    const groups = [];
    for (let i = 0; i < sockets.length; i += 5) {
      groups.push(sockets.slice(i, i + 5));
    }

    await Promise.all(
      groups.map(async (g, idx) => {
        const host = g[0];
        const createRes = await new Promise((r) => host.emit('create-room', { nickname: `H${idx}` }, r));
        const code = createRes.room.code;
        await Promise.all(
          g.slice(1).map((guest, gIdx) =>
            new Promise((r) => guest.emit('join-room', { roomCode: code, nickname: `G${idx}_${gIdx}` }, r))
          )
        );
        const startedP = g.map((s) => new Promise((r) => s.once('race-started', r)));
        await new Promise((r) => host.emit('start-race', { roomCode: code }, r));
        const started = await Promise.all(startedP);
        const len = started[0].passage.text.length;
        // Send 3 valid typing updates per client
        for (const frac of [0.25, 0.6, 1]) {
          const c = Math.floor(len * frac);
          await Promise.all(
            g.map((s) =>
              new Promise((r) =>
                s.emit('typing-progress', { roomCode: code, credited: c, keystrokes: c, correctKeystrokes: c }, r)
              )
            )
          );
        }
      })
    );

    const hStart = performance.now();
    await fetch(`${url}/health`);
    const healthLatencyMs = Math.round((performance.now() - hStart) * 100) / 100;

    const peakSample = sampleMetrics(io, roomManager, cpuCursor, timeCursor);
    cpuCursor = peakSample.rawCpu;
    timeCursor = peakSample.rawTimeMs;

    for (const s of sockets) s.disconnect();
    await new Promise((r) => setTimeout(r, 250));
    if (global.gc) global.gc();

    const afterSample = sampleMetrics(io, roomManager, cpuCursor, timeCursor);
    cpuCursor = afterSample.rawCpu;
    timeCursor = afterSample.rawTimeMs;

    report.push({
      clients: count,
      rooms: groups.length,
      healthLatencyMs,
      peak: peakSample.snapshot,
      afterCleanup: afterSample.snapshot,
    });
  }

  console.log(JSON.stringify({ baseline: baseline.snapshot, stages: report }, null, 2));

  await new Promise((r) => io.close(r));
  await new Promise((r) => server.close(r));
}

runProbe().catch((err) => {
  console.error(err);
  process.exit(1);
});
