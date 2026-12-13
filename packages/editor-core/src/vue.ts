import { ref, shallowRef, onMounted, onUnmounted, watch, nextTick, type Ref, type ShallowRef } from 'vue';
import { EditorView } from '@codemirror/view';
import { EditorState, type Transaction } from '@codemirror/state';
import {
  type EditorConfig,
  createEditorState,
  disposeEditor,
  setDiagnostics,
  type Diagnostic,
  formatCode,
  type FormatOptions,
  organizeImports as organizeCodeImports,
  getBreadcrumbs as extractBreadcrumbs,
  type BreadcrumbItem,
} from './index';

export interface UseEditorOptions {
  initialContent?: string;
  config?: EditorConfig;
  containerRef?: Ref<HTMLElement | null>;
  onChange?: (content: string) => void;
  onDiagnosticsChange?: (diagnostics: Diagnostic[]) => void;
}

export interface UseEditorReturn {
  editorView: ShallowRef<EditorView | null>;
  editorState: ShallowRef<EditorState | null>;
  content: Ref<string>;
  setContent: (content: string) => void;
  getContent: () => string;
  setDiagnostics: (diagnostics: Diagnostic[]) => void;
  focus: () => void;
  updateConfig: (config: Partial<EditorConfig>) => void;
  formatDocument: (options?: FormatOptions) => string;
  organizeImports: () => string;
  getBreadcrumbs: (offset?: number) => BreadcrumbItem[];
}

export function useEditor(options: UseEditorOptions = {}): UseEditorReturn & { containerRef: Ref<HTMLElement | null> } {
  const {
    initialContent = '',
    config = {},
    onChange,
    onDiagnosticsChange,
    containerRef: externalContainerRef,
  } = options;

  const editorView = shallowRef<EditorView | null>(null);
  const editorState = shallowRef<EditorState | null>(null);
  const content = ref(initialContent);
  const currentConfig = shallowRef<EditorConfig>(config);

  const containerRef = externalContainerRef ?? ref<HTMLElement | null>(null);

  function syncContentFromView(view: EditorView) {
    const newContent = view.state.doc.toString();
    if (newContent !== content.value) {
      content.value = newContent;
      onChange?.(newContent);
    }
  }

  function createView() {
    if (!containerRef.value) return;

    const state = createEditorState(content.value, currentConfig.value);
    editorState.value = state;

    const view = new EditorView({
      state,
      parent: containerRef.value,
      dispatch(transaction: Transaction, editorViewInstance: EditorView) {
        editorViewInstance.update([transaction]);
        syncContentFromView(editorViewInstance);
      },
    });

    editorView.value = view;
  }

  onMounted(() => {
    nextTick(() => {
      createView();
    });
  });

  onUnmounted(() => {
    if (editorView.value) {
      disposeEditor(editorView.value);
      editorView.value = null;
    }
  });

  watch(
    () => currentConfig.value,
    (newConfig) => {
      if (editorView.value) {
        const newState = createEditorState(content.value, newConfig);
        editorView.value.setState(newState);
        editorState.value = newState;
      }
    },
    { deep: true }
  );

  function setContent(newContent: string) {
    content.value = newContent;
    if (editorView.value) {
      editorView.value.dispatch({
        changes: {
          from: 0,
          to: editorView.value.state.doc.length,
          insert: newContent,
        },
      });
    }
  }

  function getContent(): string {
    return editorView.value?.state.doc.toString() ?? content.value;
  }

  function setDiagnosticsFn(diagnostics: Diagnostic[]) {
    if (editorView.value) {
      setDiagnostics(editorView.value, diagnostics);
    }
    onDiagnosticsChange?.(diagnostics);
  }

  function focus() {
    editorView.value?.focus();
  }

  function updateConfig(newConfig: Partial<EditorConfig>) {
    currentConfig.value = { ...currentConfig.value, ...newConfig };
  }

  function formatDocument(formatOptions?: FormatOptions): string {
    const current = getContent();
    const filePath = currentConfig.value.filePath ?? 'App.vue';
    const formatted = formatCode(current, filePath, formatOptions ?? currentConfig.value.formatOptions);
    if (formatted !== current) {
      setContent(formatted);
    }
    return formatted;
  }

  function organizeImports(): string {
    const current = getContent();
    const organized = organizeCodeImports(current);
    if (organized !== current) {
      setContent(organized);
    }
    return organized;
  }

  function getBreadcrumbs(offset?: number): BreadcrumbItem[] {
    const filePath = currentConfig.value.filePath ?? 'App.vue';
    const pos = offset ?? editorView.value?.state.selection.main.head ?? 0;
    return extractBreadcrumbs(filePath, getContent(), pos);
  }

  return {
    editorView,
    editorState,
    content,
    setContent,
    getContent,
    setDiagnostics: setDiagnosticsFn,
    focus,
    updateConfig,
    formatDocument,
    organizeImports,
    getBreadcrumbs,
    containerRef,
  };
}
