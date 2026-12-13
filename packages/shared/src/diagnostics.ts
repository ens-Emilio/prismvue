import { SCHEMA_VERSION } from './schemas.js';

// ---------------------------------------------------------------------------
// F234 — Internal Performance Monitor
// ---------------------------------------------------------------------------

export interface MemorySample {
  usedHeapBytes: number;
  totalHeapBytes: number;
  heapLimitBytes: number | null;
  timestamp: number;
}

export interface TimingSample {
  durationMs: number;
  label?: string;
  timestamp: number;
}

export interface VfsStats {
  fileCount: number;
  totalBytes: number;
  updatedAt: number;
}

export interface MetricSummary {
  count: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
  p95Ms: number;
  lastMs: number;
}

export interface PerformanceSnapshot {
  schemaVersion: string;
  timestamp: number;
  uptimeMs: number;
  memory: MemorySample;
  compile: MetricSummary;
  hmr: MetricSummary;
  vfs: VfsStats;
  health: 'healthy' | 'degraded' | 'critical';
}

export interface PerformanceMonitorOptions {
  maxSamples?: number;
  compileDegradedThresholdMs?: number;
  hmrDegradedThresholdMs?: number;
  now?: () => number;
}

function nowMs(customNow?: () => number): number {
  if (customNow) return customNow();
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function sampleRuntimeMemory(): MemorySample {
  const timestamp = Date.now();
  const perf = (globalThis as unknown as {
    performance?: {
      memory?: {
        usedJSHeapSize: number;
        totalJSHeapSize: number;
        jsHeapSizeLimit: number;
      };
    };
  }).performance;

  if (perf?.memory) {
    return {
      usedHeapBytes: perf.memory.usedJSHeapSize,
      totalHeapBytes: perf.memory.totalJSHeapSize,
      heapLimitBytes: perf.memory.jsHeapSizeLimit,
      timestamp,
    };
  }

  const proc = (globalThis as unknown as {
    process?: {
      memoryUsage?: () => { heapUsed: number; heapTotal: number; rss: number };
    };
  }).process;

  if (proc?.memoryUsage) {
    const usage = proc.memoryUsage();
    return {
      usedHeapBytes: usage.heapUsed,
      totalHeapBytes: usage.heapTotal,
      heapLimitBytes: null,
      timestamp,
    };
  }

  return {
    usedHeapBytes: 0,
    totalHeapBytes: 0,
    heapLimitBytes: null,
    timestamp,
  };
}

function summarizeTimings(samples: TimingSample[]): MetricSummary {
  if (samples.length === 0) {
    return { count: 0, avgMs: 0, minMs: 0, maxMs: 0, p95Ms: 0, lastMs: 0 };
  }

  const durations = samples.map((s) => s.durationMs);
  const sorted = [...durations].sort((a, b) => a - b);
  const sum = durations.reduce((acc, v) => acc + v, 0);
  const p95Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));

  return {
    count: samples.length,
    avgMs: Number((sum / samples.length).toFixed(2)),
    minMs: Number((sorted[0] ?? 0).toFixed(2)),
    maxMs: Number((sorted[sorted.length - 1] ?? 0).toFixed(2)),
    p95Ms: Number((sorted[p95Index] ?? 0).toFixed(2)),
    lastMs: Number((durations[durations.length - 1] ?? 0).toFixed(2)),
  };
}

/**
 * Internal performance monitor tracking memory usage, SFC compilation timings,
 * HMR latency, and Virtual File System size.
 */
export class PerformanceMonitor {
  private readonly maxSamples: number;
  private readonly compileDegradedThresholdMs: number;
  private readonly hmrDegradedThresholdMs: number;
  private readonly nowFn?: () => number;
  private readonly startedAt: number;

  private compileSamples: TimingSample[] = [];
  private hmrSamples: TimingSample[] = [];
  private memorySample: MemorySample;
  private vfsStats: VfsStats = { fileCount: 0, totalBytes: 0, updatedAt: Date.now() };
  private readonly listeners = new Set<(snapshot: PerformanceSnapshot) => void>();

  constructor(options: PerformanceMonitorOptions = {}) {
    this.maxSamples = options.maxSamples ?? 200;
    this.compileDegradedThresholdMs = options.compileDegradedThresholdMs ?? 500;
    this.hmrDegradedThresholdMs = options.hmrDegradedThresholdMs ?? 250;
    this.nowFn = options.now;
    this.startedAt = nowMs(this.nowFn);
    this.memorySample = sampleRuntimeMemory();
  }

  recordCompile(durationMs: number, file?: string): void {
    this.pushSample(this.compileSamples, {
      durationMs: Math.max(0, durationMs),
      label: file,
      timestamp: Date.now(),
    });
    this.notify();
  }

  recordHmr(latencyMs: number, moduleId?: string): void {
    this.pushSample(this.hmrSamples, {
      durationMs: Math.max(0, latencyMs),
      label: moduleId,
      timestamp: Date.now(),
    });
    this.notify();
  }

  recordVfsStats(fileCount: number, totalBytes: number): void {
    this.vfsStats = {
      fileCount: Math.max(0, Math.floor(fileCount)),
      totalBytes: Math.max(0, Math.floor(totalBytes)),
      updatedAt: Date.now(),
    };
    this.notify();
  }

  recordMemory(sample?: MemorySample): MemorySample {
    this.memorySample = sample ?? sampleRuntimeMemory();
    this.notify();
    return this.memorySample;
  }

  startTimer(category: 'compile' | 'hmr', label?: string): () => number {
    const start = nowMs(this.nowFn);
    return () => {
      const elapsed = Math.max(0, nowMs(this.nowFn) - start);
      if (category === 'compile') {
        this.recordCompile(elapsed, label);
      } else {
        this.recordHmr(elapsed, label);
      }
      return elapsed;
    };
  }

  getSnapshot(): PerformanceSnapshot {
    const compile = summarizeTimings(this.compileSamples);
    const hmr = summarizeTimings(this.hmrSamples);
    const uptimeMs = Math.max(0, Number((nowMs(this.nowFn) - this.startedAt).toFixed(2)));

    let health: 'healthy' | 'degraded' | 'critical' = 'healthy';
    if (
      compile.p95Ms > this.compileDegradedThresholdMs * 2 ||
      hmr.p95Ms > this.hmrDegradedThresholdMs * 2
    ) {
      health = 'critical';
    } else if (
      compile.p95Ms > this.compileDegradedThresholdMs ||
      hmr.p95Ms > this.hmrDegradedThresholdMs
    ) {
      health = 'degraded';
    }

    return {
      schemaVersion: SCHEMA_VERSION,
      timestamp: Date.now(),
      uptimeMs,
      memory: this.memorySample,
      compile,
      hmr,
      vfs: { ...this.vfsStats },
      health,
    };
  }

  subscribe(listener: (snapshot: PerformanceSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  reset(): void {
    this.compileSamples = [];
    this.hmrSamples = [];
    this.vfsStats = { fileCount: 0, totalBytes: 0, updatedAt: Date.now() };
    this.memorySample = sampleRuntimeMemory();
    this.notify();
  }

  private pushSample(target: TimingSample[], sample: TimingSample): void {
    target.push(sample);
    if (target.length > this.maxSamples) {
      target.splice(0, target.length - this.maxSamples);
    }
  }

  private notify(): void {
    if (this.listeners.size === 0) return;
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Isolate subscriber errors
      }
    }
  }
}

// ---------------------------------------------------------------------------
// F250 — Opt-in Local Telemetry Collector (Sanitized JSON Export)
// ---------------------------------------------------------------------------

export interface TelemetryEvent {
  name: string;
  timestamp: number;
  properties: Record<string, string | number | boolean | null>;
}

export interface LocalTelemetryExport {
  schemaVersion: string;
  exportedAt: string;
  sessionId: string;
  optIn: boolean;
  totalEvents: number;
  eventCounts: Record<string, number>;
  events: TelemetryEvent[];
}

export interface LocalTelemetryOptions {
  enabled?: boolean;
  maxEvents?: number;
  sessionId?: string;
}

const SENSITIVE_KEY_PATTERN =
  /(token|secret|password|passwd|auth|cookie|apikey|api_key|email|bearer|key|credential)/i;
const EMAIL_VALUE_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const SECRET_VALUE_PATTERN = /\b(ghp_[A-Za-z0-9]+|sk-[A-Za-z0-9]+|Bearer\s+[A-Za-z0-9._-]+)\b/g;
const HOME_PATH_PATTERN = /(\/Users\/[^/\s]+|\/home\/[^/\s]+|[A-Za-z]:\\Users\\[^\\\s]+)/g;

function sanitizeValue(key: string, value: unknown): string | number | boolean | null {
  if (SENSITIVE_KEY_PATTERN.test(key)) {
    return '[REDACTED]';
  }
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const scrubbed = value
      .replace(EMAIL_VALUE_PATTERN, '[REDACTED_EMAIL]')
      .replace(SECRET_VALUE_PATTERN, '[REDACTED_SECRET]')
      .replace(HOME_PATH_PATTERN, '<HOME>');
    return scrubbed.length > 256 ? `${scrubbed.slice(0, 253)}...` : scrubbed;
  }
  return '[OMITTED_OBJECT]';
}

function createAnonymousSessionId(): string {
  return `sess-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Privacy-first, opt-in local telemetry collector. Disabled by default.
 * Never transmits data over the network; exports sanitized JSON on user request.
 */
export class LocalTelemetryCollector {
  private enabled: boolean;
  private readonly maxEvents: number;
  private readonly sessionId: string;
  private events: TelemetryEvent[] = [];

  constructor(options: LocalTelemetryOptions = {}) {
    this.enabled = options.enabled ?? false;
    this.maxEvents = options.maxEvents ?? 500;
    this.sessionId = options.sessionId ?? createAnonymousSessionId();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  track(name: string, properties: Record<string, unknown> = {}): boolean {
    if (!this.enabled) return false;

    const sanitizedProps: Record<string, string | number | boolean | null> = {};
    for (const [key, value] of Object.entries(properties)) {
      sanitizedProps[key] = sanitizeValue(key, value);
    }

    this.events.push({
      name: name.trim(),
      timestamp: Date.now(),
      properties: sanitizedProps,
    });

    if (this.events.length > this.maxEvents) {
      this.events.splice(0, this.events.length - this.maxEvents);
    }
    return true;
  }

  getEvents(): TelemetryEvent[] {
    return this.events.map((e) => ({
      ...e,
      properties: { ...e.properties },
    }));
  }

  clear(): void {
    this.events = [];
  }

  exportSanitizedReport(): LocalTelemetryExport {
    const eventCounts: Record<string, number> = {};
    for (const event of this.events) {
      eventCounts[event.name] = (eventCounts[event.name] ?? 0) + 1;
    }

    return {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      sessionId: this.sessionId,
      optIn: this.enabled,
      totalEvents: this.events.length,
      eventCounts,
      events: this.getEvents(),
    };
  }

  exportSanitizedJson(pretty = true): string {
    return JSON.stringify(this.exportSanitizedReport(), null, pretty ? 2 : 0);
  }
}
