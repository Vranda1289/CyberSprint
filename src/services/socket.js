import { io } from 'socket.io-client';

/**
 * Returns configuration details about the multiplayer backend connection.
 */
export function getSocketConfig() {
  const isBrowser = typeof window !== 'undefined';
  const hostname = isBrowser ? window.location.hostname : 'localhost';
  const protocol = isBrowser ? window.location.protocol : 'http:';

  const isLocalhost =
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0';

  const envUrl = import.meta.env.VITE_SOCKET_URL;
  let targetUrl = envUrl ? envUrl.trim() : '';

  // 1. If explicitly set, validate against browser security rules
  if (targetUrl) {
    // Check if HTTPS page is trying to connect to insecure HTTP localhost
    if (isBrowser && protocol === 'https:' && targetUrl.startsWith('http://localhost')) {
      return {
        url: targetUrl,
        isConfigured: false,
        isLocal: false,
        error: 'Cannot connect to http://localhost from an HTTPS deployment (Mixed Content blocked). Set VITE_SOCKET_URL to your deployed HTTPS backend URL.',
      };
    }

    return {
      url: targetUrl,
      isConfigured: true,
      isLocal: isLocalhost,
      error: null,
    };
  }

  // 2. If running locally, default to local backend on port 4000
  if (isLocalhost) {
    return {
      url: 'http://localhost:4000',
      isConfigured: true,
      isLocal: true,
      error: null,
    };
  }

  // 3. In production with no VITE_SOCKET_URL specified
  return {
    url: '',
    isConfigured: false,
    isLocal: false,
    error: 'Multiplayer backend is not configured for production. Please deploy the backend server (e.g. on Render) and set VITE_SOCKET_URL in your Vercel project environment variables.',
  };
}

let socket = null;

/**
 * Returns the current socket instance, creating one if not yet initialized.
 */
export function getSocket() {
  const config = getSocketConfig();
  if (!config.isConfigured || !config.url) {
    return null;
  }

  if (!socket) {
    socket = io(config.url, {
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 4000,
      timeout: 8000,
      transports: ['polling', 'websocket'],
      withCredentials: true,
    });
  }
  return socket;
}

/**
 * Explicitly connects the socket if disconnected.
 */
export function connectSocket() {
  const config = getSocketConfig();
  if (!config.isConfigured) {
    throw new Error(config.error);
  }

  const s = getSocket();
  if (s && !s.connected) {
    s.connect();
  }
  return s;
}

/**
 * Disconnects and resets the socket instance.
 */
export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
