/**
 * Tab bar management, status bar state, editor typography, settings UI<->JSON sync,
 * instructive empty states, 4-step onboarding tour, and keyboard shortcut cheat sheet.
 *
 * Covers: F206, F207, F209, F210, F211, F212, F214, F220, F221.
 */

import type { StorageLike } from './layoutPresets';

// ---------------------------------------------------------------------------
// F206, F207: TabBarManager (DnD reorder, drag-to-split, pinned tabs, bulk close)
// ---------------------------------------------------------------------------

export interface TabItem {
  path: string;
  title: string;
  dirty: boolean;
  pinned: boolean;
}

export interface TabGroup {
  id: string;
  tabs: TabItem[];
  activePath: string | null;
}

export type SplitDirection = 'horizontal' | 'vertical';

export interface TabBarSnapshot {
  groups: TabGroup[];
  focusedGroupId: string;
  splitDirection: SplitDirection;
}

function getFileTitle(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export class TabBarManager {
  private groups: TabGroup[];
  private focusedGroupId: string;
  private splitDirection: SplitDirection = 'horizontal';
  private groupCounter = 1;

  constructor(initialPaths: string[] = [], activePath?: string | null) {
    const uniquePaths = Array.from(new Set(initialPaths));
    const tabs: TabItem[] = uniquePaths.map((p) => ({
      path: p,
      title: getFileTitle(p),
      dirty: false,
      pinned: false,
    }));

    this.groups = [
      {
        id: 'group-1',
        tabs,
        activePath:
          activePath && uniquePaths.includes(activePath)
            ? activePath
            : (tabs[0]?.path ?? null),
      },
    ];
    this.focusedGroupId = 'group-1';
  }

  getSnapshot(): TabBarSnapshot {
    return {
      groups: this.groups.map((g) => ({
        id: g.id,
        activePath: g.activePath,
        tabs: g.tabs.map((t) => ({ ...t })),
      })),
      focusedGroupId: this.focusedGroupId,
      splitDirection: this.splitDirection,
    };
  }

  getGroup(groupId: string): TabGroup | undefined {
    const group = this.groups.find((g) => g.id === groupId);
    if (!group) return undefined;
    return {
      id: group.id,
      activePath: group.activePath,
      tabs: group.tabs.map((t) => ({ ...t })),
    };
  }

  openTab(path: string, groupId?: string): TabBarSnapshot {
    const target = this.findGroup(groupId ?? this.focusedGroupId) ?? this.groups[0];
    if (!target) return this.getSnapshot();

    const existing = target.tabs.find((t) => t.path === path);
    if (!existing) {
      target.tabs.push({
        path,
        title: getFileTitle(path),
        dirty: false,
        pinned: false,
      });
    }
    target.activePath = path;
    this.focusedGroupId = target.id;
    return this.getSnapshot();
  }

  setDirty(path: string, dirty: boolean): TabBarSnapshot {
    for (const group of this.groups) {
      for (const tab of group.tabs) {
        if (tab.path === path) {
          tab.dirty = dirty;
        }
      }
    }
    return this.getSnapshot();
  }

  /**
   * Pin or unpin a tab. Pinned tabs are automatically grouped on the left of the tab bar.
   */
  togglePin(path: string, groupId?: string): TabBarSnapshot {
    const group = this.findGroup(groupId ?? this.focusedGroupId);
    if (!group) return this.getSnapshot();

    const idx = group.tabs.findIndex((t) => t.path === path);
    if (idx === -1) return this.getSnapshot();

    const tab = group.tabs[idx];
    if (!tab) return this.getSnapshot();
    tab.pinned = !tab.pinned;

    // Partition so pinned tabs remain on the left in stable order
    const pinned = group.tabs.filter((t) => t.pinned);
    const unpinned = group.tabs.filter((t) => !t.pinned);
    group.tabs = [...pinned, ...unpinned];

    return this.getSnapshot();
  }

  /**
   * Drag-and-drop reorder within a group, respecting the pinned / unpinned boundary.
   */
  reorderTab(groupId: string, fromIndex: number, toIndex: number): TabBarSnapshot {
    const group = this.findGroup(groupId);
    if (!group) return this.getSnapshot();
    if (fromIndex < 0 || fromIndex >= group.tabs.length) return this.getSnapshot();

    const moving = group.tabs[fromIndex];
    if (!moving) return this.getSnapshot();

    const pinnedCount = group.tabs.filter((t) => t.pinned).length;
    const minTarget = moving.pinned ? 0 : pinnedCount;
    const maxTarget = moving.pinned ? Math.max(0, pinnedCount - 1) : group.tabs.length - 1;
    const clampedTo = Math.min(maxTarget, Math.max(minTarget, toIndex));

    if (clampedTo === fromIndex) return this.getSnapshot();

    const nextTabs = [...group.tabs];
    const [removed] = nextTabs.splice(fromIndex, 1);
    if (!removed) return this.getSnapshot();
    nextTabs.splice(clampedTo, 0, removed);
    group.tabs = nextTabs;

    return this.getSnapshot();
  }

  /**
   * Drag-to-split: moves (or opens) a tab into a new split group or secondary group.
   */
  dragToSplit(
    sourceGroupId: string,
    path: string,
    direction: SplitDirection = 'horizontal',
    options?: { move?: boolean }
  ): TabBarSnapshot {
    const source = this.findGroup(sourceGroupId);
    if (!source) return this.getSnapshot();

    const sourceTab = source.tabs.find((t) => t.path === path);
    if (!sourceTab) return this.getSnapshot();

    this.splitDirection = direction;
    const shouldMove = options?.move ?? true;

    let target = this.groups.find((g) => g.id !== sourceGroupId);
    if (!target) {
      this.groupCounter += 1;
      target = {
        id: `group-${this.groupCounter}`,
        tabs: [],
        activePath: null,
      };
      this.groups.push(target);
    }

    if (!target.tabs.some((t) => t.path === path)) {
      target.tabs.push({ ...sourceTab, pinned: false });
    }
    target.activePath = path;
    this.focusedGroupId = target.id;

    if (shouldMove && source.tabs.length > 1) {
      this.removeTabFromGroup(source, path);
    }

    this.cleanupEmptyGroups();
    return this.getSnapshot();
  }

  closeTab(path: string, groupId?: string, options?: { force?: boolean }): TabBarSnapshot {
    const group = this.findGroup(groupId ?? this.focusedGroupId);
    if (!group) return this.getSnapshot();

    const tab = group.tabs.find((t) => t.path === path);
    if (!tab) return this.getSnapshot();
    if (tab.pinned && !options?.force) {
      return this.getSnapshot();
    }

    this.removeTabFromGroup(group, path);
    this.cleanupEmptyGroups();
    return this.getSnapshot();
  }

  /**
   * Closes all unpinned tabs except `keepPath`.
   */
  closeOthers(groupId: string, keepPath: string): TabBarSnapshot {
    const group = this.findGroup(groupId);
    if (!group) return this.getSnapshot();

    group.tabs = group.tabs.filter((t) => t.path === keepPath || t.pinned);
    group.activePath = group.tabs.some((t) => t.path === keepPath)
      ? keepPath
      : (group.tabs[0]?.path ?? null);

    this.cleanupEmptyGroups();
    return this.getSnapshot();
  }

  /**
   * Closes all non-dirty, non-pinned tabs in the group.
   */
  closeSaved(groupId: string): TabBarSnapshot {
    const group = this.findGroup(groupId);
    if (!group) return this.getSnapshot();

    group.tabs = group.tabs.filter((t) => t.dirty || t.pinned);
    if (group.activePath && !group.tabs.some((t) => t.path === group.activePath)) {
      group.activePath = group.tabs[group.tabs.length - 1]?.path ?? null;
    }

    this.cleanupEmptyGroups();
    return this.getSnapshot();
  }

  /**
   * Closes all unpinned tabs positioned to the right of `pivotPath`.
   */
  closeToRight(groupId: string, pivotPath: string): TabBarSnapshot {
    const group = this.findGroup(groupId);
    if (!group) return this.getSnapshot();

    const pivotIdx = group.tabs.findIndex((t) => t.path === pivotPath);
    if (pivotIdx === -1) return this.getSnapshot();

    group.tabs = group.tabs.filter((tab, idx) => idx <= pivotIdx || tab.pinned);
    if (group.activePath && !group.tabs.some((t) => t.path === group.activePath)) {
      group.activePath = pivotPath;
    }

    this.cleanupEmptyGroups();
    return this.getSnapshot();
  }

  private findGroup(groupId: string): TabGroup | undefined {
    return this.groups.find((g) => g.id === groupId);
  }

  private removeTabFromGroup(group: TabGroup, path: string): void {
    const idx = group.tabs.findIndex((t) => t.path === path);
    if (idx === -1) return;
    group.tabs.splice(idx, 1);
    if (group.activePath === path) {
      group.activePath = group.tabs[Math.min(idx, group.tabs.length - 1)]?.path ?? null;
    }
  }

  private cleanupEmptyGroups(): void {
    if (this.groups.length > 1) {
      this.groups = this.groups.filter((g) => g.tabs.length > 0);
      if (this.groups.length === 0) {
        this.groups = [{ id: 'group-1', tabs: [], activePath: null }];
      }
    }
    if (!this.groups.some((g) => g.id === this.focusedGroupId)) {
      this.focusedGroupId = this.groups[0]?.id ?? 'group-1';
    }
  }
}

// ---------------------------------------------------------------------------
// F209, F210: StatusBarState & Manager
// ---------------------------------------------------------------------------

export type FileEncoding = 'UTF-8' | 'UTF-16LE' | 'ISO-8859-1';
export type IndentMode = 'spaces' | 'tabs';
export type IndentSize = 2 | 4;
export type HmrStatus = 'idle' | 'updating' | 'ready' | 'error';

export interface StatusBarSnapshot {
  workspaceName: string;
  branch: string;
  line: number;
  column: number;
  encoding: FileEncoding;
  indentMode: IndentMode;
  indentSize: IndentSize;
  wordWrap: boolean;
  errors: number;
  warnings: number;
  hmrStatus: HmrStatus;
  hmrLatencyMs: number | null;
  vueVersion: string;
}

export class StatusBarState {
  private state: StatusBarSnapshot;

  constructor(initial?: Partial<StatusBarSnapshot>) {
    this.state = {
      workspaceName: initial?.workspaceName ?? 'prismvue-app',
      branch: initial?.branch ?? 'main',
      line: initial?.line ?? 1,
      column: initial?.column ?? 1,
      encoding: initial?.encoding ?? 'UTF-8',
      indentMode: initial?.indentMode ?? 'spaces',
      indentSize: initial?.indentSize ?? 2,
      wordWrap: initial?.wordWrap ?? false,
      errors: initial?.errors ?? 0,
      warnings: initial?.warnings ?? 0,
      hmrStatus: initial?.hmrStatus ?? 'ready',
      hmrLatencyMs: initial?.hmrLatencyMs ?? 12,
      vueVersion: initial?.vueVersion ?? '3.5.13',
    };
  }

  getSnapshot(): StatusBarSnapshot {
    return { ...this.state };
  }

  setWorkspace(workspaceName: string, branch?: string): StatusBarSnapshot {
    this.state.workspaceName = workspaceName;
    if (branch !== undefined) {
      this.state.branch = branch;
    }
    return this.getSnapshot();
  }

  setCursorPosition(line: number, column: number): StatusBarSnapshot {
    this.state.line = Math.max(1, Math.floor(line));
    this.state.column = Math.max(1, Math.floor(column));
    return this.getSnapshot();
  }

  setEncoding(encoding: FileEncoding): StatusBarSnapshot {
    this.state.encoding = encoding;
    return this.getSnapshot();
  }

  setIndentation(mode: IndentMode, size: IndentSize = this.state.indentSize): StatusBarSnapshot {
    this.state.indentMode = mode;
    this.state.indentSize = size;
    return this.getSnapshot();
  }

  toggleWordWrap(force?: boolean): StatusBarSnapshot {
    this.state.wordWrap = force ?? !this.state.wordWrap;
    return this.getSnapshot();
  }

  setDiagnostics(errors: number, warnings: number): StatusBarSnapshot {
    this.state.errors = Math.max(0, Math.floor(errors));
    this.state.warnings = Math.max(0, Math.floor(warnings));
    return this.getSnapshot();
  }

  setHmrStatus(status: HmrStatus, latencyMs?: number | null): StatusBarSnapshot {
    this.state.hmrStatus = status;
    if (latencyMs !== undefined) {
      this.state.hmrLatencyMs = latencyMs;
    }
    return this.getSnapshot();
  }

  setVueVersion(version: string): StatusBarSnapshot {
    this.state.vueVersion = version;
    return this.getSnapshot();
  }

  formatIndentationLabel(): string {
    return this.state.indentMode === 'tabs'
      ? `Tab Size: ${this.state.indentSize}`
      : `Spaces: ${this.state.indentSize}`;
  }

  formatCursorLabel(): string {
    return `Ln ${this.state.line}, Col ${this.state.column}`;
  }
}

// ---------------------------------------------------------------------------
// F211: EditorTypographyConfig
// ---------------------------------------------------------------------------

export interface EditorTypographyConfig {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  fontLigatures: boolean;
  letterSpacing: number;
}

export const AVAILABLE_MONO_FONTS: readonly string[] = [
  'JetBrains Mono',
  'Fira Code',
  'Cascadia Code',
  'IBM Plex Mono',
  'Source Code Pro',
  'ui-monospace',
];

export const DEFAULT_EDITOR_TYPOGRAPHY: EditorTypographyConfig = {
  fontFamily: 'JetBrains Mono',
  fontSize: 14,
  lineHeight: 1.6,
  fontLigatures: true,
  letterSpacing: 0,
};

export function normalizeTypographyConfig(
  partial: Partial<EditorTypographyConfig>
): EditorTypographyConfig {
  const fontSize =
    typeof partial.fontSize === 'number' && Number.isFinite(partial.fontSize)
      ? Math.min(32, Math.max(10, Math.round(partial.fontSize)))
      : DEFAULT_EDITOR_TYPOGRAPHY.fontSize;

  const lineHeight =
    typeof partial.lineHeight === 'number' && Number.isFinite(partial.lineHeight)
      ? Math.round(Math.min(2.5, Math.max(1.0, partial.lineHeight)) * 100) / 100
      : DEFAULT_EDITOR_TYPOGRAPHY.lineHeight;

  const letterSpacing =
    typeof partial.letterSpacing === 'number' && Number.isFinite(partial.letterSpacing)
      ? Math.round(Math.min(4, Math.max(-1, partial.letterSpacing)) * 100) / 100
      : DEFAULT_EDITOR_TYPOGRAPHY.letterSpacing;

  const fontFamily =
    typeof partial.fontFamily === 'string' && partial.fontFamily.trim().length > 0
      ? partial.fontFamily.trim()
      : DEFAULT_EDITOR_TYPOGRAPHY.fontFamily;

  return {
    fontFamily,
    fontSize,
    lineHeight,
    fontLigatures:
      typeof partial.fontLigatures === 'boolean'
        ? partial.fontLigatures
        : DEFAULT_EDITOR_TYPOGRAPHY.fontLigatures,
    letterSpacing,
  };
}

export function toTypographyCssVars(config: EditorTypographyConfig): Record<string, string> {
  return {
    '--editor-font-family': `"${config.fontFamily}", ui-monospace, SFMono-Regular, Menlo, monospace`,
    '--editor-font-size': `${config.fontSize}px`,
    '--editor-line-height': `${config.lineHeight}`,
    '--editor-font-ligatures': config.fontLigatures ? '"liga" 1, "calt" 1' : '"liga" 0, "calt" 0',
    '--editor-letter-spacing': `${config.letterSpacing}px`,
  };
}

// ---------------------------------------------------------------------------
// F212: SettingsManager (Search + bidirectional UI <-> JSON sync)
// ---------------------------------------------------------------------------

export type SettingValueType = 'boolean' | 'number' | 'string' | 'enum';
export type SettingPrimitive = boolean | number | string;

export interface SettingDefinition {
  key: string;
  label: string;
  description: string;
  category: 'editor' | 'workbench' | 'preview' | 'testing';
  type: SettingValueType;
  defaultValue: SettingPrimitive;
  options?: readonly SettingPrimitive[];
  min?: number;
  max?: number;
}

export const DEFAULT_SETTINGS_SCHEMA: readonly SettingDefinition[] = [
  {
    key: 'editor.fontFamily',
    label: 'Editor Font Family',
    description: 'Primary monospace font family used in the code editor.',
    category: 'editor',
    type: 'enum',
    defaultValue: 'JetBrains Mono',
    options: AVAILABLE_MONO_FONTS,
  },
  {
    key: 'editor.fontSize',
    label: 'Editor Font Size',
    description: 'Font size in pixels for the code editor.',
    category: 'editor',
    type: 'number',
    defaultValue: 14,
    min: 10,
    max: 32,
  },
  {
    key: 'editor.lineHeight',
    label: 'Editor Line Height',
    description: 'Line height multiplier for editor lines.',
    category: 'editor',
    type: 'number',
    defaultValue: 1.6,
    min: 1.0,
    max: 2.5,
  },
  {
    key: 'editor.fontLigatures',
    label: 'Font Ligatures',
    description: 'Enable typographic ligatures (e.g., =>, !==, ===).',
    category: 'editor',
    type: 'boolean',
    defaultValue: true,
  },
  {
    key: 'editor.wordWrap',
    label: 'Word Wrap',
    description: 'Wrap long lines inside the editor viewport.',
    category: 'editor',
    type: 'boolean',
    defaultValue: false,
  },
  {
    key: 'editor.tabSize',
    label: 'Tab Size',
    description: 'Number of spaces per indentation level.',
    category: 'editor',
    type: 'enum',
    defaultValue: 2,
    options: [2, 4],
  },
  {
    key: 'workbench.preset',
    label: 'Workbench Layout Preset',
    description: 'Default workbench arrangement on startup.',
    category: 'workbench',
    type: 'enum',
    defaultValue: 'default',
    options: ['default', 'focus', 'preview-first', 'test-driven', 'mobile'],
  },
  {
    key: 'preview.autoReload',
    label: 'Preview Auto-Reload',
    description: 'Automatically trigger HMR updates when files change.',
    category: 'preview',
    type: 'boolean',
    defaultValue: true,
  },
  {
    key: 'testing.watchMode',
    label: 'Vitest Watch Mode',
    description: 'Re-run affected Vitest suites automatically on save.',
    category: 'testing',
    type: 'boolean',
    defaultValue: true,
  },
];

export interface ApplyJsonResult {
  ok: boolean;
  appliedKeys: string[];
  errors: string[];
}

export type SettingsListener = (values: Record<string, SettingPrimitive>) => void;

export class SettingsManager {
  private readonly schema: Map<string, SettingDefinition>;
  private readonly values: Map<string, SettingPrimitive>;
  private readonly listeners = new Set<SettingsListener>();

  constructor(
    schema: readonly SettingDefinition[] = DEFAULT_SETTINGS_SCHEMA,
    initialValues?: Record<string, SettingPrimitive>
  ) {
    this.schema = new Map();
    this.values = new Map();

    for (const def of schema) {
      this.schema.set(def.key, def);
      this.values.set(def.key, def.defaultValue);
    }

    if (initialValues) {
      for (const [key, value] of Object.entries(initialValues)) {
        if (this.validateValue(key, value).valid) {
          this.values.set(key, value);
        }
      }
    }
  }

  get(key: string): SettingPrimitive | undefined {
    return this.values.get(key);
  }

  getAll(): Record<string, SettingPrimitive> {
    const result: Record<string, SettingPrimitive> = {};
    for (const [key, value] of this.values.entries()) {
      result[key] = value;
    }
    return result;
  }

  set(key: string, value: SettingPrimitive): boolean {
    const check = this.validateValue(key, value);
    if (!check.valid) {
      return false;
    }
    this.values.set(key, value);
    this.notify();
    return true;
  }

  reset(key?: string): void {
    if (key) {
      const def = this.schema.get(key);
      if (def) {
        this.values.set(key, def.defaultValue);
        this.notify();
      }
      return;
    }
    for (const [k, def] of this.schema.entries()) {
      this.values.set(k, def.defaultValue);
    }
    this.notify();
  }

  search(query: string): SettingDefinition[] {
    const normalized = query.trim().toLowerCase();
    const defs = Array.from(this.schema.values());
    if (!normalized) return defs;

    return defs.filter(
      (def) =>
        def.key.toLowerCase().includes(normalized) ||
        def.label.toLowerCase().includes(normalized) ||
        def.description.toLowerCase().includes(normalized) ||
        def.category.toLowerCase().includes(normalized)
    );
  }

  toJson(pretty = true): string {
    return JSON.stringify(this.getAll(), null, pretty ? 2 : 0);
  }

  applyJson(jsonString: string): ApplyJsonResult {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonString);
    } catch (error) {
      return {
        ok: false,
        appliedKeys: [],
        errors: [`Invalid JSON: ${error instanceof Error ? error.message : String(error)}`],
      };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        appliedKeys: [],
        errors: ['Settings JSON must be a plain object.'],
      };
    }

    const appliedKeys: string[] = [];
    const errors: string[] = [];

    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const check = this.validateValue(key, value);
      if (check.valid) {
        this.values.set(key, value as SettingPrimitive);
        appliedKeys.push(key);
      } else {
        errors.push(check.error ?? `Invalid value for "${key}".`);
      }
    }

    if (appliedKeys.length > 0) {
      this.notify();
    }

    return {
      ok: errors.length === 0,
      appliedKeys,
      errors,
    };
  }

  subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private validateValue(key: string, value: unknown): { valid: boolean; error?: string } {
    const def = this.schema.get(key);
    if (!def) {
      return { valid: false, error: `Unknown setting "${key}".` };
    }

    switch (def.type) {
      case 'boolean':
        if (typeof value !== 'boolean') {
          return { valid: false, error: `Setting "${key}" expects a boolean.` };
        }
        return { valid: true };

      case 'number':
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          return { valid: false, error: `Setting "${key}" expects a finite number.` };
        }
        if (def.min !== undefined && value < def.min) {
          return { valid: false, error: `Setting "${key}" must be >= ${def.min}.` };
        }
        if (def.max !== undefined && value > def.max) {
          return { valid: false, error: `Setting "${key}" must be <= ${def.max}.` };
        }
        return { valid: true };

      case 'string':
        if (typeof value !== 'string') {
          return { valid: false, error: `Setting "${key}" expects a string.` };
        }
        return { valid: true };

      case 'enum':
        if (!def.options || !def.options.includes(value as SettingPrimitive)) {
          return {
            valid: false,
            error: `Setting "${key}" must be one of: ${(def.options ?? []).join(', ')}.`,
          };
        }
        return { valid: true };
    }
  }

  private notify(): void {
    const snapshot = this.getAll();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

// ---------------------------------------------------------------------------
// F214: EMPTY_STATE_SHORTCUTS
// ---------------------------------------------------------------------------

export interface EmptyStateShortcutItem {
  id: string;
  title: string;
  description: string;
  shortcut: string;
  commandId: string;
  context: 'editor' | 'explorer' | 'tests' | 'preview';
}

export const EMPTY_STATE_SHORTCUTS: readonly EmptyStateShortcutItem[] = [
  {
    id: 'quick-open',
    title: 'Quick Open File',
    description: 'Jump to any file in your virtual workspace instantly.',
    shortcut: 'Ctrl+P',
    commandId: 'workbench.action.quickOpen',
    context: 'editor',
  },
  {
    id: 'command-palette',
    title: 'Open Command Palette',
    description: 'Run any IDE command, switch layout presets, or inspect settings.',
    shortcut: 'Ctrl+Shift+P',
    commandId: 'workbench.action.showCommands',
    context: 'editor',
  },
  {
    id: 'new-file',
    title: 'Create New SFC Component',
    description: 'Scaffold a new .vue Single File Component in /src.',
    shortcut: 'Ctrl+Alt+N',
    commandId: 'explorer.newFile',
    context: 'explorer',
  },
  {
    id: 'toggle-zen',
    title: 'Toggle Zen Mode',
    description: 'Hide all panels for distraction-free coding.',
    shortcut: 'Ctrl+K Z',
    commandId: 'workbench.action.toggleZenMode',
    context: 'editor',
  },
  {
    id: 'run-vitest',
    title: 'Run Vitest Suite',
    description: 'Execute component and unit tests in browser mode.',
    shortcut: 'Ctrl+Shift+T',
    commandId: 'testing.runAll',
    context: 'tests',
  },
  {
    id: 'shortcut-cheatsheet',
    title: 'Keyboard Shortcuts',
    description: 'View the full categorized shortcut cheat sheet.',
    shortcut: 'Ctrl+/',
    commandId: 'workbench.action.openShortcuts',
    context: 'editor',
  },
];

export function getEmptyStateShortcuts(
  context?: EmptyStateShortcutItem['context']
): EmptyStateShortcutItem[] {
  if (!context) return [...EMPTY_STATE_SHORTCUTS];
  return EMPTY_STATE_SHORTCUTS.filter((item) => item.context === context);
}

// ---------------------------------------------------------------------------
// F220: OnboardingTourController (4-step optional interactive tour + persistence)
// ---------------------------------------------------------------------------

export interface OnboardingTourStep {
  id: string;
  stepNumber: number;
  title: string;
  description: string;
  targetSelector: string;
  placement: 'right' | 'left' | 'top' | 'bottom';
}

export const ONBOARDING_TOUR_STEPS: readonly OnboardingTourStep[] = [
  {
    id: 'welcome-explorer',
    stepNumber: 1,
    title: 'Virtual File System & Explorer',
    description: 'Create, organize, and import Vue 3 SFC files directly in your browser.',
    targetSelector: '[data-tour="file-explorer"]',
    placement: 'right',
  },
  {
    id: 'editor-hmr',
    stepNumber: 2,
    title: 'SFC Editor with Instant HMR',
    description: 'Edit <script setup>, <template>, and <style> with Volar diagnostics and sub-50ms HMR.',
    targetSelector: '[data-tour="code-editor"]',
    placement: 'bottom',
  },
  {
    id: 'live-preview',
    stepNumber: 3,
    title: 'Sandboxed Live Preview',
    description: 'Inspect responsive viewports, dark/light themes, and runtime console logs side-by-side.',
    targetSelector: '[data-tour="live-preview"]',
    placement: 'left',
  },
  {
    id: 'vitest-and-build',
    stepNumber: 4,
    title: 'Vitest Browser Mode & Production Build',
    description: 'Run tests and inspect Rolldown/Vite production chunks without leaving the playground.',
    targetSelector: '[data-tour="inspector-drawer"]',
    placement: 'top',
  },
];

const DEFAULT_TOUR_STORAGE_KEY = 'prismvue_onboarding_tour_v1';

export class OnboardingTourController {
  private readonly steps: readonly OnboardingTourStep[];
  private readonly storage: StorageLike | null;
  private readonly storageKey: string;
  private active = false;
  private currentIndex = 0;
  private completed = false;

  constructor(options?: {
    steps?: readonly OnboardingTourStep[];
    storage?: StorageLike | null;
    storageKey?: string;
  }) {
    this.steps = options?.steps ?? ONBOARDING_TOUR_STEPS;
    this.storage = options && 'storage' in options ? (options.storage ?? null) : null;
    this.storageKey = options?.storageKey ?? DEFAULT_TOUR_STORAGE_KEY;
    this.completed = this.readCompletedState();
  }

  getTotalSteps(): number {
    return this.steps.length;
  }

  isActive(): boolean {
    return this.active;
  }

  isCompleted(): boolean {
    return this.completed;
  }

  getCurrentIndex(): number {
    return this.currentIndex;
  }

  getCurrentStep(): OnboardingTourStep | null {
    if (!this.active) return null;
    return this.steps[this.currentIndex] ?? null;
  }

  start(force = false): OnboardingTourStep | null {
    if (this.completed && !force) {
      return null;
    }
    this.active = true;
    this.currentIndex = 0;
    return this.getCurrentStep();
  }

  next(): OnboardingTourStep | null {
    if (!this.active) return null;
    if (this.currentIndex >= this.steps.length - 1) {
      this.complete();
      return null;
    }
    this.currentIndex += 1;
    return this.getCurrentStep();
  }

  prev(): OnboardingTourStep | null {
    if (!this.active) return null;
    this.currentIndex = Math.max(0, this.currentIndex - 1);
    return this.getCurrentStep();
  }

  goTo(index: number): OnboardingTourStep | null {
    if (!this.active) return null;
    if (index < 0 || index >= this.steps.length) return this.getCurrentStep();
    this.currentIndex = index;
    return this.getCurrentStep();
  }

  skip(): void {
    this.active = false;
    this.completed = true;
    this.writeCompletedState(true);
  }

  complete(): void {
    this.active = false;
    this.completed = true;
    this.writeCompletedState(true);
  }

  reset(): void {
    this.active = false;
    this.currentIndex = 0;
    this.completed = false;
    this.writeCompletedState(false);
  }

  private readCompletedState(): boolean {
    if (!this.storage) return false;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as { completed?: boolean };
      return Boolean(parsed.completed);
    } catch {
      return false;
    }
  }

  private writeCompletedState(completed: boolean): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(
        this.storageKey,
        JSON.stringify({ completed, updatedAt: new Date().toISOString() })
      );
    } catch {
      // Ignore storage failures
    }
  }
}

// ---------------------------------------------------------------------------
// F221: SHORTCUT_CHEATSHEET (Ctrl+/)
// ---------------------------------------------------------------------------

export type ShortcutCategory =
  | 'Workbench & Layout'
  | 'Editor & Navigation'
  | 'Tabs & Splits'
  | 'Preview & HMR'
  | 'Testing & Build'
  | 'Settings & Help';

export interface ShortcutEntry {
  id: string;
  category: ShortcutCategory;
  label: string;
  keys: string;
  macKeys: string;
}

export const SHORTCUT_CHEATSHEET_TRIGGER = 'Ctrl+/';

export const SHORTCUT_CHEATSHEET: readonly ShortcutEntry[] = [
  // Workbench & Layout
  {
    id: 'command-palette',
    category: 'Workbench & Layout',
    label: 'Command Palette',
    keys: 'Ctrl+Shift+P',
    macKeys: 'Cmd+Shift+P',
  },
  {
    id: 'toggle-sidebar',
    category: 'Workbench & Layout',
    label: 'Toggle Sidebar',
    keys: 'Ctrl+B',
    macKeys: 'Cmd+B',
  },
  {
    id: 'toggle-panel',
    category: 'Workbench & Layout',
    label: 'Toggle Bottom Drawer',
    keys: 'Ctrl+J',
    macKeys: 'Cmd+J',
  },
  {
    id: 'toggle-zen-mode',
    category: 'Workbench & Layout',
    label: 'Toggle Zen Mode',
    keys: 'Ctrl+K Z',
    macKeys: 'Cmd+K Z',
  },
  {
    id: 'toggle-presentation-mode',
    category: 'Workbench & Layout',
    label: 'Toggle Presentation / Live Coding Mode',
    keys: 'Ctrl+Alt+P',
    macKeys: 'Cmd+Option+P',
  },

  // Editor & Navigation
  {
    id: 'quick-open',
    category: 'Editor & Navigation',
    label: 'Quick Open File',
    keys: 'Ctrl+P',
    macKeys: 'Cmd+P',
  },
  {
    id: 'find-in-file',
    category: 'Editor & Navigation',
    label: 'Find in File',
    keys: 'Ctrl+F',
    macKeys: 'Cmd+F',
  },
  {
    id: 'search-workspace',
    category: 'Editor & Navigation',
    label: 'Search Across Workspace',
    keys: 'Ctrl+Shift+F',
    macKeys: 'Cmd+Shift+F',
  },
  {
    id: 'format-document',
    category: 'Editor & Navigation',
    label: 'Format Document',
    keys: 'Shift+Alt+F',
    macKeys: 'Shift+Option+F',
  },
  {
    id: 'toggle-word-wrap',
    category: 'Editor & Navigation',
    label: 'Toggle Word Wrap',
    keys: 'Alt+Z',
    macKeys: 'Option+Z',
  },

  // Tabs & Splits
  {
    id: 'close-tab',
    category: 'Tabs & Splits',
    label: 'Close Active Tab',
    keys: 'Ctrl+W',
    macKeys: 'Cmd+W',
  },
  {
    id: 'split-editor',
    category: 'Tabs & Splits',
    label: 'Split Editor Right',
    keys: 'Ctrl+\\',
    macKeys: 'Cmd+\\',
  },
  {
    id: 'pin-tab',
    category: 'Tabs & Splits',
    label: 'Pin / Unpin Active Tab',
    keys: 'Ctrl+K Shift+Enter',
    macKeys: 'Cmd+K Shift+Enter',
  },

  // Preview & HMR
  {
    id: 'reload-preview',
    category: 'Preview & HMR',
    label: 'Reload Live Preview',
    keys: 'Ctrl+Shift+R',
    macKeys: 'Cmd+Shift+R',
  },
  {
    id: 'toggle-preview',
    category: 'Preview & HMR',
    label: 'Toggle Preview Pane',
    keys: 'Ctrl+Shift+V',
    macKeys: 'Cmd+Shift+V',
  },

  // Testing & Build
  {
    id: 'run-tests',
    category: 'Testing & Build',
    label: 'Run Vitest Suite',
    keys: 'Ctrl+Shift+T',
    macKeys: 'Cmd+Shift+T',
  },
  {
    id: 'run-prod-build',
    category: 'Testing & Build',
    label: 'Run Production Build',
    keys: 'Ctrl+Shift+B',
    macKeys: 'Cmd+Shift+B',
  },

  // Settings & Help
  {
    id: 'open-settings',
    category: 'Settings & Help',
    label: 'Open Settings',
    keys: 'Ctrl+,',
    macKeys: 'Cmd+,',
  },
  {
    id: 'open-cheatsheet',
    category: 'Settings & Help',
    label: 'Keyboard Shortcut Cheat Sheet',
    keys: 'Ctrl+/',
    macKeys: 'Cmd+/',
  },
];

export function getShortcutsByCategory(): Record<ShortcutCategory, ShortcutEntry[]> {
  const grouped: Record<ShortcutCategory, ShortcutEntry[]> = {
    'Workbench & Layout': [],
    'Editor & Navigation': [],
    'Tabs & Splits': [],
    'Preview & HMR': [],
    'Testing & Build': [],
    'Settings & Help': [],
  };

  for (const entry of SHORTCUT_CHEATSHEET) {
    grouped[entry.category].push(entry);
  }
  return grouped;
}

export function searchShortcuts(query: string): ShortcutEntry[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...SHORTCUT_CHEATSHEET];
  return SHORTCUT_CHEATSHEET.filter(
    (entry) =>
      entry.label.toLowerCase().includes(normalized) ||
      entry.keys.toLowerCase().includes(normalized) ||
      entry.macKeys.toLowerCase().includes(normalized) ||
      entry.category.toLowerCase().includes(normalized)
  );
}
