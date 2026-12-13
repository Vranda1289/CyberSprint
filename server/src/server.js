/**
 * CyberSprint Multiplayer Node.js / Express / Socket.IO Server
 */

import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import dotenv from 'dotenv';
import { RoomManager } from './roomManager.js';
import { setupSocketHandlers } from './socketHandlers.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

// Dynamic CORS validator supporting local development, Vercel production, and Vercel preview domains
const isAllowedOrigin = (origin) => {
  // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
  if (!origin) return true;

  // Allow any localhost / loopback / local network origin
  if (
    origin.startsWith('http://localhost:') ||
    origin.startsWith('https://localhost:') ||
    origin.startsWith('http://127.0.0.1:') ||
    origin.startsWith('https://127.0.0.1:') ||
    origin.startsWith('http://10.') ||
    origin.startsWith('http://192.168.')
  ) {
    return true;
  }

  // Allow official CyberSprint Vercel production deployment
  if (origin === 'https://cybersprint-sigma.vercel.app') {
    return true;
  }

  // Allow any Vercel preview branch deployment
  if (/^https:\/\/[a-zA-Z0-9_-]+\.vercel\.app$/.test(origin)) {
    return true;
  }

  // Allow origins specified in CORS_ORIGIN environment variable
  if (process.env.CORS_ORIGIN) {
    const list = process.env.CORS_ORIGIN.split(',').map((o) => o.trim());
    if (list.includes('*') || list.includes(origin)) {
      return true;
    }
  }

  return false;
};

const corsOptions = {
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS policy blocked access from origin: ${origin}`));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'OPTIONS'],
};

app.use(cors(corsOptions));
app.use(express.json());

const roomManager = new RoomManager();

// Health and Status endpoints
app.get('/', (req, res) => {
  res.json({
    name: 'CyberSprint Multiplayer Server',
    status: 'ONLINE',
    version: '2.0.0',
    phase: 'Phase 2 - Synchronized Multiplayer Racing',
  });
});

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: Math.floor(process.uptime()),
    activeRooms: roomManager.getActiveRoomCount(),
    timestamp: new Date().toISOString(),
  });
});

// Create HTTP and Socket.IO server
const server = http.createServer(app);

const io = new Server(server, {
  cors: corsOptions,
  pingInterval: 10000,
  pingTimeout: 5000,
  transports: ['polling', 'websocket'],
  connectionStateRecovery: {
    maxDisconnectionDuration: 2 * 60 * 1000,
    skipMiddlewares: true,
  },
});

setupSocketHandlers(io, roomManager);

// Start server
server.listen(PORT, '0.0.0.0', () => {
  console.log(`[CyberSprint] Multiplayer server running on port ${PORT}`);
  console.log('[CyberSprint] Production frontend:', 'https://cybersprint-sigma.vercel.app');
});

export { app, server, io, roomManager };
