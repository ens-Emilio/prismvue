/**
 * Workbench layout presets, Zen mode, Presentation/Live Coding mode,
 * resizable split panes with snap-to-collapse, and responsive mobile/tablet state.
 *
 * Covers: F204, F205, F208, F215, F247.
 */

export type WorkbenchPresetId =
  | 'default'
  | 'focus'
  | 'preview-first'
  | 'test-driven'
  | 'mobile';

export type PreviewDockPosition = 'right' | 'left' | 'bottom' | 'hidden';

export type BottomPanelTab =
  | 'console'
  | 'vitest'
  | 'problems'
  | 'terminal'
  | 'build';

export type MobileWorkbenchTab = 'editor' | 'preview' | 'files';

export interface WorkbenchPresetConfig {
  id: WorkbenchPresetId;
  label: string;
  description: string;
  sidebarVisible: boolean;
  activityBarVisible: boolean;
  statusBarVisible: boolean;
  topBarVisible: boolean;
  previewVisible: boolean;
  previewPosition: PreviewDockPosition;
  bottomPanelVisible: boolean;
  activeBottomTab: BottomPanelTab;
  /** Percentage allocated to the editor pane (0–100) */
  editorRatio: number;
  /** Sidebar width in pixels */
  sidebarWidth: number;
  /** Bottom panel height in pixels */
  bottomPanelHeight: number;
  /** Active tab when running in mobile/tablet layout */
  mobileTab: MobileWorkbenchTab;
}

export interface WorkbenchChromeSnapshot {
  sidebarVisible: boolean;
  activityBarVisible: boolean;
  statusBarVisible: boolean;
  topBarVisible: boolean;
  previewVisible: boolean;
  bottomPanelVisible: boolean;
}

export interface PresentationModeState {
  active: boolean;
  /** Global UI/editor zoom multiplier (1.0 - 2.5) */
  zoomLevel: number;
  hideTopBar: boolean;
  hideSidebar: boolean;
  hideStatusBar: boolean;
  hideActivityBar: boolean;
  hideBottomPanel: boolean;
  cursorSpotlight: boolean;
}

export interface WorkbenchShellState extends WorkbenchPresetConfig {
  activePreset: WorkbenchPresetId;
  zenMode: boolean;
  preZenSnapshot: WorkbenchChromeSnapshot | null;
  presentationMode: PresentationModeState;
  prePresentationSnapshot: WorkbenchChromeSnapshot | null;
}

export const ZEN_MODE_SHORTCUT = 'Ctrl+K Z';
export const PRESENTATION_MODE_SHORTCUT = 'Ctrl+Shift+P';

export const WORKBENCH_PRESETS: Record<WorkbenchPresetId, WorkbenchPresetConfig> = {
  default: {
    id: 'default',
    label: 'Default IDE',
    description: 'Balanced workspace with file explorer, editor, live preview, and console.',
    sidebarVisible: true,
    activityBarVisible: true,
    statusBarVisible: true,
    topBarVisible: true,
    previewVisible: true,
    previewPosition: 'right',
    bottomPanelVisible: true,
    activeBottomTab: 'console',
    editorRatio: 54,
    sidebarWidth: 260,
    bottomPanelHeight: 220,
    mobileTab: 'editor',
  },
  focus: {
    id: 'focus',
    label: 'Focus Coding',
    description: 'Maximizes editor space by collapsing sidebar and bottom drawer.',
    sidebarVisible: false,
    activityBarVisible: true,
    statusBarVisible: true,
    topBarVisible: true,
    previewVisible: false,
    previewPosition: 'hidden',
    bottomPanelVisible: false,
    activeBottomTab: 'problems',
    editorRatio: 100,
    sidebarWidth: 240,
    bottomPanelHeight: 200,
    mobileTab: 'editor',
  },
  'preview-first': {
    id: 'preview-first',
    label: 'Preview First',
    description: 'Prioritizes the live preview viewport for UI design and rapid visual iteration.',
    sidebarVisible: false,
    activityBarVisible: true,
    statusBarVisible: true,
    topBarVisible: true,
    previewVisible: true,
    previewPosition: 'right',
    bottomPanelVisible: false,
    activeBottomTab: 'console',
    editorRatio: 38,
    sidebarWidth: 240,
    bottomPanelHeight: 200,
    mobileTab: 'preview',
  },
  'test-driven': {
    id: 'test-driven',
    label: 'Test-Driven (TDD)',
    description: 'Keeps Vitest runner prominent alongside the editor for fast red-green-refactor cycles.',
    sidebarVisible: true,
    activityBarVisible: true,
    statusBarVisible: true,
    topBarVisible: true,
    previewVisible: true,
    previewPosition: 'right',
    bottomPanelVisible: true,
    activeBottomTab: 'vitest',
    editorRatio: 60,
    sidebarWidth: 240,
    bottomPanelHeight: 280,
    mobileTab: 'editor',
  },
  mobile: {
    id: 'mobile',
    label: 'Mobile / Compact',
    description: 'Single-pane tabbed workflow optimized for phones and narrow tablets.',
    sidebarVisible: false,
    activityBarVisible: false,
    statusBarVisible: true,
    topBarVisible: true,
    previewVisible: false,
    previewPosition: 'hidden',
    bottomPanelVisible: false,
    activeBottomTab: 'console',
    editorRatio: 100,
    sidebarWidth: 260,
    bottomPanelHeight: 180,
    mobileTab: 'editor',
  },
};

export function getWorkbenchPreset(id: WorkbenchPresetId): WorkbenchPresetConfig {
  return { ...WORKBENCH_PRESETS[id] };
}

export function listWorkbenchPresets(): WorkbenchPresetConfig[] {
  return Object.values(WORKBENCH_PRESETS).map((preset) => ({ ...preset }));
}

export function createWorkbenchShellState(
  presetId: WorkbenchPresetId = 'default'
): WorkbenchShellState {
  const preset = getWorkbenchPreset(presetId);
  return {
    ...preset,
    activePreset: presetId,
    zenMode: false,
    preZenSnapshot: null,
    presentationMode: {
      active: false,
      zoomLevel: 1,
      hideTopBar: true,
      hideSidebar: true,
      hideStatusBar: true,
      hideActivityBar: true,
      hideBottomPanel: true,
      cursorSpotlight: false,
    },
    prePresentationSnapshot: null,
  };
}

export function applyWorkbenchPreset(
  state: WorkbenchShellState,
  presetId: WorkbenchPresetId
): WorkbenchShellState {
  const preset = getWorkbenchPreset(presetId);
  return {
    ...state,
    ...preset,
    activePreset: presetId,
    zenMode: false,
    preZenSnapshot: null,
    presentationMode: {
      ...state.presentationMode,
      active: false,
      zoomLevel: 1,
    },
    prePresentationSnapshot: null,
  };
}

function captureChromeSnapshot(state: WorkbenchShellState): WorkbenchChromeSnapshot {
  return {
    sidebarVisible: state.sidebarVisible,
    activityBarVisible: state.activityBarVisible,
    statusBarVisible: state.statusBarVisible,
    topBarVisible: state.topBarVisible,
    previewVisible: state.previewVisible,
    bottomPanelVisible: state.bottomPanelVisible,
  };
}

/**
 * Toggle Zen Mode (F205, Ctrl+K Z).
 * Entering Zen Mode hides all non-editor chrome and saves a snapshot so exiting
 * restores the exact prior panel visibility.
 */
export function toggleZenMode(
  state: WorkbenchShellState,
  force?: boolean
): WorkbenchShellState {
  const nextActive = force ?? !state.zenMode;
  if (nextActive === state.zenMode) {
    return state;
  }

  if (nextActive) {
    const snapshot = captureChromeSnapshot(state);
    return {
      ...state,
      zenMode: true,
      preZenSnapshot: snapshot,
      sidebarVisible: false,
      activityBarVisible: false,
      statusBarVisible: false,
      topBarVisible: false,
      previewVisible: false,
      bottomPanelVisible: false,
    };
  }

  const restore = state.preZenSnapshot ?? {
    sidebarVisible: WORKBENCH_PRESETS[state.activePreset].sidebarVisible,
    activityBarVisible: WORKBENCH_PRESETS[state.activePreset].activityBarVisible,
    statusBarVisible: WORKBENCH_PRESETS[state.activePreset].statusBarVisible,
    topBarVisible: WORKBENCH_PRESETS[state.activePreset].topBarVisible,
    previewVisible: WORKBENCH_PRESETS[state.activePreset].previewVisible,
    bottomPanelVisible: WORKBENCH_PRESETS[state.activePreset].bottomPanelVisible,
  };

  return {
    ...state,
    ...restore,
    zenMode: false,
    preZenSnapshot: null,
  };
}

/**
 * Matches the two-chord shortcut Ctrl+K Z (or Cmd+K Z on macOS).
 */
export class ZenChordDetector {
  private chordArmedAt: number | null = null;
  private readonly timeoutMs: number;
  private readonly now: () => number;

  constructor(options?: { timeoutMs?: number; now?: () => number }) {
    this.timeoutMs = options?.timeoutMs ?? 1500;
    this.now = options?.now ?? (() => Date.now());
  }

  handleKeyDown(event: {
    key: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
  }): boolean {
    const key = event.key.toLowerCase();
    const hasMod = Boolean(event.ctrlKey || event.metaKey);

    if (hasMod && !event.altKey && key === 'k') {
      this.chordArmedAt = this.now();
      return false;
    }

    if (this.chordArmedAt !== null) {
      const elapsed = this.now() - this.chordArmedAt;
      this.chordArmedAt = null;
      if (elapsed <= this.timeoutMs && key === 'z') {
        return true;
      }
    }

    return false;
  }

  reset(): void {
    this.chordArmedAt = null;
  }
}

const MIN_PRESENTATION_ZOOM = 1.0;
const MAX_PRESENTATION_ZOOM = 2.5;
const DEFAULT_PRESENTATION_ZOOM = 1.35;

export function clampPresentationZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return DEFAULT_PRESENTATION_ZOOM;
  return Math.round(Math.min(MAX_PRESENTATION_ZOOM, Math.max(MIN_PRESENTATION_ZOOM, zoom)) * 100) / 100;
}

/**
 * Toggle Presentation / Live Coding Mode (F247).
 * Applies global zoom and hides IDE chrome while keeping the editor and optional preview clean.
 */
export function togglePresentationMode(
  state: WorkbenchShellState,
  options?: {
    force?: boolean;
    zoomLevel?: number;
    keepPreviewVisible?: boolean;
    cursorSpotlight?: boolean;
  }
): WorkbenchShellState {
  const nextActive = options?.force ?? !state.presentationMode.active;

  if (nextActive) {
    const snapshot = state.presentationMode.active
      ? state.prePresentationSnapshot
      : captureChromeSnapshot(state);
    const zoomLevel = clampPresentationZoom(
      options?.zoomLevel ??
        (state.presentationMode.zoomLevel > 1
          ? state.presentationMode.zoomLevel
          : DEFAULT_PRESENTATION_ZOOM)
    );
    const keepPreview = options?.keepPreviewVisible ?? state.previewVisible;

    return {
      ...state,
      zenMode: false,
      prePresentationSnapshot: snapshot,
      sidebarVisible: false,
      activityBarVisible: false,
      statusBarVisible: false,
      topBarVisible: false,
      bottomPanelVisible: false,
      previewVisible: keepPreview,
      presentationMode: {
        ...state.presentationMode,
        active: true,
        zoomLevel,
        cursorSpotlight: options?.cursorSpotlight ?? state.presentationMode.cursorSpotlight,
      },
    };
  }

  const restore = state.prePresentationSnapshot ?? {
    sidebarVisible: WORKBENCH_PRESETS[state.activePreset].sidebarVisible,
    activityBarVisible: WORKBENCH_PRESETS[state.activePreset].activityBarVisible,
    statusBarVisible: WORKBENCH_PRESETS[state.activePreset].statusBarVisible,
    topBarVisible: WORKBENCH_PRESETS[state.activePreset].topBarVisible,
    previewVisible: WORKBENCH_PRESETS[state.activePreset].previewVisible,
    bottomPanelVisible: WORKBENCH_PRESETS[state.activePreset].bottomPanelVisible,
  };

  return {
    ...state,
    ...restore,
    prePresentationSnapshot: null,
    presentationMode: {
      ...state.presentationMode,
      active: false,
      zoomLevel: 1,
    },
  };
}

export function setPresentationZoom(
  state: WorkbenchShellState,
  zoomLevel: number
): WorkbenchShellState {
  return {
    ...state,
    presentationMode: {
      ...state.presentationMode,
      zoomLevel: clampPresentationZoom(zoomLevel),
    },
  };
}

// ---------------------------------------------------------------------------
// F208: SplitPaneManager (snap-to-collapse + localStorage persistence)
// ---------------------------------------------------------------------------

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface SplitPaneConfig {
  id: string;
  initialSize: number;
  minSize: number;
  maxSize: number;
  /** Dragging below this value snaps the pane to collapsed (0). */
  snapToCollapseThreshold?: number;
  collapsible?: boolean;
  collapsed?: boolean;
}

export interface SplitPaneState {
  id: string;
  size: number;
  minSize: number;
  maxSize: number;
  snapToCollapseThreshold: number;
  collapsible: boolean;
  collapsed: boolean;
  lastExpandedSize: number;
}

const DEFAULT_SPLIT_STORAGE_KEY = 'prismvue_split_panes_v1';

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted sandboxes
  }
  return null;
}

export class SplitPaneManager {
  private readonly panes = new Map<string, SplitPaneState>();
  private readonly defaults = new Map<string, SplitPaneConfig>();
  private readonly storage: StorageLike | null;
  private readonly storageKey: string;

  constructor(options?: { storage?: StorageLike | null; storageKey?: string }) {
    this.storage = options && 'storage' in options ? (options.storage ?? null) : getDefaultStorage();
    this.storageKey = options?.storageKey ?? DEFAULT_SPLIT_STORAGE_KEY;
  }

  registerPane(config: SplitPaneConfig): SplitPaneState {
    const clampedInitial = Math.min(config.maxSize, Math.max(config.minSize, config.initialSize));
    const collapsible = config.collapsible ?? true;
    const collapsed = Boolean(config.collapsed && collapsible);
    const state: SplitPaneState = {
      id: config.id,
      size: collapsed ? 0 : clampedInitial,
      minSize: config.minSize,
      maxSize: config.maxSize,
      snapToCollapseThreshold: config.snapToCollapseThreshold ?? Math.round(config.minSize * 0.5),
      collapsible,
      collapsed,
      lastExpandedSize: clampedInitial,
    };

    this.defaults.set(config.id, { ...config });
    this.panes.set(config.id, state);
    return { ...state };
  }

  getPane(id: string): SplitPaneState | undefined {
    const pane = this.panes.get(id);
    return pane ? { ...pane } : undefined;
  }

  getAllPanes(): SplitPaneState[] {
    return Array.from(this.panes.values()).map((pane) => ({ ...pane }));
  }

  resize(id: string, requestedSize: number): SplitPaneState {
    const pane = this.panes.get(id);
    if (!pane) {
      throw new Error(`Split pane "${id}" is not registered.`);
    }

    if (pane.collapsible && requestedSize <= pane.snapToCollapseThreshold) {
      pane.collapsed = true;
      pane.size = 0;
      this.persist();
      return { ...pane };
    }

    const clamped = Math.min(pane.maxSize, Math.max(pane.minSize, Math.round(requestedSize)));
    pane.collapsed = false;
    pane.size = clamped;
    pane.lastExpandedSize = clamped;
    this.persist();
    return { ...pane };
  }

  collapse(id: string): SplitPaneState {
    const pane = this.panes.get(id);
    if (!pane) {
      throw new Error(`Split pane "${id}" is not registered.`);
    }
    if (!pane.collapsible) {
      return { ...pane };
    }
    if (!pane.collapsed && pane.size > 0) {
      pane.lastExpandedSize = pane.size;
    }
    pane.collapsed = true;
    pane.size = 0;
    this.persist();
    return { ...pane };
  }

  expand(id: string): SplitPaneState {
    const pane = this.panes.get(id);
    if (!pane) {
      throw new Error(`Split pane "${id}" is not registered.`);
    }
    pane.collapsed = false;
    pane.size = Math.min(pane.maxSize, Math.max(pane.minSize, pane.lastExpandedSize));
    this.persist();
    return { ...pane };
  }

  toggle(id: string): SplitPaneState {
    const pane = this.panes.get(id);
    if (!pane) {
      throw new Error(`Split pane "${id}" is not registered.`);
    }
    return pane.collapsed ? this.expand(id) : this.collapse(id);
  }

  reset(id: string): SplitPaneState {
    const config = this.defaults.get(id);
    if (!config) {
      throw new Error(`Split pane "${id}" is not registered.`);
    }
    const resetState = this.registerPane(config);
    this.persist();
    return resetState;
  }

  persist(): boolean {
    if (!this.storage) return false;
    const payload: Record<string, { size: number; collapsed: boolean; lastExpandedSize: number }> = {};
    for (const [id, pane] of this.panes.entries()) {
      payload[id] = {
        size: pane.size,
        collapsed: pane.collapsed,
        lastExpandedSize: pane.lastExpandedSize,
      };
    }
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  restore(): boolean {
    if (!this.storage) return false;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as Record<
        string,
        { size?: number; collapsed?: boolean; lastExpandedSize?: number }
      >;

      let restoredAny = false;
      for (const [id, saved] of Object.entries(parsed)) {
        const pane = this.panes.get(id);
        if (!pane || !saved) continue;

        const restoredExpanded =
          typeof saved.lastExpandedSize === 'number'
            ? Math.min(pane.maxSize, Math.max(pane.minSize, saved.lastExpandedSize))
            : pane.lastExpandedSize;
        pane.lastExpandedSize = restoredExpanded;

        if (saved.collapsed && pane.collapsible) {
          pane.collapsed = true;
          pane.size = 0;
        } else if (typeof saved.size === 'number') {
          pane.collapsed = false;
          pane.size = Math.min(pane.maxSize, Math.max(pane.minSize, saved.size));
        }
        restoredAny = true;
      }

      return restoredAny;
    } catch {
      return false;
    }
  }
}

// ---------------------------------------------------------------------------
// F215: ResponsiveWorkbenchState (editor | preview | files tabs on small screens)
// ---------------------------------------------------------------------------

export type ViewportCategory = 'mobile' | 'tablet' | 'desktop';

export interface ResponsiveBreakpoints {
  mobileMaxWidth: number;
  tabletMaxWidth: number;
}

export interface ResponsiveWorkbenchSnapshot {
  viewportWidth: number;
  viewportCategory: ViewportCategory;
  isCompact: boolean;
  activeTab: MobileWorkbenchTab;
  availableTabs: MobileWorkbenchTab[];
  visiblePanels: {
    editor: boolean;
    preview: boolean;
    files: boolean;
  };
}

export class ResponsiveWorkbenchState {
  private viewportWidth: number;
  private activeTab: MobileWorkbenchTab;
  private readonly breakpoints: ResponsiveBreakpoints;
  private readonly availableTabs: MobileWorkbenchTab[] = ['editor', 'preview', 'files'];

  constructor(options?: {
    initialWidth?: number;
    initialTab?: MobileWorkbenchTab;
    breakpoints?: Partial<ResponsiveBreakpoints>;
  }) {
    this.viewportWidth = options?.initialWidth ?? 1280;
    this.activeTab = options?.initialTab ?? 'editor';
    this.breakpoints = {
      mobileMaxWidth: options?.breakpoints?.mobileMaxWidth ?? 768,
      tabletMaxWidth: options?.breakpoints?.tabletMaxWidth ?? 1024,
    };
  }

  setViewportWidth(width: number): ResponsiveWorkbenchSnapshot {
    this.viewportWidth = Math.max(320, Math.round(width));
    return this.getSnapshot();
  }

  setActiveTab(tab: MobileWorkbenchTab): ResponsiveWorkbenchSnapshot {
    this.activeTab = tab;
    return this.getSnapshot();
  }

  cycleTab(): ResponsiveWorkbenchSnapshot {
    const idx = this.availableTabs.indexOf(this.activeTab);
    const next = this.availableTabs[(idx + 1) % this.availableTabs.length] ?? 'editor';
    this.activeTab = next;
    return this.getSnapshot();
  }

  getViewportCategory(): ViewportCategory {
    if (this.viewportWidth <= this.breakpoints.mobileMaxWidth) {
      return 'mobile';
    }
    if (this.viewportWidth <= this.breakpoints.tabletMaxWidth) {
      return 'tablet';
    }
    return 'desktop';
  }

  getSnapshot(): ResponsiveWorkbenchSnapshot {
    const viewportCategory = this.getViewportCategory();
    const isCompact = viewportCategory !== 'desktop';

    const visiblePanels = isCompact
      ? {
          editor: this.activeTab === 'editor',
          preview: this.activeTab === 'preview',
          files: this.activeTab === 'files',
        }
      : {
          editor: true,
          preview: true,
          files: true,
        };

    return {
      viewportWidth: this.viewportWidth,
      viewportCategory,
      isCompact,
      activeTab: this.activeTab,
      availableTabs: [...this.availableTabs],
      visiblePanels,
    };
  }
}
