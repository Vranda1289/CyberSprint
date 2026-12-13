import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { io as ClientIO } from 'socket.io-client';
import { RoomManager } from '../server/src/roomManager.js';
import { setupSocketHandlers } from '../server/src/socketHandlers.js';

describe('CyberSprint Negative & Edge-Case Suite (Section 4)', () => {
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
    await new Promise((resolve) => {
      server = http.createServer(app);
      ioServer = new Server(server, {
        cors: { origin: '*' },
        connectionStateRecovery: {
          maxDisconnectionDuration: 2 * 60 * 1000,
          skipMiddlewares: true,
        },
      });
      roomManager = new RoomManager();
      setupSocketHandlers(ioServer, roomManager, {
        countdownStepMs: 50,
        postWinnerWindowMs: 400,
        raceHardCapMs: 5000,
        broadcastThrottleMs: 0,
      });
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

  it('rejects invalid, empty, whitespace-only, and >16-char nicknames', async () => {
    const c = await createClient();

    const emptyRes = await new Promise((r) => c.emit('create-room', { nickname: '' }, r));
    expect(emptyRes.success).toBe(false);

    const spacesRes = await new Promise((r) => c.emit('create-room', { nickname: '   ' }, r));
    expect(spacesRes.success).toBe(false);

    const shortRes = await new Promise((r) => c.emit('create-room', { nickname: 'A' }, r));
    expect(shortRes.success).toBe(false);

    const longRes = await new Promise((r) => c.emit('create-room', { nickname: 'ThisNicknameIsWayTooLong17' }, r));
    expect(longRes.success).toBe(false);

    const nonStringRes = await new Promise((r) => c.emit('create-room', { nickname: 12345 }, r));
    expect(nonStringRes.success).toBe(false);

    c.disconnect();
  });

  it('rejects invalid room codes and nonexistent rooms', async () => {
    const c = await createClient();

    const nonStringCode = await new Promise((r) => c.emit('join-room', { roomCode: 999999, nickname: 'Pilot' }, r));
    expect(nonStringCode.success).toBe(false);

    const emptyCode = await new Promise((r) => c.emit('join-room', { roomCode: '', nickname: 'Pilot' }, r));
    expect(emptyCode.success).toBe(false);

    const missingRoom = await new Promise((r) => c.emit('join-room', { roomCode: 'NOPE99', nickname: 'Pilot' }, r));
    expect(missingRoom.success).toBe(false);
    expect(missingRoom.error).toMatch(/not found/i);

    c.disconnect();
  });

  it('rejects duplicate nicknames (case-insensitive) and joining a full room (6th player)', async () => {
    const host = await createClient();
    const createRes = await new Promise((r) => host.emit('create-room', { nickname: 'CyberAce' }, r));
    const code = createRes.room.code;

    const dupSocket = await createClient();
    const dupRes = await new Promise((r) => dupSocket.emit('join-room', { roomCode: code, nickname: 'cyberace' }, r));
    expect(dupRes.success).toBe(false);
    expect(dupRes.error).toMatch(/already taken/i);
    dupSocket.disconnect();

    const guests = await Promise.all([createClient(), createClient(), createClient(), createClient()]);
    for (let i = 0; i < guests.length; i++) {
      const res = await new Promise((r) => guests[i].emit('join-room', { roomCode: code, nickname: `G${i + 1}` }, r));
      expect(res.success).toBe(true);
    }

    const sixth = await createClient();
    const fullRes = await new Promise((r) => sixth.emit('join-room', { roomCode: code, nickname: 'Sixth' }, r));
    expect(fullRes.success).toBe(false);
    expect(fullRes.error).toMatch(/full/i);

    host.disconnect();
    guests.forEach((g) => g.disconnect());
    sixth.disconnect();
  });

  it('rejects start-race with 1 player, non-host start-race, and non-host play-again', async () => {
    const host = await createClient();
    const guest = await createClient();

    const createRes = await new Promise((r) => host.emit('create-room', { nickname: 'Host' }, r));
    const code = createRes.room.code;

    const soloStart = await new Promise((r) => host.emit('start-race', { roomCode: code }, r));
    expect(soloStart.success).toBe(false);
    expect(soloStart.error).toMatch(/at least 2 players/i);

    await new Promise((r) => guest.emit('join-room', { roomCode: code, nickname: 'Guest' }, r));

    const guestStart = await new Promise((r) => guest.emit('start-race', { roomCode: code }, r));
    expect(guestStart.success).toBe(false);
    expect(guestStart.error).toMatch(/only the room host/i);

    const guestPlayAgain = await new Promise((r) => guest.emit('play-again', { roomCode: code }, r));
    expect(guestPlayAgain.success).toBe(false);
    expect(guestPlayAgain.error).toMatch(/only the room host/i);

    host.disconnect();
    guest.disconnect();
  });

  it('rejects progress updates before race starts and invalid typing-progress payloads', async () => {
    const host = await createClient();
    const guest = await createClient();

    const createRes = await new Promise((r) => host.emit('create-room', { nickname: 'Host' }, r));
    const code = createRes.room.code;
    await new Promise((r) => guest.emit('join-room', { roomCode: code, nickname: 'Guest' }, r));

    // Before race starts (status === 'waiting')
    const preStartProg = await new Promise((r) =>
      host.emit('typing-progress', { roomCode: code, credited: 5, keystrokes: 5, correctKeystrokes: 5 }, r)
    );
    expect(preStartProg.success).toBe(false);
    expect(preStartProg.error).toMatch(/not currently active/i);

    // Start race and test invalid payloads during countdown & racing
    const startedP = new Promise((res) => host.once('race-started', res));
    await new Promise((r) => host.emit('start-race', { roomCode: code }, r));

    // During countdown
    const countdownProg = await new Promise((r) =>
      host.emit('typing-progress', { roomCode: code, credited: 5, keystrokes: 5, correctKeystrokes: 5 }, r)
    );
    expect(countdownProg.success).toBe(false);

    await startedP;

    // Invalid NaN / string / spoofed roomCode payloads during racing
    const nanProg = await new Promise((r) =>
      host.emit('typing-progress', { roomCode: code, credited: 'hack', keystrokes: 10, correctKeystrokes: 10 }, r)
    );
    expect(nanProg.success).toBe(false);
    expect(nanProg.error).toMatch(/invalid progress/i);

    const spoofProg = await new Promise((r) =>
      host.emit('typing-progress', { roomCode: 'OTHER1', credited: 5, keystrokes: 5, correctKeystrokes: 5 }, r)
    );
    expect(spoofProg.success).toBe(false);
    expect(spoofProg.error).toMatch(/unauthorized/i);

    // Negative credited is clamped safely to 0 without crashing
    const negProg = await new Promise((r) =>
      host.emit('typing-progress', { roomCode: code, credited: -50, keystrokes: -10, correctKeystrokes: -10 }, r)
    );
    expect(negProg.success).toBe(true);

    host.disconnect();
    guest.disconnect();
  });

  it('handles disconnect in lobby, disconnect in countdown, host reassignment, and unexpected disconnect cleanup', async () => {
    const p1 = await createClient();
    const p2 = await createClient();
    const p3 = await createClient();

    const createRes = await new Promise((r) => p1.emit('create-room', { nickname: 'H1' }, r));
    const code = createRes.room.code;
    await new Promise((r) => p2.emit('join-room', { roomCode: code, nickname: 'P2' }, r));
    await new Promise((r) => p3.emit('join-room', { roomCode: code, nickname: 'P3' }, r));

    // 1. Lobby disconnect (P3 leaves)
    const p1LeftP = new Promise((res) => p1.once('player-left', res));
    p3.disconnect();
    const leftEv = await p1LeftP;
    expect(leftEv.room.playerCount).toBe(2);

    // 2. Host disconnect in lobby transfers host to P2
    const hostChangedP = new Promise((res) => p2.once('host-changed', res));
    p1.disconnect();
    const hc = await hostChangedP;
    expect(hc.newHostId).toBe(p2.id);

    // 3. Rejoin a new player, start countdown, then disconnect during countdown -> aborts to waiting
    const p4 = await createClient();
    await new Promise((r) => p4.emit('join-room', { roomCode: code, nickname: 'P4' }, r));
    const abortP = new Promise((res) => p2.once('race-aborted', res));
    await new Promise((r) => p2.emit('start-race', { roomCode: code }, r));
    p4.disconnect();
    const aborted = await abortP;
    expect(aborted.room.status).toBe('waiting');
    expect(aborted.room.playerCount).toBe(1);

    // 4. Last player disconnects -> room deleted cleanly
    p2.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    expect(roomManager.getRoom(code)).toBeNull();
  });

  it('handles repeated connection/disconnection churn cleanly without leaking rooms', async () => {
    const host = await createClient();
    const createRes = await new Promise((r) => host.emit('create-room', { nickname: 'ChurnHost' }, r));
    const code = createRes.room.code;

    // Repeatedly connect, join, and disconnect 5 cycles
    for (let i = 0; i < 5; i++) {
      const guest = await createClient();
      const joinRes = await new Promise((r) =>
        guest.emit('join-room', { roomCode: code, nickname: `Churn_${i}` }, r)
      );
      expect(joinRes.success).toBe(true);
      expect(joinRes.room.playerCount).toBe(2);

      const leftPromise = new Promise((res) => host.once('player-left', res));
      guest.disconnect();
      const leftData = await leftPromise;
      expect(leftData.room.playerCount).toBe(1);
    }

    host.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    expect(roomManager.getRoom(code)).toBeNull();
  });

  it('supports Socket.IO connectionStateRecovery on transient transport drops', async () => {
    const host = await createClient();
    const guest = ClientIO(serverUrl, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: true,
      reconnectionDelay: 50,
    });
    clients.push(guest);

    await new Promise((resolve, reject) => {
      guest.once('connect', resolve);
      guest.once('connect_error', reject);
    });

    const createRes = await new Promise((r) => host.emit('create-room', { nickname: 'StableHost' }, r));
    const code = createRes.room.code;
    const joinRes = await new Promise((r) => guest.emit('join-room', { roomCode: code, nickname: 'RecoverGuest' }, r));
    expect(joinRes.success).toBe(true);
    const originalId = guest.id;

    // Simulate transient socket engine transport close while Socket.IO reconnection is enabled
    const recoveredPromise = new Promise((resolve) => {
      guest.on('connect', () => {
        resolve({ recovered: guest.recovered, id: guest.id });
      });
    });

    guest.io.engine.close();
    const recovery = await recoveredPromise;
    // Transport-level Socket.IO connectionStateRecovery restores socket ID & recovered flag,
    // while RoomManager currently removes the player immediately on 'disconnect' (known limitation).
    expect(recovery.recovered).toBe(true);
    expect(recovery.id).toBe(originalId);
    expect(roomManager.getRoom(code)?.playerCount).toBe(1);

    host.disconnect();
    guest.disconnect();
  });
});
