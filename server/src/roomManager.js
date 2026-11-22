/**
 * CyberSprint Room Manager
 * Maintains in-memory active rooms for multiplayer lobbies.
 */

const PLAYER_COLORS = [
  '#19E6FF', // Neon Cyan (Player 1 / Host default)
  '#FF3B5C', // Crimson (Player 2)
  '#9BEA3A', // Lime (Player 3)
  '#FFB020', // Amber (Player 4)
  '#A56BFF', // Violet (Player 5)
];

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 5;

// Code alphabet excluding easily confused characters (0, O, 1, I)
const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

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
   * Creates a new private room.
   */
  createRoom(hostSocketId, rawNickname) {
    // If socket is already in another room, leave it first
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
      status: 'waiting', // 'waiting' | 'in-progress'
      createdAt: Date.now(),
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      players: [hostPlayer],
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
   * Handles player departure or socket disconnect.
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

    if (room.players.length === 0) {
      // Room empty - delete immediately
      this.rooms.delete(code);
      return {
        success: true,
        roomCode: code,
        roomDeleted: true,
        leftPlayer,
      };
    }

    // If leaving player was host, transfer host to next connected player
    if (leftPlayer.isHost) {
      room.players[0].isHost = true;
      room.hostId = room.players[0].id;
      hostChanged = true;
      newHostId = room.hostId;
    }

    return {
      success: true,
      roomCode: code,
      room: this.sanitizeRoom(room),
      leftPlayer,
      wasHost: leftPlayer.isHost,
      hostChanged,
      newHostId,
      roomDeleted: false,
    };
  }

  /**
   * Starts race in a room (host only).
   */
  startRace(socketId, rawCode) {
    const code = (rawCode || this.socketToRoom.get(socketId) || '').toUpperCase();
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

    room.status = 'in-progress';

    return {
      success: true,
      roomCode: code,
      room: this.sanitizeRoom(room),
    };
  }

  /**
   * Get room by code.
   */
  getRoom(code) {
    if (!code) return null;
    const room = this.rooms.get(code.toUpperCase());
    return room ? this.sanitizeRoom(room) : null;
  }

  /**
   * Get room by socketId.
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
