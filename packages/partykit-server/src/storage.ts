/**
 * Persistent Yjs room snapshot storage for resuming rooms after total disconnection.
 *
 * Covers: F170.
 */

import * as Y from 'yjs';

export interface RoomSnapshot {
  roomId: string;
  /** Encoded Yjs state update bytes serialized as a number array for JSON/KV portability. */
  state: number[];
  updatedAt: number;
  byteLength: number;
}

export interface SnapshotStorageAdapter {
  get(roomId: string): RoomSnapshot | null | Promise<RoomSnapshot | null>;
  put(roomId: string, snapshot: RoomSnapshot): void | Promise<void>;
  delete(roomId: string): void | Promise<void>;
}

/**
 * In-memory snapshot adapter (default for local dev, tests, and single-instance servers).
 */
export class InMemorySnapshotAdapter implements SnapshotStorageAdapter {
  private readonly store: Map<string, RoomSnapshot> = new Map();

  get(roomId: string): RoomSnapshot | null {
    const snap = this.store.get(roomId);
    return snap ? { ...snap, state: [...snap.state] } : null;
  }

  put(roomId: string, snapshot: RoomSnapshot): void {
    this.store.set(roomId, { ...snapshot, state: [...snapshot.state] });
  }

  delete(roomId: string): void {
    this.store.delete(roomId);
  }

  has(roomId: string): boolean {
    return this.store.has(roomId);
  }

  size(): number {
    return this.store.size;
  }
}

export interface PartyKitStorageLike {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean | void>;
}

/**
 * Adapter backed by PartyKit's durable `room.storage` API.
 */
export class PartyKitRoomStorageAdapter implements SnapshotStorageAdapter {
  private readonly storage: PartyKitStorageLike;
  private readonly keyPrefix: string;

  constructor(storage: PartyKitStorageLike, keyPrefix = 'yjs:snapshot:') {
    this.storage = storage;
    this.keyPrefix = keyPrefix;
  }

  async get(roomId: string): Promise<RoomSnapshot | null> {
    const found = await this.storage.get<RoomSnapshot>(`${this.keyPrefix}${roomId}`);
    return found ?? null;
  }

  async put(roomId: string, snapshot: RoomSnapshot): Promise<void> {
    await this.storage.put(`${this.keyPrefix}${roomId}`, snapshot);
  }

  async delete(roomId: string): Promise<void> {
    await this.storage.delete(`${this.keyPrefix}${roomId}`);
  }
}

/**
 * F170: High-level Yjs snapshot persistence manager.
 * Encodes a Y.Doc to a snapshot on save and applies the persisted state to a fresh
 * Y.Doc when a room is reopened after all participants disconnected.
 */
export class RoomSnapshotStorage {
  private readonly adapter: SnapshotStorageAdapter;

  constructor(adapter: SnapshotStorageAdapter = new InMemorySnapshotAdapter()) {
    this.adapter = adapter;
  }

  saveDoc(roomId: string, doc: Y.Doc, now = Date.now()): RoomSnapshot | Promise<RoomSnapshot> {
    const encoded = Y.encodeStateAsUpdate(doc);
    const snapshot: RoomSnapshot = {
      roomId,
      state: Array.from(encoded),
      updatedAt: now,
      byteLength: encoded.byteLength,
    };
    const maybePromise = this.adapter.put(roomId, snapshot);
    if (maybePromise && typeof (maybePromise as Promise<void>).then === 'function') {
      return (maybePromise as Promise<void>).then(() => snapshot);
    }
    return snapshot;
  }

  restoreDoc(roomId: string, doc: Y.Doc): boolean | Promise<boolean> {
    const maybeSnap = this.adapter.get(roomId);
    if (maybeSnap && typeof (maybeSnap as Promise<RoomSnapshot | null>).then === 'function') {
      return (maybeSnap as Promise<RoomSnapshot | null>).then((snap) => {
        if (!snap || snap.state.length === 0) return false;
        Y.applyUpdate(doc, new Uint8Array(snap.state));
        return true;
      });
    }
    const snap = maybeSnap as RoomSnapshot | null;
    if (!snap || snap.state.length === 0) return false;
    Y.applyUpdate(doc, new Uint8Array(snap.state));
    return true;
  }

  getSnapshot(roomId: string): RoomSnapshot | null | Promise<RoomSnapshot | null> {
    return this.adapter.get(roomId);
  }

  deleteSnapshot(roomId: string): void | Promise<void> {
    return this.adapter.delete(roomId);
  }
}
