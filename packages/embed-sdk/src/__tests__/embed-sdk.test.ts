import { describe, it, expect, vi, afterEach } from 'vitest';
import type { TestResult } from '@prismvue/shared';
import {
  // urlParams (F178, F191-F197)
  parseEmbedUrlParams,
  serializeEmbedUrlParams,
  buildEmbedUrl,
  parseHighlightRanges,
  serializeHighlightRanges,
  isLineHighlighted,
  filterVisibleFiles,
  resolveInitialTabs,
  parseTokensParam,
  serializeTokensParam,
  applyEmbedTokensToElement,
  compressToUrlSafe,
  decompressFromUrlSafe,
  encodeStatelessProject,
  decodeStatelessProject,
  buildStatelessEmbedUrl,
  extractStatelessProjectFromUrl,
  buildOpenInPrismVueUrl,
  // security (F182, F183)
  EMBED_PROTOCOL_VERSION,
  EMBED_EVENTS,
  EMBED_COMMANDS,
  createEmbedEnvelope,
  isValidEmbedMessage,
  validateOrigin,
  isOriginAllowed,
  OriginGuard,
  // tutorial (F179, F180, F181, F199)
  TutorialController,
  resetToInitialState,
  computeLineDiff,
  computeSolutionDiff,
  mergeHiddenTests,
  stripHiddenTests,
  evaluateChallengeSubmission,
  // mounting (F176, F184, F185, F186)
  EmbedSDK,
  createEmbedSDK,
  createEmbedIframe,
  mountEmbed,
  observeLazyMount,
  createClickToLoadPlaceholder,
  setupIframeAutoResize,
  // integrations (F187, F188, F189, F190)
  PrismVueEmbedComponent,
  createPrismVueEmbedComponent,
  parsePrismVueFenceInfo,
  vitepressPrismVuePlugin,
  PrismVueEmbedElement,
  registerPrismVueWebComponent,
  generateEmbedCode,
  generateAllEmbedSnippets,
} from '../index.js';

// ---------------------------------------------------------------------------
// Minimal DOM Mock Helpers for Node Vitest Environment
// ---------------------------------------------------------------------------

interface MockElement {
  tagName: string;
  attributes: Record<string, string>;
  style: Record<string, string> & { setProperty: (k: string, v: string) => void };
  children: MockElement[];
  parentNode: MockElement | null;
  textContent: string;
  innerHTML: string;
  src?: string;
  allow?: string;
  sandbox?: { items: Set<string>; add: (...tokens: string[]) => void };
  contentWindow?: { postMessage: ReturnType<typeof vi.fn> };
  listeners: Record<string, Array<(e?: any) => void>>;
  appendChild: (child: MockElement) => MockElement;
  removeChild: (child: MockElement) => MockElement;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  hasAttribute: (k: string) => boolean;
  addEventListener: (ev: string, fn: (e?: any) => void) => void;
  removeEventListener: (ev: string, fn: (e?: any) => void) => void;
  click: () => void;
}

function createMockElement(tagName: string): MockElement {
  const listeners: Record<string, Array<(e?: any) => void>> = {};
  const styleObj: any = {
    setProperty(k: string, v: string) {
      styleObj[k] = v;
    },
  };
  const el: MockElement = {
    tagName: tagName.toUpperCase(),
    attributes: {},
    style: styleObj,
    children: [],
    parentNode: null,
    textContent: '',
    innerHTML: '',
    listeners,
    appendChild(child: MockElement) {
      child.parentNode = el;
      el.children.push(child);
      return child;
    },
    removeChild(child: MockElement) {
      const idx = el.children.indexOf(child);
      if (idx !== -1) el.children.splice(idx, 1);
      child.parentNode = null;
      return child;
    },
    setAttribute(k: string, v: string) {
      el.attributes[k] = v;
    },
    getAttribute(k: string) {
      return k in el.attributes ? el.attributes[k]! : null;
    },
    hasAttribute(k: string) {
      return k in el.attributes;
    },
    addEventListener(ev: string, fn: (e?: any) => void) {
      if (!listeners[ev]) listeners[ev] = [];
      listeners[ev]!.push(fn);
    },
    removeEventListener(ev: string, fn: (e?: any) => void) {
      if (!listeners[ev]) return;
      listeners[ev] = listeners[ev]!.filter((f) => f !== fn);
    },
    click() {
      for (const fn of [...(listeners['click'] ?? [])]) {
        fn({});
      }
    },
  };
  if (tagName.toLowerCase() === 'iframe') {
    const items = new Set<string>();
    el.sandbox = {
      items,
      add: (...tokens: string[]) => tokens.forEach((t) => items.add(t)),
    };
    el.contentWindow = { postMessage: vi.fn() };
  }
  return el;
}

function installMockWindowAndDocument() {
  const messageListeners = new Set<(event: MessageEvent) => void>();
  const mockWindow = {
    addEventListener(type: string, listener: (event: MessageEvent) => void) {
      if (type === 'message') messageListeners.add(listener);
    },
    removeEventListener(type: string, listener: (event: MessageEvent) => void) {
      if (type === 'message') messageListeners.delete(listener);
    },
    dispatchMessage(event: { origin: string; source: any; data: any }) {
      for (const listener of [...messageListeners]) {
        listener(event as unknown as MessageEvent);
      }
    },
    listenerCount: () => messageListeners.size,
  };

  const mockDocument = {
    body: createMockElement('body'),
    documentElement: {
      classList: { contains: () => false },
    },
    createElement: (tag: string) => createMockElement(tag),
  };

  vi.stubGlobal('window', mockWindow);
  vi.stubGlobal('document', mockDocument);

  return { mockWindow, mockDocument };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ===========================================================================
// 1. urlParams.ts — F178, F191, F192, F193, F194, F195, F196, F197
// ===========================================================================

describe('urlParams (F178, F191–F197)', () => {
  it('F178/F193/F194/F195/F196/F197: parses and serializes all embed URL params accurately', () => {
    const url = buildEmbedUrl(
      'vue-demo-1',
      {
        view: 'split',
        file: 'src/App.vue',
        line: 14,
        highlight: [
          { start: 10, end: 18 },
          { start: 25, end: 25 },
        ],
        hideFiles: ['package.json', 'vite.config.ts'],
        initialTabs: ['src/App.vue', 'src/Counter.vue'],
        theme: 'dark',
        readonly: true,
        autorun: 'tests',
        tokens: { accent: '#42b883', bg: '#0f172a' },
        showToolbar: false,
        height: '520px',
        tutorial: true,
        openInPrismVue: true,
      },
      'https://prismvue.dev'
    );

    expect(url).toContain('https://prismvue.dev/embed/vue-demo-1?');

    const parsed = parseEmbedUrlParams(url);
    expect(parsed.view).toBe('split');
    expect(parsed.file).toBe('src/App.vue');
    expect(parsed.line).toBe(14);
    expect(parsed.highlight).toEqual([
      { start: 10, end: 18 },
      { start: 25, end: 25 },
    ]);
    expect(parsed.hideFiles).toEqual(['package.json', 'vite.config.ts']);
    expect(parsed.initialTabs).toEqual(['src/App.vue', 'src/Counter.vue']);
    expect(parsed.theme).toBe('dark');
    expect(parsed.readonly).toBe(true);
    expect(parsed.autorun).toBe('tests');
    expect(parsed.tokens).toEqual({ accent: '#42b883', bg: '#0f172a' });
    expect(parsed.showToolbar).toBe(false);
    expect(parsed.height).toBe('520px');
    expect(parsed.tutorial).toBe(true);
    expect(parsed.openInPrismVue).toBe(true);

    const reserialized = serializeEmbedUrlParams(parsed);
    expect(reserialized.get('highlight')).toBe('10-18,25');
    expect(reserialized.get('hideFiles')).toBe('package.json,vite.config.ts');
    expect(reserialized.get('initialTabs')).toBe('src/App.vue,src/Counter.vue');
    expect(reserialized.get('readonly')).toBe('true');
  });

  it('F193: parses highlight ranges from strings, number arrays, and reversed bounds', () => {
    expect(parseHighlightRanges('18-10, 5, invalid, 0')).toEqual([
      { start: 10, end: 18 },
      { start: 5, end: 5 },
    ]);
    expect(parseHighlightRanges([3, 4, 5, 10, 11])).toEqual([
      { start: 3, end: 5 },
      { start: 10, end: 11 },
    ]);
    expect(serializeHighlightRanges([{ start: 10, end: 18 }])).toBe('10-18');
    expect(isLineHighlighted(12, [{ start: 10, end: 18 }])).toBe(true);
    expect(isLineHighlighted(19, [{ start: 10, end: 18 }])).toBe(false);
  });

  it('F194 & F197: filters hidden files (exact, basename, glob) and resolves initial tabs', () => {
    const files = {
      'package.json': '{}',
      'vite.config.ts': 'export default {}',
      'src/App.vue': '<template />',
      'src/Counter.vue': '<template />',
      'src/utils.spec.ts': 'test()',
    };

    const visible = filterVisibleFiles(files, ['package.json', '*.config.ts', '*.spec.ts']);
    expect(Object.keys(visible)).toEqual(['src/App.vue', 'src/Counter.vue']);

    const tabs = resolveInitialTabs(visible, ['src/Counter.vue', 'nonexistent.ts'], 'src/App.vue');
    expect(tabs).toEqual(['src/App.vue', 'src/Counter.vue']);
  });

  it('F196: parses compact and JSON tokens and applies CSS variables to an element', () => {
    expect(parseTokensParam('accent:#42b883,--custom-bg:#111')).toEqual({
      accent: '#42b883',
      '--custom-bg': '#111',
    });
    expect(parseTokensParam('{"accent":"#3b82f6"}')).toEqual({ accent: '#3b82f6' });
    expect(serializeTokensParam({ accent: '#42b883' })).toBe('accent:#42b883');

    const el = createMockElement('div');
    applyEmbedTokensToElement(el as unknown as HTMLElement, {
      accent: '#42b883',
      '--pv-surface': '#1e293b',
    });
    expect(el.style['--pv-accent']).toBe('#42b883');
    expect(el.style['--pv-surface']).toBe('#1e293b');
  });

  it('F191: compresses and round-trips stateless projects with Unicode in URL-safe encoding', () => {
    const raw = 'Olá PrismVue 🚀 <script setup>const count = ref(0);</script>'.repeat(4);
    const compressed = compressToUrlSafe(raw);
    expect(compressed).toMatch(/^[A-Za-z0-9\-_]+$/);
    expect(compressed.length).toBeLessThan(raw.length);
    expect(decompressFromUrlSafe(compressed)).toBe(raw);

    const payload = {
      title: 'Vue 3 Counter ✨',
      files: {
        'src/App.vue': '<script setup lang="ts">\nimport { ref } from "vue";\nconst n = ref(0);\n</script>',
        'src/style.css': 'body { color: #42b883; }',
      },
      dependencies: { vue: '^3.5.0' },
      activeFile: 'src/App.vue',
    };

    const encoded = encodeStatelessProject(payload);
    expect(decodeStatelessProject(encoded)).toEqual(payload);

    const url = buildStatelessEmbedUrl(payload, 'https://prismvue.dev', { view: 'split', theme: 'dark' });
    expect(url).toContain('https://prismvue.dev/embed/stateless?view=split&theme=dark#code=');
    expect(extractStatelessProjectFromUrl(url)).toEqual(payload);
  });

  it('F192: builds "Open in PrismVue" URLs for both hosted and stateless projects', () => {
    const hosted = buildOpenInPrismVueUrl({
      projectId: 'vue-reactive',
      file: 'src/App.vue',
      line: 22,
      theme: 'dark',
      fork: true,
    });
    expect(hosted).toBe('https://prismvue.dev/p/vue-reactive?file=src%2FApp.vue&line=22&theme=dark&fork=true');

    const stateless = buildOpenInPrismVueUrl({
      statelessProject: { files: { 'src/App.vue': '<template>Hi</template>' } },
      baseUrl: 'https://ide.prismvue.dev',
      file: 'src/App.vue',
    });
    expect(stateless).toContain('https://ide.prismvue.dev/new?file=src%2FApp.vue#code=');
    expect(extractStatelessProjectFromUrl(stateless)?.files['src/App.vue']).toBe('<template>Hi</template>');
  });
});

// ===========================================================================
// 2. security.ts — F182, F183
// ===========================================================================

describe('security (F182, F183)', () => {
  it('F182: exposes standardized EMBED_EVENTS, EMBED_COMMANDS, and message envelopes', () => {
    expect(EMBED_PROTOCOL_VERSION).toBe('2.0.0');
    expect(EMBED_EVENTS.onReady).toBe('embed:ready');
    expect(EMBED_EVENTS.onChange).toBe('embed:code-change');
    expect(EMBED_EVENTS.onTestComplete).toBe('embed:test-complete');
    expect(EMBED_EVENTS.onBuildComplete).toBe('embed:build-complete');
    expect(EMBED_EVENTS.onError).toBe('embed:error');
    expect(EMBED_COMMANDS.setFiles).toBe('embed:set-files');

    const env = createEmbedEnvelope(EMBED_EVENTS.onChange, { filePath: 'src/App.vue' }, 7);
    expect(env.protocolVersion).toBe('2.0.0');
    expect(env.requestId).toBe(7);
    expect(isValidEmbedMessage(env)).toBe(true);
    expect(isValidEmbedMessage({ type: 'other:msg' })).toBe(false);
    expect(isValidEmbedMessage(null)).toBe(false);
  });

  it('F183: strictly validates allowedOrigins (exact, subdomain wildcard, fail-closed)', () => {
    const allowed = ['https://lms.example.com', 'https://*.courses.edu', 'http://localhost:5173'];

    // Exact matches
    expect(isOriginAllowed('https://lms.example.com', allowed)).toBe(true);
    expect(isOriginAllowed('https://lms.example.com:443', allowed)).toBe(true);
    expect(isOriginAllowed('http://localhost:5173', allowed)).toBe(true);

    // Wildcard subdomain matches
    expect(isOriginAllowed('https://vue.courses.edu', allowed)).toBe(true);
    expect(isOriginAllowed('https://a.b.courses.edu', allowed)).toBe(true);

    // Blocked origins
    expect(isOriginAllowed('http://vue.courses.edu', allowed)).toBe(false); // scheme mismatch
    expect(isOriginAllowed('https://courses.edu', allowed)).toBe(false); // apex not matched by *.
    expect(isOriginAllowed('https://evil-courses.edu', allowed)).toBe(false); // suffix spoofing
    expect(isOriginAllowed('https://attacker.com', allowed)).toBe(false);
    expect(isOriginAllowed('null', allowed)).toBe(false);
    expect(isOriginAllowed('javascript:alert(1)', allowed)).toBe(false);
    expect(validateOrigin('https://lms.example.com', []).allowed).toBe(false); // fail-closed

    const guard = new OriginGuard(allowed);
    expect(() => guard.assertAllowed('https://evil.com')).toThrow(/not permitted/);
    const fakeWin = {} as MessageEventSource;
    expect(
      guard.checkMessageEvent({ origin: 'https://lms.example.com', source: fakeWin }, fakeWin).allowed
    ).toBe(true);
    expect(
      guard.checkMessageEvent({ origin: 'https://lms.example.com', source: {} as MessageEventSource }, fakeWin).allowed
    ).toBe(false);
  });
});

// ===========================================================================
// 3. tutorial.ts — F179, F180, F181, F199
// ===========================================================================

describe('tutorial (F179, F180, F181, F199)', () => {
  const createTestResult = (overrides: Partial<TestResult> = {}): TestResult => ({
    passed: 2,
    failed: 0,
    skipped: 0,
    total: 2,
    duration: 42,
    suites: [
      {
        name: 'App.spec.ts',
        tests: [
          { name: 'renders initial count', status: 'pass', duration: 15 },
          { name: 'increments on click', status: 'pass', duration: 27 },
        ],
      },
    ],
    ...overrides,
  });

  it('F179: drives step-by-step tutorial with Markdown instructions, Vitest validation, and progression', () => {
    const controller = new TutorialController({
      title: 'Vue 3 Basics',
      initialFiles: {
        'src/App.vue': '<template><p>0</p></template>',
      },
      steps: [
        {
          id: 'step-1',
          title: 'Render count',
          markdown: '# Step 1\nDisplay the reactive `count` ref.',
          targetFile: 'src/App.vue',
          requiredTests: ['renders initial count'],
          solutionFiles: { 'src/App.vue': '<template><p>{{ count }}</p></template>' },
        },
        {
          id: 'step-2',
          title: 'Increment count',
          markdown: '# Step 2\nAdd a click handler.',
          targetFile: 'src/App.vue',
          requiredTests: ['increments on click'],
        },
      ],
    });

    // Strict order blocks advancing before step-1 passes
    expect(controller.nextStep()).toBeNull();

    // Failing test result does not complete step
    const failRes = controller.validateStepWithTestResult(
      createTestResult({
        passed: 0,
        failed: 1,
        total: 1,
        suites: [
          {
            name: 'App.spec.ts',
            tests: [{ name: 'renders initial count', status: 'fail', duration: 10, error: 'Expected 0' }],
          },
        ],
      })
    );
    expect(failRes.passed).toBe(false);
    expect(failRes.canAdvance).toBe(false);

    // Passing test result completes step-1 and unlocks step-2
    const passRes = controller.validateStepWithTestResult(createTestResult());
    expect(passRes.passed).toBe(true);
    expect(passRes.canAdvance).toBe(true);
    expect(controller.getState().progressPct).toBe(50);

    const step2 = controller.nextStep();
    expect(step2?.id).toBe('step-2');
    expect(controller.getState().currentStepIndex).toBe(1);
  });

  it('F180: resets student edits back to initial state cleanly', () => {
    const initial = { 'src/App.vue': '<template>Initial</template>' };
    const cloned = resetToInitialState(initial);
    cloned['src/App.vue'] = 'mutated';
    expect(initial['src/App.vue']).toBe('<template>Initial</template>');

    const controller = new TutorialController({
      initialFiles: initial,
      steps: [{ id: 's1', title: 'Step 1', markdown: 'Edit file' }],
    });
    controller.updateFile('src/App.vue', '<template>Broken</template>');
    expect(controller.getFiles()['src/App.vue']).toBe('<template>Broken</template>');

    controller.resetToInitialState('step');
    expect(controller.getFiles()['src/App.vue']).toBe('<template>Initial</template>');
  });

  it('F181: computes visual line diff between student code and solution (Show Solution)', () => {
    const student = 'line1\nconst count = 0;\nline3';
    const solution = 'line1\nconst count = ref(0);\nconst doubled = computed(() => count.value * 2);\nline3';

    const lines = computeLineDiff(student, solution);
    expect(lines.some((l) => l.type === 'removed' && l.content === 'const count = 0;')).toBe(true);
    expect(lines.some((l) => l.type === 'added' && l.content === 'const count = ref(0);')).toBe(true);
    expect(lines.some((l) => l.type === 'unchanged' && l.content === 'line1')).toBe(true);

    const diff = computeSolutionDiff({ 'src/App.vue': student }, { 'src/App.vue': solution });
    expect(diff.hasChanges).toBe(true);
    expect(diff.totalAdditions).toBe(2);
    expect(diff.totalDeletions).toBe(1);
    expect(diff.files[0]?.unified).toContain('--- student/src/App.vue');
    expect(diff.files[0]?.unified).toContain('+++ solution/src/App.vue');
  });

  it('F199: merges hidden test cases and evaluates challenge submissions without leaking hidden errors', () => {
    const visible = { 'src/App.vue': '<template />' };
    const { mergedFiles, hiddenPaths } = mergeHiddenTests(visible, [
      { path: 'tests/hidden.spec.ts', content: 'it("edge case", () => {})' },
    ]);

    expect(Object.keys(mergedFiles)).toContain('tests/hidden.spec.ts');
    expect(hiddenPaths).toEqual(['tests/hidden.spec.ts']);
    expect(Object.keys(stripHiddenTests(mergedFiles, hiddenPaths))).toEqual(['src/App.vue']);

    const evalResult = evaluateChallengeSubmission(
      {
        passed: 2,
        failed: 1,
        skipped: 0,
        total: 3,
        duration: 80,
        suites: [
          {
            name: 'public.spec.ts',
            tests: [{ name: 'basic case', status: 'pass', duration: 20 }],
          },
          {
            name: 'tests/hidden.spec.ts',
            tests: [
              { name: 'handles empty input', status: 'pass', duration: 20 },
              { name: 'handles large arrays', status: 'fail', duration: 40, error: 'SECRET_ASSERTION_CODE' },
            ],
          },
        ],
      },
      ['tests/hidden.spec.ts'],
      { 'basic case': 20, 'handles empty input': 40, 'handles large arrays': 40 },
      { 'handles large arrays': 'Performance & edge case' }
    );

    expect(evalResult.passed).toBe(false);
    expect(evalResult.publicPassed).toBe(1);
    expect(evalResult.hiddenPassed).toBe(1);
    expect(evalResult.hiddenTotal).toBe(2);
    expect(evalResult.score).toBe(60);
    expect(evalResult.maxScore).toBe(100);
    expect(evalResult.scorePct).toBe(60);
    expect(evalResult.hiddenFailures).toEqual([
      { name: 'handles large arrays', label: 'Performance & edge case' },
    ]);
    expect(JSON.stringify(evalResult)).not.toContain('SECRET_ASSERTION_CODE');
  });
});

// ===========================================================================
// 4. mounting.ts — F176, F184, F185, F186
// ===========================================================================

describe('mounting (F176, F184, F185, F186)', () => {
  it('F176: mounts embed and supports setFiles, getFiles, runTests, setTheme, reset, showSolution, destroy', async () => {
    const { mockWindow, mockDocument } = installMockWindowAndDocument();
    const container = mockDocument.createElement('div');

    const mountPromise = mountEmbed('proj-1', container as unknown as HTMLElement, {
      baseUrl: 'https://prismvue.dev',
      allowedOrigins: ['https://prismvue.dev'],
      view: 'split',
      theme: 'dark',
    });

    const iframe = container.children[0]!;
    expect(iframe.tagName).toBe('IFRAME');
    expect(iframe.src).toContain('https://prismvue.dev/embed/proj-1?');

    // Simulate ready message from authorized origin
    mockWindow.dispatchMessage({
      origin: 'https://prismvue.dev',
      source: iframe.contentWindow,
      data: { type: EMBED_EVENTS.onReady, project: { id: 'proj-1', title: 'Demo' } },
    });

    const sdk = await mountPromise;
    expect(sdk.isReadyState()).toBe(true);

    // Helper to auto-respond to outgoing postMessage requests
    iframe.contentWindow!.postMessage.mockImplementation((msg: any) => {
      if (msg.type === EMBED_COMMANDS.getFiles) {
        mockWindow.dispatchMessage({
          origin: 'https://prismvue.dev',
          source: iframe.contentWindow,
          data: { type: EMBED_EVENTS.onResponse, requestId: msg.requestId, success: true, result: { 'src/App.vue': '<p>ok</p>' } },
        });
      } else if (msg.type === EMBED_COMMANDS.runTests) {
        mockWindow.dispatchMessage({
          origin: 'https://prismvue.dev',
          source: iframe.contentWindow,
          data: { type: EMBED_EVENTS.onResponse, requestId: msg.requestId, success: true, result: { passed: 1, failed: 0, skipped: 0, total: 1, duration: 10, suites: [] } },
        });
      } else {
        mockWindow.dispatchMessage({
          origin: 'https://prismvue.dev',
          source: iframe.contentWindow,
          data: { type: EMBED_EVENTS.onResponse, requestId: msg.requestId, success: true, result: undefined },
        });
      }
    });

    await sdk.setFiles({ 'src/App.vue': '<p>updated</p>' });
    const files = await sdk.getFiles();
    expect(files['src/App.vue']).toBe('<p>ok</p>');

    const testRes = await sdk.runTests();
    expect(testRes.passed).toBe(1);

    await sdk.setTheme('light');
    await sdk.reset();
    await sdk.showSolution('src/App.vue');

    // Unauthorized origin messages are ignored
    const onChangeSpy = vi.fn();
    sdk.on('onChange', onChangeSpy);
    mockWindow.dispatchMessage({
      origin: 'https://evil.example.com',
      source: iframe.contentWindow,
      data: { type: EMBED_EVENTS.onChange, filePath: 'src/App.vue', content: 'hacked' },
    });
    expect(onChangeSpy).not.toHaveBeenCalled();

    // Authorized origin change event fires onChange
    mockWindow.dispatchMessage({
      origin: 'https://prismvue.dev',
      source: iframe.contentWindow,
      data: { type: EMBED_EVENTS.onChange, filePath: 'src/App.vue', content: 'safe' },
    });
    expect(onChangeSpy).toHaveBeenCalledWith('src/App.vue', 'safe');

    sdk.destroy();
    expect(mockWindow.listenerCount()).toBe(0);
  });

  it('F184: lazy-loads embed only when IntersectionObserver reports intersection', () => {
    installMockWindowAndDocument();
    let capturedCallback: ((entries: any[]) => void) | null = null;
    const disconnectSpy = vi.fn();

    class MockIntersectionObserver {
      constructor(cb: (entries: any[]) => void) {
        capturedCallback = cb;
      }
      observe = vi.fn();
      disconnect = disconnectSpy;
    }
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);

    const container = createMockElement('div');
    const onIntersect = vi.fn();
    observeLazyMount(container as unknown as HTMLElement, onIntersect, { rootMargin: '100px' });

    expect(onIntersect).not.toHaveBeenCalled();
    capturedCallback!([{ isIntersecting: false }]);
    expect(onIntersect).not.toHaveBeenCalled();

    capturedCallback!([{ isIntersecting: true }]);
    expect(onIntersect).toHaveBeenCalledTimes(1);
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });

  it('F185: renders Click-to-Load placeholder and mounts iframe only after user click', async () => {
    const { mockWindow, mockDocument } = installMockWindowAndDocument();
    const container = mockDocument.createElement('div');

    const mountPromise = mountEmbed('proj-click', container as unknown as HTMLElement, {
      clickToLoad: { title: 'Demo Playground', buttonLabel: 'Run Demo', theme: 'dark' },
    });

    // Placeholder is rendered, no iframe yet
    expect(container.children.length).toBe(1);
    const placeholder = container.children[0]!;
    expect(placeholder.getAttribute('data-prismvue-placeholder')).toBe('true');

    const loadButton = placeholder.children.find((c) => c.tagName === 'BUTTON')!;
    expect(loadButton.textContent).toBe('Run Demo');

    // Click activates iframe mount
    loadButton.click();
    const iframe = container.children[0]!;
    expect(iframe.tagName).toBe('IFRAME');

    mockWindow.dispatchMessage({
      origin: 'https://prismvue.dev',
      source: iframe.contentWindow,
      data: { type: EMBED_EVENTS.onReady, project: { id: 'proj-click' } },
    });

    const sdk = await mountPromise;
    expect(sdk.isReadyState()).toBe(true);
    sdk.destroy();
  });

  it('F186: auto-resizes iframe height clamped to minHeight and maxHeight on onResize events', () => {
    const { mockWindow, mockDocument } = installMockWindowAndDocument();
    const iframe = createEmbedIframe('proj-resize', { height: '400px' }, mockDocument.body as unknown as HTMLElement);
    const sdk = createEmbedSDK({ iframe });

    const stop = setupIframeAutoResize(iframe, sdk, { minHeight: 250, maxHeight: 900 });

    mockWindow.dispatchMessage({
      origin: 'https://prismvue.dev',
      source: (iframe as any).contentWindow,
      data: { type: EMBED_EVENTS.onResize, payload: { width: 800, height: 640 } },
    });
    expect(iframe.style.height).toBe('640px');

    // Clamps to minHeight
    mockWindow.dispatchMessage({
      origin: 'https://prismvue.dev',
      source: (iframe as any).contentWindow,
      data: { type: EMBED_EVENTS.onResize, payload: { width: 800, height: 100 } },
    });
    expect(iframe.style.height).toBe('250px');

    // Clamps to maxHeight
    mockWindow.dispatchMessage({
      origin: 'https://prismvue.dev',
      source: (iframe as any).contentWindow,
      data: { type: EMBED_EVENTS.onResize, payload: { width: 800, height: 5000 } },
    });
    expect(iframe.style.height).toBe('900px');

    stop();
    sdk.destroy();
  });

  it('createClickToLoadPlaceholder invokes onActivate and removes itself on click', () => {
    installMockWindowAndDocument();
    const container = createMockElement('div');
    const onActivate = vi.fn();
    const placeholder = createClickToLoadPlaceholder(
      container as unknown as HTMLElement,
      { title: 'Test', description: 'Desc', previewImageUrl: 'https://example.com/p.png' },
      onActivate
    ) as unknown as MockElement;

    expect(container.children).toContain(placeholder);
    const btn = placeholder.children.find((c) => c.tagName === 'BUTTON')!;
    btn.click();
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(container.children.length).toBe(0);
  });
});

// ===========================================================================
// 5. integrations.ts — F187, F188, F189, F190
// ===========================================================================

describe('integrations (F187, F188, F189, F190)', () => {
  it('F187: provides Vue 3 compatible <PrismVueEmbed> component and defineComponent/h factory', () => {
    expect(PrismVueEmbedComponent.name).toBe('PrismVueEmbed');
    expect(PrismVueEmbedComponent.emits).toContain('ready');
    expect(PrismVueEmbedComponent.emits).toContain('test-complete');
    expect(PrismVueEmbedComponent.props.projectId).toBeDefined();

    // Test createPrismVueEmbedComponent with a mock Vue 3 runtime
    const hMock = vi.fn((tag, props) => ({ tag, props }));
    const defineComponentMock = vi.fn((def) => def);
    const comp = createPrismVueEmbedComponent({
      defineComponent: defineComponentMock,
      h: hMock,
      ref: (v) => ({ value: v }),
      onMounted: vi.fn(),
      onBeforeUnmount: vi.fn(),
      watch: vi.fn(),
    });

    expect(defineComponentMock).toHaveBeenCalledTimes(1);
    const renderFn = comp.setup(
      { projectId: 'demo-vue', height: '500px' },
      { emit: vi.fn(), expose: vi.fn() }
    );
    const vnode = renderFn();
    expect(vnode.tag).toBe('div');
    expect(vnode.props['data-project-id']).toBe('demo-vue');
  });

  it('F188: transforms ```vue prismvue fences in VitePress Markdown plugin', () => {
    const parsed = parsePrismVueFenceInfo('vue prismvue view=split height=420px readonly highlight=3-7');
    expect(parsed.isPrismVue).toBe(true);
    expect(parsed.lang).toBe('vue');
    expect(parsed.options['view']).toBe('split');
    expect(parsed.options['readonly']).toBe(true);
    expect(parsed.options['highlight']).toBe('3-7');

    const defaultFence = vi.fn(() => '<pre><code>plain</code></pre>');
    const md = { renderer: { rules: { fence: defaultFence } } };
    vitepressPrismVuePlugin(md, { baseUrl: 'https://prismvue.dev', renderMode: 'vue-component' });

    // Non-prismvue fence delegates to default rule
    const plainOut = md.renderer.rules.fence!(
      [{ info: 'ts', content: 'const x = 1;' }],
      0,
      {},
      {},
      {}
    );
    expect(plainOut).toBe('<pre><code>plain</code></pre>');

    // prismvue fence produces <PrismVueEmbed code="..." ... />
    const embedOut = md.renderer.rules.fence!(
      [{ info: 'vue prismvue view=editor highlight=1-3 lazy', content: '<template><h1>Hi</h1></template>' }],
      0,
      {},
      {},
      {}
    );
    expect(embedOut).toContain('<PrismVueEmbed');
    expect(embedOut).toContain('view="editor"');
    expect(embedOut).toContain('highlight="1-3"');
    expect(embedOut).toContain(':lazy="true"');

    const codeMatch = /code="([^"]+)"/.exec(embedOut);
    expect(codeMatch).not.toBeNull();
    const decoded = decodeStatelessProject(codeMatch![1]!);
    expect(decoded.files['src/App.vue']).toBe('<template><h1>Hi</h1></template>');
  });

  it('F189: defines and registers native <prismvue-embed> Web Component', () => {
    const registry = new Map<string, any>();
    vi.stubGlobal('customElements', {
      get: (name: string) => registry.get(name),
      define: (name: string, ctor: any) => registry.set(name, ctor),
    });

    expect(PrismVueEmbedElement.observedAttributes).toContain('project-id');
    expect(PrismVueEmbedElement.observedAttributes).toContain('highlight');
    expect(PrismVueEmbedElement.observedAttributes).toContain('click-to-load');

    expect(registerPrismVueWebComponent()).toBe(true);
    expect(registry.get('prismvue-embed')).toBe(PrismVueEmbedElement);
    // Idempotent second registration
    expect(registerPrismVueWebComponent()).toBe(false);

    // Parses attributes via getEmbedOptions()
    const instance = new PrismVueEmbedElement();
    const attrs: Record<string, string> = {
      'project-id': 'wc-demo',
      view: 'preview',
      theme: 'dark',
      line: '15',
      highlight: '10-20',
      'hide-files': 'package.json,vite.config.ts',
      readonly: '',
      lazy: '',
      'auto-resize': '',
    };
    (instance as any).getAttribute = (k: string) => (k in attrs ? attrs[k]! : null);
    (instance as any).hasAttribute = (k: string) => k in attrs;

    const opts = instance.getEmbedOptions();
    expect(opts.view).toBe('preview');
    expect(opts.theme).toBe('dark');
    expect(opts.line).toBe(15);
    expect(opts.highlight).toBe('10-20');
    expect(opts.hideFiles).toEqual(['package.json', 'vite.config.ts']);
    expect(opts.readonly).toBe(true);
    expect(opts.lazy).toBe(true);
    expect(opts.autoResize).toBe(true);
  });

  it('F190: generates HTML iframe, Vue component, Web Component, and JS SDK embed snippets', () => {
    const snippets = generateAllEmbedSnippets({
      projectId: 'vue-signals',
      baseUrl: 'https://prismvue.dev',
      params: {
        view: 'split',
        theme: 'dark',
        highlight: [{ start: 10, end: 18 }],
        readonly: true,
      },
      height: '500px',
      lazy: true,
      autoResize: true,
    });

    expect(snippets.iframe).toContain('<iframe');
    expect(snippets.iframe).toContain('https://prismvue.dev/embed/vue-signals?');
    expect(snippets.iframe).toContain('highlight=10-18');
    expect(snippets.iframe).toContain('loading="lazy"');

    expect(snippets.vue).toContain('<PrismVueEmbed');
    expect(snippets.vue).toContain('project-id="vue-signals"');
    expect(snippets.vue).toContain('highlight="10-18"');
    expect(snippets.vue).toContain(':lazy="true"');

    expect(snippets['web-component']).toContain('<prismvue-embed');
    expect(snippets['web-component']).toContain('registerPrismVueWebComponent');
    expect(snippets['web-component']).toContain('auto-resize');

    expect(snippets.sdk).toContain("import { mountEmbed } from '@prismvue/embed-sdk'");
    expect(snippets.sdk).toContain('"vue-signals"');

    const single = generateEmbedCode({ projectId: 'demo', format: 'iframe' });
    expect(single).toContain('/embed/demo');
  });
});
