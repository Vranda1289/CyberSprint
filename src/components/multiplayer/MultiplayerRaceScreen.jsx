import React, { useEffect, useRef, useState } from 'react';
import { useTyping } from '../../hooks/useTyping.js';
import { calculateWpm, calculateAccuracy } from '../../game/typingEngine.js';
import { formatTime } from '../../game/raceUtils.js';
import { Countdown } from '../Countdown.jsx';
import { RacingCar } from '../RacingCar.jsx';
import { TypingPanel } from '../TypingPanel.jsx';
import { playCountdownBeep, playErrorSound } from '../../audio/sfx.js';

export function MultiplayerRaceScreen({
  room,
  myPlayer,
  roomPhase,
  countdownValue,
  passage,
  racers = [],
  raceStartedAtLocal,
  connectionStatus,
  notice,
  error,
  onSendProgress,
  onLeaveRoom,
}) {
  const passageText = passage?.text || '';
  const isRacing = roomPhase === 'racing';
  const isCountdown = roomPhase === 'countdown';

  const {
    typingState,
    inputProps,
    isFocused,
    focusInput,
    resetTyping,
  } = useTyping({
    passage: passageText,
    isRacing,
  });

  // Live local elapsed timer for responsive HUD
  const [localElapsedMs, setLocalElapsedMs] = useState(0);

  useEffect(() => {
    if (!isRacing || raceStartedAtLocal == null) {
      setLocalElapsedMs(0);
      return;
    }

    const interval = setInterval(() => {
      setLocalElapsedMs(Math.max(0, performance.now() - raceStartedAtLocal));
    }, 100);

    return () => clearInterval(interval);
  }, [isRacing, raceStartedAtLocal]);

  // Reset typing engine whenever a new passage arrives
  useEffect(() => {
    if (passageText) {
      resetTyping(passageText);
    }
  }, [passageText, resetTyping]);

  // Emit typing progress to server whenever credited or keystrokes change during race
  const lastSentRef = useRef({ credited: -1, keystrokes: -1 });
  useEffect(() => {
    if (!isRacing || !passageText) return;
    if (
      lastSentRef.current.credited === typingState.credited &&
      lastSentRef.current.keystrokes === typingState.keystrokes
    ) {
      return;
    }

    lastSentRef.current = {
      credited: typingState.credited,
      keystrokes: typingState.keystrokes,
    };

    onSendProgress({
      credited: typingState.credited,
      keystrokes: typingState.keystrokes,
      correctKeystrokes: typingState.correctKeystrokes,
    });
  }, [
    isRacing,
    passageText,
    typingState.credited,
    typingState.keystrokes,
    typingState.correctKeystrokes,
    onSendProgress,
  ]);

  // Reset progress tracker on new race
  useEffect(() => {
    if (isCountdown) {
      lastSentRef.current = { credited: -1, keystrokes: -1 };
    }
  }, [isCountdown]);

  // Audio cues: countdown beeps & error buzz
  useEffect(() => {
    if (isCountdown) {
      playCountdownBeep(countdownValue === 'GO!');
    }
  }, [isCountdown, countdownValue]);

  const prevWrongCountRef = useRef(0);
  useEffect(() => {
    if (typingState.wrongCount > prevWrongCountRef.current) {
      playErrorSound();
    }
    prevWrongCountRef.current = typingState.wrongCount;
  }, [typingState.wrongCount]);

  // Sort lanes stably by laneIndex
  const orderedLanes = [...racers].sort((a, b) => a.laneIndex - b.laneIndex);
  const myRacer = racers.find((r) => r.id === myPlayer?.id);

  const localFinished = typingState.finishedAtMs !== null || Boolean(myRacer?.finished);
  const localProgressPct =
    passageText.length > 0
      ? Math.min(100, (typingState.credited / passageText.length) * 100)
      : 0;

  const displayWpm = myRacer?.finished
    ? myRacer.wpm
    : calculateWpm(
        typingState.credited,
        localElapsedMs,
        localFinished,
        myRacer?.finishedAtMs ?? null
      );

  const displayAccuracy = calculateAccuracy(
    typingState.keystrokes,
    typingState.correctKeystrokes
  );

  const displayElapsedMs = myRacer?.finished && myRacer.finishedAtMs != null
    ? myRacer.finishedAtMs
    : localElapsedMs;

  const myRank = myRacer?.rank || 1;
  const totalRacers = racers.length || room?.playerCount || 2;

  return (
    <div className="race-screen-container mp-race-container">
      {isCountdown && <Countdown count={countdownValue} />}

      {/* Compact Room Header Strip */}
      <div className="mp-race-topbar">
        <div className="mp-race-room-meta">
          <span className="mp-room-pill">ROOM // {room?.code}</span>
          <span className={`mp-link-badge status-${connectionStatus}`}>
            <span className={`pulse-dot dot-${connectionStatus}`} />
            {connectionStatus.toUpperCase()}
          </span>
        </div>
        <button
          type="button"
          className="mp-leave-race-btn"
          onClick={onLeaveRoom}
        >
          ✕ LEAVE RACE
        </button>
      </div>

      {notice && (
        <div className="lobby-status-banner warning" role="status">
          <span>ℹ</span>
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="modal-error-banner" role="alert">
          <span>⚠</span> {error}
        </div>
      )}

      {/* Multiplayer Track */}
      <div className="race-track-container" role="region" aria-label="Multiplayer Race Track">
        <div className="track-header">
          <div className="track-decor-line" />
          <span className="track-title">
            LIVE MULTIPLAYER CIRCUIT // {orderedLanes.length} RACERS
          </span>
          <div className="track-decor-line" />
        </div>

        <div className="track-lanes-wrapper">
          {orderedLanes.map((racer) => {
            const isMe = racer.id === myPlayer?.id;
            const livePct = isMe ? Math.max(racer.progressPct || 0, localProgressPct) : (racer.progressPct || 0);
            const liveWpm = isMe && !racer.finished ? displayWpm : racer.wpm;

            return (
              <div
                key={racer.id}
                className={`race-lane mp-race-lane ${isMe ? 'player-lane' : ''} ${racer.disconnected ? 'is-disconnected-lane' : ''}`}
              >
                {/* Lane Info Sidebar */}
                <div className="lane-info-bar mp-lane-info-bar">
                  <span className="lane-index">L{racer.laneIndex + 1}</span>
                  <span
                    className="lane-racer-name mp-racer-name"
                    style={{ color: racer.color || '#FFF' }}
                    title={racer.nickname}
                  >
                    {racer.nickname}
                  </span>
                  {isMe && <span className="player-badge">YOU</span>}
                  {racer.disconnected && <span className="mp-offline-pill">OFF</span>}
                  <span className={`lane-rank-badge rank-${racer.rank}`}>
                    #{racer.rank}
                  </span>
                </div>

                {/* Track Surface */}
                <div className={`lane-track-surface ${isRacing && !racer.disconnected ? 'is-active-scrolling' : ''}`}>
                  <div className="start-grid-line" aria-hidden="true" />

                  <div
                    className="car-slider-slot mp-car-slider"
                    style={{ '--car-progress-pct': `${Math.min(100, Math.max(0, livePct))}%` }}
                  >
                    <RacingCar
                      color={racer.color}
                      isPlayer={isMe}
                      speed={liveWpm || 0}
                      isFinished={racer.finished}
                      finishRank={racer.rank}
                    />
                  </div>

                  {/* Live Lane Telemetry Overlay */}
                  <div className="mp-lane-telemetry">
                    <span className="mp-lane-wpm">{Math.round(liveWpm || 0)} WPM</span>
                    <span className={`mp-lane-pct ${racer.finished ? 'is-done' : ''}`}>
                      {racer.disconnected
                        ? 'DNF'
                        : racer.finished
                          ? 'DONE'
                          : `${Math.round(livePct)}%`}
                    </span>
                  </div>

                  <div className="finish-checkered-line" aria-hidden="true" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Telemetry HUD */}
      <div className="race-hud-container" role="region" aria-label="Live Race Telemetry">
        <div className="hud-progress-bar-track">
          <div
            className="hud-progress-bar-fill"
            style={{ width: `${Math.min(100, Math.max(0, localProgressPct))}%` }}
          />
        </div>

        <div className="hud-chips-wrapper mp-hud-chips">
          <div className="hud-chip chip-wpm">
            <span className="chip-label">SPEED</span>
            <span className="chip-value">
              {displayWpm} <span className="chip-unit">WPM</span>
            </span>
          </div>

          <div className="hud-chip chip-accuracy">
            <span className="chip-label">ACCURACY</span>
            <span className="chip-value">{displayAccuracy}%</span>
          </div>

          <div className="hud-chip chip-rank">
            <span className="chip-label">POSITION</span>
            <span className="chip-value highlight-rank">
              {myRank}<span className="chip-unit">/{totalRacers}</span>
            </span>
          </div>

          <div className="hud-chip chip-time">
            <span className="chip-label">ELAPSED</span>
            <span className="chip-value font-mono">{formatTime(displayElapsedMs)}</span>
          </div>

          <div className="hud-chip chip-tier">
            <span className="chip-label">MODE</span>
            <span className="chip-value text-cyan">MULTIPLAYER</span>
          </div>
        </div>
      </div>

      {/* Finished waiting banner OR Active Typing Panel */}
      {localFinished ? (
        <div className="mp-finished-waiting-card" role="status">
          <div className="mp-finished-badge">🏁 FINISH LINE CROSSED</div>
          <h3 className="mp-finished-title">
            YOU FINISHED #{myRank} AT {displayWpm} WPM!
          </h3>
          <p className="mp-finished-subtitle">
            Waiting for remaining racers to cross the finish line to lock the official leaderboard...
          </p>
        </div>
      ) : null}

      <TypingPanel
        passage={passageText}
        typingState={typingState}
        inputProps={inputProps}
        isFocused={isFocused}
        activePassage={passage}
        onPanelClick={focusInput}
      />
    </div>
  );
}
