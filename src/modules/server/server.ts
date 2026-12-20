// HTTP + WS hub (SPEC §3.1, §4.2): engine static files, WS /ws?session&token, --replay mode.
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import { parseBodyToBrain, parseBrainToBody } from '../../contracts/index.ts';
import type { BodyToBrain, BrainToBody } from '../../contracts/index.ts';

export interface ReplayRow { at: number; msg: unknown }

export interface ServerOpts {
  port: number;
  staticDir: string;
  /** Directory for `/assets/…` URLs (tile fonts); without it `/assets/` is not served. */
  assetsDir?: string;
  /** engineToken check on connect; without it only replay mode lets clients in. */
  auth?: (session: string, token: string) => boolean;
  /** Fixture lines: replayed on every engine connection with `at` timing (ms since connect). */
  replay?: ReplayRow[];
  /** Body→Brain events: the log (a JSONL line) and the brain handler. */
  journal: (line: string) => void;
  onEvent?: (session: string, msg: BodyToBrain) => void;
  /** The engine connected (after the socket is registered): brain sends session.init and the first tiles. */
  onConnect?: (session: string) => void;
  /** GET /api/audio/:id: expert voice audio (brain/voice.ts). */
  audio?: (id: string) => { bytes: Buffer; mime: string } | undefined;
  /** Launcher (SPEC §6.5): `GET /` and `POST /api/sessions`; true means the request was handled. */
  handle?: (req: IncomingMessage, res: ServerResponse) => boolean;
}

export interface Hub {
  port: number;
  /** Brain→Body: send to the session socket; false if the engine isn't connected. */
  send(session: string, msg: BrainToBody): boolean;
  close(): Promise<void>;
}

const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.map': 'application/json' };

export function parseReplay(text: string): ReplayRow[] {
  const rows = text.split('\n').filter(Boolean).map((l): ReplayRow => JSON.parse(l));
  for (const [i, r] of rows.entries()) {
    const p = parseBrainToBody(r.msg);
    if (!p.ok) throw new Error(`replay line ${i + 1}: ${p.error}`);
  }
  return rows;
}

export async function startServer(o: ServerOpts): Promise<Hub> {
  const sockets = new Map<string, WebSocket>();
  const http: Server = createServer((req, res) => {
    if (o.handle?.(req, res)) return;
    let path: string;
    try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    const clip = path.startsWith('/api/audio/') ? o.audio?.(path.slice('/api/audio/'.length)) : undefined;
    if (clip) { res.writeHead(200, { 'content-type': clip.mime }).end(clip.bytes); return; }
    const rel = normalize(path === '/' ? '/engine.html' : path);
    const type = MIME[extname(rel)];
    if (!type) { res.writeHead(404).end(); return; }
    const file = rel.startsWith('/assets/') ? (o.assetsDir ? join(o.assetsDir, rel.slice(8)) : '') : join(o.staticDir, rel);
    readFile(file).then(
      (body) => res.writeHead(200, { 'content-type': type }).end(body),
      () => res.writeHead(404).end(),
    );
  });
  const wss = new WebSocketServer({ noServer: true });
  http.on('upgrade', (req, sock, head) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const session = url.searchParams.get('session') ?? '';
    const token = url.searchParams.get('token') ?? '';
    const allowed = url.pathname === '/ws' && session !== '' && (o.auth ? o.auth(session, token) : o.replay !== undefined);
    if (!allowed) { sock.end('HTTP/1.1 401 Unauthorized\r\n\r\n'); return; }
    wss.handleUpgrade(req, sock, head, (ws) => connect(session, ws));
  });

  function connect(session: string, ws: WebSocket): void {
    sockets.get(session)?.close(4000, 'replaced');
    sockets.set(session, ws);
    ws.on('error', () => ws.terminate()); // a client protocol error must not crash the process
    o.onConnect?.(session);
    const timers = (o.replay ?? []).map(({ at, msg }) => setTimeout(() => ws.send(JSON.stringify(msg)), at));
    ws.on('message', (data) => {
      const raw = data.toString();
      const p = parseBodyToBrain(raw);
      o.journal(JSON.stringify(p.ok ? { session, msg: p.msg } : { session, error: p.error, raw }));
      if (p.ok) o.onEvent?.(session, p.msg);
    });
    ws.on('close', () => {
      timers.forEach(clearTimeout);
      if (sockets.get(session) === ws) sockets.delete(session);
    });
  }

  await new Promise<void>((resolve) => http.listen(o.port, resolve));
  const addr = http.address();
  return {
    port: typeof addr === 'object' && addr ? addr.port : o.port,
    send(session, msg) {
      const ws = sockets.get(session);
      if (!ws) return false;
      ws.send(JSON.stringify(msg));
      return true;
    },
    close: () => new Promise((resolve) => {
      for (const ws of wss.clients) ws.terminate();
      http.close(() => resolve());
    }),
  };
}
