import React, { useEffect, useRef, useState } from 'react';
import { useRace } from './hooks/useRace.js';
import { useTyping } from './hooks/useTyping.js';
import { useMultiplayerRoom } from './hooks/useMultiplayerRoom.js';
import { StartScreen } from './components/StartScreen.jsx';
import { Countdown } from './components/Countdown.jsx';
import { RaceTrack } from './components/RaceTrack.jsx';
import { RaceHUD } from './components/RaceHUD.jsx';
import { TypingPanel } from './components/TypingPanel.jsx';
import { ResultsScreen } from './components/ResultsScreen.jsx';
import { MuteToggle } from './components/MuteToggle.jsx';
import { CreateRoomModal } from './components/multiplayer/CreateRoomModal.jsx';
import { JoinRoomModal } from './components/multiplayer/JoinRoomModal.jsx';
import { WaitingLobby } from './components/multiplayer/WaitingLobby.jsx';
import { MultiplayerRaceScreen } from './components/multiplayer/MultiplayerRaceScreen.jsx';
import { MultiplayerResultsScreen } from './components/multiplayer/MultiplayerResultsScreen.jsx';
import {
  playCountdownBeep,
  playErrorSound,
  playWinSound,
  playDefeatSound,
} from './audio/sfx.js';

import './styles/tokens.css';
import './styles/global.css';
import './styles/start-screen.css';
import './styles/race-screen.css';
import './styles/results-screen.css';
import './styles/multiplayer.css';

export default function App() {
  const {
    phase,
    difficulty,
    setDifficulty,
    activePassage,
    countdownValue,
    passage,
    hudSnapshot,
    carNodesRef,
    updatePlayerTyping,
    handlePlayerFinish,
    startRace,
    skipToResults,
    playAgain,
    goToStart,
  } = useRace();

  // Multiplayer Hook & State
  const multiplayer = useMultiplayerRoom();
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);

  // Automatically close modals when room is successfully entered
  useEffect(() => {
    if (multiplayer.room) {
      setIsCreateModalOpen(false);
      setIsJoinModalOpen(false);
    }
  }, [multiplayer.room]);

  const isRacing = phase === 'racing';

  const {
    typingState,
    inputProps,
    isFocused,
    focusInput,
    resetTyping,
  } = useTyping({
    passage,
    isRacing,
    onPlayerFinish: (finishTime) => {
      handlePlayerFinish(finishTime);
    },
  });

  // Keep race loop informed of player typing progress
  useEffect(() => {
    updatePlayerTyping(
      typingState.credited,
      typingState.keystrokes,
      typingState.correctKeystrokes
    );
  }, [
    typingState.credited,
    typingState.keystrokes,
    typingState.correctKeystrokes,
    updatePlayerTyping,
  ]);

  // Audio: error buzz when wrongCount increments
  const prevWrongCountRef = useRef(0);
  useEffect(() => {
    if (typingState.wrongCount > prevWrongCountRef.current) {
      playErrorSound();
    }
    prevWrongCountRef.current = typingState.wrongCount;
  }, [typingState.wrongCount]);

  // Audio: countdown beeps
  useEffect(() => {
    if (phase === 'countdown') {
      playCountdownBeep(countdownValue === 'GO!');
    }
  }, [phase, countdownValue]);

  // Audio: race finish sound (Single-player)
  useEffect(() => {
    if (phase === 'results') {
      if (hudSnapshot.playerRank === 1) {
        playWinSound();
      } else {
        playDefeatSound();
      }
    }
  }, [phase, hudSnapshot.playerRank]);

  // Audio: multiplayer race finish sound
  useEffect(() => {
    if (multiplayer.room && multiplayer.roomPhase === 'finished' && multiplayer.raceResults) {
      const winnerId = multiplayer.raceResults.winner?.id;
      if (winnerId && winnerId === multiplayer.myPlayer?.id) {
        playWinSound();
      } else {
        playDefeatSound();
      }
    }
  }, [multiplayer.room, multiplayer.roomPhase, multiplayer.raceResults, multiplayer.myPlayer?.id]);

  // Reset typing state on new race or restart
  const handleStartRace = () => {
    resetTyping(passage);
    startRace();
  };

  const handlePlayAgain = () => {
    resetTyping(passage);
    playAgain();
  };

  const handleChangeDifficulty = () => {
    resetTyping(passage);
    goToStart();
  };

  const handleLogoClick = () => {
    if (multiplayer.room) {
      multiplayer.leaveRoom();
    }
    resetTyping(passage);
    goToStart();
  };

  const playerRacer = hudSnapshot.racers.find((r) => r.isPlayer);
  const playerProgressPct = passage.length > 0
    ? (typingState.credited / passage.length) * 100
    : 0;

  return (
    <div className="cybersprint-app">
      <div className="scanline-overlay" aria-hidden="true" />

      {/* Global Top Navbar */}
      <header className="app-topbar">
        <div className="topbar-logo" onClick={handleLogoClick} role="button" tabIndex={0}>
          <span className="logo-glitch">CYBERSPRINT</span>
          <span className="logo-version">// v1.0</span>
        </div>
        <div className="topbar-controls">
          <MuteToggle />
        </div>
      </header>

      {/* Main Game Routing */}
      <main className="app-main-content">
        {multiplayer.room ? (
          <>
            {multiplayer.roomPhase === 'waiting' && (
              <WaitingLobby
                room={multiplayer.room}
                myPlayer={multiplayer.myPlayer}
                isHost={multiplayer.isHost}
                connectionStatus={multiplayer.connectionStatus}
                error={multiplayer.error}
                notice={multiplayer.notice}
                isRaceStarting={multiplayer.isRaceStarting}
                onStartRace={multiplayer.startRace}
                onLeaveRoom={multiplayer.leaveRoom}
              />
            )}

            {(multiplayer.roomPhase === 'countdown' || multiplayer.roomPhase === 'racing') && (
              <MultiplayerRaceScreen
                room={multiplayer.room}
                myPlayer={multiplayer.myPlayer}
                roomPhase={multiplayer.roomPhase}
                countdownValue={multiplayer.countdownValue}
                passage={multiplayer.passage}
                racers={multiplayer.racers}
                raceStartedAtLocal={multiplayer.raceStartedAtLocal}
                connectionStatus={multiplayer.connectionStatus}
                notice={multiplayer.notice}
                error={multiplayer.error}
                onSendProgress={multiplayer.sendTypingProgress}
                onLeaveRoom={multiplayer.leaveRoom}
              />
            )}

            {multiplayer.roomPhase === 'finished' && (
              <MultiplayerResultsScreen
                room={multiplayer.room}
                myPlayer={multiplayer.myPlayer}
                isHost={multiplayer.isHost}
                raceResults={multiplayer.raceResults}
                error={multiplayer.error}
                onPlayAgain={multiplayer.playAgain}
                onLeaveRoom={multiplayer.leaveRoom}
              />
            )}
          </>
        ) : (
          <>
            {phase === 'start' && (
              <StartScreen
                difficulty={difficulty}
                onSelectDifficulty={setDifficulty}
                onStartRace={handleStartRace}
                onCreateRoomClick={() => {
                  multiplayer.clearError();
                  setIsCreateModalOpen(true);
                }}
                onJoinRoomClick={() => {
                  multiplayer.clearError();
                  setIsJoinModalOpen(true);
                }}
                connectionStatus={multiplayer.connectionStatus}
                onRetryConnection={multiplayer.retryConnection}
              />
            )}

            {(phase === 'countdown' || phase === 'racing') && (
              <div className="race-screen-container">
                {phase === 'countdown' && <Countdown count={countdownValue} />}

                {/* Top: 6-Lane Track */}
                <RaceTrack
                  racers={hudSnapshot.racers}
                  carNodesRef={carNodesRef}
                  isRacing={isRacing}
                />

                {/* Middle: Telemetry HUD */}
                <RaceHUD
                  wpm={playerRacer?.wpm || hudSnapshot.playerWpm}
                  accuracy={playerRacer?.accuracy || hudSnapshot.playerAccuracy}
                  playerRank={hudSnapshot.playerRank}
                  elapsedMs={hudSnapshot.elapsedMs}
                  difficulty={difficulty}
                  progressPct={playerProgressPct}
                  winner={hudSnapshot.winner}
                  isPlayerFinished={hudSnapshot.playerFinished}
                  onSkipToResults={skipToResults}
                />

                {/* Bottom: Typing Terminal */}
                <TypingPanel
                  passage={passage}
                  typingState={typingState}
                  inputProps={inputProps}
                  isFocused={isFocused}
                  activePassage={activePassage}
                  onPanelClick={focusInput}
                />
              </div>
            )}

            {phase === 'results' && (
              <ResultsScreen
                racers={hudSnapshot.racers}
                winner={hudSnapshot.winner}
                playerRank={hudSnapshot.playerRank}
                playerWpm={hudSnapshot.playerWpm}
                playerAccuracy={hudSnapshot.playerAccuracy}
                elapsedMs={hudSnapshot.elapsedMs}
                difficulty={difficulty}
                activePassage={activePassage}
                onPlayAgain={handlePlayAgain}
                onChangeDifficulty={handleChangeDifficulty}
              />
            )}
          </>
        )}
      </main>

      {/* Multiplayer Modals */}
      <CreateRoomModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false);
          multiplayer.clearError();
        }}
        onCreateRoom={multiplayer.createRoom}
        isLoading={multiplayer.isLoading}
        error={multiplayer.error}
        connectionStatus={multiplayer.connectionStatus}
        onRetryConnection={multiplayer.retryConnection}
      />

      <JoinRoomModal
        isOpen={isJoinModalOpen}
        onClose={() => {
          setIsJoinModalOpen(false);
          multiplayer.clearError();
        }}
        onJoinRoom={multiplayer.joinRoom}
        isLoading={multiplayer.isLoading}
        error={multiplayer.error}
        connectionStatus={multiplayer.connectionStatus}
        onRetryConnection={multiplayer.retryConnection}
      />
    </div>
  );
}
