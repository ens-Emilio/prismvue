import { describe, it, expect, vi } from 'vitest';
import {
  PreviewUrlBarController,
  VIEWPORT_PRESETS,
  getViewportPreset,
  createCustomViewport,
  rotateViewport,
  ZOOM_LEVELS,
  computeFitZoom,
  resolveZoomScale,
  PopoutPreviewChannel,
  NETWORK_THROTTLE_PROFILES,
  computeThrottledDelayMs,
  createMediaEmulationState,
  buildMediaEmulationOverrides,
  HardResetController,
  createPreviewModeState,
  setPreviewOnlyMode,
  setDualPreviewMode,
  PreviewHealthTracker,
} from '../viewport';
import {
  ComponentTreeInspector,
  ElementPickerController,
  PiniaInspector,
  EventTimelineStore,
  RouterInspector,
  PerformanceOverlayTracker,
  CssTokenInspector,
  exportDomDebugReport,
  type VueComponentNode,
} from '../devtools';
import {
  NetworkInspectorStore,
  LocalApiMockRegistry,
  capturePreviewScreenshot,
  PreviewVideoRecorder,
  PreviewStorageInspector,
  parseCookieString,
  computeContrastRatio,
  runPreviewA11yAudit,
  type MediaRecorderLike,
} from '../networkAndStorage';

describe('Phase 4 — Preview Viewport, Emulation & Health (F076-F079, F088-F089, F095-F097, F100)', () => {
  it('F076: PreviewUrlBarController manages Vue Router navigation history', () => {
    const bar = new PreviewUrlBarController('/');
    const actions: string[] = [];
    const unsubscribe = bar.subscribe((_snap, action) => actions.push(action));

    expect(bar.currentUrl).toBe('/');
    expect(bar.canGoBack).toBe(false);
    expect(bar.canGoForward).toBe(false);

    bar.navigate('dashboard');
    bar.navigate('/users/42?tab=profile');
    expect(bar.currentUrl).toBe('/users/42?tab=profile');
    expect(bar.history).toEqual(['/', '/dashboard', '/users/42?tab=profile']);
    expect(bar.canGoBack).toBe(true);
    expect(bar.canGoForward).toBe(false);

    expect(bar.back()).toBe('/dashboard');
    expect(bar.canGoForward).toBe(true);
    expect(bar.forward()).toBe('/users/42?tab=profile');
    expect(bar.back()).toBe('/dashboard');

    // Navigating from middle truncates forward stack
    bar.navigate('/settings');
    expect(bar.history).toEqual(['/', '/dashboard', '/settings']);
    expect(bar.canGoForward).toBe(false);

    expect(bar.reload()).toBe('/settings');
    expect(bar.getSnapshot().reloadCount).toBe(1);

    unsubscribe();
    expect(actions).toContain('reload');
  });

  it('F077: VIEWPORT_PRESETS includes Mobile S/M/L, Tablet, Desktop, Custom and supports rotation', () => {
    const ids = VIEWPORT_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'mobile-s',
      'mobile-m',
      'mobile-l',
      'tablet',
      'desktop',
      'custom',
    ]);

    const mobileM = getViewportPreset('mobile-m');
    expect(mobileM.width).toBe(375);
    expect(mobileM.height).toBe(667);

    const rotated = rotateViewport(mobileM);
    expect(rotated.width).toBe(667);
    expect(rotated.height).toBe(375);
    expect(rotated.orientation).toBe('landscape');

    const custom = createCustomViewport(1440, 900);
    expect(custom.id).toBe('custom');
    expect(custom.width).toBe(1440);
    expect(custom.height).toBe(900);
  });

  it('F078: ZOOM_LEVELS and computeFitZoom calculate accurate scaling', () => {
    expect(ZOOM_LEVELS).toEqual([50, 75, 100, 125, 'fit']);

    // Container 848x648 with default 24px padding -> 800x600 available.
    // Fitting 1600x800 viewport -> scaleX=0.5, scaleY=0.75 -> 0.5
    const fitScale = computeFitZoom(848, 648, 1600, 800);
    expect(fitScale).toBe(0.5);

    expect(resolveZoomScale(75, 848, 648, 1600, 800)).toBe(0.75);
    expect(resolveZoomScale('fit', 848, 648, 1600, 800)).toBe(0.5);
  });

  it('F079: PopoutPreviewChannel synchronizes HMR updates and route changes between peers', async () => {
    const channelName = `prismvue-test-${Date.now()}`;
    const main = new PopoutPreviewChannel(channelName, { senderId: 'main' });
    const popout = new PopoutPreviewChannel(channelName, { senderId: 'popout' });

    const received: Array<{ type: string; payload: unknown }> = [];
    popout.onMessage((msg) => received.push({ type: msg.type, payload: msg.payload }));

    main.broadcastHmrUpdate({ modulePath: '/src/App.vue', latencyMs: 14 });
    main.broadcastRouteChange('/pricing');

    await new Promise((resolve) => setTimeout(resolve, 15));

    expect(received).toHaveLength(2);
    expect(received[0]).toEqual({
      type: 'hmr-update',
      payload: { modulePath: '/src/App.vue', latencyMs: 14 },
    });
    expect(received[1]).toEqual({
      type: 'route-change',
      payload: { url: '/pricing' },
    });

    main.close();
    popout.close();
    expect(main.isOpen).toBe(false);
  });

  it('F088: NETWORK_THROTTLE_PROFILES defines online, fast-3g, slow-3g, offline', () => {
    expect(Object.keys(NETWORK_THROTTLE_PROFILES)).toEqual([
      'online',
      'fast-3g',
      'slow-3g',
      'offline',
    ]);
    expect(NETWORK_THROTTLE_PROFILES.offline.offline).toBe(true);
    expect(computeThrottledDelayMs('online', 50_000)).toBe(0);
    expect(computeThrottledDelayMs('fast-3g', 18_000)).toBe(250);
    expect(computeThrottledDelayMs('slow-3g', 50_000)).toBe(1400);
    expect(computeThrottledDelayMs('offline', 100)).toBe(Number.POSITIVE_INFINITY);
  });

  it('F089: MediaEmulationState builds dark/light and reduced-motion overrides', () => {
    const state = createMediaEmulationState({
      prefersColorScheme: 'dark',
      prefersReducedMotion: true,
    });
    const overrides = buildMediaEmulationOverrides(state);

    expect(overrides.colorSchemeClass).toBe('dark');
    expect(overrides.reducedMotionAttribute).toBe('reduce');
    expect(overrides.mediaQueries['(prefers-color-scheme: dark)']).toBe(true);
    expect(overrides.mediaQueries['(prefers-reduced-motion: reduce)']).toBe(true);
  });

  it('F095: HardResetController clears SW caches, unregisters workers, clears storage and restarts iframe', async () => {
    const resetIframe = vi.fn();
    const clearStorage = vi.fn();
    const controller = new HardResetController({
      clearCaches: async () => 3,
      unregisterServiceWorkers: async () => 1,
      clearStorage,
      resetIframe,
    });

    const result = await controller.hardReset();
    expect(result.clearedCaches).toBe(3);
    expect(result.unregisteredWorkers).toBe(1);
    expect(result.storageCleared).toBe(true);
    expect(result.restarted).toBe(true);
    expect(clearStorage).toHaveBeenCalledTimes(1);
    expect(resetIframe).toHaveBeenCalledTimes(1);
    expect(controller.isResetting).toBe(false);
    expect(controller.lastResetTimestamp).toBe(result.timestamp);
  });

  it('F096 & F097: PreviewModeState manages fullscreen previewOnly and dualPreview modes', () => {
    let mode = createPreviewModeState();
    expect(mode.previewOnly).toBe(false);
    expect(mode.dualPreview).toBe(false);
    expect(mode.dualViewports.mobile.id).toBe('mobile-m');
    expect(mode.dualViewports.desktop.id).toBe('desktop');

    mode = setPreviewOnlyMode(mode, true);
    expect(mode.previewOnly).toBe(true);

    mode = setDualPreviewMode(mode, true);
    expect(mode.dualPreview).toBe(true);
  });

  it('F100: PreviewHealthTracker tracks Service Worker status and HMR latency', () => {
    const tracker = new PreviewHealthTracker();
    tracker.setServiceWorkerStatus('active');
    tracker.recordHmrLatency(18);
    tracker.recordHmrLatency(22);

    const status = tracker.getStatus();
    expect(status.serviceWorkerStatus).toBe('active');
    expect(status.lastHmrLatencyMs).toBe(22);
    expect(status.averageHmrLatencyMs).toBe(20);
    expect(status.hmrUpdateCount).toBe(2);
    expect(status.healthy).toBe(true);

    tracker.setServiceWorkerStatus('error', 'SW registration failed');
    const degraded = tracker.getStatus();
    expect(degraded.healthy).toBe(false);
    expect(degraded.errorMessage).toBe('SW registration failed');
  });
});

describe('Phase 4 — Vue DevTools Inspection & Diagnostics (F080-F085, F092-F093, F099)', () => {
  const sampleTree: VueComponentNode[] = [
    {
      id: 'app-1',
      name: 'App',
      file: 'src/App.vue',
      props: { title: 'PrismVue' },
      state: {
        refs: { count: 1 },
        reactive: { theme: 'dark' },
        computed: { doubled: 2 },
      },
      children: [
        {
          id: 'btn-2',
          name: 'CounterButton',
          file: 'src/components/CounterButton.vue',
          props: { label: 'Increment', disabled: false },
          state: {
            refs: { clicks: 0 },
            reactive: {},
            computed: {},
          },
          children: [],
        },
      ],
    },
  ];

  it('F080 & F081: ComponentTreeInspector searches, selects, and live-edits props, ref, reactive, computed', () => {
    const inspector = new ComponentTreeInspector(sampleTree);
    const edits: string[] = [];
    inspector.onEdit((evt) => edits.push(`${evt.target}:${evt.key}=${String(evt.nextValue)}`));

    expect(inspector.flatten()).toHaveLength(2);
    expect(inspector.search('counter')).toHaveLength(1);

    const selected = inspector.select('app-1');
    expect(selected?.name).toBe('App');

    expect(inspector.updateProp('app-1', 'title', 'PrismVue Pro')).toBe(true);
    expect(inspector.updateRef('app-1', 'count', 5)).toBe(true);
    expect(inspector.updateReactive('app-1', 'theme', 'light')).toBe(true);
    expect(inspector.updateComputed('app-1', 'doubled', 10)).toBe(true);

    const updated = inspector.getSelected();
    expect(updated?.props.title).toBe('PrismVue Pro');
    expect(updated?.state.refs.count).toBe(5);
    expect(updated?.state.reactive.theme).toBe('light');
    expect(updated?.state.computed.doubled).toBe(10);
    expect(edits).toEqual([
      'prop:title=PrismVue Pro',
      'ref:count=5',
      'reactive:theme=light',
      'computed:doubled=10',
    ]);
  });

  it('F082: ElementPickerController maps DOM elements to Vue components and .vue files', () => {
    const picker = new ElementPickerController();
    const pickedEvents: string[] = [];
    picker.onPick((m) => pickedEvents.push(`${m.componentName}@${m.filePath}:${m.line ?? 0}`));

    picker.activate();
    expect(picker.isActive).toBe(true);

    const picked = picker.pick({
      selector: 'button.increment',
      tagName: 'BUTTON',
      attributes: {
        'data-v-inspector': 'src/components/CounterButton.vue:14:6',
        'data-vue-component': 'CounterButton',
        'data-vue-uid': 'btn-2',
      },
    });

    expect(picked).toEqual({
      selector: 'button.increment',
      tagName: 'button',
      componentId: 'btn-2',
      componentName: 'CounterButton',
      filePath: 'src/components/CounterButton.vue',
      line: 14,
      column: 6,
    });
    expect(picker.isActive).toBe(false);
    expect(pickedEvents).toEqual(['CounterButton@src/components/CounterButton.vue:14']);
  });

  it('F083: PiniaInspector lists stores, state, getters, and dispatches actions remotely', async () => {
    const pinia = new PiniaInspector();
    pinia.registerStore(
      {
        id: 'counter',
        state: { count: 0 },
        getters: { doubleCount: 0 },
        actions: ['incrementBy'],
      },
      (actionName, args, store) => {
        if (actionName === 'incrementBy') {
          const delta = Number(args[0] ?? 1);
          const next = Number(store.state.count) + delta;
          store.state.count = next;
          store.getters.doubleCount = next * 2;
          return next;
        }
        return undefined;
      },
    );

    expect(pinia.listStores()).toHaveLength(1);
    const record = await pinia.dispatchAction('counter', 'incrementBy', 3);
    expect(record.result).toBe(3);

    const store = pinia.getStore('counter');
    expect(store?.state.count).toBe(3);
    expect(store?.getters.doubleCount).toBe(6);
  });

  it('F084: EventTimelineStore records and filters Vue emits, store mutations, and route navigations', () => {
    const timeline = new EventTimelineStore();
    timeline.recordEmit('CounterButton', 'increment', { delta: 1 });
    timeline.recordStoreMutation('counter', 'incrementBy', { count: 3 });
    timeline.recordNavigation('/', '/dashboard', 12);

    expect(timeline.getEvents()).toHaveLength(3);
    expect(timeline.getEvents({ types: ['vue-emit'] })).toHaveLength(1);
    expect(timeline.getEvents({ types: ['router-navigation'] })[0]?.name).toBe(
      '/ -> /dashboard',
    );
    expect(timeline.getEvents({ search: 'counter' })).toHaveLength(2);
  });

  it('F085: RouterInspector inspects registered routes, params, query, and active guards', () => {
    const router = new RouterInspector();
    router.setRoutes([
      { name: 'home', path: '/', componentName: 'HomeView' },
      { name: 'user', path: '/users/:id', componentName: 'UserView' },
    ]);
    router.setGuards([
      { id: 'g1', type: 'beforeEach', name: 'authGuard', active: true },
      { id: 'g2', type: 'afterEach', name: 'analytics', active: false },
    ]);

    const match = router.matchPath('/users/99?tab=billing#top');
    expect(match.route?.name).toBe('user');
    expect(match.params).toEqual({ id: '99' });
    expect(match.query).toEqual({ tab: 'billing' });
    expect(router.getActiveGuards()).toHaveLength(1);
  });

  it('F092: PerformanceOverlayTracker tracks FPS and per-component render counts with highlight', () => {
    const perf = new PerformanceOverlayTracker(500);
    perf.setEnabled(true);

    // Simulate 60 frames in 1000ms
    for (let i = 0; i < 60; i += 1) {
      perf.recordFrame(1000 + i * 16);
    }
    expect(perf.getFps(1960)).toBe(60);

    perf.recordRender('app-1', 'App', 2.4, 2000);
    perf.recordRender('app-1', 'App', 1.6, 2100);
    const metricsActive = perf.getComponentMetrics(2200);
    expect(metricsActive[0]?.renderCount).toBe(2);
    expect(metricsActive[0]?.highlighted).toBe(true);

    const metricsExpired = perf.getComponentMetrics(3000);
    expect(metricsExpired[0]?.highlighted).toBe(false);
  });

  it('F093: CssTokenInspector extracts computed styles and resolves CSS variables (tokens)', () => {
    const cssInspector = new CssTokenInspector();
    const inspected = cssInspector.inspect(
      '.btn-primary',
      {
        '--btn-bg': 'var(--color-primary)',
        'background-color': 'var(--btn-bg)',
        color: 'var(--color-text, #ffffff)',
      },
      {
        '--color-primary': '#3b82f6',
      },
    );

    expect(inspected.computed['background-color']).toBe('#3b82f6');
    expect(inspected.computed.color).toBe('#ffffff');
    expect(cssInspector.searchTokens('primary')).toHaveLength(2);
  });

  it('F099: exportDomDebugReport exports structured JSON debug report', () => {
    const domHtml = '<main><h1>Hello</h1></main>';
    const { report, json } = exportDomDebugReport({
      url: '/users/99',
      domHtml,
      components: sampleTree,
    });

    expect(report.version).toBe('1.0');
    expect(report.domSummary.componentCount).toBe(2);
    expect(report.domSummary.htmlLength).toBe(domHtml.length);
    const parsed = JSON.parse(json) as typeof report;
    expect(parsed.url).toBe('/users/99');
  });
});

describe('Phase 4 — Network, API Mocks, Media Capture, Storage & A11y (F086-F087, F090-F091, F094, F098)', () => {
  it('F086 & F087: NetworkInspectorStore captures fetch requests and LocalApiMockRegistry intercepts /api/*', async () => {
    const network = new NetworkInspectorStore();
    const mocks = new LocalApiMockRegistry();

    mocks.register({
      method: 'GET',
      pattern: '/api/users/:id',
      status: 200,
      responseBody: { id: 42, name: 'Ada Lovelace' },
    });

    const swPayload = mocks.serializeForServiceWorker();
    expect(swPayload.type).toBe('PRISMVUE_SYNC_API_MOCKS');
    expect(swPayload.routes).toHaveLength(1);

    const baseFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        }),
    ) as unknown as typeof fetch;

    const interceptedFetch = network.createFetchInterceptor(baseFetch, mocks);

    // Mocked call
    const mockedRes = await interceptedFetch('https://preview.local/api/users/42');
    expect(mockedRes.status).toBe(200);
    expect(await mockedRes.json()).toEqual({ id: 42, name: 'Ada Lovelace' });
    expect(baseFetch).not.toHaveBeenCalled();

    // Real (pass-through) call
    const realRes = await interceptedFetch('https://preview.local/other/endpoint', {
      method: 'POST',
      body: JSON.stringify({ hello: 'world' }),
    });
    expect(realRes.status).toBe(201);
    expect(baseFetch).toHaveBeenCalledTimes(1);

    expect(network.getEntries()).toHaveLength(2);
    expect(network.getEntries({ mockedOnly: true })).toHaveLength(1);
    expect(network.getEntries({ method: 'POST' })).toHaveLength(1);
  });

  it('F090: capturePreviewScreenshot returns PNG dataURL with optional frame dimensions', async () => {
    const shot = await capturePreviewScreenshot({
      width: 375,
      height: 667,
      frame: 'mobile',
      title: 'Mobile Preview',
    });

    expect(shot.mimeType).toBe('image/png');
    expect(shot.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(shot.width).toBe(375);
    expect(shot.height).toBe(667 + 28);
    expect(shot.frame).toBe('mobile');
  });

  it('F091: PreviewVideoRecorder records WebM via MediaRecorder with start/stop/download metadata', async () => {
    const mockRecorderFactory = (): MediaRecorderLike => {
      const fake: MediaRecorderLike = {
        state: 'inactive',
        mimeType: 'video/webm;codecs=vp9',
        ondataavailable: null,
        onstop: null,
        onerror: null,
        start() {
          fake.ondataavailable?.({ data: new Blob(['chunk-1'], { type: 'video/webm' }) });
        },
        stop() {
          fake.ondataavailable?.({ data: new Blob(['chunk-2'], { type: 'video/webm' }) });
          fake.onstop?.();
        },
      };
      return fake;
    };

    const recorder = new PreviewVideoRecorder(mockRecorderFactory);
    expect(recorder.getState()).toBe('idle');

    recorder.start({} as MediaStream);
    expect(recorder.getState()).toBe('recording');

    const recorded = await recorder.stop('demo');
    expect(recorder.getState()).toBe('stopped');
    expect(recorded.filename.startsWith('demo-')).toBe(true);
    expect(recorded.filename.endsWith('.webm')).toBe(true);
    expect(recorded.sizeBytes).toBe(14);

    const downloadMeta = recorder.createDownloadMetadata(recorded);
    expect(downloadMeta.filename).toBe(recorded.filename);
    expect(downloadMeta.mimeType).toContain('video/webm');
  });

  it('F094: PreviewStorageInspector inspects and edits isolated localStorage, sessionStorage, and cookies', () => {
    const storage = new PreviewStorageInspector({
      initialCookieHeader: 'session_id=abc123; theme=dark',
    });

    storage.setLocalStorageItem('token', 'jwt-xyz');
    storage.setSessionStorageItem('draft', 'hello');
    storage.setCookie({ name: 'locale', value: 'pt-BR', sameSite: 'Lax' });

    const snapshot = storage.getSnapshot();
    expect(snapshot.localStorage).toEqual({ token: 'jwt-xyz' });
    expect(snapshot.sessionStorage).toEqual({ draft: 'hello' });
    expect(snapshot.cookies.map((c) => c.name)).toEqual([
      'session_id',
      'theme',
      'locale',
    ]);

    expect(parseCookieString('a=1; b=two%20words')[1]?.value).toBe('two words');

    storage.deleteCookie('theme');
    storage.removeLocalStorageItem('token');
    expect(storage.getLocalStorage()).toEqual({});
    expect(storage.getCookies().map((c) => c.name)).toEqual(['session_id', 'locale']);
  });

  it('F098: runPreviewA11yAudit detects missing alt, skipped headings, unlabeled inputs, missing landmarks, and low contrast', () => {
    const badHtml = `
      <div>
        <h1>Title</h1>
        <h3>Skipped H2</h3>
        <img src="/hero.png">
        <input type="text" name="email">
        <p style="color: #aaaaaa; background-color: #ffffff">Low contrast</p>
      </div>
    `;

    const badAudit = runPreviewA11yAudit(badHtml);
    const categories = badAudit.issues.map((i) => i.category);
    expect(categories).toContain('alt-text');
    expect(categories).toContain('headings');
    expect(categories).toContain('form-labels');
    expect(categories).toContain('landmarks');
    expect(categories).toContain('contrast');
    expect(badAudit.passed).toBe(false);
    expect(badAudit.score).toBeLessThan(60);

    const goodHtml = `
      <main>
        <h1>Accessible Page</h1>
        <h2>Section</h2>
        <img src="/hero.png" alt="Hero illustration">
        <label for="email">Email</label>
        <input id="email" type="email">
        <p style="color: #111827; background-color: #ffffff">High contrast</p>
      </main>
    `;
    const goodAudit = runPreviewA11yAudit(goodHtml);
    expect(goodAudit.passed).toBe(true);
    expect(goodAudit.score).toBe(100);
    expect(computeContrastRatio('#000000', '#ffffff')).toBe(21);
  });
});
