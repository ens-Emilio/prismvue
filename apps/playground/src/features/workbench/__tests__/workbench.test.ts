import { describe, expect, it, vi } from 'vitest';
import {
  WORKBENCH_PRESETS,
  ZEN_MODE_SHORTCUT,
  createWorkbenchShellState,
  applyWorkbenchPreset,
  listWorkbenchPresets,
  toggleZenMode,
  ZenChordDetector,
  togglePresentationMode,
  setPresentationZoom,
  SplitPaneManager,
  ResponsiveWorkbenchState,
  TabBarManager,
  StatusBarState,
  DEFAULT_EDITOR_TYPOGRAPHY,
  normalizeTypographyConfig,
  toTypographyCssVars,
  SettingsManager,
  EMPTY_STATE_SHORTCUTS,
  getEmptyStateShortcuts,
  ONBOARDING_TOUR_STEPS,
  OnboardingTourController,
  SHORTCUT_CHEATSHEET,
  SHORTCUT_CHEATSHEET_TRIGGER,
  getShortcutsByCategory,
  searchShortcuts,
  type StorageLike,
} from '../index';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('workbench/layoutPresets (F204, F205, F208, F215, F247)', () => {
  it('provides all 5 layout presets and applies them cleanly (F204)', () => {
    const presets = listWorkbenchPresets();
    expect(presets.map((p) => p.id)).toEqual([
      'default',
      'focus',
      'preview-first',
      'test-driven',
      'mobile',
    ]);

    let state = createWorkbenchShellState('default');
    expect(state.sidebarVisible).toBe(true);
    expect(state.previewVisible).toBe(true);

    state = applyWorkbenchPreset(state, 'focus');
    expect(state.activePreset).toBe('focus');
    expect(state.sidebarVisible).toBe(false);
    expect(state.previewVisible).toBe(false);
    expect(state.editorRatio).toBe(100);

    state = applyWorkbenchPreset(state, 'preview-first');
    expect(state.previewVisible).toBe(true);
    expect(state.editorRatio).toBeLessThan(50);

    state = applyWorkbenchPreset(state, 'test-driven');
    expect(state.bottomPanelVisible).toBe(true);
    expect(state.activeBottomTab).toBe('vitest');

    state = applyWorkbenchPreset(state, 'mobile');
    expect(state.mobileTab).toBe('editor');
    expect(WORKBENCH_PRESETS.mobile.activityBarVisible).toBe(false);
  });

  it('toggles Zen Mode and restores previous chrome snapshot (F205)', () => {
    expect(ZEN_MODE_SHORTCUT).toBe('Ctrl+K Z');

    const initial = createWorkbenchShellState('test-driven');
    const zen = toggleZenMode(initial);
    expect(zen.zenMode).toBe(true);
    expect(zen.sidebarVisible).toBe(false);
    expect(zen.previewVisible).toBe(false);
    expect(zen.bottomPanelVisible).toBe(false);
    expect(zen.statusBarVisible).toBe(false);
    expect(zen.topBarVisible).toBe(false);

    const restored = toggleZenMode(zen);
    expect(restored.zenMode).toBe(false);
    expect(restored.sidebarVisible).toBe(true);
    expect(restored.previewVisible).toBe(true);
    expect(restored.bottomPanelVisible).toBe(true);
    expect(restored.statusBarVisible).toBe(true);
  });

  it('detects Ctrl+K Z chord within timeout window (F205)', () => {
    let now = 1000;
    const detector = new ZenChordDetector({ timeoutMs: 1000, now: () => now });

    expect(detector.handleKeyDown({ key: 'k', ctrlKey: true })).toBe(false);
    now += 400;
    expect(detector.handleKeyDown({ key: 'z' })).toBe(true);

    // Expired chord should not trigger
    expect(detector.handleKeyDown({ key: 'k', ctrlKey: true })).toBe(false);
    now += 1500;
    expect(detector.handleKeyDown({ key: 'z' })).toBe(false);
  });

  it('toggles Presentation / Live Coding Mode with global zoom and chrome hiding (F247)', () => {
    const initial = createWorkbenchShellState('default');
    const presenting = togglePresentationMode(initial, {
      zoomLevel: 1.5,
      keepPreviewVisible: true,
      cursorSpotlight: true,
    });

    expect(presenting.presentationMode.active).toBe(true);
    expect(presenting.presentationMode.zoomLevel).toBe(1.5);
    expect(presenting.presentationMode.cursorSpotlight).toBe(true);
    expect(presenting.topBarVisible).toBe(false);
    expect(presenting.sidebarVisible).toBe(false);
    expect(presenting.statusBarVisible).toBe(false);
    expect(presenting.previewVisible).toBe(true);

    const zoomed = setPresentationZoom(presenting, 4.0);
    expect(zoomed.presentationMode.zoomLevel).toBe(2.5);

    const exited = togglePresentationMode(zoomed);
    expect(exited.presentationMode.active).toBe(false);
    expect(exited.presentationMode.zoomLevel).toBe(1);
    expect(exited.sidebarVisible).toBe(true);
    expect(exited.topBarVisible).toBe(true);
  });

  it('manages SplitPaneManager snap-to-collapse and localStorage persistence (F208)', () => {
    const storage = createMemoryStorage();
    const manager = new SplitPaneManager({ storage });

    manager.registerPane({
      id: 'sidebar',
      initialSize: 260,
      minSize: 160,
      maxSize: 480,
      snapToCollapseThreshold: 80,
    });

    const resized = manager.resize('sidebar', 320);
    expect(resized.size).toBe(320);
    expect(resized.collapsed).toBe(false);

    // Dragging below snap threshold collapses pane to 0
    const snapped = manager.resize('sidebar', 60);
    expect(snapped.collapsed).toBe(true);
    expect(snapped.size).toBe(0);
    expect(snapped.lastExpandedSize).toBe(320);

    // Expand restores last expanded size
    const expanded = manager.expand('sidebar');
    expect(expanded.collapsed).toBe(false);
    expect(expanded.size).toBe(320);

    // New instance restores persisted state from storage
    const restoredManager = new SplitPaneManager({ storage });
    restoredManager.registerPane({
      id: 'sidebar',
      initialSize: 260,
      minSize: 160,
      maxSize: 480,
      snapToCollapseThreshold: 80,
    });
    expect(restoredManager.restore()).toBe(true);
    expect(restoredManager.getPane('sidebar')?.size).toBe(320);
  });

  it('handles ResponsiveWorkbenchState tabs for mobile, tablet, and desktop (F215)', () => {
    const responsive = new ResponsiveWorkbenchState({ initialWidth: 420 });
    let snap = responsive.getSnapshot();
    expect(snap.viewportCategory).toBe('mobile');
    expect(snap.isCompact).toBe(true);
    expect(snap.visiblePanels).toEqual({ editor: true, preview: false, files: false });

    snap = responsive.setActiveTab('preview');
    expect(snap.visiblePanels).toEqual({ editor: false, preview: true, files: false });

    snap = responsive.cycleTab();
    expect(snap.activeTab).toBe('files');
    expect(snap.visiblePanels).toEqual({ editor: false, preview: false, files: true });

    snap = responsive.setViewportWidth(900);
    expect(snap.viewportCategory).toBe('tablet');
    expect(snap.isCompact).toBe(true);

    snap = responsive.setViewportWidth(1440);
    expect(snap.viewportCategory).toBe('desktop');
    expect(snap.isCompact).toBe(false);
    expect(snap.visiblePanels).toEqual({ editor: true, preview: true, files: true });
  });
});

describe('workbench/tabsAndStatus (F206, F207, F209-F212, F214, F220, F221)', () => {
  it('supports TabBarManager reorder, pinning, drag-to-split, and bulk close actions (F206, F207)', () => {
    const tabs = new TabBarManager(
      ['/src/App.vue', '/src/main.ts', '/src/Counter.vue', '/src/utils.ts'],
      '/src/App.vue'
    );

    // Pinning moves tab to left and protects it from normal close / bulk close
    tabs.togglePin('/src/Counter.vue', 'group-1');
    expect(tabs.getGroup('group-1')?.tabs.map((t) => t.path)).toEqual([
      '/src/Counter.vue',
      '/src/App.vue',
      '/src/main.ts',
      '/src/utils.ts',
    ]);

    // Normal close does not close pinned tab
    tabs.closeTab('/src/Counter.vue', 'group-1');
    expect(tabs.getGroup('group-1')?.tabs[0]?.path).toBe('/src/Counter.vue');

    // Reorder respects pinned boundary (unpinned cannot jump ahead of pinned)
    tabs.reorderTab('group-1', 3, 0);
    expect(tabs.getGroup('group-1')?.tabs.map((t) => t.path)).toEqual([
      '/src/Counter.vue',
      '/src/utils.ts',
      '/src/App.vue',
      '/src/main.ts',
    ]);

    // closeToRight closes unpinned tabs to the right of pivot
    tabs.closeToRight('group-1', '/src/App.vue');
    expect(tabs.getGroup('group-1')?.tabs.map((t) => t.path)).toEqual([
      '/src/Counter.vue',
      '/src/utils.ts',
      '/src/App.vue',
    ]);

    // closeSaved keeps dirty and pinned tabs
    tabs.setDirty('/src/App.vue', true);
    tabs.closeSaved('group-1');
    expect(tabs.getGroup('group-1')?.tabs.map((t) => t.path)).toEqual([
      '/src/Counter.vue',
      '/src/App.vue',
    ]);

    // closeOthers keeps keepPath + pinned
    tabs.openTab('/src/Extra.vue', 'group-1');
    tabs.closeOthers('group-1', '/src/Extra.vue');
    expect(tabs.getGroup('group-1')?.tabs.map((t) => t.path)).toEqual([
      '/src/Counter.vue',
      '/src/Extra.vue',
    ]);

    // dragToSplit moves tab into a new group
    const splitSnap = tabs.dragToSplit('group-1', '/src/Extra.vue', 'horizontal');
    expect(splitSnap.groups).toHaveLength(2);
    expect(splitSnap.groups[1]?.tabs.map((t) => t.path)).toEqual(['/src/Extra.vue']);
  });

  it('tracks StatusBarState fields accurately (F209, F210)', () => {
    const status = new StatusBarState({ workspaceName: 'demo-vue', branch: 'feat/hmr' });
    status.setCursorPosition(42, 17);
    status.setEncoding('UTF-8');
    status.setIndentation('tabs', 4);
    status.toggleWordWrap(true);
    status.setDiagnostics(1, 3);
    status.setHmrStatus('ready', 11);
    status.setVueVersion('3.5.13');

    const snap = status.getSnapshot();
    expect(snap.workspaceName).toBe('demo-vue');
    expect(snap.branch).toBe('feat/hmr');
    expect(status.formatCursorLabel()).toBe('Ln 42, Col 17');
    expect(status.formatIndentationLabel()).toBe('Tab Size: 4');
    expect(snap.wordWrap).toBe(true);
    expect(snap.errors).toBe(1);
    expect(snap.warnings).toBe(3);
    expect(snap.hmrStatus).toBe('ready');
    expect(snap.hmrLatencyMs).toBe(11);
    expect(snap.vueVersion).toBe('3.5.13');
  });

  it('normalizes EditorTypographyConfig and exports CSS variables (F211)', () => {
    const normalized = normalizeTypographyConfig({
      fontFamily: 'Fira Code',
      fontSize: 40, // clamped to 32
      lineHeight: 0.5, // clamped to 1.0
      fontLigatures: false,
    });
    expect(normalized.fontFamily).toBe('Fira Code');
    expect(normalized.fontSize).toBe(32);
    expect(normalized.lineHeight).toBe(1.0);
    expect(normalized.fontLigatures).toBe(false);

    const vars = toTypographyCssVars(DEFAULT_EDITOR_TYPOGRAPHY);
    expect(vars['--editor-font-family']).toContain('JetBrains Mono');
    expect(vars['--editor-font-ligatures']).toBe('"liga" 1, "calt" 1');
  });

  it('supports SettingsManager search and bidirectional UI <-> JSON sync (F212)', () => {
    const settings = new SettingsManager();
    const listener = vi.fn();
    const unsubscribe = settings.subscribe(listener);

    expect(settings.search('ligatures')).toHaveLength(1);
    expect(settings.search('editor').length).toBeGreaterThanOrEqual(5);

    expect(settings.set('editor.fontSize', 16)).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    const json = settings.toJson();
    expect(json).toContain('"editor.fontSize": 16');

    const applied = settings.applyJson(
      JSON.stringify({
        'editor.fontSize': 18,
        'editor.wordWrap': true,
        'workbench.preset': 'test-driven',
      })
    );
    expect(applied.ok).toBe(true);
    expect(applied.appliedKeys).toEqual([
      'editor.fontSize',
      'editor.wordWrap',
      'workbench.preset',
    ]);
    expect(settings.get('editor.fontSize')).toBe(18);
    expect(settings.get('editor.wordWrap')).toBe(true);

    const invalid = settings.applyJson(JSON.stringify({ 'editor.fontSize': 999 }));
    expect(invalid.ok).toBe(false);
    expect(invalid.errors[0]).toContain('<= 32');

    unsubscribe();
  });

  it('exposes instructive EMPTY_STATE_SHORTCUTS and categorized SHORTCUT_CHEATSHEET (F214, F221)', () => {
    expect(EMPTY_STATE_SHORTCUTS.length).toBeGreaterThanOrEqual(5);
    expect(getEmptyStateShortcuts('editor').length).toBeGreaterThanOrEqual(3);

    expect(SHORTCUT_CHEATSHEET_TRIGGER).toBe('Ctrl+/');
    expect(SHORTCUT_CHEATSHEET.length).toBeGreaterThanOrEqual(15);

    const grouped = getShortcutsByCategory();
    expect(grouped['Workbench & Layout'].length).toBeGreaterThan(0);
    expect(grouped['Testing & Build'].length).toBeGreaterThan(0);

    expect(searchShortcuts('zen').some((s) => s.keys === 'Ctrl+K Z')).toBe(true);
  });

  it('runs 4-step OnboardingTourController and persists completion (F220)', () => {
    const storage = createMemoryStorage();
    const tour = new OnboardingTourController({ storage });

    expect(ONBOARDING_TOUR_STEPS).toHaveLength(4);
    expect(tour.getTotalSteps()).toBe(4);
    expect(tour.isCompleted()).toBe(false);

    const step1 = tour.start();
    expect(step1?.stepNumber).toBe(1);
    expect(tour.next()?.stepNumber).toBe(2);
    expect(tour.next()?.stepNumber).toBe(3);
    expect(tour.prev()?.stepNumber).toBe(2);
    expect(tour.goTo(3)?.stepNumber).toBe(4);

    // Advancing past step 4 completes tour
    expect(tour.next()).toBeNull();
    expect(tour.isActive()).toBe(false);
    expect(tour.isCompleted()).toBe(true);

    // New controller reads persisted completion
    const reloaded = new OnboardingTourController({ storage });
    expect(reloaded.isCompleted()).toBe(true);
    expect(reloaded.start()).toBeNull(); // skipped because already completed
    expect(reloaded.start(true)?.stepNumber).toBe(1); // forced restart works
  });
});
