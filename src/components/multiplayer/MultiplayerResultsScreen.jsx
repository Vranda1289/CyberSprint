import React from 'react';
import { RacingCar } from '../RacingCar.jsx';
import { formatTime } from '../../game/raceUtils.js';

export function MultiplayerResultsScreen({
  room,
  myPlayer,
  isHost,
  raceResults,
  error,
  onPlayAgain,
  onLeaveRoom,
}) {
  if (!raceResults) return null;

  const racers = raceResults.racers || [];
  const winner = raceResults.winner || racers[0] || null;
  const myRacer = racers.find((r) => r.id === myPlayer?.id) || racers[0];
  const myRank = myRacer?.rank || 1;
  const totalRacers = racers.length || 2;
  const isWinner = winner && myRacer && winner.id === myRacer.id;

  return (
    <div className="results-screen-container">
      {isWinner && <div className="victory-confetti-burst" aria-hidden="true" />}

      {/* Victory / Placement Banner */}
      <div className={`results-banner ${isWinner ? 'banner-win' : 'banner-loss'}`}>
        <div className="results-badge">
          ROOM {room?.code} // {isWinner ? 'PODIUM FINISH // 1ST PLACE' : `MULTIPLAYER RACE CONCLUDED`}
        </div>
        <h1 className="results-title">
          {isWinner ? 'VICTORY' : `RANK #${myRank}`}
        </h1>
        <p className="results-subtitle">
          {isWinner
            ? 'Grid dominance established! You crossed the finish line first.'
            : `${winner?.nickname || 'Opponent'} claimed 1st place at ${winner?.wpm || 0} WPM.`}
        </p>
      </div>

      {error && (
        <div className="modal-error-banner" style={{ width: '100%' }} role="alert">
          <span>⚠</span> {error}
        </div>
      )}

      {/* Personal Highlights Grid */}
      <div className="results-stats-grid">
        <div className="stat-card">
          <span className="stat-label">FINAL POSITION</span>
          <span className={`stat-value ${myRank === 1 ? 'text-cyan' : ''}`}>
            #{myRank} <span className="stat-sub">/ {totalRacers}</span>
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">TYPING SPEED</span>
          <span className="stat-value text-correct">
            {myRacer?.wpm ?? 0} <span className="stat-sub">WPM</span>
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">ACCURACY</span>
          <span className="stat-value">
            {myRacer?.accuracy ?? 100}%
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">FINISH TIME</span>
          <span className="stat-value font-mono">
            {myRacer?.finishedAtMs != null
              ? formatTime(myRacer.finishedAtMs)
              : 'DNF'}
          </span>
        </div>
      </div>

      {/* Synchronized Final Leaderboard */}
      <div className="leaderboard-table-card">
        <div className="leaderboard-header">
          <span>OFFICIAL MULTIPLAYER STANDINGS // ROOM {room?.code}</span>
        </div>
        <div className="leaderboard-list">
          {racers.map((racer) => {
            const isMe = racer.id === myPlayer?.id;
            const isFin = racer.finished && racer.finishedAtMs != null;
            const pct = Math.round(racer.progressPct || 0);
            const finishDisplay = isFin
              ? formatTime(racer.finishedAtMs)
              : racer.disconnected
                ? `LEFT (${pct}%)`
                : `DNF (${pct}%)`;

            return (
              <div
                key={racer.id}
                className={`leaderboard-row mp-leaderboard-row ${isMe ? 'is-player-row' : ''} ${racer.rank === 1 ? 'is-winner-row' : ''}`}
              >
                <div className="row-rank">#{racer.rank}</div>
                <div className="row-car-preview" aria-hidden="true">
                  <RacingCar color={racer.color} speed={racer.wpm} />
                </div>
                <div className="row-name">
                  <span style={{ color: racer.color }}>{racer.nickname}</span>
                  {isMe && <span className="player-tag-pill">YOU</span>}
                  {racer.isHost && <span className="badge-host">👑 HOST</span>}
                  {racer.disconnected && <span className="mp-offline-pill">OFFLINE</span>}
                </div>
                <div className="row-accuracy font-mono text-muted">{racer.accuracy}%</div>
                <div className="row-speed font-mono">{racer.wpm} WPM</div>
                <div className="row-time font-mono">{finishDisplay}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Host vs Guest Post-Race Actions */}
      <div className="mp-results-footer">
        {!isHost && (
          <div className="lobby-status-banner waiting" style={{ width: '100%' }}>
            <span className="pulse-dot" />
            <span>WAITING FOR HOST: The room host can return everyone to the lobby for another race.</span>
          </div>
        )}

        <div className="results-actions">
          {isHost && (
            <button
              id="mp-play-again-btn"
              type="button"
              className="btn-primary"
              onClick={onPlayAgain}
            >
              PLAY AGAIN (RETURN TO LOBBY)
            </button>
          )}
          <button
            id="mp-leave-room-btn"
            type="button"
            className="btn-secondary"
            onClick={onLeaveRoom}
          >
            LEAVE ROOM
          </button>
        </div>
      </div>
    </div>
  );
}
