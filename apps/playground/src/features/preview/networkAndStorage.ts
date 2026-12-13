/**
 * Network Inspector, Local API Mock Registry, Screenshot & Video Capture,
 * Preview Storage Inspector & A11y Audit
 * Covers Phase 4 features: F086, F087, F090, F091, F094, F098
 */

// ---------------------------------------------------------------------------
// F086 — Network Inspector Store (fetch / XHR)
// ---------------------------------------------------------------------------

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface NetworkRequestEntry {
  id: string;
  method: string;
  url: string;
  transport: 'fetch' | 'xhr';
  status: number;
  statusText?: string;
  durationMs: number;
  startedAt: number;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  requestBody?: unknown;
  responseBody?: unknown;
  mocked?: boolean;
  error?: string;
}

export interface NetworkRequestFilter {
  method?: string;
  search?: string;
  statusGroup?: '2xx' | '3xx' | '4xx' | '5xx' | 'error';
  mockedOnly?: boolean;
}

function normalizeHeaders(
  headers?: HeadersInit | Record<string, string>,
): Record<string, string> {
  if (!headers) return {};
  const result: Record<string, string> = {};
  if (typeof Headers !== 'undefined' && headers instanceof Headers) {
    headers.forEach((value, key) => {
      result[key.toLowerCase()] = value;
    });
    return result;
  }
  if (Array.isArray(headers)) {
    for (const pair of headers) {
      const [key, value] = pair;
      if (key !== undefined && value !== undefined) {
        result[key.toLowerCase()] = value;
      }
    }
    return result;
  }
  for (const [key, value] of Object.entries(headers)) {
    result[key.toLowerCase()] = String(value);
  }
  return result;
}

export class NetworkInspectorStore {
  private entries: NetworkRequestEntry[] = [];
  private sequence = 0;

  constructor(private readonly maxEntries = 300) {}

  recordRequest(
    entry: Omit<NetworkRequestEntry, 'id' | 'startedAt'> & {
      id?: string;
      startedAt?: number;
    },
  ): NetworkRequestEntry {
    this.sequence += 1;
    const created: NetworkRequestEntry = {
      ...entry,
      id: entry.id ?? `net-${this.sequence}`,
      method: entry.method.toUpperCase(),
      startedAt: entry.startedAt ?? Date.now(),
      requestHeaders: { ...entry.requestHeaders },
      responseHeaders: { ...entry.responseHeaders },
    };
    this.entries.push(created);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }
    return created;
  }

  getById(id: string): NetworkRequestEntry | null {
    return this.entries.find((entry) => entry.id === id) ?? null;
  }

  getEntries(filter: NetworkRequestFilter = {}): NetworkRequestEntry[] {
    const search = filter.search?.trim().toLowerCase();
    const methodFilter = filter.method?.trim().toUpperCase();

    return this.entries.filter((entry) => {
      if (methodFilter && methodFilter !== 'ALL' && entry.method !== methodFilter) {
        return false;
      }
      if (filter.mockedOnly && !entry.mocked) {
        return false;
      }
      if (filter.statusGroup) {
        if (filter.statusGroup === 'error' && entry.status !== 0 && !entry.error) {
          return false;
        }
        if (filter.statusGroup === '2xx' && (entry.status < 200 || entry.status >= 300)) {
          return false;
        }
        if (filter.statusGroup === '3xx' && (entry.status < 300 || entry.status >= 400)) {
          return false;
        }
        if (filter.statusGroup === '4xx' && (entry.status < 400 || entry.status >= 500)) {
          return false;
        }
        if (filter.statusGroup === '5xx' && entry.status < 500) {
          return false;
        }
      }
      if (search && !entry.url.toLowerCase().includes(search)) {
        return false;
      }
      return true;
    });
  }

  clear(): void {
    this.entries = [];
  }

  /**
   * Wraps a `fetch` implementation to capture requests/responses and optionally
   * short-circuit matching `/api/*` calls via a `LocalApiMockRegistry`.
   */
  createFetchInterceptor(
    baseFetch: typeof fetch,
    mockRegistry?: LocalApiMockRegistry,
  ): typeof fetch {
    return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (
        init?.method ??
        (typeof input === 'object' && 'method' in input ? input.method : 'GET')
      ).toUpperCase();
      const requestHeaders = normalizeHeaders(init?.headers);
      const startedAt = Date.now();

      if (mockRegistry) {
        const mockResult = await mockRegistry.executeMock(method, url);
        if (mockResult) {
          const durationMs = Math.max(0, Date.now() - startedAt);
          const bodyText =
            typeof mockResult.body === 'string'
              ? mockResult.body
              : JSON.stringify(mockResult.body);
          this.recordRequest({
            method,
            url,
            transport: 'fetch',
            status: mockResult.status,
            statusText: 'Mocked',
            durationMs,
            startedAt,
            requestHeaders,
            responseHeaders: mockResult.headers,
            requestBody: init?.body,
            responseBody: mockResult.body,
            mocked: true,
          });
          return new Response(bodyText, {
            status: mockResult.status,
            headers: mockResult.headers,
          });
        }
      }

      try {
        const response = await baseFetch(input, init);
        const durationMs = Math.max(0, Date.now() - startedAt);
        let responseBody: unknown;
        try {
          const cloned = response.clone();
          const contentType = cloned.headers.get('content-type') ?? '';
          responseBody = contentType.includes('application/json')
            ? await cloned.json()
            : await cloned.text();
        } catch {
          responseBody = undefined;
        }

        this.recordRequest({
          method,
          url,
          transport: 'fetch',
          status: response.status,
          statusText: response.statusText,
          durationMs,
          startedAt,
          requestHeaders,
          responseHeaders: normalizeHeaders(response.headers),
          requestBody: init?.body,
          responseBody,
          mocked: false,
        });
        return response;
      } catch (error) {
        const durationMs = Math.max(0, Date.now() - startedAt);
        this.recordRequest({
          method,
          url,
          transport: 'fetch',
          status: 0,
          durationMs,
          startedAt,
          requestHeaders,
          responseHeaders: {},
          requestBody: init?.body,
          error: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    };
  }
}

// ---------------------------------------------------------------------------
// F087 — Local API Mock Registry (/api/* for Service Worker Interception)
// ---------------------------------------------------------------------------

export interface ApiMockRoute {
  id: string;
  method: HttpMethod | '*';
  pattern: string;
  status: number;
  delayMs: number;
  headers: Record<string, string>;
  responseBody: unknown;
  enabled: boolean;
}

export interface ApiMockRouteInput {
  id?: string;
  method?: HttpMethod | '*';
  pattern: string;
  status?: number;
  delayMs?: number;
  headers?: Record<string, string>;
  responseBody: unknown;
  enabled?: boolean;
}

export interface MockExecutionResult {
  routeId: string;
  status: number;
  headers: Record<string, string>;
  body: unknown;
  params: Record<string, string>;
  delayMs: number;
}

function extractPathname(url: string): string {
  try {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return new URL(url).pathname;
    }
  } catch {
    // Fall through to relative path parsing.
  }
  const [pathname = '/'] = url.split('?');
  return pathname.startsWith('/') ? pathname : `/${pathname}`;
}

function matchApiPattern(
  pattern: string,
  pathname: string,
): { matched: boolean; params: Record<string, string> } {
  const normalizedPattern = pattern.startsWith('/') ? pattern : `/${pattern}`;
  if (normalizedPattern === pathname) {
    return { matched: true, params: {} };
  }

  // Wildcard suffix `/api/*`
  if (normalizedPattern.endsWith('/*')) {
    const prefix = normalizedPattern.slice(0, -1); // keep trailing `/`
    if (pathname.startsWith(prefix)) {
      return { matched: true, params: { '*': pathname.slice(prefix.length) } };
    }
    return { matched: false, params: {} };
  }

  // Param segments `/api/users/:id`
  const patternParts = normalizedPattern.split('/').filter(Boolean);
  const pathParts = pathname.split('/').filter(Boolean);
  if (patternParts.length !== pathParts.length) {
    return { matched: false, params: {} };
  }

  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i += 1) {
    const pPart = patternParts[i];
    const uPart = pathParts[i];
    if (!pPart || !uPart) {
      return { matched: false, params: {} };
    }
    if (pPart.startsWith(':')) {
      params[pPart.slice(1)] = decodeURIComponent(uPart);
    } else if (pPart !== '*' && pPart !== uPart) {
      return { matched: false, params: {} };
    }
  }

  return { matched: true, params };
}

export class LocalApiMockRegistry {
  private readonly routes = new Map<string, ApiMockRoute>();
  private sequence = 0;

  register(input: ApiMockRouteInput): ApiMockRoute {
    const pattern = input.pattern.startsWith('/') ? input.pattern : `/${input.pattern}`;
    if (!pattern.startsWith('/api/')) {
      throw new Error(`Mock route pattern must start with "/api/": received "${pattern}".`);
    }
    this.sequence += 1;
    const id = input.id ?? `mock-${this.sequence}`;
    const route: ApiMockRoute = {
      id,
      method: (input.method ?? 'GET').toUpperCase() as HttpMethod | '*',
      pattern,
      status: input.status ?? 200,
      delayMs: Math.max(0, input.delayMs ?? 0),
      headers: {
        'content-type': 'application/json',
        ...input.headers,
      },
      responseBody: input.responseBody,
      enabled: input.enabled ?? true,
    };
    this.routes.set(id, route);
    return { ...route };
  }

  unregister(id: string): boolean {
    return this.routes.delete(id);
  }

  setEnabled(id: string, enabled: boolean): boolean {
    const route = this.routes.get(id);
    if (!route) return false;
    route.enabled = enabled;
    return true;
  }

  list(): ApiMockRoute[] {
    return Array.from(this.routes.values()).map((route) => ({
      ...route,
      headers: { ...route.headers },
    }));
  }

  clear(): void {
    this.routes.clear();
  }

  match(
    method: string,
    url: string,
  ): { route: ApiMockRoute; params: Record<string, string> } | null {
    const upperMethod = method.toUpperCase();
    const pathname = extractPathname(url);

    for (const route of this.routes.values()) {
      if (!route.enabled) continue;
      if (route.method !== '*' && route.method !== upperMethod) continue;
      const result = matchApiPattern(route.pattern, pathname);
      if (result.matched) {
        return { route, params: result.params };
      }
    }
    return null;
  }

  async executeMock(method: string, url: string): Promise<MockExecutionResult | null> {
    const matched = this.match(method, url);
    if (!matched) return null;

    const { route, params } = matched;
    if (route.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, route.delayMs));
    }

    return {
      routeId: route.id,
      status: route.status,
      headers: { ...route.headers },
      body: route.responseBody,
      params,
      delayMs: route.delayMs,
    };
  }

  serializeForServiceWorker(): {
    type: 'PRISMVUE_SYNC_API_MOCKS';
    routes: ApiMockRoute[];
  } {
    return {
      type: 'PRISMVUE_SYNC_API_MOCKS',
      routes: this.list().filter((route) => route.enabled),
    };
  }
}

// ---------------------------------------------------------------------------
// F090 — Preview Screenshot Capture (PNG / dataURL with optional frame)
// ---------------------------------------------------------------------------

export type ScreenshotFrameStyle = 'none' | 'browser' | 'mobile' | 'desktop';

export interface ScreenshotCaptureOptions {
  width?: number;
  height?: number;
  frame?: ScreenshotFrameStyle;
  title?: string;
  backgroundColor?: string;
  captureSource?: () => Promise<string> | string;
}

export interface ScreenshotCaptureResult {
  dataUrl: string;
  mimeType: 'image/png';
  width: number;
  height: number;
  frame: ScreenshotFrameStyle;
  timestamp: number;
}

// Valid 1x1 transparent PNG base64 used when running in headless/non-canvas environments.
const FALLBACK_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

export async function capturePreviewScreenshot(
  options: ScreenshotCaptureOptions = {},
): Promise<ScreenshotCaptureResult> {
  const frame: ScreenshotFrameStyle = options.frame ?? 'none';
  const width = Math.max(1, Math.round(options.width ?? 1280));
  const height = Math.max(1, Math.round(options.height ?? 800));
  const frameHeaderHeight = frame === 'browser' ? 36 : frame === 'mobile' ? 28 : frame === 'desktop' ? 24 : 0;
  const totalHeight = height + frameHeaderHeight;

  if (options.captureSource) {
    const raw = await options.captureSource();
    const dataUrl = raw.startsWith('data:image/')
      ? raw
      : `data:image/png;base64,${raw}`;
    return {
      dataUrl,
      mimeType: 'image/png',
      width,
      height: totalHeight,
      frame,
      timestamp: Date.now(),
    };
  }

  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = totalHeight;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = options.backgroundColor ?? '#0f172a';
      ctx.fillRect(0, 0, width, totalHeight);

      if (frameHeaderHeight > 0) {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, 0, width, frameHeaderHeight);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '12px sans-serif';
        ctx.fillText(options.title ?? 'PrismVue Preview', 14, Math.round(frameHeaderHeight / 2) + 4);
      }

      const dataUrl = canvas.toDataURL('image/png');
      return {
        dataUrl,
        mimeType: 'image/png',
        width,
        height: totalHeight,
        frame,
        timestamp: Date.now(),
      };
    }
  }

  return {
    dataUrl: FALLBACK_PNG_DATA_URL,
    mimeType: 'image/png',
    width,
    height: totalHeight,
    frame,
    timestamp: Date.now(),
  };
}

// ---------------------------------------------------------------------------
// F091 — Preview Video Recorder (WebM via MediaRecorder)
// ---------------------------------------------------------------------------

export type VideoRecorderState = 'idle' | 'recording' | 'paused' | 'stopped';

export interface MediaRecorderLike {
  readonly state: string;
  readonly mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((event: { error?: Error }) => void) | null;
  start(timeslice?: number): void;
  stop(): void;
  pause?(): void;
  resume?(): void;
}

export type MediaRecorderFactory = (
  stream: MediaStream,
  options: { mimeType: string },
) => MediaRecorderLike;

export interface RecordedVideoResult {
  blob: Blob;
  mimeType: string;
  sizeBytes: number;
  durationMs: number;
  filename: string;
  createdAt: number;
}

export class PreviewVideoRecorder {
  private recorder: MediaRecorderLike | null = null;
  private state: VideoRecorderState = 'idle';
  private chunks: Blob[] = [];
  private startedAt = 0;
  private mimeType = 'video/webm;codecs=vp9';

  constructor(private readonly recorderFactory?: MediaRecorderFactory) {}

  getState(): VideoRecorderState {
    return this.state;
  }

  start(
    stream: MediaStream,
    options: { mimeType?: string; timesliceMs?: number } = {},
  ): void {
    if (this.state === 'recording' || this.state === 'paused') {
      throw new Error('Video recorder is already active.');
    }

    this.mimeType = options.mimeType ?? 'video/webm;codecs=vp9';
    this.chunks = [];
    this.startedAt = Date.now();

    if (this.recorderFactory) {
      this.recorder = this.recorderFactory(stream, { mimeType: this.mimeType });
    } else if (typeof MediaRecorder !== 'undefined') {
      const supportedMime = MediaRecorder.isTypeSupported(this.mimeType)
        ? this.mimeType
        : 'video/webm';
      this.mimeType = supportedMime;
      this.recorder = new MediaRecorder(stream, {
        mimeType: supportedMime,
      }) as unknown as MediaRecorderLike;
    } else {
      throw new Error('MediaRecorder API is not available in this environment.');
    }

    this.recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    this.recorder.start(options.timesliceMs);
    this.state = 'recording';
  }

  pause(): void {
    if (this.state !== 'recording' || !this.recorder) return;
    this.recorder.pause?.();
    this.state = 'paused';
  }

  resume(): void {
    if (this.state !== 'paused' || !this.recorder) return;
    this.recorder.resume?.();
    this.state = 'recording';
  }

  async stop(filenamePrefix = 'prismvue-preview'): Promise<RecordedVideoResult> {
    if (!this.recorder || (this.state !== 'recording' && this.state !== 'paused')) {
      throw new Error('Video recorder is not currently recording.');
    }

    const activeRecorder = this.recorder;
    const durationMs = Math.max(0, Date.now() - this.startedAt);

    await new Promise<void>((resolve, reject) => {
      activeRecorder.onstop = () => resolve();
      activeRecorder.onerror = (event) =>
        reject(event.error ?? new Error('MediaRecorder failed while stopping.'));
      activeRecorder.stop();
    });

    const blob = new Blob(this.chunks, { type: this.mimeType });
    const createdAt = Date.now();
    this.state = 'stopped';
    this.recorder = null;

    return {
      blob,
      mimeType: this.mimeType,
      sizeBytes: blob.size,
      durationMs,
      filename: `${filenamePrefix}-${createdAt}.webm`,
      createdAt,
    };
  }

  createDownloadMetadata(result: RecordedVideoResult): {
    filename: string;
    mimeType: string;
    sizeBytes: number;
    objectUrl: string | null;
  } {
    const objectUrl =
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(result.blob)
        : null;
    return {
      filename: result.filename,
      mimeType: result.mimeType,
      sizeBytes: result.sizeBytes,
      objectUrl,
    };
  }
}

// ---------------------------------------------------------------------------
// F094 — Preview Storage Inspector (localStorage, sessionStorage & cookies)
// ---------------------------------------------------------------------------

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear(): void;
  key(index: number): string | null;
  readonly length: number;
}

export interface PreviewCookie {
  name: string;
  value: string;
  path?: string;
  domain?: string;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
  expires?: string;
}

export interface PreviewStorageSnapshot {
  localStorage: Record<string, string>;
  sessionStorage: Record<string, string>;
  cookies: PreviewCookie[];
}

class InMemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) ?? null) : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }

  key(index: number): string | null {
    const keys = Array.from(this.map.keys());
    return keys[index] ?? null;
  }
}

function readAllStorage(storage: StorageLike): Record<string, string> {
  const entries: Record<string, string> = {};
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i);
    if (k !== null) {
      const value = storage.getItem(k);
      if (value !== null) {
        entries[k] = value;
      }
    }
  }
  return entries;
}

export function parseCookieString(rawCookieHeader: string): PreviewCookie[] {
  if (!rawCookieHeader.trim()) return [];
  const cookies: PreviewCookie[] = [];
  for (const part of rawCookieHeader.split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const name = trimmed.slice(0, eqIndex).trim();
    const value = decodeURIComponent(trimmed.slice(eqIndex + 1).trim());
    cookies.push({ name, value, path: '/' });
  }
  return cookies;
}

export class PreviewStorageInspector {
  private readonly local: StorageLike;
  private readonly session: StorageLike;
  private readonly cookies = new Map<string, PreviewCookie>();

  constructor(options?: {
    localStorage?: StorageLike;
    sessionStorage?: StorageLike;
    initialCookieHeader?: string;
  }) {
    this.local = options?.localStorage ?? new InMemoryStorage();
    this.session = options?.sessionStorage ?? new InMemoryStorage();
    if (options?.initialCookieHeader) {
      for (const cookie of parseCookieString(options.initialCookieHeader)) {
        this.cookies.set(cookie.name, cookie);
      }
    }
  }

  getLocalStorage(): Record<string, string> {
    return readAllStorage(this.local);
  }

  setLocalStorageItem(key: string, value: string): void {
    this.local.setItem(key, value);
  }

  removeLocalStorageItem(key: string): void {
    this.local.removeItem(key);
  }

  clearLocalStorage(): void {
    this.local.clear();
  }

  getSessionStorage(): Record<string, string> {
    return readAllStorage(this.session);
  }

  setSessionStorageItem(key: string, value: string): void {
    this.session.setItem(key, value);
  }

  removeSessionStorageItem(key: string): void {
    this.session.removeItem(key);
  }

  clearSessionStorage(): void {
    this.session.clear();
  }

  getCookies(): PreviewCookie[] {
    return Array.from(this.cookies.values()).map((cookie) => ({ ...cookie }));
  }

  setCookie(cookie: PreviewCookie): void {
    this.cookies.set(cookie.name, {
      path: '/',
      ...cookie,
    });
  }

  deleteCookie(name: string): boolean {
    return this.cookies.delete(name);
  }

  clearCookies(): void {
    this.cookies.clear();
  }

  getSnapshot(): PreviewStorageSnapshot {
    return {
      localStorage: this.getLocalStorage(),
      sessionStorage: this.getSessionStorage(),
      cookies: this.getCookies(),
    };
  }

  clearAll(): void {
    this.clearLocalStorage();
    this.clearSessionStorage();
    this.clearCookies();
  }
}

// ---------------------------------------------------------------------------
// F098 — Preview Accessibility (A11y) Audit
// ---------------------------------------------------------------------------

export type A11yIssueSeverity = 'critical' | 'serious' | 'moderate' | 'minor';

export type A11yIssueCategory =
  | 'contrast'
  | 'alt-text'
  | 'headings'
  | 'form-labels'
  | 'landmarks';

export interface A11yIssue {
  id: string;
  category: A11yIssueCategory;
  severity: A11yIssueSeverity;
  message: string;
  element: string;
  recommendation: string;
}

export interface A11yColorPairInput {
  selector: string;
  foreground: string;
  background: string;
  isLargeText?: boolean;
}

export interface A11yAuditInput {
  html: string;
  colorPairs?: A11yColorPairInput[];
}

export interface A11yAuditResult {
  score: number;
  passed: boolean;
  totalIssues: number;
  summary: Record<A11yIssueSeverity, number>;
  issues: A11yIssue[];
  auditedAt: number;
}

const SEVERITY_DEDUCTION: Readonly<Record<A11yIssueSeverity, number>> = {
  critical: 20,
  serious: 12,
  moderate: 6,
  minor: 3,
};

function parseCssColor(color: string): [number, number, number] | null {
  const trimmed = color.trim().toLowerCase();

  // Hex #rgb or #rrggbb
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(trimmed);
  if (hexMatch && hexMatch[1]) {
    const hex = hexMatch[1];
    if (hex.length === 3) {
      const r = Number.parseInt(hex.charAt(0) + hex.charAt(0), 16);
      const g = Number.parseInt(hex.charAt(1) + hex.charAt(1), 16);
      const b = Number.parseInt(hex.charAt(2) + hex.charAt(2), 16);
      return [r, g, b];
    }
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    return [r, g, b];
  }

  // rgb(r, g, b) / rgba(r, g, b, a)
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(trimmed);
  if (rgbMatch && rgbMatch[1] && rgbMatch[2] && rgbMatch[3]) {
    return [
      Number.parseInt(rgbMatch[1], 10),
      Number.parseInt(rgbMatch[2], 10),
      Number.parseInt(rgbMatch[3], 10),
    ];
  }

  return null;
}

function relativeLuminance(rgb: [number, number, number]): number {
  const toLinear = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = rgb;
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function computeContrastRatio(foreground: string, background: string): number | null {
  const fg = parseCssColor(foreground);
  const bg = parseCssColor(background);
  if (!fg || !bg) return null;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function runPreviewA11yAudit(
  input: string | A11yAuditInput,
): A11yAuditResult {
  const html = typeof input === 'string' ? input : input.html;
  const colorPairs: A11yColorPairInput[] =
    typeof input === 'string' ? [] : [...(input.colorPairs ?? [])];

  const issues: A11yIssue[] = [];
  let issueSeq = 0;
  const pushIssue = (issue: Omit<A11yIssue, 'id'>) => {
    issueSeq += 1;
    issues.push({ id: `a11y-${issueSeq}`, ...issue });
  };

  // 1. Check <img> elements missing alt attribute
  const imgRegex = /<img\b([^>]*)>/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgRegex.exec(html)) !== null) {
    const attrs = imgMatch[1] ?? '';
    if (!/\balt\s*=/i.test(attrs)) {
      pushIssue({
        category: 'alt-text',
        severity: 'critical',
        message: 'Image element is missing an alt attribute.',
        element: imgMatch[0],
        recommendation: 'Add a descriptive alt="..." attribute (or alt="" for decorative images).',
      });
    }
  }

  // 2. Check heading hierarchy
  const headingRegex = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let headingMatch: RegExpExecArray | null;
  let previousLevel = 0;
  let h1Count = 0;
  while ((headingMatch = headingRegex.exec(html)) !== null) {
    const level = Number.parseInt(headingMatch[1] ?? '1', 10);
    const innerText = (headingMatch[2] ?? '').replace(/<[^>]+>/g, '').trim();
    if (level === 1) {
      h1Count += 1;
    }
    if (!innerText) {
      pushIssue({
        category: 'headings',
        severity: 'serious',
        message: `Empty <h${level}> heading element.`,
        element: headingMatch[0],
        recommendation: 'Provide visible text inside heading elements or remove empty headings.',
      });
    }
    if (previousLevel > 0 && level > previousLevel + 1) {
      pushIssue({
        category: 'headings',
        severity: 'moderate',
        message: `Skipped heading level from <h${previousLevel}> to <h${level}>.`,
        element: headingMatch[0],
        recommendation: `Use <h${previousLevel + 1}> to preserve sequential heading hierarchy.`,
      });
    }
    previousLevel = level;
  }

  if (h1Count > 1) {
    pushIssue({
      category: 'headings',
      severity: 'minor',
      message: `Document contains ${h1Count} <h1> elements.`,
      element: '<h1>',
      recommendation: 'Use a single primary <h1> per page view.',
    });
  }

  // 3. Check form controls for accessible labels
  const labelForIds = new Set<string>();
  const labelForRegex = /<label\b[^>]*\bfor\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let labelMatch: RegExpExecArray | null;
  while ((labelMatch = labelForRegex.exec(html)) !== null) {
    if (labelMatch[1]) {
      labelForIds.add(labelMatch[1]);
    }
  }

  const controlRegex = /<(input|select|textarea)\b([^>]*)>/gi;
  let controlMatch: RegExpExecArray | null;
  while ((controlMatch = controlRegex.exec(html)) !== null) {
    const tag = (controlMatch[1] ?? 'input').toLowerCase();
    const attrs = controlMatch[2] ?? '';

    if (tag === 'input') {
      const typeMatch = /\btype\s*=\s*["']([^"']+)["']/i.exec(attrs);
      const inputType = typeMatch?.[1]?.toLowerCase() ?? 'text';
      if (['hidden', 'submit', 'button', 'reset', 'image'].includes(inputType)) {
        continue;
      }
    }

    const hasAriaLabel = /\baria-label(?:ledby)?\s*=\s*["'][^"']+["']/i.test(attrs);
    const idMatch = /\bid\s*=\s*["']([^"']+)["']/i.exec(attrs);
    const hasLinkedLabel = Boolean(idMatch?.[1] && labelForIds.has(idMatch[1]));

    if (!hasAriaLabel && !hasLinkedLabel) {
      pushIssue({
        category: 'form-labels',
        severity: 'serious',
        message: `Form <${tag}> control is missing an associated <label> or aria-label.`,
        element: controlMatch[0],
        recommendation: 'Associate a <label for="id"> or add aria-label to the form control.',
      });
    }
  }

  // 4. Check landmarks (<main> or role="main")
  const hasMainLandmark =
    /<main\b/i.test(html) || /\brole\s*=\s*["']main["']/i.test(html);
  if (html.trim().length > 0 && !hasMainLandmark) {
    pushIssue({
      category: 'landmarks',
      severity: 'moderate',
      message: 'Page is missing a <main> landmark region.',
      element: 'document',
      recommendation: 'Wrap primary page content in a <main> element or role="main".',
    });
  }

  // 5. Extract inline style color/background-color pairs and audit WCAG contrast
  const styleRegex = /<([a-z0-9-]+)\b[^>]*\bstyle\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let styleMatch: RegExpExecArray | null;
  while ((styleMatch = styleRegex.exec(html)) !== null) {
    const tag = styleMatch[1] ?? 'element';
    const styleBody = styleMatch[2] ?? '';
    const fgMatch = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(styleBody);
    const bgMatch = /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i.exec(styleBody);
    if (fgMatch?.[1] && bgMatch?.[1]) {
      colorPairs.push({
        selector: `<${tag}>`,
        foreground: fgMatch[1].trim(),
        background: bgMatch[1].trim(),
      });
    }
  }

  for (const pair of colorPairs) {
    const ratio = computeContrastRatio(pair.foreground, pair.background);
    if (ratio === null) continue;
    const minRequired = pair.isLargeText ? 3.0 : 4.5;
    if (ratio < minRequired) {
      pushIssue({
        category: 'contrast',
        severity: 'serious',
        message: `Insufficient color contrast (${ratio}:1) on ${pair.selector}; minimum required is ${minRequired}:1.`,
        element: pair.selector,
        recommendation: 'Increase foreground/background luminance contrast to meet WCAG AA.',
      });
    }
  }

  const summary: Record<A11yIssueSeverity, number> = {
    critical: 0,
    serious: 0,
    moderate: 0,
    minor: 0,
  };

  let deductions = 0;
  for (const issue of issues) {
    summary[issue.severity] += 1;
    deductions += SEVERITY_DEDUCTION[issue.severity];
  }

  const score = Math.max(0, 100 - deductions);
  return {
    score,
    passed: issues.length === 0,
    totalIssues: issues.length,
    summary,
    issues,
    auditedAt: Date.now(),
  };
}
