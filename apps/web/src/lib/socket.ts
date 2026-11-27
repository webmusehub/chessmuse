'use client';

import { io, type Socket } from 'socket.io-client';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:3001';

let sharedSocket: Socket | null = null;
let sharedToken: string | null = null;

/**
 * Maintains a single authenticated Socket.IO connection per active session.
 * Token is passed exclusively in `auth.token`, never in URL query parameters.
 */
export function getAuthenticatedSocket(accessToken: string): Socket {
  if (sharedSocket && sharedToken === accessToken) {
    if (!sharedSocket.connected) {
      sharedSocket.connect();
    }
    return sharedSocket;
  }

  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
  }

  sharedToken = accessToken;
  sharedSocket = io(SOCKET_URL, {
    auth: { token: accessToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 8,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
  });

  return sharedSocket;
}

export function disconnectAuthenticatedSocket(): void {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
  }
  sharedToken = null;
}
