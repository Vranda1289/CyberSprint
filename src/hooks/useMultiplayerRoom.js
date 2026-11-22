import { useState, useEffect, useCallback, useRef } from 'react';
import { getSocket, connectSocket, disconnectSocket, getSocketConfig } from '../services/socket.js';

export function useMultiplayerRoom() {
  const [room, setRoom] = useState(null);
  const [myPlayer, setMyPlayer] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState('connecting'); // 'connected' | 'connecting' | 'disconnected' | 'error' | 'unconfigured'
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRaceStarting, setIsRaceStarting] = useState(false);

  const socketRef = useRef(null);
  const socketConfig = getSocketConfig();

  // Compute if current user is host
  const isHost = Boolean(room && myPlayer && (room.hostId === myPlayer.id || myPlayer.isHost));

  // Initialize socket & event listeners
  useEffect(() => {
    const config = getSocketConfig();

    if (!config.isConfigured) {
      setConnectionStatus('unconfigured');
      setError(config.error);
      return;
    }

    const socket = getSocket();
    if (!socket) {
      setConnectionStatus('unconfigured');
      setError(config.error);
      return;
    }

    socketRef.current = socket;

    const handleConnect = () => {
      setConnectionStatus('connected');
      setError(null);
    };

    const handleDisconnect = (reason) => {
      setConnectionStatus('disconnected');
    };

    const handleConnectError = (err) => {
      setConnectionStatus('error');
      setIsLoading(false);
      const isLocal = typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

      if (isLocal) {
        setError('Cannot connect to multiplayer server at http://localhost:4000. Please make sure the backend is running (run "npm run server" in a separate terminal).');
      } else {
        setError('Cannot connect to multiplayer server. Please verify the backend is running and reachable.');
      }
    };

    const handleRoomCreated = ({ room: newRoom, player }) => {
      setRoom(newRoom);
      setMyPlayer(player);
      setIsLoading(false);
      setError(null);
    };

    const handleRoomJoined = ({ room: newRoom, player }) => {
      setRoom(newRoom);
      setMyPlayer(player);
      setIsLoading(false);
      setError(null);
    };

    const handleRoomUpdated = ({ room: updatedRoom }) => {
      setRoom(updatedRoom);
      if (socket.id) {
        const me = updatedRoom.players.find((p) => p.id === socket.id);
        if (me) {
          setMyPlayer(me);
        }
      }
    };

    const handleHostChanged = ({ room: updatedRoom, newHostId }) => {
      setRoom(updatedRoom);
      if (socket.id) {
        const me = updatedRoom.players.find((p) => p.id === socket.id);
        if (me) {
          setMyPlayer(me);
        }
      }
    };

    const handleRaceStarting = ({ roomCode, message }) => {
      setIsRaceStarting(true);
    };

    const handleRoomError = ({ message }) => {
      setError(message || 'An error occurred.');
      setIsLoading(false);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.on('room-created', handleRoomCreated);
    socket.on('room-joined', handleRoomJoined);
    socket.on('room-updated', handleRoomUpdated);
    socket.on('host-changed', handleHostChanged);
    socket.on('race-starting', handleRaceStarting);
    socket.on('room-error', handleRoomError);

    // Proactively connect so status is ready before user creates a room
    if (!socket.connected) {
      setConnectionStatus('connecting');
      socket.connect();
    } else {
      setConnectionStatus('connected');
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.off('room-created', handleRoomCreated);
      socket.off('room-joined', handleRoomJoined);
      socket.off('room-updated', handleRoomUpdated);
      socket.off('host-changed', handleHostChanged);
      socket.off('race-starting', handleRaceStarting);
      socket.off('room-error', handleRoomError);
    };
  }, []);

  /**
   * Re-attempts connection to the multiplayer backend.
   */
  const retryConnection = useCallback(() => {
    const config = getSocketConfig();
    if (!config.isConfigured) {
      setError(config.error);
      setConnectionStatus('unconfigured');
      return;
    }

    setError(null);
    setConnectionStatus('connecting');

    try {
      const socket = connectSocket();
      if (socket.connected) {
        setConnectionStatus('connected');
      }
    } catch (err) {
      setConnectionStatus('error');
      setError(err.message);
    }
  }, []);

  /**
   * Helper to ensure socket is connected before emitting room operations
   */
  const ensureConnected = useCallback(() => {
    const config = getSocketConfig();
    if (!config.isConfigured) {
      return Promise.reject(new Error(config.error));
    }

    const socket = connectSocket();
    if (socket.connected) {
      return Promise.resolve(socket);
    }

    setConnectionStatus('connecting');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Connection timed out. Server unreachable.'));
      }, 7000);

      socket.once('connect', () => {
        clearTimeout(timer);
        resolve(socket);
      });

      socket.once('connect_error', (err) => {
        clearTimeout(timer);
        const isLocal = typeof window !== 'undefined' &&
          (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

        if (isLocal) {
          reject(new Error('Cannot connect to multiplayer server at http://localhost:4000. Please start the backend with "npm run server" in a separate terminal.'));
        } else {
          reject(new Error('Cannot connect to multiplayer server. Please verify backend is running and reachable.'));
        }
      });
    });
  }, []);

  /**
   * Create a new room
   */
  const createRoom = useCallback(async (nickname) => {
    setError(null);
    setIsLoading(true);
    try {
      const socket = await ensureConnected();
      socket.emit('create-room', { nickname }, (response) => {
        setIsLoading(false);
        if (!response?.success) {
          setError(response?.error || 'Failed to create room.');
        }
      });
    } catch (err) {
      setIsLoading(false);
      setConnectionStatus('error');
      setError(err.message || 'Failed to connect to multiplayer server.');
    }
  }, [ensureConnected]);

  /**
   * Join an existing room
   */
  const joinRoom = useCallback(async (roomCode, nickname) => {
    setError(null);
    setIsLoading(true);
    try {
      const socket = await ensureConnected();
      socket.emit('join-room', { roomCode, nickname }, (response) => {
        setIsLoading(false);
        if (!response?.success) {
          setError(response?.error || 'Failed to join room.');
        }
      });
    } catch (err) {
      setIsLoading(false);
      setConnectionStatus('error');
      setError(err.message || 'Failed to connect to multiplayer server.');
    }
  }, [ensureConnected]);

  /**
   * Leave room
   */
  const leaveRoom = useCallback(() => {
    const socket = socketRef.current;
    if (socket && socket.connected) {
      socket.emit('leave-room');
    }
    setRoom(null);
    setMyPlayer(null);
    setIsRaceStarting(false);
    setError(null);
  }, []);

  /**
   * Start race (Host only)
   */
  const startRace = useCallback(() => {
    if (!room) return;
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      setError('Not connected to server.');
      return;
    }
    socket.emit('start-race', { roomCode: room.code }, (response) => {
      if (!response?.success) {
        setError(response?.error || 'Failed to start race.');
      }
    });
  }, [room]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    room,
    myPlayer,
    isHost,
    connectionStatus,
    isConfigured: socketConfig.isConfigured,
    targetUrl: socketConfig.url,
    error,
    isLoading,
    isRaceStarting,
    createRoom,
    joinRoom,
    leaveRoom,
    startRace,
    clearError,
    retryConnection,
  };
}
