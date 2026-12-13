import { SCHEMA_VERSION, type SnapshotSummary, type TestResult } from '@prismvue/shared';
import {
  computeCoverageReport,
  createCoverageCollector,
  instrumentCodeForCoverage,
  type CoverageReport,
  type InstrumentedFile,
} from './coverage.js';

export type ProjectFiles = Record<string, string>;

export interface TestCaseResult {
  name: string;
  status: 'pass' | 'fail' | 'skip';
  duration: number;
  error?: string;
  diff?: AssertionDiff;
}

export interface TestSuiteResult {
  name: string;
  file?: string;
  duration?: number;
  tests: TestCaseResult[];
}

export interface ExtendedTestResult extends TestResult {
  suites: TestSuiteResult[];
  coverageReport?: CoverageReport;
}

export interface TestRunnerConfig {
  headless?: boolean;
  timeoutMs?: number;
  collectCoverage?: boolean;
  updateSnapshots?: boolean;
  snapshotManager?: SnapshotTestManager;
  testNamePattern?: string | RegExp;
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// F105 — Rich Assertion Diff Engine with Syntax Highlight Tokens
// ---------------------------------------------------------------------------

export type DiffTokenType =
  | 'key'
  | 'string'
  | 'number'
  | 'boolean'
  | 'null'
  | 'punctuation'
  | 'keyword'
  | 'text';

export interface DiffHighlightToken {
  type: DiffTokenType;
  value: string;
}

export interface DiffLine {
  type: 'unchanged' | 'added' | 'removed';
  value: string;
  lineNumberExpected?: number;
  lineNumberReceived?: number;
  tokens: DiffHighlightToken[];
}

export interface AssertionDiff {
  equal: boolean;
  expectedFormatted: string;
  receivedFormatted: string;
  lines: DiffLine[];
  summary: string;
}

function stableFormatValue(value: unknown, indent = 0, seen = new WeakSet<object>()): string {
  const pad = '  '.repeat(indent);
  const childPad = '  '.repeat(indent + 1);

  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'symbol') return value.toString();
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
  if (value instanceof Date) return `Date(${value.toISOString()})`;
  if (value instanceof RegExp) return value.toString();
  if (value instanceof Error) return `${value.name}: ${value.message}`;

  if (typeof value === 'object') {
    if (seen.has(value)) return '[Circular]';
    seen.add(value);

    if (Array.isArray(value)) {
      if (value.length === 0) return '[]';
      const items = value.map((item) => `${childPad}${stableFormatValue(item, indent + 1, seen)}`);
      return `[\n${items.join(',\n')}\n${pad}]`;
    }

    const keys = Object.keys(value as Record<string, unknown>).sort();
    if (keys.length === 0) return '{}';
    const entries = keys.map((k) => {
      const v = (value as Record<string, unknown>)[k];
      return `${childPad}${JSON.stringify(k)}: ${stableFormatValue(v, indent + 1, seen)}`;
    });
    return `{\n${entries.join(',\n')}\n${pad}}`;
  }

  return String(value);
}

function tokenizeDiffLine(line: string): DiffHighlightToken[] {
  const tokens: DiffHighlightToken[] = [];
  let i = 0;

  while (i < line.length) {
    const ch = line[i] ?? '';

    if (/\s/.test(ch)) {
      let j = i;
      while (j < line.length && /\s/.test(line[j] ?? '')) j++;
      tokens.push({ type: 'text', value: line.slice(i, j) });
      i = j;
      continue;
    }

    if (ch === '"') {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
        } else if (line[j] === '"') {
          j++;
          break;
        } else {
          j++;
        }
      }
      const str = line.slice(i, j);
      const rest = line.slice(j).trimStart();
      tokens.push({ type: rest.startsWith(':') ? 'key' : 'string', value: str });
      i = j;
      continue;
    }

    const numMatch = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?n?/.exec(line.slice(i));
    if (numMatch && numMatch[0]) {
      tokens.push({ type: 'number', value: numMatch[0] });
      i += numMatch[0].length;
      continue;
    }

    const wordMatch = /^[A-Za-z_$][\w$]*/.exec(line.slice(i));
    if (wordMatch && wordMatch[0]) {
      const word = wordMatch[0];
      if (word === 'true' || word === 'false') {
        tokens.push({ type: 'boolean', value: word });
      } else if (word === 'null' || word === 'undefined') {
        tokens.push({ type: 'null', value: word });
      } else if (word === 'Function' || word === 'Date' || word === 'Circular') {
        tokens.push({ type: 'keyword', value: word });
      } else {
        tokens.push({ type: 'text', value: word });
      }
      i += word.length;
      continue;
    }

    if ('{}[]():,'.includes(ch)) {
      tokens.push({ type: 'punctuation', value: ch });
      i++;
      continue;
    }

    tokens.push({ type: 'text', value: ch });
    i++;
  }

  return tokens;
}

export function computeAssertionDiff(expected: unknown, received: unknown): AssertionDiff {
  const expectedFormatted = stableFormatValue(expected);
  const receivedFormatted = stableFormatValue(received);

  if (expectedFormatted === receivedFormatted) {
    const unchangedLines: DiffLine[] = expectedFormatted.split('\n').map((val, idx) => ({
      type: 'unchanged',
      value: val,
      lineNumberExpected: idx + 1,
      lineNumberReceived: idx + 1,
      tokens: tokenizeDiffLine(val),
    }));
    return {
      equal: true,
      expectedFormatted,
      receivedFormatted,
      lines: unchangedLines,
      summary: 'Values are equal',
    };
  }

  const a = expectedFormatted.split('\n');
  const b = receivedFormatted.split('\n');
  const m = a.length;
  const n = b.length;

  // LCS dynamic programming table
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i]![j] = (dp[i + 1]?.[j + 1] ?? 0) + 1;
      } else {
        dp[i]![j] = Math.max(dp[i + 1]?.[j] ?? 0, dp[i]?.[j + 1] ?? 0);
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      const value = a[i] ?? '';
      lines.push({
        type: 'unchanged',
        value,
        lineNumberExpected: i + 1,
        lineNumberReceived: j + 1,
        tokens: tokenizeDiffLine(value),
      });
      i++;
      j++;
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      const value = a[i] ?? '';
      lines.push({
        type: 'removed',
        value,
        lineNumberExpected: i + 1,
        tokens: tokenizeDiffLine(value),
      });
      i++;
    } else {
      const value = b[j] ?? '';
      lines.push({
        type: 'added',
        value,
        lineNumberReceived: j + 1,
        tokens: tokenizeDiffLine(value),
      });
      j++;
    }
  }

  while (i < m) {
    const value = a[i] ?? '';
    lines.push({
      type: 'removed',
      value,
      lineNumberExpected: i + 1,
      tokens: tokenizeDiffLine(value),
    });
    i++;
  }
  while (j < n) {
    const value = b[j] ?? '';
    lines.push({
      type: 'added',
      value,
      lineNumberReceived: j + 1,
      tokens: tokenizeDiffLine(value),
    });
    j++;
  }

  const summaryLines = [
    '- Expected',
    '+ Received',
    '',
    ...lines.map((l) => {
      if (l.type === 'removed') return `- ${l.value}`;
      if (l.type === 'added') return `+ ${l.value}`;
      return `  ${l.value}`;
    }),
  ];

  return {
    equal: false,
    expectedFormatted,
    receivedFormatted,
    lines,
    summary: summaryLines.join('\n'),
  };
}

// ---------------------------------------------------------------------------
// F111 — In-Browser Snapshot Testing Manager
// ---------------------------------------------------------------------------

export interface SnapshotMatchResult {
  pass: boolean;
  status: 'matched' | 'added' | 'updated' | 'failed';
  file: string;
  name: string;
  expected?: string;
  received: string;
  diff?: AssertionDiff;
}

export class SnapshotTestManager {
  private readonly store = new Map<string, string>();
  private readonly sessionEntries: NonNullable<SnapshotSummary['entries']> = [];
  private readonly failedKeys = new Map<string, { file: string; name: string; received: string }>();

  constructor(initialSnapshots?: Record<string, string>) {
    if (initialSnapshots) {
      this.loadSnapshots(initialSnapshots);
    }
  }

  private makeKey(file: string, name: string): string {
    return `${file}::${name}`;
  }

  matchSnapshot(
    file: string,
    name: string,
    value: unknown,
    options: { updateSnapshots?: boolean } = {}
  ): SnapshotMatchResult {
    const key = this.makeKey(file, name);
    const received = typeof value === 'string' ? value : stableFormatValue(value);
    const existing = this.store.get(key);

    if (existing === undefined) {
      this.store.set(key, received);
      this.sessionEntries.push({ name, file, status: 'added', received });
      return { pass: true, status: 'added', file, name, received };
    }

    if (existing === received) {
      this.sessionEntries.push({ name, file, status: 'matched', expected: existing, received });
      return { pass: true, status: 'matched', file, name, expected: existing, received };
    }

    if (options.updateSnapshots) {
      this.store.set(key, received);
      this.failedKeys.delete(key);
      this.sessionEntries.push({ name, file, status: 'updated', expected: existing, received });
      return { pass: true, status: 'updated', file, name, expected: existing, received };
    }

    const diff = computeAssertionDiff(existing, received);
    this.failedKeys.set(key, { file, name, received });
    this.sessionEntries.push({ name, file, status: 'failed', expected: existing, received });
    return { pass: false, status: 'failed', file, name, expected: existing, received, diff };
  }

  updateSnapshot(file: string, name: string, value: unknown): void {
    const key = this.makeKey(file, name);
    const serialized = typeof value === 'string' ? value : stableFormatValue(value);
    const previous = this.store.get(key);
    this.store.set(key, serialized);
    this.failedKeys.delete(key);
    this.sessionEntries.push({
      name,
      file,
      status: previous === undefined ? 'added' : 'updated',
      expected: previous,
      received: serialized,
    });
  }

  updateAllFailed(): number {
    let count = 0;
    for (const [key, item] of this.failedKeys.entries()) {
      this.store.set(key, item.received);
      this.sessionEntries.push({
        name: item.name,
        file: item.file,
        status: 'updated',
        received: item.received,
      });
      count++;
    }
    this.failedKeys.clear();
    return count;
  }

  getSnapshot(file: string, name: string): string | undefined {
    return this.store.get(this.makeKey(file, name));
  }

  deleteSnapshot(file: string, name: string): boolean {
    const key = this.makeKey(file, name);
    this.failedKeys.delete(key);
    return this.store.delete(key);
  }

  getAllSnapshots(): Record<string, string> {
    return Object.fromEntries(this.store.entries());
  }

  serializeSnapshots(): string {
    return JSON.stringify(this.getAllSnapshots(), null, 2);
  }

  loadSnapshots(data: string | Record<string, string>): void {
    const parsed: Record<string, string> = typeof data === 'string' ? JSON.parse(data) : data;
    for (const [key, value] of Object.entries(parsed)) {
      this.store.set(key, value);
    }
  }

  resetSession(): void {
    this.sessionEntries.length = 0;
    this.failedKeys.clear();
  }

  getSummary(): SnapshotSummary {
    let matched = 0;
    let added = 0;
    let updated = 0;
    let failed = 0;
    let obsolete = 0;

    for (const entry of this.sessionEntries) {
      if (entry.status === 'matched') matched++;
      else if (entry.status === 'added') added++;
      else if (entry.status === 'updated') updated++;
      else if (entry.status === 'failed') failed++;
      else if (entry.status === 'obsolete') obsolete++;
    }

    return {
      matched,
      added,
      updated,
      failed,
      obsolete,
      entries: [...this.sessionEntries],
    };
  }
}

// ---------------------------------------------------------------------------
// F106 — @vue/test-utils Shim (mount, shallowMount, flushPromises)
// ---------------------------------------------------------------------------

export interface VueComponentLike {
  name?: string;
  template?: string;
  props?: Record<string, unknown> | string[];
  data?: () => Record<string, unknown>;
  methods?: Record<string, (...args: unknown[]) => unknown>;
  setup?: (
    props: Record<string, unknown>,
    ctx: { emit: (event: string, ...args: unknown[]) => void; slots: Record<string, () => string> }
  ) => Record<string, unknown> | void;
}

export interface MountOptions {
  props?: Record<string, unknown>;
  slots?: Record<string, string | (() => string)>;
  global?: {
    stubs?: Record<string, boolean | string>;
    mocks?: Record<string, unknown>;
  };
}

interface VirtualElementNode {
  tag: string;
  attrs: Record<string, string>;
  classes: string[];
  text: string;
  children: VirtualElementNode[];
  value: string;
  eventHandlers: Record<string, string>;
}

export interface VueElementWrapper {
  exists: () => boolean;
  html: () => string;
  text: () => string;
  attributes: (name?: string) => string | Record<string, string> | undefined;
  classes: () => string[];
  trigger: (event: string, payload?: unknown) => Promise<void>;
  setValue: (value: string) => Promise<void>;
  find: (selector: string) => VueElementWrapper;
  findAll: (selector: string) => VueElementWrapper[];
}

export interface VueWrapper extends VueElementWrapper {
  props: (key?: string) => unknown;
  emitted: (event?: string) => unknown[][] | Record<string, unknown[][]> | undefined;
  setProps: (nextProps: Record<string, unknown>) => Promise<void>;
  unmount: () => void;
  vm: Record<string, unknown>;
}

function parseSfcString(sfc: string): VueComponentLike {
  const templateMatch = /<template[^>]*>([\s\S]*?)<\/template>/i.exec(sfc);
  const template = templateMatch?.[1]?.trim() ?? sfc;
  return { template };
}

function interpolateTemplate(template: string, state: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_match, expr: string) => {
    const key = expr.trim();
    const parts = key.split('.');
    let current: unknown = state;
    for (const part of parts) {
      if (current && typeof current === 'object' && part in (current as Record<string, unknown>)) {
        const val = (current as Record<string, unknown>)[part];
        current = val && typeof val === 'object' && 'value' in (val as Record<string, unknown>)
          ? (val as { value: unknown }).value
          : val;
      } else {
        current = '';
        break;
      }
    }
    return current === undefined || current === null ? '' : String(current);
  });
}

function parseSimpleHtmlTree(html: string, shallow: boolean): VirtualElementNode {
  const root: VirtualElementNode = {
    tag: 'div',
    attrs: {},
    classes: [],
    text: '',
    children: [],
    value: '',
    eventHandlers: {},
  };

  const stack: VirtualElementNode[] = [root];
  const tokenRegex = /<\/?([A-Za-z][\w-]*)([^>]*?)\/?>|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(html)) !== null) {
    const full = match[0];
    const tag = match[1];
    const rawAttrs = match[2] ?? '';
    const textChunk = match[3];
    const current = stack[stack.length - 1] ?? root;

    if (textChunk !== undefined) {
      const cleaned = textChunk.replace(/\s+/g, ' ');
      if (cleaned.trim()) {
        current.text += (current.text ? ' ' : '') + cleaned.trim();
      }
      continue;
    }

    if (!tag) continue;

    if (full.startsWith('</')) {
      if (stack.length > 1) stack.pop();
      continue;
    }

    const isSelfClosing = full.endsWith('/>') || ['input', 'img', 'br', 'hr'].includes(tag.toLowerCase());
    const attrs: Record<string, string> = {};
    const eventHandlers: Record<string, string> = {};
    const attrRegex = /([:@]?[A-Za-z_][\w.:-]*)(?:=["']([^"']*)["'])?/g;
    let attrMatch: RegExpExecArray | null;

    while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
      const attrName = attrMatch[1];
      const attrVal = attrMatch[2] ?? '';
      if (!attrName) continue;
      if (attrName.startsWith('@')) {
        eventHandlers[attrName.slice(1)] = attrVal;
      } else if (attrName.startsWith('v-on:')) {
        eventHandlers[attrName.slice(5)] = attrVal;
      } else {
        attrs[attrName] = attrVal;
      }
    }

    const isCustomComponent = /^[A-Z]/.test(tag) || tag.includes('-');
    const resolvedTag = shallow && isCustomComponent ? `${tag.toLowerCase()}-stub` : tag;

    const node: VirtualElementNode = {
      tag: resolvedTag,
      attrs,
      classes: (attrs['class'] ?? '').split(/\s+/).filter(Boolean),
      text: '',
      children: [],
      value: attrs['value'] ?? '',
      eventHandlers,
    };

    current.children.push(node);
    if (!isSelfClosing) {
      stack.push(node);
    }
  }

  return root.children.length === 1 ? root.children[0]! : root;
}

function renderNodeHtml(node: VirtualElementNode): string {
  const attrStr = Object.entries(node.attrs)
    .map(([k, v]) => (v === '' ? k : `${k}="${v}"`))
    .join(' ');
  const open = attrStr ? `<${node.tag} ${attrStr}>` : `<${node.tag}>`;
  const inner = [node.text, ...node.children.map(renderNodeHtml)].filter(Boolean).join('');
  return `${open}${inner}</${node.tag}>`;
}

function collectNodeText(node: VirtualElementNode): string {
  return [node.text, ...node.children.map(collectNodeText)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

function matchesSelector(node: VirtualElementNode, selector: string): boolean {
  const trimmed = selector.trim();
  if (trimmed.startsWith('.')) {
    return node.classes.includes(trimmed.slice(1));
  }
  if (trimmed.startsWith('#')) {
    return node.attrs['id'] === trimmed.slice(1);
  }
  const attrEq = /^\[([^=\]]+)=["']?([^"'\]]+)["']?\]$/.exec(trimmed);
  if (attrEq && attrEq[1] && attrEq[2] !== undefined) {
    return node.attrs[attrEq[1]] === attrEq[2];
  }
  const attrOnly = /^\[([^\]]+)\]$/.exec(trimmed);
  if (attrOnly && attrOnly[1]) {
    return attrOnly[1] in node.attrs;
  }
  return node.tag.toLowerCase() === trimmed.toLowerCase();
}

function findNodes(node: VirtualElementNode, selector: string, out: VirtualElementNode[] = []): VirtualElementNode[] {
  if (matchesSelector(node, selector)) {
    out.push(node);
  }
  for (const child of node.children) {
    findNodes(child, selector, out);
  }
  return out;
}

export function createVueTestUtilsShim() {
  async function flushPromises(): Promise<void> {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  function mountInternal(
    componentInput: VueComponentLike | string,
    options: MountOptions = {},
    shallow = false
  ): VueWrapper {
    const component = typeof componentInput === 'string' ? parseSfcString(componentInput) : componentInput;
    let mounted = true;
    const propsState: Record<string, unknown> = { ...(options.props ?? {}) };
    const emittedEvents: Record<string, unknown[][]> = {};
    const slots: Record<string, () => string> = {};

    for (const [slotName, slotVal] of Object.entries(options.slots ?? {})) {
      slots[slotName] = typeof slotVal === 'function' ? slotVal : () => slotVal;
    }

    const emit = (event: string, ...args: unknown[]) => {
      const list = (emittedEvents[event] ??= []);
      list.push(args);
    };

    const dataState = component.data ? component.data() : {};
    const setupState = component.setup ? (component.setup(propsState, { emit, slots }) ?? {}) : {};
    const vm: Record<string, unknown> = {
      ...propsState,
      ...dataState,
      ...setupState,
      ...(component.methods ?? {}),
      $emit: emit,
      ...(options.global?.mocks ?? {}),
    };

    const buildTree = (): VirtualElementNode => {
      let tpl = component.template ?? '<div></div>';
      if (slots['default']) {
        tpl = tpl.replace(/<slot\s*\/?>(\s*<\/slot>)?/g, slots['default']());
      }
      const interpolated = interpolateTemplate(tpl, { ...propsState, ...vm });
      return parseSimpleHtmlTree(interpolated, shallow);
    };

    let tree = buildTree();

    const createMissingWrapper = (): VueElementWrapper => ({
      exists: () => false,
      html: () => '',
      text: () => '',
      attributes: () => undefined,
      classes: () => [],
      trigger: async () => {
        throw new Error('Cannot trigger event on non-existent element');
      },
      setValue: async () => {
        throw new Error('Cannot set value on non-existent element');
      },
      find: () => createMissingWrapper(),
      findAll: () => [],
    });

    const wrapNode = (getNode: () => VirtualElementNode | undefined): VueElementWrapper => ({
      exists: () => mounted && getNode() !== undefined,
      html: () => {
        const n = getNode();
        return n ? renderNodeHtml(n) : '';
      },
      text: () => {
        const n = getNode();
        return n ? collectNodeText(n) : '';
      },
      attributes: (name?: string) => {
        const n = getNode();
        if (!n) return undefined;
        return name ? n.attrs[name] : { ...n.attrs };
      },
      classes: () => {
        const n = getNode();
        return n ? [...n.classes] : [];
      },
      trigger: async (event: string, payload?: unknown) => {
        const n = getNode();
        if (!n) throw new Error(`Element not found for trigger('${event}')`);
        const handlerExpr = n.eventHandlers[event];
        if (handlerExpr) {
          const fnName = handlerExpr.replace(/\(.*\)$/, '').trim();
          const fn = vm[fnName];
          if (typeof fn === 'function') {
            await (fn as (arg?: unknown) => unknown).call(vm, payload);
          } else {
            const emitMatch = /\$emit\(\s*['"]([^'"]+)['"](?:\s*,\s*([^)]+))?\)/.exec(handlerExpr);
            if (emitMatch && emitMatch[1]) {
              emit(emitMatch[1], payload ?? emitMatch[2]);
            }
          }
          tree = buildTree();
        }
        await flushPromises();
      },
      setValue: async (value: string) => {
        const n = getNode();
        if (!n) throw new Error('Element not found for setValue');
        n.value = value;
        n.attrs['value'] = value;
        const modelKey = n.attrs['v-model'];
        if (modelKey && modelKey in vm) {
          const existing = vm[modelKey];
          if (existing && typeof existing === 'object' && 'value' in (existing as Record<string, unknown>)) {
            (existing as { value: unknown }).value = value;
          } else {
            vm[modelKey] = value;
          }
        }
        await wrapNode(getNode).trigger('input', { target: { value } });
        tree = buildTree();
      },
      find: (selector: string) => {
        const n = getNode();
        if (!n) return createMissingWrapper();
        const found = findNodes(n, selector);
        if (found.length === 0) return createMissingWrapper();
        return wrapNode(() => findNodes(tree, selector)[0]);
      },
      findAll: (selector: string) => {
        const n = getNode();
        if (!n) return [];
        const found = findNodes(n, selector);
        return found.map((_item, idx) => wrapNode(() => findNodes(tree, selector)[idx]));
      },
    });

    const rootWrapper = wrapNode(() => (mounted ? tree : undefined));

    return {
      ...rootWrapper,
      vm,
      props: (key?: string) => (key ? propsState[key] : { ...propsState }),
      emitted: (event?: string) => {
        if (event) return emittedEvents[event];
        return { ...emittedEvents };
      },
      setProps: async (nextProps: Record<string, unknown>) => {
        Object.assign(propsState, nextProps);
        Object.assign(vm, nextProps);
        tree = buildTree();
        await flushPromises();
      },
      unmount: () => {
        mounted = false;
      },
    };
  }

  return {
    mount: (component: VueComponentLike | string, options?: MountOptions) =>
      mountInternal(component, options, false),
    shallowMount: (component: VueComponentLike | string, options?: MountOptions) =>
      mountInternal(component, options, true),
    flushPromises,
  };
}

// ---------------------------------------------------------------------------
// F107 — @testing-library/vue Shim (render, screen, fireEvent)
// ---------------------------------------------------------------------------

export interface TestingLibraryRenderResult {
  container: VueWrapper;
  html: () => string;
  unmount: () => void;
  emitted: VueWrapper['emitted'];
  getByText: (matcher: string | RegExp) => VueElementWrapper;
  queryByText: (matcher: string | RegExp) => VueElementWrapper | null;
  getAllByText: (matcher: string | RegExp) => VueElementWrapper[];
  getByTestId: (testId: string) => VueElementWrapper;
  queryByTestId: (testId: string) => VueElementWrapper | null;
  getByRole: (role: string) => VueElementWrapper;
  queryByRole: (role: string) => VueElementWrapper | null;
  getByPlaceholderText: (placeholder: string) => VueElementWrapper;
  queryByPlaceholderText: (placeholder: string) => VueElementWrapper | null;
}

const IMPLICIT_ROLES: Record<string, string> = {
  button: 'button',
  a: 'link',
  input: 'textbox',
  textarea: 'textbox',
  ul: 'list',
  ol: 'list',
  li: 'listitem',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  nav: 'navigation',
  main: 'main',
};

export function createTestingLibraryShim() {
  const vtu = createVueTestUtilsShim();
  let activeWrappers: VueWrapper[] = [];

  function matchText(text: string, matcher: string | RegExp): boolean {
    if (matcher instanceof RegExp) return matcher.test(text);
    return text.toLowerCase().includes(matcher.toLowerCase());
  }

  function makeQueries(getWrappers: () => VueWrapper[]) {
    const collectAll = (): VueElementWrapper[] => {
      const results: VueElementWrapper[] = [];
      for (const w of getWrappers()) {
        if (!w.exists()) continue;
        results.push(w);
        for (const tag of ['div', 'span', 'p', 'button', 'a', 'input', 'label', 'h1', 'h2', 'h3', 'li', 'ul', 'form', 'section']) {
          results.push(...w.findAll(tag));
        }
      }
      return results;
    };

    const queryAllByText = (matcher: string | RegExp): VueElementWrapper[] => {
      const seen = new Set<string>();
      const out: VueElementWrapper[] = [];
      for (const el of collectAll()) {
        const html = el.html();
        if (!seen.has(html) && matchText(el.text(), matcher)) {
          seen.add(html);
          out.push(el);
        }
      }
      return out;
    };

    const queryByText = (matcher: string | RegExp): VueElementWrapper | null =>
      queryAllByText(matcher)[0] ?? null;

    const getByText = (matcher: string | RegExp): VueElementWrapper => {
      const el = queryByText(matcher);
      if (!el) throw new Error(`Unable to find an element with the text: ${String(matcher)}`);
      return el;
    };

    const getAllByText = (matcher: string | RegExp): VueElementWrapper[] => {
      const list = queryAllByText(matcher);
      if (list.length === 0) throw new Error(`Unable to find elements with the text: ${String(matcher)}`);
      return list;
    };

    const queryByTestId = (testId: string): VueElementWrapper | null => {
      for (const w of getWrappers()) {
        const found = w.find(`[data-testid="${testId}"]`);
        if (found.exists()) return found;
      }
      return null;
    };

    const getByTestId = (testId: string): VueElementWrapper => {
      const el = queryByTestId(testId);
      if (!el) throw new Error(`Unable to find an element by [data-testid="${testId}"]`);
      return el;
    };

    const queryByRole = (role: string): VueElementWrapper | null => {
      for (const w of getWrappers()) {
        const explicit = w.find(`[role="${role}"]`);
        if (explicit.exists()) return explicit;
        for (const [tag, implicitRole] of Object.entries(IMPLICIT_ROLES)) {
          if (implicitRole === role) {
            const found = w.find(tag);
            if (found.exists()) return found;
          }
        }
      }
      return null;
    };

    const getByRole = (role: string): VueElementWrapper => {
      const el = queryByRole(role);
      if (!el) throw new Error(`Unable to find an accessible element with the role "${role}"`);
      return el;
    };

    const queryByPlaceholderText = (placeholder: string): VueElementWrapper | null => {
      for (const w of getWrappers()) {
        const found = w.find(`[placeholder="${placeholder}"]`);
        if (found.exists()) return found;
      }
      return null;
    };

    const getByPlaceholderText = (placeholder: string): VueElementWrapper => {
      const el = queryByPlaceholderText(placeholder);
      if (!el) throw new Error(`Unable to find an element with the placeholder text: ${placeholder}`);
      return el;
    };

    return {
      getByText,
      queryByText,
      getAllByText,
      getByTestId,
      queryByTestId,
      getByRole,
      queryByRole,
      getByPlaceholderText,
      queryByPlaceholderText,
    };
  }

  const screen = makeQueries(() => activeWrappers);

  const fireEvent = {
    click: (el: VueElementWrapper, payload?: unknown) => el.trigger('click', payload),
    input: (el: VueElementWrapper, value: string) => el.setValue(value),
    change: (el: VueElementWrapper, payload?: unknown) => el.trigger('change', payload),
    submit: (el: VueElementWrapper, payload?: unknown) => el.trigger('submit', payload),
    keyDown: (el: VueElementWrapper, payload?: unknown) => el.trigger('keydown', payload),
    keyUp: (el: VueElementWrapper, payload?: unknown) => el.trigger('keyup', payload),
  };

  function render(component: VueComponentLike | string, options?: MountOptions): TestingLibraryRenderResult {
    const wrapper = vtu.mount(component, options);
    activeWrappers.push(wrapper);
    const queries = makeQueries(() => [wrapper]);
    return {
      container: wrapper,
      html: () => wrapper.html(),
      unmount: () => {
        wrapper.unmount();
        activeWrappers = activeWrappers.filter((w) => w !== wrapper);
      },
      emitted: wrapper.emitted,
      ...queries,
    };
  }

  function cleanup(): void {
    for (const w of activeWrappers) {
      w.unmount();
    }
    activeWrappers = [];
  }

  return { render, screen, fireEvent, cleanup };
}

// ---------------------------------------------------------------------------
// F104 — Gutter Parser for Inline "Run Test" / "Debug Test" Buttons
// ---------------------------------------------------------------------------

export interface TestLocation {
  kind: 'describe' | 'it' | 'test';
  name: string;
  line: number;
  column: number;
  modifiers: string[];
  suitePath: string[];
  fullName: string;
}

export function extractTestLocations(content: string): TestLocation[] {
  const lines = content.split('\n');
  const locations: TestLocation[] = [];
  const suiteStack: Array<{ name: string; braceDepth: number }> = [];
  let braceDepth = 0;

  const declRegex =
    /\b(describe|it|test)((?:\.(?:skip|only|todo|concurrent|sequential|each))*)\s*\(\s*(['"`])((?:\\.|(?!\3).)*)\3/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed.startsWith('//') && !trimmed.startsWith('*')) {
      const match = declRegex.exec(line);
      if (match && match[1] && match[4] !== undefined) {
        const kind = match[1] as 'describe' | 'it' | 'test';
        const rawMods = match[2] ?? '';
        const modifiers = rawMods.split('.').filter(Boolean);
        const name = match[4];
        const column = match.index + 1;
        const suitePath = suiteStack.map((s) => s.name);
        const fullName = suitePath.length > 0 ? `${suitePath.join(' > ')} > ${name}` : name;

        locations.push({
          kind,
          name,
          line: i + 1,
          column,
          modifiers,
          suitePath,
          fullName,
        });

        if (kind === 'describe') {
          suiteStack.push({ name, braceDepth: braceDepth + 1 });
        }
      }
    }

    // Track brace depth roughly to pop describe scopes
    for (const ch of line) {
      if (ch === '{') braceDepth++;
      else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        while (suiteStack.length > 0 && braceDepth < suiteStack[suiteStack.length - 1]!.braceDepth) {
          suiteStack.pop();
        }
      }
    }
  }

  return locations;
}

// ---------------------------------------------------------------------------
// F101 & F103 — Vitest Browser Mode Runner + Headless Node Fallback + Single Test
// ---------------------------------------------------------------------------

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function resolveRelativeImport(fromFile: string, specifier: string, projectFiles: ProjectFiles): string | null {
  if (!specifier.startsWith('.') && !specifier.startsWith('@/')) return null;

  const normalizedFrom = normalizePath(fromFile);
  let target: string;

  if (specifier.startsWith('@/')) {
    target = `src/${specifier.slice(2)}`;
  } else {
    const baseParts = normalizedFrom.split('/').slice(0, -1);
    const specParts = specifier.split('/');
    for (const part of specParts) {
      if (part === '.' || part === '') continue;
      if (part === '..') baseParts.pop();
      else baseParts.push(part);
    }
    target = baseParts.join('/');
  }

  const candidates = [
    target,
    `${target}.ts`,
    `${target}.tsx`,
    `${target}.js`,
    `${target}.mjs`,
    `${target}.vue`,
    `${target}/index.ts`,
    `${target}/index.js`,
  ];

  const fileIndex = new Map<string, string>();
  for (const key of Object.keys(projectFiles)) {
    fileIndex.set(normalizePath(key), key);
  }

  for (const cand of candidates) {
    const found = fileIndex.get(normalizePath(cand));
    if (found) return found;
  }
  return null;
}

function stripTypeScriptSyntax(code: string): string {
  return code
    // Remove `import type ...`
    .replace(/^\s*import\s+type\s+[^;]+;?\s*$/gm, '')
    // Remove `export type ...` and `interface ... { ... }`
    .replace(/^\s*(?:export\s+)?interface\s+\w+(?:<[^>]+>)?\s*\{[\s\S]*?\}\s*$/gm, '')
    .replace(/^\s*(?:export\s+)?type\s+\w+(?:<[^>]+>)?\s*=\s*[^;]+;?\s*$/gm, '')
    // Remove return type annotations on functions/arrows: `): Type {` or `): Type =>`
    .replace(/\)\s*:\s*[A-Za-z_$][\w$<>,\s|[\]]*(?=\s*(?:\{|=>))/g, ')')
    // Remove parameter type annotations: `(a: number, b: string)`
    .replace(/(\(|,\s*)([A-Za-z_$][\w$]*)\??\s*:\s*[A-Za-z_$][\w$<>,\s|[\]]*(?=[,)=])/g, '$1$2')
    // Remove variable type annotations: `const x: number =`
    .replace(/\b(const|let|var)\s+([A-Za-z_$][\w$]*)\s*:\s*[A-Za-z_$][\w$<>,\s|[\]]+\s*=/g, '$1 $2 =')
    // Remove `as SomeType`
    .replace(/\s+as\s+[A-Za-z_$][\w$<>,[\]| ]+/g, '');
}

function transpileModuleToCommonJs(code: string): string {
  let out = stripTypeScriptSyntax(code);

  // import * as ns from 'spec'
  out = out.replace(
    /^\s*import\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s+['"]([^'"]+)['"]\s*;?/gm,
    'var $1 = __require("$2");'
  );
  // import { a, b as c } from 'spec'
  out = out.replace(
    /^\s*import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]\s*;?/gm,
    (_m, names: string, spec: string) => {
      const mapped = names
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean)
        .map((n) => n.replace(/\s+as\s+/, ': '))
        .join(', ');
      return `var { ${mapped} } = __require("${spec}");`;
    }
  );
  // import def from 'spec'
  out = out.replace(
    /^\s*import\s+([A-Za-z_$][\w$]*)\s+from\s+['"]([^'"]+)['"]\s*;?/gm,
    'var $1 = (__require("$2").default ?? __require("$2"));'
  );
  // side-effect import 'spec'
  out = out.replace(/^\s*import\s+['"]([^'"]+)['"]\s*;?/gm, '__require("$1");');

  // export default
  out = out.replace(/^\s*export\s+default\s+/gm, '__exports.default = ');

  // export async function / export function / export class
  out = out.replace(
    /^\s*export\s+(async\s+)?function\s+([A-Za-z_$][\w$]*)/gm,
    '__exports.$2 = $1function $2'
  );
  out = out.replace(
    /^\s*export\s+class\s+([A-Za-z_$][\w$]*)/gm,
    '__exports.$1 = class $1'
  );
  // export const/let/var
  out = out.replace(
    /^\s*export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm,
    'const $1 = __exports.$1 ='
  );
  // export { a, b }
  out = out.replace(/^\s*export\s+\{([^}]+)\}\s*;?/gm, (_m, names: string) => {
    return names
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean)
      .map((n) => {
        const [local, exported] = n.split(/\s+as\s+/);
        return `__exports.${(exported ?? local ?? '').trim()} = ${(local ?? '').trim()};`;
      })
      .join(' ');
  });

  return out;
}

class AssertionError extends Error {
  readonly diff?: AssertionDiff;
  constructor(message: string, diff?: AssertionDiff) {
    super(message);
    this.name = 'AssertionError';
    this.diff = diff;
  }
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof RegExp && b instanceof RegExp) return a.toString() === b.toString();
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => deepEqual(item, b[i]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const keysA = Object.keys(a as Record<string, unknown>);
    const keysB = Object.keys(b as Record<string, unknown>);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(
      (k) =>
        Object.prototype.hasOwnProperty.call(b, k) &&
        deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
    );
  }
  return false;
}

function createExpect(
  currentFile: string,
  getCurrentTestName: () => string,
  snapshotManager?: SnapshotTestManager,
  updateSnapshots?: boolean
) {
  function buildMatchers(received: unknown, negated: boolean) {
    const assert = (condition: boolean, message: string, expected?: unknown) => {
      const ok = negated ? !condition : condition;
      if (!ok) {
        const diff = expected !== undefined ? computeAssertionDiff(expected, received) : undefined;
        throw new AssertionError(negated ? `Expected NOT: ${message}` : message, diff);
      }
    };

    const matchers = {
      toBe(expected: unknown) {
        assert(Object.is(received, expected), `Expected ${stableFormatValue(received)} to be ${stableFormatValue(expected)}`, expected);
      },
      toEqual(expected: unknown) {
        assert(deepEqual(received, expected), `Expected values to be deeply equal`, expected);
      },
      toStrictEqual(expected: unknown) {
        assert(deepEqual(received, expected), `Expected values to be strictly equal`, expected);
      },
      toBeTruthy() {
        assert(Boolean(received), `Expected ${stableFormatValue(received)} to be truthy`, true);
      },
      toBeFalsy() {
        assert(!received, `Expected ${stableFormatValue(received)} to be falsy`, false);
      },
      toBeDefined() {
        assert(received !== undefined, `Expected value to be defined`);
      },
      toBeUndefined() {
        assert(received === undefined, `Expected ${stableFormatValue(received)} to be undefined`, undefined);
      },
      toBeNull() {
        assert(received === null, `Expected ${stableFormatValue(received)} to be null`, null);
      },
      toContain(item: unknown) {
        const contains =
          typeof received === 'string'
            ? received.includes(String(item))
            : Array.isArray(received)
              ? received.includes(item)
              : false;
        assert(contains, `Expected ${stableFormatValue(received)} to contain ${stableFormatValue(item)}`);
      },
      toHaveLength(length: number) {
        const actual = (received as { length?: number } | null)?.length;
        assert(actual === length, `Expected length ${length}, received ${actual}`, length);
      },
      toBeGreaterThan(n: number) {
        assert(typeof received === 'number' && received > n, `Expected ${received} > ${n}`);
      },
      toBeLessThan(n: number) {
        assert(typeof received === 'number' && received < n, `Expected ${received} < ${n}`);
      },
      toMatch(pattern: string | RegExp) {
        const str = String(received);
        const matched = pattern instanceof RegExp ? pattern.test(str) : str.includes(pattern);
        assert(matched, `Expected "${str}" to match ${String(pattern)}`);
      },
      toThrow(expectedMessage?: string | RegExp) {
        let threw = false;
        let errMsg = '';
        if (typeof received === 'function') {
          try {
            (received as () => unknown)();
          } catch (err) {
            threw = true;
            errMsg = err instanceof Error ? err.message : String(err);
          }
        }
        if (expectedMessage !== undefined && threw) {
          const matches =
            expectedMessage instanceof RegExp
              ? expectedMessage.test(errMsg)
              : errMsg.includes(expectedMessage);
          assert(matches, `Expected error "${errMsg}" to match ${String(expectedMessage)}`);
        } else {
          assert(threw, `Expected function to throw`);
        }
      },
      toHaveBeenCalled() {
        const calls = (received as { mock?: { calls: unknown[][] } })?.mock?.calls ?? [];
        assert(calls.length > 0, `Expected mock function to have been called`);
      },
      toHaveBeenCalledTimes(times: number) {
        const calls = (received as { mock?: { calls: unknown[][] } })?.mock?.calls ?? [];
        assert(calls.length === times, `Expected mock to be called ${times} times, got ${calls.length}`, times);
      },
      toHaveBeenCalledWith(...args: unknown[]) {
        const calls = (received as { mock?: { calls: unknown[][] } })?.mock?.calls ?? [];
        const matched = calls.some((c) => deepEqual(c, args));
        assert(matched, `Expected mock to have been called with ${stableFormatValue(args)}`, args);
      },
      toMatchSnapshot(hint?: string) {
        if (!snapshotManager) {
          throw new AssertionError('Snapshot manager not configured');
        }
        const snapName = hint ? `${getCurrentTestName()} ${hint}` : getCurrentTestName();
        const res = snapshotManager.matchSnapshot(currentFile, snapName, received, { updateSnapshots });
        if (!res.pass) {
          throw new AssertionError(`Snapshot "${snapName}" did not match`, res.diff);
        }
      },
      get not() {
        return buildMatchers(received, !negated);
      },
    };

    return matchers;
  }

  return (received: unknown) => buildMatchers(received, false);
}

function createViShim() {
  return {
    fn(impl?: (...args: unknown[]) => unknown) {
      const calls: unknown[][] = [];
      const mockFn = (...args: unknown[]) => {
        calls.push(args);
        return impl ? impl(...args) : undefined;
      };
      mockFn.mock = { calls };
      mockFn.mockClear = () => {
        calls.length = 0;
      };
      mockFn.mockImplementation = (nextImpl: (...args: unknown[]) => unknown) => {
        impl = nextImpl;
        return mockFn;
      };
      mockFn.mockReturnValue = (val: unknown) => {
        impl = () => val;
        return mockFn;
      };
      return mockFn;
    },
  };
}

function matchesTestPattern(fullName: string, pattern?: string | RegExp): boolean {
  if (!pattern) return true;
  if (pattern instanceof RegExp) return pattern.test(fullName);
  return fullName.toLowerCase().includes(pattern.toLowerCase());
}

/**
 * Headless Node/Worker fallback test runner (F101) that executes real Vitest-syntax
 * test files with assertions, mocks, `@vue/test-utils`, `@testing-library/vue`,
 * snapshots, and optional line/branch coverage.
 */
export async function runTestsHeadless(
  testFiles: string[],
  projectFiles: ProjectFiles,
  config: TestRunnerConfig = {}
): Promise<ExtendedTestResult> {
  const startTime = Date.now();
  const suites: TestSuiteResult[] = [];
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  const coverageCollector = config.collectCoverage ? createCoverageCollector() : null;
  const instrumentedMap = new Map<string, InstrumentedFile>();

  if (coverageCollector) {
    for (const [filePath, code] of Object.entries(projectFiles)) {
      if (!testFiles.includes(filePath) && /\.(ts|tsx|js|mjs|vue)$/.test(filePath)) {
        instrumentedMap.set(filePath, instrumentCodeForCoverage(filePath, code));
      }
    }
  }

  const vtuShim = createVueTestUtilsShim();
  const testingLibraryShim = createTestingLibraryShim();

  const moduleCache = new Map<string, Record<string, unknown>>();

  const loadProjectModule = (
    fromFile: string,
    specifier: string,
    vitestApi: Record<string, unknown>
  ): Record<string, unknown> => {
    if (specifier === 'vitest') return vitestApi;
    if (specifier === '@vue/test-utils') return vtuShim as unknown as Record<string, unknown>;
    if (specifier === '@testing-library/vue') return testingLibraryShim as unknown as Record<string, unknown>;

    const resolved = resolveRelativeImport(fromFile, specifier, projectFiles);
    if (!resolved) {
      throw new Error(`Cannot resolve module "${specifier}" from "${fromFile}"`);
    }
    if (moduleCache.has(resolved)) {
      return moduleCache.get(resolved)!;
    }

    const rawSource = projectFiles[resolved] ?? '';
    const exportsObj: Record<string, unknown> = {};
    moduleCache.set(resolved, exportsObj);

    if (resolved.endsWith('.vue')) {
      exportsObj['default'] = parseSfcString(rawSource);
      return exportsObj;
    }

    const instrumented = instrumentedMap.get(resolved);
    const codeToRun = instrumented ? instrumented.instrumentedCode : rawSource;
    const cjs = transpileModuleToCommonJs(codeToRun);

    const fn = new Function(
      '__require',
      '__exports',
      '__PRISMVUE_COV__',
      cjs
    ) as (
      req: (s: string) => Record<string, unknown>,
      exp: Record<string, unknown>,
      cov: typeof coverageCollector
    ) => void;

    fn((s) => loadProjectModule(resolved, s, vitestApi), exportsObj, coverageCollector);
    return exportsObj;
  };

  for (const testFile of testFiles) {
    const content = projectFiles[testFile];
    if (!content) continue;

    interface RegisteredTest {
      suiteName: string;
      name: string;
      fn?: () => unknown | Promise<unknown>;
      skip: boolean;
      only: boolean;
      beforeEachFns: Array<() => unknown | Promise<unknown>>;
      afterEachFns: Array<() => unknown | Promise<unknown>>;
    }

    const registered: RegisteredTest[] = [];
    const suiteStack: Array<{
      name: string;
      skip: boolean;
      only: boolean;
      beforeEachFns: Array<() => unknown | Promise<unknown>>;
      afterEachFns: Array<() => unknown | Promise<unknown>>;
    }> = [{ name: testFile, skip: false, only: false, beforeEachFns: [], afterEachFns: [] }];

    const getCurrentSuite = () => suiteStack[suiteStack.length - 1]!;
    let currentRunningTestName = '';

    const describeImpl = (
      name: string,
      fn: () => void,
      opts: { skip?: boolean; only?: boolean } = {}
    ) => {
      const parent = getCurrentSuite();
      const fullSuiteName = parent.name === testFile ? name : `${parent.name} > ${name}`;
      suiteStack.push({
        name: fullSuiteName,
        skip: parent.skip || Boolean(opts.skip),
        only: parent.only || Boolean(opts.only),
        beforeEachFns: [...parent.beforeEachFns],
        afterEachFns: [...parent.afterEachFns],
      });
      try {
        fn();
      } finally {
        suiteStack.pop();
      }
    };

    const describe = Object.assign(
      (name: string, fn: () => void) => describeImpl(name, fn),
      {
        skip: (name: string, fn: () => void) => describeImpl(name, fn, { skip: true }),
        only: (name: string, fn: () => void) => describeImpl(name, fn, { only: true }),
      }
    );

    const itImpl = (
      name: string,
      fn?: () => unknown | Promise<unknown>,
      opts: { skip?: boolean; only?: boolean } = {}
    ) => {
      const suite = getCurrentSuite();
      registered.push({
        suiteName: suite.name,
        name,
        fn,
        skip: suite.skip || Boolean(opts.skip) || !fn,
        only: suite.only || Boolean(opts.only),
        beforeEachFns: [...suite.beforeEachFns],
        afterEachFns: [...suite.afterEachFns],
      });
    };

    const it = Object.assign(
      (name: string, fn?: () => unknown | Promise<unknown>) => itImpl(name, fn),
      {
        skip: (name: string, fn?: () => unknown | Promise<unknown>) => itImpl(name, fn, { skip: true }),
        only: (name: string, fn?: () => unknown | Promise<unknown>) => itImpl(name, fn, { only: true }),
        todo: (name: string) => itImpl(name, undefined, { skip: true }),
      }
    );

    const beforeEach = (fn: () => unknown | Promise<unknown>) => {
      getCurrentSuite().beforeEachFns.push(fn);
    };
    const afterEach = (fn: () => unknown | Promise<unknown>) => {
      getCurrentSuite().afterEachFns.push(fn);
    };

    const expectFn = createExpect(
      testFile,
      () => currentRunningTestName,
      config.snapshotManager,
      config.updateSnapshots
    );
    const vi = createViShim();

    const vitestApi: Record<string, unknown> = {
      describe,
      it,
      test: it,
      expect: expectFn,
      beforeEach,
      afterEach,
      beforeAll: () => {},
      afterAll: () => {},
      vi,
    };

    try {
      const cjs = transpileModuleToCommonJs(content);
      const runnerFn = new Function(
        '__require',
        '__exports',
        'describe',
        'it',
        'test',
        'expect',
        'beforeEach',
        'afterEach',
        'vi',
        cjs
      ) as (
        req: (s: string) => Record<string, unknown>,
        exp: Record<string, unknown>,
        d: typeof describe,
        i: typeof it,
        t: typeof it,
        e: typeof expectFn,
        be: typeof beforeEach,
        ae: typeof afterEach,
        v: typeof vi
      ) => void;

      runnerFn(
        (spec) => loadProjectModule(testFile, spec, vitestApi),
        {},
        describe,
        it,
        it,
        expectFn,
        beforeEach,
        afterEach,
        vi
      );
    } catch (err) {
      failed++;
      suites.push({
        name: testFile,
        file: testFile,
        duration: 0,
        tests: [
          {
            name: 'Suite load error',
            status: 'fail',
            duration: 0,
            error: err instanceof Error ? err.message : String(err),
          },
        ],
      });
      continue;
    }

    const hasOnly = registered.some((t) => t.only);
    const suiteMap = new Map<string, TestSuiteResult>();

    for (const testCase of registered) {
      const fullName =
        testCase.suiteName === testFile ? testCase.name : `${testCase.suiteName} > ${testCase.name}`;

      if (!matchesTestPattern(fullName, config.testNamePattern)) {
        continue;
      }

      let suiteObj = suiteMap.get(testCase.suiteName);
      if (!suiteObj) {
        suiteObj = { name: testCase.suiteName, file: testFile, duration: 0, tests: [] };
        suiteMap.set(testCase.suiteName, suiteObj);
      }

      if (testCase.skip || (hasOnly && !testCase.only)) {
        skipped++;
        suiteObj.tests.push({ name: testCase.name, status: 'skip', duration: 0 });
        continue;
      }

      const tStart = Date.now();
      currentRunningTestName = fullName;
      try {
        for (const hook of testCase.beforeEachFns) {
          await hook();
        }
        await testCase.fn?.();
        for (const hook of testCase.afterEachFns) {
          await hook();
        }
        const dur = Date.now() - tStart;
        passed++;
        suiteObj.duration = (suiteObj.duration ?? 0) + dur;
        suiteObj.tests.push({ name: testCase.name, status: 'pass', duration: dur });
      } catch (err) {
        const dur = Date.now() - tStart;
        failed++;
        suiteObj.duration = (suiteObj.duration ?? 0) + dur;
        const assertionErr = err instanceof AssertionError ? err : undefined;
        suiteObj.tests.push({
          name: testCase.name,
          status: 'fail',
          duration: dur,
          error: err instanceof Error ? err.message : String(err),
          diff: assertionErr?.diff,
        });
      } finally {
        testingLibraryShim.cleanup();
      }
    }

    suites.push(...suiteMap.values());
  }

  const duration = Date.now() - startTime;
  const coverageReport = coverageCollector
    ? computeCoverageReport([...instrumentedMap.values()], coverageCollector.getHits())
    : undefined;

  return {
    schemaVersion: SCHEMA_VERSION,
    passed,
    failed,
    skipped,
    total: passed + failed + skipped,
    duration,
    suites,
    coverage: coverageReport
      ? {
          linesPct: coverageReport.linesPct,
          branchesPct: coverageReport.branchesPct,
          functionsPct: coverageReport.functionsPct,
          statementsPct: coverageReport.statementsPct,
          files: coverageReport.files,
        }
      : undefined,
    coverageReport,
    snapshots: config.snapshotManager?.getSummary(),
  };
}

export async function prepareTestBundle(
  testFiles: string[],
  projectFiles: ProjectFiles
): Promise<string> {
  const imports: string[] = [];

  for (const testFile of testFiles) {
    const content = projectFiles[testFile];
    if (!content) continue;
    imports.push(`import ${JSON.stringify(testFile)};`);
  }

  return [
    `import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';`,
    ...imports,
    `if (typeof window !== 'undefined') { window.__VITEST_RESULTS__ = []; }`,
  ].join('\n');
}

export function createTestRunnerHTML(testCode: string): string {
  const safeCode = testCode.replace(/<\/script>/gi, '<\\/script>');
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>PrismVue Vitest Runner</title>
</head>
<body>
  <div id="app"></div>
  <script type="module">
    try {
      ${safeCode}
      parent.postMessage({ type: 'vitest-results', result: window.__VITEST_RESULTS__ ?? null }, '*');
    } catch (error) {
      parent.postMessage({ type: 'vitest-error', error: error?.message ?? String(error) }, '*');
    }
  </script>
</body>
</html>`;
}

interface MinimalIframeElement {
  style: { display: string };
  srcdoc: string;
  setAttribute: (name: string, value: string) => void;
  parentNode: { removeChild: (el: MinimalIframeElement) => void } | null;
  contentWindow: { postMessage: (msg: unknown, targetOrigin: string) => void } | null;
}

interface MinimalBrowserDocument {
  createElement: (tag: 'iframe') => MinimalIframeElement;
  body: { appendChild: (el: MinimalIframeElement) => void };
}

interface MinimalBrowserWindow {
  addEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
  removeEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
}

/**
 * Runs tests in an isolated browser iframe when DOM is available, automatically
 * falling back to the headless runner in Node/WebWorker environments (F101).
 */
export async function runTestsInBrowser(
  testFiles: string[],
  projectFiles: ProjectFiles,
  config: TestRunnerConfig = {}
): Promise<ExtendedTestResult> {
  const doc = (globalThis as unknown as { document?: MinimalBrowserDocument }).document;
  const win = (globalThis as unknown as { window?: MinimalBrowserWindow }).window;

  if (config.headless || !doc || !win) {
    return runTestsHeadless(testFiles, projectFiles, config);
  }

  const iframe = doc.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.style.display = 'none';
  doc.body.appendChild(iframe);

  const testCode = await prepareTestBundle(testFiles, projectFiles);
  iframe.srcdoc = createTestRunnerHTML(testCode);

  const timeoutMs = config.timeoutMs ?? 30000;

  return new Promise<ExtendedTestResult>((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Test execution timeout'));
    }, timeoutMs);

    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'vitest-results') {
        clearTimeout(timeout);
        cleanup();
        resolve(event.data.result as ExtendedTestResult);
      } else if (event.data?.type === 'vitest-error') {
        clearTimeout(timeout);
        cleanup();
        reject(new Error(String(event.data.error)));
      }
    };

    win.addEventListener('message', handleMessage);

    function cleanup() {
      win?.removeEventListener('message', handleMessage);
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }

    iframe.contentWindow?.postMessage(
      {
        type: 'run-tests',
        code: testCode,
        config,
      },
      '*'
    );
  });
}

export interface SingleTestRunOptions {
  testFile: string;
  projectFiles: ProjectFiles;
  testName?: string | RegExp;
  config?: TestRunnerConfig;
}

/**
 * Executes a single test file or a specific `it()`/`test()` case by name/pattern (F103).
 */
export async function runSingleTest(options: SingleTestRunOptions): Promise<ExtendedTestResult> {
  const { testFile, projectFiles, testName, config = {} } = options;
  return runTestsInBrowser([testFile], projectFiles, {
    ...config,
    testNamePattern: testName,
  });
}

// ---------------------------------------------------------------------------
// F102 — Automatic Watch Mode Controller (Affected Test Detection)
// ---------------------------------------------------------------------------

function extractImportSpecifiers(code: string): string[] {
  const specifiers: string[] = [];
  const regex =
    /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(code)) !== null) {
    const spec = match[1] ?? match[2] ?? match[3];
    if (spec) specifiers.push(spec);
  }
  return specifiers;
}

function isTestFilePath(path: string): boolean {
  return /\.(test|spec)\.(ts|tsx|js|jsx|mts|mjs)$/.test(path);
}

export interface WatchRunEvent {
  changedFiles: string[];
  affectedTestFiles: string[];
  result: ExtendedTestResult;
}

export class TestWatchController {
  private projectFiles: ProjectFiles;
  private reverseDeps = new Map<string, Set<string>>();
  private active = false;
  private readonly listeners = new Set<(event: WatchRunEvent) => void>();
  private readonly runnerConfig: TestRunnerConfig;

  constructor(projectFiles: ProjectFiles, config: TestRunnerConfig = {}) {
    this.projectFiles = { ...projectFiles };
    this.runnerConfig = config;
    this.rebuildDependencyGraph();
  }

  start(): void {
    this.active = true;
  }

  stop(): void {
    this.active = false;
  }

  isActive(): boolean {
    return this.active;
  }

  subscribe(listener: (event: WatchRunEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  rebuildDependencyGraph(): void {
    this.reverseDeps.clear();
    for (const [filePath, content] of Object.entries(this.projectFiles)) {
      const specs = extractImportSpecifiers(content);
      for (const spec of specs) {
        const resolved = resolveRelativeImport(filePath, spec, this.projectFiles);
        if (resolved) {
          const dependents = this.reverseDeps.get(resolved) ?? new Set<string>();
          dependents.add(filePath);
          this.reverseDeps.set(resolved, dependents);
        }
      }
    }
  }

  getAffectedTestFiles(changedFiles: string[]): string[] {
    const visited = new Set<string>();
    const queue = [...changedFiles];
    const affectedTests = new Set<string>();

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;
      visited.add(current);

      if (isTestFilePath(current) && current in this.projectFiles) {
        affectedTests.add(current);
      }

      const dependents = this.reverseDeps.get(current);
      if (dependents) {
        for (const dep of dependents) {
          if (!visited.has(dep)) {
            queue.push(dep);
          }
        }
      }
    }

    return [...affectedTests].sort();
  }

  async onFileChange(filePath: string, newContent: string): Promise<WatchRunEvent | null> {
    this.projectFiles[filePath] = newContent;
    this.rebuildDependencyGraph();

    if (!this.active) return null;

    const affectedTestFiles = this.getAffectedTestFiles([filePath]);
    if (affectedTestFiles.length === 0) return null;

    const result = await runTestsInBrowser(affectedTestFiles, this.projectFiles, {
      ...this.runnerConfig,
      headless: this.runnerConfig.headless ?? true,
    });

    const event: WatchRunEvent = {
      changedFiles: [filePath],
      affectedTestFiles,
      result,
    };

    for (const listener of this.listeners) {
      listener(event);
    }

    return event;
  }
}

// ---------------------------------------------------------------------------
// F109 — Test Suite Filtering by Status & Text Search
// ---------------------------------------------------------------------------

export interface TestFilterOptions {
  status?: 'all' | 'pass' | 'fail' | 'skip';
  statuses?: Array<'pass' | 'fail' | 'skip'>;
  query?: string;
}

export function filterTestSuites(result: TestResult, filter: TestFilterOptions): TestResult {
  const allowedStatuses = new Set<'pass' | 'fail' | 'skip'>(
    filter.statuses && filter.statuses.length > 0
      ? filter.statuses
      : filter.status && filter.status !== 'all'
        ? [filter.status]
        : ['pass', 'fail', 'skip']
  );

  const query = filter.query?.trim().toLowerCase() ?? '';
  const filteredSuites: TestResult['suites'] = [];
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  for (const suite of result.suites) {
    const suiteMatchesQuery = query ? suite.name.toLowerCase().includes(query) : true;
    const tests = suite.tests.filter((test) => {
      if (!allowedStatuses.has(test.status)) return false;
      if (!query) return true;
      return (
        suiteMatchesQuery ||
        test.name.toLowerCase().includes(query) ||
        (test.error?.toLowerCase().includes(query) ?? false)
      );
    });

    if (tests.length > 0) {
      for (const t of tests) {
        if (t.status === 'pass') passed++;
        else if (t.status === 'fail') failed++;
        else skipped++;
      }
      filteredSuites.push({ ...suite, tests });
    }
  }

  return {
    ...result,
    passed,
    failed,
    skipped,
    total: passed + failed + skipped,
    suites: filteredSuites,
  };
}

// ---------------------------------------------------------------------------
// F110 — Test Run History Store (Per-Suite & Per-Case Durations)
// ---------------------------------------------------------------------------

export interface TestHistorySuiteRecord {
  name: string;
  duration: number;
  passed: number;
  failed: number;
  skipped: number;
  tests: Array<{ name: string; status: 'pass' | 'fail' | 'skip'; duration: number }>;
}

export interface TestHistoryEntry {
  runId: string;
  timestamp: number;
  duration: number;
  passed: number;
  failed: number;
  skipped: number;
  total: number;
  suites: TestHistorySuiteRecord[];
  label?: string;
}

export class TestHistoryStore {
  private readonly maxEntries: number;
  private readonly entries: TestHistoryEntry[] = [];
  private seq = 0;

  constructor(maxEntries = 100) {
    this.maxEntries = maxEntries;
  }

  recordRun(result: TestResult, meta: { label?: string; timestamp?: number } = {}): TestHistoryEntry {
    const suites: TestHistorySuiteRecord[] = result.suites.map((suite) => {
      let sPassed = 0;
      let sFailed = 0;
      let sSkipped = 0;
      let sDuration = 0;
      for (const t of suite.tests) {
        sDuration += t.duration;
        if (t.status === 'pass') sPassed++;
        else if (t.status === 'fail') sFailed++;
        else sSkipped++;
      }
      return {
        name: suite.name,
        duration: sDuration,
        passed: sPassed,
        failed: sFailed,
        skipped: sSkipped,
        tests: suite.tests.map((t) => ({ name: t.name, status: t.status, duration: t.duration })),
      };
    });

    const entry: TestHistoryEntry = {
      runId: `run-${++this.seq}-${Date.now()}`,
      timestamp: meta.timestamp ?? Date.now(),
      duration: result.duration,
      passed: result.passed,
      failed: result.failed,
      skipped: result.skipped,
      total: result.total,
      suites,
      label: meta.label,
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }

    return entry;
  }

  getHistory(limit?: number): TestHistoryEntry[] {
    if (limit !== undefined && limit > 0) {
      return this.entries.slice(-limit);
    }
    return [...this.entries];
  }

  getRun(runId: string): TestHistoryEntry | undefined {
    return this.entries.find((e) => e.runId === runId);
  }

  getSuiteTrend(suiteName: string): Array<{ runId: string; timestamp: number; duration: number; failed: number }> {
    const trend: Array<{ runId: string; timestamp: number; duration: number; failed: number }> = [];
    for (const entry of this.entries) {
      const suite = entry.suites.find((s) => s.name === suiteName);
      if (suite) {
        trend.push({
          runId: entry.runId,
          timestamp: entry.timestamp,
          duration: suite.duration,
          failed: suite.failed,
        });
      }
    }
    return trend;
  }

  getTestTrend(
    suiteName: string,
    testName: string
  ): Array<{ runId: string; timestamp: number; duration: number; status: 'pass' | 'fail' | 'skip' }> {
    const trend: Array<{ runId: string; timestamp: number; duration: number; status: 'pass' | 'fail' | 'skip' }> = [];
    for (const entry of this.entries) {
      const suite = entry.suites.find((s) => s.name === suiteName);
      const test = suite?.tests.find((t) => t.name === testName);
      if (test) {
        trend.push({
          runId: entry.runId,
          timestamp: entry.timestamp,
          duration: test.duration,
          status: test.status,
        });
      }
    }
    return trend;
  }

  getAverageDuration(suiteName?: string): number {
    if (suiteName) {
      const trend = this.getSuiteTrend(suiteName);
      if (trend.length === 0) return 0;
      return Number((trend.reduce((acc, item) => acc + item.duration, 0) / trend.length).toFixed(2));
    }
    if (this.entries.length === 0) return 0;
    return Number((this.entries.reduce((acc, e) => acc + e.duration, 0) / this.entries.length).toFixed(2));
  }

  clear(): void {
    this.entries.length = 0;
  }
}

// ---------------------------------------------------------------------------
// F125 — Test Report Export (JSON & JUnit XML)
// ---------------------------------------------------------------------------

export function exportTestReportJson(
  result: TestResult,
  meta: { projectName?: string; pretty?: boolean } = {}
): string {
  const payload = {
    schemaVersion: SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    projectName: meta.projectName ?? 'prismvue-project',
    summary: {
      passed: result.passed,
      failed: result.failed,
      skipped: result.skipped,
      total: result.total,
      duration: result.duration,
    },
    suites: result.suites,
    coverage: result.coverage,
    snapshots: result.snapshots,
  };
  return JSON.stringify(payload, null, meta.pretty === false ? 0 : 2);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportTestReportJUnit(
  result: TestResult,
  options: { name?: string } = {}
): string {
  const rootName = escapeXml(options.name ?? 'PrismVue Test Suite');
  const totalSec = (result.duration / 1000).toFixed(3);

  const suiteBlocks = result.suites.map((suite) => {
    const suiteTests = suite.tests.length;
    const suiteFailures = suite.tests.filter((t) => t.status === 'fail').length;
    const suiteSkipped = suite.tests.filter((t) => t.status === 'skip').length;
    const suiteDurationMs = suite.tests.reduce((sum, t) => sum + t.duration, 0);
    const suiteSec = (suiteDurationMs / 1000).toFixed(3);

    const caseLines = suite.tests.map((test) => {
      const testSec = (test.duration / 1000).toFixed(3);
      const attrs = `classname="${escapeXml(suite.name)}" name="${escapeXml(test.name)}" time="${testSec}"`;
      if (test.status === 'fail') {
        const msg = escapeXml(test.error ?? 'Assertion failed');
        return `    <testcase ${attrs}>\n      <failure message="${msg}">${msg}</failure>\n    </testcase>`;
      }
      if (test.status === 'skip') {
        return `    <testcase ${attrs}>\n      <skipped/>\n    </testcase>`;
      }
      return `    <testcase ${attrs}/>`;
    });

    return [
      `  <testsuite name="${escapeXml(suite.name)}" tests="${suiteTests}" failures="${suiteFailures}" skipped="${suiteSkipped}" time="${suiteSec}">`,
      ...caseLines,
      `  </testsuite>`,
    ].join('\n');
  });

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<testsuites name="${rootName}" tests="${result.total}" failures="${result.failed}" skipped="${result.skipped}" time="${totalSec}">`,
    ...suiteBlocks,
    `</testsuites>`,
  ].join('\n');
}
