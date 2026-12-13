/**
 * CyberSprint Socket.IO Load-Testing Utility
 *
 * Tests staged concurrent client connections (default: 10, 25, 50) against a
 * local CyberSprint Socket.IO server, creating 5-player rooms (1 host + up to 4 guests),
 * measuring connection & acknowledgement latencies (Avg, P50, P95, P99),
 * monitoring /health & OS process memory/CPU, and verifying clean teardown.
 *
 * Usage:
 *   node scripts/load-test.js
 *   node scripts/load-test.js --url http://localhost:4000 --stages 10,25,50
 */

import { io as ClientIO } from 'socket.io-client';
import { execSync } from 'node:child_process';

const DEFAULT_URL = 'http://localhost:4000';
const DEFAULT_STAGES = [10, 25, 50];
const MAX_ROOM_SIZE = 5;
const CONNECT_TIMEOUT_MS = 10000;
const ACK_TIMEOUT_MS = 10000;

function parseArgs(argv) {
  const args = {
    url: process.env.LOAD_TEST_URL || DEFAULT_URL,
    stages: DEFAULT_STAGES,
    allowRemote: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--url' && argv[i + 1]) {
      args.url = argv[++i];
    } else if (arg === '--stages' && argv[i + 1]) {
      args.stages = argv[++i]
        .split(',')
        .map((n) => parseInt(n.trim(), 10))
        .filter((n) => Number.isFinite(n) && n > 0);
    } else if (arg === '--allow-remote') {
      args.allowRemote = true;
    }
  }

  return args;
}

function assertSafeTarget(targetUrl, allowRemote) {
  const parsed = new URL(targetUrl);
  const isLocal =
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '0.0.0.0';
  if (!isLocal && !allowRemote) {
    throw new Error(
      `Refusing to run load test against non-local target "${targetUrl}" without --allow-remote.`
    );
  }
}

function percentile(sortedValues, p) {
  if (!sortedValues.length) return 0;
  const idx = Math.ceil((p / 100) * sortedValues.length) - 1;
  const clamped = Math.max(0, Math.min(sortedValues.length - 1, idx));
  return Math.round(sortedValues[clamped] * 100) / 100;
}

function summarizeLatencies(values) {
  if (!values.length) {
    return { count: 0, min: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    min: Math.round(sorted[0] * 100) / 100,
    avg: Math.round((sum / sorted.length) * 100) / 100,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: Math.round(sorted[sorted.length - 1] * 100) / 100,
  };
}

async function fetchHealth(baseUrl) {
  const start = performance.now();
  const res = await fetch(`${baseUrl}/health`);
  const latencyMs = Math.round((performance.now() - start) * 100) / 100;
  if (!res.ok) {
    throw new Error(`/health returned HTTP ${res.status}`);
  }
  const data = await res.json();
  return { ...data, latencyMs };
}

function sampleLocalServerProcess(port) {
  if (process.platform !== 'win32') return null;
  try {
    const cmd = `powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { $p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue; if ($p) { @{ pid=$p.Id; rssMB=[math]::Round($p.WorkingSet64/1MB,2); privateMB=[math]::Round($p.PrivateMemorySize64/1MB,2); cpuSec=[math]::Round($p.CPU,3) } | ConvertTo-Json -Compress } }"`;
    const out = execSync(cmd, { encoding: 'utf8', timeout: 5000 }).trim();
    return out ? JSON.parse(out) : null;
  } catch {
    return null;
  }
}

function connectSingleClient(url, index, unexpectedDisconnects, errors) {
  return new Promise((resolve) => {
    const start = performance.now();
    let settled = false;

    const socket = ClientIO(url, {
      transports: ['polling', 'websocket'],
      forceNew: true,
      reconnection: false,
      timeout: CONNECT_TIMEOUT_MS,
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      errors.push(`Client #${index} connect timeout after ${CONNECT_TIMEOUT_MS}ms`);
      socket.close();
      resolve({ ok: false, socket: null, latencyMs: null });
    }, CONNECT_TIMEOUT_MS + 500);

    socket.on('connect', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const latencyMs = performance.now() - start;
      socket.__intentionalDisconnect = false;
      socket.on('disconnect', (reason) => {
        if (!socket.__intentionalDisconnect) {
          unexpectedDisconnects.push({ clientIndex: index, socketId: socket.id, reason });
        }
      });
      resolve({ ok: true, socket, latencyMs });
    });

    socket.on('connect_error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      errors.push(`Client #${index} connect_error: ${err?.message || err}`);
      socket.close();
      resolve({ ok: false, socket: null, latencyMs: null });
    });
  });
}

function emitWithAck(socket, event, payload) {
  return new Promise((resolve) => {
    const start = performance.now();
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({
        ok: false,
        latencyMs: ACK_TIMEOUT_MS,
        error: `${event} acknowledgement timeout after ${ACK_TIMEOUT_MS}ms`,
      });
    }, ACK_TIMEOUT_MS);

    socket.emit(event, payload, (response) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const latencyMs = performance.now() - start;
      if (response && response.success) {
        resolve({ ok: true, latencyMs, response });
      } else {
        resolve({
          ok: false,
          latencyMs,
          error: response?.error || `${event} returned failure`,
        });
      }
    });
  });
}

async function runStage(baseUrl, targetClients) {
  const stageStart = performance.now();
  const parsedUrl = new URL(baseUrl);
  const port = parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80);

  const errors = [];
  const unexpectedDisconnects = [];
  const connectLatencies = [];
  const ackLatencies = [];
  const sockets = [];

  const healthBefore = await fetchHealth(baseUrl);
  const procBefore = sampleLocalServerProcess(port);

  // 1. Connect N clients simultaneously
  const connectResults = await Promise.all(
    Array.from({ length: targetClients }, (_, i) =>
      connectSingleClient(baseUrl, i + 1, unexpectedDisconnects, errors)
    )
  );

  for (const res of connectResults) {
    if (res.ok && res.socket) {
      sockets.push(res.socket);
      connectLatencies.push(res.latencyMs);
    }
  }

  const connectedCount = sockets.length;
  const failedConnections = targetClients - connectedCount;

  // 2. Partition connected clients into 5-player rooms (1 host + up to 4 guests)
  const roomGroups = [];
  for (let i = 0; i < sockets.length; i += MAX_ROOM_SIZE) {
    roomGroups.push(sockets.slice(i, i + MAX_ROOM_SIZE));
  }

  let roomCreateSuccess = 0;
  let roomCreateFailure = 0;
  let roomJoinSuccess = 0;
  let roomJoinFailure = 0;

  // Create rooms concurrently
  const createdRooms = await Promise.all(
    roomGroups.map(async (group, groupIdx) => {
      const hostSocket = group[0];
      const nickname = `Host_S${targetClients}_${groupIdx + 1}`;
      const res = await emitWithAck(hostSocket, 'create-room', { nickname });
      ackLatencies.push(res.latencyMs);
      if (res.ok) {
        roomCreateSuccess++;
        return { code: res.response.room.code, guests: group.slice(1), groupIdx };
      } else {
        roomCreateFailure++;
        errors.push(`Room create failed (group ${groupIdx + 1}): ${res.error}`);
        return null;
      }
    })
  );

  // Join guests concurrently across all created rooms
  const joinTasks = [];
  for (const roomInfo of createdRooms) {
    if (!roomInfo) continue;
    roomInfo.guests.forEach((guestSocket, guestIdx) => {
      const nickname = `Guest_${roomInfo.groupIdx + 1}_${guestIdx + 2}`;
      joinTasks.push(
        emitWithAck(guestSocket, 'join-room', {
          roomCode: roomInfo.code,
          nickname,
        }).then((res) => {
          ackLatencies.push(res.latencyMs);
          if (res.ok) {
            roomJoinSuccess++;
          } else {
            roomJoinFailure++;
            errors.push(`Room join failed (${roomInfo.code}, ${nickname}): ${res.error}`);
          }
        })
      );
    });
  }
  await Promise.all(joinTasks);

  // 3. Measure peak health & process stats while all rooms & clients are active
  const healthPeak = await fetchHealth(baseUrl);
  const procPeak = sampleLocalServerProcess(port);

  // 4. Clean up all client sockets intentionally
  for (const s of sockets) {
    s.__intentionalDisconnect = true;
    s.disconnect();
  }

  // Wait briefly for server disconnect handlers to delete rooms
  await new Promise((r) => setTimeout(r, 350));

  const healthAfter = await fetchHealth(baseUrl);
  const procAfter = sampleLocalServerProcess(port);

  const totalDurationMs = Math.round((performance.now() - stageStart) * 100) / 100;
  const connectStats = summarizeLatencies(connectLatencies);
  const ackStats = summarizeLatencies(ackLatencies);

  return {
    targetClients,
    connectedClients: connectedCount,
    failedConnections,
    connectionSuccessPct: Math.round((connectedCount / targetClients) * 10000) / 100,
    connectionLatencyMs: connectStats,
    roomsTarget: roomGroups.length,
    roomCreateSuccess,
    roomCreateFailure,
    roomJoinSuccess,
    roomJoinFailure,
    ackLatencyMs: ackStats,
    activeRoomsBefore: healthBefore.activeRooms,
    activeRoomsPeak: healthPeak.activeRooms,
    activeRoomsAfter: healthAfter.activeRooms,
    healthBefore,
    healthPeak,
    healthAfter,
    processStats: {
      before: procBefore,
      peak: procPeak,
      after: procAfter,
    },
    unexpectedDisconnectsCount: unexpectedDisconnects.length,
    unexpectedDisconnects,
    totalDurationMs,
    errors,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  assertSafeTarget(args.url, args.allowRemote);

  console.log('==============================================================');
  console.log('CyberSprint Socket.IO Load Test');
  console.log(`Target URL : ${args.url}`);
  console.log(`Stages     : ${args.stages.join(', ')} concurrent clients`);
  console.log(`Timestamp  : ${new Date().toISOString()}`);
  console.log('==============================================================\n');

  const results = [];
  for (const stageClients of args.stages) {
    console.log(`▶ Running stage: ${stageClients} simultaneous clients...`);
    const stageResult = await runStage(args.url, stageClients);
    results.push(stageResult);

    console.log(`  Connected          : ${stageResult.connectedClients}/${stageResult.targetClients} (${stageResult.connectionSuccessPct}%)`);
    console.log(`  Conn Latency (ms)  : avg=${stageResult.connectionLatencyMs.avg}, p50=${stageResult.connectionLatencyMs.p50}, p95=${stageResult.connectionLatencyMs.p95}, p99=${stageResult.connectionLatencyMs.p99}`);
    console.log(`  Rooms Created      : ${stageResult.roomCreateSuccess}/${stageResult.roomsTarget} (failures=${stageResult.roomCreateFailure})`);
    console.log(`  Room Joins         : ${stageResult.roomJoinSuccess} ok, ${stageResult.roomJoinFailure} failed`);
    console.log(`  Ack Latency (ms)   : avg=${stageResult.ackLatencyMs.avg}, p95=${stageResult.ackLatencyMs.p95}`);
    console.log(`  Active Rooms       : before=${stageResult.activeRoomsBefore}, peak=${stageResult.activeRoomsPeak}, after=${stageResult.activeRoomsAfter}`);
    console.log(`  /health Latency    : before=${stageResult.healthBefore.latencyMs}ms, peak=${stageResult.healthPeak.latencyMs}ms, after=${stageResult.healthAfter.latencyMs}ms`);
    if (stageResult.processStats.peak) {
      console.log(`  Server Process     : RSS=${stageResult.processStats.before?.rssMB}->${stageResult.processStats.peak.rssMB}->${stageResult.processStats.after?.rssMB} MB | CPU=${stageResult.processStats.after?.cpuSec}s`);
    }
    console.log(`  Unexpected Drops   : ${stageResult.unexpectedDisconnectsCount}`);
    console.log(`  Stage Duration     : ${stageResult.totalDurationMs} ms`);
    if (stageResult.errors.length > 0) {
      console.log(`  Errors (${stageResult.errors.length}):`, stageResult.errors.slice(0, 5));
    }
    console.log('');

    // Brief cooldown between stages
    await new Promise((r) => setTimeout(r, 400));
  }

  console.log('JSON_SUMMARY_START');
  console.log(JSON.stringify({ url: args.url, timestamp: new Date().toISOString(), results }, null, 2));
  console.log('JSON_SUMMARY_END');

  const hasFailures = results.some(
    (r) =>
      r.failedConnections > 0 ||
      r.roomCreateFailure > 0 ||
      r.roomJoinFailure > 0 ||
      r.unexpectedDisconnectsCount > 0 ||
      r.activeRoomsAfter !== 0 ||
      r.errors.length > 0
  );

  process.exit(hasFailures ? 1 : 0);
}

main().catch((err) => {
  console.error('Load test aborted with error:', err);
  process.exit(1);
});
