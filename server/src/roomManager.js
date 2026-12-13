/**
 * CyberSprint Room & Race Manager
 * Maintains authoritative in-memory active rooms, race state, and rankings.
 */

import { getRandomServerPassage } from './passages.js';

const PLAYER_COLORS = [
  '#19E6FF', // Neon Cyan (Player 1 / Host default)
  '#FF3B5C', // Crimson (Player 2)
  '#9BEA3A', // Lime (Player 3)
  '#FFB020', // Amber (Player 4)
  '#A56BFF', // Violet (Player 5)
];

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 5;
const MIN_WPM_ELAPSED_MS = 2000;

// Code alphabet excluding easily confused characters (0, O, 1, I)
const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Pure server-side WPM calculation.
 */
function calculateServerWpm(credited, elapsedMs, isFinished, finishedAtMs) {
  if (!credited || credited <= 0) return 0;
  const effectiveMs =
    isFinished && finishedAtMs != null
      ? Math.max(1, finishedAtMs)
      : Math.max(elapsedMs, MIN_WPM_ELAPSED_MS);
  const minutes = effectiveMs / 60000;
  const wpm = (credited / 5) / minutes;
  return Math.max(0, Math.round(wpm * 10) / 10);
}

/**
 * Pure server-side accuracy calculation.
 */
function calculateServerAccuracy(keystrokes, correctKeystrokes) {
  if (!keystrokes || keystrokes <= 0) return 100;
  const acc = (correctKeystrokes / keystrokes) * 100;
  return Math.max(0, Math.min(100, Math.round(acc * 10) / 10));
}

export class RoomManager {
  constructor() {
    this.rooms = new Map(); // roomCode -> room object
    this.socketToRoom = new Map(); // socketId -> roomCode
  }

  /**
   * Generates a unique 6-character room code.
   */
  generateRoomCode() {
    let code = '';
    let attempts = 0;
    do {
      code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
      }
      attempts++;
      if (attempts > 1000) {
        throw new Error('Failed to generate unique room code');
      }
    } while (this.rooms.has(code));

    return code;
  }

  /**
   * Validates a nickname.
   */
  validateNickname(nickname) {
    if (typeof nickname !== 'string') {
      return { valid: false, error: 'Nickname must be text.' };
    }
    const trimmed = nickname.trim();
    if (trimmed.length < 2) {
      return { valid: false, error: 'Nickname must be at least 2 characters long.' };
    }
    if (trimmed.length > 16) {
      return { valid: false, error: 'Nickname must be at most 16 characters long.' };
    }
    return { valid: true, nickname: trimmed };
  }

  /**
   * Pick next available color from the predefined palette.
   */
  getAvailableColor(players) {
    const usedColors = new Set(players.map((p) => p.color));
    for (const color of PLAYER_COLORS) {
      if (!usedColors.has(color)) return color;
    }
    return PLAYER_COLORS[0];
  }

  /**
   * Clears any active timers attached to a room's race state.
   */
  clearRoomTimers(room) {
    if (!room || !room.race || !room.race.timers) return;
    const { countdown, postWinner, hardCap, broadcast } = room.race.timers;
    if (countdown) clearInterval(countdown);
    if (postWinner) clearTimeout(postWinner);
    if (hardCap) clearTimeout(hardCap);
    if (broadcast) clearTimeout(broadcast);
    room.race.timers = { countdown: null, postWinner: null, hardCap: null, broadcast: null };
  }

  /**
   * Creates a new private room.
   */
  createRoom(hostSocketId, rawNickname) {
    if (this.socketToRoom.has(hostSocketId)) {
      this.leaveRoom(hostSocketId);
    }

    const nickCheck = this.validateNickname(rawNickname);
    if (!nickCheck.valid) {
      return { success: false, error: nickCheck.error };
    }

    const code = this.generateRoomCode();
    const hostPlayer = {
      id: hostSocketId,
      nickname: nickCheck.nickname,
      isHost: true,
      color: PLAYER_COLORS[0],
      joinedAt: Date.now(),
    };

    const room = {
      code,
      hostId: hostSocketId,
      status: 'waiting', // 'waiting' | 'countdown' | 'racing' | 'finished'
      createdAt: Date.now(),
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      players: [hostPlayer],
      previousPassageId: null,
      race: null,
    };

    this.rooms.set(code, room);
    this.socketToRoom.set(hostSocketId, code);

    return { success: true, room: this.sanitizeRoom(room), player: hostPlayer };
  }

  /**
   * Joins an existing room.
   */
  joinRoom(socketId, rawCode, rawNickname) {
    if (!rawCode || typeof rawCode !== 'string') {
      return { success: false, error: 'Room code is required.' };
    }

    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);

    if (!room) {
      return { success: false, error: `Room "${code}" not found. Please check the code.` };
    }

    if (room.status !== 'waiting') {
      return { success: false, error: 'Race is already in progress in this room.' };
    }

    if (room.players.length >= MAX_PLAYERS) {
      return { success: false, error: `Room is full (maximum ${MAX_PLAYERS} players allowed).` };
    }

    const nickCheck = this.validateNickname(rawNickname);
    if (!nickCheck.valid) {
      return { success: false, error: nickCheck.error };
    }

    // Check duplicate nickname (case-insensitive)
    const normalizedNick = nickCheck.nickname.toLowerCase();
    const duplicate = room.players.some((p) => p.nickname.toLowerCase() === normalizedNick);
    if (duplicate) {
      return { success: false, error: `Nickname "${nickCheck.nickname}" is already taken in this room.` };
    }

    // If socket is currently in another room, leave it first
    const existingRoomCode = this.socketToRoom.get(socketId);
    if (existingRoomCode && existingRoomCode !== code) {
      this.leaveRoom(socketId);
    }

    // Check if player is already in this room
    const existingPlayer = room.players.find((p) => p.id === socketId);
    if (existingPlayer) {
      return { success: true, room: this.sanitizeRoom(room), player: existingPlayer };
    }

    const newPlayer = {
      id: socketId,
      nickname: nickCheck.nickname,
      isHost: false,
      color: this.getAvailableColor(room.players),
      joinedAt: Date.now(),
    };

    room.players.push(newPlayer);
    this.socketToRoom.set(socketId, code);

    return { success: true, room: this.sanitizeRoom(room), player: newPlayer };
  }

  /**
   * Handles player departure or socket disconnect across all room states.
   */
  leaveRoom(socketId) {
    const code = this.socketToRoom.get(socketId);
    if (!code) {
      return { success: false, error: 'Player is not in any room.' };
    }

    this.socketToRoom.delete(socketId);
    const room = this.rooms.get(code);
    if (!room) {
      return { success: false, error: 'Room not found.' };
    }

    const playerIndex = room.players.findIndex((p) => p.id === socketId);
    if (playerIndex === -1) {
      return { success: false, error: 'Player not found in room.' };
    }

    const [leftPlayer] = room.players.splice(playerIndex, 1);
    let hostChanged = false;
    let newHostId = null;

    // Room empty -> cleanup timers and delete room immediately
    if (room.players.length === 0) {
      this.clearRoomTimers(room);
      this.rooms.delete(code);
      return {
        success: true,
        roomCode: code,
        roomDeleted: true,
        leftPlayer,
      };
    }

    // Transfer host authority if the leaving player was host
    if (leftPlayer.isHost) {
      room.players[0].isHost = true;
      room.hostId = room.players[0].id;
      hostChanged = true;
      newHostId = room.hostId;
      if (room.race) {
        for (const racer of room.race.racers) {
          racer.isHost = racer.id === newHostId;
        }
      }
    }

    let raceAborted = false;
    let abortReason = null;
    let shouldConcludeRace = false;

    // Handle active countdown departure
    if (room.status === 'countdown' && room.race) {
      room.race.racers = room.race.racers.filter((r) => r.id !== socketId);
      if (room.players.length < MIN_PLAYERS) {
        this.clearRoomTimers(room);
        room.status = 'waiting';
        room.race = null;
        raceAborted = true;
        abortReason = `${leftPlayer.nickname} disconnected during countdown. At least ${MIN_PLAYERS} players are required to race.`;
      }
    }

    // Handle active race departure
    if (room.status === 'racing' && room.race) {
      const racer = room.race.racers.find((r) => r.id === socketId);
      if (racer) {
        racer.disconnected = true;
      }
      this.computeRaceRankings(room.race.racers);

      // If all remaining connected players have already finished, conclude race
      const remainingActiveUnfinished = room.race.racers.filter(
        (r) => !r.disconnected && !r.finished
      );
      if (remainingActiveUnfinished.length === 0) {
        shouldConcludeRace = true;
      }
    }

    return {
      success: true,
      roomCode: code,
      room: this.sanitizeRoom(room),
      racers: room.race ? this.sanitizeRacers(room.race.racers) : null,
      leftPlayer,
      wasHost: leftPlayer.isHost,
      hostChanged,
      newHostId,
      roomDeleted: false,
      raceAborted,
      abortReason,
      shouldConcludeRace,
    };
  }

  /**
   * Initializes a synchronized multiplayer race (Host only).
   * Transitions room status from 'waiting' -> 'countdown'.
   */
  startRace(socketId, rawCode) {
    const code = (rawCode || this.socketToRoom.get(socketId) || '').trim().toUpperCase();
    const room = this.rooms.get(code);

    if (!room) {
      return { success: false, error: 'Room not found.' };
    }

    if (room.hostId !== socketId) {
      return { success: false, error: 'Only the room host can start the race.' };
    }

    if (room.players.length < MIN_PLAYERS) {
      return {
        success: false,
        error: `At least ${MIN_PLAYERS} players are required to start the race (currently ${room.players.length}/${MAX_PLAYERS}).`,
      };
    }

    if (room.status !== 'waiting') {
      return { success: false, error: 'Race is already in progress.' };
    }

    // Generate shared passage on server
    const passage = getRandomServerPassage(room.previousPassageId);
    room.previousPassageId = passage.id;
    room.status = 'countdown';

    const racers = room.players.map((p, idx) => ({
      id: p.id,
      nickname: p.nickname,
      isHost: p.isHost,
      color: p.color,
      laneIndex: idx,
      credited: 0,
      keystrokes: 0,
      correctKeystrokes: 0,
      progressPct: 0,
      wpm: 0,
      accuracy: 100,
      finished: false,
      finishedAtMs: null,
      rank: idx + 1,
      disconnected: false,
    }));

    room.race = {
      passage,
      countdownValue: 3,
      startedAt: null,
      finishedAt: null,
      firstFinisherAt: null,
      conclusionReason: null,
      racers,
      timers: {
        countdown: null,
        postWinner: null,
        hardCap: null,
        broadcast: null,
      },
    };

    return {
      success: true,
      roomCode: code,
      room: this.sanitizeRoom(room),
      passage,
      racers: this.sanitizeRacers(racers),
    };
  }

  /**
   * Transitions a room from 'countdown' -> 'racing' when GO! completes.
   */
  beginRacing(rawCode) {
    const code = (rawCode || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room || room.status !== 'countdown' || !room.race) {
      return null;
    }

    room.status = 'racing';
    room.race.startedAt = Date.now();
    room.race.countdownValue = 'GO!';

    return {
      roomCode: code,
      startedAt: room.race.startedAt,
      room: this.sanitizeRoom(room),
      passage: room.race.passage,
      racers: this.sanitizeRacers(room.race.racers),
    };
  }

  /**
   * Validates and applies a player's typing progress update on the server.
   */
  updatePlayerProgress(socketId, payload = {}) {
    const mappedCode = this.socketToRoom.get(socketId);
    if (!mappedCode) {
      return { success: false, error: 'Player is not in any room.' };
    }

    if (payload.roomCode && payload.roomCode.trim().toUpperCase() !== mappedCode) {
      return { success: false, error: 'Unauthorized room progress update.' };
    }

    const room = this.rooms.get(mappedCode);
    if (!room || room.status !== 'racing' || !room.race) {
      return { success: false, error: 'Race is not currently active.' };
    }

    const racer = room.race.racers.find((r) => r.id === socketId);
    if (!racer || racer.disconnected) {
      return { success: false, error: 'Racer not active in this race.' };
    }

    // Immutable once finished
    if (racer.finished) {
      return {
        success: true,
        roomCode: mappedCode,
        racers: this.sanitizeRacers(room.race.racers),
        newlyFinished: false,
        allConnectedFinished: this.areAllConnectedRacersFinished(room),
      };
    }

    const passageLength = room.race.passage.text.length;

    // Sanitize & validate monotonic progress (server-authoritative bounds)
    const rawCredited = Number(payload.credited);
    if (!Number.isFinite(rawCredited)) {
      return { success: false, error: 'Invalid progress payload.' };
    }

    const nextCredited = Math.max(
      racer.credited,
      Math.min(passageLength, Math.floor(rawCredited))
    );

    const rawKeystrokes = Number(payload.keystrokes);
    const nextKeystrokes = Number.isFinite(rawKeystrokes)
      ? Math.max(racer.keystrokes, nextCredited, Math.floor(rawKeystrokes))
      : Math.max(racer.keystrokes, nextCredited);

    const rawCorrect = Number(payload.correctKeystrokes);
    const nextCorrect = Number.isFinite(rawCorrect)
      ? Math.max(racer.correctKeystrokes, nextCredited, Math.min(nextKeystrokes, Math.floor(rawCorrect)))
      : Math.max(racer.correctKeystrokes, nextCredited);

    const elapsedMs = Math.max(0, Date.now() - room.race.startedAt);
    let newlyFinished = false;
    let isFirstFinisher = false;

    racer.credited = nextCredited;
    racer.keystrokes = nextKeystrokes;
    racer.correctKeystrokes = nextCorrect;
    racer.progressPct =
      passageLength > 0
        ? Math.min(100, Math.round((nextCredited / passageLength) * 1000) / 10)
        : 100;

    if (nextCredited >= passageLength && !racer.finished) {
      racer.finished = true;
      racer.finishedAtMs = Math.max(1, elapsedMs);
      racer.progressPct = 100;
      newlyFinished = true;
      if (room.race.firstFinisherAt === null) {
        room.race.firstFinisherAt = Date.now();
        isFirstFinisher = true;
      }
    }

    racer.wpm = calculateServerWpm(
      racer.credited,
      elapsedMs,
      racer.finished,
      racer.finishedAtMs
    );
    racer.accuracy = calculateServerAccuracy(racer.keystrokes, racer.correctKeystrokes);

    this.computeRaceRankings(room.race.racers);

    return {
      success: true,
      roomCode: mappedCode,
      racer: { ...racer },
      racers: this.sanitizeRacers(room.race.racers),
      elapsedMs,
      newlyFinished,
      isFirstFinisher,
      allConnectedFinished: this.areAllConnectedRacersFinished(room),
    };
  }

  /**
   * Computes live & final rankings across all racers in a race.
   * 1. Finishers sorted by finishedAtMs ASC (tie: laneIndex ASC)
   * 2. Connected unfinished sorted by credited DESC (tie: laneIndex ASC)
   * 3. Disconnected unfinished sorted by credited DESC (tie: laneIndex ASC)
   */
  computeRaceRankings(racers) {
    const sorted = [...racers].sort((a, b) => {
      if (a.finished && b.finished) {
        if (a.finishedAtMs !== b.finishedAtMs) return a.finishedAtMs - b.finishedAtMs;
        return a.laneIndex - b.laneIndex;
      }
      if (a.finished !== b.finished) return a.finished ? -1 : 1;

      if (a.disconnected !== b.disconnected) return a.disconnected ? 1 : -1;

      if (b.credited !== a.credited) return b.credited - a.credited;
      return a.laneIndex - b.laneIndex;
    });

    sorted.forEach((r, idx) => {
      r.rank = idx + 1;
    });

    return sorted;
  }

  /**
   * Checks whether all connected racers have completed the passage.
   */
  areAllConnectedRacersFinished(room) {
    if (!room || !room.race) return false;
    const connected = room.race.racers.filter((r) => !r.disconnected);
    return connected.length > 0 && connected.every((r) => r.finished);
  }

  /**
   * Concludes an active race and freezes leaderboard results.
   */
  concludeRace(rawCode, reason = 'ALL_FINISHED') {
    const code = (rawCode || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room || !room.race || room.status === 'finished') {
      return null;
    }

    this.clearRoomTimers(room);
    room.status = 'finished';
    room.race.finishedAt = Date.now();
    room.race.conclusionReason = reason;

    const elapsedMs = room.race.startedAt
      ? Math.max(0, room.race.finishedAt - room.race.startedAt)
      : 0;

    // Finalize WPM for any unfinished racers using final elapsed time
    for (const racer of room.race.racers) {
      if (!racer.finished) {
        racer.wpm = calculateServerWpm(racer.credited, elapsedMs, false, null);
      }
    }

    const ranked = this.computeRaceRankings(room.race.racers);
    const sanitizedRacers = this.sanitizeRacers(ranked);
    const winner = sanitizedRacers[0] || null;

    return {
      roomCode: code,
      room: this.sanitizeRoom(room),
      racers: sanitizedRacers,
      winner,
      passage: room.race.passage,
      reason,
      elapsedMs,
    };
  }

  /**
   * Resets a finished room back to a fresh waiting lobby (Host only).
   */
  playAgain(socketId, rawCode) {
    const code = (rawCode || this.socketToRoom.get(socketId) || '').trim().toUpperCase();
    const room = this.rooms.get(code);

    if (!room) {
      return { success: false, error: 'Room not found.' };
    }

    if (room.hostId !== socketId) {
      return { success: false, error: 'Only the room host can return the room to lobby.' };
    }

    if (room.status === 'countdown' || room.status === 'racing') {
      return { success: false, error: 'Cannot reset room while a race is actively running.' };
    }

    this.clearRoomTimers(room);
    room.status = 'waiting';
    room.race = null;

    return {
      success: true,
      roomCode: code,
      room: this.sanitizeRoom(room),
    };
  }

  /**
   * Get room object by code (internal).
   */
  getRawRoom(code) {
    if (!code) return null;
    return this.rooms.get(code.trim().toUpperCase()) || null;
  }

  /**
   * Get sanitized room by code.
   */
  getRoom(code) {
    const room = this.getRawRoom(code);
    return room ? this.sanitizeRoom(room) : null;
  }

  /**
   * Get sanitized room by socketId.
   */
  getRoomBySocketId(socketId) {
    const code = this.socketToRoom.get(socketId);
    if (!code) return null;
    return this.getRoom(code);
  }

  /**
   * Returns active rooms count.
   */
  getActiveRoomCount() {
    return this.rooms.size;
  }

  /**
   * Sanitize racers for client consumption.
   */
  sanitizeRacers(racers) {
    return racers.map((r) => ({
      id: r.id,
      nickname: r.nickname,
      isHost: r.isHost,
      color: r.color,
      laneIndex: r.laneIndex,
      credited: r.credited,
      progressPct: r.progressPct,
      wpm: r.wpm,
      accuracy: r.accuracy,
      finished: r.finished,
      finishedAtMs: r.finishedAtMs,
      rank: r.rank,
      disconnected: r.disconnected,
    }));
  }

  /**
   * Sanitize room data for client consumption.
   */
  sanitizeRoom(room) {
    return {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      createdAt: room.createdAt,
      minPlayers: room.minPlayers,
      maxPlayers: room.maxPlayers,
      playerCount: room.players.length,
      players: room.players.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        isHost: p.isHost,
        color: p.color,
        joinedAt: p.joinedAt,
      })),
    };
  }
}
