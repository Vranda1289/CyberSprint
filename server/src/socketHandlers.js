/**
 * CyberSprint Socket.IO Event Handlers
 * Authoritative multiplayer room, synchronized countdown, live race, and results handlers.
 */

const DEFAULT_OPTIONS = {
  countdownStepMs: 1000,
  postWinnerWindowMs: 20000,
  raceHardCapMs: 120000,
  broadcastThrottleMs: 50,
};

export function setupSocketHandlers(io, roomManager, userOptions = {}) {
  const options = { ...DEFAULT_OPTIONS, ...userOptions };

  /**
   * Helper to finalize and broadcast race conclusion safely once.
   */
  const finalizeAndBroadcastRace = (roomCode, reason) => {
    const conclusion = roomManager.concludeRace(roomCode, reason);
    if (!conclusion) return;

    io.to(conclusion.roomCode).emit('race-finished', {
      roomCode: conclusion.roomCode,
      room: conclusion.room,
      racers: conclusion.racers,
      winner: conclusion.winner,
      passage: conclusion.passage,
      reason: conclusion.reason,
      elapsedMs: conclusion.elapsedMs,
    });
    io.to(conclusion.roomCode).emit('room-updated', { room: conclusion.room });
  };

  /**
   * Throttled live race progress broadcaster per room.
   */
  const scheduleProgressBroadcast = (roomCode, immediate = false) => {
    const rawRoom = roomManager.getRawRoom(roomCode);
    if (!rawRoom || !rawRoom.race || rawRoom.status !== 'racing') return;

    const emitNow = () => {
      if (!rawRoom.race || rawRoom.status !== 'racing') return;
      if (rawRoom.race.timers.broadcast) {
        clearTimeout(rawRoom.race.timers.broadcast);
        rawRoom.race.timers.broadcast = null;
      }
      const elapsedMs = rawRoom.race.startedAt
        ? Math.max(0, Date.now() - rawRoom.race.startedAt)
        : 0;
      io.to(roomCode).emit('race-progress', {
        roomCode,
        racers: roomManager.sanitizeRacers(rawRoom.race.racers),
        elapsedMs,
      });
    };

    if (immediate || options.broadcastThrottleMs <= 0) {
      emitNow();
      return;
    }

    if (!rawRoom.race.timers.broadcast) {
      rawRoom.race.timers.broadcast = setTimeout(emitNow, options.broadcastThrottleMs);
    }
  };

  io.on('connection', (socket) => {
    // 1. Create Room
    socket.on('create-room', ({ nickname } = {}, callback) => {
      try {
        const result = roomManager.createRoom(socket.id, nickname);

        if (!result.success) {
          socket.emit('room-error', { message: result.error });
          if (typeof callback === 'function') callback({ success: false, error: result.error });
          return;
        }

        socket.join(result.room.code);
        socket.emit('room-created', { room: result.room, player: result.player });

        if (typeof callback === 'function') {
          callback({ success: true, room: result.room, player: result.player });
        }
      } catch (err) {
        socket.emit('room-error', { message: 'Internal server error while creating room.' });
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Internal server error while creating room.' });
        }
      }
    });

    // 2. Join Room
    socket.on('join-room', ({ roomCode, nickname } = {}, callback) => {
      try {
        const result = roomManager.joinRoom(socket.id, roomCode, nickname);

        if (!result.success) {
          socket.emit('room-error', { message: result.error });
          if (typeof callback === 'function') callback({ success: false, error: result.error });
          return;
        }

        socket.join(result.room.code);

        // Notify joining player
        socket.emit('room-joined', { room: result.room, player: result.player });

        // Notify everyone else in the room
        socket.to(result.room.code).emit('player-joined', {
          room: result.room,
          player: result.player,
        });

        // Broadcast room state update to all in the room
        io.to(result.room.code).emit('room-updated', { room: result.room });

        if (typeof callback === 'function') {
          callback({ success: true, room: result.room, player: result.player });
        }
      } catch (err) {
        socket.emit('room-error', { message: 'Internal server error while joining room.' });
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Internal server error while joining room.' });
        }
      }
    });

    // 3. Leave Room & Disconnect Handling
    const handleLeave = (callback) => {
      try {
        const result = roomManager.leaveRoom(socket.id);

        if (!result.success) {
          if (typeof callback === 'function') callback({ success: false, error: result.error });
          return;
        }

        socket.leave(result.roomCode);

        if (!result.roomDeleted) {
          io.to(result.roomCode).emit('player-left', {
            room: result.room,
            leftPlayer: result.leftPlayer,
            racers: result.racers,
          });

          if (result.hostChanged) {
            io.to(result.roomCode).emit('host-changed', {
              room: result.room,
              newHostId: result.newHostId,
            });
          }

          if (result.raceAborted) {
            io.to(result.roomCode).emit('race-aborted', {
              roomCode: result.roomCode,
              room: result.room,
              reason: result.abortReason,
            });
          }

          if (result.racers && !result.raceAborted && !result.shouldConcludeRace) {
            const rawRoom = roomManager.getRawRoom(result.roomCode);
            const elapsedMs = rawRoom?.race?.startedAt
              ? Math.max(0, Date.now() - rawRoom.race.startedAt)
              : 0;
            io.to(result.roomCode).emit('race-progress', {
              roomCode: result.roomCode,
              racers: result.racers,
              elapsedMs,
            });
          }

          io.to(result.roomCode).emit('room-updated', { room: result.room });

          if (result.shouldConcludeRace) {
            finalizeAndBroadcastRace(result.roomCode, 'OPPONENT_DISCONNECTED');
          }
        }

        if (typeof callback === 'function') {
          callback({ success: true });
        }
      } catch (err) {
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Internal server error while leaving room.' });
        }
      }
    };

    socket.on('leave-room', (_, callback) => {
      const cb = typeof _ === 'function' ? _ : callback;
      handleLeave(cb);
    });

    // 4. Start Race (Host only) — Synchronized Countdown & Shared Passage
    socket.on('start-race', ({ roomCode } = {}, callback) => {
      try {
        const result = roomManager.startRace(socket.id, roomCode);

        if (!result.success) {
          socket.emit('room-error', { message: result.error });
          if (typeof callback === 'function') callback({ success: false, error: result.error });
          return;
        }

        const code = result.roomCode;
        const rawRoom = roomManager.getRawRoom(code);

        // Transition all clients immediately to the race screen in 'countdown' phase
        io.to(code).emit('race-starting', {
          roomCode: code,
          room: result.room,
          passage: result.passage,
          racers: result.racers,
          countdown: 3,
          message: 'Race starting sequence initiated by host!',
        });

        io.to(code).emit('race-countdown', {
          roomCode: code,
          value: 3,
        });

        io.to(code).emit('room-updated', { room: result.room });

        // Server-controlled countdown sequence: 3 -> 2 -> 1 -> GO! -> Racing
        let step = 3;
        rawRoom.race.timers.countdown = setInterval(() => {
          const currentRoom = roomManager.getRawRoom(code);
          if (!currentRoom || !currentRoom.race || currentRoom.status !== 'countdown') {
            clearInterval(rawRoom.race?.timers?.countdown);
            return;
          }

          step -= 1;
          if (step > 0) {
            currentRoom.race.countdownValue = step;
            io.to(code).emit('race-countdown', { roomCode: code, value: step });
          } else if (step === 0) {
            currentRoom.race.countdownValue = 'GO!';
            io.to(code).emit('race-countdown', { roomCode: code, value: 'GO!' });
          } else {
            clearInterval(currentRoom.race.timers.countdown);
            currentRoom.race.timers.countdown = null;

            const started = roomManager.beginRacing(code);
            if (!started) return;

            io.to(code).emit('race-started', {
              roomCode: code,
              startedAt: started.startedAt,
              room: started.room,
              passage: started.passage,
              racers: started.racers,
            });
            io.to(code).emit('room-updated', { room: started.room });

            // Hard cap failsafe timer
            currentRoom.race.timers.hardCap = setTimeout(() => {
              finalizeAndBroadcastRace(code, 'HARD_CAP_EXPIRED');
            }, options.raceHardCapMs);
          }
        }, options.countdownStepMs);

        if (typeof callback === 'function') {
          callback({
            success: true,
            room: result.room,
            passage: result.passage,
            racers: result.racers,
          });
        }
      } catch (err) {
        socket.emit('room-error', { message: 'Internal server error while starting race.' });
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Internal server error while starting race.' });
        }
      }
    });

    // 5. Typing Progress Update (Authoritative Server Validation & Broadcast)
    socket.on('typing-progress', (payload = {}, callback) => {
      try {
        const result = roomManager.updatePlayerProgress(socket.id, payload);

        if (!result.success) {
          if (typeof callback === 'function') callback({ success: false, error: result.error });
          return;
        }

        if (result.newlyFinished) {
          scheduleProgressBroadcast(result.roomCode, true);

          io.to(result.roomCode).emit('player-finished', {
            roomCode: result.roomCode,
            playerId: socket.id,
            racer: result.racer,
            racers: result.racers,
          });

          if (result.allConnectedFinished) {
            finalizeAndBroadcastRace(result.roomCode, 'ALL_FINISHED');
          } else if (result.isFirstFinisher) {
            const rawRoom = roomManager.getRawRoom(result.roomCode);
            if (rawRoom && rawRoom.race && !rawRoom.race.timers.postWinner) {
              rawRoom.race.timers.postWinner = setTimeout(() => {
                finalizeAndBroadcastRace(result.roomCode, 'POST_WINNER_WINDOW_EXPIRED');
              }, options.postWinnerWindowMs);
            }
          }
        } else {
          scheduleProgressBroadcast(result.roomCode, false);
        }

        if (typeof callback === 'function') {
          callback({ success: true });
        }
      } catch (err) {
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Internal server error while updating progress.' });
        }
      }
    });

    // 6. Play Again / Return to Fresh Lobby (Host only)
    socket.on('play-again', ({ roomCode } = {}, callback) => {
      try {
        const result = roomManager.playAgain(socket.id, roomCode);

        if (!result.success) {
          socket.emit('room-error', { message: result.error });
          if (typeof callback === 'function') callback({ success: false, error: result.error });
          return;
        }

        io.to(result.roomCode).emit('returned-to-lobby', {
          roomCode: result.roomCode,
          room: result.room,
        });
        io.to(result.roomCode).emit('room-updated', { room: result.room });

        if (typeof callback === 'function') {
          callback({ success: true, room: result.room });
        }
      } catch (err) {
        socket.emit('room-error', { message: 'Internal server error while resetting room.' });
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Internal server error while resetting room.' });
        }
      }
    });

    // 7. Disconnect
    socket.on('disconnect', () => {
      handleLeave();
    });
  });
}
