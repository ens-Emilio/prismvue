/**
 * Phase 3 — Dependency Manager, CDN Fallback, Module Cache, Import Maps & Vue Version Picker
 * (F060, F061, F062, F063, F064)
 * - F060: DependencyManager (searchNpmRegistry, addDependency, updateDependency, removeDependency, listDependencies)
 * - F061: CDN resolver with automatic fallback (esm.sh -> cdn.jsdelivr.net/npm -> unpkg.com)
 * - F062: Persistent compiled module cache (IndexedDB adapter + in-memory fallback)
 * - F063: Import Maps manager (parseImportMap, generateImportMap, updateImportMapEntry)
 * - F064: Vue Version Picker (3.4, 3.5, 3.6-vapor-alpha) with import map update & hot-swap
 */

// ---------------------------------------------------------------------------
// F061: CDN Resolver with Automatic Fallback
// ---------------------------------------------------------------------------

export type CdnProvider = 'esm.sh' | 'jsdelivr' | 'unpkg';

export const CDN_PROVIDERS: readonly CdnProvider[] = ['esm.sh', 'jsdelivr', 'unpkg'] as const;

export function resolveCdnModuleUrl(
  pkgName: string,
  version = 'latest',
  subpath = '',
  provider: CdnProvider = 'esm.sh'
): string {
  const cleanVersion = version.replace(/^[\^~]/, '').trim() || 'latest';
  const cleanSubpath = subpath ? `/${subpath.replace(/^\//, '')}` : '';
  const pkgSpec = cleanVersion === 'latest' ? pkgName : `${pkgName}@${cleanVersion}`;

  switch (provider) {
    case 'esm.sh':
      return `https://esm.sh/${pkgSpec}${cleanSubpath}`;
    case 'jsdelivr':
      return `https://cdn.jsdelivr.net/npm/${pkgSpec}${cleanSubpath}${cleanSubpath ? '' : '/+esm'}`;
    case 'unpkg':
      return `https://unpkg.com/${pkgSpec}${cleanSubpath}?module`;
  }
}

export interface CdnFetchAttempt {
  provider: CdnProvider;
  url: string;
  ok: boolean;
  status?: number;
  error?: string;
}

export interface CdnFetchResult {
  pkgName: string;
  version: string;
  provider: CdnProvider;
  url: string;
  code: string;
  attempts: CdnFetchAttempt[];
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
  json: () => Promise<unknown>;
}>;

export interface FetchModuleOptions {
  subpath?: string;
  providers?: readonly CdnProvider[];
  fetchFn?: FetchLike;
}

/**
 * F061: Fetch an ESM module with automatic CDN fallback: esm.sh -> cdn.jsdelivr.net/npm -> unpkg.com.
 */
export async function fetchModuleWithFallback(
  pkgName: string,
  version = 'latest',
  options: FetchModuleOptions = {}
): Promise<CdnFetchResult> {
  const providers = options.providers ?? CDN_PROVIDERS;
  const fetchFn: FetchLike = options.fetchFn ?? (globalThis.fetch.bind(globalThis) as FetchLike);
  const attempts: CdnFetchAttempt[] = [];

  for (const provider of providers) {
    const url = resolveCdnModuleUrl(pkgName, version, options.subpath ?? '', provider);
    try {
      const response = await fetchFn(url);
      if (response.ok) {
        const code = await response.text();
        attempts.push({ provider, url, ok: true, status: response.status });
        return {
          pkgName,
          version,
          provider,
          url,
          code,
          attempts,
        };
      }
      attempts.push({
        provider,
        url,
        ok: false,
        status: response.status,
        error: `HTTP ${response.status}`,
      });
    } catch (err) {
      attempts.push({
        provider,
        url,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const summary = attempts.map((a) => `${a.provider} (${a.error ?? 'failed'})`).join(', ');
  throw new Error(`Failed to fetch ${pkgName}@${version} from all CDNs: ${summary}`);
}

// ---------------------------------------------------------------------------
// F060: npm Dependency Manager
// ---------------------------------------------------------------------------

export interface DependencyEntry {
  name: string;
  version: string;
  dev?: boolean;
  cdnUrl: string;
  addedAt: number;
  updatedAt: number;
}

export interface NpmSearchPackage {
  name: string;
  version: string;
  description: string;
  keywords: string[];
  score: number;
}

export class DependencyManager {
  private readonly deps = new Map<string, DependencyEntry>();
  private readonly fetchFn: FetchLike;
  private readonly defaultProvider: CdnProvider;

  constructor(
    initialDependencies: Record<string, string> = {},
    options: { fetchFn?: FetchLike; defaultProvider?: CdnProvider } = {}
  ) {
    this.fetchFn = options.fetchFn ?? (globalThis.fetch.bind(globalThis) as FetchLike);
    this.defaultProvider = options.defaultProvider ?? 'esm.sh';

    const now = Date.now();
    for (const [name, version] of Object.entries(initialDependencies)) {
      this.deps.set(name, {
        name,
        version,
        cdnUrl: resolveCdnModuleUrl(name, version, '', this.defaultProvider),
        addedAt: now,
        updatedAt: now,
      });
    }
  }

  /**
   * Search npm registry packages using the official npm search endpoint.
   */
  async searchNpmRegistry(query: string, limit = 10): Promise<NpmSearchPackage[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(trimmed)}&size=${limit}`;
    const response = await this.fetchFn(url);
    if (!response.ok) {
      throw new Error(`npm registry search failed with HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      objects?: Array<{
        package?: {
          name?: string;
          version?: string;
          description?: string;
          keywords?: string[];
        };
        score?: { final?: number };
      }>;
    };

    return (data.objects ?? []).map((obj) => ({
      name: obj.package?.name ?? '',
      version: obj.package?.version ?? 'latest',
      description: obj.package?.description ?? '',
      keywords: obj.package?.keywords ?? [],
      score: obj.score?.final ?? 0,
    })).filter((p) => p.name !== '');
  }

  addDependency(
    name: string,
    version = 'latest',
    options: { dev?: boolean; provider?: CdnProvider } = {}
  ): DependencyEntry {
    const cleanName = name.trim();
    if (!cleanName) throw new Error('Dependency name cannot be empty');

    const now = Date.now();
    const provider = options.provider ?? this.defaultProvider;
    const entry: DependencyEntry = {
      name: cleanName,
      version: version.trim() || 'latest',
      dev: options.dev ?? false,
      cdnUrl: resolveCdnModuleUrl(cleanName, version, '', provider),
      addedAt: this.deps.get(cleanName)?.addedAt ?? now,
      updatedAt: now,
    };
    this.deps.set(cleanName, entry);
    return entry;
  }

  updateDependency(name: string, version: string): DependencyEntry {
    const existing = this.deps.get(name);
    if (!existing) {
      throw new Error(`Dependency "${name}" is not installed`);
    }
    const updated: DependencyEntry = {
      ...existing,
      version: version.trim() || 'latest',
      cdnUrl: resolveCdnModuleUrl(name, version, '', this.defaultProvider),
      updatedAt: Date.now(),
    };
    this.deps.set(name, updated);
    return updated;
  }

  removeDependency(name: string): boolean {
    return this.deps.delete(name);
  }

  listDependencies(): DependencyEntry[] {
    return Array.from(this.deps.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  toPackageJsonDependencies(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const dep of this.listDependencies()) {
      out[dep.name] = dep.version;
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// F062: Persistent Compiled Module Cache (IndexedDB + In-Memory Fallback)
// ---------------------------------------------------------------------------

export interface CachedModuleEntry {
  key: string;
  hash: string;
  code: string;
  map?: string;
  css?: string;
  timestamp: number;
  ttlMs?: number;
}

export interface ModuleCacheStats {
  backend: 'indexeddb' | 'memory';
  entries: number;
  hits: number;
  misses: number;
}

export class CompiledModuleCache {
  private readonly dbName: string;
  private readonly storeName: string;
  private readonly memory = new Map<string, CachedModuleEntry>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private hits = 0;
  private misses = 0;
  private backend: 'indexeddb' | 'memory' = 'memory';

  constructor(options: { dbName?: string; storeName?: string; forceMemory?: boolean } = {}) {
    this.dbName = options.dbName ?? 'prismvue-compiled-modules';
    this.storeName = options.storeName ?? 'modules';
    if (!options.forceMemory && typeof indexedDB !== 'undefined') {
      this.backend = 'indexeddb';
    }
  }

  private async getDb(): Promise<IDBDatabase | null> {
    if (this.backend !== 'indexeddb' || typeof indexedDB === 'undefined') {
      return null;
    }
    if (!this.dbPromise) {
      this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
        try {
          const request = indexedDB.open(this.dbName, 1);
          request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(this.storeName)) {
              db.createObjectStore(this.storeName, { keyPath: 'key' });
            }
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => {
            this.backend = 'memory';
            resolve(null);
          };
        } catch {
          this.backend = 'memory';
          resolve(null);
        }
      });
    }
    return this.dbPromise;
  }

  private isExpired(entry: CachedModuleEntry): boolean {
    if (!entry.ttlMs) return false;
    return Date.now() - entry.timestamp > entry.ttlMs;
  }

  async get(key: string, expectedHash?: string): Promise<CachedModuleEntry | null> {
    let entry: CachedModuleEntry | undefined = this.memory.get(key);

    if (!entry) {
      const db = await this.getDb();
      if (db) {
        entry = await new Promise<CachedModuleEntry | undefined>((resolve) => {
          const tx = db.transaction(this.storeName, 'readonly');
          const store = tx.objectStore(this.storeName);
          const req = store.get(key);
          req.onsuccess = () => resolve(req.result as CachedModuleEntry | undefined);
          req.onerror = () => resolve(undefined);
        });
        if (entry) {
          this.memory.set(key, entry);
        }
      }
    }

    if (!entry || this.isExpired(entry) || (expectedHash && entry.hash !== expectedHash)) {
      this.misses++;
      if (entry && this.isExpired(entry)) {
        await this.delete(key);
      }
      return null;
    }

    this.hits++;
    return entry;
  }

  async set(key: string, entry: Omit<CachedModuleEntry, 'key' | 'timestamp'> & { timestamp?: number }): Promise<void> {
    const fullEntry: CachedModuleEntry = {
      ...entry,
      key,
      timestamp: entry.timestamp ?? Date.now(),
    };
    this.memory.set(key, fullEntry);

    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        const store = tx.objectStore(this.storeName);
        store.put(fullEntry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  }

  async has(key: string, expectedHash?: string): Promise<boolean> {
    const item = await this.get(key, expectedHash);
    return item !== null;
  }

  async delete(key: string): Promise<void> {
    this.memory.delete(key);
    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  }

  async clear(): Promise<void> {
    this.memory.clear();
    const db = await this.getDb();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  }

  stats(): ModuleCacheStats {
    return {
      backend: this.backend,
      entries: this.memory.size,
      hits: this.hits,
      misses: this.misses,
    };
  }
}

// ---------------------------------------------------------------------------
// F063: Import Maps Manager
// ---------------------------------------------------------------------------

export interface ImportMap {
  imports: Record<string, string>;
  scopes?: Record<string, Record<string, string>>;
}

/**
 * F063: Parse an Import Map from raw JSON or from an HTML document containing `<script type="importmap">`.
 */
export function parseImportMap(jsonOrHtml: string): ImportMap {
  const trimmed = jsonOrHtml.trim();
  let jsonText = trimmed;

  const scriptMatch = /<script\s+type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/i.exec(trimmed);
  if (scriptMatch && scriptMatch[1]) {
    jsonText = scriptMatch[1].trim();
  }

  const parsed = JSON.parse(jsonText) as Partial<ImportMap>;
  return {
    imports: { ...(parsed.imports ?? {}) },
    ...(parsed.scopes ? { scopes: { ...parsed.scopes } } : {}),
  };
}

/**
 * F063: Generate an Import Map from a dependency map using the CDN resolver.
 */
export function generateImportMap(
  dependencies: Record<string, string>,
  options: { provider?: CdnProvider; extraImports?: Record<string, string> } = {}
): ImportMap {
  const provider = options.provider ?? 'esm.sh';
  const imports: Record<string, string> = {};

  for (const [pkg, version] of Object.entries(dependencies)) {
    imports[pkg] = resolveCdnModuleUrl(pkg, version, '', provider);
    // Also add trailing-slash prefix for subpath imports
    imports[`${pkg}/`] = `${resolveCdnModuleUrl(pkg, version, '', provider).replace(/\/\+esm$|\?module$/, '')}/`;
  }

  if (options.extraImports) {
    Object.assign(imports, options.extraImports);
  }

  return { imports };
}

/**
 * F063: Immutably update or add a single entry in an Import Map.
 */
export function updateImportMapEntry(
  importMap: ImportMap,
  specifier: string,
  url: string
): ImportMap {
  return {
    ...importMap,
    imports: {
      ...importMap.imports,
      [specifier]: url,
    },
  };
}

export function serializeImportMapTag(importMap: ImportMap): string {
  return `<script type="importmap">\n${JSON.stringify(importMap, null, 2)}\n</script>`;
}

// ---------------------------------------------------------------------------
// F064: Vue Version Picker (3.4, 3.5, 3.6-vapor-alpha)
// ---------------------------------------------------------------------------

export type VueVersionId = '3.4' | '3.5' | '3.6-vapor-alpha';

export interface VueVersionDescriptor {
  id: VueVersionId;
  label: string;
  exactVersion: string;
  vaporMode: boolean;
  cdnUrl: string;
  serverRendererUrl: string;
  notes: string;
}

export const VUE_VERSIONS: Record<VueVersionId, VueVersionDescriptor> = {
  '3.4': {
    id: '3.4',
    label: 'Vue 3.4 (LTS)',
    exactVersion: '3.4.38',
    vaporMode: false,
    cdnUrl: 'https://esm.sh/vue@3.4.38/dist/vue.esm-browser.js',
    serverRendererUrl: 'https://esm.sh/@vue/server-renderer@3.4.38',
    notes: 'Stable Vue 3.4 with improved parser & reactivity.',
  },
  '3.5': {
    id: '3.5',
    label: 'Vue 3.5 (Current)',
    exactVersion: '3.5.13',
    vaporMode: false,
    cdnUrl: 'https://esm.sh/vue@3.5.13/dist/vue.esm-browser.js',
    serverRendererUrl: 'https://esm.sh/@vue/server-renderer@3.5.13',
    notes: 'Reactive Props Destructure, useTemplateRef, and memory optimizations.',
  },
  '3.6-vapor-alpha': {
    id: '3.6-vapor-alpha',
    label: 'Vue 3.6 Vapor (Alpha)',
    exactVersion: '3.6.0-alpha.1',
    vaporMode: true,
    cdnUrl: 'https://esm.sh/vue@3.6.0-alpha.1/dist/vue.esm-browser.js',
    serverRendererUrl: 'https://esm.sh/@vue/server-renderer@3.6.0-alpha.1',
    notes: 'Experimental Vapor Mode compilation without Virtual DOM overhead.',
  },
};

export interface SwitchVueVersionResult {
  version: VueVersionDescriptor;
  importMap: ImportMap;
  compilerOptions: {
    vapor: boolean;
    compatVersion: string;
  };
  hotSwapPayload: {
    type: 'vue-version-swap';
    targetVersion: VueVersionId;
    exactVersion: string;
    vaporMode: boolean;
    importMap: ImportMap;
    timestamp: number;
  };
}

/**
 * F064: Switch active Vue version (3.4, 3.5, 3.6-vapor-alpha), updating the import map and emitting a hot-swap payload.
 */
export function switchVueVersion(
  versionId: VueVersionId,
  currentImportMap: ImportMap = { imports: {} }
): SwitchVueVersionResult {
  const descriptor = VUE_VERSIONS[versionId];
  if (!descriptor) {
    throw new Error(`Unsupported Vue version: ${String(versionId)}`);
  }

  let updatedMap = updateImportMapEntry(currentImportMap, 'vue', descriptor.cdnUrl);
  updatedMap = updateImportMapEntry(
    updatedMap,
    '@vue/server-renderer',
    descriptor.serverRendererUrl
  );

  return {
    version: descriptor,
    importMap: updatedMap,
    compilerOptions: {
      vapor: descriptor.vaporMode,
      compatVersion: descriptor.exactVersion,
    },
    hotSwapPayload: {
      type: 'vue-version-swap',
      targetVersion: descriptor.id,
      exactVersion: descriptor.exactVersion,
      vaporMode: descriptor.vaporMode,
      importMap: updatedMap,
      timestamp: Date.now(),
    },
  };
}
