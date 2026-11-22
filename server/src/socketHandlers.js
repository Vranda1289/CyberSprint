/**
 * CyberSprint Socket.IO Event Handlers
 */

export function setupSocketHandlers(io, roomManager) {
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

    // 3. Leave Room
    const handleLeave = (callback) => {
      try {
        const result = roomManager.leaveRoom(socket.id);

        if (!result.success) {
          if (typeof callback === 'function') callback({ success: false, error: result.error });
          return;
        }

        socket.leave(result.roomCode);

        if (result.roomDeleted) {
          // Room is deleted, no players left to notify
        } else {
          // Notify remaining players
          io.to(result.roomCode).emit('player-left', {
            room: result.room,
            leftPlayer: result.leftPlayer,
          });

          if (result.hostChanged) {
            io.to(result.roomCode).emit('host-changed', {
              room: result.room,
              newHostId: result.newHostId,
            });
          }

          io.to(result.roomCode).emit('room-updated', { room: result.room });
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
      // In case no arguments or just a callback is passed
      const cb = typeof _ === 'function' ? _ : callback;
      handleLeave(cb);
    });

    // 4. Start Race (Host only)
    socket.on('start-race', ({ roomCode } = {}, callback) => {
      try {
        const result = roomManager.startRace(socket.id, roomCode);

        if (!result.success) {
          socket.emit('room-error', { message: result.error });
          if (typeof callback === 'function') callback({ success: false, error: result.error });
          return;
        }

        // Broadcast race starting event to all players in the room
        io.to(result.roomCode).emit('race-starting', {
          roomCode: result.roomCode,
          room: result.room,
          message: 'Race starting sequence initiated by host!',
        });

        if (typeof callback === 'function') {
          callback({ success: true, room: result.room });
        }
      } catch (err) {
        socket.emit('room-error', { message: 'Internal server error while starting race.' });
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Internal server error while starting race.' });
        }
      }
    });

    // 5. Disconnect
    socket.on('disconnect', () => {
      handleLeave();
    });
  });
}
