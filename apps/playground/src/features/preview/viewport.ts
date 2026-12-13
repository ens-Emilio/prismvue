/**
 * Preview Viewport, Navigation, Emulation & Health Controls
 * Covers Phase 4 features: F076, F077, F078, F079, F088, F089, F095, F096, F097, F100
 */

// ---------------------------------------------------------------------------
// F076 — Preview URL Bar & Vue Router Navigation History
// ---------------------------------------------------------------------------

export interface PreviewUrlBarSnapshot {
  currentUrl: string;
  history: readonly string[];
  index: number;
  canGoBack: boolean;
  canGoForward: boolean;
  reloadCount: number;
}

export type PreviewUrlBarListener = (
  snapshot: PreviewUrlBarSnapshot,
  action: 'navigate' | 'back' | 'forward' | 'reload' | 'replace' | 'reset',
) => void;

export function normalizePreviewRoute(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '/';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export class PreviewUrlBarController {
  private entries: string[];
  private currentIndex: number;
  private reloadCount = 0;
  private readonly listeners = new Set<PreviewUrlBarListener>();

  constructor(initialUrl = '/') {
    this.entries = [normalizePreviewRoute(initialUrl)];
    this.currentIndex = 0;
  }

  get currentUrl(): string {
    return this.entries[this.currentIndex] ?? '/';
  }

  get history(): readonly string[] {
    return [...this.entries];
  }

  get index(): number {
    return this.currentIndex;
  }

  get canGoBack(): boolean {
    return this.currentIndex > 0;
  }

  get canGoForward(): boolean {
    return this.currentIndex < this.entries.length - 1;
  }

  getSnapshot(): PreviewUrlBarSnapshot {
    return {
      currentUrl: this.currentUrl,
      history: this.history,
      index: this.currentIndex,
      canGoBack: this.canGoBack,
      canGoForward: this.canGoForward,
      reloadCount: this.reloadCount,
    };
  }

  navigate(url: string): string {
    const normalized = normalizePreviewRoute(url);
    if (normalized === this.currentUrl) {
      return normalized;
    }
    this.entries = this.entries.slice(0, this.currentIndex + 1);
    this.entries.push(normalized);
    this.currentIndex = this.entries.length - 1;
    this.notify('navigate');
    return normalized;
  }

  replace(url: string): string {
    const normalized = normalizePreviewRoute(url);
    this.entries[this.currentIndex] = normalized;
    this.notify('replace');
    return normalized;
  }

  back(): string | null {
    if (!this.canGoBack) return null;
    this.currentIndex -= 1;
    this.notify('back');
    return this.currentUrl;
  }

  forward(): string | null {
    if (!this.canGoForward) return null;
    this.currentIndex += 1;
    this.notify('forward');
    return this.currentUrl;
  }

  reload(): string {
    this.reloadCount += 1;
    this.notify('reload');
    return this.currentUrl;
  }

  reset(initialUrl = '/'): void {
    this.entries = [normalizePreviewRoute(initialUrl)];
    this.currentIndex = 0;
    this.reloadCount = 0;
    this.notify('reset');
  }

  subscribe(listener: PreviewUrlBarListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(
    action: 'navigate' | 'back' | 'forward' | 'reload' | 'replace' | 'reset',
  ): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot, action);
    }
  }
}

// ---------------------------------------------------------------------------
// F077 — Responsive Viewport Presets & Rotation
// ---------------------------------------------------------------------------

export type ViewportPresetId =
  | 'mobile-s'
  | 'mobile-m'
  | 'mobile-l'
  | 'tablet'
  | 'desktop'
  | 'custom';

export interface ViewportDimensions {
  width: number;
  height: number;
  orientation?: 'portrait' | 'landscape';
}

export interface ViewportPreset extends ViewportDimensions {
  id: ViewportPresetId;
  label: string;
  deviceScaleFactor: number;
  isMobile: boolean;
}

export const VIEWPORT_PRESETS: readonly ViewportPreset[] = Object.freeze([
  {
    id: 'mobile-s',
    label: 'Mobile S',
    width: 320,
    height: 568,
    orientation: 'portrait',
    deviceScaleFactor: 2,
    isMobile: true,
  },
  {
    id: 'mobile-m',
    label: 'Mobile M',
    width: 375,
    height: 667,
    orientation: 'portrait',
    deviceScaleFactor: 2,
    isMobile: true,
  },
  {
    id: 'mobile-l',
    label: 'Mobile L',
    width: 425,
    height: 812,
    orientation: 'portrait',
    deviceScaleFactor: 3,
    isMobile: true,
  },
  {
    id: 'tablet',
    label: 'Tablet',
    width: 768,
    height: 1024,
    orientation: 'portrait',
    deviceScaleFactor: 2,
    isMobile: true,
  },
  {
    id: 'desktop',
    label: 'Desktop',
    width: 1280,
    height: 800,
    orientation: 'landscape',
    deviceScaleFactor: 1,
    isMobile: false,
  },
  {
    id: 'custom',
    label: 'Custom',
    width: 1024,
    height: 768,
    orientation: 'landscape',
    deviceScaleFactor: 1,
    isMobile: false,
  },
]);

export function getViewportPreset(id: ViewportPresetId): ViewportPreset {
  const found = VIEWPORT_PRESETS.find((preset) => preset.id === id);
  return found ?? VIEWPORT_PRESETS[4]!;
}

export function createCustomViewport(width: number, height: number): ViewportPreset {
  const safeWidth = Math.max(160, Math.round(width));
  const safeHeight = Math.max(160, Math.round(height));
  return {
    id: 'custom',
    label: `Custom (${safeWidth}×${safeHeight})`,
    width: safeWidth,
    height: safeHeight,
    orientation: safeWidth >= safeHeight ? 'landscape' : 'portrait',
    deviceScaleFactor: 1,
    isMobile: safeWidth <= 768,
  };
}

export function rotateViewport<T extends ViewportDimensions>(viewport: T): T {
  const nextWidth = viewport.height;
  const nextHeight = viewport.width;
  return {
    ...viewport,
    width: nextWidth,
    height: nextHeight,
    orientation: nextWidth >= nextHeight ? 'landscape' : 'portrait',
  };
}

// ---------------------------------------------------------------------------
// F078 — Preview Zoom Levels & Fit Calculation
// ---------------------------------------------------------------------------

export type ZoomLevel = 50 | 75 | 100 | 125 | 'fit';

export const ZOOM_LEVELS: readonly ZoomLevel[] = Object.freeze([
  50,
  75,
  100,
  125,
  'fit',
]);

export interface FitZoomOptions {
  padding?: number;
  minScale?: number;
  maxScale?: number;
}

/**
 * Computes the scale factor (e.g. 0.75 = 75%) so that a viewport of
 * `viewportWidth x viewportHeight` fits inside `containerWidth x containerHeight`.
 */
export function computeFitZoom(
  containerWidth: number,
  containerHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  options: FitZoomOptions = {},
): number {
  const padding = Math.max(0, options.padding ?? 24);
  const minScale = options.minScale ?? 0.1;
  const maxScale = options.maxScale ?? 1;

  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return 1;
  }

  const availableWidth = Math.max(1, containerWidth - padding * 2);
  const availableHeight = Math.max(1, containerHeight - padding * 2);

  const scaleX = availableWidth / viewportWidth;
  const scaleY = availableHeight / viewportHeight;
  const rawScale = Math.min(scaleX, scaleY);
  const clamped = Math.min(maxScale, Math.max(minScale, rawScale));

  return Number(clamped.toFixed(4));
}

export function resolveZoomScale(
  level: ZoomLevel,
  containerWidth: number,
  containerHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  options?: FitZoomOptions,
): number {
  if (level === 'fit') {
    return computeFitZoom(
      containerWidth,
      containerHeight,
      viewportWidth,
      viewportHeight,
      options,
    );
  }
  return level / 100;
}

// ---------------------------------------------------------------------------
// F079 — Pop-out Preview Window Synchronization via BroadcastChannel
// ---------------------------------------------------------------------------

export type PopoutMessageType =
  | 'hmr-update'
  | 'route-change'
  | 'state-sync'
  | 'media-emulation'
  | 'hard-reset'
  | 'ping'
  | 'pong';

export interface PopoutPreviewMessage<TPayload = unknown> {
  type: PopoutMessageType;
  senderId: string;
  timestamp: number;
  payload?: TPayload;
}

export interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
}

export type BroadcastChannelFactory = (channelName: string) => BroadcastChannelLike;

const inMemoryChannelBus = new Map<string, Set<InMemoryBroadcastChannel>>();

class InMemoryBroadcastChannel implements BroadcastChannelLike {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  private closed = false;

  constructor(private readonly name: string) {
    let peers = inMemoryChannelBus.get(name);
    if (!peers) {
      peers = new Set();
      inMemoryChannelBus.set(name, peers);
    }
    peers.add(this);
  }

  postMessage(message: unknown): void {
    if (this.closed) return;
    const peers = inMemoryChannelBus.get(this.name);
    if (!peers) return;
    for (const peer of peers) {
      if (peer !== this && !peer.closed && peer.onmessage) {
        peer.onmessage({ data: message });
      }
    }
  }

  close(): void {
    this.closed = true;
    const peers = inMemoryChannelBus.get(this.name);
    if (peers) {
      peers.delete(this);
      if (peers.size === 0) {
        inMemoryChannelBus.delete(this.name);
      }
    }
  }
}

export function createDefaultBroadcastChannel(channelName: string): BroadcastChannelLike {
  if (typeof BroadcastChannel !== 'undefined') {
    return new BroadcastChannel(channelName) as unknown as BroadcastChannelLike;
  }
  return new InMemoryBroadcastChannel(channelName);
}

export class PopoutPreviewChannel {
  readonly channelName: string;
  readonly senderId: string;
  private channel: BroadcastChannelLike | null;
  private readonly handlers = new Set<(message: PopoutPreviewMessage) => void>();

  constructor(
    channelName = 'prismvue-preview-sync',
    options?: {
      senderId?: string;
      channelFactory?: BroadcastChannelFactory;
    },
  ) {
    this.channelName = channelName;
    this.senderId =
      options?.senderId ?? `preview-${Math.random().toString(36).slice(2, 10)}`;
    const factory = options?.channelFactory ?? createDefaultBroadcastChannel;
    this.channel = factory(channelName);
    this.channel.onmessage = (event) => {
      const data = event.data as PopoutPreviewMessage | undefined;
      if (!data || typeof data !== 'object' || data.senderId === this.senderId) {
        return;
      }
      for (const handler of this.handlers) {
        handler(data);
      }
    };
  }

  get isOpen(): boolean {
    return this.channel !== null;
  }

  send<TPayload = unknown>(type: PopoutMessageType, payload?: TPayload): PopoutPreviewMessage<TPayload> {
    if (!this.channel) {
      throw new Error(`PopoutPreviewChannel "${this.channelName}" is closed.`);
    }
    const message: PopoutPreviewMessage<TPayload> = {
      type,
      senderId: this.senderId,
      timestamp: Date.now(),
      payload,
    };
    this.channel.postMessage(message);
    return message;
  }

  broadcastHmrUpdate(payload: {
    modulePath: string;
    latencyMs?: number;
    version?: number;
  }): PopoutPreviewMessage {
    return this.send('hmr-update', payload);
  }

  broadcastRouteChange(url: string): PopoutPreviewMessage {
    return this.send('route-change', { url: normalizePreviewRoute(url) });
  }

  onMessage(handler: (message: PopoutPreviewMessage) => void): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  close(): void {
    if (!this.channel) return;
    this.channel.onmessage = null;
    this.channel.close();
    this.channel = null;
    this.handlers.clear();
  }
}

// ---------------------------------------------------------------------------
// F088 — Network Throttle Profiles
// ---------------------------------------------------------------------------

export type NetworkThrottleProfileId = 'online' | 'fast-3g' | 'slow-3g' | 'offline';

export interface NetworkThrottleProfile {
  id: NetworkThrottleProfileId;
  label: string;
  offline: boolean;
  latencyMs: number;
  downloadThroughputBps: number;
  uploadThroughputBps: number;
}

export const NETWORK_THROTTLE_PROFILES: Readonly<
  Record<NetworkThrottleProfileId, NetworkThrottleProfile>
> = Object.freeze({
  online: {
    id: 'online',
    label: 'Online (No throttling)',
    offline: false,
    latencyMs: 0,
    downloadThroughputBps: Number.POSITIVE_INFINITY,
    uploadThroughputBps: Number.POSITIVE_INFINITY,
  },
  'fast-3g': {
    id: 'fast-3g',
    label: 'Fast 3G',
    offline: false,
    latencyMs: 150,
    downloadThroughputBps: 180_000,
    uploadThroughputBps: 84_000,
  },
  'slow-3g': {
    id: 'slow-3g',
    label: 'Slow 3G',
    offline: false,
    latencyMs: 400,
    downloadThroughputBps: 50_000,
    uploadThroughputBps: 25_000,
  },
  offline: {
    id: 'offline',
    label: 'Offline',
    offline: true,
    latencyMs: 0,
    downloadThroughputBps: 0,
    uploadThroughputBps: 0,
  },
});

export function computeThrottledDelayMs(
  profileId: NetworkThrottleProfileId,
  payloadBytes = 0,
): number {
  const profile = NETWORK_THROTTLE_PROFILES[profileId];
  if (profile.offline) {
    return Number.POSITIVE_INFINITY;
  }
  if (!Number.isFinite(profile.downloadThroughputBps) || profile.downloadThroughputBps <= 0) {
    return profile.latencyMs;
  }
  const transferMs = (Math.max(0, payloadBytes) / profile.downloadThroughputBps) * 1000;
  return Math.round(profile.latencyMs + transferMs);
}

// ---------------------------------------------------------------------------
// F089 — Media Query Emulation (Color Scheme & Reduced Motion)
// ---------------------------------------------------------------------------

export type ColorSchemeEmulation = 'dark' | 'light' | 'system';

export interface MediaEmulationState {
  prefersColorScheme: ColorSchemeEmulation;
  prefersReducedMotion: boolean;
}

export const DEFAULT_MEDIA_EMULATION_STATE: Readonly<MediaEmulationState> = Object.freeze({
  prefersColorScheme: 'system',
  prefersReducedMotion: false,
});

export function createMediaEmulationState(
  overrides: Partial<MediaEmulationState> = {},
): MediaEmulationState {
  return {
    ...DEFAULT_MEDIA_EMULATION_STATE,
    ...overrides,
  };
}

export function buildMediaEmulationOverrides(state: MediaEmulationState): {
  colorSchemeClass: 'dark' | 'light' | null;
  reducedMotionAttribute: 'reduce' | 'no-preference';
  mediaQueries: Record<string, boolean>;
} {
  return {
    colorSchemeClass:
      state.prefersColorScheme === 'system' ? null : state.prefersColorScheme,
    reducedMotionAttribute: state.prefersReducedMotion ? 'reduce' : 'no-preference',
    mediaQueries: {
      '(prefers-color-scheme: dark)': state.prefersColorScheme === 'dark',
      '(prefers-color-scheme: light)': state.prefersColorScheme === 'light',
      '(prefers-reduced-motion: reduce)': state.prefersReducedMotion,
    },
  };
}

// ---------------------------------------------------------------------------
// F095 — Hard Reset Controller (Iframe + Service Worker Cache + Restart)
// ---------------------------------------------------------------------------

export interface HardResetHooks {
  clearCaches?: () => Promise<number>;
  unregisterServiceWorkers?: () => Promise<number>;
  clearStorage?: () => Promise<void> | void;
  resetIframe?: () => Promise<void> | void;
  onAfterReset?: (result: HardResetResult) => void;
}

export interface HardResetResult {
  clearedCaches: number;
  unregisteredWorkers: number;
  storageCleared: boolean;
  restarted: boolean;
  timestamp: number;
  durationMs: number;
}

export class HardResetController {
  private resetting = false;
  private lastResetAt: number | null = null;

  constructor(private readonly hooks: HardResetHooks = {}) {}

  get isResetting(): boolean {
    return this.resetting;
  }

  get lastResetTimestamp(): number | null {
    return this.lastResetAt;
  }

  async hardReset(options: { clearStorage?: boolean } = {}): Promise<HardResetResult> {
    if (this.resetting) {
      throw new Error('A hard reset is already in progress.');
    }

    const startedAt = Date.now();
    this.resetting = true;

    try {
      const clearedCaches = await this.performClearCaches();
      const unregisteredWorkers = await this.performUnregisterServiceWorkers();

      let storageCleared = false;
      if (options.clearStorage !== false && this.hooks.clearStorage) {
        await this.hooks.clearStorage();
        storageCleared = true;
      }

      if (this.hooks.resetIframe) {
        await this.hooks.resetIframe();
      }

      const timestamp = Date.now();
      this.lastResetAt = timestamp;
      const result: HardResetResult = {
        clearedCaches,
        unregisteredWorkers,
        storageCleared,
        restarted: true,
        timestamp,
        durationMs: Math.max(0, timestamp - startedAt),
      };

      this.hooks.onAfterReset?.(result);
      return result;
    } finally {
      this.resetting = false;
    }
  }

  private async performClearCaches(): Promise<number> {
    if (this.hooks.clearCaches) {
      return this.hooks.clearCaches();
    }
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      return keys.length;
    }
    return 0;
  }

  private async performUnregisterServiceWorkers(): Promise<number> {
    if (this.hooks.unregisterServiceWorkers) {
      return this.hooks.unregisterServiceWorkers();
    }
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
      return registrations.length;
    }
    return 0;
  }
}

// ---------------------------------------------------------------------------
// F096 & F097 — Preview Mode State (Fullscreen Preview-Only & Dual Preview)
// ---------------------------------------------------------------------------

export interface PreviewModeState {
  previewOnly: boolean;
  dualPreview: boolean;
  dualViewports: {
    mobile: ViewportPreset;
    desktop: ViewportPreset;
  };
}

export function createPreviewModeState(
  overrides: Partial<PreviewModeState> = {},
): PreviewModeState {
  return {
    previewOnly: overrides.previewOnly ?? false,
    dualPreview: overrides.dualPreview ?? false,
    dualViewports: overrides.dualViewports ?? {
      mobile: getViewportPreset('mobile-m'),
      desktop: getViewportPreset('desktop'),
    },
  };
}

export function setPreviewOnlyMode(
  state: PreviewModeState,
  enabled: boolean,
): PreviewModeState {
  return {
    ...state,
    previewOnly: enabled,
  };
}

export function setDualPreviewMode(
  state: PreviewModeState,
  enabled: boolean,
): PreviewModeState {
  return {
    ...state,
    dualPreview: enabled,
  };
}

// ---------------------------------------------------------------------------
// F100 — Preview Health Status (Service Worker + HMR Latency)
// ---------------------------------------------------------------------------

export type ServiceWorkerHealthState =
  | 'active'
  | 'installing'
  | 'waiting'
  | 'redundant'
  | 'unsupported'
  | 'error';

export interface PreviewHealthStatus {
  serviceWorkerStatus: ServiceWorkerHealthState;
  lastHmrLatencyMs: number | null;
  averageHmrLatencyMs: number | null;
  hmrUpdateCount: number;
  lastUpdatedAt: number | null;
  healthy: boolean;
  errorMessage?: string;
}

export class PreviewHealthTracker {
  private serviceWorkerStatus: ServiceWorkerHealthState = 'installing';
  private errorMessage: string | undefined;
  private readonly latencies: number[] = [];
  private lastUpdatedAt: number | null = null;
  private readonly maxSamples: number;

  constructor(maxSamples = 50) {
    this.maxSamples = Math.max(1, maxSamples);
  }

  setServiceWorkerStatus(status: ServiceWorkerHealthState, errorMessage?: string): void {
    this.serviceWorkerStatus = status;
    this.errorMessage = status === 'error' ? errorMessage : undefined;
    this.lastUpdatedAt = Date.now();
  }

  recordHmrLatency(latencyMs: number): void {
    const safeLatency = Math.max(0, Number(latencyMs.toFixed(2)));
    this.latencies.push(safeLatency);
    if (this.latencies.length > this.maxSamples) {
      this.latencies.shift();
    }
    this.lastUpdatedAt = Date.now();
  }

  getStatus(): PreviewHealthStatus {
    const count = this.latencies.length;
    const lastHmrLatencyMs = count > 0 ? (this.latencies[count - 1] ?? null) : null;
    const averageHmrLatencyMs =
      count > 0
        ? Number(
            (this.latencies.reduce((sum, v) => sum + v, 0) / count).toFixed(2),
          )
        : null;

    const healthy =
      this.serviceWorkerStatus === 'active' &&
      (lastHmrLatencyMs === null || lastHmrLatencyMs < 2000);

    return {
      serviceWorkerStatus: this.serviceWorkerStatus,
      lastHmrLatencyMs,
      averageHmrLatencyMs,
      hmrUpdateCount: count,
      lastUpdatedAt: this.lastUpdatedAt,
      healthy,
      ...(this.errorMessage ? { errorMessage: this.errorMessage } : {}),
    };
  }

  reset(): void {
    this.latencies.length = 0;
    this.errorMessage = undefined;
    this.lastUpdatedAt = null;
  }
}
