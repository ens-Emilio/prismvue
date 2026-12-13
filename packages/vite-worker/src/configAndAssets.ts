/**
 * Phase 3 — Config, Env, Assets, Workers & Auto-Imports (F067, F068, F069, F070, F074)
 * - F067: Simplified vite.config.ts parser (resolve.alias, define, plugins)
 * - F068: .env / .env.local loader injecting import.meta.env.VITE_*
 * - F069: JSON imports and query suffixes (?raw, ?url, ?inline)
 * - F070: User Web Workers support inside the playground
 * - F074: Simulated unplugin-auto-import & unplugin-vue-components
 */

// ---------------------------------------------------------------------------
// F067: Simplified vite.config.ts Parser
// ---------------------------------------------------------------------------

export interface ParsedVitePlugin {
  name: string;
  rawArgs: string;
}

export interface SimpleViteConfig {
  alias: Record<string, string>;
  define: Record<string, string>;
  plugins: ParsedVitePlugin[];
  base?: string;
  serverPort?: number;
}

function extractBalancedBlock(source: string, openIndex: number, openChar: string, closeChar: string): string | null {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  for (let i = openIndex; i < source.length; i++) {
    const ch = source[i];
    const prev = i > 0 ? source[i - 1] : '';
    if (ch === "'" && !inDouble && !inTemplate && prev !== '\\') inSingle = !inSingle;
    else if (ch === '"' && !inSingle && !inTemplate && prev !== '\\') inDouble = !inDouble;
    else if (ch === '`' && !inSingle && !inDouble && prev !== '\\') inTemplate = !inTemplate;
    else if (!inSingle && !inDouble && !inTemplate) {
      if (ch === openChar) depth++;
      else if (ch === closeChar) {
        depth--;
        if (depth === 0) return source.slice(openIndex + 1, i);
      }
    }
  }
  return null;
}

function unquote(val: string): string {
  const t = val.trim();
  if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"')) || (t.startsWith('`') && t.endsWith('`'))) {
    return t.slice(1, -1);
  }
  return t;
}

/**
 * F067: Parse a simplified vite.config.ts/js extracting resolve.alias, define, plugins, base, server.port.
 */
export function parseSimpleViteConfig(configSource: string): SimpleViteConfig {
  const alias: Record<string, string> = {};
  const define: Record<string, string> = {};
  const plugins: ParsedVitePlugin[] = [];

  // 1. Parse resolve.alias (object or array form)
  const aliasMatch = /\balias\s*:\s*([{[ ])/.exec(configSource);
  if (aliasMatch && aliasMatch.index !== undefined) {
    const startSearch = aliasMatch.index + aliasMatch[0].length - 1;
    const trimmedRest = configSource.slice(startSearch).trimStart();
    const offset = configSource.indexOf(trimmedRest[0] ?? '', startSearch);

    if (trimmedRest.startsWith('{') && offset !== -1) {
      const block = extractBalancedBlock(configSource, offset, '{', '}');
      if (block) {
        // Match `'@': '/src'` or `'@': path.resolve(__dirname, 'src')` or `'@': fileURLToPath(new URL('./src', import.meta.url))`
        const pairRegex = /(['"][^'"]+['"]|[a-zA-Z0-9_$@~-]+)\s*:\s*([^,\n}]+)/g;
        let m: RegExpExecArray | null;
        while ((m = pairRegex.exec(block)) !== null) {
          const key = unquote(m[1] ?? '');
          const rawVal = (m[2] ?? '').trim();
          const urlMatch = /new\s+URL\(\s*['"]([^'"]+)['"]/.exec(rawVal);
          const pathResolveMatch = /resolve\([^,]+,\s*['"]([^'"]+)['"]\s*\)/.exec(rawVal);
          if (urlMatch && urlMatch[1]) {
            alias[key] = urlMatch[1].replace(/^\.\//, '/');
          } else if (pathResolveMatch && pathResolveMatch[1]) {
            const p = pathResolveMatch[1];
            alias[key] = p.startsWith('/') ? p : `/${p}`;
          } else {
            alias[key] = unquote(rawVal);
          }
        }
      }
    } else if (trimmedRest.startsWith('[') && offset !== -1) {
      const block = extractBalancedBlock(configSource, offset, '[', ']');
      if (block) {
        const entryRegex = /\{[^}]*find\s*:\s*(['"][^'"]+['"])[^}]*replacement\s*:\s*(['"][^'"]+['"])[^}]*\}/g;
        let m: RegExpExecArray | null;
        while ((m = entryRegex.exec(block)) !== null) {
          alias[unquote(m[1] ?? '')] = unquote(m[2] ?? '');
        }
      }
    }
  }

  // 2. Parse define: { ... }
  const defineMatch = /\bdefine\s*:\s*\{/.exec(configSource);
  if (defineMatch && defineMatch.index !== undefined) {
    const braceIdx = configSource.indexOf('{', defineMatch.index);
    const block = braceIdx !== -1 ? extractBalancedBlock(configSource, braceIdx, '{', '}') : null;
    if (block) {
      const lines = block.split(/,(?=\s*(?:['"[a-zA-Z_$]|$))/);
      for (const entry of lines) {
        const colonIdx = entry.indexOf(':');
        if (colonIdx === -1) continue;
        const rawKey = entry.slice(0, colonIdx).trim();
        const rawVal = entry.slice(colonIdx + 1).trim();
        if (rawKey && rawVal) {
          define[unquote(rawKey)] = unquote(rawVal);
        }
      }
    }
  }

  // 3. Parse plugins: [ ... ]
  const pluginsMatch = /\bplugins\s*:\s*\[/.exec(configSource);
  if (pluginsMatch && pluginsMatch.index !== undefined) {
    const bracketIdx = configSource.indexOf('[', pluginsMatch.index);
    const block = bracketIdx !== -1 ? extractBalancedBlock(configSource, bracketIdx, '[', ']') : null;
    if (block) {
      let i = 0;
      while (i < block.length) {
        const callMatch = /([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(/.exec(block.slice(i));
        if (!callMatch || callMatch.index === undefined) break;
        const name = callMatch[1] ?? '';
        const parenStart = i + callMatch.index + callMatch[0].length - 1;
        const args = extractBalancedBlock(block, parenStart, '(', ')');
        if (args !== null) {
          plugins.push({ name, rawArgs: args.trim() });
          i = parenStart + args.length + 2;
        } else {
          i = parenStart + 1;
        }
      }
    }
  }

  // 4. Optional base & server.port
  const baseMatch = /\bbase\s*:\s*(['"][^'"]+['"])/.exec(configSource);
  const portMatch = /\bport\s*:\s*(\d+)/.exec(configSource);

  return {
    alias,
    define,
    plugins,
    base: baseMatch && baseMatch[1] ? unquote(baseMatch[1]) : undefined,
    serverPort: portMatch && portMatch[1] ? Number(portMatch[1]) : undefined,
  };
}

export function applyViteAliases(specifier: string, aliases: Record<string, string>): string {
  const sortedKeys = Object.keys(aliases).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    const target = aliases[key];
    if (!target) continue;
    if (specifier === key) return target;
    if (specifier.startsWith(`${key}/`)) {
      return `${target.replace(/\/$/, '')}/${specifier.slice(key.length + 1)}`;
    }
  }
  return specifier;
}

export function applyViteDefines(code: string, defines: Record<string, string>): string {
  let result = code;
  const sortedKeys = Object.keys(defines).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    const replacement = defines[key];
    if (replacement === undefined) continue;
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result.replace(new RegExp(`\\b${escaped}\\b`, 'g'), replacement);
  }
  return result;
}

// ---------------------------------------------------------------------------
// F068: .env / .env.local Loader & import.meta.env Injection
// ---------------------------------------------------------------------------

export interface ParsedEnvResult {
  /** All parsed variables */
  all: Record<string, string>;
  /** Client-exposed VITE_* variables plus standard Vite meta env keys */
  clientEnv: Record<string, string | boolean>;
  /** Ordered list of .env files that were loaded */
  loadedFiles: string[];
}

function parseSingleEnvFile(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim().replace(/^export\s+/, '');
    let val = line.slice(eqIdx + 1).trim();

    // Strip inline comments for unquoted values
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    } else {
      const hashIdx = val.indexOf(' #');
      if (hashIdx !== -1) {
        val = val.slice(0, hashIdx).trim();
      }
    }

    if (key) {
      result[key] = val;
    }
  }
  return result;
}

/**
 * F068: Parse .env, .env.local, .env.<mode>, .env.<mode>.local in Vite precedence order.
 */
export function parseEnvFiles(
  projectFiles: Record<string, string>,
  mode = 'development',
  prefix = 'VITE_'
): ParsedEnvResult {
  const orderedCandidates = [
    '.env',
    '.env.local',
    `.env.${mode}`,
    `.env.${mode}.local`,
  ];

  const all: Record<string, string> = {};
  const loadedFiles: string[] = [];

  for (const candidate of orderedCandidates) {
    const matchKey =
      candidate in projectFiles
        ? candidate
        : `/${candidate}` in projectFiles
          ? `/${candidate}`
          : null;
    if (matchKey) {
      const parsed = parseSingleEnvFile(projectFiles[matchKey] ?? '');
      Object.assign(all, parsed);
      loadedFiles.push(matchKey);
    }
  }

  const clientEnv: Record<string, string | boolean> = {
    MODE: mode,
    BASE_URL: '/',
    DEV: mode !== 'production',
    PROD: mode === 'production',
    SSR: false,
  };

  for (const [k, v] of Object.entries(all)) {
    if (k.startsWith(prefix)) {
      clientEnv[k] = v;
    }
  }

  return { all, clientEnv, loadedFiles };
}

/**
 * F068: Inject `import.meta.env.VITE_*` and `import.meta.env` values into source code.
 */
export function injectImportMetaEnv(
  code: string,
  env: Record<string, string | boolean>
): string {
  // Replace specific property accesses: import.meta.env.KEY
  let output = code.replace(
    /\bimport\.meta\.env\.([A-Za-z_][A-Za-z0-9_]*)\b/g,
    (_match, key: string) => {
      if (key in env) {
        return JSON.stringify(env[key]);
      }
      return 'undefined';
    }
  );

  // Replace bare `import.meta.env` object references (not followed by a dot)
  output = output.replace(/\bimport\.meta\.env\b(?!\.)/g, () => JSON.stringify(env));
  return output;
}

// ---------------------------------------------------------------------------
// F069: JSON Imports & Query Suffixes (?raw, ?url, ?inline)
// ---------------------------------------------------------------------------

export interface ResolvedAssetImport {
  specifier: string;
  filePath: string;
  query: 'json' | 'raw' | 'url' | 'inline' | 'none';
  mimeType: string;
  code: string;
}

const MIME_TYPES: Record<string, string> = {
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.css': 'text/css',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.ts': 'text/typescript',
  '.wasm': 'application/wasm',
};

function getMimeType(filePath: string): string {
  const dotIdx = filePath.lastIndexOf('.');
  if (dotIdx === -1) return 'application/octet-stream';
  const ext = filePath.slice(dotIdx).toLowerCase();
  return MIME_TYPES[ext] ?? 'application/octet-stream';
}

function toBase64(input: string): string {
  if (typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(input);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i] ?? 0);
    }
    return btoa(binary);
  }
  return Buffer.from(input, 'utf-8').toString('base64');
}

function findProjectFile(path: string, projectFiles: Record<string, string>): string | null {
  const normalized = path.replace(/^\.\//, '');
  const candidates = [path, normalized, `/${normalized}`, `src/${normalized}`, `/src/${normalized}`];
  for (const c of candidates) {
    if (c in projectFiles) return c;
  }
  return null;
}

/**
 * F069: Resolve JSON imports and Vite query suffixes (?raw, ?url, ?inline).
 */
export function resolveAssetImport(
  specifier: string,
  projectFiles: Record<string, string>
): ResolvedAssetImport | null {
  const qIdx = specifier.indexOf('?');
  const rawPath = qIdx === -1 ? specifier : specifier.slice(0, qIdx);
  const queryStr = qIdx === -1 ? '' : specifier.slice(qIdx + 1);
  const queryParams = new Set(queryStr.split('&').filter(Boolean));

  const resolvedPath = findProjectFile(rawPath, projectFiles);
  if (!resolvedPath) return null;

  const content = projectFiles[resolvedPath] ?? '';
  const mimeType = getMimeType(resolvedPath);

  if (queryParams.has('raw')) {
    return {
      specifier,
      filePath: resolvedPath,
      query: 'raw',
      mimeType,
      code: `export default ${JSON.stringify(content)};`,
    };
  }

  if (queryParams.has('inline')) {
    const dataUrl = `data:${mimeType};base64,${toBase64(content)}`;
    return {
      specifier,
      filePath: resolvedPath,
      query: 'inline',
      mimeType,
      code: `export default ${JSON.stringify(dataUrl)};`,
    };
  }

  if (queryParams.has('url')) {
    const dataUrl = `data:${mimeType};base64,${toBase64(content)}`;
    return {
      specifier,
      filePath: resolvedPath,
      query: 'url',
      mimeType,
      code: `export default ${JSON.stringify(dataUrl)};`,
    };
  }

  if (resolvedPath.endsWith('.json')) {
    const parsed: unknown = JSON.parse(content);
    const namedExports: string[] = [];
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k)) {
          namedExports.push(`export const ${k} = ${JSON.stringify(v)};`);
        }
      }
    }
    const defaultExport = `export default ${JSON.stringify(parsed, null, 2)};`;
    return {
      specifier,
      filePath: resolvedPath,
      query: 'json',
      mimeType,
      code: [...namedExports, defaultExport].join('\n'),
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// F070: User Web Workers Support Inside Playground
// ---------------------------------------------------------------------------

export interface UserWorkerBlobResult {
  url: string;
  code: string;
  type: 'module' | 'classic';
  cleanup: () => void;
}

/**
 * F070: Create a Blob/data URL for a user-authored Web Worker inside the playground.
 */
export function createUserWorkerBlobUrl(
  workerCode: string,
  options: { type?: 'module' | 'classic'; projectFiles?: Record<string, string> } = {}
): UserWorkerBlobResult {
  const type = options.type ?? 'module';
  const projectFiles = options.projectFiles ?? {};

  // Inline simple relative imports inside the worker script if present in projectFiles
  let bundledCode = workerCode.replace(
    /import\s+([^'"]+)\s+from\s+['"](\.[^'"]+)['"]\s*;?/g,
    (fullMatch, _specifiers: string, relPath: string) => {
      const target = findProjectFile(relPath, projectFiles)
        ?? findProjectFile(`${relPath}.ts`, projectFiles)
        ?? findProjectFile(`${relPath}.js`, projectFiles);
      if (!target) return fullMatch;
      return `// Inlined from ${target}\n${projectFiles[target] ?? ''}\n`;
    }
  );

  // Strip basic TypeScript type annotations for worker execution
  bundledCode = bundledCode.replace(/:\s*(?:string|number|boolean|any|unknown|void|MessageEvent(?:<[^>]+>)?)(?=[,)=;])/g, '');

  let url: string;
  let isBlobUrl = false;

  if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const blob = new Blob([bundledCode], { type: 'application/javascript' });
    url = URL.createObjectURL(blob);
    isBlobUrl = true;
  } else {
    url = `data:application/javascript;base64,${toBase64(bundledCode)}`;
  }

  return {
    url,
    code: bundledCode,
    type,
    cleanup: () => {
      if (isBlobUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
    },
  };
}

/**
 * F070: Transform `new Worker(new URL('./worker.ts', import.meta.url), ...)` and `?worker` imports
 * into sandbox-safe Blob URL Worker constructors.
 */
export function transformWorkerConstructor(
  code: string,
  projectFiles: Record<string, string>
): { code: string; transformedWorkers: string[] } {
  const transformedWorkers: string[] = [];

  // 1. Transform `import MyWorker from './my.worker.ts?worker'`
  let output = code.replace(
    /import\s+([A-Za-z_$][A-Za-z0-9_$]*)\s+from\s+['"]([^'"]+\?worker)['"]\s*;?/g,
    (match, varName: string, spec: string) => {
      const cleanPath = spec.replace(/\?worker$/, '');
      const resolved = findProjectFile(cleanPath, projectFiles);
      if (!resolved) return match;
      const workerSource = projectFiles[resolved] ?? '';
      transformedWorkers.push(resolved);
      return `class ${varName} { constructor(opts) { const __b = new Blob([${JSON.stringify(workerSource)}], { type: 'application/javascript' }); return new Worker(URL.createObjectURL(__b), { type: 'module', ...opts }); } }`;
    }
  );

  // 2. Transform `new Worker(new URL('./worker.ts', import.meta.url), opts)`
  output = output.replace(
    /new\s+Worker\(\s*new\s+URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url\s*\)\s*(?:,\s*([^)]+))?\)/g,
    (match, relPath: string, opts?: string) => {
      const resolved = findProjectFile(relPath, projectFiles);
      if (!resolved) return match;
      const workerSource = projectFiles[resolved] ?? '';
      transformedWorkers.push(resolved);
      const optsExpr = opts ? opts.trim() : "{ type: 'module' }";
      return `new Worker(URL.createObjectURL(new Blob([${JSON.stringify(workerSource)}], { type: 'application/javascript' })), ${optsExpr})`;
    }
  );

  return { code: output, transformedWorkers };
}

// ---------------------------------------------------------------------------
// F074: Simulated unplugin-auto-import & unplugin-vue-components
// ---------------------------------------------------------------------------

export const VUE_AUTO_IMPORT_APIS: readonly string[] = [
  'ref',
  'shallowRef',
  'triggerRef',
  'customRef',
  'reactive',
  'shallowReactive',
  'readonly',
  'shallowReadonly',
  'computed',
  'watch',
  'watchEffect',
  'watchPostEffect',
  'watchSyncEffect',
  'onMounted',
  'onUpdated',
  'onUnmounted',
  'onBeforeMount',
  'onBeforeUpdate',
  'onBeforeUnmount',
  'onErrorCaptured',
  'onActivated',
  'onDeactivated',
  'provide',
  'inject',
  'nextTick',
  'toRef',
  'toRefs',
  'toValue',
  'unref',
  'isRef',
  'isReactive',
  'isReadonly',
  'isProxy',
  'markRaw',
  'toRaw',
  'defineComponent',
  'defineAsyncComponent',
  'h',
  'useSlots',
  'useAttrs',
  'useTemplateRef',
];

export interface AutoImportOptions {
  vueApis?: readonly string[];
  componentsDir?: string;
}

export interface AutoImportResult {
  code: string;
  addedVueImports: string[];
  addedComponentImports: Array<{ name: string; path: string }>;
}

function kebabToPascal(str: string): string {
  return str
    .split('-')
    .filter(Boolean)
    .map((part) => (part[0]?.toUpperCase() ?? '') + part.slice(1))
    .join('');
}

function collectExistingImports(code: string): Set<string> {
  const imported = new Set<string>();
  const importRegex = /import\s+(?:type\s+)?([\s\S]*?)\s+from\s+['"][^'"]+['"]/g;
  let m: RegExpExecArray | null;
  while ((m = importRegex.exec(code)) !== null) {
    const clause = m[1] ?? '';
    const cleaned = clause.replace(/[{}]/g, ' ').replace(/\bas\s+[A-Za-z0-9_$]+/g, (s) => s.replace(/^as\s+/, ' '));
    for (const token of cleaned.split(/[\s,]+/)) {
      if (token.trim()) imported.add(token.trim());
    }
  }
  return imported;
}

/**
 * F074: Apply simulated `unplugin-auto-import` (Vue APIs) and `unplugin-vue-components` (`src/components/*.vue`).
 */
export function applyAutoImports(
  code: string,
  projectFiles: Record<string, string> = {},
  options: AutoImportOptions = {}
): AutoImportResult {
  const vueApis = options.vueApis ?? VUE_AUTO_IMPORT_APIS;
  const componentsDir = (options.componentsDir ?? 'src/components').replace(/^\/|\/$/g, '');

  const existingImports = collectExistingImports(code);
  const addedVueImports: string[] = [];
  const addedComponentImports: Array<{ name: string; path: string }> = [];

  // Determine script body vs full SFC
  const scriptSetupMatch = /(<script\b[^>]*>)([\s\S]*?)(<\/script>)/.exec(code);
  const scriptContent = scriptSetupMatch ? (scriptSetupMatch[2] ?? '') : code;

  // 1. Detect Vue Composition APIs used in script without explicit import
  for (const api of vueApis) {
    if (existingImports.has(api)) continue;
    // Match `api(` not preceded by `.` or `function ` or `const `
    const usageRegex = new RegExp(`(?<![.\\w$])\\b${api}\\s*(?:<[^>]+>)?\\s*\\(`);
    if (usageRegex.test(scriptContent)) {
      addedVueImports.push(api);
    }
  }

  // 2. Discover components in `src/components/**/*.vue`
  const availableComponents = new Map<string, string>();
  for (const filePath of Object.keys(projectFiles)) {
    const clean = filePath.replace(/^\//, '');
    if (clean.startsWith(`${componentsDir}/`) && clean.endsWith('.vue')) {
      const baseName = clean.slice(clean.lastIndexOf('/') + 1, -4);
      if (baseName) {
        availableComponents.set(baseName, filePath);
      }
    }
  }

  // Detect template tags (<MyButton /> or <my-button />)
  const templateMatch = /<template\b[^>]*>([\s\S]*?)<\/template>/.exec(code);
  const templateContent = templateMatch ? (templateMatch[1] ?? '') : '';

  if (templateContent && availableComponents.size > 0) {
    const tagRegex = /<([A-Za-z][A-Za-z0-9-]*)\b/g;
    let tagMatch: RegExpExecArray | null;
    const seenComps = new Set<string>();
    while ((tagMatch = tagRegex.exec(templateContent)) !== null) {
      const rawTag = tagMatch[1] ?? '';
      const pascalTag = rawTag.includes('-') ? kebabToPascal(rawTag) : rawTag;
      if (
        availableComponents.has(pascalTag) &&
        !existingImports.has(pascalTag) &&
        !seenComps.has(pascalTag)
      ) {
        seenComps.add(pascalTag);
        addedComponentImports.push({
          name: pascalTag,
          path: availableComponents.get(pascalTag)!,
        });
      }
    }
  }

  const injectedLines: string[] = [];
  if (addedVueImports.length > 0) {
    injectedLines.push(`import { ${addedVueImports.join(', ')} } from 'vue';`);
  }
  for (const comp of addedComponentImports) {
    const importPath = comp.path.startsWith('/') ? comp.path : `/${comp.path}`;
    injectedLines.push(`import ${comp.name} from '${importPath}';`);
  }

  if (injectedLines.length === 0) {
    return { code, addedVueImports, addedComponentImports };
  }

  const injectionBlock = `${injectedLines.join('\n')}\n`;

  if (scriptSetupMatch && scriptSetupMatch.index !== undefined) {
    const openTag = scriptSetupMatch[1] ?? '<script setup>';
    const body = scriptSetupMatch[2] ?? '';
    const closeTag = scriptSetupMatch[3] ?? '</script>';
    const updated =
      code.slice(0, scriptSetupMatch.index) +
      `${openTag}\n${injectionBlock}${body}${closeTag}` +
      code.slice(scriptSetupMatch.index + scriptSetupMatch[0].length);
    return { code: updated, addedVueImports, addedComponentImports };
  }

  return {
    code: `${injectionBlock}${code}`,
    addedVueImports,
    addedComponentImports,
  };
}
