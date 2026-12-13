import { describe, expect, it, vi } from 'vitest';
import {
  BuildResultSchema,
  CollaborationRoomConfigSchema,
  DEFAULT_WORKSPACE_SETTINGS,
  DiagnosticsReportSchema,
  EmbedCommandSchema,
  EmbedConfigSchema,
  EmbedEventSchema,
  FeatureFlagSchema,
  LocalTelemetryCollector,
  OSS_DEFAULT_CAPABILITIES,
  PerformanceMonitor,
  PluginManifestSchema,
  PluginRegistry,
  ProjectSchema,
  REPRO_HASH_PREFIX,
  SCHEMA_VERSION,
  TemplateSchema,
  TestResultSchema,
  WORKSPACE_SETTINGS_PATH,
  WorkspaceSettingsSchema,
  createProjectId,
  createTemplateId,
  createVersionedSchema,
  decodeProjectFromUrlHash,
  encodeProjectToUrlHash,
  formatReproMarkdown,
  generateMinimalRepro,
  isCloudTier,
  isFeatureEnabled,
  isOpenCoreTier,
  isWithinCapabilityLimit,
  mergeWorkspaceSettings,
  parseWorkspaceSettings,
  resolveCapabilities,
  resolveFeatureFlags,
  serializeWorkspaceSettings,
  type PrismPlugin,
} from '../index.js';

describe('F243: Versioned Zod Schemas', () => {
  it('exposes SCHEMA_VERSION 2.0.0 and versioned wrapper', () => {
    expect(SCHEMA_VERSION).toBe('2.0.0');
    const wrapped = createVersionedSchema(ProjectSchema).parse({
      data: {
        id: createProjectId(),
        title: 'Counter App',
        ownerId: 'user-1',
        visibility: 'public',
        templateBase: 'vue-ts',
        dependencies: { vue: '^3.4.0' },
        files: { 'src/App.vue': '<template>Hi</template>' },
        updatedAt: new Date().toISOString(),
      },
    });
    expect(wrapped.schemaVersion).toBe('2.0.0');
    expect(wrapped.data.id.startsWith('vue-')).toBe(true);
    expect(createTemplateId().startsWith('tpl-')).toBe(true);
  });

  it('validates EmbedConfig with all new embed parameters', () => {
    const config = EmbedConfigSchema.parse({
      theme: 'dark',
      view: 'split',
      autorun: 'tests',
      file: 'src/App.vue',
      line: 12,
      highlight: '10-18',
      hideFiles: ['package-lock.json', '.env'],
      initialTabs: ['src/App.vue', 'src/App.spec.ts'],
      tutorial: {
        enabled: true,
        title: 'Reactivity 101',
        steps: [
          {
            id: 'step-1',
            title: 'Add a ref',
            instruction: 'Use ref(0) for count',
            targetFile: 'src/App.vue',
          },
        ],
      },
      hiddenTests: ['src/__hidden__/grading.spec.ts'],
      allowedOrigins: ['https://docs.example.com', 'https://lms.example.com'],
    });

    expect(config.file).toBe('src/App.vue');
    expect(config.line).toBe(12);
    expect(config.highlight).toBe('10-18');
    expect(config.hideFiles).toEqual(['package-lock.json', '.env']);
    expect(config.initialTabs).toEqual(['src/App.vue', 'src/App.spec.ts']);
    expect(config.hiddenTests).toHaveLength(1);
    expect(config.allowedOrigins).toHaveLength(2);
    expect(typeof config.tutorial).toBe('object');
  });

  it('validates EmbedEvents and EmbedCommands', () => {
    const ready = EmbedEventSchema.parse({
      type: 'onReady',
      projectId: 'vue-abc',
      timestamp: Date.now(),
    });
    expect(ready.type).toBe('onReady');
    expect(ready.schemaVersion).toBe(SCHEMA_VERSION);

    const cmd = EmbedCommandSchema.parse({
      command: 'openFile',
      path: 'src/App.vue',
      line: 4,
    });
    expect(cmd.command).toBe('openFile');
  });

  it('validates BuildResult with eliminatedModules and treemap', () => {
    const build = BuildResultSchema.parse({
      chunks: [
        {
          name: 'index.js',
          type: 'js',
          size: 12000,
          gzipSize: 4200,
          brotliSize: 3800,
          code: 'export default 1;',
          modules: [{ id: 'src/App.vue', size: 1200 }],
        },
      ],
      totalSize: 12000,
      totalGzipSize: 4200,
      totalBrotliSize: 3800,
      buildTime: 84,
      warnings: [],
      errors: [],
      eliminatedModules: [
        { id: 'src/unused.ts', reason: 'tree-shaken', estimatedBytesSaved: 640 },
      ],
      treemap: {
        name: 'bundle',
        size: 12000,
        children: [{ name: 'src/App.vue', path: 'src/App.vue', size: 1200 }],
      },
    });

    expect(build.eliminatedModules?.[0]?.estimatedBytesSaved).toBe(640);
    expect(build.treemap?.children?.[0]?.name).toBe('src/App.vue');
  });

  it('validates TestResult with coverage and snapshots', () => {
    const result = TestResultSchema.parse({
      passed: 2,
      failed: 0,
      skipped: 0,
      total: 2,
      duration: 45,
      suites: [
        {
          name: 'App.spec.ts',
          tests: [
            { name: 'renders title', status: 'pass', duration: 20 },
            { name: 'matches snapshot', status: 'pass', duration: 25 },
          ],
        },
      ],
      coverage: {
        linesPct: 95,
        branchesPct: 90,
        functionsPct: 100,
        statementsPct: 95,
        files: [
          {
            file: 'src/App.vue',
            lines: { covered: 19, total: 20, pct: 95 },
            branches: { covered: 9, total: 10, pct: 90 },
            functions: { covered: 4, total: 4, pct: 100 },
            statements: { covered: 19, total: 20, pct: 95 },
          },
        ],
      },
      snapshots: {
        matched: 1,
        added: 0,
        updated: 0,
        failed: 0,
        obsolete: 0,
      },
    });

    expect(result.coverage?.linesPct).toBe(95);
    expect(result.snapshots?.matched).toBe(1);
  });

  it('validates Template, DiagnosticsReport, CollaborationRoomConfig, and PluginManifest', () => {
    const template = TemplateSchema.parse({
      id: 'tpl-vue',
      name: 'Vue 3 + TS',
      description: 'Starter',
      category: 'starter',
      tags: ['vue', 'ts'],
      files: { 'src/App.vue': '<template />' },
      dependencies: { vue: '^3.4.0' },
      isOfficial: true,
      createdAt: new Date().toISOString(),
    });
    expect(template.isOfficial).toBe(true);

    const diag = DiagnosticsReportSchema.parse({
      generatedAt: new Date().toISOString(),
      diagnostics: [
        {
          file: 'src/App.vue',
          message: 'Unused variable',
          severity: 'warning',
          source: 'ts',
          range: { startLine: 2, startColumn: 7, endLine: 2, endColumn: 12 },
        },
      ],
      errorCount: 0,
      warningCount: 1,
    });
    expect(diag.warningCount).toBe(1);

    const room = CollaborationRoomConfigSchema.parse({
      roomId: 'room-1',
      projectId: 'vue-123',
      maxPeers: 12,
    });
    expect(room.awarenessThrottleMs).toBe(50);

    const manifest = PluginManifestSchema.parse({
      id: 'prismvue.pinia-devtools',
      name: 'Pinia Inspector',
      version: '1.2.0',
      permissions: ['ui:panels', 'runtime:hooks'],
    });
    expect(manifest.id).toBe('prismvue.pinia-devtools');
  });
});

describe('F244: Unified Capabilities & Feature Flags', () => {
  it('differentiates Open Core (oss) vs Cloud (pro/team/enterprise)', () => {
    const oss = resolveCapabilities('oss');
    const pro = resolveCapabilities('pro');
    const team = resolveCapabilities('team');

    expect(oss).toEqual(OSS_DEFAULT_CAPABILITIES);
    expect(isOpenCoreTier('oss')).toBe(true);
    expect(isCloudTier('oss')).toBe(false);
    expect(isCloudTier('pro')).toBe(true);

    // Open Core features are enabled everywhere
    expect(isFeatureEnabled(oss, 'localIndexedDb')).toBe(true);
    expect(isFeatureEnabled(oss, 'pluginSystem')).toBe(true);
    expect(isFeatureEnabled(oss, 'vitestBrowserMode')).toBe(true);

    // Commercial features are disabled on oss, enabled on pro/team
    expect(isFeatureEnabled(oss, 'privateCloudWorkspaces')).toBe(false);
    expect(isFeatureEnabled(oss, 'watermarkFreeEmbeds')).toBe(false);
    expect(isFeatureEnabled(oss, 'ssoRbac')).toBe(false);

    expect(isFeatureEnabled(pro, 'privateCloudWorkspaces')).toBe(true);
    expect(isFeatureEnabled(pro, 'watermarkFreeEmbeds')).toBe(true);
    expect(isFeatureEnabled(pro, 'ssoRbac')).toBe(false);
    expect(isFeatureEnabled(team, 'ssoRbac')).toBe(true);
  });

  it('resolves full feature flag map and evaluates capability limits', () => {
    const flags = resolveFeatureFlags('enterprise');
    for (const flag of FeatureFlagSchema.options) {
      expect(typeof flags[flag]).toBe('boolean');
      expect(flags[flag]).toBe(true);
    }

    expect(isWithinCapabilityLimit(-1, 9999)).toBe(true);
    expect(isWithinCapabilityLimit(0, 0)).toBe(false);
    expect(isWithinCapabilityLimit(3, 2)).toBe(true);
    expect(isWithinCapabilityLimit(3, 3)).toBe(false);
  });
});

describe('F242: Plugin API & PluginRegistry', () => {
  it('registers, activates, runs contributions/hooks, and cleans up on deactivate', async () => {
    const registry = new PluginRegistry();
    const commandSpy = vi.fn();
    const hookSpy = vi.fn();
    const eventSpy = vi.fn();
    const deactivateSpy = vi.fn();

    const plugin: PrismPlugin = {
      manifest: {
        id: 'acme.inspector',
        name: 'Acme Inspector',
        version: '0.1.0',
        permissions: ['ui:panels', 'ui:commands', 'ui:themes', 'runtime:hooks'],
      },
      activate(ctx) {
        ctx.registerPanel({
          id: 'acme-panel',
          title: 'Inspector',
          location: 'bottom',
          order: 10,
        });
        ctx.registerCommand({
          id: 'acme.inspect',
          title: 'Run Inspector',
          handler: commandSpy,
        });
        ctx.registerTheme({
          id: 'acme-midnight',
          name: 'Acme Midnight',
          type: 'dark',
          tokens: { '--bg': '#0b0e14' },
        });
        ctx.registerHook('onFileSave', hookSpy);
        ctx.onEvent('custom:ping', eventSpy);
        ctx.emitEvent('custom:ping', { ok: true });
      },
      deactivate: deactivateSpy,
    };

    registry.register(plugin);
    expect(registry.getStatus('acme.inspector')).toBe('registered');

    const ok = await registry.activate('acme.inspector');
    expect(ok).toBe(true);
    expect(registry.getStatus('acme.inspector')).toBe('active');
    expect(registry.getPanels('bottom')).toHaveLength(1);
    expect(registry.getCommands()).toHaveLength(1);
    expect(registry.getTheme('acme-midnight')?.type).toBe('dark');
    expect(eventSpy).toHaveBeenCalledWith({ ok: true });

    await registry.executeCommand('acme.inspect', { target: 'App.vue' });
    expect(commandSpy).toHaveBeenCalledWith({ target: 'App.vue' });

    const hookErrors = await registry.runHook('onFileSave', {
      path: 'src/App.vue',
      content: '<template />',
    });
    expect(hookErrors).toHaveLength(0);
    expect(hookSpy).toHaveBeenCalledTimes(1);

    await registry.deactivate('acme.inspector');
    expect(deactivateSpy).toHaveBeenCalledTimes(1);
    expect(registry.getStatus('acme.inspector')).toBe('disabled');
    expect(registry.getPanels()).toHaveLength(0);
    expect(registry.getCommands()).toHaveLength(0);
    expect(registry.getThemes()).toHaveLength(0);
  });

  it('isolates activation errors and rolls back partial registrations', async () => {
    const registry = new PluginRegistry();
    registry.register({
      manifest: {
        id: 'broken.plugin',
        name: 'Broken',
        version: '1.0.0',
        permissions: ['ui:panels'],
      },
      activate(ctx) {
        ctx.registerPanel({ id: 'temp-panel', title: 'Temp', location: 'sidebar' });
        throw new Error('boom during activate');
      },
    });

    const activated = await registry.activate('broken.plugin');
    expect(activated).toBe(false);
    expect(registry.getStatus('broken.plugin')).toBe('error');
    expect(registry.getPlugin('broken.plugin')?.lastError).toContain('boom during activate');
    expect(registry.getPanels()).toHaveLength(0);
  });
});

describe('F245: Workspace Settings (.prismvue/settings.json)', () => {
  it('parses, merges, and serializes workspace settings with defaults', () => {
    expect(WORKSPACE_SETTINGS_PATH).toBe('.prismvue/settings.json');
    expect(WorkspaceSettingsSchema.parse({})).toEqual(DEFAULT_WORKSPACE_SETTINGS);

    const parsed = parseWorkspaceSettings(
      JSON.stringify({
        editor: { fontSize: 16, wordWrap: 'on' },
        theme: { mode: 'light' },
        density: 'compact',
        keymap: { preset: 'vim' },
        i18n: { locale: 'pt-BR' },
      })
    );

    expect(parsed.editor.fontSize).toBe(16);
    expect(parsed.editor.tabSize).toBe(2); // preserved default
    expect(parsed.theme.mode).toBe('light');
    expect(parsed.density).toBe('compact');
    expect(parsed.keymap.preset).toBe('vim');
    expect(parsed.i18n.locale).toBe('pt-BR');

    const merged = mergeWorkspaceSettings(parsed, {
      formatting: { singleQuote: false },
      layout: { sidebarVisible: false },
    });
    expect(merged.formatting.singleQuote).toBe(false);
    expect(merged.layout.sidebarVisible).toBe(false);
    expect(merged.editor.fontSize).toBe(16);

    const json = serializeWorkspaceSettings(merged);
    expect(parseWorkspaceSettings(json)).toEqual(merged);
  });

  it('throws on invalid JSON string', () => {
    expect(() => parseWorkspaceSettings('{invalid json')).toThrow(/Invalid JSON/);
  });
});

describe('F246: Minimal Reproduction Generator', () => {
  it('encodes/decodes UTF-8 project payloads via URL hash and formats markdown', () => {
    const files = {
      'package.json': JSON.stringify({
        dependencies: { vue: '3.4.38' },
        devDependencies: { vite: '5.4.0', typescript: '5.5.4', vitest: '2.0.5' },
      }),
      'src/App.vue': '<template><h1>Olá PrismVue 🚀</h1></template>',
      'node_modules/ignored/index.js': 'should be omitted',
    };

    const hash = encodeProjectToUrlHash(files, {
      activeFile: 'src/App.vue',
      title: 'UTF-8 Repro',
    });
    expect(hash.startsWith(REPRO_HASH_PREFIX)).toBe(true);

    const decoded = decodeProjectFromUrlHash(hash);
    expect(decoded.f['src/App.vue']).toBe('<template><h1>Olá PrismVue 🚀</h1></template>');
    expect(decoded.f['node_modules/ignored/index.js']).toBeUndefined();
    expect(decoded.m?.vue).toBe('3.4.38');
    expect(decoded.m?.vite).toBe('5.4.0');

    const report = generateMinimalRepro({
      title: 'v-model bug in SFC',
      files,
      steps: ['Open App.vue', 'Click increment'],
      expectedBehavior: 'Counter increments',
      actualBehavior: 'Counter stays at 0',
      browser: 'Chrome 130',
      os: 'Linux',
    });

    expect(report.versions.vue).toBe('3.4.38');
    expect(report.versions.vite).toBe('5.4.0');
    expect(report.omittedFiles).toContain('node_modules/ignored/index.js');
    expect(report.shareUrl).toContain(REPRO_HASH_PREFIX);

    const md = formatReproMarkdown(report);
    expect(md).toContain('## v-model bug in SFC');
    expect(md).toContain('| Vue | `3.4.38` |');
    expect(md).toContain('| Vite | `5.4.0` |');
    expect(md).toContain(report.shareUrl);
  });
});

describe('F234 & F250: PerformanceMonitor & LocalTelemetryCollector', () => {
  it('tracks compile, HMR, VFS stats, memory, timers, and health status', () => {
    let clock = 1000;
    const monitor = new PerformanceMonitor({
      now: () => clock,
      compileDegradedThresholdMs: 100,
      hmrDegradedThresholdMs: 50,
    });

    const listener = vi.fn();
    const unsub = monitor.subscribe(listener);

    monitor.recordCompile(20, 'src/App.vue');
    monitor.recordCompile(40, 'src/Button.vue');
    monitor.recordHmr(12, 'src/App.vue');
    monitor.recordVfsStats(14, 48200);

    const stop = monitor.startTimer('hmr', 'src/Counter.vue');
    clock += 18;
    const elapsed = stop();
    expect(elapsed).toBe(18);

    const snap = monitor.getSnapshot();
    expect(snap.compile.count).toBe(2);
    expect(snap.compile.avgMs).toBe(30);
    expect(snap.hmr.count).toBe(2);
    expect(snap.hmr.lastMs).toBe(18);
    expect(snap.vfs.fileCount).toBe(14);
    expect(snap.vfs.totalBytes).toBe(48200);
    expect(snap.health).toBe('healthy');
    expect(listener).toHaveBeenCalled();

    monitor.recordCompile(250, 'src/Heavy.vue');
    expect(monitor.getSnapshot().health).toBe('critical');

    unsub();
    monitor.reset();
    expect(monitor.getSnapshot().compile.count).toBe(0);
  });

  it('is opt-in by default and redacts PII/secrets on export', () => {
    const telemetry = new LocalTelemetryCollector();
    expect(telemetry.isEnabled()).toBe(false);
    expect(telemetry.track('ide.open')).toBe(false);
    expect(telemetry.getEvents()).toHaveLength(0);

    telemetry.setEnabled(true);
    telemetry.track('ide.compile', {
      durationMs: 32,
      apiToken: 'ghp_supersecret123',
      userEmail: 'dev@example.com',
      message: 'Failed for alice@example.com at /home/alice/project/App.vue with Bearer abc.def',
    });

    const exported = JSON.parse(telemetry.exportSanitizedJson());
    expect(exported.schemaVersion).toBe(SCHEMA_VERSION);
    expect(exported.totalEvents).toBe(1);
    expect(exported.eventCounts['ide.compile']).toBe(1);

    const props = exported.events[0].properties;
    expect(props.durationMs).toBe(32);
    expect(props.apiToken).toBe('[REDACTED]');
    expect(props.userEmail).toBe('[REDACTED]');
    expect(props.message).not.toContain('alice@example.com');
    expect(props.message).not.toContain('/home/alice');
    expect(props.message).toContain('[REDACTED_EMAIL]');
    expect(props.message).toContain('<HOME>');
    expect(props.message).toContain('[REDACTED_SECRET]');
  });
});
