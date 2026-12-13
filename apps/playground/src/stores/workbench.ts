import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import {
  useTheme,
  useDensity,
  useI18n,
  useToast,
  BUILTIN_THEMES,
  type BuiltinThemeId,
  type UiDensity,
  type Locale,
} from '@prismvue/ui';
import {
  SnapshotManager,
  TrashManager,
  exportProjectToZip,
  importFromGitHub,
  importFromGist,
} from '@prismvue/vfs';
import {
  PerformanceMonitor,
  generateMinimalRepro,
  formatReproMarkdown,
} from '@prismvue/shared';
import {
  VUE_VERSIONS,
  switchVueVersion,
  inspectCompiledSfc,
  DependencyManager,
  type VueVersionId,
} from '@prismvue/vite-worker';
import {
  lintProjectFiles,
  detectCircularDependencies,
  detectDeadCode,
  exportTestReportJUnit,
  ConsoleSessionManager,
} from '@prismvue/vitest-worker';
import {
  WORKBENCH_PRESETS,
  SettingsManager,
  OnboardingTourController,
  SHORTCUT_CHEATSHEET,
  type WorkbenchPresetId,
} from '@/features/workbench';
import {
  PreviewUrlBarController,
  VIEWPORT_PRESETS,
  ComponentTreeInspector,
  PiniaInspector,
  RouterInspector,
  EventTimelineStore,
  NetworkInspectorStore,
  LocalApiMockRegistry,
  PreviewStorageInspector,
  runPreviewA11yAudit,
} from '@/features/preview';
import {
  OutputChannelManager,
  KeybindingsManager,
  generateVueComponent,
  generatePiniaStore,
  generateVueComposable,
  migrateOptionsToScriptSetup,
} from '@/features/terminal';
import {
  TEMPLATE_CATALOG,
  searchTemplates,
  exportWorkspaceAsCustomTemplate,
  type PlaygroundTemplate,
} from '@/features/templates';
import { buildPreviewSandboxPolicy, instrumentLoopGuard } from '@/features/security';
import { useFileSystemStore } from './fileSystem';
import { useRuntimeStore } from './runtime';
import { useEditorStore } from './editor';

export const useWorkbenchStore = defineStore('workbench', () => {
  const { theme, setTheme } = useTheme();
  const { density, setDensity } = useDensity();
  const { locale, setLocale, t } = useI18n();
  const toast = useToast();

  // Layout / Zen / Presentation
  const activePreset = ref<WorkbenchPresetId>('default');
  const zenMode = ref(false);
  const presentationMode = ref(false);
  const presentationZoom = ref(115);

  // Modals & Drawers
  const showSettingsModal = ref(false);
  const showTemplatesModal = ref(false);
  const showShortcutsModal = ref(false);
  const showSfcInspectorModal = ref(false);
  const showOnboarding = ref(false);

  // Vue Version & Loop Guard
  const vueVersion = ref<VueVersionId>('3.5');
  const loopGuardEnabled = ref(true);

  // Preview state
  const urlBar = new PreviewUrlBarController('/');
  const activeViewportId = ref<string>('desktop');
  const previewZoom = ref<number>(100);
  const previewRotated = ref(false);
  const previewOnly = ref(false);
  const dualPreview = ref(false);
  const emulatedColorScheme = ref<'system' | 'dark' | 'light'>('system');
  const lastHmrLatencyMs = ref<number>(12);

  // Engines & Managers
  const snapshotManager = new SnapshotManager();
  const trashManager = new TrashManager();
  const performanceMonitor = new PerformanceMonitor();
  const dependencyManager = new DependencyManager();
  const settingsManager = new SettingsManager();
  const onboardingTour = new OnboardingTourController();
  const outputChannels = new OutputChannelManager();
  const keybindingsManager = new KeybindingsManager();
  const consoleSession = new ConsoleSessionManager();

  // DevTools Inspectors
  const componentInspector = new ComponentTreeInspector();
  const piniaInspector = new PiniaInspector();
  const routerInspector = new RouterInspector();
  const eventTimeline = new EventTimelineStore();
  const networkInspector = new NetworkInspectorStore();
  const apiMockRegistry = new LocalApiMockRegistry();
  const storageInspector = new PreviewStorageInspector();

  const snapshotVersion = ref(0);
  const trashVersion = ref(0);

  const availableThemes = computed(() => Object.values(BUILTIN_THEMES));
  const availablePresets = computed(() => Object.values(WORKBENCH_PRESETS));
  const availableVueVersions = computed(() => Object.values(VUE_VERSIONS));

  const activeViewport = computed(
    () => VIEWPORT_PRESETS.find((v) => v.id === activeViewportId.value) ?? VIEWPORT_PRESETS[0]
  );

  const sandboxAttribute = computed(() =>
    buildPreviewSandboxPolicy({ allowSameOrigin: true, allowScripts: true, allowForms: true, allowModals: true })
  );

  function getPlainFiles(): Record<string, string> {
    const fsStore = useFileSystemStore();
    const out: Record<string, string> = {};
    fsStore.files.forEach((file, path) => {
      if (!file.isDirectory) out[path] = file.content;
    });
    return out;
  }

  function applyTheme(id: BuiltinThemeId): void {
    setTheme(id);
    const editorStore = useEditorStore();
    editorStore.updateConfig({ theme: id === 'light' ? 'light' : 'dark' });
    editorStore.applyConfigToEditors();
    toast.info(`Theme: ${BUILTIN_THEMES[id]?.name ?? id}`);
  }

  function applyDensity(mode: UiDensity): void {
    setDensity(mode);
    toast.info(`UI density: ${mode}`);
  }

  function applyLocale(code: Locale): void {
    setLocale(code);
  }

  function toggleZenMode(): void {
    zenMode.value = !zenMode.value;
    if (zenMode.value) {
      toast.info('Zen Mode enabled (Esc or Ctrl+K Z to exit)');
    }
  }

  function togglePresentationMode(): void {
    presentationMode.value = !presentationMode.value;
    toast.info(presentationMode.value ? 'Presentation Mode enabled' : 'Presentation Mode disabled');
  }

  function applyLayoutPreset(presetId: WorkbenchPresetId): void {
    activePreset.value = presetId;
    zenMode.value = presetId === 'focus';
    toast.info(`Layout preset: ${WORKBENCH_PRESETS[presetId].label}`);
  }

  function createProjectSnapshot(label?: string): void {
    const fsStore = useFileSystemStore();
    snapshotManager.createSnapshot(fsStore.files, label || `Checkpoint ${snapshotVersion.value + 1}`);
    snapshotVersion.value++;
    toast.success('Snapshot created');
  }

  function restoreProjectSnapshot(snapshotId: string): boolean {
    const fsStore = useFileSystemStore();
    const restored = snapshotManager.restoreWorkspace(snapshotId);
    if (!restored) return false;
    fsStore.files = new Map(restored);
    toast.success('Workspace restored from snapshot');
    return true;
  }

  function downloadProjectZip(): void {
    const fsStore = useFileSystemStore();
    const title = fsStore.currentProject?.title || 'prismvue-project';
    const zipBytes = exportProjectToZip(fsStore.files);
    const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9-_]/gi, '-')}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Project exported as .zip');
  }

  async function importGitHubRepo(url: string): Promise<boolean> {
    try {
      const imported = await importFromGitHub(url);
      const fsStore = useFileSystemStore();
      const now = Date.now();
      const next = new Map(fsStore.files);
      next.clear();
      for (const [path, file] of imported.files) {
        next.set(path, { ...file, modifiedAt: now });
      }
      fsStore.files = next;
      const firstFile = Array.from(next.keys()).find((p) => p.endsWith('.vue')) || Array.from(next.keys())[0];
      if (firstFile) fsStore.setActiveFile(firstFile);
      toast.success(`Imported ${next.size} files from GitHub`);
      return true;
    } catch (err) {
      toast.error(`GitHub import failed: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  async function importGitHubGist(url: string): Promise<boolean> {
    try {
      const imported = await importFromGist(url);
      const fsStore = useFileSystemStore();
      fsStore.files = new Map(imported.files);
      const firstFile = Array.from(imported.files.keys())[0];
      if (firstFile) fsStore.setActiveFile(firstFile);
      toast.success(`Imported Gist (${imported.files.size} files)`);
      return true;
    } catch (err) {
      toast.error(`Gist import failed: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  function applyTemplate(template: PlaygroundTemplate): void {
    const fsStore = useFileSystemStore();
    const now = Date.now();
    const map = new Map();
    for (const [path, content] of Object.entries(template.files)) {
      map.set(path, {
        path,
        content,
        isDirectory: false,
        size: new TextEncoder().encode(content).length,
        modifiedAt: now,
        createdAt: now,
      });
    }
    fsStore.files = map;
    const entry = Object.keys(template.files).find((p) => p.endsWith('App.vue')) || Object.keys(template.files)[0];
    if (entry) {
      fsStore.openTabs = [entry];
      fsStore.activeTab = entry;
    }
    showTemplatesModal.value = false;
    toast.success(`Loaded template: ${template.name}`);
  }

  function scaffoldFile(kind: 'component' | 'composable' | 'store', name: string): string {
    const fsStore = useFileSystemStore();
    let filePath = '';
    let content = '';
    if (kind === 'component') {
      const gen = generateVueComponent({ name, lang: 'ts', styleLang: 'css', scoped: true });
      filePath = gen.path;
      content = gen.content;
    } else if (kind === 'composable') {
      const gen = generateVueComposable({ name, lang: 'ts' });
      filePath = gen.path;
      content = gen.content;
    } else {
      const gen = generatePiniaStore({ name, style: 'setup', lang: 'ts' });
      filePath = gen.storeFile.path;
      content = gen.storeFile.content;
    }
    fsStore.createFile(filePath, content);
    fsStore.setActiveFile(filePath);
    toast.success(`Created ${filePath}`);
    return filePath;
  }

  function migrateActiveSfcToSetup(): boolean {
    const fsStore = useFileSystemStore();
    const active = fsStore.activeTab;
    if (!active || !active.endsWith('.vue')) return false;
    const file = fsStore.files.get(active);
    if (!file) return false;
    const res = migrateOptionsToScriptSetup(file.content);
    if (res.migratedSections.length === 0) {
      toast.info(res.warnings[0] || 'Already using <script setup>');
      return false;
    }
    fsStore.updateFile(active, res.code);
    toast.success(`Migrated to <script setup>: ${res.migratedSections.join(', ')}`);
    return true;
  }

  function runStaticDiagnostics(): {
    lintCount: number;
    circularCount: number;
    deadFilesCount: number;
  } {
    const files = getPlainFiles();
    const lintIssues = lintProjectFiles(files);
    const circular = detectCircularDependencies(files);
    const dead = detectDeadCode(files, ['src/main.ts', 'src/App.vue']);

    const editorStore = useEditorStore();
    const byFile = new Map<string, any[]>();
    for (const issue of lintIssues) {
      const targetFile = issue.file || 'src/App.vue';
      const list = byFile.get(targetFile) ?? [];
      list.push({
        file: targetFile,
        line: issue.range?.startLine ?? 1,
        column: issue.range?.startColumn ?? 1,
        severity: issue.severity,
        message: `[${issue.ruleId}] ${issue.message}`,
        source: issue.source,
      });
      byFile.set(targetFile, list);
    }
    byFile.forEach((diags, path) => editorStore.setDiagnostics(path, diags));
    outputChannels.append(
      'Vite Worker',
      `Static analysis: ${lintIssues.length} lint issues, ${circular.cycles.length} circular deps, ${dead.unusedFiles.length} unused files`,
      'info'
    );
    return {
      lintCount: lintIssues.length,
      circularCount: circular.cycles.length,
      deadFilesCount: dead.unusedFiles.length,
    };
  }

  function changeVueVersion(version: VueVersionId): void {
    const res = switchVueVersion(version, { imports: {} });
    vueVersion.value = res.version.id;
    outputChannels.append('Vite Worker', `Switched Vue runtime to ${res.version.label}`, 'info');
    toast.success(`Vue runtime switched to ${res.version.label}`);
  }

  function getActiveSfcInspection() {
    const fsStore = useFileSystemStore();
    const active = fsStore.activeTab;
    if (!active || !active.endsWith('.vue')) return null;
    const file = fsStore.files.get(active);
    if (!file) return null;
    return inspectCompiledSfc(active, file.content);
  }

  function generateReproReport(): string {
    const fsStore = useFileSystemStore();
    const files = getPlainFiles();
    const repro = generateMinimalRepro({
      title: fsStore.currentProject?.title || 'PrismVue Reproduction',
      files,
      dependencies: fsStore.currentProject?.dependencies || { vue: VUE_VERSIONS[vueVersion.value].exactVersion },
    });
    return formatReproMarkdown(repro);
  }

  function exportJUnitTests(): string | null {
    const runtimeStore = useRuntimeStore();
    if (!runtimeStore.testResult) return null;
    return exportTestReportJUnit(runtimeStore.testResult);
  }

  function syncApiMocksToServiceWorker(): void {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker?.controller) return;
    navigator.serviceWorker.controller.postMessage({
      type: 'SET_API_MOCKS',
      mocks: apiMockRegistry.list(),
    });
  }

  return {
    theme,
    density,
    locale,
    t,
    toast,
    availableThemes,
    availablePresets,
    availableVueVersions,
    activePreset,
    zenMode,
    presentationMode,
    presentationZoom,
    showSettingsModal,
    showTemplatesModal,
    showShortcutsModal,
    showSfcInspectorModal,
    showOnboarding,
    vueVersion,
    loopGuardEnabled,
    urlBar,
    activeViewportId,
    activeViewport,
    previewZoom,
    previewRotated,
    previewOnly,
    dualPreview,
    emulatedColorScheme,
    lastHmrLatencyMs,
    sandboxAttribute,
    snapshotManager,
    snapshotVersion,
    trashManager,
    trashVersion,
    performanceMonitor,
    dependencyManager,
    settingsManager,
    onboardingTour,
    outputChannels,
    keybindingsManager,
    consoleSession,
    componentInspector,
    piniaInspector,
    routerInspector,
    eventTimeline,
    networkInspector,
    apiMockRegistry,
    storageInspector,
    TEMPLATE_CATALOG,
    SHORTCUT_CHEATSHEET,
    searchTemplates,
    exportWorkspaceAsCustomTemplate,
    runPreviewA11yAudit,
    instrumentLoopGuard,
    getPlainFiles,
    applyTheme,
    applyDensity,
    applyLocale,
    toggleZenMode,
    togglePresentationMode,
    applyLayoutPreset,
    createProjectSnapshot,
    restoreProjectSnapshot,
    downloadProjectZip,
    importGitHubRepo,
    importGitHubGist,
    applyTemplate,
    scaffoldFile,
    migrateActiveSfcToSetup,
    runStaticDiagnostics,
    changeVueVersion,
    getActiveSfcInspection,
    generateReproReport,
    exportJUnitTests,
    syncApiMocksToServiceWorker,
  };
});
