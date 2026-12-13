import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import type { CollaborationMessage } from '@prismvue/shared';

export interface UserPresence {
  userId: string;
  userName: string;
  userColor: string;
  cursor?: { line: number; column: number };
  selection?: { from: number; to: number };
  lastActive: number;
}

export interface CollabConfig {
  roomName: string;
  userId: string;
  userName: string;
  userColor: string;
  websocketUrl: string;
  awarenessEnabled?: boolean;
}

export class CollaborationManager {
  private doc: Y.Doc;
  private provider: WebsocketProvider | null = null;
  private awareness: any = null;
  private config: CollabConfig | null = null;
  private listeners: Map<string, Set<(data: any) => void>> = new Map();
  private connected = false;
  private localUser: UserPresence;

  constructor() {
    this.doc = new Y.Doc();
    this.localUser = {
      userId: '',
      userName: '',
      userColor: '',
      lastActive: Date.now(),
    };
  }

  async connect(config: CollabConfig): Promise<void> {
    this.config = config;
    this.localUser = {
      userId: config.userId,
      userName: config.userName,
      userColor: config.userColor,
      lastActive: Date.now(),
    };

    this.provider = new WebsocketProvider(
      config.websocketUrl,
      config.roomName,
      this.doc,
      { connect: true }
    );

    this.awareness = this.provider.awareness;
    this.awareness.setLocalStateField('user', {
      ...this.localUser,
      cursor: null,
      selection: null,
    });

    this.provider.on('status', (event: { status: string }) => {
      this.connected = event.status === 'connected';
      this.emit('connectionChange', { connected: this.connected });
    });

    this.provider.on('sync', (isSynced: boolean) => {
      this.emit('sync', { synced: isSynced });
    });

    this.awareness.on('change', () => {
      this.emit('awarenessChange', this.getRemoteUsers());
    });

    this.doc.on('update', (update: Uint8Array, origin: any) => {
      this.emit('documentUpdate', { update, origin });
    });

    return new Promise((resolve) => {
      if (this.provider?.wsconnected) {
        resolve();
      } else {
        this.provider?.once('sync', () => resolve());
      }
    });
  }

  disconnect(): void {
    if (this.provider) {
      this.provider.destroy();
      this.provider = null;
    }
    this.awareness = null;
    this.connected = false;
    this.emit('connectionChange', { connected: false });
  }

  getDocument(): Y.Doc {
    return this.doc;
  }

  getAwareness(): any {
    return this.awareness;
  }

  getText(typeName: string): Y.Text {
    return this.doc.getText(typeName);
  }

  getRemoteUsers(): UserPresence[] {
    if (!this.awareness) return [];

    const users: UserPresence[] = [];
    this.awareness.getStates().forEach((state: any, clientId: number) => {
      if (state.user && state.user.userId !== this.localUser.userId) {
        users.push({
          ...state.user,
          lastActive: state.user.lastActive || Date.now(),
        });
      }
    });
    return users;
  }

  updateCursor(line: number, column: number): void {
    if (!this.awareness) return;

    const state = this.awareness.getLocalState();
    this.awareness.setLocalStateField('user', {
      ...state.user,
      cursor: { line, column },
      lastActive: Date.now(),
    });
  }

  updateSelection(from: number, to: number): void {
    if (!this.awareness) return;

    const state = this.awareness.getLocalState();
    this.awareness.setLocalStateField('user', {
      ...state.user,
      selection: { from, to },
      lastActive: Date.now(),
    });
  }

  clearCursor(): void {
    if (!this.awareness) return;

    const state = this.awareness.getLocalState();
    this.awareness.setLocalStateField('user', {
      ...state.user,
      cursor: null,
      selection: null,
    });
  }

  sendMessage(message: CollaborationMessage): void {
    if (!this.provider || !this.connected) return;

    this.provider.ws?.send(JSON.stringify(message));
  }

  on(event: string, callback: (data: any) => void): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback);

    return () => {
      this.listeners.get(event)?.delete(callback);
    };
  }

  private emit(event: string, data: any): void {
    this.listeners.get(event)?.forEach((callback) => callback(data));
  }

  isConnected(): boolean {
    return this.connected;
  }

  getLocalUser(): UserPresence {
    return this.localUser;
  }

  static generateUserColor(userId: string): string {
    const colors = [
      '#FF6B6B', '#4ECDC4', '#45B7D1', '#FFBE0B', '#FB5607',
      '#8338EC', '#3A86FF', '#06D6A0', '#118AB2', '#EF476F',
    ];
    let hash = 0;
    for (let i = 0; i < userId.length; i++) {
      hash = ((hash << 5) - hash) + userId.charCodeAt(i);
      hash |= 0;
    }
    return colors[Math.abs(hash) % colors.length] ?? '#42b883';
  }
}

export function createCollaborationManager(): CollaborationManager {
  return new CollaborationManager();
}

export function createYjsDoc(): Y.Doc {
  return new Y.Doc();
}

export function createYjsText(doc: Y.Doc, name: string): Y.Text {
  return doc.getText(name);
}

export function bindYjsTextToEditor(
  yText: Y.Text,
  editorView: any,
  onRemoteChange: (content: string) => void
): () => void {
  let isRemoteUpdate = false;

  const observer = () => {
    if (!isRemoteUpdate) {
      const content = yText.toString();
      onRemoteChange(content);
    }
  };

  yText.observe(observer);

  const unbindEditor = editorView.state.doc.observe((changes: any) => {
    if (isRemoteUpdate) return;

    isRemoteUpdate = true;
    yText.delete(0, yText.length);
    yText.insert(0, changes.state.doc.toString());
    isRemoteUpdate = false;
  });

  return () => {
    yText.unobserve(observer);
    unbindEditor();
  };
}

export function createAwarenessCursorOverlay(
  awareness: any,
  editorView: any,
  getUserColor: (userId: string) => string
): () => void {
  const cursors = new Map<number, HTMLElement>();

  const updateCursors = () => {
    awareness.getStates().forEach((state: any, clientId: number) => {
      if (!state.user || state.user.userId === awareness.getLocalState()?.user?.userId) {
        const cursor = cursors.get(clientId);
        if (cursor) {
          cursor.remove();
          cursors.delete(clientId);
        }
        return;
      }

      if (!state.user.cursor) return;

      let cursor = cursors.get(clientId);
      if (!cursor) {
        cursor = document.createElement('div');
        cursor.className = 'remote-cursor';
        cursor.style.cssText = `
          position: absolute;
          width: 2px;
          height: 1.2em;
          background-color: ${state.user.userColor};
          pointer-events: none;
          z-index: 100;
          transition: all 0.1s ease;
        `;
        const label = document.createElement('div');
        label.className = 'remote-cursor-label';
        label.textContent = state.user.userName;
        label.style.cssText = `
          position: absolute;
          top: -1.4em;
          left: 0;
          font-size: 0.7em;
          background-color: ${state.user.userColor};
          color: white;
          padding: 1px 4px;
          border-radius: 2px;
          white-space: nowrap;
        `;
        cursor.appendChild(label);
        cursors.set(clientId, cursor);
        editorView.scrollDOM.appendChild(cursor);
      }

      const coords = editorView.coordsAtPos(state.user.cursor.line, state.user.cursor.column);
      if (coords) {
        cursor.style.left = `${coords.left}px`;
        cursor.style.top = `${coords.top}px`;
      }
    });
  };

  const unsubscribe = awareness.on('change', updateCursors);
  updateCursors();

  return () => {
    unsubscribe();
    cursors.forEach((cursor) => cursor.remove());
    cursors.clear();
  };
}

// Phase 7 — Collaboration & Real-Time Features (F151–F175)
export * from './presence';
export * from './vfsSync';
export * from './permissions';
export * from './reviewAndChat';
export * from './connection';
