/**
 * Connection state machine with offline queue, exponential backoff reconnector,
 * Preview route synchronization (Pair Debugging), shared test results & console logs,
 * and WebSocket latency telemetry (ping/pong, avg, jitter).
 *
 * Covers: F162, F163, F164, F165, F175.
 */

import * as Y from 'yjs';

// ---------------------------------------------------------------------------
// F162: Connection State Machine + Offline Operation Queue
// ---------------------------------------------------------------------------

export type ConnectionState = 'online' | 'reconnecting' | 'offline';

export interface QueuedOperation<T = unknown> {
  id: string;
  type: string;
  payload: T;
  enqueuedAt: number;
}

export interface ConnectionStateChangeEvent {
  previous: ConnectionState;
  current: ConnectionState;
  reason?: string;
  timestamp: number;
}

/**
 * F162: FIFO queue storing operations generated while offline or reconnecting,
 * flushed automatically once the session transitions back to 'online'.
 */
export class OfflineOperationQueue<T = unknown> {
  private readonly maxSize: number;
  private queue: QueuedOperation<T>[] = [];
  private seq = 0;

  constructor(maxSize = 500) {
    this.maxSize = maxSize;
  }

  enqueue(type: string, payload: T, now = Date.now()): QueuedOperation<T> {
    const op: QueuedOperation<T> = {
      id: `op_${++this.seq}_${now.toString(36)}`,
      type,
      payload,
      enqueuedAt: now,
    };
    this.queue.push(op);
    if (this.queue.length > this.maxSize) {
      this.queue.shift();
    }
    return op;
  }

  size(): number {
    return this.queue.length;
  }

  peekAll(): QueuedOperation<T>[] {
    return [...this.queue];
  }

  clear(): void {
    this.queue = [];
  }

  /**
   * Drain queued operations in FIFO order through the provided sender.
   * Stops on first failure and preserves remaining operations in the queue.
   */
  async flush(
    sender: (op: QueuedOperation<T>) => void | Promise<void>
  ): Promise<{ flushed: number; remaining: number; error?: unknown }> {
    let flushed = 0;
    while (this.queue.length > 0) {
      const next = this.queue[0]!;
      try {
        await sender(next);
        this.queue.shift();
        flushed++;
      } catch (error) {
        return { flushed, remaining: this.queue.length, error };
      }
    }
    return { flushed, remaining: 0 };
  }
}

/**
 * F162: Finite state machine managing 'online' | 'reconnecting' | 'offline'
 * transitions with integrated offline operation buffering and automatic flush.
 */
export class ConnectionStateMachine<T = unknown> {
  private state: ConnectionState;
  public readonly offlineQueue: OfflineOperationQueue<T>;
  private readonly listeners: Set<(event: ConnectionStateChangeEvent) => void> = new Set();
  private readonly dispatchFn?: (op: QueuedOperation<T>) => void | Promise<void>;
  private activeFlush: Promise<{ flushed: number; remaining: number; error?: unknown }> | null =
    null;

  constructor(options?: {
    initialState?: ConnectionState;
    maxQueueSize?: number;
    onFlushOperation?: (op: QueuedOperation<T>) => void | Promise<void>;
  }) {
    this.state = options?.initialState ?? 'offline';
    this.offlineQueue = new OfflineOperationQueue<T>(options?.maxQueueSize ?? 500);
    this.dispatchFn = options?.onFlushOperation;
  }

  getState(): ConnectionState {
    return this.state;
  }

  isOnline(): boolean {
    return this.state === 'online';
  }

  transition(next: ConnectionState, reason?: string): boolean {
    if (this.state === next) return false;
    const previous = this.state;
    this.state = next;
    const event: ConnectionStateChangeEvent = {
      previous,
      current: next,
      ...(reason ? { reason } : {}),
      timestamp: Date.now(),
    };
    this.listeners.forEach((cb) => cb(event));

    if (next === 'online' && this.dispatchFn && this.offlineQueue.size() > 0) {
      void this.flushQueue(this.dispatchFn);
    }
    return true;
  }

  /**
   * Dispatch immediately if online; otherwise enqueue in the offline queue.
   */
  async dispatchOrQueue(
    type: string,
    payload: T,
    sender?: (op: QueuedOperation<T>) => void | Promise<void>
  ): Promise<{ sentImmediately: boolean; operation: QueuedOperation<T> }> {
    const handler = sender ?? this.dispatchFn;
    if (this.state === 'online' && handler) {
      const op: QueuedOperation<T> = {
        id: `op_live_${Date.now().toString(36)}`,
        type,
        payload,
        enqueuedAt: Date.now(),
      };
      await handler(op);
      return { sentImmediately: true, operation: op };
    }

    const queued = this.offlineQueue.enqueue(type, payload);
    return { sentImmediately: false, operation: queued };
  }

  async flushQueue(
    sender?: (op: QueuedOperation<T>) => void | Promise<void>
  ): Promise<{ flushed: number; remaining: number; error?: unknown }> {
    if (this.activeFlush) {
      return this.activeFlush;
    }
    const handler = sender ?? this.dispatchFn;
    if (!handler || this.state !== 'online') {
      return { flushed: 0, remaining: this.offlineQueue.size() };
    }
    this.activeFlush = this.offlineQueue.flush(handler).finally(() => {
      this.activeFlush = null;
    });
    return this.activeFlush;
  }

  onStateChange(listener: (event: ConnectionStateChangeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

// ---------------------------------------------------------------------------
// F163: Automatic Reconnection with Exponential Backoff
// ---------------------------------------------------------------------------

export interface BackoffOptions {
  baseDelayMs?: number;
  maxDelayMs?: number;
  multiplier?: number;
  /** Jitter fraction in [0, 1]. Default 0.2 (+/-20%). Set 0 for deterministic tests. */
  jitterRatio?: number;
  maxAttempts?: number;
  randomFn?: () => number;
  scheduleFn?: (cb: () => void, delayMs: number) => unknown;
  clearScheduleFn?: (handle: unknown) => void;
}

/**
 * F163: Reconnects automatically using exponential backoff with optional jitter.
 */
export class ExponentialBackoffReconnector {
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly multiplier: number;
  private readonly jitterRatio: number;
  private readonly maxAttempts: number;
  private readonly randomFn: () => number;
  private readonly scheduleFn: (cb: () => void, delayMs: number) => unknown;
  private readonly clearScheduleFn: (handle: unknown) => void;

  private attempt = 0;
  private pendingHandle: unknown = null;
  private cancelled = false;

  constructor(options?: BackoffOptions) {
    this.baseDelayMs = options?.baseDelayMs ?? 500;
    this.maxDelayMs = options?.maxDelayMs ?? 30_000;
    this.multiplier = options?.multiplier ?? 2;
    this.jitterRatio = options?.jitterRatio ?? 0.2;
    this.maxAttempts = options?.maxAttempts ?? 10;
    this.randomFn = options?.randomFn ?? Math.random;
    this.scheduleFn = options?.scheduleFn ?? ((cb, ms) => setTimeout(cb, ms));
    this.clearScheduleFn =
      options?.clearScheduleFn ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  }

  getAttempt(): number {
    return this.attempt;
  }

  isExhausted(): boolean {
    return this.attempt >= this.maxAttempts;
  }

  /** Compute the delay for the given 0-based attempt index. */
  computeDelay(attemptIndex: number): number {
    const raw = Math.min(
      this.maxDelayMs,
      this.baseDelayMs * Math.pow(this.multiplier, attemptIndex)
    );
    if (this.jitterRatio <= 0) {
      return Math.round(raw);
    }
    const spread = raw * this.jitterRatio;
    const offset = (this.randomFn() * 2 - 1) * spread;
    return Math.max(0, Math.round(raw + offset));
  }

  /**
   * Schedule the next reconnection attempt. Returns the scheduled delay in ms,
   * or null if maxAttempts has been reached.
   */
  schedule(connectFn: () => boolean | Promise<boolean>): number | null {
    if (this.isExhausted()) {
      return null;
    }

    this.cancelPendingTimer();
    this.cancelled = false;
    const delayMs = this.computeDelay(this.attempt);
    this.attempt++;

    this.pendingHandle = this.scheduleFn(async () => {
      this.pendingHandle = null;
      if (this.cancelled) return;
      try {
        const ok = await connectFn();
        if (ok) {
          this.reset();
        } else if (!this.cancelled && !this.isExhausted()) {
          this.schedule(connectFn);
        }
      } catch {
        if (!this.cancelled && !this.isExhausted()) {
          this.schedule(connectFn);
        }
      }
    }, delayMs);

    return delayMs;
  }

  reset(): void {
    this.cancelPendingTimer();
    this.attempt = 0;
    this.cancelled = false;
  }

  cancel(): void {
    this.cancelled = true;
    this.cancelPendingTimer();
  }

  private cancelPendingTimer(): void {
    if (this.pendingHandle !== null) {
      this.clearScheduleFn(this.pendingHandle);
      this.pendingHandle = null;
    }
  }
}

// ---------------------------------------------------------------------------
// F164: Optional Preview Route Synchronization (Pair Debugging)
// ---------------------------------------------------------------------------

export interface SyncedPreviewRoute {
  path: string;
  query?: Record<string, string>;
  hash?: string;
  updatedBy: string;
  updatedAt: number;
}

/**
 * F164: Synchronizes the active Preview URL/route across peers when Pair Debugging
 * route sync is enabled.
 */
export class PreviewRouteSync {
  private readonly yMap: Y.Map<SyncedPreviewRoute>;
  private enabled: boolean;
  private readonly listeners: Set<(route: SyncedPreviewRoute) => void> = new Set();
  private readonly observer: () => void;

  constructor(doc: Y.Doc, options?: { mapName?: string; enabled?: boolean }) {
    this.yMap = doc.getMap<SyncedPreviewRoute>(options?.mapName ?? 'collab:preview-route');
    this.enabled = options?.enabled ?? false;

    this.observer = () => {
      if (!this.enabled) return;
      const route = this.getRoute();
      if (route) {
        this.listeners.forEach((cb) => cb(route));
      }
    };
    this.yMap.observe(this.observer);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  setRoute(
    path: string,
    updatedBy: string,
    options?: { query?: Record<string, string>; hash?: string; timestamp?: number }
  ): SyncedPreviewRoute | null {
    if (!this.enabled) return null;
    const route: SyncedPreviewRoute = {
      path,
      ...(options?.query ? { query: options.query } : {}),
      ...(options?.hash ? { hash: options.hash } : {}),
      updatedBy,
      updatedAt: options?.timestamp ?? Date.now(),
    };
    this.yMap.set('current', route);
    return route;
  }

  getRoute(): SyncedPreviewRoute | null {
    return this.yMap.get('current') ?? null;
  }

  onRouteChange(listener: (route: SyncedPreviewRoute) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  destroy(): void {
    this.yMap.unobserve(this.observer);
    this.listeners.clear();
  }
}

// ---------------------------------------------------------------------------
// F165: Shared Test Results & Console Logs in Session
// ---------------------------------------------------------------------------

export interface SharedTestCaseResult {
  name: string;
  file?: string;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  errorMessage?: string;
}

export interface SharedTestRunResult {
  runId: string;
  userId: string;
  userName: string;
  passed: number;
  failed: number;
  skipped: number;
  durationMs: number;
  cases: SharedTestCaseResult[];
  timestamp: number;
}

export type ConsoleLogLevel = 'log' | 'info' | 'warn' | 'error' | 'debug';

export interface SharedConsoleEntry {
  id: string;
  userId: string;
  userName: string;
  level: ConsoleLogLevel;
  message: string;
  args?: unknown[];
  source?: string;
  timestamp: number;
}

/**
 * F165: Shares Vitest/test run results and runtime console logs across all
 * participants in the collaborative session via Y.Array.
 */
export class SharedDiagnosticsStore {
  private readonly doc: Y.Doc;
  private readonly testRuns: Y.Array<SharedTestRunResult>;
  private readonly consoleLogs: Y.Array<SharedConsoleEntry>;
  private readonly maxTestRuns: number;
  private readonly maxConsoleLogs: number;
  private readonly testListeners: Set<(runs: SharedTestRunResult[]) => void> = new Set();
  private readonly consoleListeners: Set<(logs: SharedConsoleEntry[]) => void> = new Set();
  private readonly testObserver: () => void;
  private readonly consoleObserver: () => void;

  constructor(
    doc: Y.Doc,
    options?: {
      testRunsArrayName?: string;
      consoleLogsArrayName?: string;
      maxTestRuns?: number;
      maxConsoleLogs?: number;
    }
  ) {
    this.doc = doc;
    this.testRuns = doc.getArray<SharedTestRunResult>(
      options?.testRunsArrayName ?? 'collab:test-runs'
    );
    this.consoleLogs = doc.getArray<SharedConsoleEntry>(
      options?.consoleLogsArrayName ?? 'collab:console-logs'
    );
    this.maxTestRuns = options?.maxTestRuns ?? 50;
    this.maxConsoleLogs = options?.maxConsoleLogs ?? 500;

    this.testObserver = () => {
      const runs = this.getTestResults();
      this.testListeners.forEach((cb) => cb(runs));
    };
    this.consoleObserver = () => {
      const logs = this.getConsoleLogs();
      this.consoleListeners.forEach((cb) => cb(logs));
    };

    this.testRuns.observe(this.testObserver);
    this.consoleLogs.observe(this.consoleObserver);
  }

  publishTestResult(
    input: Omit<SharedTestRunResult, 'runId' | 'timestamp'> & { runId?: string; timestamp?: number }
  ): SharedTestRunResult {
    const entry: SharedTestRunResult = {
      ...input,
      runId: input.runId ?? `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: input.timestamp ?? Date.now(),
    };
    this.doc.transact(() => {
      this.testRuns.push([entry]);
      if (this.testRuns.length > this.maxTestRuns) {
        this.testRuns.delete(0, this.testRuns.length - this.maxTestRuns);
      }
    });
    return entry;
  }

  getTestResults(): SharedTestRunResult[] {
    return this.testRuns.toArray();
  }

  getLatestTestResult(): SharedTestRunResult | null {
    if (this.testRuns.length === 0) return null;
    return this.testRuns.get(this.testRuns.length - 1) ?? null;
  }

  appendConsoleLog(
    input: Omit<SharedConsoleEntry, 'id' | 'timestamp'> & { id?: string; timestamp?: number }
  ): SharedConsoleEntry {
    const entry: SharedConsoleEntry = {
      ...input,
      id: input.id ?? `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: input.timestamp ?? Date.now(),
    };
    this.doc.transact(() => {
      this.consoleLogs.push([entry]);
      if (this.consoleLogs.length > this.maxConsoleLogs) {
        this.consoleLogs.delete(0, this.consoleLogs.length - this.maxConsoleLogs);
      }
    });
    return entry;
  }

  getConsoleLogs(level?: ConsoleLogLevel): SharedConsoleEntry[] {
    const all = this.consoleLogs.toArray();
    return level ? all.filter((e) => e.level === level) : all;
  }

  clearConsoleLogs(): void {
    this.doc.transact(() => {
      if (this.consoleLogs.length > 0) {
        this.consoleLogs.delete(0, this.consoleLogs.length);
      }
    });
  }

  onTestResultsChange(listener: (runs: SharedTestRunResult[]) => void): () => void {
    this.testListeners.add(listener);
    return () => {
      this.testListeners.delete(listener);
    };
  }

  onConsoleLogsChange(listener: (logs: SharedConsoleEntry[]) => void): () => void {
    this.consoleListeners.add(listener);
    return () => {
      this.consoleListeners.delete(listener);
    };
  }

  destroy(): void {
    this.testRuns.unobserve(this.testObserver);
    this.consoleLogs.unobserve(this.consoleObserver);
    this.testListeners.clear();
    this.consoleListeners.clear();
  }
}

// ---------------------------------------------------------------------------
// F175: WebSocket Latency Telemetry (ping/pong, avg, jitter)
// ---------------------------------------------------------------------------

export type LatencyQuality = 'excellent' | 'good' | 'fair' | 'poor' | 'unknown';

export interface PingPacket {
  type: 'ping';
  pingId: string;
  clientTimestamp: number;
}

export interface LatencyStats {
  lastRttMs: number | null;
  avgRttMs: number | null;
  minRttMs: number | null;
  maxRttMs: number | null;
  jitterMs: number | null;
  sampleCount: number;
  pendingPings: number;
  quality: LatencyQuality;
}

/**
 * F175: Tracks WebSocket ping/pong round-trip latency in ms, rolling average,
 * min/max, and RFC 3550-style mean absolute jitter.
 */
export class LatencyMonitor {
  private readonly windowSize: number;
  private readonly pending: Map<string, number> = new Map();
  private readonly samples: number[] = [];
  private seq = 0;

  constructor(windowSize = 20) {
    this.windowSize = Math.max(1, windowSize);
  }

  createPing(now = Date.now()): PingPacket {
    const pingId = `ping_${++this.seq}_${now.toString(36)}`;
    this.pending.set(pingId, now);
    return {
      type: 'ping',
      pingId,
      clientTimestamp: now,
    };
  }

  /**
   * Record a pong response for a previously issued pingId.
   * Returns the measured RTT in ms, or null if pingId is unknown.
   */
  handlePong(pingId: string, now = Date.now()): number | null {
    const sentAt = this.pending.get(pingId);
    if (sentAt === undefined) return null;
    this.pending.delete(pingId);

    const rttMs = Math.max(0, now - sentAt);
    this.samples.push(rttMs);
    if (this.samples.length > this.windowSize) {
      this.samples.shift();
    }
    return rttMs;
  }

  getStats(): LatencyStats {
    const sampleCount = this.samples.length;
    if (sampleCount === 0) {
      return {
        lastRttMs: null,
        avgRttMs: null,
        minRttMs: null,
        maxRttMs: null,
        jitterMs: null,
        sampleCount: 0,
        pendingPings: this.pending.size,
        quality: 'unknown',
      };
    }

    const lastRttMs = this.samples[sampleCount - 1]!;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    for (const s of this.samples) {
      sum += s;
      if (s < min) min = s;
      if (s > max) max = s;
    }
    const avgRttMs = Math.round((sum / sampleCount) * 100) / 100;

    let jitterMs = 0;
    if (sampleCount > 1) {
      let diffSum = 0;
      for (let i = 1; i < sampleCount; i++) {
        diffSum += Math.abs(this.samples[i]! - this.samples[i - 1]!);
      }
      jitterMs = Math.round((diffSum / (sampleCount - 1)) * 100) / 100;
    }

    let quality: LatencyQuality;
    if (avgRttMs <= 60) quality = 'excellent';
    else if (avgRttMs <= 150) quality = 'good';
    else if (avgRttMs <= 300) quality = 'fair';
    else quality = 'poor';

    return {
      lastRttMs,
      avgRttMs,
      minRttMs: min,
      maxRttMs: max,
      jitterMs,
      sampleCount,
      pendingPings: this.pending.size,
      quality,
    };
  }

  reset(): void {
    this.pending.clear();
    this.samples.length = 0;
  }
}
