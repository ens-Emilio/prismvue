import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { UserPresence, CollabConfig } from '@prismvue/collab';
import {
  CollaborationManager,
  bindYjsTextToEditor,
  createAwarenessCursorOverlay,
} from '@prismvue/collab';

export const useCollabStore = defineStore('collab', () => {
  const manager = ref<CollaborationManager | null>(null);
  const isConnected = ref(false);
  const remoteUsers = ref<UserPresence[]>([]);
  const localUser = ref<UserPresence | null>(null);
  const roomName = ref<string>('');
  const isJoining = ref(false);
  const connectionError = ref<string | null>(null);

  const sortedUsers = computed(() => {
    return [...remoteUsers.value].sort((a, b) => 
      a.userName.localeCompare(b.userName)
    );
  });

  const userCount = computed(() => remoteUsers.value.length + 1);

  async function joinRoom(config: CollabConfig): Promise<void> {
    if (manager.value?.isConnected()) return;

    isJoining.value = true;
    connectionError.value = null;

    try {
      const collabManager = new CollaborationManager();
      await collabManager.connect(config);
      
      manager.value = collabManager;
      isConnected.value = true;
      roomName.value = config.roomName;
      localUser.value = collabManager.getLocalUser();

      const unsubscribeConnection = collabManager.on('connectionChange', (data) => {
        isConnected.value = data.connected;
      });

      const unsubscribeAwareness = collabManager.on('awarenessChange', (users) => {
        remoteUsers.value = users;
      });

      collabManager.on('sync', (data) => {
        console.log('Collab sync:', data);
      });

      return;
    } catch (error) {
      connectionError.value = error instanceof Error ? error.message : 'Failed to join room';
      throw error;
    } finally {
      isJoining.value = false;
    }
  }

  function leaveRoom(): void {
    manager.value?.disconnect();
    manager.value = null;
    isConnected.value = false;
    remoteUsers.value = [];
    localUser.value = null;
    roomName.value = '';
    connectionError.value = null;
  }

  function updateCursor(line: number, column: number): void {
    manager.value?.updateCursor(line, column);
  }

  function updateSelection(from: number, to: number): void {
    manager.value?.updateSelection(from, to);
  }

  function clearCursor(): void {
    manager.value?.clearCursor();
  }

  function sendMessage(message: any): void {
    manager.value?.sendMessage(message);
  }

  function getUserColor(userId: string): string {
    return CollaborationManager.generateUserColor(userId);
  }

  function bindEditorToCollab(editorView: any, onRemoteChange: (content: string) => void): () => void {
    if (!manager.value) return () => {};

    const doc = manager.value.getDocument();
    const yText = doc.getText(roomName.value || 'main');

    return bindYjsTextToEditor(yText, editorView, onRemoteChange);
  }

  function createCursorOverlay(editorView: any): () => void {
    const awareness = manager.value?.getAwareness();
    if (!awareness) return () => {};

    return createAwarenessCursorOverlay(awareness, editorView, getUserColor);
  }

  return {
    manager,
    isConnected,
    remoteUsers,
    localUser,
    roomName,
    isJoining,
    connectionError,
    sortedUsers,
    userCount,
    joinRoom,
    leaveRoom,
    updateCursor,
    updateSelection,
    clearCursor,
    sendMessage,
    getUserColor,
    bindEditorToCollab,
    createCursorOverlay,
  };
});