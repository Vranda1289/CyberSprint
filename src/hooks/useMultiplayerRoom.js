import { useState, useEffect, useCallback, useRef } from 'react';
import { getSocket, connectSocket, getSocketConfig } from '../services/socket.js';

export function useMultiplayerRoom() {
  const [room, setRoom] = useState(null);
  const [myPlayer, setMyPlayer] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState('connecting'); // 'connected' | 'connecting' | 'disconnected' | 'error' | 'unconfigured'
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  // Phase 2 Race State
  const [roomPhase, setRoomPhase] = useState('waiting'); // 'waiting' | 'countdown' | 'racing' | 'finished'
  const [passage, setPassage] = useState(null);
  const [countdownValue, setCountdownValue] = useState(3);
  const [racers, setRacers] = useState([]);
  const [raceResults, setRaceResults] = useState(null);
  const [raceStartedAtLocal, setRaceStartedAtLocal] = useState(null);
  const [serverElapsedMs, setServerElapsedMs] = useState(0);

  const socketRef = useRef(null);
  const roomRef = useRef(null);
  roomRef.current = room;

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

    const handleDisconnect = () => {
      setConnectionStatus('disconnected');
    };

    const handleConnectError = () => {
      setConnectionStatus('error');
      setIsLoading(false);
      const isLocal =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

      if (isLocal) {
        setError(
          'Cannot connect to multiplayer server at http://localhost:4000. Please make sure the backend is running (run "npm run server" in a separate terminal).'
        );
      } else {
        setError('Cannot connect to multiplayer server. Please verify the backend is running and reachable.');
      }
    };

    const handleRoomCreated = ({ room: newRoom, player }) => {
      setRoom(newRoom);
      setMyPlayer(player);
      setRoomPhase(newRoom.status || 'waiting');
      setPassage(null);
      setRacers([]);
      setRaceResults(null);
      setRaceStartedAtLocal(null);
      setNotice(null);
      setIsLoading(false);
      setError(null);
    };

    const handleRoomJoined = ({ room: newRoom, player }) => {
      setRoom(newRoom);
      setMyPlayer(player);
      setRoomPhase(newRoom.status || 'waiting');
      setPassage(null);
      setRacers([]);
      setRaceResults(null);
      setRaceStartedAtLocal(null);
      setNotice(null);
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

    const handleHostChanged = ({ room: updatedRoom }) => {
      setRoom(updatedRoom);
      if (socket.id) {
        const me = updatedRoom.players.find((p) => p.id === socket.id);
        if (me) {
          setMyPlayer(me);
        }
      }
      setNotice('Host ownership transferred.');
    };

    const handlePlayerLeft = ({ room: updatedRoom, leftPlayer, racers: updatedRacers }) => {
      setRoom(updatedRoom);
      if (updatedRacers) {
        setRacers(updatedRacers);
      }
      if (leftPlayer?.nickname) {
        setNotice(`${leftPlayer.nickname} left the room.`);
      }
    };

    const handleRaceStarting = ({ room: updatedRoom, passage: sharedPassage, racers: initialRacers, countdown }) => {
      setRoom(updatedRoom);
      setPassage(sharedPassage);
      setRacers(initialRacers || []);
      setCountdownValue(countdown ?? 3);
      setRaceResults(null);
      setRaceStartedAtLocal(null);
      setServerElapsedMs(0);
      setNotice(null);
      setError(null);
      setRoomPhase('countdown');
    };

    const handleRaceCountdown = ({ value }) => {
      setCountdownValue(value);
      setRoomPhase('countdown');
    };

    const handleRaceStarted = ({ room: updatedRoom, passage: sharedPassage, racers: initialRacers }) => {
      setRoom(updatedRoom);
      if (sharedPassage) setPassage(sharedPassage);
      if (initialRacers) setRacers(initialRacers);
      setRaceStartedAtLocal(performance.now());
      setServerElapsedMs(0);
      setRoomPhase('racing');
    };

    const handleRaceProgress = ({ racers: updatedRacers, elapsedMs }) => {
      if (updatedRacers) setRacers(updatedRacers);
      if (typeof elapsedMs === 'number') setServerElapsedMs(elapsedMs);
    };

    const handlePlayerFinished = ({ racers: updatedRacers }) => {
      if (updatedRacers) setRacers(updatedRacers);
    };

    const handleRaceFinished = ({
      room: updatedRoom,
      racers: finalRacers,
      winner,
      passage: racePassage,
      reason,
      elapsedMs,
    }) => {
      setRoom(updatedRoom);
      setRacers(finalRacers || []);
      setRaceResults({
        racers: finalRacers || [],
        winner,
        passage: racePassage,
        reason,
        elapsedMs,
      });
      setRoomPhase('finished');
    };

    const handleRaceAborted = ({ room: updatedRoom, reason }) => {
      setRoom(updatedRoom);
      setRoomPhase('waiting');
      setPassage(null);
      setRacers([]);
      setRaceResults(null);
      setRaceStartedAtLocal(null);
      setNotice(reason || 'Race countdown aborted.');
    };

    const handleReturnedToLobby = ({ room: updatedRoom }) => {
      setRoom(updatedRoom);
      if (socket.id) {
        const me = updatedRoom.players.find((p) => p.id === socket.id);
        if (me) setMyPlayer(me);
      }
      setRoomPhase('waiting');
      setPassage(null);
      setRacers([]);
      setRaceResults(null);
      setRaceStartedAtLocal(null);
      setServerElapsedMs(0);
      setNotice(null);
      setError(null);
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
    socket.on('player-left', handlePlayerLeft);
    socket.on('race-starting', handleRaceStarting);
    socket.on('race-countdown', handleRaceCountdown);
    socket.on('race-started', handleRaceStarted);
    socket.on('race-progress', handleRaceProgress);
    socket.on('player-finished', handlePlayerFinished);
    socket.on('race-finished', handleRaceFinished);
    socket.on('race-aborted', handleRaceAborted);
    socket.on('returned-to-lobby', handleReturnedToLobby);
    socket.on('room-error', handleRoomError);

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
      socket.off('player-left', handlePlayerLeft);
      socket.off('race-starting', handleRaceStarting);
      socket.off('race-countdown', handleRaceCountdown);
      socket.off('race-started', handleRaceStarted);
      socket.off('race-progress', handleRaceProgress);
      socket.off('player-finished', handlePlayerFinished);
      socket.off('race-finished', handleRaceFinished);
      socket.off('race-aborted', handleRaceAborted);
      socket.off('returned-to-lobby', handleReturnedToLobby);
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
   * Helper to ensure socket is connected before emitting room operations.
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

      socket.once('connect_error', () => {
        clearTimeout(timer);
        const isLocal =
          typeof window !== 'undefined' &&
          (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

        if (isLocal) {
          reject(
            new Error(
              'Cannot connect to multiplayer server at http://localhost:4000. Please start the backend with "npm run server" in a separate terminal.'
            )
          );
        } else {
          reject(new Error('Cannot connect to multiplayer server. Please verify backend is running and reachable.'));
        }
      });
    });
  }, []);

  /**
   * Create a new room
   */
  const createRoom = useCallback(
    async (nickname) => {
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
    },
    [ensureConnected]
  );

  /**
   * Join an existing room
   */
  const joinRoom = useCallback(
    async (roomCode, nickname) => {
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
    },
    [ensureConnected]
  );

  /**
   * Leave room and clean up local race state
   */
  const leaveRoom = useCallback(() => {
    const socket = socketRef.current;
    if (socket && socket.connected) {
      socket.emit('leave-room');
    }
    setRoom(null);
    setMyPlayer(null);
    setRoomPhase('waiting');
    setPassage(null);
    setRacers([]);
    setRaceResults(null);
    setRaceStartedAtLocal(null);
    setServerElapsedMs(0);
    setNotice(null);
    setError(null);
  }, []);

  /**
   * Start synchronized race (Host only)
   */
  const startRace = useCallback(() => {
    const currentRoom = roomRef.current;
    if (!currentRoom) return;
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      setError('Not connected to server.');
      return;
    }
    setError(null);
    socket.emit('start-race', { roomCode: currentRoom.code }, (response) => {
      if (!response?.success) {
        setError(response?.error || 'Failed to start race.');
      }
    });
  }, []);

  /**
   * Send live typing progress to the authoritative server
   */
  const sendTypingProgress = useCallback(({ credited, keystrokes, correctKeystrokes }) => {
    const currentRoom = roomRef.current;
    const socket = socketRef.current;
    if (!currentRoom || !socket || !socket.connected) return;

    socket.emit('typing-progress', {
      roomCode: currentRoom.code,
      credited,
      keystrokes,
      correctKeystrokes,
    });
  }, []);

  /**
   * Return all players in the room to a fresh lobby for another race (Host only)
   */
  const playAgain = useCallback(() => {
    const currentRoom = roomRef.current;
    if (!currentRoom) return;
    const socket = socketRef.current;
    if (!socket || !socket.connected) {
      setError('Not connected to server.');
      return;
    }
    setError(null);
    socket.emit('play-again', { roomCode: currentRoom.code }, (response) => {
      if (!response?.success) {
        setError(response?.error || 'Failed to return to lobby.');
      }
    });
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const clearNotice = useCallback(() => {
    setNotice(null);
  }, []);

  return {
    room,
    myPlayer,
    isHost,
    connectionStatus,
    isConfigured: socketConfig.isConfigured,
    targetUrl: socketConfig.url,
    error,
    notice,
    isLoading,
    roomPhase,
    isRaceStarting: roomPhase === 'countdown',
    passage,
    countdownValue,
    racers,
    raceResults,
    raceStartedAtLocal,
    serverElapsedMs,
    createRoom,
    joinRoom,
    leaveRoom,
    startRace,
    sendTypingProgress,
    playAgain,
    clearError,
    clearNotice,
    retryConnection,
  };
}
