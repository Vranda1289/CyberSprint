import React, { useState } from 'react';

export function WaitingLobby({
  room,
  myPlayer,
  isHost,
  connectionStatus,
  error,
  notice,
  isRaceStarting,
  onStartRace,
  onLeaveRoom,
}) {
  const [copied, setCopied] = useState(false);

  if (!room) return null;

  const players = room.players || [];
  const maxPlayers = room.maxPlayers || 5;
  const minPlayers = room.minPlayers || 2;
  const playerCount = players.length;
  const canStart = isHost && playerCount >= minPlayers && !isRaceStarting && room.status === 'waiting';

  const handleCopyCode = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(room.code);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = room.code;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy room code:', err);
    }
  };

  const emptySlotsCount = Math.max(0, maxPlayers - playerCount);
  const emptySlots = Array.from({ length: emptySlotsCount }, (_, i) => i + playerCount + 1);

  return (
    <div className="lobby-container">
      {/* Top Header Card */}
      <div className="lobby-header-card">
        <div className="lobby-room-info">
          <span className="lobby-label">TRANSMISSION FREQUENCY // PRIVATE ROOM</span>
          <div className="lobby-code-display">
            <span className="room-code-badge" data-testid="room-code">{room.code}</span>
            <button
              type="button"
              className={`copy-code-btn ${copied ? 'copied' : ''}`}
              onClick={handleCopyCode}
              title="Copy room code to clipboard"
            >
              {copied ? '✓ COPIED!' : '📋 COPY CODE'}
            </button>
          </div>
        </div>

        <div className="lobby-meta-stats">
          <div className="stat-box">
            <span className="lobby-label">CONNECTED PILOTS</span>
            <span className="stat-value slots-highlight" data-testid="player-count">
              {playerCount} / {maxPlayers}
            </span>
          </div>

          <div className="stat-box">
            <span className="lobby-label">SERVER LINK</span>
            <div className="connection-indicator">
              <span className={`pulse-dot dot-${connectionStatus}`} />
              <span>{connectionStatus.toUpperCase()}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Launching banner during brief transition */}
      {isRaceStarting && (
        <div className="lobby-status-banner launching" role="status">
          <span>🚀</span>
          <span>SYNCHRONIZING GRID... LAUNCHING RACE SEQUENCE!</span>
        </div>
      )}

      {/* Informational Notice */}
      {notice && (
        <div className="lobby-status-banner warning" role="status">
          <span>ℹ</span>
          <span>{notice}</span>
        </div>
      )}

      {/* Error banner if any */}
      {error && (
        <div className="modal-error-banner" role="alert">
          <span>⚠</span> {error}
        </div>
      )}

      {/* Connected Players Section */}
      <div className="lobby-players-section">
        <div className="section-title-bar">
          <span className="section-label">CONNECTED RACERS ({playerCount}/{maxPlayers})</span>
          {playerCount < minPlayers && (
            <span className="text-muted" style={{ fontFamily: 'var(--font-code)', fontSize: '0.8rem' }}>
              Minimum {minPlayers} players needed to launch race
            </span>
          )}
        </div>

        <div className="players-grid">
          {players.map((p, index) => {
            const isMe = myPlayer && p.id === myPlayer.id;
            return (
              <div
                key={p.id || index}
                className={`player-slot-card occupied ${isMe ? 'is-me' : ''}`}
                style={{ '--player-accent': p.color }}
              >
                <div className="player-card-header">
                  <div className="player-badge-group">
                    {p.isHost && <span className="badge-host">👑 HOST</span>}
                    {isMe && <span className="badge-you">YOU</span>}
                  </div>
                  <span
                    className="player-color-dot"
                    style={{ backgroundColor: p.color, color: p.color }}
                  />
                </div>

                <div className="player-card-body">
                  <div className="player-avatar-car">
                    <span style={{ color: p.color, fontSize: '1.2rem' }}>🏎</span>
                  </div>
                  <div className="player-name-block">
                    <span className="player-nickname">{p.nickname}</span>
                    <span className="player-status-tag">
                      {p.isHost ? 'ROOM HOST' : 'READY TO RACE'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}

          {emptySlots.map((slotNum) => (
            <div key={`empty-${slotNum}`} className="player-slot-card is-empty">
              <div className="empty-slot-content">
                <span className="empty-slot-icon">＋</span>
                <span>SLOT {slotNum} — WAITING FOR PILOT</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Lobby Footer & Controls */}
      <div className="lobby-footer">
        {isHost ? (
          playerCount < minPlayers ? (
            <div className="lobby-status-banner warning">
              <span>⏳</span>
              <span>
                WAITING FOR OPPONENTS: Need at least {minPlayers} players to initiate race. Share room code <strong>{room.code}</strong> with your friends!
              </span>
            </div>
          ) : (
            <div className="lobby-status-banner ready">
              <span>✓</span>
              <span>
                GRID READY: All requirements met! Click START RACE below whenever you are ready.
              </span>
            </div>
          )
        ) : (
          <div className="lobby-status-banner waiting">
            <span className="pulse-dot" />
            <span>
              WAITING FOR HOST: The room host will initiate the race countdown when all rivals join...
            </span>
          </div>
        )}

        <div className="lobby-control-buttons">
          <button
            type="button"
            className="leave-room-btn"
            onClick={onLeaveRoom}
          >
            ← LEAVE LOBBY
          </button>

          {isHost && (
            <button
              type="button"
              className="start-multiplayer-race-btn"
              disabled={!canStart}
              onClick={onStartRace}
              title={
                playerCount < minPlayers
                  ? `Need at least ${minPlayers} players to start`
                  : 'Launch the multiplayer race'
              }
            >
              <span>{isRaceStarting ? 'LAUNCHING...' : 'START RACE'}</span>
              <span>▶</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
