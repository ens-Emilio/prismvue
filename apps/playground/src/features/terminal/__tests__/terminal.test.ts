import { describe, expect, it, vi } from 'vitest';
import {
  ANSI,
  DEFAULT_OUTPUT_CHANNELS,
  ICON_CATALOG,
  KeybindingsManager,
  LocalWebhookManager,
  OutputChannelManager,
  TaskRunner,
  TerminalSessionManager,
  UnifiedCommandPalette,
  VirtualShell,
  extractTemplateToComponent,
  formatIconTemplateUsage,
  formatJsonUtility,
  generatePiniaStore,
  generateVueComponent,
  generateVueComposable,
  importSnippetsFromJson,
  migrateOptionsToScriptSetup,
  normalizeKeyCombo,
  parseAnsiSegments,
  parseSnippetsUrl,
  parseTerminalFileLinks,
  renderProgressBar,
  renderSpinnerFrame,
  searchIcons,
  stripAnsi,
  testRegexUtility,
  type StorageLike,
} from '../index';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

function createSampleVfs(): Record<string, string> {
  return {
    'package.json': JSON.stringify(
      {
        name: 'demo-prismvue',
        version: '0.1.0',
        dependencies: {
          vue: '^3.5.0',
        },
        devDependencies: {
          vite: '^5.4.0',
        },
        scripts: {
          build: 'vite build',
          test: 'vitest run',
          lint: 'eslint .',
          typecheck: 'vue-tsc --noEmit',
          custom: 'echo custom-script',
        },
      },
      null,
      2
    ),
    'tsconfig.json': '{ "compilerOptions": { "strict": true } }',
    'src/App.vue': '<script setup lang="ts">\nconst msg = "hi";\n</script>\n<template><div>{{ msg }}</div></template>\n',
    'src/main.ts': 'import { createApp } from "vue";\n',
  };
}

describe('Phase 6 — Virtual Shell, CLI & Automation (F126–F150)', () => {
  // --------------------------------------------------------------------------
  // F126: POSIX Commands
  // --------------------------------------------------------------------------
  it('F126: supports POSIX commands (ls, cd, cat, mkdir, rm, touch, cp, mv, pwd, clear, echo, help)', async () => {
    const files = createSampleVfs();
    const onClear = vi.fn();
    const shell = new VirtualShell({ files, onClear });

    expect((await shell.exec('pwd')).stdout).toBe('/');
    expect((await shell.exec('ls')).stdout).toContain('src/');
    expect((await shell.exec('ls')).stdout).toContain('package.json');

    await shell.exec('mkdir -p src/utils');
    await shell.exec('cd src/utils');
    expect((await shell.exec('pwd')).stdout).toBe('/src/utils');

    await shell.exec('touch helper.ts');
    expect(files['src/utils/helper.ts']).toBe('');

    await shell.exec('echo "export const x = 1;" > helper.ts');
    expect((await shell.exec('cat helper.ts')).stdout).toBe('export const x = 1;');

    await shell.exec('cp helper.ts helper-copy.ts');
    expect(files['src/utils/helper-copy.ts']).toBe('export const x = 1;');

    await shell.exec('mv helper-copy.ts helper-renamed.ts');
    expect(files['src/utils/helper-copy.ts']).toBeUndefined();
    expect(files['src/utils/helper-renamed.ts']).toBe('export const x = 1;');

    await shell.exec('rm helper-renamed.ts');
    expect(files['src/utils/helper-renamed.ts']).toBeUndefined();

    const clearRes = await shell.exec('clear');
    expect(clearRes.cleared).toBe(true);
    expect(onClear).toHaveBeenCalledTimes(1);

    const helpRes = await shell.exec('help');
    expect(stripAnsi(helpRes.stdout)).toContain('PrismVue Virtual Shell');
  });

  // --------------------------------------------------------------------------
  // F127: pnpm add / remove / install integrated with package.json
  // --------------------------------------------------------------------------
  it('F127: manages dependencies in VFS package.json via pnpm add, remove, and install', async () => {
    const files = createSampleVfs();
    const shell = new VirtualShell({ files });

    const addRes = await shell.exec('pnpm add pinia @vueuse/core@11.1.0');
    expect(addRes.exitCode).toBe(0);
    const pkgAfterAdd = JSON.parse(files['package.json']!);
    expect(pkgAfterAdd.dependencies.pinia).toBe('^2.2.0');
    expect(pkgAfterAdd.dependencies['@vueuse/core']).toBe('11.1.0');

    const addDevRes = await shell.exec('pnpm add -D vitest');
    expect(addDevRes.exitCode).toBe(0);
    expect(JSON.parse(files['package.json']!).devDependencies.vitest).toBe('^2.1.0');

    const installRes = await shell.exec('pnpm install');
    expect(installRes.exitCode).toBe(0);
    expect(files['pnpm-lock.yaml']).toContain('pinia: ^2.2.0');

    const removeRes = await shell.exec('pnpm remove pinia');
    expect(removeRes.exitCode).toBe(0);
    expect(JSON.parse(files['package.json']!).dependencies.pinia).toBeUndefined();
  });

  // --------------------------------------------------------------------------
  // F128: Package.json script execution
  // --------------------------------------------------------------------------
  it('F128: executes package.json scripts (build, test, lint, typecheck, run <script>)', async () => {
    const files = createSampleVfs();
    const onRunScript = vi.fn(async ({ scriptName, command }) => ({
      stdout: `ran ${scriptName} (${command})`,
      exitCode: 0,
    }));
    const shell = new VirtualShell({ files, onRunScript });

    expect((await shell.exec('pnpm build')).stdout).toBe('ran build (vite build)');
    expect((await shell.exec('pnpm test')).stdout).toBe('ran test (vitest run)');
    expect((await shell.exec('pnpm lint')).stdout).toBe('ran lint (eslint .)');
    expect((await shell.exec('pnpm typecheck')).stdout).toBe('ran typecheck (vue-tsc --noEmit)');
    expect((await shell.exec('pnpm run custom')).stdout).toBe('ran custom (echo custom-script)');

    const missing = await shell.exec('pnpm run nope');
    expect(missing.exitCode).toBe(1);
    expect(missing.stderr).toContain('Missing script');
  });

  // --------------------------------------------------------------------------
  // F129: Command history navigation & reverse search
  // --------------------------------------------------------------------------
  it('F129: supports command history prev(), next(), and reverseSearch()', async () => {
    const shell = new VirtualShell(createSampleVfs());
    await shell.exec('pwd');
    await shell.exec('pnpm build');
    await shell.exec('ls src');

    expect(shell.prev()).toBe('ls src');
    expect(shell.prev()).toBe('pnpm build');
    expect(shell.prev()).toBe('pwd');
    expect(shell.next()).toBe('pnpm build');
    expect(shell.next()).toBe('ls src');
    expect(shell.next()).toBe('');

    expect(shell.reverseSearch('build')).toBe('pnpm build');
    expect(shell.reverseSearch('nonexistent')).toBeNull();
  });

  // --------------------------------------------------------------------------
  // F130: Tab autocomplete for commands, scripts, and VFS paths
  // --------------------------------------------------------------------------
  it('F130: autocompletes commands, package.json scripts, and VFS paths', () => {
    const shell = new VirtualShell(createSampleVfs());

    const cmdComp = shell.complete('pw');
    expect(cmdComp.suggestions).toEqual(['pwd']);
    expect(cmdComp.completed).toBe('pwd');

    const scriptComp = shell.complete('pnpm run ty');
    expect(scriptComp.suggestions).toEqual(['typecheck']);
    expect(scriptComp.completed).toBe('pnpm run typecheck');

    const pathComp = shell.complete('cat src/Ap');
    expect(pathComp.suggestions).toEqual(['src/App.vue']);
    expect(pathComp.completed).toBe('cat src/App.vue');

    const prismComp = shell.complete('prism gen com');
    expect(prismComp.suggestions).toEqual(['component', 'composable']);
    expect(prismComp.commonPrefix).toBe('compo');
  });

  // --------------------------------------------------------------------------
  // F131: Multiple terminal sessions / tabs
  // --------------------------------------------------------------------------
  it('F131: manages independent terminal sessions via TerminalSessionManager', async () => {
    const sharedFiles = createSampleVfs();
    const manager = new TerminalSessionManager(() => ({ files: sharedFiles }));

    const s1 = manager.createSession('Build');
    const s2 = manager.createSession('Tests');
    expect(manager.listSessions()).toHaveLength(2);
    expect(manager.getActiveSession()?.id).toBe(s1.id);

    await manager.executeInSession(s1.id, 'cd src');
    expect(s1.shell.getCwd()).toBe('/src');
    expect(s2.shell.getCwd()).toBe('/');

    manager.switchSession(s2.id);
    expect(manager.getActiveSession()?.id).toBe(s2.id);
    await manager.executeInActive('pwd');
    expect(s2.lines.some((l) => l.text === '/')).toBe(true);

    manager.renameSession(s2.id, 'Vitest Runner');
    expect(manager.getSession(s2.id)?.title).toBe('Vitest Runner');

    manager.closeSession(s2.id);
    expect(manager.listSessions()).toHaveLength(1);
    expect(manager.getActiveSession()?.id).toBe(s1.id);
  });

  // --------------------------------------------------------------------------
  // F132: Clickable file:line:col links
  // --------------------------------------------------------------------------
  it('F132: parses clickable file:line:col links from terminal output', () => {
    const line = `${ANSI.red('Error')} at ./src/App.vue:12:4 and (src/main.ts:3)`;
    const links = parseTerminalFileLinks(line);

    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({
      filePath: 'src/App.vue',
      line: 12,
      column: 4,
    });
    expect(links[1]).toMatchObject({
      filePath: 'src/main.ts',
      line: 3,
      column: undefined,
    });
  });

  // --------------------------------------------------------------------------
  // F133: ANSI SGR parser + spinner & progress bar helpers
  // --------------------------------------------------------------------------
  it('F133: parses ANSI SGR codes and renders spinner frames & progress bars', () => {
    const styled = `\x1b[1;32mPASS\x1b[0m \x1b[4;36msrc/App.vue\x1b[0m`;
    const segments = parseAnsiSegments(styled);

    expect(segments).toHaveLength(3);
    expect(segments[0]).toEqual({ text: 'PASS', style: { bold: true, color: 'green' } });
    expect(segments[1]).toEqual({ text: ' ', style: {} });
    expect(segments[2]).toEqual({ text: 'src/App.vue', style: { underline: true, color: 'cyan' } });

    const spinner = stripAnsi(renderSpinnerFrame(2, 'Building...'));
    expect(spinner).toContain('Building...');

    const progress = stripAnsi(renderProgressBar(5, 10, 10, 'Compiling'));
    expect(progress).toBe('[█████░░░░░] 50% Compiling');
  });

  // --------------------------------------------------------------------------
  // F134, F135, F136: prism gen / prism doctor / prism export
  // --------------------------------------------------------------------------
  it('F134–F136: runs prism gen, prism doctor, and prism export commands', async () => {
    const files = createSampleVfs();
    const onExport = vi.fn();
    const shell = new VirtualShell({ files, onExport });

    // F134
    const compRes = await shell.exec('prism gen component UserCard');
    expect(compRes.exitCode).toBe(0);
    expect(files['src/components/UserCard.vue']).toContain('<script setup lang="ts">');

    const composableRes = await shell.exec('prism gen composable Counter');
    expect(composableRes.exitCode).toBe(0);
    expect(files['src/composables/useCounter.ts']).toContain('export function useCounter');

    const storeRes = await shell.exec('prism gen store Auth');
    expect(storeRes.exitCode).toBe(0);
    expect(files['src/stores/auth.ts']).toContain("defineStore('auth'");

    // F135
    const doctorRes = await shell.exec('prism doctor');
    expect(doctorRes.exitCode).toBe(0);
    expect(stripAnsi(doctorRes.stdout)).toContain('[OK] package.json is valid JSON.');

    // F136
    const exportRes = await shell.exec('prism export --format=manifest --out=dist/export.json');
    expect(exportRes.exitCode).toBe(0);
    expect(onExport).toHaveBeenCalledTimes(1);
    expect(JSON.parse(files['dist/export.json']!).format).toBe('manifest');
  });

  // --------------------------------------------------------------------------
  // F137 & F138: Unified Command Palette & MRU Ranking
  // --------------------------------------------------------------------------
  it('F137–F138: supports >, files, @, : modes and ranks MRU items at the top', async () => {
    const palette = new UnifiedCommandPalette({ storage: createMemoryStorage() });
    const spy = vi.fn();

    palette.registerCommand({ id: 'cmd.alpha', label: 'Alpha Action', handler: spy });
    palette.registerCommand({ id: 'cmd.zeta', label: 'Zeta Action' });
    palette.setFiles(['src/App.vue', 'src/components/Button.vue']);
    palette.setSymbols([
      { name: 'useCounter', kind: 'function', filePath: 'src/composables/useCounter.ts', line: 10 },
    ]);

    // Default mode: files
    const fileRes = palette.search('Button');
    expect(fileRes.mode).toBe('files');
    expect(fileRes.items[0]?.filePath).toBe('src/components/Button.vue');

    // '@' mode: symbols
    const symRes = palette.search('@useC');
    expect(symRes.mode).toBe('symbols');
    expect(symRes.items[0]?.line).toBe(10);

    // ':' mode: goto line
    const lineRes = palette.search(':42');
    expect(lineRes.mode).toBe('goto-line');
    expect(lineRes.lineNumber).toBe(42);

    // '>' mode + MRU ranking (F138)
    await palette.executeCommand('cmd.zeta');
    const cmdRes = palette.search('>');
    expect(cmdRes.mode).toBe('commands');
    expect(cmdRes.items[0]?.id).toBe('cmd.zeta');

    await palette.executeCommand('cmd.alpha');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(palette.search('>').items[0]?.id).toBe('cmd.alpha');
  });

  // --------------------------------------------------------------------------
  // F139: Keybindings Manager
  // --------------------------------------------------------------------------
  it('F139: customizes keybindings with conflict detection, reset, and persistence', () => {
    const storage = createMemoryStorage();
    const kb = new KeybindingsManager({
      storage,
      defaults: [
        { commandId: 'palette.open', combo: 'ctrl+shift+p', description: 'Open Command Palette' },
        { commandId: 'terminal.toggle', combo: 'ctrl+`', description: 'Toggle Terminal' },
      ],
    });

    expect(normalizeKeyCombo('shift+ctrl+p')).toBe('Ctrl+Shift+P');
    expect(kb.detectConflicts()).toHaveLength(0);

    // Trigger conflict by assigning same combo
    const setRes = kb.setKeybinding('terminal.toggle', 'Ctrl+Shift+P');
    expect(setRes.conflicts).toHaveLength(1);
    expect(setRes.conflicts[0]?.commandIds).toEqual(
      expect.arrayContaining(['palette.open', 'terminal.toggle'])
    );

    // Persistence check
    const kbReloaded = new KeybindingsManager({
      storage,
      defaults: [
        { commandId: 'palette.open', combo: 'Ctrl+Shift+P' },
        { commandId: 'terminal.toggle', combo: 'Ctrl+`' },
      ],
    });
    expect(kbReloaded.getKeybinding('terminal.toggle')).toBe('Ctrl+Shift+P');

    // Reset single & verify JSON export/import
    kbReloaded.resetKeybinding('terminal.toggle');
    expect(kbReloaded.getKeybinding('terminal.toggle')).toBe('Ctrl+`');
    expect(kbReloaded.detectConflicts()).toHaveLength(0);

    const exported = kbReloaded.exportJson();
    kbReloaded.importJson(exported);
    expect(kbReloaded.resolveCommand('Ctrl+Shift+P')).toEqual(['palette.open']);
  });

  // --------------------------------------------------------------------------
  // F140: Task Runner (sequential & parallel)
  // --------------------------------------------------------------------------
  it('F140: executes project macros sequentially and in parallel via TaskRunner', async () => {
    const shell = new VirtualShell(createSampleVfs());
    const runner = new TaskRunner((cmd) => shell.exec(cmd));

    runner.registerTask({
      id: 'ci',
      label: 'CI Pipeline',
      mode: 'sequential',
      steps: [
        { name: 'Lint', command: 'pnpm lint' },
        { name: 'Test', command: 'pnpm test' },
        { name: 'Build', command: 'pnpm build' },
      ],
    });

    const seqRes = await runner.runTask('ci');
    expect(seqRes.success).toBe(true);
    expect(seqRes.steps).toHaveLength(3);

    runner.registerTask({
      id: 'checks-parallel',
      label: 'Parallel Checks',
      mode: 'parallel',
      steps: [
        { name: 'Lint', command: 'pnpm lint' },
        { name: 'Typecheck', command: 'pnpm typecheck' },
      ],
    });

    const parRes = await runner.runTask('checks-parallel');
    expect(parRes.success).toBe(true);
    expect(parRes.steps).toHaveLength(2);
  });

  // --------------------------------------------------------------------------
  // F141: Vue Component Generator
  // --------------------------------------------------------------------------
  it('F141: generates Vue 3 SFC with script setup, TS/JS, SCSS/scoped, props, and emits', () => {
    const result = generateVueComponent({
      name: 'MetricBadge',
      lang: 'ts',
      styleLang: 'scss',
      scoped: true,
      props: [{ name: 'label', type: 'string', defaultValue: `'Active'` }],
      emits: [{ name: 'select', payloadType: 'string' }],
    });

    expect(result.path).toBe('src/components/MetricBadge.vue');
    expect(result.content).toContain('<script setup lang="ts">');
    expect(result.content).toContain('withDefaults(defineProps');
    expect(result.content).toContain('defineEmits');
    expect(result.content).toContain('<style lang="scss" scoped>');
  });

  // --------------------------------------------------------------------------
  // F142: Pinia Store Generator (setup & options + optional test)
  // --------------------------------------------------------------------------
  it('F142: generates Pinia stores in setup and options syntax with optional test file', () => {
    const setupStore = generatePiniaStore({
      name: 'cart',
      style: 'setup',
      includeTest: true,
      stateFields: [{ name: 'items', type: 'string[]', initialValue: '[]' }],
    });
    expect(setupStore.storeFile.content).toContain("defineStore('cart', () => {");
    expect(setupStore.testFile?.path).toBe('src/stores/cart.test.ts');
    expect(setupStore.testFile?.content).toContain('setActivePinia(createPinia())');

    const optionsStore = generatePiniaStore({
      name: 'preferences',
      style: 'options',
    });
    expect(optionsStore.storeFile.content).toContain('state: (): PreferencesState =>');
    expect(optionsStore.storeFile.content).toContain('getters:');
    expect(optionsStore.storeFile.content).toContain('actions:');
  });

  // --------------------------------------------------------------------------
  // F143: Vue Composable Generator
  // --------------------------------------------------------------------------
  it('F143: generates idiomatic use*.ts Vue composable', () => {
    const res = generateVueComposable({
      name: 'debounce',
      initialStateName: 'query',
      initialStateType: 'string',
      initialStateValue: `''`,
    });

    expect(res.fileName).toBe('useDebounce.ts');
    expect(res.path).toBe('src/composables/useDebounce.ts');
    expect(res.content).toContain('export function useDebounce');
    expect(res.content).toContain('setQuery');
  });

  // --------------------------------------------------------------------------
  // F144: Options API -> <script setup> Migrator
  // --------------------------------------------------------------------------
  it('F144: migrates Options API (props, emits, data, computed, methods, mounted) to <script setup>', () => {
    const legacySfc = `<script lang="ts">
export default {
  props: ['title'],
  emits: ['saved'],
  data() {
    return {
      count: 0,
    };
  },
  computed: {
    doubled() {
      return this.count * 2;
    },
  },
  methods: {
    increment() {
      this.count++;
      this.$emit('saved', this.count);
    },
  },
  mounted() {
    console.log(this.title, this.doubled);
  },
};
</script>

<template>
  <button @click="increment">{{ title }}: {{ doubled }}</button>
</template>`;

    const migrated = migrateOptionsToScriptSetup(legacySfc);
    expect(migrated.migratedSections).toEqual(
      expect.arrayContaining(['props', 'emits', 'data', 'computed', 'methods', 'mounted'])
    );
    expect(migrated.code).toContain('<script setup lang="ts">');
    expect(migrated.code).toContain("import { computed, onMounted, ref } from 'vue';");
    expect(migrated.code).toContain("const props = defineProps(['title']);");
    expect(migrated.code).toContain("const emit = defineEmits(['saved']);");
    expect(migrated.code).toContain('const count = ref(0);');
    expect(migrated.code).toContain('count.value * 2');
    expect(migrated.code).toContain('emit(\'saved\', count.value)');
    expect(migrated.code).toContain('onMounted(() => {');
    expect(migrated.code).toContain('props.title, doubled.value');
  });

  // --------------------------------------------------------------------------
  // F145: Extract Template Selection to Component
  // --------------------------------------------------------------------------
  it('F145: extracts selected <template> fragment into a new .vue component', () => {
    const parent = `<script setup lang="ts">
const userName = 'Ada';
</script>
<template>
  <main>
    <section class="banner"><h1>Hello {{ userName }}</h1></section>
  </main>
</template>`;

    const target = '<section class="banner"><h1>Hello {{ userName }}</h1></section>';
    const start = parent.indexOf(target);
    const end = start + target.length;

    const extracted = extractTemplateToComponent(parent, start, end, 'HeroBanner');
    expect(extracted.extractedComponent.fileName).toBe('HeroBanner.vue');
    expect(extracted.inferredProps).toEqual(['userName']);
    expect(extracted.extractedComponent.content).toContain('defineProps');
    expect(extracted.extractedComponent.content).toContain(target);
    expect(extracted.updatedParentCode).toContain("import HeroBanner from './HeroBanner.vue';");
    expect(extracted.updatedParentCode).toContain('<HeroBanner :userName="userName" />');
  });

  // --------------------------------------------------------------------------
  // F146: Icon Catalog Search (Lucide / Heroicons)
  // --------------------------------------------------------------------------
  it('F146: searches Lucide and Heroicons catalog and formats template usage', () => {
    expect(ICON_CATALOG.length).toBeGreaterThanOrEqual(10);

    const terminalIcons = searchIcons('terminal');
    expect(terminalIcons.some((i) => i.library === 'lucide')).toBe(true);
    expect(terminalIcons.some((i) => i.library === 'heroicons')).toBe(true);

    const lucideSearch = searchIcons('search', { library: 'lucide' })[0]!;
    const usage = formatIconTemplateUsage(lucideSearch, { size: 18, className: 'icon' });
    expect(usage.importLine).toBe("import { Search } from 'lucide-vue-next';");
    expect(usage.templateTag).toBe('<Search :size="18" class="icon" />');
  });

  // --------------------------------------------------------------------------
  // F147: Regex Tester & JSON Formatter/Validator
  // --------------------------------------------------------------------------
  it('F147: tests regular expressions and formats/validates JSON payloads', () => {
    const rx = testRegexUtility('(?<word>\\w+)=(\\d+)', 'g', 'a=1 b=22');
    expect(rx.valid).toBe(true);
    expect(rx.matches).toHaveLength(2);
    expect(rx.matches[1]?.namedGroups).toEqual({ word: 'b' });
    expect(rx.matches[1]?.groups).toEqual(['b', '22']);

    const badRx = testRegexUtility('[unclosed', 'g', 'abc');
    expect(badRx.valid).toBe(false);
    expect(badRx.error).toBeDefined();

    const okJson = formatJsonUtility('{"b":1,"nested":{"a":true}}');
    expect(okJson.valid).toBe(true);
    expect(okJson.formatted).toContain('\n  "b": 1');
    expect(okJson.stats?.keys).toBe(3);

    const badJson = formatJsonUtility('{"a": }');
    expect(badJson.valid).toBe(false);
    expect(badJson.error).toBeDefined();
  });

  // --------------------------------------------------------------------------
  // F148: Snippet Import via JSON or URL
  // --------------------------------------------------------------------------
  it('F148: imports VS Code snippets from JSON and from URL (data: & http:)', async () => {
    const vscodeSnippets = JSON.stringify({
      'Vue Script Setup': {
        prefix: 'vsetup',
        body: ['<script setup lang="ts">', '$0', '</script>'],
        description: 'Vue 3 script setup block',
      },
    });

    const jsonRes = importSnippetsFromJson(vscodeSnippets);
    expect(jsonRes.errors).toHaveLength(0);
    expect(jsonRes.snippets).toHaveLength(1);
    expect(jsonRes.snippets[0]?.prefix).toBe('vsetup');

    const dataUrl = `data:application/json;charset=utf-8,${encodeURIComponent(vscodeSnippets)}`;
    const dataUrlRes = await parseSnippetsUrl(dataUrl);
    expect(dataUrlRes.snippets).toHaveLength(1);

    const mockFetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => vscodeSnippets,
    }));
    const httpRes = await parseSnippetsUrl('https://example.com/snippets.json', mockFetcher);
    expect(mockFetcher).toHaveBeenCalledWith('https://example.com/snippets.json');
    expect(httpRes.snippets[0]?.name).toBe('Vue Script Setup');
  });

  // --------------------------------------------------------------------------
  // F149: Local Webhook Manager (post-build / post-test)
  // --------------------------------------------------------------------------
  it('F149: registers and triggers local post-build and post-test webhooks safely', async () => {
    const webhooks = new LocalWebhookManager();
    const received: string[] = [];

    webhooks.register({
      id: 'notify-build',
      event: 'post-build',
      name: 'Build Notifier',
      handler: (payload) => {
        received.push(`${payload.event}:${payload.success}`);
      },
    });
    webhooks.register({
      id: 'failing-hook',
      event: 'post-build',
      name: 'Broken Hook',
      handler: () => {
        throw new Error('boom');
      },
    });
    webhooks.register({
      id: 'post-test-hook',
      event: 'post-test',
      name: 'Test Summary',
      handler: (payload) => {
        received.push(`test:${payload.metadata?.passed}`);
      },
    });

    const buildDeliveries = await webhooks.trigger('post-build', { success: true });
    expect(buildDeliveries).toHaveLength(2);
    expect(buildDeliveries[0]?.ok).toBe(true);
    expect(buildDeliveries[1]?.ok).toBe(false);
    expect(buildDeliveries[1]?.error).toBe('boom');

    await webhooks.trigger('post-test', { success: true, metadata: { passed: 25 } });
    expect(received).toEqual(['post-build:true', 'test:25']);
    expect(webhooks.getDeliveryHistory()).toHaveLength(3);
  });

  // --------------------------------------------------------------------------
  // F150: Output Channel Manager
  // --------------------------------------------------------------------------
  it('F150: manages dedicated output channels with filters, timestamps, and subscriptions', () => {
    const output = new OutputChannelManager();
    expect(output.listChannels()).toEqual(expect.arrayContaining([...DEFAULT_OUTPUT_CHANNELS]));

    const streamed: string[] = [];
    const unsubscribe = output.subscribe((entry) => streamed.push(`${entry.channel}:${entry.level}`));

    output.append('Vite Worker', 'Bundling started', 'info', 1000);
    output.append('Vite Worker', 'Slow chunk detected', 'warn', 2000);
    output.append('Vitest', 'All tests passed', 'info', 3000);
    output.append('VFS', 'Wrote src/App.vue', 'debug', 4000);

    unsubscribe();

    expect(streamed).toEqual([
      'Vite Worker:info',
      'Vite Worker:warn',
      'Vitest:info',
      'VFS:debug',
    ]);

    const warnings = output.getEntries('Vite Worker', { levels: ['warn'] });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.message).toBe('Slow chunk detected');

    const formatted = output.formatEntry(warnings[0]!);
    expect(formatted).toContain('[Vite Worker] [WARN] Slow chunk detected');

    output.clear('Vite Worker');
    expect(output.getEntries('Vite Worker')).toHaveLength(0);
    expect(output.getEntries('Vitest')).toHaveLength(1);
  });
});
