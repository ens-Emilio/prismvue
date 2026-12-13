/**
 * Presence, remote cursors/selections, participant list, Follow mode,
 * Bring Everyone Here, local identity (no login), and temporary Focus mode.
 *
 * Covers: F151, F152, F154, F155, F156, F172, F174.
 */

export interface CursorPosition {
  line: number;
  column: number;
  filePath?: string;
}

export interface SelectionRange {
  from: number;
  to: number;
  fromLine?: number;
  fromColumn?: number;
  toLine?: number;
  toColumn?: number;
  filePath?: string;
}

export interface ScrollPosition {
  top: number;
  left?: number;
  firstVisibleLine?: number;
}

export interface ParticipantState {
  userId: string;
  userName: string;
  userColor: string;
  avatarUrl?: string;
  activeFile?: string;
  cursor?: CursorPosition | null;
  selection?: SelectionRange | null;
  scroll?: ScrollPosition | null;
  lastActive: number;
  role?: 'host' | 'editor' | 'viewer';
}

export interface ParticipantInfo extends ParticipantState {
  clientId: number;
  initials: string;
  isLocal: boolean;
}

export interface BringHereEvent {
  fromUserId: string;
  fromUserName: string;
  filePath: string;
  line: number;
  column?: number;
  scrollTop?: number;
  timestamp: number;
}

export interface AwarenessLike {
  clientID: number;
  getStates(): Map<number, Record<string, any>>;
  getLocalState(): Record<string, any> | null;
  setLocalStateField(field: string, value: any): void;
  on(event: 'change', cb: (...args: any[]) => void): void;
  off?(event: 'change', cb: (...args: any[]) => void): void;
}

/**
 * Lightweight in-memory Awareness implementation useful for local/headless
 * sessions and deterministic unit tests without requiring a live WebSocket.
 */
export class InMemoryAwareness implements AwarenessLike {
  public readonly clientID: number;
  private states: Map<number, Record<string, any>> = new Map();
  private listeners: Set<(...args: any[]) => void> = new Set();

  constructor(clientID: number = Math.floor(Math.random() * 1_000_000) + 1) {
    this.clientID = clientID;
    this.states.set(clientID, {});
  }

  getStates(): Map<number, Record<string, any>> {
    return this.states;
  }

  getLocalState(): Record<string, any> | null {
    return this.states.get(this.clientID) ?? null;
  }

  setLocalStateField(field: string, value: any): void {
    const current = this.states.get(this.clientID) ?? {};
    this.states.set(this.clientID, { ...current, [field]: value });
    this.emitChange();
  }

  setRemoteState(clientId: number, state: Record<string, any>): void {
    this.states.set(clientId, state);
    this.emitChange();
  }

  removeRemoteState(clientId: number): void {
    if (this.states.delete(clientId)) {
      this.emitChange();
    }
  }

  on(_event: 'change', cb: (...args: any[]) => void): void {
    this.listeners.add(cb);
  }

  off(_event: 'change', cb: (...args: any[]) => void): void {
    this.listeners.delete(cb);
  }

  private emitChange(): void {
    this.listeners.forEach((cb) => cb());
  }
}

export const PRESENCE_PALETTE = [
  '#FF6B6B',
  '#4ECDC4',
  '#45B7D1',
  '#FFBE0B',
  '#FB5607',
  '#8338EC',
  '#3A86FF',
  '#06D6A0',
  '#118AB2',
  '#EF476F',
] as const;

export function pickColorForUser(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  return PRESENCE_PALETTE[Math.abs(hash) % PRESENCE_PALETTE.length] ?? '#4ECDC4';
}

/**
 * F154: Compute 1-2 character initials from a participant display name.
 */
export function getParticipantInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface LocalIdentity {
  userId: string;
  userName: string;
  userColor: string;
  avatarUrl?: string;
}

const DEFAULT_ADJECTIVES = ['Swift', 'Bright', 'Calm', 'Clever', 'Prism', 'Vivid', 'Nimble', 'Solar'];
const DEFAULT_NOUNS = ['Vue', 'Coder', 'Fox', 'Spark', 'Builder', 'Dev', 'Pilot', 'Craft'];

/**
 * F172: Configurable local identity without requiring login.
 * Persists to localStorage (when available) or an injected StorageLike.
 */
export class LocalIdentityStore {
  private readonly storageKey: string;
  private readonly storage: StorageLike | null;
  private identity: LocalIdentity;
  private listeners: Set<(identity: LocalIdentity) => void> = new Set();

  constructor(options?: {
    storageKey?: string;
    storage?: StorageLike | null;
    initial?: Partial<LocalIdentity>;
  }) {
    this.storageKey = options?.storageKey ?? 'prismvue:collab:identity';
    this.storage =
      options?.storage !== undefined
        ? options.storage
        : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
          ? (globalThis.localStorage as StorageLike)
          : null;

    this.identity = this.loadOrCreate(options?.initial);
  }

  private loadOrCreate(initial?: Partial<LocalIdentity>): LocalIdentity {
    let persisted: Partial<LocalIdentity> | null = null;
    if (this.storage) {
      try {
        const raw = this.storage.getItem(this.storageKey);
        if (raw) {
          persisted = JSON.parse(raw) as Partial<LocalIdentity>;
        }
      } catch {
        persisted = null;
      }
    }

    const userId =
      initial?.userId ||
      persisted?.userId ||
      `guest-${Math.random().toString(36).slice(2, 10)}`;
    const userName =
      initial?.userName ||
      persisted?.userName ||
      LocalIdentityStore.generateDefaultName(userId);
    const userColor =
      initial?.userColor || persisted?.userColor || pickColorForUser(userId);
    const avatarUrl = initial?.avatarUrl ?? persisted?.avatarUrl;

    const identity: LocalIdentity = {
      userId,
      userName,
      userColor,
      ...(avatarUrl ? { avatarUrl } : {}),
    };
    this.persist(identity);
    return identity;
  }

  static generateDefaultName(seed: string): string {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash << 5) - hash + seed.charCodeAt(i);
      hash |= 0;
    }
    const adj = DEFAULT_ADJECTIVES[Math.abs(hash) % DEFAULT_ADJECTIVES.length] ?? 'Prism';
    const noun = DEFAULT_NOUNS[Math.abs(hash >> 3) % DEFAULT_NOUNS.length] ?? 'Dev';
    return `${adj} ${noun}`;
  }

  getIdentity(): LocalIdentity {
    return { ...this.identity };
  }

  updateIdentity(patch: Partial<Pick<LocalIdentity, 'userName' | 'userColor' | 'avatarUrl'>>): LocalIdentity {
    const nextName = patch.userName !== undefined ? patch.userName.trim() || this.identity.userName : this.identity.userName;
    const nextColor = patch.userColor !== undefined ? patch.userColor.trim() || this.identity.userColor : this.identity.userColor;
    this.identity = {
      ...this.identity,
      userName: nextName,
      userColor: nextColor,
      ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl } : {}),
    };
    this.persist(this.identity);
    this.listeners.forEach((cb) => cb(this.getIdentity()));
    return this.getIdentity();
  }

  onChange(listener: (identity: LocalIdentity) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private persist(identity: LocalIdentity): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(identity));
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }
}

/**
 * F174: Temporary Focus Mode that hides remote cursors and selections
 * without disconnecting from the collaborative session.
 */
export class FocusModeController {
  private enabled: boolean;
  private listeners: Set<(enabled: boolean) => void> = new Set();

  constructor(initialEnabled = false) {
    this.enabled = initialEnabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.listeners.forEach((cb) => cb(this.enabled));
  }

  toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  shouldRenderRemoteCursors(): boolean {
    return !this.enabled;
  }

  onChange(listener: (enabled: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export interface FollowTargetViewport {
  userId: string;
  userName: string;
  activeFile?: string;
  cursor?: CursorPosition | null;
  scroll?: ScrollPosition | null;
}

/**
 * F155: "Follow User" controller — tracks another participant's active file,
 * cursor, and scroll position and emits viewport sync callbacks.
 */
export class FollowController {
  private followingUserId: string | null = null;
  private viewportListeners: Set<(viewport: FollowTargetViewport) => void> = new Set();
  private stateListeners: Set<(followingUserId: string | null) => void> = new Set();
  private lastViewportKey: string | null = null;

  follow(userId: string): void {
    if (this.followingUserId === userId) return;
    this.followingUserId = userId;
    this.lastViewportKey = null;
    this.stateListeners.forEach((cb) => cb(this.followingUserId));
  }

  unfollow(): void {
    if (this.followingUserId === null) return;
    this.followingUserId = null;
    this.lastViewportKey = null;
    this.stateListeners.forEach((cb) => cb(null));
  }

  getFollowingUserId(): string | null {
    return this.followingUserId;
  }

  isFollowing(userId?: string): boolean {
    if (userId !== undefined) return this.followingUserId === userId;
    return this.followingUserId !== null;
  }

  /**
   * Feed the latest participant list (typically on awareness change).
   * If the followed user left, automatically unfollows.
   * If their file/cursor/scroll changed, notifies viewport listeners.
   */
  syncFromParticipants(participants: ParticipantInfo[]): void {
    if (!this.followingUserId) return;
    const target = participants.find((p) => p.userId === this.followingUserId);
    if (!target) {
      this.unfollow();
      return;
    }

    const viewport: FollowTargetViewport = {
      userId: target.userId,
      userName: target.userName,
      activeFile: target.activeFile,
      cursor: target.cursor ?? null,
      scroll: target.scroll ?? null,
    };

    const key = JSON.stringify({
      f: viewport.activeFile,
      c: viewport.cursor,
      s: viewport.scroll,
    });
    if (key !== this.lastViewportKey) {
      this.lastViewportKey = key;
      this.viewportListeners.forEach((cb) => cb(viewport));
    }
  }

  onViewportSync(listener: (viewport: FollowTargetViewport) => void): () => void {
    this.viewportListeners.add(listener);
    return () => {
      this.viewportListeners.delete(listener);
    };
  }

  onFollowChange(listener: (followingUserId: string | null) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }
}

/**
 * F156: Broadcast a "Bring Everyone Here" navigation signal over Yjs Awareness.
 */
export function broadcastBringEveryoneHere(
  awareness: AwarenessLike,
  payload: Omit<BringHereEvent, 'timestamp'> & { timestamp?: number }
): BringHereEvent {
  const event: BringHereEvent = {
    ...payload,
    timestamp: payload.timestamp ?? Date.now(),
  };
  awareness.setLocalStateField('bringHere', event);
  return event;
}

export interface RemoteCursorSnapshot {
  clientId: number;
  userId: string;
  userName: string;
  userColor: string;
  activeFile?: string;
  cursor: CursorPosition | null;
  selection: SelectionRange | null;
}

/**
 * Unified Presence Manager combining:
 * - F151/F152: Remote cursors & selections via Yjs Awareness
 * - F154: Active participant list with initials/avatar and active file
 * - F155: Follow User controller
 * - F156: Bring Everyone Here broadcast & subscription
 * - F172: LocalIdentityStore integration
 * - F174: FocusModeController (suppresses remote cursor/selection rendering)
 */
export class PresenceManager {
  private readonly awareness: AwarenessLike;
  public readonly identityStore: LocalIdentityStore;
  public readonly followController: FollowController;
  public readonly focusMode: FocusModeController;

  private bringHereListeners: Set<(event: BringHereEvent) => void> = new Set();
  private participantListeners: Set<(participants: ParticipantInfo[]) => void> = new Set();
  private seenBringHereTimestamps: Map<string, number> = new Map();
  private awarenessHandler: () => void;
  private unsubIdentity: () => void;

  constructor(
    awareness: AwarenessLike,
    options?: {
      identityStore?: LocalIdentityStore;
      initialIdentity?: Partial<LocalIdentity>;
      focusMode?: boolean;
    }
  ) {
    this.awareness = awareness;
    this.identityStore =
      options?.identityStore ?? new LocalIdentityStore({ initial: options?.initialIdentity });
    this.followController = new FollowController();
    this.focusMode = new FocusModeController(options?.focusMode ?? false);

    this.syncLocalIdentityToAwareness();

    this.unsubIdentity = this.identityStore.onChange(() => {
      this.syncLocalIdentityToAwareness();
    });

    this.awarenessHandler = () => {
      const participants = this.getParticipants();
      this.followController.syncFromParticipants(participants);
      this.checkBringHereSignals();
      this.participantListeners.forEach((cb) => cb(participants));
    };

    this.awareness.on('change', this.awarenessHandler);
  }

  private syncLocalIdentityToAwareness(): void {
    const id = this.identityStore.getIdentity();
    const existing = (this.awareness.getLocalState()?.user ?? {}) as Partial<ParticipantState>;
    const nextUser: ParticipantState = {
      ...existing,
      userId: id.userId,
      userName: id.userName,
      userColor: id.userColor,
      avatarUrl: id.avatarUrl,
      lastActive: Date.now(),
    };
    this.awareness.setLocalStateField('user', nextUser);
  }

  /** F151: Update local cursor position and optional active file. */
  setCursor(cursor: CursorPosition | null): void {
    const existing = (this.awareness.getLocalState()?.user ?? {}) as Partial<ParticipantState>;
    this.awareness.setLocalStateField('user', {
      ...existing,
      cursor,
      ...(cursor?.filePath ? { activeFile: cursor.filePath } : {}),
      lastActive: Date.now(),
    });
  }

  /** F152: Update local selection range. */
  setSelection(selection: SelectionRange | null): void {
    const existing = (this.awareness.getLocalState()?.user ?? {}) as Partial<ParticipantState>;
    this.awareness.setLocalStateField('user', {
      ...existing,
      selection,
      ...(selection?.filePath ? { activeFile: selection.filePath } : {}),
      lastActive: Date.now(),
    });
  }

  /** F154/F155: Update active file and optional scroll position. */
  setActiveFile(filePath: string, scroll?: ScrollPosition | null): void {
    const existing = (this.awareness.getLocalState()?.user ?? {}) as Partial<ParticipantState>;
    this.awareness.setLocalStateField('user', {
      ...existing,
      activeFile: filePath,
      ...(scroll !== undefined ? { scroll } : {}),
      lastActive: Date.now(),
    });
  }

  /** F155: Update scroll position for followers. */
  setScroll(scroll: ScrollPosition | null): void {
    const existing = (this.awareness.getLocalState()?.user ?? {}) as Partial<ParticipantState>;
    this.awareness.setLocalStateField('user', {
      ...existing,
      scroll,
      lastActive: Date.now(),
    });
  }

  /** F154: List all active participants (including local) with initials and current file. */
  getParticipants(): ParticipantInfo[] {
    const localId = this.identityStore.getIdentity().userId;
    const result: ParticipantInfo[] = [];

    this.awareness.getStates().forEach((state, clientId) => {
      const user = state?.user as ParticipantState | undefined;
      if (!user || !user.userId) return;
      result.push({
        ...user,
        clientId,
        initials: getParticipantInitials(user.userName || user.userId),
        isLocal: clientId === this.awareness.clientID || user.userId === localId,
        lastActive: user.lastActive || Date.now(),
      });
    });

    return result;
  }

  /**
   * F151, F152, F174: Get visible remote cursors & selections.
   * Returns an empty array when Focus Mode (F174) is enabled so UI hides remote overlays
   * without disconnecting from the room.
   */
  getVisibleRemoteCursors(filePath?: string): RemoteCursorSnapshot[] {
    if (!this.focusMode.shouldRenderRemoteCursors()) {
      return [];
    }

    return this.getParticipants()
      .filter((p) => !p.isLocal)
      .filter((p) => (filePath ? p.activeFile === filePath || p.cursor?.filePath === filePath : true))
      .map((p) => ({
        clientId: p.clientId,
        userId: p.userId,
        userName: p.userName,
        userColor: p.userColor,
        activeFile: p.activeFile,
        cursor: p.cursor ?? null,
        selection: p.selection ?? null,
      }));
  }

  /** F156: Summon all participants to the specified file and line. */
  bringEveryoneHere(filePath: string, line: number, column = 1, scrollTop?: number): BringHereEvent {
    const id = this.identityStore.getIdentity();
    return broadcastBringEveryoneHere(this.awareness, {
      fromUserId: id.userId,
      fromUserName: id.userName,
      filePath,
      line,
      column,
      scrollTop,
    });
  }

  onBringHere(listener: (event: BringHereEvent) => void): () => void {
    this.bringHereListeners.add(listener);
    return () => {
      this.bringHereListeners.delete(listener);
    };
  }

  onParticipantsChange(listener: (participants: ParticipantInfo[]) => void): () => void {
    this.participantListeners.add(listener);
    return () => {
      this.participantListeners.delete(listener);
    };
  }

  private checkBringHereSignals(): void {
    const localId = this.identityStore.getIdentity().userId;
    this.awareness.getStates().forEach((state, clientId) => {
      if (clientId === this.awareness.clientID) return;
      const signal = state?.bringHere as BringHereEvent | undefined;
      if (!signal || !signal.filePath || signal.fromUserId === localId) return;

      const prevTs = this.seenBringHereTimestamps.get(signal.fromUserId) ?? 0;
      if (signal.timestamp > prevTs) {
        this.seenBringHereTimestamps.set(signal.fromUserId, signal.timestamp);
        this.bringHereListeners.forEach((cb) => cb(signal));
      }
    });
  }

  destroy(): void {
    this.unsubIdentity();
    this.awareness.off?.('change', this.awarenessHandler);
    this.bringHereListeners.clear();
    this.participantListeners.clear();
  }
}
