/**
 * Room permissions, expiring invite links with short room codes, and
 * Presentation / Classroom mode.
 *
 * Covers: F157, F158, F167.
 */

import * as Y from 'yjs';

export type RoomRole = 'host' | 'editor' | 'viewer';

export function canEdit(role: RoomRole): boolean {
  return role === 'host' || role === 'editor';
}

export function canManageRoom(role: RoomRole): boolean {
  return role === 'host';
}

export function canComment(role: RoomRole): boolean {
  return role === 'host' || role === 'editor' || role === 'viewer';
}

export interface RoomMemberRole {
  userId: string;
  role: RoomRole;
  updatedAt: number;
  updatedBy?: string;
}

/**
 * F157: Room permission manager supporting 'host', 'editor', and 'viewer' roles.
 * Can optionally bind to a Y.Doc so role assignments synchronize automatically.
 */
export class RoomPermissionManager {
  private readonly yMap: Y.Map<RoomMemberRole> | null;
  private readonly localMap: Map<string, RoomMemberRole> = new Map();
  private defaultRole: RoomRole;
  private listeners: Set<(members: RoomMemberRole[]) => void> = new Set();
  private yObserver: (() => void) | null = null;

  constructor(options?: {
    doc?: Y.Doc;
    mapName?: string;
    hostUserId?: string;
    defaultRole?: RoomRole;
  }) {
    this.defaultRole = options?.defaultRole ?? 'editor';
    this.yMap = options?.doc ? options.doc.getMap<RoomMemberRole>(options.mapName ?? 'room:roles') : null;

    if (this.yMap) {
      this.yObserver = () => {
        this.emitChange();
      };
      this.yMap.observe(this.yObserver);
    }

    if (options?.hostUserId) {
      this.assignRoleInternal(options.hostUserId, 'host', 'system');
    }
  }

  private assignRoleInternal(userId: string, role: RoomRole, updatedBy?: string): void {
    const record: RoomMemberRole = {
      userId,
      role,
      updatedAt: Date.now(),
      updatedBy,
    };
    if (this.yMap) {
      this.yMap.set(userId, record);
    } else {
      this.localMap.set(userId, record);
      this.emitChange();
    }
  }

  getDefaultRole(): RoomRole {
    return this.defaultRole;
  }

  setDefaultRole(actorId: string, role: RoomRole): boolean {
    if (!this.canUserManageRoom(actorId)) return false;
    this.defaultRole = role;
    this.emitChange();
    return true;
  }

  getRole(userId: string): RoomRole {
    const entry = this.yMap ? this.yMap.get(userId) : this.localMap.get(userId);
    return entry?.role ?? this.defaultRole;
  }

  setRole(actorId: string, targetUserId: string, role: RoomRole): boolean {
    if (!this.canUserManageRoom(actorId)) {
      return false;
    }
    this.assignRoleInternal(targetUserId, role, actorId);
    return true;
  }

  /** Transfer host privileges to another user (demoting current host to editor). */
  transferHost(currentHostId: string, newHostId: string): boolean {
    if (!this.canUserManageRoom(currentHostId) || currentHostId === newHostId) {
      return false;
    }
    this.assignRoleInternal(newHostId, 'host', currentHostId);
    this.assignRoleInternal(currentHostId, 'editor', currentHostId);
    return true;
  }

  canUserEdit(userId: string): boolean {
    return canEdit(this.getRole(userId));
  }

  canUserManageRoom(userId: string): boolean {
    return canManageRoom(this.getRole(userId));
  }

  listMembers(): RoomMemberRole[] {
    if (this.yMap) {
      return Array.from(this.yMap.values());
    }
    return Array.from(this.localMap.values());
  }

  onChange(listener: (members: RoomMemberRole[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    const members = this.listMembers();
    this.listeners.forEach((cb) => cb(members));
  }

  destroy(): void {
    if (this.yMap && this.yObserver) {
      this.yMap.unobserve(this.yObserver);
    }
    this.listeners.clear();
  }
}

// ---------------------------------------------------------------------------
// F158: Invite links with expiration and short room codes
// ---------------------------------------------------------------------------

const SHORT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * F158: Generate a human-friendly short room code (e.g. "PRISM-4K9Q" or "7X2P-9M4B").
 * Excludes visually ambiguous characters (0, O, 1, I).
 */
export function generateShortRoomCode(options?: {
  prefix?: string;
  segments?: number;
  segmentLength?: number;
}): string {
  const segmentLength = options?.segmentLength ?? 4;
  const segments = options?.segments ?? 2;

  const makeSegment = () => {
    let out = '';
    for (let i = 0; i < segmentLength; i++) {
      const idx = Math.floor(Math.random() * SHORT_CODE_ALPHABET.length);
      out += SHORT_CODE_ALPHABET[idx] ?? 'A';
    }
    return out;
  };

  const parts: string[] = [];
  if (options?.prefix) {
    parts.push(options.prefix.toUpperCase());
  }
  for (let i = 0; i < segments; i++) {
    parts.push(makeSegment());
  }
  return parts.join('-');
}

export interface InviteTokenPayload {
  roomId: string;
  roomCode: string;
  role: RoomRole;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
  nonce: string;
}

export interface CreateInviteLinkOptions {
  baseUrl: string;
  roomId: string;
  roomCode?: string;
  role?: RoomRole;
  createdBy: string;
  ttlMs?: number;
  secret: string;
  now?: number;
}

export interface InviteLinkResult {
  url: string;
  token: string;
  roomCode: string;
  payload: InviteTokenPayload;
}

export interface InviteValidationResult {
  valid: boolean;
  reason?: 'invalid-format' | 'invalid-signature' | 'expired' | 'room-mismatch';
  payload?: InviteTokenPayload;
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, 'base64').toString('utf8');
}

/**
 * Deterministic 64-bit keyed hash (dual FNV-1a 32-bit lanes) for synchronous
 * token signing across browser & Node without external dependencies.
 */
function signPayload(encodedPayload: string, secret: string): string {
  const input = `${secret}:${encodedPayload}:${secret.length}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i + 1) * 31);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * F158: Create a signed, expiring invite link with a short room code.
 */
export function createInviteLink(options: CreateInviteLinkOptions): InviteLinkResult {
  const now = options.now ?? Date.now();
  const ttlMs = options.ttlMs ?? 24 * 60 * 60 * 1000; // default 24h
  const roomCode = options.roomCode ?? generateShortRoomCode();

  const payload: InviteTokenPayload = {
    roomId: options.roomId,
    roomCode,
    role: options.role ?? 'editor',
    createdBy: options.createdBy,
    createdAt: now,
    expiresAt: now + ttlMs,
    nonce: Math.random().toString(36).slice(2, 10),
  };

  const encoded = toBase64Url(JSON.stringify(payload));
  const signature = signPayload(encoded, options.secret);
  const token = `${encoded}.${signature}`;

  const separator = options.baseUrl.includes('?') ? '&' : '?';
  const url = `${options.baseUrl}${separator}room=${encodeURIComponent(roomCode)}&invite=${encodeURIComponent(token)}`;

  return { url, token, roomCode, payload };
}

/**
 * F158: Validate an invite token's format, signature, expiration, and optional room ID.
 */
export function validateInviteToken(
  token: string,
  secret: string,
  options?: { expectedRoomId?: string; now?: number }
): InviteValidationResult {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'invalid-format' };
  }

  const [encoded, signature] = parts;
  const expectedSig = signPayload(encoded, secret);
  if (!timingSafeEqualStr(signature, expectedSig)) {
    return { valid: false, reason: 'invalid-signature' };
  }

  let payload: InviteTokenPayload;
  try {
    payload = JSON.parse(fromBase64Url(encoded)) as InviteTokenPayload;
  } catch {
    return { valid: false, reason: 'invalid-format' };
  }

  if (!payload.roomId || !payload.roomCode || typeof payload.expiresAt !== 'number') {
    return { valid: false, reason: 'invalid-format' };
  }

  const now = options?.now ?? Date.now();
  if (now > payload.expiresAt) {
    return { valid: false, reason: 'expired', payload };
  }

  if (options?.expectedRoomId && payload.roomId !== options.expectedRoomId) {
    return { valid: false, reason: 'room-mismatch', payload };
  }

  return { valid: true, payload };
}

export function parseInviteLink(url: string): { roomCode: string | null; token: string | null } {
  try {
    const parsed = new URL(url);
    return {
      roomCode: parsed.searchParams.get('room'),
      token: parsed.searchParams.get('invite'),
    };
  } catch {
    return { roomCode: null, token: null };
  }
}

// ---------------------------------------------------------------------------
// F167: Presentation / Classroom Mode
// ---------------------------------------------------------------------------

export interface ClassroomState {
  active: boolean;
  instructorId: string | null;
  activeFile?: string;
  activeLine?: number;
  allowedSpeakers: string[];
  updatedAt: number;
}

/**
 * F167: Presentation / Classroom mode controller.
 * When active, only the instructor (host) — and any temporarily granted speakers —
 * can edit files, while students follow along live in read-only mode.
 */
export class ClassroomModeController {
  private readonly permissions: RoomPermissionManager;
  private readonly yMap: Y.Map<any> | null;
  private state: ClassroomState = {
    active: false,
    instructorId: null,
    allowedSpeakers: [],
    updatedAt: Date.now(),
  };
  private listeners: Set<(state: ClassroomState) => void> = new Set();
  private yObserver: (() => void) | null = null;

  constructor(
    permissions: RoomPermissionManager,
    options?: { doc?: Y.Doc; mapName?: string }
  ) {
    this.permissions = permissions;
    this.yMap = options?.doc ? options.doc.getMap(options.mapName ?? 'room:classroom') : null;

    if (this.yMap) {
      this.syncFromYMap();
      this.yObserver = () => {
        this.syncFromYMap();
        this.emit();
      };
      this.yMap.observe(this.yObserver);
    }
  }

  private syncFromYMap(): void {
    if (!this.yMap) return;
    const raw = this.yMap.get('state') as ClassroomState | undefined;
    if (raw) {
      this.state = {
        ...raw,
        allowedSpeakers: Array.isArray(raw.allowedSpeakers) ? [...raw.allowedSpeakers] : [],
      };
    }
  }

  private writeState(next: ClassroomState): void {
    this.state = { ...next, allowedSpeakers: [...next.allowedSpeakers] };
    if (this.yMap) {
      this.yMap.set('state', this.state);
    } else {
      this.emit();
    }
  }

  getState(): ClassroomState {
    return { ...this.state, allowedSpeakers: [...this.state.allowedSpeakers] };
  }

  isActive(): boolean {
    return this.state.active;
  }

  /** Enable classroom mode — only a host can start presentation mode. */
  enable(hostUserId: string, activeFile?: string, activeLine?: number): boolean {
    if (!this.permissions.canUserManageRoom(hostUserId)) {
      return false;
    }
    this.writeState({
      active: true,
      instructorId: hostUserId,
      activeFile,
      activeLine,
      allowedSpeakers: [],
      updatedAt: Date.now(),
    });
    return true;
  }

  /** Disable classroom mode — only a host can end presentation mode. */
  disable(hostUserId: string): boolean {
    if (!this.permissions.canUserManageRoom(hostUserId)) {
      return false;
    }
    this.writeState({
      active: false,
      instructorId: null,
      allowedSpeakers: [],
      updatedAt: Date.now(),
    });
    return true;
  }

  /** Update the instructor's live focus location for students to follow. */
  updateInstructorFocus(instructorId: string, activeFile: string, activeLine?: number): boolean {
    if (!this.state.active || this.state.instructorId !== instructorId) {
      return false;
    }
    this.writeState({
      ...this.state,
      activeFile,
      activeLine,
      updatedAt: Date.now(),
    });
    return true;
  }

  /** Temporarily allow a student to edit during classroom mode. */
  grantTemporaryEdit(hostUserId: string, studentUserId: string): boolean {
    if (!this.state.active || !this.permissions.canUserManageRoom(hostUserId)) {
      return false;
    }
    if (this.state.allowedSpeakers.includes(studentUserId)) return true;
    this.writeState({
      ...this.state,
      allowedSpeakers: [...this.state.allowedSpeakers, studentUserId],
      updatedAt: Date.now(),
    });
    return true;
  }

  revokeTemporaryEdit(hostUserId: string, studentUserId: string): boolean {
    if (!this.state.active || !this.permissions.canUserManageRoom(hostUserId)) {
      return false;
    }
    this.writeState({
      ...this.state,
      allowedSpeakers: this.state.allowedSpeakers.filter((id) => id !== studentUserId),
      updatedAt: Date.now(),
    });
    return true;
  }

  /**
   * Determine whether a user can edit given both room permissions AND classroom mode.
   */
  canUserEditNow(userId: string): boolean {
    if (!this.state.active) {
      return this.permissions.canUserEdit(userId);
    }
    if (userId === this.state.instructorId) {
      return true;
    }
    return this.state.allowedSpeakers.includes(userId);
  }

  onChange(listener: (state: ClassroomState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getState();
    this.listeners.forEach((cb) => cb(snap));
  }

  destroy(): void {
    if (this.yMap && this.yObserver) {
      this.yMap.unobserve(this.yObserver);
    }
    this.listeners.clear();
  }
}
