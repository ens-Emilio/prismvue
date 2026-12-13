import { describe, expect, it, vi } from 'vitest';
import {
  buildPreviewSandboxPolicy,
  auditSandboxPolicy,
  buildPreviewCspHeader,
  instrumentLoopGuard,
  instrumentLoopGuardDetailed,
  ColdStartPreloader,
  PwaOfflineManager,
  resolveCacheStrategy,
  CACHE_STRATEGIES,
} from '../index';

describe('security/sandboxAndLoopGuard (F232, F233, F235, F236)', () => {
  it('builds safe preview sandbox policy and audits risky combinations (F235)', () => {
    const defaultPolicy = buildPreviewSandboxPolicy();
    expect(defaultPolicy).toContain('allow-scripts');
    expect(defaultPolicy).toContain('allow-forms');
    expect(defaultPolicy).not.toContain('allow-same-origin');
    expect(auditSandboxPolicy(defaultPolicy)).toEqual({ safe: true, warnings: [] });

    const riskyPolicy = buildPreviewSandboxPolicy({ allowSameOrigin: true });
    expect(riskyPolicy).toContain('allow-same-origin');
    const audit = auditSandboxPolicy(riskyPolicy);
    expect(audit.safe).toBe(false);
    expect(audit.warnings[0]).toContain('allow-same-origin');
  });

  it('builds strict Content-Security-Policy header for preview iframe (F235)', () => {
    const csp = buildPreviewCspHeader({
      scriptSrc: ['https://esm.sh'],
      upgradeInsecureRequests: true,
    });

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' blob: https://esm.sh");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it('instruments while, for, and do..while loops to abort infinite loops (F236)', () => {
    const infiniteWhile = instrumentLoopGuard(`let x = 0; while (true) { x++; } return x;`, 50);
    expect(() => new Function(infiniteWhile)()).toThrow(/Infinite loop detected: exceeded 50 iterations/);

    const infiniteFor = instrumentLoopGuard(`let s = 0; for (;;) { s++; } return s;`, 25);
    expect(() => new Function(infiniteFor)()).toThrow(/Infinite loop detected: exceeded 25 iterations/);

    const infiniteDoWhile = instrumentLoopGuard(`let k = 0; do { k++; } while (true); return k;`, 30);
    expect(() => new Function(infiniteDoWhile)()).toThrow(/Infinite loop detected: exceeded 30 iterations/);

    // Braceless single-statement infinite loop
    const braceless = instrumentLoopGuard(`let n = 0; while (true) n++; return n;`, 20);
    expect(() => new Function(braceless)()).toThrow(/Infinite loop detected: exceeded 20 iterations/);
  });

  it('preserves normal finite loops and ignores loops inside strings/comments (F236)', () => {
    const validCode = `
      // while (true) {} should not be touched
      const msg = "for (;;) { do { } while (true); }";
      let sum = 0;
      for (let i = 1; i <= 10; i++) {
        sum += i;
      }
      let j = 0;
      do {
        j += 2;
      } while (j < 6);
      return { sum, j, msg };
    `;

    const detailed = instrumentLoopGuardDetailed(validCode, 100);
    expect(detailed.instrumentedLoops).toBe(2);

    const result = new Function(detailed.code)() as { sum: number; j: number; msg: string };
    expect(result.sum).toBe(55);
    expect(result.j).toBe(6);
    expect(result.msg).toContain('for (;;)');
  });

  it('preloads workers and core modules by priority and measures TTI (F233)', async () => {
    let clock = 0;
    const order: string[] = [];
    const preloader = new ColdStartPreloader({ now: () => clock });

    preloader
      .register({
        id: 'vitest-worker',
        label: 'Vitest Browser Worker',
        priority: 'idle',
        loader: async () => {
          clock += 20;
          order.push('vitest-worker');
        },
      })
      .register({
        id: 'vite-worker',
        label: 'Vite + Rolldown Worker',
        priority: 'critical',
        loader: async () => {
          clock += 15;
          order.push('vite-worker');
        },
      })
      .register({
        id: 'editor-core',
        label: 'CodeMirror & Volar Core',
        priority: 'high',
        loader: async () => {
          clock += 10;
          order.push('editor-core');
        },
      });

    const metrics = await preloader.preloadAll();
    expect(order).toEqual(['vite-worker', 'editor-core', 'vitest-worker']);
    expect(metrics.ready).toBe(true);
    expect(metrics.ttiMs).toBe(15);
    expect(metrics.totalDurationMs).toBe(45);
    expect(metrics.tasks).toHaveLength(3);
  });

  it('manages PWA Service Worker registration, connectivity status, and cache strategies (F232)', async () => {
    const postMessage = vi.fn();
    const update = vi.fn(async () => {});
    const register = vi.fn(async () => ({
      scope: '/',
      waiting: { postMessage },
      update,
    }));

    const pwa = new PwaOfflineManager({
      serviceWorker: { register },
      initialOnline: true,
    });

    const regResult = await pwa.register('/sw.js', '/');
    expect(regResult).toEqual({ registered: true, scope: '/' });
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });

    expect(await pwa.checkForUpdates()).toBe(true);
    expect(update).toHaveBeenCalledTimes(1);
    expect(pwa.applyUpdate()).toBe(true);
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });

    const statusListener = vi.fn();
    const unsubscribe = pwa.onStatusChange(statusListener);
    pwa.setOnlineStatus(false);
    expect(pwa.isOnline()).toBe(false);
    expect(statusListener).toHaveBeenCalledWith(false);
    unsubscribe();

    expect(resolveCacheStrategy('/assets/app.js')).toBe(CACHE_STRATEGIES.staticAssets);
    expect(resolveCacheStrategy('/api/projects')).toBe(CACHE_STRATEGIES.apiRequests);
    expect(resolveCacheStrategy('/preview/src/App.vue')).toBe(CACHE_STRATEGIES.previewVirtualFs);
    expect(resolveCacheStrategy('/')).toBe(CACHE_STRATEGIES.appShell);
  });
});
