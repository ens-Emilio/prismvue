import { describe, it, expect } from 'vitest';
import * as Y from 'yjs';
import type { Connection, ConnectionContext, Room } from 'partykit/server';
import CollabServer, {
  hashRoomPassword,
  verifyRoomPassword,
  RateLimiter,
  RoomSnapshotStorage,
  InMemorySnapshotAdapter,
} from '../index';

interface MockConnection {
  ws: Connection;
  sent: any[];
  closed: { code?: number; reason?: string } | null;
}

function createMockConnection(id: string, uri?: string): MockConnection {
  const sent: any[] = [];
  const state: MockConnection = {
    sent,
    closed: null,
    ws: {
      id,
      uri: uri ?? `wss://collab.prismvue.dev/party/room-1`,
      send(msg: string) {
        sent.push(JSON.parse(msg));
      },
      close(code?: number, reason?: string) {
        state.closed = { code, reason };
      },
    } as unknown as Connection,
  };
  return state;
}

function createMockRoom(id: string) {
  const broadcasts: Array<{ message: any; without?: string[] }> = [];
  const room = {
    id,
    broadcast(msg: string, without?: string[]) {
      broadcasts.push({ message: JSON.parse(msg), without });
    },
  } as unknown as Room;
  return { room, broadcasts };
}

function createMockContext(url: string, headers: Record<string, string> = {}): ConnectionContext {
  const normalized = new Map<string, string>(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
  );
  return {
    request: {
      url,
      headers: {
        get: (name: string) => normalized.get(name.toLowerCase()) ?? null,
      },
    },
  } as unknown as ConnectionContext;
}

describe('Phase 7 — @prismvue/partykit-server (F168, F169, F170 & Message Routing)', () => {
  describe('F168 — Optional room password protection', () => {
    it('hashes and verifies room passwords safely', () => {
      const record = hashRoomPassword('s3cr3t-pass');
      expect(verifyRoomPassword('s3cr3t-pass', record)).toBe(true);
      expect(verifyRoomPassword('wrong-pass', record)).toBe(false);
    });

    it('rejects connections without valid password and admits connections with valid password', () => {
      const server = new CollabServer({
        roomPasswords: { 'room-secret': 'vue-rocks' },
      });
      const { room } = createMockRoom('room-secret');

      // Missing password -> rejected
      const c1 = createMockConnection('u1');
      server.onConnect(c1.ws, room, createMockContext('https://party.local/parties/main/room-secret'));
      expect(c1.closed?.code).toBe(4001);
      expect(c1.sent[0]).toMatchObject({ type: 'auth-error', reason: 'password-required' });

      // Wrong password -> rejected
      const c2 = createMockConnection('u2');
      server.onConnect(
        c2.ws,
        room,
        createMockContext('https://party.local/parties/main/room-secret?password=nope')
      );
      expect(c2.closed?.code).toBe(4001);
      expect(c2.sent[0]).toMatchObject({ type: 'auth-error', reason: 'invalid-password' });

      // Valid password via header -> admitted
      const c3 = createMockConnection('u3');
      server.onConnect(
        c3.ws,
        room,
        createMockContext('https://party.local/parties/main/room-secret', {
          'x-room-password': 'vue-rocks',
        })
      );
      expect(c3.closed).toBeNull();
      expect(c3.sent[0]).toMatchObject({ type: 'welcome', userId: 'u3', room: 'room-secret' });
    });
  });

  describe('F169 — Participant limit & per-connection rate limiting', () => {
    it('enforces maxParticipants and rejects overflow connections', () => {
      const server = new CollabServer({ maxParticipants: 2 });
      const { room } = createMockRoom('room-cap');

      const c1 = createMockConnection('u1');
      const c2 = createMockConnection('u2');
      const c3 = createMockConnection('u3');

      server.onConnect(c1.ws, room);
      server.onConnect(c2.ws, room);
      server.onConnect(c3.ws, room);

      expect(c1.closed).toBeNull();
      expect(c2.closed).toBeNull();
      expect(c3.closed?.code).toBe(4002);
      expect(c3.sent[0]).toMatchObject({ type: 'room-full', maxParticipants: 2 });
    });

    it('enforces sliding-window RateLimiter per connection', () => {
      const limiter = new RateLimiter({ maxMessages: 3, windowMs: 1000 });
      expect(limiter.check('c1', 100).allowed).toBe(true);
      expect(limiter.check('c1', 200).allowed).toBe(true);
      expect(limiter.check('c1', 300).allowed).toBe(true);

      const blocked = limiter.check('c1', 400);
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterMs).toBeGreaterThan(0);

      // After window expires, allowed again
      expect(limiter.check('c1', 1200).allowed).toBe(true);

      // Server integration check
      const server = new CollabServer({ rateLimit: { maxMessages: 2, windowMs: 10_000 } });
      const { room } = createMockRoom('room-rl');
      const conn = createMockConnection('u1');
      server.onConnect(conn.ws, room);

      server.onMessage(JSON.stringify({ type: 'ping', pingId: '1' }), conn.ws, room);
      server.onMessage(JSON.stringify({ type: 'ping', pingId: '2' }), conn.ws, room);
      server.onMessage(JSON.stringify({ type: 'ping', pingId: '3' }), conn.ws, room);

      const last = conn.sent[conn.sent.length - 1];
      expect(last?.type).toBe('rate-limited');
    });
  });

  describe('F170 — Persistent Yjs room snapshot across total disconnection', () => {
    it('saves Yjs state when last participant leaves and restores it when someone reconnects', () => {
      const adapter = new InMemorySnapshotAdapter();
      const snapshotStorage = new RoomSnapshotStorage(adapter);
      const server = new CollabServer({ snapshotStorage });
      const { room } = createMockRoom('room-persist');

      // Session 1: u1 connects and applies a Yjs document update
      const u1 = createMockConnection('u1');
      server.onConnect(u1.ws, room);

      const clientDoc = new Y.Doc();
      clientDoc.getText('src/App.vue').insert(0, '<template>Saved!</template>');
      const update = Array.from(Y.encodeStateAsUpdate(clientDoc));

      server.onMessage(
        JSON.stringify({ type: 'yjs-update', userId: 'u1', payload: { update } }),
        u1.ws,
        room
      );

      // u1 disconnects -> room evicted from active memory, snapshot preserved
      server.onClose(u1.ws, room);
      expect(server.rooms.has('room-persist')).toBe(false);
      expect(adapter.has('room-persist')).toBe(true);

      // Session 2: u2 connects later -> room restored from snapshot!
      const u2 = createMockConnection('u2');
      server.onConnect(u2.ws, room);
      expect(u2.sent[0]).toMatchObject({ type: 'welcome', restored: true });

      // u2 requests yjs-sync and recovers exact document state
      server.onMessage(JSON.stringify({ type: 'yjs-sync', userId: 'u2' }), u2.ws, room);
      const syncMsg = u2.sent.find((m) => m.type === 'yjs-sync');
      expect(syncMsg).toBeDefined();

      const restoredDoc = new Y.Doc();
      Y.applyUpdate(restoredDoc, new Uint8Array(syncMsg.state));
      expect(restoredDoc.getText('src/App.vue').toString()).toBe('<template>Saved!</template>');
    });
  });

  describe('Phase 7 Message Routing (chat, comments, classroom, preview-route, tests, bring-here, ping/pong)', () => {
    it('routes all collaborative protocol messages and enforces classroom write lock', () => {
      const server = new CollabServer();
      const { room, broadcasts } = createMockRoom('room-proto');
      const host = createMockConnection('host-1');
      const student = createMockConnection('student-1');

      server.onConnect(host.ws, room);
      server.onConnect(student.ws, room);

      // Chat message
      server.onMessage(
        JSON.stringify({ type: 'chat-message', userId: 'host-1', payload: { text: 'Hello @student-1' } }),
        host.ws,
        room
      );
      expect(broadcasts.some((b) => b.message.type === 'chat-message')).toBe(true);

      // Inline comment
      server.onMessage(
        JSON.stringify({ type: 'inline-comment', userId: 'host-1', payload: { filePath: 'App.vue', line: 5 } }),
        host.ws,
        room
      );
      expect(broadcasts.some((b) => b.message.type === 'inline-comment')).toBe(true);

      // Preview route sync
      server.onMessage(
        JSON.stringify({ type: 'preview-route', userId: 'host-1', payload: { path: '/dashboard' } }),
        host.ws,
        room
      );
      expect(broadcasts.some((b) => b.message.type === 'preview-route' && b.message.payload.path === '/dashboard')).toBe(true);

      // Test results & console logs
      server.onMessage(
        JSON.stringify({ type: 'test-results', userId: 'host-1', payload: { passed: 10, failed: 0 } }),
        host.ws,
        room
      );
      server.onMessage(
        JSON.stringify({ type: 'console-log', userId: 'host-1', payload: { level: 'warn', message: 'Check props' } }),
        host.ws,
        room
      );
      expect(broadcasts.some((b) => b.message.type === 'test-results')).toBe(true);
      expect(broadcasts.some((b) => b.message.type === 'console-log')).toBe(true);

      // Bring Everyone Here
      server.onMessage(
        JSON.stringify({ type: 'bring-here', userId: 'host-1', payload: { filePath: 'App.vue', line: 33 } }),
        host.ws,
        room
      );
      expect(broadcasts.some((b) => b.message.type === 'bring-here')).toBe(true);

      // Ping -> Pong directly to sender
      server.onMessage(
        JSON.stringify({ type: 'ping', pingId: 'ping-99', clientTimestamp: 12345 }),
        student.ws,
        room
      );
      expect(student.sent.some((m) => m.type === 'pong' && m.pingId === 'ping-99')).toBe(true);

      // Classroom mode write lock
      server.onMessage(
        JSON.stringify({ type: 'classroom-mode', userId: 'host-1', payload: { active: true } }),
        host.ws,
        room
      );

      const d = new Y.Doc();
      d.getText('f').insert(0, 'blocked');
      server.onMessage(
        JSON.stringify({
          type: 'yjs-update',
          userId: 'student-1',
          payload: { update: Array.from(Y.encodeStateAsUpdate(d)) },
        }),
        student.ws,
        room
      );
      expect(
        student.sent.some(
          (m) => m.type === 'permission-denied' && m.reason === 'classroom-mode-active'
        )
      ).toBe(true);
    });
  });
});
