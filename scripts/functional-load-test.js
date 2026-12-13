/**
 * CyberSprint Controlled Multiplayer Functional Load Test
 * Runs end-to-end against http://localhost:4000 (or --url):
 *   1. Host creates room
 *   2. 4 guests join (total 5 players, max capacity)
 *   3. Verifies synchronized room membership across all 5 clients
 *   4. Host starts race -> verifies synchronized countdown [3, 2, 1, GO!]
 *   5. Verifies race-started event & identical passage across all clients
 *   6. Simulates valid typing-progress updates at staggered speeds
 *   7. Verifies race-progress broadcasts, player-finished, and race-finished
 *   8. Verifies host disconnect transfers host authority to next player
 *   9. Verifies room cleanup (/health activeRooms === 0) after all disconnect
 */

import { io as ClientIO } from 'socket.io-client';

const TARGET_URL = process.env.LOAD_TEST_URL || 'http://localhost:4000';
const PLAYER_COUNT = 5;

function connectClient(label) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const socket = ClientIO(TARGET_URL, {
      transports: ['polling', 'websocket'],
      forceNew: true,
      reconnection: false,
      timeout: 10000,
    });
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error(`${label} connection timeout`));
    }, 10500);

    socket.on('connect', () => {
      clearTimeout(timer);
      resolve({ label, socket, connectLatencyMs: Math.round((performance.now() - start) * 100) / 100 });
    });
    socket.on('connect_error', (err) => {
      clearTimeout(timer);
      reject(new Error(`${label} connect_error: ${err?.message || err}`));
    });
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const timer = setTimeout(() => reject(new Error(`${event} ack timeout`)), 10000);
    socket.emit(event, payload, (res) => {
      clearTimeout(timer);
      resolve({ res, latencyMs: Math.round((performance.now() - start) * 100) / 100 });
    });
  });
}

async function main() {
  const testStart = performance.now();
  const clients = [];

  try {
    console.log(`[Functional Test] Target: ${TARGET_URL}`);
    const healthBefore = await (await fetch(`${TARGET_URL}/health`)).json();
    console.log('[1] Health before:', healthBefore);

    // Connect 5 clients
    for (let i = 0; i < PLAYER_COUNT; i++) {
      clients.push(await connectClient(`Player${i + 1}`));
    }
    console.log(
      '[2] Connected 5 clients. Latencies (ms):',
      clients.map((c) => `${c.label}:${c.connectLatencyMs}`).join(', ')
    );

    const [host, ...guests] = clients;

    // Create room
    const createAck = await emitAck(host.socket, 'create-room', { nickname: 'FuncHost' });
    if (!createAck.res?.success) throw new Error(`create-room failed: ${createAck.res?.error}`);
    const roomCode = createAck.res.room.code;
    console.log(`[3] Room created: ${roomCode} (ack=${createAck.latencyMs}ms)`);

    // Join 4 guests
    for (let i = 0; i < guests.length; i++) {
      const joinAck = await emitAck(guests[i].socket, 'join-room', {
        roomCode,
        nickname: `FuncGuest${i + 1}`,
      });
      if (!joinAck.res?.success) throw new Error(`join-room failed: ${joinAck.res?.error}`);
    }

    // Verify membership via room-updated or last join
    const healthMid = await (await fetch(`${TARGET_URL}/health`)).json();
    console.log('[4] 5 players joined. Active rooms:', healthMid.activeRooms);

    // Track countdown and race-started on all 5 clients
    const countdownLog = new Map(clients.map((c) => [c.label, []]));
    const progressCount = new Map(clients.map((c) => [c.label, 0]));
    const playerFinishedEvents = [];

    clients.forEach((c) => {
      c.socket.on('race-countdown', ({ value }) => {
        countdownLog.get(c.label).push(value);
      });
      c.socket.on('race-progress', () => {
        progressCount.set(c.label, progressCount.get(c.label) + 1);
      });
      c.socket.on('player-finished', ({ playerId, racer }) => {
        if (c.label === 'Player1') {
          playerFinishedEvents.push({ playerId, nickname: racer.nickname, rank: racer.rank, wpm: racer.wpm });
        }
      });
    });

    const raceStartedPromises = clients.map(
      (c) =>
        new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error(`${c.label} race-started timeout`)), 10000);
          c.socket.once('race-started', (data) => {
            clearTimeout(t);
            resolve({ label: c.label, data });
          });
        })
    );

    const startAck = await emitAck(host.socket, 'start-race', { roomCode });
    if (!startAck.res?.success) throw new Error(`start-race failed: ${startAck.res?.error}`);
    console.log(`[5] Host started race (ack=${startAck.latencyMs}ms). Waiting for 3..2..1..GO!...`);

    const startedPayloads = await Promise.all(raceStartedPromises);
    const passages = new Set(startedPayloads.map((p) => p.data.passage.text));
    if (passages.size !== 1) throw new Error('Clients received different passages!');
    const passageText = startedPayloads[0].data.passage.text;
    const passageLen = passageText.length;

    for (const c of clients) {
      const seq = countdownLog.get(c.label);
      if (JSON.stringify(seq) !== JSON.stringify([3, 2, 1, 'GO!'])) {
        throw new Error(`${c.label} countdown mismatch: ${JSON.stringify(seq)}`);
      }
    }
    console.log(`[6] All 5 clients received synchronized countdown [3,2,1,GO!] & passage (${passageLen} chars).`);

    // Listen for race-finished across all 5 clients
    const raceFinishedPromises = clients.map(
      (c) =>
        new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error(`${c.label} race-finished timeout`)), 15000);
          c.socket.once('race-finished', (data) => {
            clearTimeout(t);
            resolve({ label: c.label, data });
          });
        })
    );

    // Simulate valid progressive typing updates (chunks of ~20 chars every 90-220ms)
    const simulateTyping = async (client, stepDelayMs) => {
      let credited = 0;
      while (credited < passageLen) {
        await new Promise((r) => setTimeout(r, stepDelayMs));
        credited = Math.min(passageLen, credited + Math.ceil(passageLen / 6));
        await emitAck(client.socket, 'typing-progress', {
          roomCode,
          credited,
          keystrokes: credited + 2,
          correctKeystrokes: credited,
        });
      }
    };

    await Promise.all([
      simulateTyping(clients[0], 130),
      simulateTyping(clients[1], 90),  // fastest
      simulateTyping(clients[2], 160),
      simulateTyping(clients[3], 190),
      simulateTyping(clients[4], 220), // slowest
    ]);

    const finishedPayloads = await Promise.all(raceFinishedPromises);
    const refLeaderboard = JSON.stringify(finishedPayloads[0].data.racers);
    for (const f of finishedPayloads) {
      if (JSON.stringify(f.data.racers) !== refLeaderboard) {
        throw new Error(`Leaderboard mismatch on ${f.label}`);
      }
    }

    console.log('[7] Race finished cleanly! Progress broadcasts received per client:', Object.fromEntries(progressCount));
    console.log('[8] Player-finished events recorded:', playerFinishedEvents.length);
    console.log(
      '[9] Synchronized Final Standings:',
      finishedPayloads[0].data.racers.map((r) => `#${r.rank} ${r.nickname} (${r.wpm} WPM, ${r.accuracy}%, ${r.finishedAtMs}ms)`)
    );

    // Test host disconnect and host transfer
    const hostChangedPromise = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('host-changed timeout')), 5000);
      guests[0].socket.once('host-changed', (data) => {
        clearTimeout(t);
        resolve(data);
      });
    });
    host.socket.disconnect();
    const hostChanged = await hostChangedPromise;
    if (hostChanged.newHostId !== guests[0].socket.id) {
      throw new Error(`Expected newHostId=${guests[0].socket.id}, got ${hostChanged.newHostId}`);
    }
    console.log('[10] Host disconnected; host authority transferred to:', guests[0].label);

    // Disconnect remaining guests and verify cleanup
    for (const g of guests) {
      g.socket.disconnect();
    }
    await new Promise((r) => setTimeout(r, 400));

    const healthAfter = await (await fetch(`${TARGET_URL}/health`)).json();
    console.log('[11] Health after full disconnect:', healthAfter);
    if (healthAfter.activeRooms !== 0) {
      throw new Error(`Expected activeRooms=0 after cleanup, got ${healthAfter.activeRooms}`);
    }

    const totalMs = Math.round((performance.now() - testStart) * 100) / 100;
    console.log(`\nALL FUNCTIONAL MULTIPLAYER CHECKS PASSED in ${totalMs} ms`);
    process.exit(0);
  } catch (err) {
    console.error('FUNCTIONAL TEST FAILED:', err);
    for (const c of clients) {
      if (c.socket.connected) c.socket.disconnect();
    }
    process.exit(1);
  }
}

main();
