import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import {
  BookmarkManager,
  formatCode,
  organizeImports,
  type EditorConfig,
  type Diagnostic,
  type KeymapMode,
} from '@prismvue/editor-core';
import { useFileSystemStore } from './fileSystem';

export const useEditorStore = defineStore('editor', () => {
  const bookmarkManager = new BookmarkManager();

  const config = ref<EditorConfig>({
    theme: 'dark',
    fontSize: 14,
    fontFamily: '"JetBrains Mono", "Fira Code", "Monaco", "Consolas", monospace',
    lineHeight: 1.6,
    tabSize: 2,
    readOnly: false,
    showLineNumbers: true,
    showFoldGutter: true,
    enableAutocomplete: true,
    enableLint: true,
    language: 'vue',
    keymapMode: 'default',
    enableEmmet: true,
    enableColorPicker: true,
    enableBracketColorization: true,
    enableIndentGuides: true,
    enableAutoCloseTag: true,
    enableAutoRenameTag: true,
    enableMinimap: false,
    enableBookmarks: true,
    bookmarkManager,
    enableMultiCursor: true,
    enableSmartFold: true,
    enableFormatter: true,
  });

  const wordWrap = ref(false);
  const cursorLine = ref(1);
  const cursorColumn = ref(1);
  const diagnostics = ref<Map<string, Diagnostic[]>>(new Map());
  const activeDiagnostics = ref<Diagnostic[]>([]);
  const editorInstances = ref<Map<string, any>>(new Map());

  const currentDiagnostics = computed(() => activeDiagnostics.value);

  const errorCount = computed(() =>
    activeDiagnostics.value.filter((d) => d.severity === 'error').length
  );

  const warningCount = computed(() =>
    activeDiagnostics.value.filter((d) => d.severity === 'warning').length
  );

  function updateConfig(newConfig: Partial<EditorConfig>): void {
    config.value = { ...config.value, ...newConfig };
  }

  function setKeymapMode(mode: KeymapMode): void {
    updateConfig({ keymapMode: mode });
    applyConfigToEditors();
  }

  function setCursorPosition(line: number, column: number): void {
    cursorLine.value = line;
    cursorColumn.value = column;
  }

  function toggleWordWrap(): void {
    wordWrap.value = !wordWrap.value;
  }

  function formatActiveFile(): boolean {
    const fsStore = useFileSystemStore();
    const active = fsStore.activeTab;
    if (!active) return false;
    const file = fsStore.files.get(active);
    if (!file) return false;
    const formatted = formatCode(file.content, active, {
      tabWidth: config.value.tabSize ?? 2,
    });
    if (formatted !== file.content) {
      fsStore.updateFile(active, formatted);
      return true;
    }
    return false;
  }

  function organizeActiveImports(): boolean {
    const fsStore = useFileSystemStore();
    const active = fsStore.activeTab;
    if (!active) return false;
    const file = fsStore.files.get(active);
    if (!file) return false;
    const organized = organizeImports(file.content);
    if (organized !== file.content) {
      fsStore.updateFile(active, organized);
      return true;
    }
    return false;
  }

  function setDiagnostics(filePath: string, newDiagnostics: Diagnostic[]): void {
    diagnostics.value.set(filePath, newDiagnostics);
    if (filePath === getActiveFilePath()) {
      activeDiagnostics.value = newDiagnostics;
    }
  }

  function getDiagnostics(filePath: string): Diagnostic[] {
    return diagnostics.value.get(filePath) || [];
  }

  function clearDiagnostics(filePath: string): void {
    diagnostics.value.delete(filePath);
    if (filePath === getActiveFilePath()) {
      activeDiagnostics.value = [];
    }
  }

  function setActiveDiagnostics(newDiagnostics: Diagnostic[]): void {
    activeDiagnostics.value = newDiagnostics;
  }

  function registerEditor(filePath: string, editor: any): void {
    editorInstances.value.set(filePath, editor);
  }

  function unregisterEditor(filePath: string): void {
    editorInstances.value.delete(filePath);
  }

  function getEditor(filePath: string): any | undefined {
    return editorInstances.value.get(filePath);
  }

  function getActiveFilePath(): string | null {
    const fileSystemStore = useFileSystemStore();
    return fileSystemStore.activeTab;
  }

  function applyConfigToEditors(): void {
    editorInstances.value.forEach((editor) => {
      if (editor && editor.updateConfig) {
        editor.updateConfig(config.value);
      }
    });
  }

  return {
    config,
    bookmarkManager,
    wordWrap,
    cursorLine,
    cursorColumn,
    diagnostics,
    activeDiagnostics,
    editorInstances,
    currentDiagnostics,
    errorCount,
    warningCount,
    updateConfig,
    setKeymapMode,
    setCursorPosition,
    toggleWordWrap,
    formatActiveFile,
    organizeActiveImports,
    setDiagnostics,
    getDiagnostics,
    clearDiagnostics,
    setActiveDiagnostics,
    registerEditor,
    unregisterEditor,
    getEditor,
    applyConfigToEditors,
  };
});
