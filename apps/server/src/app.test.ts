import type { AddressInfo } from 'node:net';
import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { loadServerEnv } from './config/env.js';

describe('@chessmuse/server', () => {
  it('exposes /health without leaking secrets', async () => {
    const env = loadServerEnv({
      NODE_ENV: 'test',
      PORT: '3001',
      ALLOWED_ORIGINS: 'http://localhost:3000',
    });
    const app = createApp(env);
    const server = createServer(app);

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });

    try {
      const address = server.address() as AddressInfo;
      const response = await fetch(`http://127.0.0.1:${address.port}/health`);
      expect(response.status).toBe(200);
      const payload = (await response.json()) as {
        status: string;
        service: string;
        uptimeMs: number;
      };
      expect(payload.status).toBe('ok');
      expect(payload.service).toBe('@chessmuse/server');
      expect(typeof payload.uptimeMs).toBe('number');
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});
