import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { EditorConfig, Diagnostic } from '@prismvue/editor-core';
import { useFileSystemStore } from './fileSystem';

export const useEditorStore = defineStore('editor', () => {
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
  });

  const diagnostics = ref<Map<string, Diagnostic[]>>(new Map());
  const activeDiagnostics = ref<Diagnostic[]>([]);
  const editorInstances = ref<Map<string, any>>(new Map());

  const currentDiagnostics = computed(() => activeDiagnostics.value);

  const errorCount = computed(() => 
    activeDiagnostics.value.filter(d => d.severity === 'error').length
  );

  const warningCount = computed(() => 
    activeDiagnostics.value.filter(d => d.severity === 'warning').length
  );

  function updateConfig(newConfig: Partial<EditorConfig>): void {
    config.value = { ...config.value, ...newConfig };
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
    diagnostics,
    activeDiagnostics,
    editorInstances,
    currentDiagnostics,
    errorCount,
    warningCount,
    updateConfig,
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