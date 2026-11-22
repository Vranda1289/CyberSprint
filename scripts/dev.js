/**
 * CyberSprint Local Development Runner
 * Starts both backend Socket.IO server and frontend Vite server concurrently.
 */

import { spawn } from 'node:child_process';

console.log('\x1b[36m%s\x1b[0m', '⚡ [CyberSprint] Launching Fullstack Environment...');

const isWindows = process.platform === 'win32';

// 1. Launch Backend Server (Port 4000)
const server = spawn(isWindows ? 'npm.cmd' : 'npm', ['run', 'server'], {
  stdio: 'inherit',
  shell: true,
});

// 2. Launch Frontend Dev Server (Port 5173)
const vite = spawn(isWindows ? 'npm.cmd' : 'npm', ['run', 'dev'], {
  stdio: 'inherit',
  shell: true,
});

const cleanup = () => {
  console.log('\n[CyberSprint] Shutting down fullstack servers...');
  server.kill();
  vite.kill();
  process.exit(0);
};

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
process.on('exit', cleanup);
