import React, { useState } from 'react';

export function JoinRoomModal({
  isOpen,
  onClose,
  onJoinRoom,
  isLoading,
  error,
  connectionStatus = 'connected',
  onRetryConnection,
}) {
  const [roomCode, setRoomCode] = useState('');
  const [nickname, setNickname] = useState('');
  const [localError, setLocalError] = useState('');

  if (!isOpen) return null;

  const isConnected = connectionStatus === 'connected';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isConnected) {
      setLocalError('Server connection is offline. Please retry connection first.');
      return;
    }
    const cleanCode = roomCode.trim().toUpperCase();
    const cleanNick = nickname.trim();

    if (!cleanCode) {
      setLocalError('Please enter a room code.');
      return;
    }
    if (cleanCode.length !== 6) {
      setLocalError('Room code must be exactly 6 characters.');
      return;
    }
    if (!cleanNick) {
      setLocalError('Please enter a nickname.');
      return;
    }
    if (cleanNick.length < 2 || cleanNick.length > 16) {
      setLocalError('Nickname must be between 2 and 16 characters.');
      return;
    }

    setLocalError('');
    onJoinRoom(cleanCode, cleanNick);
  };

  const displayError = localError || error;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">JOIN PRIVATE ROOM</h3>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Server Connection Status Banner */}
        <div className={`modal-connection-bar status-${connectionStatus}`}>
          <div className="connection-bar-left">
            <span className={`pulse-dot dot-${connectionStatus}`} />
            <span className="connection-text">
              {connectionStatus === 'connected' && 'SERVER LINK: ONLINE // READY'}
              {connectionStatus === 'connecting' && 'CONNECTING TO MULTIPLAYER SERVER...'}
              {connectionStatus === 'error' && 'SERVER LINK: OFFLINE // UNREACHABLE'}
              {connectionStatus === 'disconnected' && 'SERVER LINK: DISCONNECTED'}
              {connectionStatus === 'unconfigured' && 'BACKEND URL NOT CONFIGURED'}
            </span>
          </div>
          {!isConnected && onRetryConnection && (
            <button
              type="button"
              className="retry-connection-btn"
              onClick={onRetryConnection}
              disabled={connectionStatus === 'connecting'}
            >
              ↻ RETRY
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-group">
            <label htmlFor="join-room-code" className="form-label">
              6-CHARACTER ROOM CODE
            </label>
            <input
              id="join-room-code"
              type="text"
              className="form-input room-code-input"
              placeholder="CS7K2P"
              value={roomCode}
              onChange={(e) => {
                setRoomCode(e.target.value.toUpperCase());
                if (localError) setLocalError('');
              }}
              autoFocus
              maxLength={6}
              disabled={isLoading}
            />
            <span className="form-hint">Ask your friend for their 6-digit room code.</span>
          </div>

          <div className="form-group">
            <label htmlFor="join-nickname" className="form-label">
              CALLSIGN / NICKNAME
            </label>
            <input
              id="join-nickname"
              type="text"
              className="form-input"
              placeholder="e.g. NeonDrifter"
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value);
                if (localError) setLocalError('');
              }}
              maxLength={16}
              disabled={isLoading}
            />
            <span className="form-hint">2 to 16 characters.</span>
          </div>

          {displayError && (
            <div className="modal-error-banner" role="alert">
              <span>⚠</span> {displayError}
            </div>
          )}

          <div className="modal-actions">
            <button
              type="button"
              className="modal-btn modal-btn-secondary"
              onClick={onClose}
              disabled={isLoading}
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="modal-btn modal-btn-primary"
              disabled={isLoading || !roomCode.trim() || !nickname.trim() || !isConnected}
              title={!isConnected ? 'Waiting for successful server connection' : ''}
            >
              {isLoading
                ? 'CONNECTING...'
                : connectionStatus === 'connecting'
                  ? 'CONNECTING TO SERVER...'
                  : !isConnected
                    ? 'SERVER OFFLINE'
                    : 'ENTER LOBBY'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
