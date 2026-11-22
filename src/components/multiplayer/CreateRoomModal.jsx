import React, { useState } from 'react';

export function CreateRoomModal({
  isOpen,
  onClose,
  onCreateRoom,
  isLoading,
  error,
  connectionStatus = 'connected',
  onRetryConnection,
}) {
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
    const trimmed = nickname.trim();
    if (!trimmed) {
      setLocalError('Please enter a nickname.');
      return;
    }
    if (trimmed.length < 2) {
      setLocalError('Nickname must be at least 2 characters.');
      return;
    }
    if (trimmed.length > 16) {
      setLocalError('Nickname must be 16 characters or less.');
      return;
    }
    setLocalError('');
    onCreateRoom(trimmed);
  };

  const displayError = localError || error;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">CREATE PRIVATE ROOM</h3>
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
            <label htmlFor="create-nickname" className="form-label">
              CALLSIGN / NICKNAME
            </label>
            <input
              id="create-nickname"
              type="text"
              className="form-input"
              placeholder="e.g. CyberRacer"
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value);
                if (localError) setLocalError('');
              }}
              autoFocus
              maxLength={16}
              disabled={isLoading}
            />
            <span className="form-hint">2 to 16 characters. This will be your pilot callsign.</span>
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
              disabled={isLoading || !nickname.trim() || !isConnected}
              title={!isConnected ? 'Waiting for successful server connection' : ''}
            >
              {isLoading
                ? 'CREATING ROOM...'
                : connectionStatus === 'connecting'
                  ? 'CONNECTING TO SERVER...'
                  : !isConnected
                    ? 'SERVER OFFLINE'
                    : 'CREATE & ENTER LOBBY'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
