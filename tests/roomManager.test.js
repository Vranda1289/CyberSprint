import { describe, it, expect, beforeEach } from 'vitest';
import { RoomManager } from '../server/src/roomManager.js';

describe('RoomManager Unit Tests (In-Memory Logic)', () => {
  let manager;

  beforeEach(() => {
    manager = new RoomManager();
  });

  it('validates nicknames correctly', () => {
    expect(manager.validateNickname('').valid).toBe(false);
    expect(manager.validateNickname('a').valid).toBe(false);
    expect(manager.validateNickname('thisiswaytoolongforanickname12345').valid).toBe(false);
    expect(manager.validateNickname(1234).valid).toBe(false);

    const valid = manager.validateNickname('  NeonPilot  ');
    expect(valid.valid).toBe(true);
    expect(valid.nickname).toBe('NeonPilot');
  });

  it('creates room with valid host and constraints', () => {
    const res = manager.createRoom('socket_host_1', 'CyberHost');
    expect(res.success).toBe(true);
    expect(res.room.code).toHaveLength(6);
    expect(res.room.playerCount).toBe(1);
    expect(res.room.players[0].isHost).toBe(true);
    expect(res.room.players[0].color).toBe('#19E6FF');
    expect(res.room.minPlayers).toBe(2);
    expect(res.room.maxPlayers).toBe(5);
  });

  it('assigns unique colors across 5 joined players', () => {
    const createRes = manager.createRoom('s1', 'P1');
    const code = createRes.room.code;

    const j2 = manager.joinRoom('s2', code, 'P2');
    const j3 = manager.joinRoom('s3', code, 'P3');
    const j4 = manager.joinRoom('s4', code, 'P4');
    const j5 = manager.joinRoom('s5', code, 'P5');

    const colors = [
      createRes.player.color,
      j2.player.color,
      j3.player.color,
      j4.player.color,
      j5.player.color,
    ];

    const uniqueColors = new Set(colors);
    expect(uniqueColors.size).toBe(5);
  });

  it('rejects duplicate nicknames case-insensitively in same room', () => {
    const createRes = manager.createRoom('s1', 'Speedy');
    const code = createRes.room.code;

    const dup1 = manager.joinRoom('s2', code, 'SPEEDY');
    expect(dup1.success).toBe(false);
    expect(dup1.error).toMatch(/already taken/i);

    const dup2 = manager.joinRoom('s2', code, '  speedy  ');
    expect(dup2.success).toBe(false);
    expect(dup2.error).toMatch(/already taken/i);

    const ok = manager.joinRoom('s2', code, 'Fast');
    expect(ok.success).toBe(true);
  });

  it('allows same nickname in different rooms', () => {
    const r1 = manager.createRoom('s1', 'Ghost');
    const r2 = manager.createRoom('s2', 'Ghost');

    expect(r1.success).toBe(true);
    expect(r2.success).toBe(true);
    expect(r1.room.code).not.toBe(r2.room.code);
  });

  it('handles host migration correctly down the list', () => {
    const r = manager.createRoom('s1', 'Host1');
    const code = r.room.code;
    manager.joinRoom('s2', code, 'P2');
    manager.joinRoom('s3', code, 'P3');

    // Host 1 leaves
    const leave1 = manager.leaveRoom('s1');
    expect(leave1.success).toBe(true);
    expect(leave1.hostChanged).toBe(true);
    expect(leave1.newHostId).toBe('s2');
    expect(leave1.room.hostId).toBe('s2');
    expect(leave1.room.players[0].isHost).toBe(true);

    // Host 2 leaves
    const leave2 = manager.leaveRoom('s2');
    expect(leave2.success).toBe(true);
    expect(leave2.hostChanged).toBe(true);
    expect(leave2.newHostId).toBe('s3');
    expect(leave2.room.hostId).toBe('s3');

    // Last player leaves -> room deleted
    const leave3 = manager.leaveRoom('s3');
    expect(leave3.success).toBe(true);
    expect(leave3.roomDeleted).toBe(true);
    expect(manager.getRoom(code)).toBeNull();
  });

  it('handles start race validation rules', () => {
    const r = manager.createRoom('s1', 'Host');
    const code = r.room.code;

    // Fails with only 1 player
    const startFail1 = manager.startRace('s1', code);
    expect(startFail1.success).toBe(false);
    expect(startFail1.error).toMatch(/at least 2 players/i);

    // Join 2nd player
    manager.joinRoom('s2', code, 'Player2');

    // Non-host cannot start
    const startFail2 = manager.startRace('s2', code);
    expect(startFail2.success).toBe(false);
    expect(startFail2.error).toMatch(/only the room host/i);

    // Host starts successfully (enters countdown)
    const startOk = manager.startRace('s1', code);
    expect(startOk.success).toBe(true);
    expect(startOk.room.status).toBe('countdown');
    expect(startOk.passage?.text).toBeTruthy();

    // Cannot start again once in-progress
    const startFail3 = manager.startRace('s1', code);
    expect(startFail3.success).toBe(false);
    expect(startFail3.error).toMatch(/already in progress/i);

    // Cannot join while in-progress
    const joinFail = manager.joinRoom('s3', code, 'LatePlayer');
    expect(joinFail.success).toBe(false);
    expect(joinFail.error).toMatch(/already in progress/i);
  });
});
