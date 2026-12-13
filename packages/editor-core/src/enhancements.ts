import {
  EditorView,
  Decoration,
  type DecorationSet,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
  keymap,
  type KeyBinding,
} from '@codemirror/view';
import {
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Extension,
  type Transaction,
} from '@codemirror/state';
import {
  defaultKeymap,
  cursorCharLeft,
  cursorCharRight,
  cursorLineUp,
  cursorLineDown,
  cursorLineStart,
  cursorLineEnd,
  cursorGroupLeft,
  cursorGroupRight,
  deleteCharForward,
  deleteLine,
  moveLineUp,
  moveLineDown,
  toggleComment,
  undo,
  redo,
} from '@codemirror/commands';
import { offsetToLineCol, parseSfcBlocks } from './languageService';

// ---------------------------------------------------------------------------
// F019: Inline Color Picker Detector & Swatch Extension
// ---------------------------------------------------------------------------

export type ColorFormat = 'hex' | 'rgb' | 'rgba' | 'hsl' | 'hsla' | 'css-var';

export interface ColorMatch {
  value: string;
  format: ColorFormat;
  from: number;
  to: number;
  line: number;
  resolvedColor: string;
}

export function extractColors(content: string): ColorMatch[] {
  const matches: ColorMatch[] = [];

  // First collect CSS variable color definitions in the document: --primary: #42b883;
  const cssVars = new Map<string, string>();
  const varDefRe = /(--[a-zA-Z0-9_-]+)\s*:\s*(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))/g;
  let vm: RegExpExecArray | null;
  while ((vm = varDefRe.exec(content)) !== null) {
    if (vm[1] && vm[2]) {
      cssVars.set(vm[1], vm[2].trim());
    }
  }

  // Match hex, rgb/rgba, hsl/hsla, var(--...)
  const colorRe =
    /(#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{4}\b|#[0-9a-fA-F]{3}\b|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|hsla?\(\s*\d{1,3}(?:deg)?\s*,\s*\d{1,3}%\s*,\s*\d{1,3}%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|var\(\s*(--[a-zA-Z0-9_-]+)(?:\s*,\s*([^)]+))?\s*\))/g;

  let m: RegExpExecArray | null;
  while ((m = colorRe.exec(content)) !== null) {
    const value = m[1]!;
    const from = m.index;
    const to = from + value.length;
    const line = offsetToLineCol(content, from).line;

    let format: ColorFormat;
    let resolvedColor = value;

    if (value.startsWith('#')) {
      format = 'hex';
    } else if (value.startsWith('rgba(')) {
      format = 'rgba';
    } else if (value.startsWith('rgb(')) {
      format = 'rgb';
    } else if (value.startsWith('hsla(')) {
      format = 'hsla';
    } else if (value.startsWith('hsl(')) {
      format = 'hsl';
    } else {
      format = 'css-var';
      const varName = m[2] ?? '';
      const fallback = m[3]?.trim();
      resolvedColor = cssVars.get(varName) ?? fallback ?? value;
    }

    matches.push({
      value,
      format,
      from,
      to,
      line,
      resolvedColor,
    });
  }

  return matches;
}

class ColorSwatchWidget extends WidgetType {
  constructor(
    readonly color: string,
    readonly from: number,
    readonly to: number,
    readonly onColorChange?: (from: number, to: number, newColor: string) => void
  ) {
    super();
  }

  eq(other: ColorSwatchWidget): boolean {
    return (
      other.color === this.color &&
      other.from === this.from &&
      other.to === this.to
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = document.createElement('span');
    wrapper.className = 'cm-color-swatch';
    wrapper.style.display = 'inline-block';
    wrapper.style.width = '10px';
    wrapper.style.height = '10px';
    wrapper.style.marginRight = '4px';
    wrapper.style.borderRadius = '2px';
    wrapper.style.border = '1px solid rgba(128,128,128,0.6)';
    wrapper.style.backgroundColor = this.color;
    wrapper.style.verticalAlign = 'middle';
    wrapper.style.cursor = 'pointer';
    wrapper.title = `Color: ${this.color}`;

    wrapper.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const input = document.createElement('input');
      input.type = 'color';
      if (/^#[0-9a-fA-F]{6}$/.test(this.color)) {
        input.value = this.color;
      }
      input.addEventListener('input', () => {
        const next = input.value;
        if (this.onColorChange) {
          this.onColorChange(this.from, this.to, next);
        } else {
          view.dispatch({
            changes: { from: this.from, to: this.to, insert: next },
          });
        }
      });
      input.click();
    });

    return wrapper;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

export function colorSwatchExtension(
  onColorChange?: (from: number, to: number, newColor: string) => void
): Extension {
  const buildDecorations = (view: EditorView): DecorationSet => {
    const builder = new RangeSetBuilder<Decoration>();
    const doc = view.state.doc.toString();
    const colors = extractColors(doc);
    for (const c of colors) {
      builder.add(
        c.from,
        c.from,
        Decoration.widget({
          widget: new ColorSwatchWidget(c.resolvedColor, c.from, c.to, onColorChange),
          side: -1,
        })
      );
    }
    return builder.finish();
  };

  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = buildDecorations(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildDecorations(update.view);
        }
      }
    },
    { decorations: (v) => v.decorations }
  );
}

// ---------------------------------------------------------------------------
// F020: Sticky Scroll Extractor / Helper
// ---------------------------------------------------------------------------

export interface StickyHeader {
  line: number;
  text: string;
  kind: 'block' | 'function' | 'class' | 'interface' | 'tag';
  indent: number;
}

export function getStickyHeaders(
  content: string,
  topLine: number,
  maxHeaders = 5
): StickyHeader[] {
  if (topLine <= 1) return [];

  const headers: StickyHeader[] = [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');

  // 1. Check enclosing SFC block
  const blocks = parseSfcBlocks(content);
  const activeBlock = blocks.find((b) => b.startLine < topLine && b.endLine >= topLine);
  if (activeBlock) {
    const lineText = (lines[activeBlock.startLine - 1] ?? '').trim();
    headers.push({
      line: activeBlock.startLine,
      text: lineText,
      kind: 'block',
      indent: 0,
    });
  }

  // 2. If inside <template>, track open HTML/Vue tags covering topLine
  if (activeBlock?.type === 'template') {
    const voidSet = new Set([
      'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
    ]);
    const tagStack: Array<{ name: string; line: number; text: string; indent: number }> = [];
    const endLine = Math.min(topLine - 1, lines.length);

    for (let i = activeBlock.startLine; i < endLine; i++) {
      const raw = lines[i] ?? '';
      const trimmed = raw.trim();
      const indent = raw.length - raw.trimStart().length;

      const tagRe = /<(\/)?([A-Za-z][\w-]*)([^>]*)>/g;
      let m: RegExpExecArray | null;
      while ((m = tagRe.exec(trimmed)) !== null) {
        const isClose = Boolean(m[1]);
        const name = m[2]!;
        const rest = m[3] ?? '';
        const isSelfClosing = rest.trimEnd().endsWith('/') || voidSet.has(name.toLowerCase());
        if (isClose) {
          for (let k = tagStack.length - 1; k >= 0; k--) {
            if (tagStack[k]!.name === name) {
              tagStack.splice(k, 1);
              break;
            }
          }
        } else if (!isSelfClosing) {
          tagStack.push({ name, line: i + 1, text: trimmed, indent });
        }
      }
    }

    for (const item of tagStack) {
      headers.push({
        line: item.line,
        text: item.text,
        kind: 'tag',
        indent: item.indent,
      });
    }
    return headers.slice(0, maxHeaders);
  }

  // 3. Inside script or .ts/.js file, track open brace scopes (function, class, interface, arrow fn)
  const startScanLine = activeBlock ? activeBlock.startLine : 0;
  const scopeStack: Array<StickyHeader & { braceDepth: number }> = [];
  let braceDepth = 0;

  for (let i = startScanLine; i < Math.min(topLine - 1, lines.length); i++) {
    const raw = lines[i] ?? '';
    const trimmed = raw.trim();
    const indent = raw.length - raw.trimStart().length;

    let kind: StickyHeader['kind'] | null = null;
    if (/^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\b/.test(trimmed)) {
      kind = 'function';
    } else if (/^(?:export\s+)?(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:async\s*)?\([^)]*\)\s*(?::\s*[^=]+)?=>\s*\{/.test(trimmed)) {
      kind = 'function';
    } else if (/^(?:export\s+)?(?:default\s+)?class\b/.test(trimmed)) {
      kind = 'class';
    } else if (/^(?:export\s+)?interface\b/.test(trimmed)) {
      kind = 'interface';
    }

    const opens = (trimmed.match(/\{/g) ?? []).length;
    const closes = (trimmed.match(/\}/g) ?? []).length;

    if (kind && opens > closes) {
      scopeStack.push({
        line: i + 1,
        text: trimmed,
        kind,
        indent,
        braceDepth: braceDepth + 1,
      });
    }

    braceDepth = Math.max(0, braceDepth + opens - closes);

    while (scopeStack.length > 0 && scopeStack[scopeStack.length - 1]!.braceDepth > braceDepth) {
      scopeStack.pop();
    }
  }

  for (const s of scopeStack) {
    headers.push({
      line: s.line,
      text: s.text,
      kind: s.kind,
      indent: s.indent,
    });
  }

  return headers.slice(0, maxHeaders);
}

// ---------------------------------------------------------------------------
// F021: Bracket Pair Colorization + Indent Guides Extension
// ---------------------------------------------------------------------------

const DEFAULT_BRACKET_COLORS = [
  '#ffd700', // gold
  '#da70d6', // orchid
  '#179fff', // sky blue
  '#42b883', // vue green
  '#ff8c00', // dark orange
  '#00ced1', // turquoise
];

export function bracketPairColorizationExtension(
  colors: string[] = DEFAULT_BRACKET_COLORS
): Extension {
  const palette = colors.length > 0 ? colors : DEFAULT_BRACKET_COLORS;
  const marks = palette.map((_, idx) =>
    Decoration.mark({ class: `cm-bracket-depth-${idx}` })
  );

  const themeSpec: Record<string, { color: string }> = {};
  palette.forEach((color, idx) => {
    themeSpec[`.cm-bracket-depth-${idx}`] = { color };
  });

  const buildDecorations = (view: EditorView): DecorationSet => {
    const builder = new RangeSetBuilder<Decoration>();
    const doc = view.state.doc.toString();
    let depth = 0;
    let inSingle = false;
    let inDouble = false;
    let inBacktick = false;

    for (let i = 0; i < doc.length; i++) {
      const ch = doc[i]!;
      if (ch === '\\' && (inSingle || inDouble || inBacktick)) {
        i++;
        continue;
      }
      if (ch === "'" && !inDouble && !inBacktick) {
        inSingle = !inSingle;
        continue;
      }
      if (ch === '"' && !inSingle && !inBacktick) {
        inDouble = !inDouble;
        continue;
      }
      if (ch === '`' && !inSingle && !inDouble) {
        inBacktick = !inBacktick;
        continue;
      }
      if (inSingle || inDouble || inBacktick) continue;

      if (ch === '(' || ch === '[' || ch === '{') {
        const mark = marks[depth % marks.length]!;
        builder.add(i, i + 1, mark);
        depth++;
      } else if (ch === ')' || ch === ']' || ch === '}') {
        depth = Math.max(0, depth - 1);
        const mark = marks[depth % marks.length]!;
        builder.add(i, i + 1, mark);
      }
    }

    return builder.finish();
  };

  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = buildDecorations(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged) {
          this.decorations = buildDecorations(update.view);
        }
      }
    },
    { decorations: (v) => v.decorations }
  );

  return [EditorView.baseTheme(themeSpec), plugin];
}

export function indentGuidesExtension(tabSize = 2): Extension {
  const indentMark = Decoration.mark({ class: 'cm-indent-guide' });

  const buildDecorations = (view: EditorView): DecorationSet => {
    const builder = new RangeSetBuilder<Decoration>();
    const step = Math.max(1, tabSize);

    for (let lineNum = 1; lineNum <= view.state.doc.lines; lineNum++) {
      const line = view.state.doc.line(lineNum);
      const match = /^(\s+)/.exec(line.text);
      if (!match?.[1]) continue;
      const ws = match[1];

      for (let i = 0; i < ws.length; i += step) {
        const from = line.from + i;
        const to = Math.min(line.from + i + 1, line.to);
        if (from < to) {
          builder.add(from, to, indentMark);
        }
      }
    }

    return builder.finish();
  };

  const theme = EditorView.baseTheme({
    '.cm-indent-guide': {
      boxShadow: 'inset 1px 0 0 0 rgba(128, 128, 128, 0.25)',
    },
  });

  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = buildDecorations(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
          this.decorations = buildDecorations(update.view);
        }
      }
    },
    { decorations: (v) => v.decorations }
  );

  return [theme, plugin];
}

// ---------------------------------------------------------------------------
// F022: Selectable Keymaps ('default' | 'vim' | 'emacs')
// ---------------------------------------------------------------------------

export type KeymapMode = 'default' | 'vim' | 'emacs';
export type VimSubMode = 'normal' | 'insert' | 'visual';

export const setVimSubModeEffect = StateEffect.define<VimSubMode>();

export const vimModeField = StateField.define<VimSubMode>({
  create() {
    return 'normal';
  },
  update(mode, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setVimSubModeEffect)) {
        return eff.value;
      }
    }
    return mode;
  },
});

function createVimExtension(): Extension {
  const vimKeys: KeyBinding[] = [
    {
      key: 'Escape',
      run(view) {
        view.dispatch({ effects: setVimSubModeEffect.of('normal') });
        return true;
      },
    },
    {
      key: 'h',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        return cursorCharLeft(view);
      },
    },
    {
      key: 'j',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        return cursorLineDown(view);
      },
    },
    {
      key: 'k',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        return cursorLineUp(view);
      },
    },
    {
      key: 'l',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        return cursorCharRight(view);
      },
    },
    {
      key: 'w',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        return cursorGroupRight(view);
      },
    },
    {
      key: 'b',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        return cursorGroupLeft(view);
      },
    },
    {
      key: '0',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        return cursorLineStart(view);
      },
    },
    {
      key: '$',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        return cursorLineEnd(view);
      },
    },
    {
      key: 'i',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        view.dispatch({ effects: setVimSubModeEffect.of('insert') });
        return true;
      },
    },
    {
      key: 'a',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        cursorCharRight(view);
        view.dispatch({ effects: setVimSubModeEffect.of('insert') });
        return true;
      },
    },
    {
      key: 'v',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        view.dispatch({ effects: setVimSubModeEffect.of('visual') });
        return true;
      },
    },
    {
      key: 'x',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        return deleteCharForward(view);
      },
    },
    {
      key: 'u',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        return undo(view);
      },
    },
    {
      key: 'Ctrl-r',
      run(view) {
        if (view.state.field(vimModeField, false) !== 'normal') return false;
        return redo(view);
      },
    },
  ];

  return [vimModeField, keymap.of(vimKeys)];
}

function createEmacsExtension(): Extension {
  const emacsKeys: KeyBinding[] = [
    { key: 'Ctrl-a', run: cursorLineStart },
    { key: 'Ctrl-e', run: cursorLineEnd },
    { key: 'Ctrl-f', run: cursorCharRight },
    { key: 'Ctrl-b', run: cursorCharLeft },
    { key: 'Ctrl-n', run: cursorLineDown },
    { key: 'Ctrl-p', run: cursorLineUp },
    { key: 'Alt-f', run: cursorGroupRight },
    { key: 'Alt-b', run: cursorGroupLeft },
    { key: 'Ctrl-d', run: deleteCharForward },
    {
      key: 'Ctrl-k',
      run(view) {
        const sel = view.state.selection.main;
        const line = view.state.doc.lineAt(sel.head);
        const to = sel.head === line.to ? Math.min(view.state.doc.length, line.to + 1) : line.to;
        if (to > sel.head) {
          view.dispatch({ changes: { from: sel.head, to, insert: '' } });
          return true;
        }
        return false;
      },
    },
    { key: 'Ctrl-/', run: undo },
  ];

  return keymap.of(emacsKeys);
}

function createDefaultKeymapExtension(): Extension {
  const vsCodeExtras: KeyBinding[] = [
    { key: 'Mod-Shift-k', run: deleteLine },
    { key: 'Alt-ArrowUp', run: moveLineUp },
    { key: 'Alt-ArrowDown', run: moveLineDown },
    { key: 'Mod-/', run: toggleComment },
  ];
  return keymap.of([...vsCodeExtras, ...defaultKeymap]);
}

export function createKeymapExtension(mode: KeymapMode = 'default'): Extension {
  switch (mode) {
    case 'vim':
      return createVimExtension();
    case 'emacs':
      return createEmacsExtension();
    case 'default':
    default:
      return createDefaultKeymapExtension();
  }
}

// ---------------------------------------------------------------------------
// F023: Auto-Close & Auto-Rename HTML / Vue Tags
// ---------------------------------------------------------------------------

export const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

export function autoCloseTag(
  doc: string,
  cursorOffset: number
): { insert: string; cursorOffset: number } | null {
  if (cursorOffset <= 0 || doc[cursorOffset - 1] !== '>') return null;

  // Don't auto-close self-closing tags (/>) or closing tags (</tag>)
  if (cursorOffset >= 2 && doc[cursorOffset - 2] === '/') return null;

  const before = doc.slice(Math.max(0, cursorOffset - 300), cursorOffset);
  const openMatch = /<([A-Za-z][A-Za-z0-9-]*)(?:\s[^<>]*)?>$/.exec(before);
  if (!openMatch?.[1]) return null;

  const tagName = openMatch[1];
  if (VOID_HTML_TAGS.has(tagName.toLowerCase())) return null;

  // If the matching closing tag is already immediately after cursor, skip
  const after = doc.slice(cursorOffset, cursorOffset + tagName.length + 4);
  if (after.startsWith(`</${tagName}>`)) return null;

  return {
    insert: `</${tagName}>`,
    cursorOffset,
  };
}

export function autoCloseTagExtension(): Extension {
  return EditorView.inputHandler.of((view, from, to, text) => {
    if (text !== '>') return false;
    const nextDoc =
      view.state.doc.sliceString(0, from) + text + view.state.doc.sliceString(to);
    const nextCursor = from + 1;
    const result = autoCloseTag(nextDoc, nextCursor);
    if (!result) return false;

    view.dispatch({
      changes: { from, to, insert: `>${result.insert}` },
      selection: { anchor: nextCursor },
    });
    return true;
  });
}

export interface TagPairMatch {
  tagName: string;
  openNameStart: number;
  openNameEnd: number;
  closeNameStart: number;
  closeNameEnd: number;
}

export function findMatchingTagPair(doc: string, offset: number): TagPairMatch | null {
  // Check if offset is inside an opening tag name: <TagName ...>
  const searchStart = Math.max(0, offset - 100);
  const before = doc.slice(searchStart, offset + 100);
  const openRe = /<([A-Za-z][A-Za-z0-9-]*)(\s[^>]*)?(?<!\/)>/g;

  let m: RegExpExecArray | null;
  while ((m = openRe.exec(before)) !== null) {
    const absStart = searchStart + m.index;
    const tagName = m[1]!;
    const nameStart = absStart + 1;
    const nameEnd = nameStart + tagName.length;

    if (offset >= nameStart && offset <= nameEnd) {
      if (VOID_HTML_TAGS.has(tagName.toLowerCase())) return null;

      // Scan forward for matching closing tag
      const tagScanRe = new RegExp(`<(/?)(${tagName})(?=[\\s/>])([^>]*)>`, 'g');
      tagScanRe.lastIndex = absStart + m[0].length;
      let depth = 1;
      let sm: RegExpExecArray | null;
      while ((sm = tagScanRe.exec(doc)) !== null) {
        const isClose = sm[1] === '/';
        const rest = sm[3] ?? '';
        const isSelfClosing = rest.trimEnd().endsWith('/');
        if (isClose) {
          depth--;
          if (depth === 0) {
            return {
              tagName,
              openNameStart: nameStart,
              openNameEnd: nameEnd,
              closeNameStart: sm.index + 2,
              closeNameEnd: sm.index + 2 + tagName.length,
            };
          }
        } else if (!isSelfClosing) {
          depth++;
        }
      }
      return null;
    }
  }

  return null;
}

export function autoRenameTagExtension(): Extension {
  return EditorState.transactionFilter.of((tr: Transaction) => {
    if (!tr.docChanged || tr.isUserEvent('auto-rename')) return tr;

    const oldDoc = tr.startState.doc.toString();
    const newDoc = tr.newDoc.toString();

    let singleChange: { fromA: number; toA: number; fromB: number; toB: number; inserted: string } | null = null;
    let changeCount = 0;

    tr.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
      changeCount++;
      singleChange = { fromA, toA, fromB, toB, inserted: inserted.toString() };
    });

    if (changeCount !== 1 || !singleChange) return tr;
    const ch = singleChange as {
      fromA: number;
      toA: number;
      fromB: number;
      toB: number;
      inserted: string;
    };

    // Only react to tag name character edits (letters, digits, hyphens, or deletion)
    if (ch.inserted && !/^[A-Za-z0-9-]+$/.test(ch.inserted)) return tr;

    const pair = findMatchingTagPair(oldDoc, ch.fromA);
    if (!pair) return tr;

    // Ensure the edit happened strictly within the opening tag name
    if (ch.fromA < pair.openNameStart || ch.toA > pair.openNameEnd) return tr;

    const delta = ch.inserted.length - (ch.toA - ch.fromA);
    const newTagName = newDoc.slice(pair.openNameStart, pair.openNameEnd + delta);
    if (!/^[A-Za-z][A-Za-z0-9-]*$/.test(newTagName)) return tr;

    return [
      tr,
      {
        changes: {
          from: pair.closeNameStart,
          to: pair.closeNameEnd,
          insert: newTagName,
        },
        userEvent: 'auto-rename',
      },
    ];
  });
}
