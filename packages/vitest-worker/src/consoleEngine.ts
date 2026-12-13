// ---------------------------------------------------------------------------
// F116 — Object/Array Tree Serializer for Expandable Console Rendering
// ---------------------------------------------------------------------------

export type SerializedNodeType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'undefined'
  | 'null'
  | 'symbol'
  | 'bigint'
  | 'function'
  | 'array'
  | 'object'
  | 'map'
  | 'set'
  | 'date'
  | 'regexp'
  | 'error'
  | 'circular';

export interface SerializedConsoleChild {
  key: string;
  value: SerializedConsoleNode;
}

export interface SerializedConsoleNode {
  type: SerializedNodeType;
  preview: string;
  value?: string | number | boolean | null;
  className?: string;
  length?: number;
  expandable: boolean;
  circular?: boolean;
  truncated?: boolean;
  children?: SerializedConsoleChild[];
}

export interface SerializeOptions {
  maxDepth?: number;
  maxChildren?: number;
}

export function serializeConsoleValue(
  value: unknown,
  options: SerializeOptions = {}
): SerializedConsoleNode {
  const maxDepth = options.maxDepth ?? 4;
  const maxChildren = options.maxChildren ?? 100;

  function visit(val: unknown, depth: number, ancestors: Set<object>): SerializedConsoleNode {
    if (val === null) {
      return { type: 'null', preview: 'null', value: null, expandable: false };
    }
    if (val === undefined) {
      return { type: 'undefined', preview: 'undefined', expandable: false };
    }
    if (typeof val === 'string') {
      return { type: 'string', preview: JSON.stringify(val), value: val, expandable: false };
    }
    if (typeof val === 'number') {
      return { type: 'number', preview: String(val), value: val, expandable: false };
    }
    if (typeof val === 'boolean') {
      return { type: 'boolean', preview: String(val), value: val, expandable: false };
    }
    if (typeof val === 'bigint') {
      return { type: 'bigint', preview: `${val}n`, value: `${val}n`, expandable: false };
    }
    if (typeof val === 'symbol') {
      return { type: 'symbol', preview: val.toString(), value: val.toString(), expandable: false };
    }
    if (typeof val === 'function') {
      const name = val.name || 'anonymous';
      return { type: 'function', preview: `ƒ ${name}()`, className: 'Function', expandable: false };
    }

    if (typeof val === 'object') {
      if (ancestors.has(val)) {
        return { type: 'circular', preview: '[Circular]', expandable: false, circular: true };
      }

      if (val instanceof Date) {
        const iso = Number.isNaN(val.getTime()) ? 'Invalid Date' : val.toISOString();
        return { type: 'date', preview: `Date(${iso})`, value: iso, className: 'Date', expandable: false };
      }

      if (val instanceof RegExp) {
        return { type: 'regexp', preview: val.toString(), value: val.toString(), className: 'RegExp', expandable: false };
      }

      if (val instanceof Error) {
        return {
          type: 'error',
          preview: `${val.name}: ${val.message}`,
          className: val.name,
          expandable: Boolean(val.stack),
          children: val.stack
            ? [
                { key: 'name', value: { type: 'string', preview: JSON.stringify(val.name), value: val.name, expandable: false } },
                { key: 'message', value: { type: 'string', preview: JSON.stringify(val.message), value: val.message, expandable: false } },
                { key: 'stack', value: { type: 'string', preview: JSON.stringify(val.stack), value: val.stack, expandable: false } },
              ]
            : undefined,
        };
      }

      const nextAncestors = new Set(ancestors);
      nextAncestors.add(val);

      if (Array.isArray(val)) {
        const truncated = depth >= maxDepth || val.length > maxChildren;
        const children: SerializedConsoleChild[] =
          depth < maxDepth
            ? val.slice(0, maxChildren).map((item, index) => ({
                key: String(index),
                value: visit(item, depth + 1, nextAncestors),
              }))
            : [];
        const inlinePreview = val
          .slice(0, 5)
          .map((item) => (typeof item === 'object' && item !== null ? (Array.isArray(item) ? 'Array' : '{…}') : String(item)))
          .join(', ');
        return {
          type: 'array',
          preview: `Array(${val.length}) [${inlinePreview}${val.length > 5 ? ', …' : ''}]`,
          className: 'Array',
          length: val.length,
          expandable: val.length > 0,
          truncated: truncated && val.length > 0,
          children,
        };
      }

      if (val instanceof Map) {
        const entries = [...val.entries()];
        const children: SerializedConsoleChild[] =
          depth < maxDepth
            ? entries.slice(0, maxChildren).map(([k, v], idx) => ({
                key: `${idx}: ${String(k)}`,
                value: visit(v, depth + 1, nextAncestors),
              }))
            : [];
        return {
          type: 'map',
          preview: `Map(${val.size})`,
          className: 'Map',
          length: val.size,
          expandable: val.size > 0,
          truncated: depth >= maxDepth || val.size > maxChildren,
          children,
        };
      }

      if (val instanceof Set) {
        const items = [...val.values()];
        const children: SerializedConsoleChild[] =
          depth < maxDepth
            ? items.slice(0, maxChildren).map((item, idx) => ({
                key: String(idx),
                value: visit(item, depth + 1, nextAncestors),
              }))
            : [];
        return {
          type: 'set',
          preview: `Set(${val.size})`,
          className: 'Set',
          length: val.size,
          expandable: val.size > 0,
          truncated: depth >= maxDepth || val.size > maxChildren,
          children,
        };
      }

      const obj = val as Record<string, unknown>;
      const keys = Object.keys(obj);
      const className = val.constructor?.name && val.constructor.name !== 'Object' ? val.constructor.name : 'Object';
      const children: SerializedConsoleChild[] =
        depth < maxDepth
          ? keys.slice(0, maxChildren).map((k) => ({
              key: k,
              value: visit(obj[k], depth + 1, nextAncestors),
            }))
          : [];
      const keyPreview = keys.slice(0, 4).join(', ');
      return {
        type: 'object',
        preview: `${className === 'Object' ? '' : `${className} `}{${keyPreview}${keys.length > 4 ? ', …' : ''}}`,
        className,
        length: keys.length,
        expandable: keys.length > 0,
        truncated: depth >= maxDepth || keys.length > maxChildren,
        children,
      };
    }

    return { type: 'string', preview: String(val), value: String(val), expandable: false };
  }

  return visit(value, 0, new Set<object>());
}

// ---------------------------------------------------------------------------
// F117, F119, F120, F121 — Console Session Manager
// ---------------------------------------------------------------------------

export type ConsoleLevel = 'log' | 'info' | 'warn' | 'error' | 'debug';

export type ConsoleEntryKind = 'message' | 'table' | 'group' | 'groupCollapsed' | 'time';

export interface StyledSegment {
  text: string;
  style: string;
}

export interface ConsoleTableData {
  columns: string[];
  rows: Array<Record<string, SerializedConsoleNode>>;
}

export interface ConsoleEntry {
  id: string;
  level: ConsoleLevel;
  kind: ConsoleEntryKind;
  timestamp: number;
  lastTimestamp: number;
  groupDepth: number;
  repeatCount: number;
  text: string;
  args: SerializedConsoleNode[];
  styledSegments?: StyledSegment[];
  table?: ConsoleTableData;
  timerLabel?: string;
  elapsedMs?: number;
}

export interface ConsoleFilterOptions {
  levels?: ConsoleLevel[];
  query?: string;
  regex?: boolean | RegExp;
}

export interface ConsoleSessionOptions {
  preserveLog?: boolean;
  groupConsecutive?: boolean;
  maxEntries?: number;
  now?: () => number;
}

function parseCssFormatArgs(args: unknown[]): {
  styledSegments?: StyledSegment[];
  text: string;
  remainingArgs: unknown[];
} {
  if (args.length === 0) {
    return { text: '', remainingArgs: [] };
  }

  const first = args[0];
  if (typeof first === 'string' && first.includes('%c')) {
    const parts = first.split('%c');
    const segments: StyledSegment[] = [];
    let styleIdx = 1;

    if (parts[0]) {
      segments.push({ text: parts[0], style: '' });
    }

    for (let i = 1; i < parts.length; i++) {
      const style = typeof args[styleIdx] === 'string' ? (args[styleIdx] as string) : '';
      if (styleIdx < args.length) styleIdx++;
      segments.push({ text: parts[i] ?? '', style });
    }

    const remainingArgs = args.slice(styleIdx);
    const plainText = [
      segments.map((s) => s.text).join(''),
      ...remainingArgs.map((a) => (typeof a === 'string' ? a : serializeConsoleValue(a).preview)),
    ]
      .filter(Boolean)
      .join(' ');

    return {
      styledSegments: segments,
      text: plainText,
      remainingArgs,
    };
  }

  const text = args
    .map((a) => (typeof a === 'string' ? a : serializeConsoleValue(a).preview))
    .join(' ');
  return { text, remainingArgs: args };
}

function buildTableData(data: unknown, columns?: string[]): ConsoleTableData {
  const rows: Array<Record<string, SerializedConsoleNode>> = [];
  const columnSet = new Set<string>();

  if (Array.isArray(data)) {
    for (let i = 0; i < data.length; i++) {
      const item = data[i];
      const row: Record<string, SerializedConsoleNode> = {
        '(index)': serializeConsoleValue(i),
      };
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
          if (!columns || columns.includes(k)) {
            columnSet.add(k);
            row[k] = serializeConsoleValue(v);
          }
        }
      } else {
        columnSet.add('Values');
        row['Values'] = serializeConsoleValue(item);
      }
      rows.push(row);
    }
  } else if (data && typeof data === 'object') {
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      const row: Record<string, SerializedConsoleNode> = {
        '(index)': serializeConsoleValue(key),
      };
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          if (!columns || columns.includes(k)) {
            columnSet.add(k);
            row[k] = serializeConsoleValue(v);
          }
        }
      } else {
        columnSet.add('Values');
        row['Values'] = serializeConsoleValue(value);
      }
      rows.push(row);
    }
  }

  const resolvedColumns = ['(index)', ...(columns ?? [...columnSet])];
  return { columns: resolvedColumns, rows };
}

export function filterConsoleEntries(
  entries: ConsoleEntry[],
  filter: ConsoleFilterOptions
): ConsoleEntry[] {
  const levelSet = filter.levels && filter.levels.length > 0 ? new Set(filter.levels) : null;

  let regexObj: RegExp | null = null;
  let plainQuery = '';

  if (filter.regex instanceof RegExp) {
    regexObj = filter.regex;
  } else if (filter.regex === true && filter.query) {
    try {
      regexObj = new RegExp(filter.query, 'i');
    } catch {
      plainQuery = filter.query.toLowerCase();
    }
  } else if (filter.query) {
    plainQuery = filter.query.trim().toLowerCase();
  }

  return entries.filter((entry) => {
    if (levelSet && !levelSet.has(entry.level)) return false;
    if (regexObj) {
      return regexObj.test(entry.text);
    }
    if (plainQuery) {
      return entry.text.toLowerCase().includes(plainQuery);
    }
    return true;
  });
}

export class ConsoleSessionManager {
  private entries: ConsoleEntry[] = [];
  private groupDepth = 0;
  private preserveLog: boolean;
  private readonly groupConsecutive: boolean;
  private readonly maxEntries: number;
  private readonly nowFn: () => number;
  private readonly timers = new Map<string, number>();
  private seq = 0;

  constructor(options: ConsoleSessionOptions = {}) {
    this.preserveLog = options.preserveLog ?? false;
    this.groupConsecutive = options.groupConsecutive ?? true;
    this.maxEntries = options.maxEntries ?? 1000;
    this.nowFn = options.now ?? (() => Date.now());
  }

  isPreserveLogEnabled(): boolean {
    return this.preserveLog;
  }

  setPreserveLog(enabled: boolean): void {
    this.preserveLog = enabled;
  }

  private pushEntry(
    level: ConsoleLevel,
    kind: ConsoleEntryKind,
    rawArgs: unknown[],
    extra: Partial<Pick<ConsoleEntry, 'table' | 'timerLabel' | 'elapsedMs'>> = {}
  ): ConsoleEntry {
    const now = this.nowFn();
    const { styledSegments, text } = parseCssFormatArgs(rawArgs);
    const serializedArgs = rawArgs.map((arg) => serializeConsoleValue(arg));

    if (this.groupConsecutive && kind === 'message' && this.entries.length > 0) {
      const prev = this.entries[this.entries.length - 1]!;
      if (
        prev.kind === 'message' &&
        prev.level === level &&
        prev.groupDepth === this.groupDepth &&
        prev.text === text &&
        JSON.stringify(prev.styledSegments ?? null) === JSON.stringify(styledSegments ?? null)
      ) {
        prev.repeatCount += 1;
        prev.lastTimestamp = now;
        return prev;
      }
    }

    const entry: ConsoleEntry = {
      id: `log-${++this.seq}`,
      level,
      kind,
      timestamp: now,
      lastTimestamp: now,
      groupDepth: this.groupDepth,
      repeatCount: 1,
      text,
      args: serializedArgs,
      styledSegments,
      ...extra,
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }
    return entry;
  }

  log(...args: unknown[]): ConsoleEntry {
    return this.pushEntry('log', 'message', args);
  }

  info(...args: unknown[]): ConsoleEntry {
    return this.pushEntry('info', 'message', args);
  }

  warn(...args: unknown[]): ConsoleEntry {
    return this.pushEntry('warn', 'message', args);
  }

  error(...args: unknown[]): ConsoleEntry {
    return this.pushEntry('error', 'message', args);
  }

  debug(...args: unknown[]): ConsoleEntry {
    return this.pushEntry('debug', 'message', args);
  }

  table(data: unknown, columns?: string[]): ConsoleEntry {
    const table = buildTableData(data, columns);
    const entry = this.pushEntry('log', 'table', [data], { table });
    entry.text = `Table (${table.rows.length} rows, columns: ${table.columns.join(', ')})`;
    return entry;
  }

  group(label = 'console.group'): ConsoleEntry {
    const entry = this.pushEntry('log', 'group', [label]);
    this.groupDepth++;
    return entry;
  }

  groupCollapsed(label = 'console.group'): ConsoleEntry {
    const entry = this.pushEntry('log', 'groupCollapsed', [label]);
    this.groupDepth++;
    return entry;
  }

  groupEnd(): void {
    this.groupDepth = Math.max(0, this.groupDepth - 1);
  }

  time(label = 'default'): void {
    this.timers.set(label, this.nowFn());
  }

  timeEnd(label = 'default'): ConsoleEntry {
    const start = this.timers.get(label);
    if (start === undefined) {
      return this.warn(`Timer '${label}' does not exist`);
    }
    const elapsedMs = Math.max(0, this.nowFn() - start);
    this.timers.delete(label);
    return this.pushEntry('info', 'time', [`${label}: ${elapsedMs}ms`], {
      timerLabel: label,
      elapsedMs,
    });
  }

  onNavigation(): boolean {
    if (this.preserveLog) return false;
    this.clear(true);
    return true;
  }

  clear(force = true): void {
    if (!force && this.preserveLog) return;
    this.entries = [];
    this.groupDepth = 0;
  }

  getEntries(filter?: ConsoleFilterOptions): ConsoleEntry[] {
    if (!filter) return [...this.entries];
    return filterConsoleEntries(this.entries, filter);
  }

  exportLogs(format: 'text' | 'json' = 'text'): string {
    if (format === 'json') {
      return JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          preserveLog: this.preserveLog,
          count: this.entries.length,
          entries: this.entries,
        },
        null,
        2
      );
    }

    return this.entries
      .map((entry) => {
        const ts = new Date(entry.timestamp).toISOString();
        const indent = '  '.repeat(entry.groupDepth);
        const repeat = entry.repeatCount > 1 ? ` (x${entry.repeatCount})` : '';
        return `[${ts}] [${entry.level.toUpperCase()}] ${indent}${entry.text}${repeat}`;
      })
      .join('\n');
  }
}

// ---------------------------------------------------------------------------
// F118 — Safe REPL Expression Evaluator
// ---------------------------------------------------------------------------

export interface ReplEvalOptions {
  blockedIdentifiers?: string[];
  serializeOptions?: SerializeOptions;
}

export interface ReplEvalResult {
  ok: boolean;
  expression: string;
  value?: unknown;
  serialized?: SerializedConsoleNode;
  error?: string;
  durationMs: number;
}

const DEFAULT_BLOCKED_IDENTIFIERS = [
  'process',
  'require',
  'globalThis',
  'Function',
  'eval',
  'importScripts',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
];

export function evaluateReplExpression(
  expression: string,
  context: Record<string, unknown> = {},
  options: ReplEvalOptions = {}
): ReplEvalResult {
  const start = Date.now();
  const trimmed = expression.trim();
  if (!trimmed) {
    return {
      ok: true,
      expression,
      value: undefined,
      serialized: serializeConsoleValue(undefined),
      durationMs: 0,
    };
  }

  const blocked = new Set([...DEFAULT_BLOCKED_IDENTIFIERS, ...(options.blockedIdentifiers ?? [])]);
  for (const id of blocked) {
    if (new RegExp(`\\b${id}\\b`).test(trimmed)) {
      return {
        ok: false,
        expression,
        error: `Access to '${id}' is blocked in REPL sandbox`,
        durationMs: Date.now() - start,
      };
    }
  }

  // Also block constructor escape patterns like .constructor('...')
  if (/\bconstructor\b/.test(trimmed) || /__proto__/.test(trimmed)) {
    return {
      ok: false,
      expression,
      error: `Prototype/constructor access is blocked in REPL sandbox`,
      durationMs: Date.now() - start,
    };
  }

  const contextKeys = Object.keys(context).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k));
  const shadowedBlocked = [...blocked].filter(
    (id) => !contextKeys.includes(id) && id !== 'eval' && id !== 'arguments'
  );
  const paramNames = [...contextKeys, ...shadowedBlocked];
  const paramValues = [
    ...contextKeys.map((k) => context[k]),
    ...shadowedBlocked.map(() => undefined),
  ];

  const wrappedExpr =
    trimmed.startsWith('{') && trimmed.endsWith('}') ? `(${trimmed})` : trimmed;

  try {
    const evaluator = new Function(
      ...paramNames,
      `"use strict"; return (${wrappedExpr});`
    ) as (...args: unknown[]) => unknown;
    const value = evaluator(...paramValues);
    return {
      ok: true,
      expression,
      value,
      serialized: serializeConsoleValue(value, options.serializeOptions),
      durationMs: Date.now() - start,
    };
  } catch (err) {
    return {
      ok: false,
      expression,
      error: err instanceof Error ? err.message : String(err),
      durationMs: Date.now() - start,
    };
  }
}
