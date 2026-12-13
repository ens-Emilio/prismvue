import type { Connection, ConnectionContext, PartyKitServer, Room } from "partykit/server";
import * as Y from "yjs";
import {
  RateLimiter,
  RoomPasswordManager,
  hashRoomPassword,
  verifyRoomPassword,
  type PasswordRecord,
  type RateLimitResult,
  type RateLimiterOptions,
} from "./security";
import {
  InMemorySnapshotAdapter,
  PartyKitRoomStorageAdapter,
  RoomSnapshotStorage,
  type PartyKitStorageLike,
  type RoomSnapshot,
  type SnapshotStorageAdapter,
} from "./storage";

export {
  RateLimiter,
  RoomPasswordManager,
  hashRoomPassword,
  verifyRoomPassword,
  InMemorySnapshotAdapter,
  PartyKitRoomStorageAdapter,
  RoomSnapshotStorage,
};
export type {
  PasswordRecord,
  RateLimitResult,
  RateLimiterOptions,
  PartyKitStorageLike,
  RoomSnapshot,
  SnapshotStorageAdapter,
};

export interface CollabMessage {
  type: string;
  payload?: any;
  room?: string;
  userId?: string;
  pingId?: string;
  clientTimestamp?: number;
}

export interface RoomUserState {
  connected: boolean;
  lastSeen: number;
  authenticated: boolean;
  role?: "host" | "editor" | "viewer";
}

export interface RoomRuntimeState {
  doc: Y.Doc;
  users: Map<string, RoomUserState>;
  classroomMode: {
    active: boolean;
    instructorId: string | null;
  };
  previewRoute: {
    path: string;
    updatedBy: string;
    updatedAt: number;
  } | null;
}

export interface CollabServerOptions {
  /** F169: Maximum concurrent participants allowed per room (default: 32). */
  maxParticipants?: number;
  /** F169: Per-connection rate limiter configuration. */
  rateLimit?: RateLimiterOptions;
  /** F168: Optional pre-configured room password manager or initial room passwords. */
  passwordManager?: RoomPasswordManager;
  roomPasswords?: Record<string, string>;
  /** F170: Optional Yjs snapshot storage (defaults to InMemorySnapshotAdapter). */
  snapshotStorage?: RoomSnapshotStorage;
}

function extractPasswordFromContext(ws: Connection, ctx?: ConnectionContext): string | null {
  // 1. Check ConnectionContext request header or query string
  const req = ctx?.request;
  if (req) {
    try {
      const headerPw = req.headers?.get?.("x-room-password");
      if (headerPw) return headerPw;
    } catch {
      // Ignore header read errors
    }
    try {
      if (req.url) {
        const parsed = new URL(req.url);
        const qp = parsed.searchParams.get("password");
        if (qp) return qp;
      }
    } catch {
      // Ignore invalid URLs
    }
  }

  // 2. Fallback to ws.uri if present (PartyKit Connection exposes uri)
  const uri = (ws as unknown as { uri?: string }).uri;
  if (uri) {
    try {
      const parsed = new URL(uri);
      const qp = parsed.searchParams.get("password");
      if (qp) return qp;
    } catch {
      // Ignore invalid URI
    }
  }

  return null;
}

export default class CollabServer implements PartyKitServer {
  rooms = new Map<string, RoomRuntimeState>();
  readonly maxParticipants: number;
  readonly passwordManager: RoomPasswordManager;
  readonly rateLimiter: RateLimiter;
  readonly snapshotStorage: RoomSnapshotStorage;

  constructor(options?: CollabServerOptions) {
    this.maxParticipants = Math.max(1, options?.maxParticipants ?? 32);
    this.passwordManager = options?.passwordManager ?? new RoomPasswordManager();
    if (options?.roomPasswords) {
      for (const [roomId, pw] of Object.entries(options.roomPasswords)) {
        this.passwordManager.setPassword(roomId, pw);
      }
    }
    this.rateLimiter = new RateLimiter(options?.rateLimit);
    this.snapshotStorage = options?.snapshotStorage ?? new RoomSnapshotStorage();
  }

  /** F168: Configure or remove a password for a room. */
  setRoomPassword(roomId: string, password: string | null): void {
    this.passwordManager.setPassword(roomId, password);
  }

  private getOrCreateRoom(roomId: string): { entry: RoomRuntimeState; restored: boolean } {
    const existing = this.rooms.get(roomId);
    if (existing) {
      return { entry: existing, restored: false };
    }

    const doc = new Y.Doc();
    let restored = false;

    // F170: Restore persisted Yjs snapshot synchronously if available, or apply async when ready.
    const restoreResult = this.snapshotStorage.restoreDoc(roomId, doc);
    if (typeof restoreResult === "boolean") {
      restored = restoreResult;
    } else {
      void restoreResult;
    }

    const entry: RoomRuntimeState = {
      doc,
      users: new Map(),
      classroomMode: { active: false, instructorId: null },
      previewRoute: null,
    };
    this.rooms.set(roomId, entry);
    return { entry, restored };
  }

  onConnect(ws: Connection, room: Room, ctx?: ConnectionContext) {
    const roomId = room.id;
    const { entry, restored } = this.getOrCreateRoom(roomId);
    const userId = ws.id;

    // F169: Enforce maxParticipants limit before admitting new connections
    if (!entry.users.has(userId) && entry.users.size >= this.maxParticipants) {
      ws.send(
        JSON.stringify({
          type: "room-full",
          room: roomId,
          maxParticipants: this.maxParticipants,
        })
      );
      ws.close?.(4002, "Room is full");
      return;
    }

    // F168: Verify optional room password during connection handshake
    const requiresPassword = this.passwordManager.hasPassword(roomId);
    const providedPassword = extractPasswordFromContext(ws, ctx);
    if (requiresPassword) {
      if (!this.passwordManager.verify(roomId, providedPassword)) {
        ws.send(
          JSON.stringify({
            type: "auth-error",
            room: roomId,
            reason: providedPassword ? "invalid-password" : "password-required",
          })
        );
        ws.close?.(4001, "Invalid room password");
        return;
      }
    }

    const isFirstUser = entry.users.size === 0;
    entry.users.set(userId, {
      connected: true,
      lastSeen: Date.now(),
      authenticated: true,
      role: isFirstUser ? "host" : "editor",
    });

    ws.send(
      JSON.stringify({
        type: "welcome",
        userId,
        room: roomId,
        restored,
        participantCount: entry.users.size,
        maxParticipants: this.maxParticipants,
        classroomMode: entry.classroomMode,
        previewRoute: entry.previewRoute,
      })
    );
    room.broadcast(JSON.stringify({ type: "user-joined", userId }), [userId]);
  }

  onMessage(message: string | ArrayBuffer | ArrayBufferView, ws: Connection, room: Room) {
    // F169: Per-connection rate limit check
    const rateCheck = this.rateLimiter.check(ws.id);
    if (!rateCheck.allowed) {
      ws.send(
        JSON.stringify({
          type: "rate-limited",
          retryAfterMs: rateCheck.retryAfterMs,
        })
      );
      return;
    }

    try {
      const text =
        typeof message === "string"
          ? message
          : new TextDecoder().decode(
              message instanceof ArrayBuffer
                ? new Uint8Array(message)
                : new Uint8Array(message.buffer, message.byteOffset, message.byteLength)
            );
      const data: CollabMessage = JSON.parse(text);
      this.handleMessage(data, ws, room);
    } catch (error) {
      console.error("Invalid message:", error);
    }
  }

  handleMessage(data: CollabMessage, ws: Connection, room: Room) {
    const { type, payload } = data;
    const userId = data.userId || ws.id;
    const entry = this.rooms.get(room.id);
    if (!entry) return;

    const userState = entry.users.get(ws.id);
    if (userState) {
      userState.lastSeen = Date.now();
    }

    const { doc } = entry;

    switch (type) {
      case "awareness-update":
        room.broadcast(JSON.stringify({ type: "awareness", userId, payload }), [ws.id]);
        break;

      case "yjs-update":
        if (payload?.update) {
          // F167: Enforce classroom mode write lock when active
          if (entry.classroomMode.active && entry.classroomMode.instructorId !== userId) {
            ws.send(
              JSON.stringify({
                type: "permission-denied",
                reason: "classroom-mode-active",
              })
            );
            break;
          }
          const update = new Uint8Array(payload.update);
          Y.applyUpdate(doc, update);
          // F170: Persist latest snapshot
          void this.snapshotStorage.saveDoc(room.id, doc);
          room.broadcast(JSON.stringify({ type: "yjs-update", userId, payload }), [ws.id]);
        }
        break;

      case "yjs-sync": {
        const state = Y.encodeStateAsUpdate(doc);
        ws.send(JSON.stringify({ type: "yjs-sync", state: Array.from(state) }));
        break;
      }

      case "cursor":
        room.broadcast(JSON.stringify({ type: "cursor", userId, payload }), [ws.id]);
        break;

      case "selection":
        room.broadcast(JSON.stringify({ type: "selection", userId, payload }), [ws.id]);
        break;

      // F161: Room chat message routing
      case "chat-message":
        room.broadcast(
          JSON.stringify({
            type: "chat-message",
            userId,
            payload,
            timestamp: Date.now(),
          }),
          [ws.id]
        );
        break;

      // F159/F160: Inline review comment routing
      case "inline-comment":
        room.broadcast(
          JSON.stringify({
            type: "inline-comment",
            userId,
            payload,
            timestamp: Date.now(),
          }),
          [ws.id]
        );
        break;

      // F167: Classroom / presentation mode toggle
      case "classroom-mode": {
        const active = Boolean(payload?.active);
        entry.classroomMode = {
          active,
          instructorId: active ? (payload?.instructorId ?? userId) : null,
        };
        room.broadcast(
          JSON.stringify({
            type: "classroom-mode",
            userId,
            payload: entry.classroomMode,
          }),
          [ws.id]
        );
        break;
      }

      // F164: Pair Debugging preview route sync
      case "preview-route":
        if (payload?.path) {
          entry.previewRoute = {
            path: String(payload.path),
            updatedBy: userId,
            updatedAt: Date.now(),
          };
          room.broadcast(
            JSON.stringify({
              type: "preview-route",
              userId,
              payload: entry.previewRoute,
            }),
            [ws.id]
          );
        }
        break;

      // F165: Shared test results & console logs
      case "test-results":
        room.broadcast(
          JSON.stringify({
            type: "test-results",
            userId,
            payload,
            timestamp: Date.now(),
          }),
          [ws.id]
        );
        break;

      case "console-log":
        room.broadcast(
          JSON.stringify({
            type: "console-log",
            userId,
            payload,
            timestamp: Date.now(),
          }),
          [ws.id]
        );
        break;

      // F156: Bring Everyone Here broadcast
      case "bring-here":
        room.broadcast(
          JSON.stringify({
            type: "bring-here",
            userId,
            payload,
            timestamp: Date.now(),
          }),
          [ws.id]
        );
        break;

      // F175: Ping/Pong WebSocket latency telemetry
      case "ping":
        ws.send(
          JSON.stringify({
            type: "pong",
            pingId: data.pingId ?? payload?.pingId ?? null,
            clientTimestamp: data.clientTimestamp ?? payload?.clientTimestamp ?? null,
            serverTimestamp: Date.now(),
          })
        );
        break;

      // F168: Runtime room password update (host only)
      case "room-config":
        if (userState?.role === "host" && payload && "password" in payload) {
          this.passwordManager.setPassword(room.id, payload.password ?? null);
          ws.send(
            JSON.stringify({
              type: "room-config-updated",
              room: room.id,
              passwordProtected: this.passwordManager.hasPassword(room.id),
            })
          );
        }
        break;
    }
  }

  onClose(ws: Connection, room: Room) {
    this.rateLimiter.reset(ws.id);
    const entry = this.rooms.get(room.id);
    if (!entry) return;
    entry.users.delete(ws.id);
    room.broadcast(JSON.stringify({ type: "user-left", userId: ws.id }), [ws.id]);

    if (entry.users.size === 0) {
      // F170: Persist Yjs snapshot before evicting inactive room from memory
      void this.snapshotStorage.saveDoc(room.id, entry.doc);
      this.rooms.delete(room.id);
    }
  }

  onError(_ws: Connection, error: Error, _room: Room) {
    console.error("PartyKit error:", error);
  }

  onRequest: PartyKitServer["onRequest"] = () => {
    return new Response("PartyKit WebSocket Server", { status: 200 });
  };
}
