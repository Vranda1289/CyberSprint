import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { io as ClientIO } from 'socket.io-client';
import { RoomManager } from '../server/src/roomManager.js';
import { setupSocketHandlers } from '../server/src/socketHandlers.js';

describe('CyberSprint Phase 1 Multiplayer System', () => {
  let server;
  let ioServer;
  let roomManager;
  let serverUrl;
  let clients = [];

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
    setupSocketHandlers(ioServer, roomManager);

    await new Promise((resolve) => {
      server.listen(0, () => {
        const port = server.address().port;
        serverUrl = `http://localhost:${port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    for (const client of clients) {
      if (client.connected) {
        client.disconnect();
      }
    }
    await new Promise((resolve) => ioServer.close(resolve));
    await new Promise((resolve) => server.close(resolve));
  });

  // Scenario 1: One user successfully creates a room
  it('Scenario 1: One user successfully creates a room', async () => {
    const host = await createClient();

    const response = await new Promise((resolve) => {
      host.emit('create-room', { nickname: 'SpeedDemon' }, resolve);
    });

    expect(response.success).toBe(true);
    expect(response.room).toBeDefined();
    expect(response.room.code).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    expect(response.room.playerCount).toBe(1);
    expect(response.room.players[0].nickname).toBe('SpeedDemon');
    expect(response.room.players[0].isHost).toBe(true);
    expect(response.room.hostId).toBe(host.id);

    host.disconnect();
  });

  // Scenario 2 & 3: A second user joins using the correct code & both see same lobby
  it('Scenario 2 & 3: Second user joins using correct code and both see same lobby', async () => {
    const host = await createClient();
    const guest = await createClient();

    // Host creates room
    const hostRes = await new Promise((resolve) => {
      host.emit('create-room', { nickname: 'HostAce' }, resolve);
    });
    const roomCode = hostRes.room.code;

    // Track room update on host side
    const hostUpdatePromise = new Promise((resolve) => {
      host.once('room-updated', resolve);
    });

    // Guest joins room
    const guestRes = await new Promise((resolve) => {
      guest.emit('join-room', { roomCode, nickname: 'GuestNitro' }, resolve);
    });

    expect(guestRes.success).toBe(true);
    expect(guestRes.room.code).toBe(roomCode);
    expect(guestRes.room.playerCount).toBe(2);
    expect(guestRes.player.nickname).toBe('GuestNitro');
    expect(guestRes.player.isHost).toBe(false);

    // Verify host received real-time lobby update
    const hostUpdate = await hostUpdatePromise;
    expect(hostUpdate.room.playerCount).toBe(2);
    expect(hostUpdate.room.players.map((p) => p.nickname)).toContain('HostAce');
    expect(hostUpdate.room.players.map((p) => p.nickname)).toContain('GuestNitro');

    host.disconnect();
    guest.disconnect();
  });

  // Scenario 4 & 5: 3rd, 4th, 5th user join, 6th user rejected
  it('Scenario 4 & 5: 3rd, 4th, and 5th user can join; 6th user is rejected', async () => {
    const p1 = await createClient();
    const p2 = await createClient();
    const p3 = await createClient();
    const p4 = await createClient();
    const p5 = await createClient();
    const p6 = await createClient();

    const hostRes = await new Promise((res) => p1.emit('create-room', { nickname: 'Player1' }, res));
    const code = hostRes.room.code;

    const res2 = await new Promise((res) => p2.emit('join-room', { roomCode: code, nickname: 'Player2' }, res));
    const res3 = await new Promise((res) => p3.emit('join-room', { roomCode: code, nickname: 'Player3' }, res));
    const res4 = await new Promise((res) => p4.emit('join-room', { roomCode: code, nickname: 'Player4' }, res));
    const res5 = await new Promise((res) => p5.emit('join-room', { roomCode: code, nickname: 'Player5' }, res));

    expect(res2.success).toBe(true);
    expect(res3.success).toBe(true);
    expect(res4.success).toBe(true);
    expect(res5.success).toBe(true);
    expect(res5.room.playerCount).toBe(5);

    // 6th player tries to join
    const res6 = await new Promise((res) => p6.emit('join-room', { roomCode: code, nickname: 'Player6' }, res));
    expect(res6.success).toBe(false);
    expect(res6.error).toMatch(/full/i);

    p1.disconnect();
    p2.disconnect();
    p3.disconnect();
    p4.disconnect();
    p5.disconnect();
    p6.disconnect();
  });

  // Scenario 6: Invalid room code is rejected
  it('Scenario 6: Invalid room code is rejected', async () => {
    const client = await createClient();

    const resNonExistent = await new Promise((res) => {
      client.emit('join-room', { roomCode: 'NOPE99', nickname: 'Ghost' }, res);
    });
    expect(resNonExistent.success).toBe(false);
    expect(resNonExistent.error).toMatch(/not found/i);

    const resEmpty = await new Promise((res) => {
      client.emit('join-room', { roomCode: '', nickname: 'Ghost' }, res);
    });
    expect(resEmpty.success).toBe(false);

    client.disconnect();
  });

  // Scenario 7: Duplicate nickname in same room is rejected
  it('Scenario 7: Duplicate nickname within same room is rejected (case-insensitive)', async () => {
    const host = await createClient();
    const guest1 = await createClient();
    const guest2 = await createClient();

    const hostRes = await new Promise((res) => host.emit('create-room', { nickname: 'Viper' }, res));
    const code = hostRes.room.code;

    // Different case attempt
    const resDup = await new Promise((res) => guest1.emit('join-room', { roomCode: code, nickname: 'viper' }, res));
    expect(resDup.success).toBe(false);
    expect(resDup.error).toMatch(/already taken/i);

    // Distinct nickname succeeds
    const resValid = await new Promise((res) => guest2.emit('join-room', { roomCode: code, nickname: 'Cobra' }, res));
    expect(resValid.success).toBe(true);

    host.disconnect();
    guest1.disconnect();
    guest2.disconnect();
  });

  // Scenario 8: Only host can start race and min 2 players required
  it('Scenario 8: Only host can start race, requires at least 2 players', async () => {
    const host = await createClient();
    const guest = await createClient();

    const hostRes = await new Promise((res) => host.emit('create-room', { nickname: 'Captain' }, res));
    const code = hostRes.room.code;

    // Solo host tries to start race (should fail: min 2 required)
    const soloStartRes = await new Promise((res) => host.emit('start-race', { roomCode: code }, res));
    expect(soloStartRes.success).toBe(false);
    expect(soloStartRes.error).toMatch(/at least 2 players/i);

    // Guest joins
    await new Promise((res) => guest.emit('join-room', { roomCode: code, nickname: 'FirstMate' }, res));

    // Guest tries to start race (should fail: host only)
    const guestStartRes = await new Promise((res) => guest.emit('start-race', { roomCode: code }, res));
    expect(guestStartRes.success).toBe(false);
    expect(guestStartRes.error).toMatch(/only the room host/i);

    // Host starts race (should succeed and broadcast race-starting to all)
    const guestRaceStartingPromise = new Promise((resolve) => {
      guest.once('race-starting', resolve);
    });

    const hostStartRes = await new Promise((res) => host.emit('start-race', { roomCode: code }, res));
    expect(hostStartRes.success).toBe(true);
    expect(hostStartRes.room.status).toBe('countdown');
    expect(hostStartRes.passage?.text).toBeTruthy();

    const raceStartEvent = await guestRaceStartingPromise;
    expect(raceStartEvent.roomCode).toBe(code);
    expect(raceStartEvent.passage.text).toBe(hostStartRes.passage.text);

    host.disconnect();
    guest.disconnect();
  });

  // Scenario 9: Host transfer ownership when leaving
  it('Scenario 9: Host transfers ownership to next player when leaving', async () => {
    const host = await createClient();
    const player2 = await createClient();
    const player3 = await createClient();

    const hostRes = await new Promise((res) => host.emit('create-room', { nickname: 'OriginalHost' }, res));
    const code = hostRes.room.code;

    await new Promise((res) => player2.emit('join-room', { roomCode: code, nickname: 'SecondPlayer' }, res));
    await new Promise((res) => player3.emit('join-room', { roomCode: code, nickname: 'ThirdPlayer' }, res));

    const hostChangedPromise = new Promise((resolve) => {
      player2.once('host-changed', resolve);
    });

    // Host leaves room
    await new Promise((res) => host.emit('leave-room', res));

    const hostChangedData = await hostChangedPromise;
    expect(hostChangedData.newHostId).toBe(player2.id);
    expect(hostChangedData.room.players[0].id).toBe(player2.id);
    expect(hostChangedData.room.players[0].isHost).toBe(true);
    expect(hostChangedData.room.playerCount).toBe(2);

    host.disconnect();
    player2.disconnect();
    player3.disconnect();
  });

  // Scenario 10: Room is deleted when the last player leaves
  it('Scenario 10: Room is deleted when the last player leaves', async () => {
    const client = await createClient();
    const activeRoomsBefore = roomManager.getActiveRoomCount();

    const createRes = await new Promise((res) => client.emit('create-room', { nickname: 'SoloRacer' }, res));
    const code = createRes.room.code;
    expect(roomManager.getActiveRoomCount()).toBe(activeRoomsBefore + 1);

    await new Promise((res) => client.emit('leave-room', res));

    expect(roomManager.getActiveRoomCount()).toBe(activeRoomsBefore);
    expect(roomManager.getRoom(code)).toBeNull();

    client.disconnect();
  });

  // Scenario 11: Disconnected player is handled correctly
  it('Scenario 11: Disconnected player is automatically removed and remaining players notified', async () => {
    const host = await createClient();
    const guest = await createClient();

    const hostRes = await new Promise((res) => host.emit('create-room', { nickname: 'Host' }, res));
    const code = hostRes.room.code;

    await new Promise((res) => guest.emit('join-room', { roomCode: code, nickname: 'Leaver' }, res));

    const playerLeftPromise = new Promise((resolve) => {
      host.once('player-left', resolve);
    });

    // Abruptly disconnect guest
    guest.disconnect();

    const leftData = await playerLeftPromise;
    expect(leftData.leftPlayer.nickname).toBe('Leaver');
    expect(leftData.room.playerCount).toBe(1);

    host.disconnect();
  });

  // Scenario 12: Existing AI racing components and functions intact
  it('Scenario 12: Existing AI racing engine functions operate correctly without regression', async () => {
    const { generateBotSchedules } = await import('../src/game/botEngine.js');
    const { computeRankings, checkRaceConclusion } = await import('../src/game/raceEngine.js');
    const passage = 'Test passage for racing engines.';

    const bots = generateBotSchedules(passage, 'medium', 12345);
    expect(bots.length).toBe(5);

    const racers = bots.map((b, i) => ({
      id: b.id,
      laneIndex: i,
      progress: 10,
      finishedAtMs: null,
    }));
    const ranked = computeRankings(racers, passage.length);
    expect(ranked.length).toBe(5);

    const conclusion = checkRaceConclusion({
      playerFinished: true,
      firstFinishTimeMs: 5000,
      elapsedMs: 5200,
    });
    expect(conclusion.shouldConclude).toBe(true);
  });
});
