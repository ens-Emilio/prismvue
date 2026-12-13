import { describe, it, expect, vi } from 'vitest';
import {
  // F051-F054, F075 (bundler.ts)
  createRolldownAdapter,
  runProductionBuild,
  buildBundleTreemap,
  exportProductionDistZip,
  // F055-F059 (preprocessors.ts)
  compileScss,
  runPostCssPipeline,
  generateTailwindUtilities,
  getTailwindCompletions,
  TAILWIND_AUTOCOMPLETE_CLASSES,
  generateUnoUtilities,
  compileCssModule,
  transformStyleVBind,
  transformVueJsx,
  // F060-F064 (dependencies.ts)
  DependencyManager,
  CDN_PROVIDERS,
  resolveCdnModuleUrl,
  fetchModuleWithFallback,
  CompiledModuleCache,
  parseImportMap,
  generateImportMap,
  updateImportMapEntry,
  serializeImportMapTag,
  VUE_VERSIONS,
  switchVueVersion,
  // F065-F066, F071-F073 (hmrEngine.ts)
  computeHmrUpdate,
  formatCompileErrorOverlay,
  DependencyGraph,
  mapStackTraceToSource,
  inspectCompiledSfc,
  // F067-F070, F074 (configAndAssets.ts)
  parseSimpleViteConfig,
  applyViteAliases,
  applyViteDefines,
  parseEnvFiles,
  injectImportMetaEnv,
  resolveAssetImport,
  createUserWorkerBlobUrl,
  transformWorkerConstructor,
  applyAutoImports,
} from '../index.js';

// ===========================================================================
// Bundler: F051, F052, F053, F054, F075
// ===========================================================================

describe('Bundler Pipeline (F051-F054, F075)', () => {
  it('F051: createRolldownAdapter defaults to rollup-browser and supports custom rolldown WASM', () => {
    const defaultAdapter = createRolldownAdapter();
    expect(defaultAdapter.engine).toBe('rollup-browser');

    const mockWasm = {
      rolldown: vi.fn(async () => ({
        generate: async () => ({ output: [] }),
        close: async () => {},
      })),
    };
    const wasmAdapter = createRolldownAdapter(mockWasm);
    expect(wasmAdapter.engine).toBe('rolldown-wasm');
  });

  it('F051 + F052 + F053: runProductionBuild produces JS/CSS chunks, tree-shaking report, and dynamic code-split chunks', async () => {
    const projectFiles: Record<string, string> = {
      '/src/main.js': `
        import { usedHelper } from './utils.js';
        import App from './App.vue';
        export function start() {
          console.log(usedHelper(), App);
          return import('./lazyFeature.js');
        }
      `,
      '/src/utils.js': `
        export function usedHelper() { return 'used-value'; }
        export function unusedHelper() { return 'should-be-shaken-out-completely'; }
      `,
      '/src/deadFile.js': `
        export const neverImported = 'this entire file is unused and should appear in eliminatedModules';
      `,
      '/src/lazyFeature.js': `
        export const lazyAnswer = 42;
      `,
      '/src/App.vue': `
        <script setup>
        const msg = 'Hello Production';
        </script>
        <template><div class="app">{{ msg }}</div></template>
        <style scoped>.app { color: #3b82f6; }</style>
      `,
    };

    const result = await runProductionBuild(projectFiles, { entryFile: '/src/main.js' });

    // F051: real chunks with raw/gzip/brotli sizes
    expect(result.chunks.length).toBeGreaterThanOrEqual(2);
    expect(result.totalSize).toBeGreaterThan(0);
    expect(result.totalGzipSize).toBeGreaterThan(0);
    expect(result.totalBrotliSize).toBeGreaterThan(0);
    expect(result.chunks.some((c) => c.type === 'js')).toBe(true);
    expect(result.chunks.some((c) => c.type === 'css')).toBe(true);

    // F052: tree-shaking report lists deadFile.js and/or unusedHelper
    const eliminatedIds = result.eliminatedModules.map((m) => m.id);
    expect(eliminatedIds.some((id) => id.includes('deadFile.js'))).toBe(true);
    expect(eliminatedIds.some((id) => id.includes('unusedHelper'))).toBe(true);

    // F053: code splitting detects dynamic chunk for lazyFeature.js
    expect(result.dynamicChunks.length).toBeGreaterThanOrEqual(1);
    expect(
      result.dynamicChunks.some((c) => c.modules.some((m) => m.includes('lazyFeature.js')))
    ).toBe(true);
  });

  it('F054: buildBundleTreemap generates hierarchical tree with raw/gzip/brotli sizes', async () => {
    const result = await runProductionBuild({
      '/src/main.js': `import { a } from './lib/a.js'; export const x = a;`,
      '/src/lib/a.js': `export const a = 'hello treemap';`,
    });

    const treemap = buildBundleTreemap(result);
    expect(treemap.name).toBe('dist');
    expect(treemap.size).toBe(result.totalSize);
    expect(treemap.gzipSize).toBe(result.totalGzipSize);
    expect(treemap.brotliSize).toBe(result.totalBrotliSize);
    expect(treemap.children && treemap.children.length).toBeGreaterThan(0);
  });

  it('F075: exportProductionDistZip builds a valid static-deployable dist.zip archive', async () => {
    const result = await runProductionBuild({
      '/src/main.js': `export const hello = 'zip';`,
      '/src/style.css': `body { margin: 0; }`,
    });

    const zip = exportProductionDistZip(result, { title: 'My PrismVue App' });
    expect(zip.fileName).toBe('dist.zip');
    expect(zip.entries.some((e) => e.path === 'index.html')).toBe(true);
    expect(zip.entries.some((e) => e.path.endsWith('.js'))).toBe(true);
    // ZIP Local File Header magic bytes: PK\x03\x04
    expect(zip.bytes[0]).toBe(0x50);
    expect(zip.bytes[1]).toBe(0x4b);
    expect(zip.bytes[2]).toBe(0x03);
    expect(zip.bytes[3]).toBe(0x04);
    expect(zip.totalSize).toBe(zip.bytes.byteLength);
  });
});

// ===========================================================================
// Preprocessors: F055, F056, F057, F058, F059
// ===========================================================================

describe('Preprocessors & JSX (F055-F059)', () => {
  it('F055: compileScss handles variables, mixins, nesting (&), @use/@import and PostCSS pipeline', () => {
    const files: Record<string, string> = {
      'src/styles/_tokens.scss': `$primary: #3b82f6; $radius: 8px;`,
    };
    const scss = `
      @use './_tokens.scss';
      @mixin card($pad: 12px) {
        padding: $pad;
        border-radius: $radius;
      }
      // Button styles
      .btn {
        @include card(16px);
        background: $primary;
        user-select: none;
        &:hover {
          opacity: 0.9;
        }
        .icon {
          margin-right: 4px;
        }
      }
    `;

    const compiled = compileScss(scss, { files, filename: 'src/styles/app.scss' });
    expect(compiled.resolvedImports).toContain('src/styles/_tokens.scss');
    expect(compiled.mixins).toContain('card');
    expect(compiled.css).toContain('background: #3b82f6');
    expect(compiled.css).toContain('padding: 16px');
    expect(compiled.css).toContain('.btn:hover');
    expect(compiled.css).toContain('.btn .icon');

    const post = runPostCssPipeline(compiled.css);
    expect(post.appliedPlugins).toContain('autoprefixer');
    expect(post.css).toContain('-webkit-user-select: none;');
  });

  it('F056: generateTailwindUtilities compiles utility classes JIT and provides autocomplete list', () => {
    const vueCode = `
      <template>
        <div class="flex items-center p-4 bg-blue-600 text-white rounded-lg hover:bg-blue-700 md:grid-cols-2 w-[320px]">
          Hello Tailwind
        </div>
      </template>
    `;
    const jit = generateTailwindUtilities(vueCode);
    expect(jit.matchedClasses).toContain('flex');
    expect(jit.matchedClasses).toContain('p-4');
    expect(jit.matchedClasses).toContain('hover:bg-blue-700');
    expect(jit.matchedClasses).toContain('w-[320px]');
    expect(jit.css).toContain('display: flex;');
    expect(jit.css).toContain('padding: 1rem;');
    expect(jit.css).toContain(':hover');
    expect(jit.css).toContain('@media (min-width: 768px)');
    expect(jit.css).toContain('width: 320px;');

    expect(TAILWIND_AUTOCOMPLETE_CLASSES.length).toBeGreaterThan(50);
    const completions = getTailwindCompletions('bg-blue');
    expect(completions).toContain('bg-blue-500');
    expect(completions).toContain('bg-blue-600');
  });

  it('F057: generateUnoUtilities expands shortcuts and custom rules on demand', () => {
    const code = `<button class="btn-primary size-8 flex-center">Go</button>`;
    const res = generateUnoUtilities(code, {
      shortcuts: { 'my-badge': 'px-2 py-1 rounded-full bg-green-500 text-white' },
    });
    expect(res.matched).toContain('btn-primary');
    expect(res.matched).toContain('size-8');
    expect(res.matched).toContain('flex-center');
    expect(res.expandedShortcuts['flex-center']).toBe('flex items-center justify-center');
    expect(res.css).toContain('width: 2rem; height: 2rem;');
  });

  it('F058: compileCssModule scopes class names and transformStyleVBind creates reactive CSS custom properties', () => {
    const mod = compileCssModule('.card { padding: 8px; } .title { font-weight: bold; }', '/src/Card.vue');
    expect(mod.moduleName).toBe('$style');
    expect(mod.classes['card']).toMatch(/^_card_[a-z0-9]+$/);
    expect(mod.classes['title']).toMatch(/^_title_[a-z0-9]+$/);
    expect(mod.code).toContain(`.${mod.classes['card']}`);

    const vbind = transformStyleVBind(
      '.box { color: v-bind(themeColor); font-size: v-bind("fontSize + \'px\'"); }',
      'data-v-abc123'
    );
    expect(vbind.bindings).toHaveLength(2);
    expect(vbind.code).toContain('var(--abc123-themeColor)');
    expect(vbind.runtimeHelperCode).toContain('useCssVars');
  });

  it('F059: transformVueJsx transpiles JSX/TSX elements and fragments to Vue h()', () => {
    const tsx = `
      export const Counter = (props) => (
        <>
          <div class="box" onClick={props.inc}>
            <span>Count: {props.count}</span>
            <MyBadge active />
          </div>
        </>
      );
    `;
    const res = transformVueJsx(tsx);
    expect(res.transformed).toBe(true);
    expect(res.usedFragment).toBe(true);
    expect(res.code).toContain("import { h, Fragment } from 'vue';");
    expect(res.code).toContain('h(Fragment, null');
    expect(res.code).toContain('h("div", { class: "box", onClick: props.inc }');
    expect(res.code).toContain('h(MyBadge, { active: true })');
  });
});

// ===========================================================================
// Dependencies: F060, F061, F062, F063, F064
// ===========================================================================

describe('Dependencies, CDN Fallback, Cache, Import Maps & Vue Versions (F060-F064)', () => {
  it('F060: DependencyManager searches npm and manages add/update/remove/list', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => '',
      json: async () => ({
        objects: [
          {
            package: { name: 'pinia', version: '2.2.0', description: 'Vue store', keywords: ['vue'] },
            score: { final: 0.95 },
          },
        ],
      }),
    }));

    const mgr = new DependencyManager({ vue: '3.5.13' }, { fetchFn: mockFetch });
    const results = await mgr.searchNpmRegistry('pinia');
    expect(results).toHaveLength(1);
    expect(results[0]?.name).toBe('pinia');

    mgr.addDependency('pinia', '2.2.0');
    expect(mgr.listDependencies().map((d) => d.name)).toEqual(['pinia', 'vue']);

    const updated = mgr.updateDependency('pinia', '2.2.2');
    expect(updated.version).toBe('2.2.2');
    expect(updated.cdnUrl).toContain('pinia@2.2.2');

    expect(mgr.removeDependency('pinia')).toBe(true);
    expect(mgr.listDependencies().map((d) => d.name)).toEqual(['vue']);
  });

  it('F061: CDN resolver builds provider URLs and fetchModuleWithFallback falls back esm.sh -> jsdelivr -> unpkg', async () => {
    expect(CDN_PROVIDERS).toEqual(['esm.sh', 'jsdelivr', 'unpkg']);
    expect(resolveCdnModuleUrl('lodash-es', '4.17.21', '', 'esm.sh')).toBe('https://esm.sh/lodash-es@4.17.21');
    expect(resolveCdnModuleUrl('lodash-es', '4.17.21', '', 'jsdelivr')).toContain('cdn.jsdelivr.net/npm/lodash-es@4.17.21');
    expect(resolveCdnModuleUrl('lodash-es', '4.17.21', '', 'unpkg')).toContain('unpkg.com/lodash-es@4.17.21');

    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('esm.sh')) {
        return { ok: false, status: 503, text: async () => '', json: async () => ({}) };
      }
      if (url.includes('jsdelivr')) {
        return { ok: true, status: 200, text: async () => 'export const ok = true;', json: async () => ({}) };
      }
      return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
    });

    const fetched = await fetchModuleWithFallback('vueuse', '11.0.0', { fetchFn: mockFetch });
    expect(fetched.provider).toBe('jsdelivr');
    expect(fetched.code).toBe('export const ok = true;');
    expect(fetched.attempts).toHaveLength(2);
    expect(fetched.attempts[0]?.ok).toBe(false);
    expect(fetched.attempts[1]?.ok).toBe(true);
  });

  it('F062: CompiledModuleCache caches compiled modules with hash validation and in-memory fallback', async () => {
    const cache = new CompiledModuleCache({ forceMemory: true });
    expect(await cache.get('/src/App.vue')).toBeNull();

    await cache.set('/src/App.vue', { hash: 'h1', code: 'export default {}' });
    const hit = await cache.get('/src/App.vue', 'h1');
    expect(hit?.code).toBe('export default {}');

    // Hash mismatch misses
    expect(await cache.get('/src/App.vue', 'h2')).toBeNull();

    const stats = cache.stats();
    expect(stats.backend).toBe('memory');
    expect(stats.hits).toBe(1);
    expect(stats.misses).toBe(2);

    await cache.clear();
    expect(cache.stats().entries).toBe(0);
  });

  it('F063: Import Maps manager parses, generates, updates and serializes import maps', () => {
    const generated = generateImportMap({ vue: '3.5.13', pinia: '2.2.0' });
    expect(generated.imports['vue']).toBe('https://esm.sh/vue@3.5.13');
    expect(generated.imports['pinia']).toBe('https://esm.sh/pinia@2.2.0');

    const updated = updateImportMapEntry(generated, 'axios', 'https://esm.sh/axios@1.7.0');
    expect(updated.imports['axios']).toBe('https://esm.sh/axios@1.7.0');
    expect(generated.imports['axios']).toBeUndefined(); // immutable

    const htmlTag = serializeImportMapTag(updated);
    const parsed = parseImportMap(`<html><head>${htmlTag}</head></html>`);
    expect(parsed.imports['axios']).toBe('https://esm.sh/axios@1.7.0');
  });

  it('F064: Vue Version Picker supports 3.4, 3.5, and 3.6-vapor-alpha with import map hot-swap', () => {
    expect(Object.keys(VUE_VERSIONS)).toEqual(['3.4', '3.5', '3.6-vapor-alpha']);

    const swap35 = switchVueVersion('3.5', { imports: { pinia: 'https://esm.sh/pinia' } });
    expect(swap35.version.exactVersion).toBe('3.5.13');
    expect(swap35.compilerOptions.vapor).toBe(false);
    expect(swap35.importMap.imports['vue']).toContain('3.5.13');
    expect(swap35.importMap.imports['pinia']).toBe('https://esm.sh/pinia');

    const swapVapor = switchVueVersion('3.6-vapor-alpha', swap35.importMap);
    expect(swapVapor.compilerOptions.vapor).toBe(true);
    expect(swapVapor.hotSwapPayload.type).toBe('vue-version-swap');
    expect(swapVapor.hotSwapPayload.vaporMode).toBe(true);
    expect(swapVapor.importMap.imports['vue']).toContain('3.6.0-alpha.1');
  });
});

// ===========================================================================
// HMR Engine, Error Overlay, Graph, Source Maps & SFC Inspector: F065, F066, F071-F073
// ===========================================================================

describe('HMR, Error Overlay, Dependency Graph, Source Maps & SFC Inspector (F065-F066, F071-F073)', () => {
  const baseSfc = `<script setup>
import { ref } from 'vue';
const count = ref(0);
</script>
<template>
  <button @click="count++">{{ count }}</button>
</template>
<style scoped>
button { color: blue; }
</style>`;

  it('F065: computeHmrUpdate differentiates style, template (state-preserving), and script updates', () => {
    // Style-only change
    const styleUpdate = computeHmrUpdate(
      '/src/Counter.vue',
      baseSfc,
      baseSfc.replace('color: blue;', 'color: red;')
    );
    expect(styleUpdate.type).toBe('style');
    expect(styleUpdate.preserveState).toBe(true);
    expect(styleUpdate.styleCode).toContain('color: red');

    // Template-only change (preserves ref/reactive/Pinia state)
    const templateUpdate = computeHmrUpdate(
      '/src/Counter.vue',
      baseSfc,
      baseSfc.replace('{{ count }}', 'Count: {{ count }}')
    );
    expect(templateUpdate.type).toBe('template');
    expect(templateUpdate.preserveState).toBe(true);
    expect(templateUpdate.templateCode).toContain('Count:');

    // Script change (reloads component)
    const scriptUpdate = computeHmrUpdate(
      '/src/Counter.vue',
      baseSfc,
      baseSfc.replace('ref(0)', 'ref(10)')
    );
    expect(scriptUpdate.type).toBe('script');
    expect(scriptUpdate.preserveState).toBe(false);
    expect(scriptUpdate.scriptCode).toContain('ref(10)');
  });

  it('F066: formatCompileErrorOverlay builds code frame and clickable file:line:column link', () => {
    const source = ['<template>', '  <div>{{ broken(', '  </div>', '</template>'].join('\n');
    const err = Object.assign(new SyntaxError('Unexpected token'), {
      loc: { start: { line: 2, column: 18 } },
    });

    const overlay = formatCompileErrorOverlay(err, '/src/Broken.vue', source);
    expect(overlay.file).toBe('/src/Broken.vue');
    expect(overlay.line).toBe(2);
    expect(overlay.column).toBe(18);
    expect(overlay.locationLink).toBe('/src/Broken.vue:2:18');
    expect(overlay.editorUri).toContain('line=2&column=18');
    expect(overlay.codeFrame).toContain('> 2 |   <div>{{ broken(');
    expect(overlay.codeFrame).toContain('^');
  });

  it('F071: DependencyGraph tracks edges and recompiles only affected modules incrementally', () => {
    const files: Record<string, string> = {
      '/src/main.ts': `import App from './App.vue'; import { b } from './b.ts';`,
      '/src/App.vue': `import { a } from './a.ts';`,
      '/src/a.ts': `export const a = 1;`,
      '/src/b.ts': `export const b = 2;`,
    };

    const graph = new DependencyGraph();
    graph.buildFromProject(files);

    expect(graph.getAffectedModules('/src/a.ts').sort()).toEqual([
      '/src/App.vue',
      '/src/a.ts',
      '/src/main.ts',
    ]);

    const compileSpy = vi.fn((p: string, c: string) => `${p}:${c.length}`);
    // Initial compile compiles all 4
    const first = graph.compileIncremental(Object.keys(files), files, compileSpy);
    expect(first.recompiled).toHaveLength(4);
    expect(first.cached).toHaveLength(0);

    // Changing only /src/a.ts should leave /src/b.ts cached!
    const updatedFiles = { ...files, '/src/a.ts': `export const a = 999;` };
    const second = graph.compileIncremental(['/src/a.ts'], updatedFiles, compileSpy);
    expect(second.cached).toEqual(['/src/b.ts']);
    expect(second.recompiled.sort()).toEqual(['/src/App.vue', '/src/a.ts', '/src/main.ts']);
  });

  it('F072: mapStackTraceToSource decodes VLQ Source Map v3 and maps runtime stack frames', () => {
    // VLQ mapping: line 1 col 0 -> source 0, origLine 5 (index 4 -> 'I'), origCol 2 ('E'), name 0 ('A')
    // Generated line 2 col 4 ('I') -> source 0, origLine 10 (delta +5 -> 'K'), origCol 0 (delta -2 -> 'F')
    const sourceMap = {
      version: 3,
      file: 'bundle.js',
      sources: ['src/App.vue'],
      names: ['handleClick'],
      mappings: 'AAIEA;IAKFA',
    };

    const stack = [
      'TypeError: Cannot read properties of undefined',
      '    at onClick (bundle.js:1:1)',
      '    at trigger (bundle.js:2:5)',
    ].join('\n');

    const mapped = mapStackTraceToSource(stack, { 'bundle.js': sourceMap });
    expect(mapped.frames).toHaveLength(2);
    expect(mapped.frames[0]?.mapped).toBe(true);
    expect(mapped.frames[0]?.originalSource).toBe('src/App.vue');
    expect(mapped.frames[0]?.originalLine).toBe(5);
    expect(mapped.frames[0]?.originalColumn).toBe(3);
    expect(mapped.frames[0]?.originalName).toBe('handleClick');
    expect(mapped.formatted).toContain('src/App.vue:5:3');
  });

  it('F073: inspectCompiledSfc returns JS, template, CSS, bindings, and SSR output side by side', () => {
    const inspected = inspectCompiledSfc('/src/Counter.vue', baseSfc);
    expect(inspected.js).toContain('const count = ref(0)');
    expect(inspected.template).toContain('export function render');
    expect(inspected.css).toContain('color: blue');
    expect(inspected.bindings['count']).toBe('setup-ref');
    expect(inspected.ssr).toContain('ssrRender');
    expect(inspected.diagnostics).toHaveLength(0);
  });
});

// ===========================================================================
// Config, Env, Assets, Web Workers & Auto-Imports: F067-F070, F074
// ===========================================================================

describe('Config, Env, Assets, Web Workers & Auto-Imports (F067-F070, F074)', () => {
  it('F067: parseSimpleViteConfig extracts resolve.alias, define, plugins, base and port', () => {
    const configSrc = `
      import { defineConfig } from 'vite';
      import vue from '@vitejs/plugin-vue';
      export default defineConfig({
        base: '/app/',
        plugins: [vue(), AutoImport({ imports: ['vue'] })],
        resolve: {
          alias: {
            '@': '/src',
            '@components': '/src/components',
          },
        },
        define: {
          __APP_VERSION__: '"2.0.0"',
          __DEV_FLAG__: 'true',
        },
        server: {
          port: 4173,
        },
      });
    `;

    const parsed = parseSimpleViteConfig(configSrc);
    expect(parsed.alias['@']).toBe('/src');
    expect(parsed.alias['@components']).toBe('/src/components');
    expect(parsed.define['__APP_VERSION__']).toBe('"2.0.0"');
    expect(parsed.plugins.map((p) => p.name)).toEqual(['vue', 'AutoImport']);
    expect(parsed.base).toBe('/app/');
    expect(parsed.serverPort).toBe(4173);

    expect(applyViteAliases('@components/Btn.vue', parsed.alias)).toBe('/src/components/Btn.vue');
    expect(applyViteDefines('console.log(__APP_VERSION__);', parsed.define)).toBe(
      'console.log("2.0.0");'
    );
  });

  it('F068: parseEnvFiles loads .env and .env.local with precedence and injects import.meta.env.VITE_*', () => {
    const envRes = parseEnvFiles(
      {
        '.env': 'VITE_API_URL=https://api.example.com\nVITE_APP_NAME="PrismVue"\nSECRET_KEY=hidden',
        '.env.local': 'VITE_API_URL=http://localhost:3000',
      },
      'development'
    );

    expect(envRes.loadedFiles).toEqual(['.env', '.env.local']);
    expect(envRes.clientEnv['VITE_API_URL']).toBe('http://localhost:3000');
    expect(envRes.clientEnv['VITE_APP_NAME']).toBe('PrismVue');
    expect(envRes.clientEnv['SECRET_KEY']).toBeUndefined();
    expect(envRes.clientEnv['DEV']).toBe(true);

    const injected = injectImportMetaEnv(
      'const url = import.meta.env.VITE_API_URL; const isProd = import.meta.env.PROD;',
      envRes.clientEnv
    );
    expect(injected).toBe('const url = "http://localhost:3000"; const isProd = false;');
  });

  it('F069: resolveAssetImport handles .json, ?raw, ?url, and ?inline', () => {
    const files: Record<string, string> = {
      '/src/data.json': '{"title":"PrismVue","version":3}',
      '/src/readme.md': '# Hello Raw',
      '/src/logo.svg': '<svg></svg>',
    };

    const jsonRes = resolveAssetImport('/src/data.json', files);
    expect(jsonRes?.query).toBe('json');
    expect(jsonRes?.code).toContain('export const title = "PrismVue";');
    expect(jsonRes?.code).toContain('export default');

    const rawRes = resolveAssetImport('/src/readme.md?raw', files);
    expect(rawRes?.query).toBe('raw');
    expect(rawRes?.code).toBe('export default "# Hello Raw";');

    const urlRes = resolveAssetImport('/src/logo.svg?url', files);
    expect(urlRes?.query).toBe('url');
    expect(urlRes?.code).toContain('data:image/svg+xml;base64,');

    const inlineRes = resolveAssetImport('/src/logo.svg?inline', files);
    expect(inlineRes?.query).toBe('inline');
    expect(inlineRes?.code).toContain('data:image/svg+xml;base64,');
  });

  it('F070: createUserWorkerBlobUrl and transformWorkerConstructor support user Web Workers in playground', () => {
    const workerBlob = createUserWorkerBlobUrl(
      `self.onmessage = (e: MessageEvent) => self.postMessage(e.data * 2);`
    );
    expect(workerBlob.url.startsWith('blob:') || workerBlob.url.startsWith('data:')).toBe(true);
    expect(workerBlob.type).toBe('module');
    workerBlob.cleanup();

    const files = {
      '/src/calc.worker.ts': `self.onmessage = (e) => self.postMessage(e.data + 1);`,
    };
    const transformed = transformWorkerConstructor(
      `const w = new Worker(new URL('./calc.worker.ts', import.meta.url), { type: 'module' });`,
      files
    );
    expect(transformed.transformedWorkers).toContain('/src/calc.worker.ts');
    expect(transformed.code).toContain('URL.createObjectURL(new Blob(');
  });

  it('F074: applyAutoImports injects Vue Composition API imports and src/components/*.vue imports', () => {
    const sfc = `<script setup>
const count = ref(0);
const doubled = computed(() => count.value * 2);
onMounted(() => console.log(doubled.value));
</script>
<template>
  <MyButton @click="count++" />
  <status-badge :value="doubled" />
</template>`;

    const files = {
      '/src/components/MyButton.vue': '<template><button /></template>',
      '/src/components/StatusBadge.vue': '<template><span /></template>',
    };

    const res = applyAutoImports(sfc, files);
    expect(res.addedVueImports).toEqual(['ref', 'computed', 'onMounted']);
    expect(res.addedComponentImports.map((c) => c.name)).toEqual(['MyButton', 'StatusBadge']);
    expect(res.code).toContain("import { ref, computed, onMounted } from 'vue';");
    expect(res.code).toContain("import MyButton from '/src/components/MyButton.vue';");
    expect(res.code).toContain("import StatusBadge from '/src/components/StatusBadge.vue';");
  });
});
