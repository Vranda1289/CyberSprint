import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { io as ClientIO } from 'socket.io-client';
import { RoomManager } from '../server/src/roomManager.js';
import { setupSocketHandlers } from '../server/src/socketHandlers.js';

describe('CyberSprint Phase 2 Synchronized Multiplayer Race', () => {
  let server;
  let ioServer;
  let roomManager;
  let serverUrl;
  const clients = [];

  const createClient = () => {
    const socket = ClientIO(serverUrl, {
      transports: ['websocket'],
      forceNew: true,
      autoConnect: true,
    });
    clients.push(socket);
    return new Promise((resolve, reject) => {
      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', reject);
    });
  };

  beforeAll(async () => {
    const app = express();
    server = http.createServer(app);
    ioServer = new Server(server, { cors: { origin: '*' } });
    roomManager = new RoomManager();
    // Use fast countdown/throttle timings for deterministic test execution
    setupSocketHandlers(ioServer, roomManager, {
      countdownStepMs: 40,
      postWinnerWindowMs: 400,
      raceHardCapMs: 5000,
      broadcastThrottleMs: 0,
    });

    await new Promise((resolve) => {
      server.listen(0, () => {
        serverUrl = `http://localhost:${server.address().port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    for (const c of clients) {
      if (c.connected) c.disconnect();
    }
    await new Promise((resolve) => ioServer.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  });

  it('runs a full 3-player synchronized race from lobby -> countdown -> live typing -> leaderboard -> play-again', async () => {
    const p1 = await createClient();
    const p2 = await createClient();
    const p3 = await createClient();

    // 1. Host creates room, Players 2 & 3 join
    const createRes = await new Promise((res) => p1.emit('create-room', { nickname: 'AlphaHost' }, res));
    const code = createRes.room.code;

    await new Promise((res) => p2.emit('join-room', { roomCode: code, nickname: 'BetaRacer' }, res));
    await new Promise((res) => p3.emit('join-room', { roomCode: code, nickname: 'GammaSwift' }, res));

    // Listen to countdown values & race-started on all 3 clients
    const p1Countdowns = [];
    const p2Countdowns = [];
    const p3Countdowns = [];
    p1.on('race-countdown', ({ value }) => p1Countdowns.push(value));
    p2.on('race-countdown', ({ value }) => p2Countdowns.push(value));
    p3.on('race-countdown', ({ value }) => p3Countdowns.push(value));

    const startPromises = [p1, p2, p3].map(
      (c) => new Promise((resolve) => c.once('race-started', resolve))
    );

    // 2. Host starts race
    const startRes = await new Promise((res) => p1.emit('start-race', { roomCode: code }, res));
    expect(startRes.success).toBe(true);
    expect(startRes.room.status).toBe('countdown');

    // Duplicate start-race request should be rejected
    const dupStartRes = await new Promise((res) => p1.emit('start-race', { roomCode: code }, res));
    expect(dupStartRes.success).toBe(false);
    expect(dupStartRes.error).toMatch(/already in progress/i);

    // 3. Wait for all 3 clients to receive synchronized race-started
    const [s1, s2, s3] = await Promise.all(startPromises);
    expect(s1.passage.text).toBe(s2.passage.text);
    expect(s2.passage.text).toBe(s3.passage.text);
    expect(s1.room.status).toBe('racing');
    expect(p1Countdowns).toEqual([3, 2, 1, 'GO!']);
    expect(p2Countdowns).toEqual([3, 2, 1, 'GO!']);
    expect(p3Countdowns).toEqual([3, 2, 1, 'GO!']);

    const passageLen = s1.passage.text.length;

    // 4. Simulate typing at different speeds
    const p1ProgressSawOthers = new Promise((resolve) => {
      const handler = ({ racers }) => {
        const beta = racers.find((r) => r.nickname === 'BetaRacer');
        if (beta && beta.credited >= 20) {
          p1.off('race-progress', handler);
          resolve(racers);
        }
      };
      p1.on('race-progress', handler);
    });

    p2.emit('typing-progress', { roomCode: code, credited: 20, keystrokes: 22, correctKeystrokes: 20 });
    p3.emit('typing-progress', { roomCode: code, credited: 10, keystrokes: 10, correctKeystrokes: 10 });

    const observedRacers = await p1ProgressSawOthers;
    expect(observedRacers.find((r) => r.nickname === 'BetaRacer').progressPct).toBeGreaterThan(0);

    // Server-side validation: client cannot submit progress > passageLen
    await new Promise((res) =>
      p3.emit('typing-progress', { roomCode: code, credited: passageLen + 500, keystrokes: passageLen + 500, correctKeystrokes: passageLen + 500 }, res)
    );

    // Wait for race-finished across all 3 clients as remaining players finish
    const finishPromises = [p1, p2, p3].map(
      (c) => new Promise((resolve) => c.once('race-finished', resolve))
    );

    // Finish p2 (2nd) and p1 (3rd) after small delays so order is strictly p3 (#1), p2 (#2), p1 (#3)
    await new Promise((r) => setTimeout(r, 20));
    await new Promise((res) =>
      p2.emit('typing-progress', { roomCode: code, credited: passageLen, keystrokes: passageLen + 5, correctKeystrokes: passageLen }, res)
    );
    await new Promise((r) => setTimeout(r, 20));
    await new Promise((res) =>
      p1.emit('typing-progress', { roomCode: code, credited: passageLen, keystrokes: passageLen, correctKeystrokes: passageLen }, res)
    );

    const [f1, f2, f3] = await Promise.all(finishPromises);

    // 5. Verify identical leaderboard on all 3 devices
    expect(f1.winner.nickname).toBe('GammaSwift');
    expect(f2.winner.nickname).toBe('GammaSwift');
    expect(f3.winner.nickname).toBe('GammaSwift');
    expect(f1.racers.map((r) => `${r.rank}:${r.nickname}`)).toEqual([
      '1:GammaSwift',
      '2:BetaRacer',
      '3:AlphaHost',
    ]);
    expect(f2.racers).toEqual(f1.racers);
    expect(f3.racers).toEqual(f1.racers);

    // 6. Non-host cannot trigger play-again
    const guestPlayAgain = await new Promise((res) => p2.emit('play-again', { roomCode: code }, res));
    expect(guestPlayAgain.success).toBe(false);

    // 7. Host triggers play-again -> all return to fresh waiting lobby
    const lobbyReturns = [p1, p2, p3].map(
      (c) => new Promise((resolve) => c.once('returned-to-lobby', resolve))
    );
    const hostPlayAgain = await new Promise((res) => p1.emit('play-again', { roomCode: code }, res));
    expect(hostPlayAgain.success).toBe(true);
    const [l1, l2, l3] = await Promise.all(lobbyReturns);
    expect(l1.room.status).toBe('waiting');
    expect(l2.room.status).toBe('waiting');
    expect(l3.room.status).toBe('waiting');

    p1.disconnect();
    p2.disconnect();
    p3.disconnect();
  });

  it('aborts countdown cleanly if a player disconnects leaving fewer than 2 players', async () => {
    const host = await createClient();
    const guest = await createClient();

    const createRes = await new Promise((res) => host.emit('create-room', { nickname: 'HostOne' }, res));
    const code = createRes.room.code;
    await new Promise((res) => guest.emit('join-room', { roomCode: code, nickname: 'GuestTwo' }, res));

    const abortPromise = new Promise((resolve) => host.once('race-aborted', resolve));

    await new Promise((res) => host.emit('start-race', { roomCode: code }, res));
    guest.disconnect();

    const aborted = await abortPromise;
    expect(aborted.room.status).toBe('waiting');
    expect(aborted.room.playerCount).toBe(1);
    expect(aborted.reason).toMatch(/disconnected during countdown/i);

    host.disconnect();
  });

  it('transfers host and concludes race gracefully when host disconnects mid-race', async () => {
    const host = await createClient();
    const p2 = await createClient();
    const p3 = await createClient();

    const createRes = await new Promise((res) => host.emit('create-room', { nickname: 'LeavingHost' }, res));
    const code = createRes.room.code;
    await new Promise((res) => p2.emit('join-room', { roomCode: code, nickname: 'NewHost' }, res));
    await new Promise((res) => p3.emit('join-room', { roomCode: code, nickname: 'Racer3' }, res));

    const startedPromises = [p2, p3].map((c) => new Promise((res) => c.once('race-started', res)));
    await new Promise((res) => host.emit('start-race', { roomCode: code }, res));
    const [started2] = await Promise.all(startedPromises);
    const passageLen = started2.passage.text.length;

    const hostChangedPromise = new Promise((res) => p2.once('host-changed', res));
    host.disconnect();

    const hostChanged = await hostChangedPromise;
    expect(hostChanged.newHostId).toBe(p2.id);

    // Remaining two players finish the race
    const finishedPromises = [p2, p3].map((c) => new Promise((res) => c.once('race-finished', res)));
    p2.emit('typing-progress', { roomCode: code, credited: passageLen, keystrokes: passageLen, correctKeystrokes: passageLen });
    p3.emit('typing-progress', { roomCode: code, credited: passageLen, keystrokes: passageLen, correctKeystrokes: passageLen });

    const [res2, res3] = await Promise.all(finishedPromises);
    expect(res2.racers.find((r) => r.nickname === 'LeavingHost').disconnected).toBe(true);
    expect(res3.winner.nickname).toBe('NewHost');

    // New host can trigger play-again
    const playAgainRes = await new Promise((res) => p2.emit('play-again', { roomCode: code }, res));
    expect(playAgainRes.success).toBe(true);
    expect(playAgainRes.room.status).toBe('waiting');

    p2.disconnect();
    p3.disconnect();
  });
});
