/**
 * Inline code review comments & threads, sidebar room chat with @mentions and
 * file:line references, room activity log, and collaborative toast notifications.
 *
 * Covers: F159, F160, F161, F166, F171.
 */

import * as Y from 'yjs';

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// ---------------------------------------------------------------------------
// F159 & F160: Inline Comments with Reply Threads & Resolved Status
// ---------------------------------------------------------------------------

export interface CommentReply {
  id: string;
  authorId: string;
  authorName: string;
  authorColor?: string;
  body: string;
  createdAt: number;
}

export interface InlineCommentThread {
  id: string;
  filePath: string;
  line: number;
  endLine?: number;
  authorId: string;
  authorName: string;
  authorColor?: string;
  body: string;
  createdAt: number;
  updatedAt: number;
  resolved: boolean;
  resolvedBy?: string;
  resolvedAt?: number;
  replies: CommentReply[];
}

export interface AddCommentInput {
  filePath: string;
  line: number;
  endLine?: number;
  authorId: string;
  authorName: string;
  authorColor?: string;
  body: string;
}

export interface AddReplyInput {
  authorId: string;
  authorName: string;
  authorColor?: string;
  body: string;
}

/**
 * F159 & F160: Stores inline comments anchored to file + line with reply threads
 * and resolved/reopen lifecycle inside a shared Y.Map.
 */
export class InlineCommentStore {
  private readonly doc: Y.Doc;
  private readonly yMap: Y.Map<InlineCommentThread>;
  private readonly listeners: Set<(threads: InlineCommentThread[]) => void> = new Set();
  private readonly observer: () => void;

  constructor(doc: Y.Doc, mapName = 'collab:comments') {
    this.doc = doc;
    this.yMap = doc.getMap<InlineCommentThread>(mapName);
    this.observer = () => {
      const threads = this.getAllComments();
      this.listeners.forEach((cb) => cb(threads));
    };
    this.yMap.observe(this.observer);
  }

  addComment(input: AddCommentInput): InlineCommentThread {
    const now = Date.now();
    const thread: InlineCommentThread = {
      id: createId('cmt'),
      filePath: input.filePath,
      line: input.line,
      ...(input.endLine !== undefined ? { endLine: input.endLine } : {}),
      authorId: input.authorId,
      authorName: input.authorName,
      ...(input.authorColor ? { authorColor: input.authorColor } : {}),
      body: input.body,
      createdAt: now,
      updatedAt: now,
      resolved: false,
      replies: [],
    };
    this.doc.transact(() => {
      this.yMap.set(thread.id, thread);
    });
    return thread;
  }

  addReply(threadId: string, input: AddReplyInput): CommentReply | null {
    const existing = this.yMap.get(threadId);
    if (!existing) return null;

    const now = Date.now();
    const reply: CommentReply = {
      id: createId('rep'),
      authorId: input.authorId,
      authorName: input.authorName,
      ...(input.authorColor ? { authorColor: input.authorColor } : {}),
      body: input.body,
      createdAt: now,
    };

    const updated: InlineCommentThread = {
      ...existing,
      updatedAt: now,
      replies: [...existing.replies, reply],
    };

    this.doc.transact(() => {
      this.yMap.set(threadId, updated);
    });
    return reply;
  }

  resolveComment(threadId: string, resolvedBy: string): boolean {
    const existing = this.yMap.get(threadId);
    if (!existing) return false;

    const now = Date.now();
    this.doc.transact(() => {
      this.yMap.set(threadId, {
        ...existing,
        resolved: true,
        resolvedBy,
        resolvedAt: now,
        updatedAt: now,
      });
    });
    return true;
  }

  reopenComment(threadId: string): boolean {
    const existing = this.yMap.get(threadId);
    if (!existing) return false;

    const { resolvedBy: _rb, resolvedAt: _ra, ...rest } = existing;
    this.doc.transact(() => {
      this.yMap.set(threadId, {
        ...rest,
        resolved: false,
        updatedAt: Date.now(),
      });
    });
    return true;
  }

  deleteComment(threadId: string): boolean {
    if (!this.yMap.has(threadId)) return false;
    this.doc.transact(() => {
      this.yMap.delete(threadId);
    });
    return true;
  }

  getComment(threadId: string): InlineCommentThread | undefined {
    return this.yMap.get(threadId);
  }

  getAllComments(): InlineCommentThread[] {
    return Array.from(this.yMap.values()).sort((a, b) => a.createdAt - b.createdAt);
  }

  getCommentsByFile(filePath: string, options?: { includeResolved?: boolean }): InlineCommentThread[] {
    const includeResolved = options?.includeResolved ?? true;
    return this.getAllComments().filter(
      (c) => c.filePath === filePath && (includeResolved || !c.resolved)
    );
  }

  getCommentsByLine(filePath: string, line: number): InlineCommentThread[] {
    return this.getAllComments().filter((c) => c.filePath === filePath && c.line === line);
  }

  getOpenComments(): InlineCommentThread[] {
    return this.getAllComments().filter((c) => !c.resolved);
  }

  onChange(listener: (threads: InlineCommentThread[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  destroy(): void {
    this.yMap.unobserve(this.observer);
    this.listeners.clear();
  }
}

// ---------------------------------------------------------------------------
// F161: Room Chat with @mention and file:line Reference Parsers
// ---------------------------------------------------------------------------

export interface FileLineReference {
  raw: string;
  filePath: string;
  line: number;
  endLine?: number;
  startIndex: number;
  endIndex: number;
}

export interface ChatMessage {
  id: string;
  authorId: string;
  authorName: string;
  authorColor?: string;
  text: string;
  mentions: string[];
  fileReferences: FileLineReference[];
  timestamp: number;
}

/**
 * Extract unique @username mentions from chat text (ignoring email addresses).
 */
export function parseMentions(text: string): string[] {
  const mentions = new Set<string>();
  const regex = /(?:^|[\s([{"'])@([a-zA-Z0-9_.-]{1,32})\b/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[1]) {
      mentions.add(match[1]);
    }
  }
  return Array.from(mentions);
}

/**
 * Extract clickable file:line (or file:line-endLine) references from chat text.
 * Supports paths such as `src/App.vue:42`, `components/Counter.vue:10-25`, `main.ts:3`.
 */
export function parseFileLineReferences(text: string): FileLineReference[] {
  const refs: FileLineReference[] = [];
  const regex =
    /(?:^|[\s([{"'`])((?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+\.[a-zA-Z0-9]+):(\d+)(?:-(\d+))?\b/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const filePath = match[1];
    const lineStr = match[2];
    const endLineStr = match[3];
    if (!filePath || !lineStr) continue;

    const line = Number.parseInt(lineStr, 10);
    const endLine = endLineStr ? Number.parseInt(endLineStr, 10) : undefined;
    if (!Number.isFinite(line) || line <= 0) continue;

    const raw = endLine !== undefined ? `${filePath}:${line}-${endLine}` : `${filePath}:${line}`;
    const startIndex = match.index + (match[0].length - raw.length);
    refs.push({
      raw,
      filePath,
      line,
      ...(endLine !== undefined && endLine >= line ? { endLine } : {}),
      startIndex,
      endIndex: startIndex + raw.length,
    });
  }
  return refs;
}

/**
 * F161: Sidebar room chat store backed by Y.Array with automatic parsing of
 * @mentions and clickable file:line references.
 */
export class RoomChatStore {
  private readonly doc: Y.Doc;
  private readonly yArray: Y.Array<ChatMessage>;
  private readonly maxMessages: number;
  private readonly messageListeners: Set<(msg: ChatMessage) => void> = new Set();
  private readonly listListeners: Set<(messages: ChatMessage[]) => void> = new Set();
  private readonly observer: (event: Y.YArrayEvent<ChatMessage>) => void;

  constructor(doc: Y.Doc, options?: { arrayName?: string; maxMessages?: number }) {
    this.doc = doc;
    this.yArray = doc.getArray<ChatMessage>(options?.arrayName ?? 'collab:chat');
    this.maxMessages = options?.maxMessages ?? 500;

    this.observer = (event: Y.YArrayEvent<ChatMessage>) => {
      event.changes.added.forEach((item) => {
        const values = item.content.getContent() as ChatMessage[];
        values.forEach((msg) => {
          this.messageListeners.forEach((cb) => cb(msg));
        });
      });
      const all = this.getMessages();
      this.listListeners.forEach((cb) => cb(all));
    };

    this.yArray.observe(this.observer);
  }

  sendMessage(input: {
    authorId: string;
    authorName: string;
    authorColor?: string;
    text: string;
    timestamp?: number;
  }): ChatMessage {
    const trimmed = input.text.trim();
    if (!trimmed) {
      throw new Error('Chat message cannot be empty');
    }

    const message: ChatMessage = {
      id: createId('msg'),
      authorId: input.authorId,
      authorName: input.authorName,
      ...(input.authorColor ? { authorColor: input.authorColor } : {}),
      text: trimmed,
      mentions: parseMentions(trimmed),
      fileReferences: parseFileLineReferences(trimmed),
      timestamp: input.timestamp ?? Date.now(),
    };

    this.doc.transact(() => {
      this.yArray.push([message]);
      if (this.yArray.length > this.maxMessages) {
        this.yArray.delete(0, this.yArray.length - this.maxMessages);
      }
    });

    return message;
  }

  getMessages(): ChatMessage[] {
    return this.yArray.toArray();
  }

  getMessagesMentioning(userHandle: string): ChatMessage[] {
    const lower = userHandle.toLowerCase();
    return this.getMessages().filter((m) =>
      m.mentions.some((mention) => mention.toLowerCase() === lower)
    );
  }

  clear(): void {
    this.doc.transact(() => {
      if (this.yArray.length > 0) {
        this.yArray.delete(0, this.yArray.length);
      }
    });
  }

  onMessage(listener: (msg: ChatMessage) => void): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  onChange(listener: (messages: ChatMessage[]) => void): () => void {
    this.listListeners.add(listener);
    return () => {
      this.listListeners.delete(listener);
    };
  }

  destroy(): void {
    this.yArray.unobserve(this.observer);
    this.messageListeners.clear();
    this.listListeners.clear();
  }
}

// ---------------------------------------------------------------------------
// F166: Room Activity History Log
// ---------------------------------------------------------------------------

export type ActivityAction =
  | 'file-create'
  | 'file-edit'
  | 'file-rename'
  | 'file-delete'
  | 'comment-add'
  | 'comment-resolve'
  | 'user-join'
  | 'user-leave'
  | 'role-change'
  | 'classroom-toggle';

export interface ActivityEntry {
  id: string;
  action: ActivityAction;
  userId: string;
  userName: string;
  filePath?: string;
  details?: string;
  timestamp: number;
}

/**
 * F166: Tracks room activity history (who edited which file and when) over Y.Array.
 */
export class ActivityLogStore {
  private readonly doc: Y.Doc;
  private readonly yArray: Y.Array<ActivityEntry>;
  private readonly maxEntries: number;
  private readonly listeners: Set<(entries: ActivityEntry[]) => void> = new Set();
  private readonly observer: () => void;

  constructor(doc: Y.Doc, options?: { arrayName?: string; maxEntries?: number }) {
    this.doc = doc;
    this.yArray = doc.getArray<ActivityEntry>(options?.arrayName ?? 'collab:activity');
    this.maxEntries = options?.maxEntries ?? 300;

    this.observer = () => {
      const entries = this.getActivities();
      this.listeners.forEach((cb) => cb(entries));
    };
    this.yArray.observe(this.observer);
  }

  record(input: Omit<ActivityEntry, 'id' | 'timestamp'> & { timestamp?: number }): ActivityEntry {
    const entry: ActivityEntry = {
      id: createId('act'),
      action: input.action,
      userId: input.userId,
      userName: input.userName,
      ...(input.filePath ? { filePath: input.filePath } : {}),
      ...(input.details ? { details: input.details } : {}),
      timestamp: input.timestamp ?? Date.now(),
    };

    this.doc.transact(() => {
      this.yArray.push([entry]);
      if (this.yArray.length > this.maxEntries) {
        this.yArray.delete(0, this.yArray.length - this.maxEntries);
      }
    });

    return entry;
  }

  getActivities(limit?: number): ActivityEntry[] {
    const all = this.yArray.toArray();
    if (limit !== undefined && limit >= 0) {
      return all.slice(-limit);
    }
    return all;
  }

  getActivitiesByFile(filePath: string): ActivityEntry[] {
    return this.getActivities().filter((e) => e.filePath === filePath);
  }

  getActivitiesByUser(userId: string): ActivityEntry[] {
    return this.getActivities().filter((e) => e.userId === userId);
  }

  clear(): void {
    this.doc.transact(() => {
      if (this.yArray.length > 0) {
        this.yArray.delete(0, this.yArray.length);
      }
    });
  }

  onChange(listener: (entries: ActivityEntry[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  destroy(): void {
    this.yArray.unobserve(this.observer);
    this.listeners.clear();
  }
}

// ---------------------------------------------------------------------------
// F171: Collaborative Toast Notifications (Join, Leave, Mentions)
// ---------------------------------------------------------------------------

export type CollabToastType = 'user-joined' | 'user-left' | 'mention' | 'bring-here' | 'classroom';

export interface CollabToast {
  id: string;
  type: CollabToastType;
  title: string;
  message: string;
  userId?: string;
  userName?: string;
  userColor?: string;
  filePath?: string;
  line?: number;
  timestamp: number;
  durationMs: number;
}

export function createJoinToast(user: {
  userId: string;
  userName: string;
  userColor?: string;
}): CollabToast {
  return {
    id: createId('toast'),
    type: 'user-joined',
    title: 'Participant joined',
    message: `${user.userName} joined the session`,
    userId: user.userId,
    userName: user.userName,
    userColor: user.userColor,
    timestamp: Date.now(),
    durationMs: 3500,
  };
}

export function createLeaveToast(user: {
  userId: string;
  userName: string;
  userColor?: string;
}): CollabToast {
  return {
    id: createId('toast'),
    type: 'user-left',
    title: 'Participant left',
    message: `${user.userName} left the session`,
    userId: user.userId,
    userName: user.userName,
    userColor: user.userColor,
    timestamp: Date.now(),
    durationMs: 3500,
  };
}

export function createMentionToast(message: ChatMessage, targetHandle: string): CollabToast {
  const firstRef = message.fileReferences[0];
  return {
    id: createId('toast'),
    type: 'mention',
    title: `${message.authorName} mentioned @${targetHandle}`,
    message: message.text,
    userId: message.authorId,
    userName: message.authorName,
    userColor: message.authorColor,
    ...(firstRef ? { filePath: firstRef.filePath, line: firstRef.line } : {}),
    timestamp: message.timestamp,
    durationMs: 5000,
  };
}

/**
 * F171: Stateful toast notification generator that diffs participant sets
 * (for join/leave toasts) and watches chat messages (for @mention toasts).
 */
export class CollabNotificationGenerator {
  private readonly localUserId: string;
  private readonly localHandles: Set<string>;
  private readonly listeners: Set<(toast: CollabToast) => void> = new Set();
  private knownUsers: Map<string, { userId: string; userName: string; userColor?: string }> =
    new Map();
  private initialized = false;

  constructor(options: { localUserId: string; localUserName: string; aliases?: string[] }) {
    this.localUserId = options.localUserId;
    this.localHandles = new Set(
      [options.localUserName, options.localUserId, ...(options.aliases ?? [])]
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean)
    );
  }

  /**
   * Feed the latest participant list. First call seeds baseline without spamming toasts.
   */
  processParticipants(
    participants: Array<{ userId: string; userName: string; userColor?: string }>
  ): CollabToast[] {
    const generated: CollabToast[] = [];
    const nextMap = new Map<string, { userId: string; userName: string; userColor?: string }>();

    for (const p of participants) {
      if (p.userId === this.localUserId) continue;
      nextMap.set(p.userId, p);
    }

    if (!this.initialized) {
      this.knownUsers = nextMap;
      this.initialized = true;
      return generated;
    }

    // Joined
    for (const [id, user] of nextMap.entries()) {
      if (!this.knownUsers.has(id)) {
        const toast = createJoinToast(user);
        generated.push(toast);
        this.emit(toast);
      }
    }

    // Left
    for (const [id, user] of this.knownUsers.entries()) {
      if (!nextMap.has(id)) {
        const toast = createLeaveToast(user);
        generated.push(toast);
        this.emit(toast);
      }
    }

    this.knownUsers = nextMap;
    return generated;
  }

  /**
   * Inspect an incoming chat message and emit a toast if the local user is @mentioned.
   */
  processChatMessage(message: ChatMessage): CollabToast | null {
    if (message.authorId === this.localUserId) return null;
    const matched = message.mentions.find((m) => this.localHandles.has(m.toLowerCase()));
    if (!matched) return null;

    const toast = createMentionToast(message, matched);
    this.emit(toast);
    return toast;
  }

  onToast(listener: (toast: CollabToast) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(toast: CollabToast): void {
    this.listeners.forEach((cb) => cb(toast));
  }
}
