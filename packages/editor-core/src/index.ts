import {
  EditorView,
  Decoration,
  type DecorationSet,
  keymap,
  lineNumbers,
  highlightActiveLineGutter,
  highlightActiveLine,
  rectangularSelection,
  crosshairCursor,
  drawSelection,
  highlightSpecialChars,
} from '@codemirror/view';
import {
  EditorState,
  StateField,
  type Extension,
  Compartment,
  Facet,
} from '@codemirror/state';
import { javascript } from '@codemirror/lang-javascript';
import { vue } from '@codemirror/lang-vue';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { json } from '@codemirror/lang-json';
import { lintGutter } from '@codemirror/lint';
import {
  bracketMatching,
  indentOnInput,
  foldGutter,
  foldKeymap,
} from '@codemirror/language';
import {
  autocompletion,
  completionKeymap,
  closeBrackets,
  closeBracketsKeymap,
  type CompletionSource,
} from '@codemirror/autocomplete';
import { history, historyKeymap } from '@codemirror/commands';

import { hoverTooltipExtension } from './languageService';
import {
  vueDirectiveCompletionSource,
  vueSnippetCompletionSource,
  createProjectCompletionSource,
  emmetExtension,
} from './completions';
import { formatterExtension, type FormatOptions } from './formatter';
import {
  multiCursorExtension,
  sfcFoldService,
  minimapExtension,
  bookmarkGutterExtension,
  type BookmarkManagerLike,
} from './navigation';
import {
  colorSwatchExtension,
  bracketPairColorizationExtension,
  indentGuidesExtension,
  createKeymapExtension,
  autoCloseTagExtension,
  autoRenameTagExtension,
  type KeymapMode,
} from './enhancements';

export interface EditorConfig {
  theme?: 'light' | 'dark';
  fontSize?: number;
  fontFamily?: string;
  lineHeight?: number;
  tabSize?: number;
  readOnly?: boolean;
  showLineNumbers?: boolean;
  showFoldGutter?: boolean;
  enableAutocomplete?: boolean;
  enableLint?: boolean;
  language?: string;
  // Phase 1 (F001–F025) optional integrations
  filePath?: string;
  getWorkspaceFiles?: () => Record<string, string>;
  keymapMode?: KeymapMode;
  enableEmmet?: boolean;
  enableColorPicker?: boolean;
  enableBracketColorization?: boolean;
  enableIndentGuides?: boolean;
  enableAutoCloseTag?: boolean;
  enableAutoRenameTag?: boolean;
  enableMinimap?: boolean;
  enableBookmarks?: boolean;
  bookmarkManager?: BookmarkManagerLike;
  enableMultiCursor?: boolean;
  enableSmartFold?: boolean;
  enableFormatter?: boolean;
  formatOptions?: FormatOptions;
  onFormat?: (formatted: string) => void;
}

const defaultConfig = {
  theme: 'dark' as const,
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
  filePath: 'App.vue',
  keymapMode: 'default' as KeymapMode,
  enableEmmet: true,
  enableColorPicker: true,
  enableBracketColorization: true,
  enableIndentGuides: true,
  enableAutoCloseTag: true,
  enableAutoRenameTag: true,
  enableMinimap: false,
  enableBookmarks: false,
  enableMultiCursor: true,
  enableSmartFold: true,
  enableFormatter: true,
};

export function createEditorExtensions(config: EditorConfig = {}): Extension[] {
  const merged = { ...defaultConfig, ...config };
  const extensions: Extension[] = [];

  const theme = EditorView.theme({
    '&': {
      fontFamily: merged.fontFamily,
      fontSize: `${merged.fontSize}px`,
      lineHeight: String(merged.lineHeight),
      height: '100%',
    },
    '.cm-content': {
      caretColor: merged.theme === 'dark' ? '#e0e0e0' : '#333',
    },
    '.cm-gutters': {
      backgroundColor: merged.theme === 'dark' ? '#1e1e1e' : '#f5f5f5',
      borderRight: `1px solid ${merged.theme === 'dark' ? '#333' : '#ddd'}`,
    },
    '.cm-lineNumbers': {
      color: merged.theme === 'dark' ? '#888' : '#999',
    },
    '.cm-activeLine': {
      backgroundColor: merged.theme === 'dark' ? '#2a2a2a' : '#eef',
    },
    '.cm-selectionBackground': {
      backgroundColor: merged.theme === 'dark' ? '#3a3d4a' : '#cce5ff',
    },
    '.cm-cursor': {
      borderLeftColor: merged.theme === 'dark' ? '#fff' : '#000',
    },
  });

  extensions.push(theme);

  if (merged.showLineNumbers) {
    extensions.push(lineNumbers());
    extensions.push(highlightActiveLineGutter());
  }

  if (merged.enableBookmarks) {
    extensions.push(bookmarkGutterExtension(merged.filePath, config.bookmarkManager));
  }

  if (merged.showFoldGutter) {
    extensions.push(foldGutter());
  }

  if (merged.enableSmartFold) {
    extensions.push(sfcFoldService);
  }

  extensions.push(highlightActiveLine());
  extensions.push(bracketMatching());
  extensions.push(closeBrackets());
  extensions.push(highlightSpecialChars());
  extensions.push(indentOnInput());
  extensions.push(rectangularSelection());
  extensions.push(crosshairCursor());
  extensions.push(drawSelection());

  if (merged.enableMultiCursor) {
    extensions.push(multiCursorExtension());
  }

  if (merged.enableBracketColorization) {
    extensions.push(bracketPairColorizationExtension());
  }

  if (merged.enableIndentGuides) {
    extensions.push(indentGuidesExtension(merged.tabSize));
  }

  if (merged.enableColorPicker) {
    extensions.push(colorSwatchExtension());
  }

  if (merged.enableMinimap) {
    extensions.push(minimapExtension({ enabled: true }));
  }

  if (merged.readOnly) {
    extensions.push(EditorState.readOnly.of(true));
  } else {
    extensions.push(history());
    if (merged.enableAutoCloseTag) {
      extensions.push(autoCloseTagExtension());
    }
    if (merged.enableAutoRenameTag) {
      extensions.push(autoRenameTagExtension());
    }
    if (merged.enableEmmet) {
      extensions.push(emmetExtension());
    }
    if (merged.enableFormatter) {
      extensions.push(
        formatterExtension({
          filePath: merged.filePath,
          formatOptions: config.formatOptions,
          onFormat: config.onFormat,
        })
      );
    }
  }

  extensions.push(getLanguageExtension(merged.language));

  const getFiles = config.getWorkspaceFiles ?? (() => ({}));
  const getFilePath = () => merged.filePath;

  if (merged.enableAutocomplete) {
    const sources: CompletionSource[] = [
      vueDirectiveCompletionSource,
      vueSnippetCompletionSource,
      createProjectCompletionSource(getFiles, getFilePath),
    ];
    extensions.push(autocompletion({ override: sources }));
  }

  extensions.push(hoverTooltipExtension(getFiles, getFilePath));

  if (merged.enableLint) {
    extensions.push(lintGutter());
  }

  extensions.push(createKeymapExtension(merged.keymapMode));

  const keymaps = [
    historyKeymap,
    closeBracketsKeymap,
    completionKeymap,
    foldKeymap,
  ];
  extensions.push(keymap.of(keymaps.flat()));

  return extensions;
}

function getLanguageExtension(language: string): Extension {
  switch (language) {
    case 'vue':
      return vue({ base: html() });
    case 'typescript':
    case 'tsx':
      return javascript({ typescript: true, jsx: true });
    case 'javascript':
    case 'jsx':
      return javascript({ jsx: true });
    case 'css':
      return css();
    case 'html':
      return html();
    case 'json':
      return json();
    default:
      return vue({ base: html() });
  }
}

export interface Diagnostic {
  from: number;
  to: number;
  severity: 'error' | 'warning' | 'info' | 'hint';
  message: string;
  source?: string;
}

export const diagnosticsFacet = Facet.define<Diagnostic[], Diagnostic[]>({
  combine: (values) => values.flat(),
});

const diagnosticsCompartment = new Compartment();

export const diagnosticsField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    let mapped = decorations.map(tr.changes);
    const diagnostics = tr.state.facet(diagnosticsFacet);
    if (diagnostics.length > 0) {
      const ranges = diagnostics.map((d) =>
        Decoration.mark({
          class: `cm-diagnostic cm-diagnostic-${d.severity}`,
          attributes: {
            'data-diagnostic-message': d.message,
            'data-diagnostic-source': d.source || 'volar',
          },
        }).range(d.from, d.to)
      );
      mapped = mapped.update({ add: ranges, filter: () => false });
    }
    return mapped;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export function setDiagnostics(
  view: EditorView,
  diagnostics: Diagnostic[]
): void {
  view.dispatch({
    effects: diagnosticsCompartment.reconfigure(diagnosticsFacet.of(diagnostics)),
  });
}

export function createEditorState(
  doc: string,
  config: EditorConfig = {}
): EditorState {
  return EditorState.create({
    doc,
    extensions: [
      ...createEditorExtensions(config),
      diagnosticsCompartment.of(diagnosticsFacet.of([])),
      diagnosticsField,
    ],
  });
}

export function createEditorView(
  state: EditorState,
  parent: HTMLElement
): EditorView {
  return new EditorView({
    state,
    parent,
  });
}

export function disposeEditor(view: EditorView): void {
  view.destroy();
}

export * from './languageService';
export * from './completions';
export * from './formatter';
export * from './navigation';
export * from './enhancements';
export * from './vue';
