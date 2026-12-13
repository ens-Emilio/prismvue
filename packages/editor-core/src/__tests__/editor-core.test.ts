import { describe, it, expect, vi } from 'vitest';
import { EditorState, EditorSelection } from '@codemirror/state';
import { CompletionContext } from '@codemirror/autocomplete';
import {
  // Core
  createEditorState,
  createEditorExtensions,
  // Language Service (F001, F004, F005, F006, F007, F008, F024)
  parseSfcBlocks,
  analyzeFile,
  getHoverInfo,
  getDefinition,
  findAllReferences,
  renameSymbol,
  getQuickFixes,
  organizeImports,
  applyTextEdits,
  VueLanguageService,
  // Completions (F002, F003, F017, F018)
  VUE_DIRECTIVES,
  getDirectiveCompletions,
  vueDirectiveCompletionSource,
  getComponentCompletions,
  createProjectCompletionSource,
  VUE_SNIPPETS,
  vueSnippetCompletionSource,
  expandEmmet,
  emmetExtension,
  // Formatter (F009)
  formatCode,
  formatterExtension,
  // Navigation (F010–F016, F025)
  selectNextOccurrence,
  selectAllOccurrences,
  multiCursorExtension,
  SplitEditorManager,
  computeLineDiff,
  computeInlineDiff,
  getFoldableRanges,
  sfcFoldService,
  computeMinimapData,
  minimapExtension,
  minimapDataField,
  setMinimapMarkersEffect,
  getBreadcrumbs,
  searchWorkspace,
  replaceInWorkspace,
  matchGlob,
  BookmarkManager,
  bookmarkGutterExtension,
  // Enhancements (F019–F023)
  extractColors,
  colorSwatchExtension,
  getStickyHeaders,
  bracketPairColorizationExtension,
  indentGuidesExtension,
  createKeymapExtension,
  vimModeField,
  autoCloseTag,
  findMatchingTagPair,
  autoRenameTagExtension,
} from '../index';

const SAMPLE_BUTTON_VUE = `<script setup lang="ts">
/**
 * Primary action button component.
 */
const props = defineProps<{
  /** Button display label */
  label: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void;
  (e: 'hover', active: boolean): void;
}>();

defineSlots<{
  default(props: { label: string }): any;
  icon(): any;
}>();
</script>

<template>
  <button :disabled="disabled" @click="emit('click', $event)">
    <slot name="icon" />
    <slot :label="props.label">{{ label }}</slot>
  </button>
</template>

<style scoped>
:root {
  --brand-primary: #42b883;
}
.btn {
  color: var(--brand-primary);
  background: rgba(15, 23, 42, 0.9);
  border-color: hsl(153, 47%, 49%);
}
</style>`;

const SAMPLE_COMPOSABLE_TS = `import { ref, computed } from 'vue';

/**
 * Reusable counter composable.
 */
export function useCounter(initial = 0): { count: number } {
  const count = ref(initial);
  const doubled = computed(() => count.value * 2);

  function increment() {
    count.value++;
  }

  return { count, doubled, increment };
}`;

const SAMPLE_APP_VUE = `<script setup lang="ts">
import { ref } from 'vue';
import MyButton from './components/MyButton.vue';
import { useCounter } from './composables/useCounter';

/** Current user greeting */
const greeting = ref('Hello PrismVue');
const { count, increment } = useCounter(1);

function handleClick() {
  increment();
}
</script>

<template>
  <main class="app">
    <h1>{{ greeting }}</h1>
    <MyButton :label="greeting" @click="handleClick">
      Count: {{ count }}
    </MyButton>
  </main>
</template>`;

const WORKSPACE_FILES: Record<string, string> = {
  'src/App.vue': SAMPLE_APP_VUE,
  'src/components/MyButton.vue': SAMPLE_BUTTON_VUE,
  'src/composables/useCounter.ts': SAMPLE_COMPOSABLE_TS,
};

// ---------------------------------------------------------------------------
// F001: Vue SFC & TypeScript Language Service Analysis
// ---------------------------------------------------------------------------
describe('F001 — Vue SFC & TypeScript Language Service', () => {
  it('parses SFC blocks with attributes, lang, setup, and scoped', () => {
    const blocks = parseSfcBlocks(SAMPLE_BUTTON_VUE);
    expect(blocks).toHaveLength(3);
    expect(blocks[0]?.type).toBe('script');
    expect(blocks[0]?.isSetup).toBe(true);
    expect(blocks[0]?.lang).toBe('ts');
    expect(blocks[1]?.type).toBe('template');
    expect(blocks[2]?.type).toBe('style');
    expect(blocks[2]?.scoped).toBe(true);
  });

  it('extracts symbols, props, emits, slots, imports, and exports', () => {
    const btn = analyzeFile('src/components/MyButton.vue', SAMPLE_BUTTON_VUE);
    expect(btn.props.map((p) => p.name)).toEqual(['label', 'disabled']);
    expect(btn.props[0]?.required).toBe(true);
    expect(btn.props[1]?.required).toBe(false);
    expect(btn.emits.map((e) => e.name)).toEqual(['click', 'hover']);
    expect(btn.slots.map((s) => s.name)).toContain('default');
    expect(btn.slots.map((s) => s.name)).toContain('icon');

    const comp = analyzeFile('src/composables/useCounter.ts', SAMPLE_COMPOSABLE_TS);
    expect(comp.imports).toHaveLength(1);
    expect(comp.imports[0]?.source).toBe('vue');
    expect(comp.exports.some((e) => e.name === 'useCounter')).toBe(true);
    expect(comp.symbols.some((s) => s.name === 'useCounter' && s.kind === 'composable')).toBe(true);
  });

  it('VueLanguageService caches and updates files cleanly', () => {
    const ls = new VueLanguageService(WORKSPACE_FILES);
    const a1 = ls.analyze('src/App.vue');
    const a2 = ls.analyze('src/App.vue');
    expect(a1).toBe(a2); // cached reference
    ls.updateFile('src/App.vue', SAMPLE_APP_VUE + '\n');
    const a3 = ls.analyze('src/App.vue');
    expect(a3).not.toBe(a1);
  });
});

// ---------------------------------------------------------------------------
// F002: Vue Directives Autocomplete
// ---------------------------------------------------------------------------
describe('F002 — Contextual Vue Directives Autocomplete', () => {
  it('provides all 14 core Vue directives', () => {
    const names = VUE_DIRECTIVES.map((d) => d.name);
    for (const expected of [
      'v-if', 'v-else-if', 'v-else', 'v-for', 'v-model', 'v-bind',
      'v-on', 'v-slot', 'v-show', 'v-html', 'v-text', 'v-once', 'v-memo', 'v-cloak',
    ]) {
      expect(names).toContain(expected);
    }
    expect(getDirectiveCompletions('v-el').map((c) => c.label)).toEqual(['v-else-if', 'v-else']);
  });

  it('activates inside <template> opening tags and not inside <script>', () => {
    const doc = `<script setup>\nconst v = 1;\n</script>\n<template>\n  <div v-fo>\n</template>`;
    const state = EditorState.create({ doc });
    const tplPos = doc.indexOf('v-fo') + 4;
    const tplResult = vueDirectiveCompletionSource(new CompletionContext(state, tplPos, false));
    expect(tplResult).not.toBeNull();
    expect(tplResult?.options.some((o) => o.label === 'v-for')).toBe(true);

    const scriptPos = doc.indexOf('const v') + 7;
    const scriptResult = vueDirectiveCompletionSource(new CompletionContext(state, scriptPos, false));
    expect(scriptResult).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// F003: Imported Component Props, Emits & Slots Autocomplete
// ---------------------------------------------------------------------------
describe('F003 — Component Props, Emits & Slots Autocomplete', () => {
  it('suggests props, emits, and slots of imported components', () => {
    const items = getComponentCompletions(WORKSPACE_FILES, 'src/App.vue', 'MyButton', 'all');
    const labels = items.map((i) => i.label);
    expect(labels).toContain(':label');
    expect(labels).toContain(':disabled');
    expect(labels).toContain('@click');
    expect(labels).toContain('@hover');
    expect(labels).toContain('#default');
    expect(labels).toContain('#icon');
  });

  it('works as a CodeMirror completion source inside component tags', () => {
    const doc = `<script setup lang="ts">\nimport MyButton from './components/MyButton.vue';\n</script>\n<template>\n  <MyButton :\n</template>`;
    const state = EditorState.create({ doc });
    const pos = doc.indexOf('<MyButton :') + '<MyButton :'.length;
    const source = createProjectCompletionSource(() => WORKSPACE_FILES, () => 'src/App.vue');
    const res = source(new CompletionContext(state, pos, true));
    expect(res).not.toBeNull();
    expect(res?.options.some((o) => o.label === ':label')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// F004: Hover Tooltips
// ---------------------------------------------------------------------------
describe('F004 — Hover Tooltips with Signatures & JSDoc', () => {
  it('returns hover info for local symbols, imported symbols, and Vue built-ins', () => {
    const greetingOffset = SAMPLE_APP_VUE.indexOf('greeting =');
    const localHover = getHoverInfo(WORKSPACE_FILES, 'src/App.vue', greetingOffset);
    expect(localHover).not.toBeNull();
    expect(localHover?.signature).toContain('Ref<string>');
    expect(localHover?.jsdoc).toContain('Current user greeting');

    const composableOffset = SAMPLE_APP_VUE.indexOf('useCounter(1)');
    const importedHover = getHoverInfo(WORKSPACE_FILES, 'src/App.vue', composableOffset);
    expect(importedHover).not.toBeNull();
    expect(importedHover?.signature).toContain('function useCounter');
    expect(importedHover?.jsdoc).toContain('Reusable counter composable');

    const refOffset = SAMPLE_APP_VUE.indexOf('ref(');
    const builtinHover = getHoverInfo(WORKSPACE_FILES, 'src/App.vue', refOffset);
    expect(builtinHover?.kind).toBe('builtin');
    expect(builtinHover?.signature).toContain('function ref');
  });
});

// ---------------------------------------------------------------------------
// F005: Go to Definition
// ---------------------------------------------------------------------------
describe('F005 — Go to Definition (.vue <-> .ts)', () => {
  it('navigates from .vue to .ts composable and to imported .vue component', () => {
    const useCounterOffset = SAMPLE_APP_VUE.indexOf('useCounter(1)');
    const defTs = getDefinition(WORKSPACE_FILES, 'src/App.vue', useCounterOffset);
    expect(defTs).not.toBeNull();
    expect(defTs?.filePath).toBe('src/composables/useCounter.ts');
    expect(defTs?.symbolName).toBe('useCounter');

    const myBtnOffset = SAMPLE_APP_VUE.indexOf('<MyButton') + 2;
    const defVue = getDefinition(WORKSPACE_FILES, 'src/App.vue', myBtnOffset);
    expect(defVue).not.toBeNull();
    expect(defVue?.filePath).toBe('src/components/MyButton.vue');
  });
});

// ---------------------------------------------------------------------------
// F006: Find All References
// ---------------------------------------------------------------------------
describe('F006 — Find All References across VFS', () => {
  it('finds references of an exported composable across multiple files', () => {
    const refs = findAllReferences(WORKSPACE_FILES, 'src/composables/useCounter.ts', 'useCounter');
    const fileSet = new Set(refs.map((r) => r.filePath));
    expect(fileSet.has('src/composables/useCounter.ts')).toBe(true);
    expect(fileSet.has('src/App.vue')).toBe(true);
    expect(refs.some((r) => r.isDefinition)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// F007: Rename Symbol (Multi-file)
// ---------------------------------------------------------------------------
describe('F007 — Multi-file Safe Rename Symbol', () => {
  it('renames a symbol safely across all referencing files', () => {
    const res = renameSymbol(
      WORKSPACE_FILES,
      'src/composables/useCounter.ts',
      'useCounter',
      'useSmartCounter'
    );
    expect(res.valid).toBe(true);
    expect(res.totalRenames).toBeGreaterThanOrEqual(3);
    expect(res.updatedFiles['src/composables/useCounter.ts']).toContain('export function useSmartCounter');
    expect(res.updatedFiles['src/App.vue']).toContain('useSmartCounter(1)');
    expect(res.updatedFiles['src/App.vue']).not.toContain('useCounter(');
  });

  it('rejects invalid identifier names', () => {
    const res = renameSymbol(WORKSPACE_FILES, 'src/App.vue', 'greeting', '123invalid');
    expect(res.valid).toBe(false);
    expect(res.error).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// F008: Quick Fixes / Code Actions
// ---------------------------------------------------------------------------
describe('F008 — Quick Fixes / Code Actions', () => {
  it('suggests missing Vue API imports and workspace symbol imports', () => {
    const files: Record<string, string> = {
      'src/Page.vue': `<script setup lang="ts">\nconst x = computed(() => 1);\nconst c = useCounter();\n</script>`,
      'src/composables/useCounter.ts': SAMPLE_COMPOSABLE_TS,
    };

    const fixes = getQuickFixes(files, 'src/Page.vue', [
      { from: 35, to: 43, severity: 'error', message: "Cannot find name 'computed'." },
      { from: 64, to: 74, severity: 'error', message: "Cannot find name 'useCounter'." },
    ]);

    expect(fixes.some((f) => f.title.includes("Import 'computed' from 'vue'"))).toBe(true);
    expect(fixes.some((f) => f.title.includes("Import 'useCounter' from './composables/useCounter'"))).toBe(true);

    const firstFix = fixes[0]!;
    const patched = applyTextEdits(files['src/Page.vue']!, firstFix.edits);
    expect(patched).toContain("import { computed } from 'vue'");
  });
});

// ---------------------------------------------------------------------------
// F009: In-Browser Formatter
// ---------------------------------------------------------------------------
describe('F009 — In-Browser Code Formatter', () => {
  it('formats .json, .ts, .css, .html, and .vue files', () => {
    const jsonOut = formatCode('{"b":1,"a":2}', 'package.json', { tabWidth: 2 });
    expect(jsonOut).toBe('{\n  "b": 1,\n  "a": 2\n}\n');

    const tsOut = formatCode('const msg = "hello"\nfunction hi() {\nreturn msg\n}', 'index.ts', {
      singleQuote: true,
      semi: true,
    });
    expect(tsOut).toContain("const msg = 'hello';");
    expect(tsOut).toContain('  return msg;');

    const cssOut = formatCode('.box{color:red;margin:0}', 'styles.css');
    expect(cssOut).toContain('.box {\n  color: red;\n  margin: 0;\n}');

    const vueOut = formatCode(
      `<script setup lang="ts">\nconst a = "hi"\n</script>\n<template>\n<div>\n<p>Test</p>\n</div>\n</template>`,
      'App.vue'
    );
    expect(vueOut).toContain("const a = 'hi';");
    expect(vueOut).toContain('  <div>\n    <p>Test</p>\n  </div>');
    expect(formatterExtension()).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// F010: Multi-cursor Helpers
// ---------------------------------------------------------------------------
describe('F010 — Multi-cursor Helpers', () => {
  it('selects next occurrence and all occurrences of a token', () => {
    let state = EditorState.create({
      doc: 'foo bar foo baz foo',
      selection: EditorSelection.single(0, 3),
      extensions: [multiCursorExtension()],
    });

    const mockView = {
      get state() {
        return state;
      },
      dispatch(spec: any) {
        state = state.update(spec).state;
      },
    } as any;

    expect(selectNextOccurrence(mockView)).toBe(true);
    expect(state.selection.ranges).toHaveLength(2);

    expect(selectAllOccurrences(mockView)).toBe(true);
    expect(state.selection.ranges).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// F011: Split Editor Manager
// ---------------------------------------------------------------------------
describe('F011 — Split Editor Manager', () => {
  it('manages horizontal/vertical splits, active pane, ratio, and sync scroll', () => {
    const mgr = new SplitEditorManager('src/App.vue', 'vertical');
    const listener = vi.fn();
    const unsub = mgr.subscribe(listener);

    const p2 = mgr.split('horizontal', 'src/components/MyButton.vue');
    expect(mgr.getState().panes).toHaveLength(2);
    expect(mgr.getState().orientation).toBe('horizontal');
    expect(mgr.getState().activePaneId).toBe(p2.id);

    mgr.setSyncScroll(true);
    mgr.updatePaneState(p2.id, { scrollTop: 240 });
    expect(mgr.getState().panes.every((p) => p.scrollTop === 240)).toBe(true);

    mgr.setRatio(0.65);
    expect(mgr.getState().ratio).toBe(0.65);

    expect(mgr.closePane(p2.id)).toBe(true);
    expect(mgr.getState().panes).toHaveLength(1);
    expect(mgr.closePane(mgr.getState().panes[0]!.id)).toBe(false); // cannot close last pane

    expect(listener).toHaveBeenCalled();
    unsub();
  });
});

// ---------------------------------------------------------------------------
// F012: Diff Engine (Side-by-Side & Inline)
// ---------------------------------------------------------------------------
describe('F012 — Diff Engine (Side-by-Side & Inline)', () => {
  it('computes accurate line diffs, side-by-side rows, and inline diffs', () => {
    const diff = computeLineDiff('a\nb\nc', 'a\nx\nc\nd');
    expect(diff.stats).toEqual({ additions: 2, deletions: 1, unchanged: 2 });
    expect(diff.sideBySide.length).toBeGreaterThanOrEqual(4);
    expect(diff.sideBySide[1]?.left?.content).toBe('b');
    expect(diff.sideBySide[1]?.right?.content).toBe('x');

    const inline = computeInlineDiff('const count = 1;', 'const total = 2;');
    expect(inline.some((s) => s.type === 'removed' && s.text.includes('count'))).toBe(true);
    expect(inline.some((s) => s.type === 'added' && s.text.includes('total'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// F013: Smart Code Folding
// ---------------------------------------------------------------------------
describe('F013 — Smart Code Folding for SFC Blocks & Functions', () => {
  it('identifies foldable ranges for SFC blocks and functions', () => {
    const ranges = getFoldableRanges(SAMPLE_APP_VUE);
    expect(ranges.some((r) => r.kind === 'script')).toBe(true);
    expect(ranges.some((r) => r.kind === 'template')).toBe(true);
    expect(ranges.some((r) => r.kind === 'function')).toBe(true);
    expect(sfcFoldService).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// F014: Minimap Data & Extension
// ---------------------------------------------------------------------------
describe('F014 — Minimap Data & Configurable Extension', () => {
  it('computes minimap lines with error/warning/selection markers and updates via StateField', () => {
    const lines = computeMinimapData('line1\n  line2\n    line3', [
      { line: 2, type: 'error' },
    ], [3]);
    expect(lines).toHaveLength(3);
    expect(lines[1]?.indent).toBe(2);
    expect(lines[1]?.markers[0]?.type).toBe('error');
    expect(lines[2]?.markers[0]?.type).toBe('selection');

    let state = EditorState.create({
      doc: 'a\nb\nc',
      extensions: [minimapExtension({ enabled: true })],
    });
    state = state.update({
      effects: setMinimapMarkersEffect.of([{ line: 1, type: 'warning' }]),
    }).state;
    const field = state.field(minimapDataField);
    expect(field.lines[0]?.markers.some((m) => m.type === 'warning')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// F015: Breadcrumbs Extractor
// ---------------------------------------------------------------------------
describe('F015 — Breadcrumbs Extractor', () => {
  it('extracts file path, SFC block, and symbol/element hierarchy', () => {
    const fnOffset = SAMPLE_APP_VUE.indexOf('increment();');
    const scriptCrumbs = getBreadcrumbs('src/App.vue', SAMPLE_APP_VUE, fnOffset);
    expect(scriptCrumbs.map((c) => c.label)).toEqual([
      'src',
      'App.vue',
      '<script setup>',
      'handleClick',
    ]);

    const tplOffset = SAMPLE_APP_VUE.indexOf('Count:');
    const tplCrumbs = getBreadcrumbs('src/App.vue', SAMPLE_APP_VUE, tplOffset);
    expect(tplCrumbs.map((c) => c.label)).toContain('<template>');
    expect(tplCrumbs.map((c) => c.label)).toContain('<main>');
    expect(tplCrumbs.map((c) => c.label)).toContain('<MyButton>');
  });
});

// ---------------------------------------------------------------------------
// F016: Global Workspace Search & Replace
// ---------------------------------------------------------------------------
describe('F016 — Workspace Search & Replace with Regex, Case & Glob', () => {
  it('searches and replaces with regex, case-sensitivity, and glob filters', () => {
    expect(matchGlob('src/components/MyButton.vue', '**/*.vue')).toBe(true);
    expect(matchGlob('src/composables/useCounter.ts', '**/*.vue')).toBe(false);

    const vueMatches = searchWorkspace(WORKSPACE_FILES, 'label', {
      includeGlob: '**/*.vue',
      caseSensitive: true,
    });
    expect(vueMatches.length).toBeGreaterThan(0);
    expect(vueMatches.every((m) => m.filePath.endsWith('.vue'))).toBe(true);

    const regexReplaced = replaceInWorkspace(
      WORKSPACE_FILES,
      'ref\\(([^)]+)\\)',
      'shallowRef($1)',
      { isRegex: true, includeGlob: 'src/App.vue' }
    );
    expect(regexReplaced.totalReplacements).toBe(1);
    expect(regexReplaced.modifiedFiles).toEqual(['src/App.vue']);
    expect(regexReplaced.updatedFiles['src/App.vue']).toContain("shallowRef('Hello PrismVue')");
  });
});

// ---------------------------------------------------------------------------
// F017: Built-in Vue 3 Snippets
// ---------------------------------------------------------------------------
describe('F017 — Vue 3 Snippets', () => {
  it('includes all required Vue 3 snippets and completes them', () => {
    const prefixes = VUE_SNIPPETS.map((s) => s.prefix);
    for (const p of ['vbase', 'vref', 'vcomputed', 'vwatch', 'vprops', 'vemits', 'vstore', 'vcomposable']) {
      expect(prefixes).toContain(p);
    }

    const state = EditorState.create({ doc: 'vcomp' });
    const res = vueSnippetCompletionSource(new CompletionContext(state, 5, false));
    expect(res?.options.some((o) => o.label === 'vcomputed')).toBe(true);
    expect(res?.options.some((o) => o.label === 'vcomposable')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// F018: Emmet Expander
// ---------------------------------------------------------------------------
describe('F018 — Emmet Expander (<template> & <style>)', () => {
  it('expands HTML/Vue template abbreviations with nesting, multiplication, and numbering', () => {
    expect(expandEmmet('ul.list>li.item-$*2{Item $}', 'template')).toBe(
      `<ul class="list">\n  <li class="item-1">Item 1</li>\n  <li class="item-2">Item 2</li>\n</ul>`
    );
    expect(expandEmmet('.card#main', 'template')).toBe('<div id="main" class="card"></div>');
    expect(expandEmmet('input[type=text]', 'template')).toBe('<input type="text" />');
  });

  it('expands CSS style abbreviations', () => {
    expect(expandEmmet('df', 'style')).toBe('display: flex;');
    expect(expandEmmet('w100p', 'style')).toBe('width: 100%;');
    expect(expandEmmet('p16', 'style')).toBe('padding: 16px;');
    expect(expandEmmet('bg#42b883', 'style')).toBe('background-color: #42b883;');
    expect(emmetExtension()).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// F019: Inline Color Picker Detector & Swatch Extension
// ---------------------------------------------------------------------------
describe('F019 — Color Picker Detector & Swatch Extension', () => {
  it('detects hex, rgb/rgba, hsl/hsla, and resolves CSS variables', () => {
    const colors = extractColors(SAMPLE_BUTTON_VUE);
    expect(colors.some((c) => c.format === 'hex' && c.value === '#42b883')).toBe(true);
    expect(colors.some((c) => c.format === 'rgba')).toBe(true);
    expect(colors.some((c) => c.format === 'hsl')).toBe(true);
    const varColor = colors.find((c) => c.format === 'css-var');
    expect(varColor?.resolvedColor).toBe('#42b883');
    expect(colorSwatchExtension()).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// F020: Sticky Scroll Extractor
// ---------------------------------------------------------------------------
describe('F020 — Sticky Scroll Headers', () => {
  it('returns enclosing SFC block and function/tag headers for a given top line', () => {
    const headers = getStickyHeaders(SAMPLE_APP_VUE, 11);
    expect(headers.some((h) => h.kind === 'block' && h.text.includes('<script setup'))).toBe(true);
    expect(headers.some((h) => h.kind === 'function' && h.text.includes('handleClick'))).toBe(true);

    const tplHeaders = getStickyHeaders(SAMPLE_APP_VUE, 19);
    expect(tplHeaders.some((h) => h.kind === 'block' && h.text.includes('<template>'))).toBe(true);
    expect(tplHeaders.some((h) => h.kind === 'tag' && h.text.includes('<main'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// F021: Bracket Pair Colorization & Indent Guides
// ---------------------------------------------------------------------------
describe('F021 — Bracket Pair Colorization & Indent Guides', () => {
  it('creates valid CodeMirror extensions for bracket colorization and indent guides', () => {
    const state = EditorState.create({
      doc: 'function a() {\n  return [1, (2 + 3)];\n}',
      extensions: [bracketPairColorizationExtension(), indentGuidesExtension(2)],
    });
    expect(state.doc.lines).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// F022: Selectable Keymaps (Default, Vim, Emacs)
// ---------------------------------------------------------------------------
describe('F022 — Selectable Keymaps (default, vim, emacs)', () => {
  it('supports default, vim (with modal state field), and emacs keymap modes', () => {
    const defaultState = EditorState.create({ doc: 'hello', extensions: [createKeymapExtension('default')] });
    const vimState = EditorState.create({ doc: 'hello', extensions: [createKeymapExtension('vim')] });
    const emacsState = EditorState.create({ doc: 'hello', extensions: [createKeymapExtension('emacs')] });

    expect(defaultState.doc.toString()).toBe('hello');
    expect(vimState.field(vimModeField)).toBe('normal');
    expect(emacsState.doc.toString()).toBe('hello');
  });
});

// ---------------------------------------------------------------------------
// F023: Auto-Close & Auto-Rename HTML / Vue Tags
// ---------------------------------------------------------------------------
describe('F023 — Auto-Close & Auto-Rename Tags', () => {
  it('auto-closes standard and Vue component tags while skipping void/self-closing tags', () => {
    expect(autoCloseTag('<div>', 5)?.insert).toBe('</div>');
    expect(autoCloseTag('<MyCard title="x">', 18)?.insert).toBe('</MyCard>');
    expect(autoCloseTag('<input>', 7)).toBeNull();
    expect(autoCloseTag('<MyCard />', 10)).toBeNull();
  });

  it('finds matching tag pairs and auto-renames closing tag on opening tag edit', () => {
    const doc = '<section class="a"><span>hi</span></section>';
    const pair = findMatchingTagPair(doc, 3);
    expect(pair?.tagName).toBe('section');

    let state = EditorState.create({
      doc: '<div>hello</div>',
      extensions: [autoRenameTagExtension()],
    });
    // Rename 'div' -> 'section' (replace range 1..4)
    state = state.update({ changes: { from: 1, to: 4, insert: 'section' } }).state;
    expect(state.doc.toString()).toBe('<section>hello</section>');
  });
});

// ---------------------------------------------------------------------------
// F024: Organize Imports
// ---------------------------------------------------------------------------
describe('F024 — Organize Imports', () => {
  it('sorts, deduplicates, merges, and removes unused imports in .ts and .vue SFCs', () => {
    const messySfc = `<script setup lang="ts">
import { unusedHelper } from './utils';
import { ref } from 'vue';
import { computed, ref } from 'vue';
import MyButton from './components/MyButton.vue';
import UnusedComp from './components/Unused.vue';

const count = ref(0);
const double = computed(() => count.value * 2);
</script>

<template>
  <MyButton>{{ double }}</MyButton>
</template>`;

    const organized = organizeImports(messySfc);
    expect(organized).toContain("import { computed, ref } from 'vue';");
    expect(organized).toContain("import MyButton from './components/MyButton.vue';");
    expect(organized).not.toContain('unusedHelper');
    expect(organized).not.toContain('UnusedComp');
    // External package ('vue') should come before relative import
    expect(organized.indexOf("from 'vue'")).toBeLessThan(organized.indexOf("from './components/MyButton.vue'"));
  });
});

// ---------------------------------------------------------------------------
// F025: Line Bookmarks Manager & Gutter Extension
// ---------------------------------------------------------------------------
describe('F025 — Line Bookmarks Manager & Gutter Extension', () => {
  it('toggles, lists, and cycles next/previous bookmarks per file', () => {
    const bm = new BookmarkManager();
    expect(bm.toggle('src/App.vue', 5, 'Greeting')).toBe(true);
    expect(bm.toggle('src/App.vue', 15, 'Button')).toBe(true);
    expect(bm.getForFile('src/App.vue').map((b) => b.line)).toEqual([5, 15]);

    expect(bm.getNextBookmark('src/App.vue', 5)?.line).toBe(15);
    expect(bm.getNextBookmark('src/App.vue', 15)?.line).toBe(5); // wraps around
    expect(bm.getPrevBookmark('src/App.vue', 15)?.line).toBe(5);
    expect(bm.getPrevBookmark('src/App.vue', 5)?.line).toBe(15); // wraps around

    expect(bm.toggle('src/App.vue', 5)).toBe(false);
    expect(bm.has('src/App.vue', 5)).toBe(false);
    expect(bookmarkGutterExtension('src/App.vue', bm)).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Integration: createEditorState & createEditorExtensions
// ---------------------------------------------------------------------------
describe('Editor Core Integration (Backwards Compatibility + Phase 1)', () => {
  it('creates an EditorState with all Phase 1 extensions enabled', () => {
    const state = createEditorState(SAMPLE_APP_VUE, {
      theme: 'dark',
      language: 'vue',
      filePath: 'src/App.vue',
      getWorkspaceFiles: () => WORKSPACE_FILES,
      keymapMode: 'default',
      enableEmmet: true,
      enableColorPicker: true,
      enableBracketColorization: true,
      enableIndentGuides: true,
      enableAutoCloseTag: true,
      enableAutoRenameTag: true,
      enableMinimap: true,
      enableBookmarks: true,
      enableMultiCursor: true,
      enableSmartFold: true,
      enableFormatter: true,
    });

    expect(state.doc.toString()).toBe(SAMPLE_APP_VUE);
    expect(createEditorExtensions().length).toBeGreaterThan(0);
  });
});
