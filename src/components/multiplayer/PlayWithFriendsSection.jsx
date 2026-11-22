import React from 'react';

export function PlayWithFriendsSection({
  onCreateRoomClick,
  onJoinRoomClick,
  connectionStatus = 'connected',
  onRetryConnection,
}) {
  return (
    <div className="play-with-friends-section">
      <div className="friends-header">
        <h2 className="friends-title">
          <span>⚡</span> PLAY WITH FRIENDS
        </h2>
        <div className="friends-header-badges">
          <div className={`friends-server-status status-${connectionStatus}`}>
            <span className={`pulse-dot dot-${connectionStatus}`} />
            <span className="server-status-label">
              {connectionStatus === 'connected' && 'SERVER: ONLINE'}
              {connectionStatus === 'connecting' && 'SERVER: CONNECTING'}
              {connectionStatus === 'error' && 'SERVER: OFFLINE'}
              {connectionStatus === 'disconnected' && 'SERVER: DISCONNECTED'}
              {connectionStatus === 'unconfigured' && 'SERVER: UNCONFIGURED'}
            </span>
            {connectionStatus === 'error' && onRetryConnection && (
              <button
                type="button"
                className="inline-retry-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onRetryConnection();
                }}
                title="Retry connecting to server"
              >
                ↻
              </button>
            )}
          </div>
          <span className="friends-badge">REAL-TIME MULTIPLAYER</span>
        </div>
      </div>

      <div className="friends-action-cards">
        <button
          type="button"
          className="friend-action-card create-card"
          onClick={onCreateRoomClick}
        >
          <div className="action-card-icon text-cyan">➕</div>
          <div className="action-card-title">CREATE ROOM</div>
          <p className="action-card-desc">
            Host a private room, get a unique 6-character code, and invite up to 4 rivals.
          </p>
        </button>

        <button
          type="button"
          className="friend-action-card join-card"
          onClick={onJoinRoomClick}
        >
          <div className="action-card-icon" style={{ color: 'var(--color-violet)' }}>🚀</div>
          <div className="action-card-title">JOIN ROOM</div>
          <p className="action-card-desc">
            Enter a room code shared by a friend to jump into their waiting lobby.
          </p>
        </button>
      </div>
    </div>
  );
}
