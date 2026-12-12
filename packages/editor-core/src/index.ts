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
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';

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
}

const defaultConfig: Required<EditorConfig> = {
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

  if (merged.showFoldGutter) {
    extensions.push(foldGutter());
  }

  extensions.push(highlightActiveLine());
  extensions.push(bracketMatching());
  extensions.push(closeBrackets());
  extensions.push(highlightSpecialChars());
  extensions.push(indentOnInput());
  extensions.push(rectangularSelection());
  extensions.push(crosshairCursor());
  extensions.push(drawSelection());

  if (merged.readOnly) {
    extensions.push(EditorState.readOnly.of(true));
  } else {
    extensions.push(history());
  }

  extensions.push(getLanguageExtension(merged.language));

  if (merged.enableAutocomplete) {
    extensions.push(autocompletion());
  }

  if (merged.enableLint) {
    extensions.push(lintGutter());
  }

  const keymaps = [
    defaultKeymap,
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

export * from './vue';
