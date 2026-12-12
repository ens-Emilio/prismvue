<template>
  <div class="editor-view">
    <div class="editor-toolbar" role="toolbar" aria-label="Editor actions">
      <div class="toolbar-left">
        <span class="file-path" v-if="filePath">{{ filePath }}</span>
        <span class="file-status" :class="statusClass" v-if="filePath">
          {{ statusText }}
        </span>
        <div v-if="filePath?.endsWith('.vue')" class="sfc-signature" aria-label="SFC Blocks">
          <span class="sfc-dot sfc-template">&lt;template&gt;</span>
          <span class="sfc-dot sfc-script">&lt;script&gt;</span>
          <span class="sfc-dot sfc-style">&lt;style&gt;</span>
        </div>
      </div>
      <div class="toolbar-right">
        <select class="language-select" v-model="language" @change="updateLanguage" aria-label="Language mode">
          <option value="vue">Vue</option>
          <option value="typescript">TypeScript</option>
          <option value="javascript">JavaScript</option>
          <option value="css">CSS</option>
          <option value="html">HTML</option>
          <option value="json">JSON</option>
        </select>
        <button class="btn btn-ghost" @click="formatCode" aria-label="Format code" title="Format (Shift+Alt+F)">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M10 2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6"/>
            <path d="M14 2h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/>
            <line x1="8" y1="12" x2="16" y2="12"/>
            <line x1="8" y1="6" x2="16" y2="6"/>
          </svg>
        </button>
        <button class="btn btn-ghost" @click="toggleMinimap" :aria-pressed="showMinimap" aria-label="Toggle minimap" title="Minimap">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1"/>
            <rect x="14" y="3" width="7" height="7" rx="1"/>
            <rect x="3" y="14" width="7" height="7" rx="1"/>
            <rect x="14" y="14" width="7" height="7" rx="1"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="editor-wrapper">
      <div class="editor-container" ref="editorContainer"></div>
      <div class="minimap" v-show="showMinimap" ref="minimapContainer"></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, nextTick, computed } from 'vue';
import { useEditor } from '@prismvue/editor-core';
import type { EditorConfig, Diagnostic } from '@prismvue/editor-core';
import { useEditorStore } from '@/stores/editor';
import { useFileSystemStore } from '@/stores/fileSystem';
import { useCollabStore } from '@/stores/collab';

interface Props {
  filePath: string | null;
  content: string;
}

interface Emits {
  'content-change': [{ path: string; content: string }];
  'cursor-change': [{ line: number; column: number }];
  'selection-change': [{ from: number; to: number }];
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const editorStore = useEditorStore();
const fileSystem = useFileSystemStore();
const collab = useCollabStore();

const editorContainer = ref<HTMLElement | null>(null);
const minimapContainer = ref<HTMLElement | null>(null);

const language = ref(props.filePath ? getLanguageFromPath(props.filePath) : 'vue');
const showMinimap = ref(false);
const cursorPosition = ref<{ line: number; column: number } | null>(null);
const selectionLength = ref(0);
const eolType = 'LF';
const eolLabel = 'LF';
const indentSize = 2;
const indentLabel = `Spaces: ${indentSize}`;
const statusText = computed(() => fileSystem.hasUnsavedChanges ? 'Modified' : 'Saved');
const statusClass = computed(() => fileSystem.hasUnsavedChanges ? 'modified' : 'saved');

let editorView: any = null;
let editorState: any = null;
let contentChangeHandler: (() => void) | null = null;

const {
  editorView: editorViewRef,
  editorState: editorStateRef,
  content,
  setContent,
  getContent,
  setDiagnostics,
  focus,
  updateConfig,
  containerRef,
} = useEditor({
  initialContent: props.content,
  config: editorStore.config,
  containerRef: editorContainer,
  onChange: handleContentChange,
  onDiagnosticsChange: (diagnostics) => {
    if (props.filePath) {
      editorStore.setDiagnostics(props.filePath, diagnostics);
    }
  },
});

function getLanguageFromPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'vue': return 'vue';
    case 'ts': case 'tsx': return 'typescript';
    case 'js': case 'jsx': return 'javascript';
    case 'css': case 'scss': case 'sass': return 'css';
    case 'html': return 'html';
    case 'json': return 'json';
    default: return 'vue';
  }
}

function handleContentChange(newContent: string): void {
  emit('content-change', { path: props.filePath || '', content: newContent });
}

function updateLanguage(): void {
  if (editorViewRef.value) {
    // Re-create editor with new language
    const newConfig = { ...editorStore.config, language: language.value };
    updateConfig(newConfig);
  }
}

function formatCode(): void {
  if (editorViewRef.value) {
    // Re-indent / trigger editor focus on format action
    editorViewRef.value.focus();
  }
}

function toggleMinimap(): void {
  showMinimap.value = !showMinimap.value;
}

function changeIndent(): void {
  // Show indent options
}

watch(() => props.content, (newContent) => {
  if (editorViewRef.value && newContent !== getContent()) {
    setContent(newContent);
  }
}, { immediate: false });

watch(() => editorStore.config, (newConfig) => {
  updateConfig(newConfig);
}, { deep: true });

watch(() => props.filePath, (newPath) => {
  if (newPath) {
    language.value = getLanguageFromPath(newPath);
    updateLanguage();
  }
});

onMounted(async () => {
  await nextTick();
  
  // Editor is initialized by useEditor composable via containerRef
  if (editorViewRef.value) {
    editorStore.registerEditor(props.filePath || '', editorViewRef.value);
    
    // Bind editor to collaboration if connected
    if (collab.isConnected && props.filePath) {
      const unbindCollab = collab.bindEditorToCollab(editorViewRef.value, (content) => {
        setContent(content);
        emit('content-change', { path: props.filePath || '', content });
      });
      const unbindCursors = collab.createCursorOverlay(editorViewRef.value);
      
      onUnmounted(() => {
        unbindCollab();
        unbindCursors();
      });
    }
  }
});

onUnmounted(() => {
  if (props.filePath) {
    editorStore.unregisterEditor(props.filePath);
  }
});
</script>

<style scoped>
.editor-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--color-background);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.editor-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.375rem 0.75rem;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
  font-size: 0.75rem;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.file-path {
  color: var(--color-text-secondary);
  font-family: var(--font-mono);
  font-size: 0.7rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 200px;
}

.file-status {
  font-size: 0.65rem;
  font-family: var(--font-mono);
  font-weight: 500;
  padding: 0.125rem 0.375rem;
  border-radius: 4px;
}

.file-status.modified {
  color: var(--status-warn);
  background: rgba(245, 158, 11, 0.12);
}

.file-status.saved {
  color: var(--status-success);
  background: var(--accent-primary-soft);
}

.sfc-signature {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  margin-left: 0.5rem;
  padding-left: 0.5rem;
  border-left: 1px solid var(--border-subtle);
  font-family: var(--font-mono);
  font-size: 0.68rem;
}

.sfc-template {
  color: var(--sfc-template);
}

.sfc-script {
  color: var(--sfc-script);
}

.sfc-style {
  color: var(--sfc-style);
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.language-select {
  padding: 0.2rem 0.45rem;
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  background: var(--bg-canvas);
  color: var(--text-secondary);
  font-size: 0.7rem;
  font-family: var(--font-mono);
  cursor: pointer;
}

.language-select:focus {
  outline: none;
  border-color: var(--border-focus);
}

.editor-wrapper {
  display: flex;
  flex: 1;
  overflow: hidden;
  position: relative;
  background: var(--bg-surface);
}

.editor-container {
  flex: 1;
  height: 100%;
  min-width: 0;
}

.minimap {
  width: 120px;
  background: var(--bg-elevated);
  border-left: 1px solid var(--border-subtle);
  overflow: hidden;
}

@media (max-width: 768px) {
  .file-path {
    max-width: 100px;
  }
  .sfc-signature {
    display: none;
  }
}
</style>