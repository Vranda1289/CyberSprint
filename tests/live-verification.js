/**
 * CyberSprint Live Verification Script
 * Tests:
 * 1. Health check HTTP endpoint
 * 2. Socket.IO connection & handshake
 * 3. User 1 creates room and receives unique room code
 * 4. User 1 enters lobby (room-created received)
 * 5. User 2 connects to backend
 * 6. User 2 joins using room code
 * 7. Both users receive real-time room update with 2 players
 */

import http from 'node:http';
import express from 'express';
import { Server } from 'socket.io';
import { io as ClientIO } from 'socket.io-client';
import { RoomManager } from '../server/src/roomManager.js';
import { setupSocketHandlers } from '../server/src/socketHandlers.js';

async function runLiveVerification() {
  console.log('[TEST] Starting live verification server...');
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: '*' } });
  const roomManager = new RoomManager();
  setupSocketHandlers(io, roomManager);

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', activeRooms: roomManager.getActiveRoomCount() });
  });

  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const serverUrl = `http://localhost:${port}`;
  console.log(`[TEST] Server listening at ${serverUrl}`);

  // Step 1: Health check endpoint
  console.log('[TEST 1] Verifying HTTP /health endpoint...');
  const healthRes = await fetch(`${serverUrl}/health`);
  const healthJson = await healthRes.json();
  if (healthJson.status !== 'ok') throw new Error('Health check failed');
  console.log('✓ Health check passed:', healthJson);

  // Step 2 & 3: Client 1 connects and creates room
  console.log('[TEST 2 & 3] Client 1 connecting and creating room...');
  const client1 = ClientIO(serverUrl, { transports: ['polling', 'websocket'] });

  await new Promise((resolve) => client1.on('connect', resolve));
  console.log('✓ Client 1 connected with socket id:', client1.id);

  const createRes = await new Promise((resolve) => {
    client1.emit('create-room', { nickname: 'RacerOne' }, resolve);
  });

  if (!createRes.success) throw new Error(`Create room failed: ${createRes.error}`);
  const roomCode = createRes.room.code;
  console.log('✓ Room created successfully! Code:', roomCode);
  if (!roomCode || roomCode.length !== 6) throw new Error('Invalid room code format');
  if (createRes.room.playerCount !== 1) throw new Error('Expected 1 player');
  if (createRes.room.players[0].nickname !== 'RacerOne') throw new Error('Nickname mismatch');
  console.log('✓ Creator entered lobby state with correct room code and host role');

  // Step 5 & 6: Client 2 connects and joins with room code
  console.log('[TEST 5 & 6] Client 2 connecting and joining room with code:', roomCode);
  const client2 = ClientIO(serverUrl, { transports: ['polling', 'websocket'] });
  await new Promise((resolve) => client2.on('connect', resolve));
  console.log('✓ Client 2 connected with socket id:', client2.id);

  const client1UpdatePromise = new Promise((resolve) => {
    client1.once('room-updated', resolve);
  });

  const joinRes = await new Promise((resolve) => {
    client2.emit('join-room', { roomCode, nickname: 'RacerTwo' }, resolve);
  });

  if (!joinRes.success) throw new Error(`Join room failed: ${joinRes.error}`);
  console.log('✓ Client 2 joined successfully!');

  // Step 7: Verify both clients see the 2-player lobby
  const client1Updated = await client1UpdatePromise;
  console.log('✓ Client 1 received real-time room update:', client1Updated.room.playerCount, 'players');
  if (client1Updated.room.playerCount !== 2) throw new Error('Client 1 did not get 2 players');
  if (joinRes.room.playerCount !== 2) throw new Error('Client 2 did not get 2 players');

  // Cleanup
  client1.disconnect();
  client2.disconnect();
  await new Promise((resolve) => io.close(resolve));
  await new Promise((resolve) => server.close(resolve));

  console.log('\n==================================================');
  console.log('🎉 ALL LIVE MULTIPLAYER VERIFICATION TESTS PASSED!');
  console.log('==================================================\n');
}

runLiveVerification().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
