import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface BridgeRoom {
  host?: WebSocket;
  client?: WebSocket;
  deviceInfo?: Record<string, unknown>;
}

const bridgeRooms = new Map<string, BridgeRoom>();

function resolveScrcpyServerPath(): string | null {
  const candidates = [
    path.resolve(__dirname, 'node_modules/@yume-chan/fetch-scrcpy-server/server.bin'),
    path.resolve(__dirname, 'public/scrcpy-server-v3.3.3.bin'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    const serverPath = resolveScrcpyServerPath();
    res.json({
      ok: true,
      scrcpyVersion: '3.3.3',
      hasScrcpyServer: Boolean(serverPath),
    });
  });

  app.get('/api/scrcpy-server', (_req, res) => {
    const serverPath = resolveScrcpyServerPath();
    if (!serverPath) {
      res.status(404).json({
        error: 'No se encontró el binario scrcpy-server. Ejecutá npm run postinstall.',
      });
      return;
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    fs.createReadStream(serverPath).pipe(res);
  });

  app.get('/api/bridge-info', (req, res) => {
    const host = req.headers.host || `localhost:${PORT}`;
    const protocol = req.headers['x-forwarded-proto'] === 'https' ? 'wss' : 'ws';
    res.json({
      wsEndpoint: `${protocol}://${host}/ws/adb-bridge`,
      adbReverseCommand: `adb reverse tcp:${PORT} tcp:${PORT}`,
    });
  });

  const wss = new WebSocketServer({ server, path: '/ws/adb-bridge' });

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
    const roomId = (reqUrl.searchParams.get('room') || '').toUpperCase().slice(0, 8);
    const role = reqUrl.searchParams.get('role') === 'host' ? 'host' : 'client';

    if (!roomId) {
      ws.close(1008, 'Missing room parameter');
      return;
    }

    let room = bridgeRooms.get(roomId);
    if (!room) {
      room = {};
      bridgeRooms.set(roomId, room);
    }

    if (role === 'host') {
      room.host = ws;
      if (room.client && room.client.readyState === 1) {
        room.client.send(JSON.stringify({ type: 'bridge:host-ready' }));
      }
    } else {
      room.client = ws;
      if (room.host && room.host.readyState === 1) {
        ws.send(JSON.stringify({ type: 'bridge:host-ready', deviceInfo: room.deviceInfo }));
        room.host.send(JSON.stringify({ type: 'bridge:client-joined' }));
      }
    }

    ws.on('message', (data, isBinary) => {
      const target = role === 'host' ? room?.client : room?.host;
      if (!isBinary) {
        try {
          const parsed = JSON.parse(data.toString()) as { type?: string; deviceInfo?: Record<string, unknown> };
          if (parsed.type === 'bridge:device-info' && room) {
            room.deviceInfo = parsed.deviceInfo;
          }
        } catch {
          // Forward plain payload
        }
      }
      if (target && target.readyState === 1) {
        target.send(data, { binary: isBinary });
      }
    });

    ws.on('close', () => {
      const current = bridgeRooms.get(roomId);
      if (!current) return;
      if (role === 'host') {
        current.host = undefined;
        if (current.client && current.client.readyState === 1) {
          current.client.send(JSON.stringify({ type: 'bridge:host-disconnected' }));
        }
      } else {
        current.client = undefined;
      }
      if (!current.host && !current.client) {
        bridgeRooms.delete(roomId);
      }
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SeconDex server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SeconDex server:', err);
  process.exit(1);
});
