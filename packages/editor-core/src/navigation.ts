import {
  EditorSelection,
  EditorState,
  StateEffect,
  StateField,
  type Extension,
  type SelectionRange,
  RangeSet,
} from '@codemirror/state';
import {
  EditorView,
  GutterMarker,
  gutter,
  keymap,
} from '@codemirror/view';
import { foldService } from '@codemirror/language';
import { analyzeFile, parseSfcBlocks, offsetToLineCol } from './languageService';

// ---------------------------------------------------------------------------
// F010: Multi-cursor Helpers (selectNextOccurrence, selectAllOccurrences)
// ---------------------------------------------------------------------------

function getSearchTermFromState(state: EditorState): { term: string; primaryRange: SelectionRange } | null {
  const main = state.selection.main;
  if (!main.empty) {
    return { term: state.sliceDoc(main.from, main.to), primaryRange: main };
  }
  const word = state.wordAt(main.head);
  if (!word) return null;
  return { term: state.sliceDoc(word.from, word.to), primaryRange: word };
}

export function selectNextOccurrence(view: EditorView): boolean {
  const { state } = view;
  const main = state.selection.main;

  // If cursor has no selection, select the current word first
  if (main.empty) {
    const word = state.wordAt(main.head);
    if (!word) return false;
    view.dispatch({
      selection: EditorSelection.single(word.from, word.to),
      scrollIntoView: true,
    });
    return true;
  }

  const term = state.sliceDoc(main.from, main.to);
  if (!term) return false;

  const doc = state.doc.toString();
  const existing = state.selection.ranges;
  const lastRange = existing[existing.length - 1] ?? main;

  let nextIdx = doc.indexOf(term, lastRange.to);
  if (nextIdx === -1) {
    // Wrap around from start of document
    nextIdx = doc.indexOf(term, 0);
  }
  if (nextIdx === -1) return false;

  // Avoid duplicating an already-selected range
  const alreadySelected = existing.some(
    (r) => r.from === nextIdx && r.to === nextIdx + term.length
  );
  if (alreadySelected) return false;

  const newRanges = [...existing, EditorSelection.range(nextIdx, nextIdx + term.length)];
  view.dispatch({
    selection: EditorSelection.create(newRanges, newRanges.length - 1),
    scrollIntoView: true,
  });
  return true;
}

export function selectAllOccurrences(view: EditorView): boolean {
  const { state } = view;
  const info = getSearchTermFromState(state);
  if (!info || !info.term) return false;

  const doc = state.doc.toString();
  const ranges: SelectionRange[] = [];
  let pos = 0;

  while (pos <= doc.length) {
    const idx = doc.indexOf(info.term, pos);
    if (idx === -1) break;
    ranges.push(EditorSelection.range(idx, idx + info.term.length));
    pos = idx + Math.max(1, info.term.length);
  }

  if (ranges.length === 0) return false;

  const mainIdx = Math.max(
    0,
    ranges.findIndex(
      (r) => r.from === info.primaryRange.from && r.to === info.primaryRange.to
    )
  );

  view.dispatch({
    selection: EditorSelection.create(ranges, mainIdx),
    scrollIntoView: true,
  });
  return true;
}

export function multiCursorExtension(): Extension {
  return [
    EditorState.allowMultipleSelections.of(true),
    EditorView.clickAddsSelectionRange.of((event) => event.altKey),
    keymap.of([
      { key: 'Mod-d', run: selectNextOccurrence },
      { key: 'Mod-Shift-l', run: selectAllOccurrences },
    ]),
  ];
}

// ---------------------------------------------------------------------------
// F011: Split Editor State & Manager (Horizontal / Vertical)
// ---------------------------------------------------------------------------

export type SplitOrientation = 'horizontal' | 'vertical';

export interface SplitPane {
  id: string;
  filePath: string;
  cursorOffset: number;
  scrollTop: number;
  active: boolean;
}

export interface SplitEditorState {
  orientation: SplitOrientation;
  panes: SplitPane[];
  activePaneId: string;
  ratio: number;
  syncScroll: boolean;
}

export type SplitEditorListener = (state: SplitEditorState) => void;

export class SplitEditorManager {
  private state: SplitEditorState;
  private listeners = new Set<SplitEditorListener>();
  private paneCounter = 1;

  constructor(initialFilePath = 'src/App.vue', orientation: SplitOrientation = 'vertical') {
    const firstId = `pane-${this.paneCounter++}`;
    this.state = {
      orientation,
      panes: [
        {
          id: firstId,
          filePath: initialFilePath,
          cursorOffset: 0,
          scrollTop: 0,
          active: true,
        },
      ],
      activePaneId: firstId,
      ratio: 0.5,
      syncScroll: false,
    };
  }

  getState(): SplitEditorState {
    return {
      ...this.state,
      panes: this.state.panes.map((p) => ({ ...p })),
    };
  }

  split(orientation: SplitOrientation, filePath?: string): SplitPane {
    const activePane = this.state.panes.find((p) => p.id === this.state.activePaneId);
    const newId = `pane-${this.paneCounter++}`;
    const newPane: SplitPane = {
      id: newId,
      filePath: filePath ?? activePane?.filePath ?? 'src/App.vue',
      cursorOffset: 0,
      scrollTop: this.state.syncScroll ? (activePane?.scrollTop ?? 0) : 0,
      active: true,
    };

    this.state = {
      ...this.state,
      orientation,
      panes: [
        ...this.state.panes.map((p) => ({ ...p, active: false })),
        newPane,
      ],
      activePaneId: newId,
    };
    this.notify();
    return { ...newPane };
  }

  closePane(paneId: string): boolean {
    if (this.state.panes.length <= 1) return false;
    const remaining = this.state.panes.filter((p) => p.id !== paneId);
    if (remaining.length === this.state.panes.length) return false;

    const nextActiveId =
      this.state.activePaneId === paneId ? remaining[0]!.id : this.state.activePaneId;

    this.state = {
      ...this.state,
      panes: remaining.map((p) => ({ ...p, active: p.id === nextActiveId })),
      activePaneId: nextActiveId,
    };
    this.notify();
    return true;
  }

  setActivePane(paneId: string): void {
    if (!this.state.panes.some((p) => p.id === paneId)) return;
    this.state = {
      ...this.state,
      panes: this.state.panes.map((p) => ({ ...p, active: p.id === paneId })),
      activePaneId: paneId,
    };
    this.notify();
  }

  setOrientation(orientation: SplitOrientation): void {
    this.state = { ...this.state, orientation };
    this.notify();
  }

  setRatio(ratio: number): void {
    const clamped = Math.max(0.15, Math.min(0.85, ratio));
    this.state = { ...this.state, ratio: clamped };
    this.notify();
  }

  setSyncScroll(enabled: boolean): void {
    this.state = { ...this.state, syncScroll: enabled };
    this.notify();
  }

  updatePaneState(
    paneId: string,
    update: Partial<Pick<SplitPane, 'filePath' | 'cursorOffset' | 'scrollTop'>>
  ): void {
    this.state = {
      ...this.state,
      panes: this.state.panes.map((p) => {
        if (p.id === paneId) {
          return { ...p, ...update };
        }
        if (this.state.syncScroll && update.scrollTop !== undefined) {
          return { ...p, scrollTop: update.scrollTop };
        }
        return p;
      }),
    };
    this.notify();
  }

  subscribe(listener: SplitEditorListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

// ---------------------------------------------------------------------------
// F012: Diff Engine (Side-by-Side & Inline)
// ---------------------------------------------------------------------------

export type DiffChangeType = 'unchanged' | 'added' | 'removed';

export interface DiffLine {
  type: DiffChangeType;
  content: string;
  originalLineNumber: number | null;
  modifiedLineNumber: number | null;
}

export interface SideBySideRow {
  left: { lineNumber: number; content: string; type: 'unchanged' | 'removed' } | null;
  right: { lineNumber: number; content: string; type: 'unchanged' | 'added' } | null;
}

export interface LineDiffResult {
  lines: DiffLine[];
  sideBySide: SideBySideRow[];
  stats: {
    additions: number;
    deletions: number;
    unchanged: number;
  };
}

export interface InlineDiffSegment {
  type: DiffChangeType;
  text: string;
}

function buildLcsTable<T>(a: T[], b: T[]): number[][] {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i]![j] = dp[i - 1]![j - 1]! + 1;
      } else {
        dp[i]![j] = Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!);
      }
    }
  }
  return dp;
}

export function computeLineDiff(original: string, modified: string): LineDiffResult {
  const a = original === '' ? [] : original.replace(/\r\n/g, '\n').split('\n');
  const b = modified === '' ? [] : modified.replace(/\r\n/g, '\n').split('\n');
  const dp = buildLcsTable(a, b);

  const reversed: DiffLine[] = [];
  let i = a.length;
  let j = b.length;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      reversed.push({
        type: 'unchanged',
        content: a[i - 1]!,
        originalLineNumber: i,
        modifiedLineNumber: j,
      });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i]![j - 1]! >= dp[i - 1]![j]!)) {
      reversed.push({
        type: 'added',
        content: b[j - 1]!,
        originalLineNumber: null,
        modifiedLineNumber: j,
      });
      j--;
    } else {
      reversed.push({
        type: 'removed',
        content: a[i - 1]!,
        originalLineNumber: i,
        modifiedLineNumber: null,
      });
      i--;
    }
  }

  const lines = reversed.reverse();

  // Build side-by-side rows pairing adjacent removed/added blocks
  const sideBySide: SideBySideRow[] = [];
  let idx = 0;
  while (idx < lines.length) {
    const line = lines[idx]!;
    if (line.type === 'unchanged') {
      sideBySide.push({
        left: { lineNumber: line.originalLineNumber!, content: line.content, type: 'unchanged' },
        right: { lineNumber: line.modifiedLineNumber!, content: line.content, type: 'unchanged' },
      });
      idx++;
      continue;
    }

    const removedBatch: DiffLine[] = [];
    const addedBatch: DiffLine[] = [];
    while (idx < lines.length && lines[idx]!.type === 'removed') {
      removedBatch.push(lines[idx]!);
      idx++;
    }
    while (idx < lines.length && lines[idx]!.type === 'added') {
      addedBatch.push(lines[idx]!);
      idx++;
    }

    const maxLen = Math.max(removedBatch.length, addedBatch.length);
    for (let k = 0; k < maxLen; k++) {
      const rem = removedBatch[k];
      const add = addedBatch[k];
      sideBySide.push({
        left: rem
          ? { lineNumber: rem.originalLineNumber!, content: rem.content, type: 'removed' }
          : null,
        right: add
          ? { lineNumber: add.modifiedLineNumber!, content: add.content, type: 'added' }
          : null,
      });
    }
  }

  let additions = 0;
  let deletions = 0;
  let unchanged = 0;
  for (const l of lines) {
    if (l.type === 'added') additions++;
    else if (l.type === 'removed') deletions++;
    else unchanged++;
  }

  return {
    lines,
    sideBySide,
    stats: { additions, deletions, unchanged },
  };
}

export function computeInlineDiff(oldLine: string, newLine: string): InlineDiffSegment[] {
  if (oldLine === newLine) {
    return oldLine ? [{ type: 'unchanged', text: oldLine }] : [];
  }

  // Tokenize by word / non-word chunks for clean inline diffs
  const tokenize = (s: string) => s.match(/[A-Za-z0-9_]+|\s+|./g) ?? [];
  const a = tokenize(oldLine);
  const b = tokenize(newLine);
  const dp = buildLcsTable(a, b);

  const rawSegments: InlineDiffSegment[] = [];
  let i = a.length;
  let j = b.length;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      rawSegments.push({ type: 'unchanged', text: a[i - 1]! });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i]![j - 1]! >= dp[i - 1]![j]!)) {
      rawSegments.push({ type: 'added', text: b[j - 1]! });
      j--;
    } else {
      rawSegments.push({ type: 'removed', text: a[i - 1]! });
      i--;
    }
  }

  rawSegments.reverse();

  // Coalesce adjacent segments of the same type
  const merged: InlineDiffSegment[] = [];
  for (const seg of rawSegments) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }

  return merged;
}

// ---------------------------------------------------------------------------
// F013: Smart Code Folding for SFC Blocks & Functions
// ---------------------------------------------------------------------------

export interface FoldableRange {
  fromLine: number;
  toLine: number;
  fromOffset: number;
  toOffset: number;
  kind: 'template' | 'script' | 'style' | 'function' | 'block';
}

export function getFoldableRanges(content: string): FoldableRange[] {
  const ranges: FoldableRange[] = [];

  // 1. SFC top-level blocks
  const blocks = parseSfcBlocks(content);
  for (const b of blocks) {
    if (b.endLine > b.startLine) {
      const openEnd = content.indexOf('>', b.startOffset);
      ranges.push({
        fromLine: b.startLine,
        toLine: b.endLine,
        fromOffset: openEnd !== -1 ? openEnd + 1 : b.startOffset,
        toOffset: b.contentEndOffset,
        kind: b.type,
      });
    }
  }

  // 2. Brace-delimited functions / classes / interfaces / blocks
  const lines = content.split('\n');
  const stack: Array<{ line: number; offset: number; kind: 'function' | 'block' }> = [];
  let charOffset = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i]!;
    const trimmed = lineText.trim();
    const isFunc = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\b|=>\s*\{$/.test(trimmed);

    for (let c = 0; c < lineText.length; c++) {
      const ch = lineText[c];
      if (ch === '{') {
        stack.push({
          line: i + 1,
          offset: charOffset + c + 1,
          kind: isFunc ? 'function' : 'block',
        });
      } else if (ch === '}' && stack.length > 0) {
        const open = stack.pop()!;
        if (i + 1 > open.line) {
          ranges.push({
            fromLine: open.line,
            toLine: i + 1,
            fromOffset: open.offset,
            toOffset: charOffset + c,
            kind: open.kind,
          });
        }
      }
    }

    charOffset += lineText.length + 1;
  }

  return ranges.sort((a, b) => a.fromLine - b.fromLine);
}

export const sfcFoldService: Extension = foldService.of((state, lineStart, lineEnd) => {
  const doc = state.doc.toString();
  const line = state.doc.lineAt(lineStart);
  const trimmed = line.text.trim();

  // SFC block opening tag
  const sfcMatch = /^<(template|script|style)(?:\s[^>]*)?>/.exec(trimmed);
  if (sfcMatch) {
    const blocks = parseSfcBlocks(doc);
    const block = blocks.find((b) => b.startLine === line.number);
    if (block && block.endLine > block.startLine) {
      return { from: lineEnd, to: block.contentEndOffset };
    }
  }

  // Brace block starting on this line
  const openBraceIdx = line.text.lastIndexOf('{');
  if (openBraceIdx !== -1) {
    let depth = 0;
    for (let pos = line.from + openBraceIdx; pos < doc.length; pos++) {
      const ch = doc[pos];
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const endLine = state.doc.lineAt(pos);
          if (endLine.number > line.number) {
            return { from: line.from + openBraceIdx + 1, to: pos };
          }
          break;
        }
      }
    }
  }

  return null;
});

// ---------------------------------------------------------------------------
// F014: Minimap Data & Configurable Extension
// ---------------------------------------------------------------------------

export interface MinimapMarker {
  line: number;
  type: 'error' | 'warning' | 'info' | 'selection' | 'bookmark';
  color?: string;
}

export interface MinimapLine {
  lineNumber: number;
  text: string;
  indent: number;
  length: number;
  markers: MinimapMarker[];
}

export interface MinimapConfig {
  enabled?: boolean;
  maxColumns?: number;
  showMarkers?: boolean;
  side?: 'left' | 'right';
}

export function computeMinimapData(
  content: string,
  markers: MinimapMarker[] = [],
  selectionLines: number[] = [],
  maxColumns = 100
): MinimapLine[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const markerMap = new Map<number, MinimapMarker[]>();

  for (const m of markers) {
    const list = markerMap.get(m.line) ?? [];
    list.push(m);
    markerMap.set(m.line, list);
  }

  for (const selLine of selectionLines) {
    const list = markerMap.get(selLine) ?? [];
    if (!list.some((m) => m.type === 'selection')) {
      list.push({ line: selLine, type: 'selection' });
    }
    markerMap.set(selLine, list);
  }

  return lines.map((line, index) => {
    const lineNumber = index + 1;
    const indentMatch = /^(\s*)/.exec(line);
    const indent = indentMatch?.[1]?.length ?? 0;
    return {
      lineNumber,
      text: line.slice(0, maxColumns),
      indent,
      length: line.length,
      markers: markerMap.get(lineNumber) ?? [],
    };
  });
}

export const setMinimapMarkersEffect = StateEffect.define<MinimapMarker[]>();

export const minimapDataField = StateField.define<{
  lines: MinimapLine[];
  markers: MinimapMarker[];
}>({
  create(state) {
    const selLines = state.selection.ranges.map((r) => state.doc.lineAt(r.head).number);
    return {
      lines: computeMinimapData(state.doc.toString(), [], selLines),
      markers: [],
    };
  },
  update(value, tr) {
    let markers = value.markers;
    let markersChanged = false;
    for (const eff of tr.effects) {
      if (eff.is(setMinimapMarkersEffect)) {
        markers = eff.value;
        markersChanged = true;
      }
    }
    if (tr.docChanged || tr.selection || markersChanged) {
      const selLines = tr.state.selection.ranges.map((r) => tr.state.doc.lineAt(r.head).number);
      return {
        markers,
        lines: computeMinimapData(tr.state.doc.toString(), markers, selLines),
      };
    }
    return value;
  },
});

export function minimapExtension(config: MinimapConfig = {}): Extension {
  if (config.enabled === false) return [];
  return [minimapDataField];
}

// ---------------------------------------------------------------------------
// F015: Breadcrumbs Extractor
// ---------------------------------------------------------------------------

export interface BreadcrumbItem {
  label: string;
  kind: 'folder' | 'file' | 'block' | 'function' | 'class' | 'interface' | 'variable' | 'element';
  offset?: number;
  line?: number;
}

export function getBreadcrumbs(
  filePath: string,
  content: string,
  offset: number
): BreadcrumbItem[] {
  const crumbs: BreadcrumbItem[] = [];

  // 1. File path segments
  const parts = filePath.replace(/^\//, '').split('/').filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const isFile = i === parts.length - 1;
    crumbs.push({
      label: parts[i]!,
      kind: isFile ? 'file' : 'folder',
    });
  }

  // 2. SFC block at offset
  const blocks = parseSfcBlocks(content);
  const currentBlock = blocks.find(
    (b) => offset >= b.startOffset && offset <= b.endOffset
  );

  if (currentBlock) {
    const blockLabel =
      currentBlock.type === 'script' && currentBlock.isSetup
        ? '<script setup>'
        : `<${currentBlock.type}>`;
    crumbs.push({
      label: blockLabel,
      kind: 'block',
      offset: currentBlock.startOffset,
      line: currentBlock.startLine,
    });
  }

  // 3. Enclosing HTML/Vue element stack inside <template>
  if (currentBlock?.type === 'template') {
    const slice = content.slice(currentBlock.contentStartOffset, offset);
    const tagStack: Array<{ name: string; offset: number }> = [];
    const tagRe = /<(\/)?([A-Za-z][\w-]*)([^>]*)>/g;
    const voidSet = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base', 'col', 'embed', 'param', 'source', 'track', 'wbr']);
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(slice)) !== null) {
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
        tagStack.push({
          name,
          offset: currentBlock.contentStartOffset + m.index,
        });
      }
    }
    for (const tag of tagStack) {
      crumbs.push({
        label: `<${tag.name}>`,
        kind: 'element',
        offset: tag.offset,
        line: offsetToLineCol(content, tag.offset).line,
      });
    }
    return crumbs;
  }

  // 4. Enclosing symbol inside script or .ts/.js file
  const analysis = analyzeFile(filePath, content);
  const beforeSymbols = analysis.symbols
    .filter((s) => s.offset <= offset)
    .sort((a, b) => b.offset - a.offset);

  const nearest = beforeSymbols[0];
  if (nearest) {
    // Verify we're likely inside or on the declaration line
    const cursorLine = offsetToLineCol(content, offset).line;
    const kindMap: Record<string, BreadcrumbItem['kind']> = {
      function: 'function',
      composable: 'function',
      class: 'class',
      interface: 'interface',
      type: 'interface',
    };
    if (cursorLine >= nearest.line) {
      crumbs.push({
        label: nearest.name,
        kind: kindMap[nearest.kind] ?? 'variable',
        offset: nearest.offset,
        line: nearest.line,
      });
    }
  }

  return crumbs;
}

// ---------------------------------------------------------------------------
// F016: Global Workspace Search & Replace (Regex, Case-Sensitive, Glob)
// ---------------------------------------------------------------------------

export interface WorkspaceSearchOptions {
  isRegex?: boolean;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  includeGlob?: string;
  excludeGlob?: string;
  maxResults?: number;
}

export interface SearchMatch {
  filePath: string;
  line: number;
  column: number;
  offset: number;
  length: number;
  matchText: string;
  lineText: string;
}

export interface WorkspaceReplaceResult {
  updatedFiles: Record<string, string>;
  totalReplacements: number;
  modifiedFiles: string[];
}

export function matchGlob(filePath: string, pattern: string): boolean {
  const normalizedPath = filePath.replace(/^\//, '');
  // Support comma-separated glob patterns
  const patterns = pattern
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const rawPat of patterns) {
    const pat = rawPat.replace(/^\//, '');
    // Convert glob to RegExp
    let regexStr = '^';
    let i = 0;
    while (i < pat.length) {
      const ch = pat[i]!;
      if (ch === '*' && pat[i + 1] === '*') {
        regexStr += '.*';
        i += 2;
        if (pat[i] === '/') i++;
      } else if (ch === '*') {
        regexStr += '[^/]*';
        i++;
      } else if (ch === '?') {
        regexStr += '[^/]';
        i++;
      } else if (ch === '{') {
        const closeIdx = pat.indexOf('}', i);
        if (closeIdx !== -1) {
          const alts = pat
            .slice(i + 1, closeIdx)
            .split(',')
            .map((a) => a.replace(/[.+^$|()[\]\\]/g, '\\$&'));
          regexStr += `(?:${alts.join('|')})`;
          i = closeIdx + 1;
        } else {
          regexStr += '\\{';
          i++;
        }
      } else if ('.+^$|()[]\\'.includes(ch)) {
        regexStr += '\\' + ch;
        i++;
      } else {
        regexStr += ch;
        i++;
      }
    }
    regexStr += '$';
    if (new RegExp(regexStr).test(normalizedPath)) {
      return true;
    }
  }
  return false;
}

function buildSearchRegex(query: string, options: WorkspaceSearchOptions): RegExp | null {
  if (!query) return null;
  let pattern = options.isRegex
    ? query
    : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (options.wholeWord) {
    pattern = `\\b${pattern}\\b`;
  }
  const flags = options.caseSensitive ? 'g' : 'gi';
  try {
    return new RegExp(pattern, flags);
  } catch {
    return null;
  }
}

export function searchWorkspace(
  files: Record<string, string>,
  query: string,
  options: WorkspaceSearchOptions = {}
): SearchMatch[] {
  const regex = buildSearchRegex(query, options);
  if (!regex) return [];

  const maxResults = options.maxResults ?? 1000;
  const matches: SearchMatch[] = [];

  for (const [filePath, content] of Object.entries(files)) {
    if (options.includeGlob && !matchGlob(filePath, options.includeGlob)) continue;
    if (options.excludeGlob && matchGlob(filePath, options.excludeGlob)) continue;

    const lines = content.split('\n');
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;

    while ((m = regex.exec(content)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      const loc = offsetToLineCol(content, m.index);
      matches.push({
        filePath,
        line: loc.line,
        column: loc.column,
        offset: m.index,
        length: m[0].length,
        matchText: m[0],
        lineText: lines[loc.line - 1] ?? '',
      });
      if (matches.length >= maxResults) return matches;
    }
  }

  return matches;
}

export function replaceInWorkspace(
  files: Record<string, string>,
  query: string,
  replacement: string,
  options: WorkspaceSearchOptions = {}
): WorkspaceReplaceResult {
  const regex = buildSearchRegex(query, options);
  const updatedFiles: Record<string, string> = { ...files };
  if (!regex) {
    return { updatedFiles, totalReplacements: 0, modifiedFiles: [] };
  }

  let totalReplacements = 0;
  const modifiedFiles: string[] = [];

  for (const [filePath, content] of Object.entries(files)) {
    if (options.includeGlob && !matchGlob(filePath, options.includeGlob)) continue;
    if (options.excludeGlob && matchGlob(filePath, options.excludeGlob)) continue;

    let fileCount = 0;
    const replaced = content.replace(regex, (...args) => {
      fileCount++;
      if (!options.isRegex) return replacement;
      // Support $1, $2 capture groups in regex mode
      return replacement.replace(/\$(\d+)/g, (_full, idxStr: string) => {
        const idx = parseInt(idxStr, 10);
        return typeof args[idx] === 'string' ? args[idx] : '';
      });
    });

    if (fileCount > 0) {
      updatedFiles[filePath] = replaced;
      totalReplacements += fileCount;
      modifiedFiles.push(filePath);
    }
  }

  return { updatedFiles, totalReplacements, modifiedFiles };
}

// ---------------------------------------------------------------------------
// F025: Line Bookmarks Manager + CodeMirror Gutter Extension
// ---------------------------------------------------------------------------

export interface Bookmark {
  id: string;
  filePath: string;
  line: number;
  label?: string;
  createdAt: number;
}

export type BookmarkListener = (bookmarks: Bookmark[]) => void;

export class BookmarkManager {
  private bookmarks = new Map<string, Bookmark>();
  private listeners = new Set<BookmarkListener>();

  private key(filePath: string, line: number): string {
    return `${filePath}:${line}`;
  }

  add(filePath: string, line: number, label?: string): Bookmark {
    const k = this.key(filePath, line);
    const existing = this.bookmarks.get(k);
    if (existing) {
      if (label !== undefined) {
        existing.label = label;
        this.notify();
      }
      return { ...existing };
    }
    const bookmark: Bookmark = {
      id: k,
      filePath,
      line,
      label,
      createdAt: Date.now(),
    };
    this.bookmarks.set(k, bookmark);
    this.notify();
    return { ...bookmark };
  }

  remove(filePath: string, line: number): boolean {
    const deleted = this.bookmarks.delete(this.key(filePath, line));
    if (deleted) this.notify();
    return deleted;
  }

  toggle(filePath: string, line: number, label?: string): boolean {
    const k = this.key(filePath, line);
    if (this.bookmarks.has(k)) {
      this.bookmarks.delete(k);
      this.notify();
      return false;
    }
    this.add(filePath, line, label);
    return true;
  }

  has(filePath: string, line: number): boolean {
    return this.bookmarks.has(this.key(filePath, line));
  }

  getForFile(filePath: string): Bookmark[] {
    return Array.from(this.bookmarks.values())
      .filter((b) => b.filePath === filePath)
      .sort((a, b) => a.line - b.line);
  }

  getAll(): Bookmark[] {
    return Array.from(this.bookmarks.values()).sort((a, b) => {
      if (a.filePath !== b.filePath) return a.filePath.localeCompare(b.filePath);
      return a.line - b.line;
    });
  }

  getNextBookmark(filePath: string, currentLine: number): Bookmark | null {
    const list = this.getForFile(filePath);
    if (list.length === 0) return null;
    return list.find((b) => b.line > currentLine) ?? list[0] ?? null;
  }

  getPrevBookmark(filePath: string, currentLine: number): Bookmark | null {
    const list = this.getForFile(filePath);
    if (list.length === 0) return null;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i]!.line < currentLine) return list[i]!;
    }
    return list[list.length - 1] ?? null;
  }

  clear(filePath?: string): void {
    if (!filePath) {
      this.bookmarks.clear();
    } else {
      for (const [k, b] of this.bookmarks.entries()) {
        if (b.filePath === filePath) {
          this.bookmarks.delete(k);
        }
      }
    }
    this.notify();
  }

  subscribe(listener: BookmarkListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const all = this.getAll();
    for (const l of this.listeners) {
      l(all);
    }
  }
}

class BookmarkGutterMarker extends GutterMarker {
  toDOM(): HTMLElement {
    const el = document.createElement('span');
    el.className = 'cm-bookmark-marker';
    el.textContent = '★';
    el.title = 'Bookmarked line';
    el.style.color = '#f59e0b';
    el.style.cursor = 'pointer';
    return el;
  }
}

const bookmarkMarkerInstance = new BookmarkGutterMarker();

export const toggleBookmarkEffect = StateEffect.define<{ pos: number; on: boolean }>();

export const bookmarkStateField = StateField.define<RangeSet<GutterMarker>>({
  create() {
    return RangeSet.empty;
  },
  update(set, tr) {
    let next = set.map(tr.changes);
    for (const eff of tr.effects) {
      if (eff.is(toggleBookmarkEffect)) {
        if (eff.value.on) {
          next = next.update({
            add: [bookmarkMarkerInstance.range(eff.value.pos)],
          });
        } else {
          next = next.update({
            filter: (from) => from !== eff.value.pos,
          });
        }
      }
    }
    return next;
  },
});

export type BookmarkManagerLike = Pick<BookmarkManager, keyof BookmarkManager>;

export function toggleBookmarkAtLine(
  view: EditorView,
  lineNumber: number,
  filePath = 'App.vue',
  manager?: BookmarkManagerLike
): boolean {
  const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
  const line = view.state.doc.line(clamped);
  let hasExisting = false;
  const fieldVal = view.state.field(bookmarkStateField, false);
  if (fieldVal) {
    fieldVal.between(line.from, line.from, () => {
      hasExisting = true;
    });
  }
  const nextOn = !hasExisting;
  view.dispatch({
    effects: toggleBookmarkEffect.of({ pos: line.from, on: nextOn }),
  });
  if (manager) {
    if (nextOn) manager.add(filePath, clamped);
    else manager.remove(filePath, clamped);
  }
  return nextOn;
}

export function bookmarkGutterExtension(
  filePath = 'App.vue',
  manager?: BookmarkManagerLike
): Extension {
  return [
    bookmarkStateField,
    gutter({
      class: 'cm-bookmark-gutter',
      markers: (v) => v.state.field(bookmarkStateField),
      initialSpacer: () => bookmarkMarkerInstance,
      domEventHandlers: {
        mousedown(view, line) {
          const lineNum = view.state.doc.lineAt(line.from).number;
          toggleBookmarkAtLine(view, lineNum, filePath, manager);
          return true;
        },
      },
    }),
    keymap.of([
      {
        key: 'Mod-Alt-k',
        run(view) {
          const lineNum = view.state.doc.lineAt(view.state.selection.main.head).number;
          toggleBookmarkAtLine(view, lineNum, filePath, manager);
          return true;
        },
      },
    ]),
  ];
}
