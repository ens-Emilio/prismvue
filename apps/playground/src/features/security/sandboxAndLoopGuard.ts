/**
 * Preview sandbox policy & CSP builder, infinite loop guard instrumentation,
 * cold-start worker/module preloader with TTI measurement, and PWA offline manager.
 *
 * Covers: F232, F233, F235, F236.
 */

// ---------------------------------------------------------------------------
// F235: Preview Sandbox Policy & CSP Header
// ---------------------------------------------------------------------------

export interface PreviewSandboxOptions {
  allowScripts?: boolean;
  allowForms?: boolean;
  allowModals?: boolean;
  allowPopups?: boolean;
  /**
   * Disabled by default to prevent sandbox escape when combined with allow-scripts.
   */
  allowSameOrigin?: boolean;
  allowDownloads?: boolean;
  allowPointerLock?: boolean;
  allowPopupsToEscapeSandbox?: boolean;
  extraTokens?: string[];
}

export interface SandboxAuditResult {
  safe: boolean;
  warnings: string[];
}

export function buildPreviewSandboxPolicy(options: PreviewSandboxOptions = {}): string {
  const tokens = new Set<string>();

  if (options.allowScripts ?? true) tokens.add('allow-scripts');
  if (options.allowForms ?? true) tokens.add('allow-forms');
  if (options.allowModals ?? true) tokens.add('allow-modals');
  if (options.allowPopups ?? true) tokens.add('allow-popups');
  if (options.allowSameOrigin === true) tokens.add('allow-same-origin');
  if (options.allowDownloads === true) tokens.add('allow-downloads');
  if (options.allowPointerLock === true) tokens.add('allow-pointer-lock');
  if (options.allowPopupsToEscapeSandbox === true) {
    tokens.add('allow-popups-to-escape-sandbox');
  }

  for (const extra of options.extraTokens ?? []) {
    const trimmed = extra.trim();
    if (trimmed) tokens.add(trimmed);
  }

  return Array.from(tokens).join(' ');
}

export function auditSandboxPolicy(policy: string): SandboxAuditResult {
  const tokens = new Set(policy.split(/\s+/).filter(Boolean));
  const warnings: string[] = [];

  if (tokens.has('allow-scripts') && tokens.has('allow-same-origin')) {
    warnings.push(
      'Combining "allow-scripts" and "allow-same-origin" allows the preview iframe to remove its own sandbox attribute.'
    );
  }
  if (tokens.has('allow-top-navigation')) {
    warnings.push('"allow-top-navigation" lets untrusted preview code redirect the host IDE.');
  }

  return {
    safe: warnings.length === 0,
    warnings,
  };
}

export interface PreviewCspOptions {
  scriptSrc?: string[];
  styleSrc?: string[];
  imgSrc?: string[];
  connectSrc?: string[];
  fontSrc?: string[];
  workerSrc?: string[];
  frameAncestors?: string[];
  allowInlineStyles?: boolean;
  allowEval?: boolean;
  upgradeInsecureRequests?: boolean;
}

export function buildPreviewCspHeader(options: PreviewCspOptions = {}): string {
  const scriptSources = [
    "'self'",
    'blob:',
    ...(options.allowEval ? ["'unsafe-eval'"] : []),
    ...(options.scriptSrc ?? []),
  ];

  const styleSources = [
    "'self'",
    ...(options.allowInlineStyles ?? true ? ["'unsafe-inline'"] : []),
    ...(options.styleSrc ?? []),
  ];

  const imgSources = ["'self'", 'data:', 'blob:', 'https:', ...(options.imgSrc ?? [])];
  const connectSources = ["'self'", 'blob:', 'https:', ...(options.connectSrc ?? [])];
  const fontSources = ["'self'", 'data:', 'https:', ...(options.fontSrc ?? [])];
  const workerSources = ["'self'", 'blob:', ...(options.workerSrc ?? [])];
  const frameAncestors = options.frameAncestors ?? ["'self'"];

  const directives: string[] = [
    `default-src 'self'`,
    `script-src ${Array.from(new Set(scriptSources)).join(' ')}`,
    `style-src ${Array.from(new Set(styleSources)).join(' ')}`,
    `img-src ${Array.from(new Set(imgSources)).join(' ')}`,
    `connect-src ${Array.from(new Set(connectSources)).join(' ')}`,
    `font-src ${Array.from(new Set(fontSources)).join(' ')}`,
    `worker-src ${Array.from(new Set(workerSources)).join(' ')}`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `frame-ancestors ${Array.from(new Set(frameAncestors)).join(' ')}`,
  ];

  if (options.upgradeInsecureRequests) {
    directives.push('upgrade-insecure-requests');
  }

  return directives.join('; ');
}

// ---------------------------------------------------------------------------
// F236: Infinite Loop Guard Instrumentation (while, for, do..while)
// ---------------------------------------------------------------------------

const DEFAULT_MAX_LOOP_ITERATIONS = 100_000;

function isIdentChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9_$]/.test(ch);
}

function skipWhitespaceAndComments(code: string, start: number): number {
  let i = start;
  const len = code.length;
  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && code[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    break;
  }
  return i;
}

function skipStringOrTemplate(code: string, start: number): number {
  const quote = code[start];
  let i = start + 1;
  const len = code.length;
  while (i < len) {
    const ch = code[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (quote === '`' && ch === '$' && code[i + 1] === '{') {
      i += 2;
      let depth = 1;
      while (i < len && depth > 0) {
        const c = code[i];
        if (c === "'" || c === '"' || c === '`') {
          i = skipStringOrTemplate(code, i);
          continue;
        }
        if (c === '{') depth += 1;
        else if (c === '}') depth -= 1;
        i += 1;
      }
      continue;
    }
    if (ch === quote) {
      return i + 1;
    }
    i += 1;
  }
  return len;
}

function findMatchingDelimiter(
  code: string,
  openPos: number,
  openChar: string,
  closeChar: string
): number {
  let depth = 0;
  let i = openPos;
  const len = code.length;
  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      i = skipStringOrTemplate(code, i);
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && code[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return -1;
}

function findStatementEnd(code: string, start: number): number {
  let i = start;
  const len = code.length;
  let parenDepth = 0;
  let bracketDepth = 0;
  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      i = skipStringOrTemplate(code, i);
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && code[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '[') bracketDepth += 1;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (parenDepth === 0 && bracketDepth === 0 && (ch === ';' || ch === '\n')) {
      return ch === ';' ? i + 1 : i;
    }
    i += 1;
  }
  return len;
}

interface TextEdit {
  pos: number;
  text: string;
}

export interface LoopGuardDetailedResult {
  code: string;
  instrumentedLoops: number;
  maxIterations: number;
}

/**
 * Instruments `while`, `for`, and `do..while` loops with an iteration counter guard
 * that throws a `RangeError` if a loop exceeds `maxIterations`.
 */
export function instrumentLoopGuardDetailed(
  code: string,
  maxIterations = DEFAULT_MAX_LOOP_ITERATIONS
): LoopGuardDetailedResult {
  const safeMax = Math.max(1, Math.floor(maxIterations));
  const edits: TextEdit[] = [];
  const doBlockClosePositions = new Set<number>();
  let loopId = 0;
  let lastNonWsPos = -1;

  let i = 0;
  const len = code.length;

  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];

    if (ch === "'" || ch === '"' || ch === '`') {
      i = skipStringOrTemplate(code, i);
      lastNonWsPos = i - 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && code[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }

    if (isIdentChar(ch)) {
      const start = i;
      while (i < len && isIdentChar(code[i])) i += 1;
      const word = code.slice(start, i);

      // Ignore property accesses like obj.for or obj.while
      const prevChar = lastNonWsPos >= 0 ? code[lastNonWsPos] : undefined;
      const isProperty = prevChar === '.';

      if (!isProperty && (word === 'while' || word === 'for')) {
        // Skip the trailing `while (...)` that belongs to a `do { ... } while (...)`
        const isDoWhileTrailer =
          word === 'while' && lastNonWsPos >= 0 && doBlockClosePositions.has(lastNonWsPos);

        if (!isDoWhileTrailer) {
          const parenStart = skipWhitespaceAndComments(code, i);
          if (code[parenStart] === '(') {
            const parenEnd = findMatchingDelimiter(code, parenStart, '(', ')');
            if (parenEnd !== -1) {
              const bodyStart = skipWhitespaceAndComments(code, parenEnd + 1);
              if (bodyStart < len && code[bodyStart] !== ';') {
                const currentId = loopId++;
                const guardStmt = `__pvLoopGuard(${currentId}, ${safeMax});`;
                if (code[bodyStart] === '{') {
                  edits.push({ pos: bodyStart + 1, text: ` ${guardStmt} ` });
                } else {
                  const stmtEnd = findStatementEnd(code, bodyStart);
                  edits.push({ pos: bodyStart, text: `{ ${guardStmt} ` });
                  edits.push({ pos: stmtEnd, text: ' }' });
                }
              }
            }
          }
        }
      } else if (!isProperty && word === 'do') {
        const bodyStart = skipWhitespaceAndComments(code, i);
        if (bodyStart < len) {
          const currentId = loopId++;
          const guardStmt = `__pvLoopGuard(${currentId}, ${safeMax});`;
          if (code[bodyStart] === '{') {
            const closeBrace = findMatchingDelimiter(code, bodyStart, '{', '}');
            if (closeBrace !== -1) {
              doBlockClosePositions.add(closeBrace);
            }
            edits.push({ pos: bodyStart + 1, text: ` ${guardStmt} ` });
          } else {
            const stmtEnd = findStatementEnd(code, bodyStart);
            doBlockClosePositions.add(stmtEnd - 1);
            edits.push({ pos: bodyStart, text: `{ ${guardStmt} ` });
            edits.push({ pos: stmtEnd, text: ' }' });
          }
        }
      }

      lastNonWsPos = i - 1;
      continue;
    }

    if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') {
      lastNonWsPos = i;
    }
    i += 1;
  }

  if (loopId === 0) {
    return {
      code,
      instrumentedLoops: 0,
      maxIterations: safeMax,
    };
  }

  // Apply edits from end to start so indices stay valid
  edits.sort((a, b) => b.pos - a.pos);
  let output = code;
  for (const edit of edits) {
    output = `${output.slice(0, edit.pos)}${edit.text}${output.slice(edit.pos)}`;
  }

  const preamble = [
    `const __pvLoopCounts = Object.create(null);`,
    `function __pvLoopGuard(id, max) {`,
    `  const next = (__pvLoopCounts[id] = (__pvLoopCounts[id] || 0) + 1);`,
    `  if (next > max) {`,
    `    throw new RangeError('Infinite loop detected: exceeded ' + max + ' iterations');`,
    `  }`,
    `}`,
  ].join('\n');

  return {
    code: `${preamble}\n${output}`,
    instrumentedLoops: loopId,
    maxIterations: safeMax,
  };
}

export function instrumentLoopGuard(
  code: string,
  maxIterations = DEFAULT_MAX_LOOP_ITERATIONS
): string {
  return instrumentLoopGuardDetailed(code, maxIterations).code;
}

// ---------------------------------------------------------------------------
// F233: ColdStartPreloader (Priority worker/module preloading + TTI metrics)
// ---------------------------------------------------------------------------

export type PreloadPriority = 'critical' | 'high' | 'idle';

export interface PreloadTask {
  id: string;
  label: string;
  priority: PreloadPriority;
  loader: () => Promise<void>;
}

export interface PreloadTaskResult {
  id: string;
  label: string;
  priority: PreloadPriority;
  status: 'loaded' | 'failed';
  durationMs: number;
  error?: string;
}

export interface ColdStartMetrics {
  ready: boolean;
  /** Time to Interactive: elapsed ms until all 'critical' tasks complete */
  ttiMs: number;
  totalDurationMs: number;
  tasks: PreloadTaskResult[];
}

const PRIORITY_ORDER: Record<PreloadPriority, number> = {
  critical: 0,
  high: 1,
  idle: 2,
};

export class ColdStartPreloader {
  private readonly tasks = new Map<string, PreloadTask>();
  private readonly now: () => number;
  private metrics: ColdStartMetrics = {
    ready: false,
    ttiMs: 0,
    totalDurationMs: 0,
    tasks: [],
  };

  constructor(options?: { now?: () => number }) {
    this.now = options?.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  }

  register(task: PreloadTask): this {
    this.tasks.set(task.id, task);
    return this;
  }

  getMetrics(): ColdStartMetrics {
    return {
      ...this.metrics,
      tasks: this.metrics.tasks.map((t) => ({ ...t })),
    };
  }

  reset(): void {
    this.metrics = {
      ready: false,
      ttiMs: 0,
      totalDurationMs: 0,
      tasks: [],
    };
  }

  async preloadAll(): Promise<ColdStartMetrics> {
    const startTotal = this.now();
    const results: PreloadTaskResult[] = [];

    const grouped: Record<PreloadPriority, PreloadTask[]> = {
      critical: [],
      high: [],
      idle: [],
    };

    for (const task of this.tasks.values()) {
      grouped[task.priority].push(task);
    }

    const tiers: PreloadPriority[] = ['critical', 'high', 'idle'];
    tiers.sort((a, b) => PRIORITY_ORDER[a] - PRIORITY_ORDER[b]);

    let ttiMs = 0;

    for (const tier of tiers) {
      const tierTasks = grouped[tier];
      if (tierTasks.length > 0) {
        const tierResults = await Promise.all(
          tierTasks.map(async (task): Promise<PreloadTaskResult> => {
            const taskStart = this.now();
            try {
              await task.loader();
              return {
                id: task.id,
                label: task.label,
                priority: task.priority,
                status: 'loaded',
                durationMs: Math.max(0, Math.round((this.now() - taskStart) * 100) / 100),
              };
            } catch (error) {
              return {
                id: task.id,
                label: task.label,
                priority: task.priority,
                status: 'failed',
                durationMs: Math.max(0, Math.round((this.now() - taskStart) * 100) / 100),
                error: error instanceof Error ? error.message : String(error),
              };
            }
          })
        );
        results.push(...tierResults);
      }

      if (tier === 'critical') {
        ttiMs = Math.max(0, Math.round((this.now() - startTotal) * 100) / 100);
      }
    }

    const totalDurationMs = Math.max(0, Math.round((this.now() - startTotal) * 100) / 100);
    const criticalFailed = results.some((r) => r.priority === 'critical' && r.status === 'failed');

    this.metrics = {
      ready: !criticalFailed,
      ttiMs,
      totalDurationMs,
      tasks: results,
    };

    return this.getMetrics();
  }
}

// ---------------------------------------------------------------------------
// F232: PwaOfflineManager (Service Worker registration, online/offline, cache strategy)
// ---------------------------------------------------------------------------

export type CacheStrategy =
  | 'cache-first'
  | 'network-first'
  | 'stale-while-revalidate'
  | 'network-only';

export interface ServiceWorkerRegistrationLike {
  scope?: string;
  waiting?: { postMessage(message: unknown): void } | null;
  update(): Promise<void>;
}

export interface ServiceWorkerContainerLike {
  register(scriptURL: string, options?: { scope?: string }): Promise<ServiceWorkerRegistrationLike>;
}

export type ConnectivityListener = (online: boolean) => void;

export const CACHE_STRATEGIES = {
  staticAssets: 'cache-first' as CacheStrategy,
  appShell: 'stale-while-revalidate' as CacheStrategy,
  apiRequests: 'network-first' as CacheStrategy,
  previewVirtualFs: 'network-only' as CacheStrategy,
} as const;

export function resolveCacheStrategy(pathname: string): CacheStrategy {
  if (pathname.startsWith('/preview/') || pathname.startsWith('/@fs/')) {
    return CACHE_STRATEGIES.previewVirtualFs;
  }
  if (pathname.startsWith('/api/')) {
    return CACHE_STRATEGIES.apiRequests;
  }
  if (/\.(?:js|css|woff2?|svg|png|ico|wasm)$/i.test(pathname)) {
    return CACHE_STRATEGIES.staticAssets;
  }
  return CACHE_STRATEGIES.appShell;
}

export class PwaOfflineManager {
  private readonly swContainer: ServiceWorkerContainerLike | null;
  private registration: ServiceWorkerRegistrationLike | null = null;
  private online: boolean;
  private readonly listeners = new Set<ConnectivityListener>();

  constructor(options?: {
    serviceWorker?: ServiceWorkerContainerLike | null;
    initialOnline?: boolean;
  }) {
    if (options && 'serviceWorker' in options) {
      this.swContainer = options.serviceWorker ?? null;
    } else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      this.swContainer = navigator.serviceWorker as unknown as ServiceWorkerContainerLike;
    } else {
      this.swContainer = null;
    }

    if (options?.initialOnline !== undefined) {
      this.online = options.initialOnline;
    } else if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
      this.online = navigator.onLine;
    } else {
      this.online = true;
    }
  }

  async register(
    swUrl = '/sw.js',
    scope = '/'
  ): Promise<{ registered: boolean; scope?: string; reason?: string }> {
    if (!this.swContainer) {
      return { registered: false, reason: 'Service Worker API is not available in this environment.' };
    }
    try {
      const reg = await this.swContainer.register(swUrl, { scope });
      this.registration = reg;
      return { registered: true, scope: reg.scope ?? scope };
    } catch (error) {
      return {
        registered: false,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async checkForUpdates(): Promise<boolean> {
    if (!this.registration) return false;
    await this.registration.update();
    return Boolean(this.registration.waiting);
  }

  applyUpdate(): boolean {
    if (!this.registration?.waiting) return false;
    this.registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    return true;
  }

  isOnline(): boolean {
    return this.online;
  }

  setOnlineStatus(online: boolean): void {
    if (this.online === online) return;
    this.online = online;
    for (const listener of this.listeners) {
      listener(this.online);
    }
  }

  onStatusChange(listener: ConnectivityListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
