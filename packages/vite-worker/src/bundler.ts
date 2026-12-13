/**
 * Phase 3 — Production Bundler, Tree-Shaking, Code Splitting, Treemap & Dist Zip Export
 * (F051, F052, F053, F054, F075)
 * - F051: In-browser production build pipeline (runProductionBuild) with Rollup/Rolldown WASM adapter
 * - F052: Real tree-shaking report listing eliminatedModules (tree-shaken files & unused exports)
 * - F053: Code splitting & dynamic chunks visualization (import())
 * - F054: Interactive hierarchical bundle Treemap generator (buildBundleTreemap) with raw/gzip/brotli
 * - F075: Static deployable dist.zip exporter (exportProductionDistZip)
 */

import * as rollupBrowser from '@rollup/browser';
import { parse, compileScript, compileTemplate, compileStyle } from '@vue/compiler-sfc';
import type { BuildResult, EliminatedModule, TreemapNode } from '@prismvue/shared';
import { compileScss, transformVueJsx, compileCssModule, transformStyleVBind } from './preprocessors.js';
import {
  parseSimpleViteConfig,
  applyViteAliases,
  applyViteDefines,
  parseEnvFiles,
  injectImportMetaEnv,
  resolveAssetImport,
} from './configAndAssets.js';

// ---------------------------------------------------------------------------
// F051: Rolldown WASM / Rollup Browser Adapter
// ---------------------------------------------------------------------------

export interface BundlerInputOptions {
  input: string | string[];
  plugins: rollupBrowser.Plugin[];
  external?: (id: string) => boolean;
  onwarn?: (warning: { message: string }) => void;
}

export interface BundlerGenerateOptions {
  format?: 'es' | 'esm' | 'cjs' | 'iife';
  sourcemap?: boolean;
  entryFileNames?: string;
  chunkFileNames?: string;
}

export type BundlerOutputItem = rollupBrowser.OutputChunk | rollupBrowser.OutputAsset;

export interface BundlerAdapter {
  readonly engine: 'rolldown-wasm' | 'rollup-browser';
  bundle: (
    inputOptions: BundlerInputOptions,
    generateOptions: BundlerGenerateOptions
  ) => Promise<BundlerOutputItem[]>;
}

export interface RolldownWasmModule {
  rolldown: (options: BundlerInputOptions) => Promise<{
    generate: (opts: BundlerGenerateOptions) => Promise<{ output: BundlerOutputItem[] }>;
    close?: () => Promise<void>;
  }>;
}

/**
 * F051: Create a bundler adapter that uses Rolldown WASM when provided,
 * falling back seamlessly to `@rollup/browser`.
 */
export function createRolldownAdapter(wasmModule?: RolldownWasmModule | null): BundlerAdapter {
  if (wasmModule && typeof wasmModule.rolldown === 'function') {
    return {
      engine: 'rolldown-wasm',
      async bundle(inputOptions, generateOptions) {
        const build = await wasmModule.rolldown(inputOptions);
        try {
          const { output } = await build.generate(generateOptions);
          return output;
        } finally {
          if (build.close) await build.close();
        }
      },
    };
  }

  return {
    engine: 'rollup-browser',
    async bundle(inputOptions, generateOptions) {
      const rollupInput = {
        input: inputOptions.input,
        plugins: inputOptions.plugins,
        external: inputOptions.external,
        onwarn(warning: { message: string }) {
          inputOptions.onwarn?.({ message: warning.message });
        },
      };
      const rollupOutputOpts = {
        format: generateOptions.format ?? ('es' as const),
        sourcemap: generateOptions.sourcemap ?? false,
        entryFileNames: generateOptions.entryFileNames ?? 'assets/[name].js',
        chunkFileNames: generateOptions.chunkFileNames ?? 'assets/[name]-[hash].js',
      };

      let build: Awaited<ReturnType<typeof rollupBrowser.rollup>>;
      try {
        build = await rollupBrowser.rollup(rollupInput);
      } catch (err) {
        // In Node.js test environments, @rollup/browser's WASM fetch via file:// is unsupported;
        // fall back transparently to the native `rollup` package installed in dependencies.
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('fetch') || msg.includes('WASM') || msg.includes('wasm')) {
          const rollupPkg = 'rollup';
          const nodeRollup = (await import(/* @vite-ignore */ rollupPkg)) as typeof import('rollup');
          build = (await nodeRollup.rollup(rollupInput as never)) as unknown as typeof build;
        } else {
          throw err;
        }
      }

      try {
        const { output } = await build.generate(rollupOutputOpts);
        return output;
      } finally {
        await build.close();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Compression size calculation (UTF-8 raw, gzip, brotli)
// ---------------------------------------------------------------------------

const textEncoder = new TextEncoder();

export function getByteLength(content: string): number {
  return textEncoder.encode(content).byteLength;
}

export async function calculateGzipSize(content: string): Promise<number> {
  const bytes = textEncoder.encode(content);
  if (bytes.byteLength === 0) return 0;

  const CS = (globalThis as unknown as {
    CompressionStream?: new (format: string) => TransformStream<Uint8Array, Uint8Array>;
  }).CompressionStream;

  if (typeof CS === 'function') {
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new CS('gzip'));
      const buffer = await new Response(stream).arrayBuffer();
      return buffer.byteLength;
    } catch {
      // Fallback below
    }
  }

  return Math.max(20, Math.round(bytes.byteLength * 0.34));
}

export function estimateBrotliFromGzip(rawSize: number, gzipSize: number): number {
  if (rawSize === 0) return 0;
  return Math.max(12, Math.round(Math.min(gzipSize * 0.85, rawSize * 0.28)));
}

// ---------------------------------------------------------------------------
// F051, F052, F053: Production Build Pipeline
// ---------------------------------------------------------------------------

export interface ChunkSplitNode {
  fileName: string;
  name: string;
  isEntry: boolean;
  isDynamicEntry: boolean;
  imports: string[];
  dynamicImports: string[];
  size: number;
  gzipSize: number;
  brotliSize: number;
  modules: string[];
}

export interface ExtendedTreemapNode extends TreemapNode {
  brotliSize?: number;
  children?: ExtendedTreemapNode[];
}

export interface ProductionBuildOptions {
  entryFile?: string;
  adapter?: BundlerAdapter;
  sourcemap?: boolean;
  mode?: string;
  minify?: boolean;
}

export interface ProductionBuildResult extends BuildResult {
  engine: 'rolldown-wasm' | 'rollup-browser';
  eliminatedModules: EliminatedModule[];
  dynamicChunks: ChunkSplitNode[];
  chunkGraph: ChunkSplitNode[];
  treemap: ExtendedTreemapNode;
}

function hashShort(str: string): string {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h).toString(36);
}

function normalizeVirtualPath(p: string): string {
  const clean = p.replace(/\\/g, '/').replace(/^\.\//, '');
  return clean.startsWith('/') ? clean : `/${clean}`;
}

function resolveRelativePath(fromFile: string, specifier: string): string {
  if (specifier.startsWith('/')) return normalizeVirtualPath(specifier);
  const fromNorm = normalizeVirtualPath(fromFile);
  const parts = fromNorm.slice(1).split('/').slice(0, -1);
  for (const seg of specifier.split('/')) {
    if (seg === '.' || seg === '') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return `/${parts.join('/')}`;
}

function stripSimpleTsTypes(code: string): string {
  return code
    .replace(/^\s*import\s+type\s+[\s\S]*?from\s+['"][^'"]+['"]\s*;?\s*$/gm, '')
    .replace(/^\s*export\s+(?:interface|type)\s+[A-Za-z0-9_$]+[\s\S]*?(?=\n(?:export|const|let|var|function|class|import|$))/gm, '')
    .replace(/(:\s*(?:string|number|boolean|void|any|unknown|never|Record<[^>]+>|Array<[^>]+>|[A-Z][A-Za-z0-9_<>[\]| &]*))(?=\s*[,)=;{])/g, '')
    .replace(/\bas\s+(?:const|string|number|boolean|any|unknown|[A-Z][A-Za-z0-9_<>[\]]*)/g, '');
}

function compileVueForBundle(
  filePath: string,
  content: string,
  allFiles: Record<string, string>,
  collectedCss: string[]
): string {
  const scopeId = `data-v-${hashShort(filePath)}`;
  const parsed = parse(content, { filename: filePath, sourceMap: false });
  const descriptor = parsed.descriptor;

  let scriptCode = 'const _sfc_main = {};\n';
  let bindings: Record<string, unknown> | undefined;

  if (descriptor.script || descriptor.scriptSetup) {
    const compiled = compileScript(descriptor, {
      id: scopeId,
      inlineTemplate: false,
    });
    let rawScript = compiled.content;
    const scriptLang = descriptor.scriptSetup?.lang ?? descriptor.script?.lang;
    if (scriptLang === 'tsx' || scriptLang === 'jsx') {
      rawScript = transformVueJsx(rawScript).code;
    }
    if (scriptLang === 'ts' || scriptLang === 'tsx') {
      rawScript = stripSimpleTsTypes(rawScript);
    }
    scriptCode = rawScript.replace(/\bexport\s+default\b/, 'const _sfc_main =');
    bindings = compiled.bindings as Record<string, unknown> | undefined;
  }

  let renderCode = '';
  if (descriptor.template) {
    const tpl = compileTemplate({
      id: scopeId,
      source: descriptor.template.content,
      filename: filePath,
      scoped: descriptor.styles.some((s) => s.scoped),
      compilerOptions: {
        hoistStatic: true,
        bindingMetadata: bindings as never,
      },
    });
    renderCode = tpl.code.replace(/\bexport\s+function\s+render\b/, 'function _sfc_render');
  }

  const cssModuleInjections: string[] = [];
  for (const style of descriptor.styles) {
    let styleSrc = style.content;
    if (style.lang === 'scss' || style.lang === 'sass') {
      styleSrc = compileScss(styleSrc, { files: allFiles, filename: filePath }).css;
    }
    const vbind = transformStyleVBind(styleSrc, scopeId);
    styleSrc = vbind.code;

    if (style.module) {
      const modName = typeof style.module === 'string' ? style.module : '$style';
      const mod = compileCssModule(styleSrc, filePath, modName);
      styleSrc = mod.code;
      cssModuleInjections.push(`_sfc_main.__cssModules = { ${JSON.stringify(modName)}: ${JSON.stringify(mod.classes)} };`);
    }

    const compiledStyle = compileStyle({
      source: styleSrc,
      filename: filePath,
      id: scopeId,
      scoped: Boolean(style.scoped),
    });
    if (compiledStyle.code.trim()) {
      collectedCss.push(`/* ${filePath} */\n${compiledStyle.code}`);
    }
  }

  const lines = [
    scriptCode,
    renderCode,
    renderCode ? '_sfc_main.render = _sfc_render;' : '',
    descriptor.styles.some((s) => s.scoped) ? `_sfc_main.__scopeId = ${JSON.stringify(scopeId)};` : '',
    ...cssModuleInjections,
    'export default _sfc_main;',
  ];
  return lines.filter(Boolean).join('\n');
}

/**
 * F051 / F052 / F053: Run a full production build in-browser via Rolldown WASM / Rollup Browser.
 */
export async function runProductionBuild(
  projectFiles: Record<string, string>,
  options: ProductionBuildOptions = {}
): Promise<ProductionBuildResult> {
  const startTime = Date.now();
  const adapter = options.adapter ?? createRolldownAdapter();
  const mode = options.mode ?? 'production';
  const warnings: string[] = [];
  const errors: string[] = [];

  // Normalize all project file paths
  const normalizedFiles: Record<string, string> = {};
  for (const [k, v] of Object.entries(projectFiles)) {
    normalizedFiles[normalizeVirtualPath(k)] = v;
  }

  // Parse optional vite.config.ts & .env files
  const viteConfigContent =
    normalizedFiles['/vite.config.ts'] ?? normalizedFiles['/vite.config.js'] ?? '';
  const viteConfig = viteConfigContent ? parseSimpleViteConfig(viteConfigContent) : null;
  const envResult = parseEnvFiles(normalizedFiles, mode);

  // Determine entry file
  const entryCandidates = [
    options.entryFile ? normalizeVirtualPath(options.entryFile) : null,
    '/src/main.ts',
    '/src/main.js',
    '/main.ts',
    '/main.js',
    '/src/index.ts',
    '/src/index.js',
    '/index.ts',
    '/index.js',
  ].filter((x): x is string => Boolean(x));

  const entryFile =
    entryCandidates.find((c) => c in normalizedFiles) ??
    Object.keys(normalizedFiles).find((f) => /\.(ts|tsx|js|jsx|vue)$/.test(f));

  if (!entryFile) {
    throw new Error('No valid entry file found in projectFiles');
  }

  const collectedCss: string[] = [];
  const compiledVirtualModules = new Map<string, string>();
  const sourceModuleSizes = new Map<string, number>();

  for (const [filePath, rawContent] of Object.entries(normalizedFiles)) {
    if (/\.(ts|tsx|js|jsx|vue|css|scss|sass)$/.test(filePath)) {
      sourceModuleSizes.set(filePath, getByteLength(rawContent));
    }

    if (filePath.endsWith('.vue')) {
      let code = compileVueForBundle(filePath, rawContent, normalizedFiles, collectedCss);
      code = injectImportMetaEnv(code, envResult.clientEnv);
      if (viteConfig) code = applyViteDefines(code, viteConfig.define);
      compiledVirtualModules.set(filePath, code);
    } else if (filePath.endsWith('.tsx') || filePath.endsWith('.jsx')) {
      let code = transformVueJsx(rawContent).code;
      if (filePath.endsWith('.tsx')) code = stripSimpleTsTypes(code);
      code = injectImportMetaEnv(code, envResult.clientEnv);
      if (viteConfig) code = applyViteDefines(code, viteConfig.define);
      compiledVirtualModules.set(filePath, code);
    } else if (filePath.endsWith('.ts') || filePath.endsWith('.js')) {
      let code = filePath.endsWith('.ts') ? stripSimpleTsTypes(rawContent) : rawContent;
      code = injectImportMetaEnv(code, envResult.clientEnv);
      if (viteConfig) code = applyViteDefines(code, viteConfig.define);
      compiledVirtualModules.set(filePath, code);
    } else if (filePath.endsWith('.scss') || filePath.endsWith('.sass')) {
      const scssRes = compileScss(rawContent, { files: normalizedFiles, filename: filePath });
      compiledVirtualModules.set(filePath, `/* css */\nexport default ${JSON.stringify(scssRes.css)};`);
    } else if (filePath.endsWith('.css')) {
      compiledVirtualModules.set(filePath, `/* css */\nexport default ${JSON.stringify(rawContent)};`);
    }
  }

  const resolveVirtualId = (source: string, importer: string | undefined): string | null => {
    // Handle query imports (?raw, ?url, ?inline) and .json
    if (source.includes('?') || source.endsWith('.json')) {
      const aliased = viteConfig ? applyViteAliases(source, viteConfig.alias) : source;
      const baseSpec = aliased.split('?')[0] ?? aliased;
      const queryPart = aliased.includes('?') ? aliased.slice(aliased.indexOf('?')) : '';
      const resolvedBase =
        baseSpec.startsWith('.') && importer
          ? resolveRelativePath(importer, baseSpec)
          : normalizeVirtualPath(baseSpec);
      const assetKey = `${resolvedBase}${queryPart}`;
      const asset = resolveAssetImport(assetKey, normalizedFiles);
      if (asset) {
        const virtualAssetId = `\0asset:${assetKey}`;
        compiledVirtualModules.set(virtualAssetId, asset.code);
        return virtualAssetId;
      }
    }

    const aliased = viteConfig ? applyViteAliases(source, viteConfig.alias) : source;

    // Bare specifier (external npm package like 'vue')
    if (!aliased.startsWith('.') && !aliased.startsWith('/')) {
      return null;
    }

    const candidateBase =
      aliased.startsWith('.') && importer
        ? resolveRelativePath(importer, aliased)
        : normalizeVirtualPath(aliased);

    const exts = ['', '.ts', '.tsx', '.js', '.jsx', '.vue', '.css', '.scss', '.json'];
    for (const ext of exts) {
      const candidate = `${candidateBase}${ext}`;
      if (compiledVirtualModules.has(candidate)) {
        return candidate;
      }
      if (candidate.endsWith('.json') && candidate in normalizedFiles) {
        const asset = resolveAssetImport(candidate, normalizedFiles);
        if (asset) {
          const virtualAssetId = `\0asset:${candidate}`;
          compiledVirtualModules.set(virtualAssetId, asset.code);
          return virtualAssetId;
        }
      }
    }

    // Index file lookup
    for (const ext of ['.ts', '.js', '.tsx', '.jsx']) {
      const idxCandidate = `${candidateBase}/index${ext}`;
      if (compiledVirtualModules.has(idxCandidate)) {
        return idxCandidate;
      }
    }

    return null;
  };

  const importedCssFiles = new Set<string>();

  const output = await adapter.bundle(
    {
      input: entryFile,
      external: (id) => !id.startsWith('.') && !id.startsWith('/') && !id.startsWith('\0'),
      plugins: [
        {
          name: 'prismvue-virtual-bundler',
          resolveId(source, importer) {
            return resolveVirtualId(source, importer);
          },
          load(id) {
            if ((id.endsWith('.css') || id.endsWith('.scss') || id.endsWith('.sass')) && !importedCssFiles.has(id)) {
              importedCssFiles.add(id);
              const raw = normalizedFiles[id] ?? '';
              const css =
                id.endsWith('.scss') || id.endsWith('.sass')
                  ? compileScss(raw, { files: normalizedFiles, filename: id }).css
                  : raw;
              if (css.trim()) collectedCss.push(`/* ${id} */\n${css}`);
              return 'export {};';
            }
            return compiledVirtualModules.get(id) ?? null;
          },
        },
      ],
      onwarn(warning) {
        warnings.push(warning.message);
      },
    },
    {
      format: 'es',
      sourcemap: options.sourcemap ?? false,
      entryFileNames: 'assets/[name].js',
      chunkFileNames: 'assets/[name]-[hash].js',
    }
  );

  const chunks: BuildResult['chunks'] = [];
  const chunkGraph: ChunkSplitNode[] = [];
  const includedModules = new Set<string>();
  const eliminatedModules: EliminatedModule[] = [];

  for (const item of output) {
    if (item.type === 'chunk') {
      const rawSize = getByteLength(item.code);
      const gzipSize = await calculateGzipSize(item.code);
      const brotliSize = estimateBrotliFromGzip(rawSize, gzipSize);

      const moduleEntries: Array<{ id: string; size: number }> = [];
      for (const [modId, modInfo] of Object.entries(item.modules)) {
        includedModules.add(modId);
        moduleEntries.push({
          id: modId,
          size: modInfo.renderedLength || 0,
        });

        // F052: Record unused exports eliminated by tree-shaking
        if (modInfo.removedExports && modInfo.removedExports.length > 0) {
          const avgSaved = Math.max(
            24,
            Math.round(
              Math.max(0, (modInfo.originalLength || 0) - (modInfo.renderedLength || 0)) /
                modInfo.removedExports.length
            )
          );
          for (const removedExport of modInfo.removedExports) {
            eliminatedModules.push({
              id: `${modId}#${removedExport}`,
              reason: 'unused-export',
              estimatedBytesSaved: avgSaved,
            });
          }
        }
      }

      chunks.push({
        name: item.fileName,
        type: 'js',
        size: rawSize,
        gzipSize,
        brotliSize,
        code: item.code,
        modules: moduleEntries,
      });

      chunkGraph.push({
        fileName: item.fileName,
        name: item.name,
        isEntry: item.isEntry,
        isDynamicEntry: item.isDynamicEntry,
        imports: [...item.imports],
        dynamicImports: [...item.dynamicImports],
        size: rawSize,
        gzipSize,
        brotliSize,
        modules: Object.keys(item.modules),
      });
    } else if (item.type === 'asset') {
      const codeStr = typeof item.source === 'string' ? item.source : new TextDecoder().decode(item.source);
      const rawSize = getByteLength(codeStr);
      const gzipSize = await calculateGzipSize(codeStr);
      const brotliSize = estimateBrotliFromGzip(rawSize, gzipSize);
      chunks.push({
        name: item.fileName,
        type: item.fileName.endsWith('.css') ? 'css' : 'asset',
        size: rawSize,
        gzipSize,
        brotliSize,
        code: codeStr,
        modules: [],
      });
    }
  }

  // Emit aggregated CSS chunk if any styles were extracted
  if (collectedCss.length > 0) {
    const cssCode = collectedCss.join('\n\n');
    const rawSize = getByteLength(cssCode);
    const gzipSize = await calculateGzipSize(cssCode);
    const brotliSize = estimateBrotliFromGzip(rawSize, gzipSize);
    chunks.push({
      name: 'assets/style.css',
      type: 'css',
      size: rawSize,
      gzipSize,
      brotliSize,
      code: cssCode,
      modules: Array.from(importedCssFiles).map((id) => ({
        id,
        size: sourceModuleSizes.get(id) ?? 0,
      })),
    });
  }

  // F052: Detect completely tree-shaken source files not present in any chunk
  for (const [modId, origBytes] of sourceModuleSizes.entries()) {
    if (
      !includedModules.has(modId) &&
      !importedCssFiles.has(modId) &&
      !modId.endsWith('vite.config.ts') &&
      !modId.endsWith('vite.config.js')
    ) {
      eliminatedModules.push({
        id: modId,
        reason: 'tree-shaken',
        estimatedBytesSaved: origBytes,
      });
    }
  }

  const totalSize = chunks.reduce((sum, c) => sum + c.size, 0);
  const totalGzipSize = chunks.reduce((sum, c) => sum + c.gzipSize, 0);
  const totalBrotliSize = chunks.reduce((sum, c) => sum + c.brotliSize, 0);

  const dynamicChunks = chunkGraph.filter((c) => c.isDynamicEntry);

  const baseResult: BuildResult = {
    chunks,
    totalSize,
    totalGzipSize,
    totalBrotliSize,
    buildTime: Date.now() - startTime,
    warnings,
    errors,
    eliminatedModules,
  };

  const treemap = buildBundleTreemap(baseResult);

  return {
    ...baseResult,
    engine: adapter.engine,
    eliminatedModules,
    dynamicChunks,
    chunkGraph,
    treemap,
  };
}

// ---------------------------------------------------------------------------
// F054: Interactive Bundle Treemap Generator
// ---------------------------------------------------------------------------

/**
 * F054: Build a hierarchical Treemap tree from a BuildResult with raw, gzip, and brotli sizes.
 */
export function buildBundleTreemap(buildResult: BuildResult): ExtendedTreemapNode {
  const chunkNodes: ExtendedTreemapNode[] = buildResult.chunks.map((chunk) => {
    const totalModBytes = chunk.modules.reduce((acc, m) => acc + m.size, 0) || chunk.size || 1;

    // Build nested directory tree inside each chunk
    const rootChildren: ExtendedTreemapNode[] = [];

    const insertPath = (
      segments: string[],
      fullPath: string,
      rawSize: number,
      gzipSize: number,
      brotliSize: number,
      targetList: ExtendedTreemapNode[]
    ) => {
      const [head, ...rest] = segments;
      if (!head) return;

      if (rest.length === 0) {
        targetList.push({
          name: head,
          path: fullPath,
          size: rawSize,
          gzipSize,
          brotliSize,
        });
        return;
      }

      let dirNode = targetList.find((n) => n.name === head && Array.isArray(n.children));
      if (!dirNode) {
        dirNode = {
          name: head,
          path: head,
          size: 0,
          gzipSize: 0,
          brotliSize: 0,
          children: [],
        };
        targetList.push(dirNode);
      }

      dirNode.size += rawSize;
      dirNode.gzipSize = (dirNode.gzipSize ?? 0) + gzipSize;
      dirNode.brotliSize = (dirNode.brotliSize ?? 0) + brotliSize;
      insertPath(rest, fullPath, rawSize, gzipSize, brotliSize, dirNode.children!);
    };

    for (const mod of chunk.modules) {
      const ratio = mod.size / totalModBytes;
      const modGzip = Math.round(chunk.gzipSize * ratio);
      const modBrotli = Math.round(chunk.brotliSize * ratio);
      const cleanId = mod.id.replace(/^\0[^:]+:/, '').replace(/^\//, '');
      const segments = cleanId.split('/').filter(Boolean);
      insertPath(segments.length > 0 ? segments : [cleanId || 'module'], mod.id, mod.size, modGzip, modBrotli, rootChildren);
    }

    return {
      name: chunk.name,
      path: chunk.name,
      size: chunk.size,
      gzipSize: chunk.gzipSize,
      brotliSize: chunk.brotliSize,
      ...(rootChildren.length > 0 ? { children: rootChildren } : {}),
    };
  });

  return {
    name: 'dist',
    path: '/',
    size: buildResult.totalSize,
    gzipSize: buildResult.totalGzipSize,
    brotliSize: buildResult.totalBrotliSize,
    children: chunkNodes,
  };
}

// ---------------------------------------------------------------------------
// F075: Production Build Exporter to dist.zip
// ---------------------------------------------------------------------------

export interface ExportDistZipOptions {
  title?: string;
  fileName?: string;
  extraFiles?: Record<string, string>;
}

export interface ExportDistZipResult {
  fileName: string;
  bytes: Uint8Array;
  blob?: Blob;
  entries: Array<{ path: string; size: number }>;
  totalSize: number;
}

// Standard CRC-32 lookup table for ZIP archive integrity
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = (CRC32_TABLE[(crc ^ (data[i] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildStoreZip(files: Array<{ path: string; data: Uint8Array }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = textEncoder.encode(file.path);
    const dataBytes = file.data;
    const checksum = crc32(dataBytes);

    // Local File Header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0, true); // Flags
    lv.setUint16(8, 0, true); // Compression method: 0 (store)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0, true); // Mod date
    lv.setUint32(14, checksum, true); // CRC-32
    lv.setUint32(18, dataBytes.length, true); // Compressed size
    lv.setUint32(22, dataBytes.length, true); // Uncompressed size
    lv.setUint16(26, nameBytes.length, true); // File name length
    lv.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central Directory File Header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0, true); // Flags
    cv.setUint16(10, 0, true); // Compression method
    cv.setUint16(12, 0, true); // Mod time
    cv.setUint16(14, 0, true); // Mod date
    cv.setUint32(16, checksum, true); // CRC-32
    cv.setUint32(20, dataBytes.length, true); // Compressed size
    cv.setUint32(24, dataBytes.length, true); // Uncompressed size
    cv.setUint16(28, nameBytes.length, true); // File name length
    cv.setUint16(30, 0, true); // Extra length
    cv.setUint16(32, 0, true); // Comment length
    cv.setUint16(34, 0, true); // Disk number
    cv.setUint16(36, 0, true); // Internal attrs
    cv.setUint32(38, 0, true); // External attrs
    cv.setUint32(42, offset, true); // Local header offset
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralDirSize = centralParts.reduce((s, p) => s + p.length, 0);

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // EOCD signature
  ev.setUint16(4, 0, true); // Disk number
  ev.setUint16(6, 0, true); // Start disk
  ev.setUint16(8, files.length, true); // Entries on disk
  ev.setUint16(10, files.length, true); // Total entries
  ev.setUint32(12, centralDirSize, true); // Central dir size
  ev.setUint32(16, offset, true); // Central dir offset
  ev.setUint16(20, 0, true); // Comment length

  const totalLength = offset + centralDirSize + eocd.length;
  const archive = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  return archive;
}

/**
 * F075: Export a production BuildResult into a deployable `dist.zip` archive.
 */
export function exportProductionDistZip(
  buildResult: BuildResult,
  options: ExportDistZipOptions = {}
): ExportDistZipResult {
  const title = options.title ?? 'PrismVue App';
  const fileName = options.fileName ?? 'dist.zip';

  const cssTags = buildResult.chunks
    .filter((c) => c.type === 'css')
    .map((c) => `  <link rel="stylesheet" href="./${c.name.replace(/^\//, '')}">`)
    .join('\n');

  const jsEntry =
    buildResult.chunks.find((c) => c.type === 'js' && !c.name.includes('-')) ??
    buildResult.chunks.find((c) => c.type === 'js');

  const scriptTag = jsEntry
    ? `  <script type="module" src="./${jsEntry.name.replace(/^\//, '')}"></script>`
    : '';

  const indexHtml = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="UTF-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `  <title>${title}</title>`,
    cssTags,
    '</head>',
    '<body>',
    '  <div id="app"></div>',
    scriptTag,
    '</body>',
    '</html>',
  ]
    .filter(Boolean)
    .join('\n');

  const zipFiles: Array<{ path: string; data: Uint8Array }> = [
    { path: 'index.html', data: textEncoder.encode(indexHtml) },
  ];

  for (const chunk of buildResult.chunks) {
    const cleanPath = chunk.name.replace(/^\//, '');
    zipFiles.push({ path: cleanPath, data: textEncoder.encode(chunk.code) });
  }

  if (options.extraFiles) {
    for (const [extraPath, content] of Object.entries(options.extraFiles)) {
      zipFiles.push({
        path: extraPath.replace(/^\//, ''),
        data: textEncoder.encode(content),
      });
    }
  }

  const bytes = buildStoreZip(zipFiles);
  const blob =
    typeof Blob !== 'undefined'
      ? new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' })
      : undefined;

  return {
    fileName,
    bytes,
    blob,
    entries: zipFiles.map((f) => ({ path: f.path, size: f.data.byteLength })),
    totalSize: bytes.byteLength,
  };
}
