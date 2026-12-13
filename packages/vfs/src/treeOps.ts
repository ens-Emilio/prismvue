import {
  cloneFileMap,
  getFileExtension,
  isParentPath,
  normalizePath,
  pathToDir,
  pathToName,
  type VirtualFile,
} from './types';

// ============================================================================
// F038: Relative path, absolute path & import statement generator
// ============================================================================

function dirSegments(filePath: string): string[] {
  const dir = pathToDir(filePath);
  if (dir === '/' || dir === '') return [];
  return normalizePath(dir).split('/').filter(Boolean);
}

/**
 * F038: Computes a POSIX relative import path from `fromFilePath` to `toFilePath`.
 * Always starts with `./` or `../`.
 */
export function getRelativePath(fromFilePath: string, toFilePath: string): string {
  const fromParts = dirSegments(fromFilePath);
  const toNormalized = normalizePath(toFilePath);
  const toParts = toNormalized.split('/').filter(Boolean);

  let common = 0;
  while (
    common < fromParts.length &&
    common < toParts.length - 1 &&
    fromParts[common] === toParts[common]
  ) {
    common++;
  }

  const ups = fromParts.length - common;
  const remaining = toParts.slice(common);

  if (ups === 0) {
    return `./${remaining.join('/')}`;
  }
  return `${'../'.repeat(ups)}${remaining.join('/')}`;
}

/**
 * F038: Formats an absolute or aliased path (e.g. `/src/utils.ts` or `@/utils.ts`).
 */
export function getAbsolutePath(path: string, aliasPrefix?: string): string {
  const normalized = normalizePath(path);
  if (aliasPrefix) {
    const cleanAlias = aliasPrefix.replace(/\/+$/, '');
    const withoutSrc = normalized.startsWith('src/') ? normalized.slice(4) : normalized;
    return `${cleanAlias}/${withoutSrc}`;
  }
  return `/${normalized}`;
}

function toIdentifier(filePath: string, pascalCase: boolean): string {
  const name = pathToName(filePath);
  const base = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name;
  const words = base
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));

  if (words.length === 0) return 'moduleImport';
  const joined = words.join('');
  if (pascalCase) return joined;
  return joined.charAt(0).toLowerCase() + joined.slice(1);
}

export interface FormatImportOptions {
  style?: 'default' | 'named' | 'namespace' | 'side-effect';
  identifier?: string;
  namedImports?: string[];
  stripExtension?: boolean;
  aliasPrefix?: string;
}

/**
 * F038: Generates an ES import statement from `fromFilePath` to `toFilePath`.
 */
export function formatImportStatement(
  fromFilePath: string,
  toFilePath: string,
  options?: FormatImportOptions
): string {
  const ext = getFileExtension(toFilePath);
  const style = options?.style ?? (ext === 'css' || ext === 'scss' ? 'side-effect' : 'default');
  const shouldStrip =
    options?.stripExtension ?? ['ts', 'tsx', 'js', 'jsx', 'mts', 'mjs'].includes(ext);

  let specifier = options?.aliasPrefix
    ? getAbsolutePath(toFilePath, options.aliasPrefix)
    : getRelativePath(fromFilePath, toFilePath);

  if (shouldStrip && ext) {
    specifier = specifier.slice(0, -(ext.length + 1));
  }

  if (style === 'side-effect') {
    return `import '${specifier}';`;
  }

  if (style === 'namespace') {
    const id = options?.identifier || toIdentifier(toFilePath, false);
    return `import * as ${id} from '${specifier}';`;
  }

  if (style === 'named') {
    const names =
      options?.namedImports && options.namedImports.length > 0
        ? options.namedImports
        : [options?.identifier || toIdentifier(toFilePath, false)];
    return `import { ${names.join(', ')} } from '${specifier}';`;
  }

  const id = options?.identifier || toIdentifier(toFilePath, ext === 'vue');
  return `import ${id} from '${specifier}';`;
}

// ============================================================================
// F036: Move/Rename with automatic relative import rewriting
// ============================================================================

const CODE_EXTENSIONS = new Set(['vue', 'ts', 'tsx', 'js', 'jsx', 'mts', 'mjs', 'cts', 'cjs']);
const RESOLVE_CANDIDATE_EXTS = ['', '.ts', '.tsx', '.js', '.jsx', '.vue', '.mts', '.mjs'];

function resolveRelativePath(fromFile: string, specifier: string): string {
  const baseDir = dirSegments(fromFile);
  const specParts = specifier.split('/');
  const stack = [...baseDir];

  for (const part of specParts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

function findMatchingTarget(
  resolvedNoExt: string,
  allFilePaths: Set<string>
): { matchedPath: string; hadExtension: boolean; wasIndex: boolean } | null {
  if (allFilePaths.has(resolvedNoExt)) {
    const ext = getFileExtension(resolvedNoExt);
    return { matchedPath: resolvedNoExt, hadExtension: ext.length > 0, wasIndex: false };
  }

  for (const ext of RESOLVE_CANDIDATE_EXTS) {
    if (!ext) continue;
    const candidate = `${resolvedNoExt}${ext}`;
    if (allFilePaths.has(candidate)) {
      return { matchedPath: candidate, hadExtension: false, wasIndex: false };
    }
  }

  for (const ext of ['.ts', '.tsx', '.js', '.jsx', '.vue']) {
    const indexCandidate = `${resolvedNoExt}/index${ext}`;
    if (allFilePaths.has(indexCandidate)) {
      return { matchedPath: indexCandidate, hadExtension: false, wasIndex: true };
    }
  }

  return null;
}

function formatRewrittenSpecifier(
  fromFileNewPath: string,
  targetNewPath: string,
  hadExtension: boolean,
  wasIndex: boolean
): string {
  let rel = getRelativePath(fromFileNewPath, targetNewPath);
  if (wasIndex) {
    rel = rel.replace(/\/index\.[^/.]+$/, '');
    return rel || '.';
  }
  if (!hadExtension) {
    const ext = getFileExtension(targetNewPath);
    if (ext && ['ts', 'tsx', 'js', 'jsx', 'mts', 'mjs'].includes(ext)) {
      rel = rel.slice(0, -(ext.length + 1));
    }
  }
  return rel;
}

const IMPORT_SPECIFIER_REGEX =
  /((?:import|export)\s+(?:[^'"]*?\s+from\s+)?|import\s*\(\s*|require\s*\(\s*)(['"])(\.\.?\/[^'"]+)\2/g;

export interface ImportRewriteResult {
  files: Map<string, VirtualFile>;
  movedPaths: Array<{ from: string; to: string }>;
  updatedImporters: string[];
  rewritesCount: number;
}

/**
 * F036: Moves or renames a file or directory and rewrites relative imports
 * across all `.vue`/`.ts`/`.js` files in the workspace.
 */
export function moveWithImportRewrite(
  files: Map<string, VirtualFile>,
  oldPath: string,
  newPath: string
): ImportRewriteResult {
  const normalizedOld = normalizePath(oldPath);
  const normalizedNew = normalizePath(newPath);

  if (!normalizedOld || !normalizedNew || normalizedOld === normalizedNew) {
    return {
      files: cloneFileMap(files),
      movedPaths: [],
      updatedImporters: [],
      rewritesCount: 0,
    };
  }

  const oldPathSet = new Set<string>();
  for (const [p, f] of files.entries()) {
    if (!f.isDirectory) oldPathSet.add(normalizePath(p));
  }

  const moveMap = new Map<string, string>();
  const movedPaths: Array<{ from: string; to: string }> = [];
  const nextFiles = new Map<string, VirtualFile>();
  const now = Date.now();

  for (const [rawPath, file] of files.entries()) {
    const p = normalizePath(rawPath);
    if (p === normalizedOld) {
      moveMap.set(p, normalizedNew);
      movedPaths.push({ from: p, to: normalizedNew });
      nextFiles.set(normalizedNew, { ...file, path: normalizedNew, modifiedAt: now });
    } else if (isParentPath(normalizedOld, p)) {
      const suffix = p.slice(normalizedOld.length);
      const mapped = `${normalizedNew}${suffix}`;
      moveMap.set(p, mapped);
      movedPaths.push({ from: p, to: mapped });
      nextFiles.set(mapped, { ...file, path: mapped, modifiedAt: now });
    } else {
      nextFiles.set(p, { ...file, path: p });
    }
  }

  if (movedPaths.length === 0) {
    return {
      files: nextFiles,
      movedPaths: [],
      updatedImporters: [],
      rewritesCount: 0,
    };
  }

  const reverseMoveMap = new Map<string, string>();
  for (const [from, to] of moveMap.entries()) {
    reverseMoveMap.set(to, from);
  }

  const updatedImporters: string[] = [];
  let rewritesCount = 0;

  for (const [currentNewPath, file] of nextFiles.entries()) {
    if (file.isDirectory) continue;
    const ext = getFileExtension(currentNewPath);
    if (!CODE_EXTENSIONS.has(ext)) continue;

    const currentOldPath = reverseMoveMap.get(currentNewPath) ?? currentNewPath;
    const fileWasMoved = reverseMoveMap.has(currentNewPath);

    let fileRewrites = 0;
    const updatedContent = file.content.replace(
      IMPORT_SPECIFIER_REGEX,
      (fullMatch, prefix: string, quote: string, specifier: string) => {
        const resolvedOld = resolveRelativePath(currentOldPath, specifier);
        const match = findMatchingTarget(resolvedOld, oldPathSet);
        if (!match) return fullMatch;

        const targetNewPath = moveMap.get(match.matchedPath) ?? match.matchedPath;
        const targetWasMoved = moveMap.has(match.matchedPath);

        if (!fileWasMoved && !targetWasMoved) return fullMatch;

        const nextSpecifier = formatRewrittenSpecifier(
          currentNewPath,
          targetNewPath,
          match.hadExtension,
          match.wasIndex
        );

        if (nextSpecifier === specifier) return fullMatch;
        fileRewrites++;
        return `${prefix}${quote}${nextSpecifier}${quote}`;
      }
    );

    if (fileRewrites > 0) {
      rewritesCount += fileRewrites;
      updatedImporters.push(currentNewPath);
      nextFiles.set(currentNewPath, {
        ...file,
        content: updatedContent,
        size: new TextEncoder().encode(updatedContent).byteLength,
        modifiedAt: now,
      });
    }
  }

  return {
    files: nextFiles,
    movedPaths,
    updatedImporters,
    rewritesCount,
  };
}

// ============================================================================
// F037: Batch File Operations (Delete, Move, Duplicate)
// ============================================================================

export function batchDelete(
  files: Map<string, VirtualFile>,
  paths: string[]
): { files: Map<string, VirtualFile>; deleted: string[] } {
  const next = cloneFileMap(files);
  const deleted: string[] = [];
  const normalizedTargets = paths.map(normalizePath).filter(Boolean);

  for (const existingPath of Array.from(next.keys())) {
    const normExisting = normalizePath(existingPath);
    const shouldDelete = normalizedTargets.some(
      (target) => normExisting === target || isParentPath(target, normExisting)
    );
    if (shouldDelete) {
      next.delete(existingPath);
      deleted.push(normExisting);
    }
  }

  return { files: next, deleted };
}

export function batchMove(
  files: Map<string, VirtualFile>,
  targetDir: string,
  paths: string[],
  rewriteImports: boolean = true
): { files: Map<string, VirtualFile>; moved: Array<{ from: string; to: string }> } {
  const cleanTarget = normalizePath(targetDir);
  let current = cloneFileMap(files);
  const moved: Array<{ from: string; to: string }> = [];

  for (const rawPath of paths) {
    const src = normalizePath(rawPath);
    if (!src) continue;
    const name = pathToName(src);
    const dest = cleanTarget ? `${cleanTarget}/${name}` : name;
    if (src === dest) continue;

    if (rewriteImports) {
      const res = moveWithImportRewrite(current, src, dest);
      current = res.files;
      moved.push(...res.movedPaths);
    } else {
      const next = new Map<string, VirtualFile>();
      const now = Date.now();
      for (const [k, f] of current.entries()) {
        const normK = normalizePath(k);
        if (normK === src) {
          next.set(dest, { ...f, path: dest, modifiedAt: now });
          moved.push({ from: normK, to: dest });
        } else if (isParentPath(src, normK)) {
          const mapped = `${dest}${normK.slice(src.length)}`;
          next.set(mapped, { ...f, path: mapped, modifiedAt: now });
          moved.push({ from: normK, to: mapped });
        } else {
          next.set(normK, f);
        }
      }
      current = next;
    }
  }

  return { files: current, moved };
}

function generateDuplicatePath(existing: Map<string, VirtualFile>, path: string, suffix: string): string {
  const dir = pathToDir(path);
  const name = pathToName(path);
  const dotIdx = name.lastIndexOf('.');
  const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx) : '';

  const prefix = dir === '/' ? '' : `${dir}/`;
  let candidate = `${prefix}${base}.${suffix}${ext}`;
  let counter = 2;
  while (existing.has(candidate)) {
    candidate = `${prefix}${base}.${suffix}${counter}${ext}`;
    counter++;
  }
  return candidate;
}

export function batchDuplicate(
  files: Map<string, VirtualFile>,
  paths: string[],
  suffix: string = 'copy'
): { files: Map<string, VirtualFile>; duplicated: Array<{ from: string; to: string }> } {
  const next = cloneFileMap(files);
  const duplicated: Array<{ from: string; to: string }> = [];
  const now = Date.now();

  for (const rawPath of paths) {
    const src = normalizePath(rawPath);
    const file = next.get(src);
    if (!file || file.isDirectory) continue;

    const dest = generateDuplicatePath(next, src, suffix);
    next.set(dest, {
      ...file,
      path: dest,
      createdAt: now,
      modifiedAt: now,
    });
    duplicated.push({ from: src, to: dest });
  }

  return { files: next, duplicated };
}

// ============================================================================
// F042: .gitignore Parser & Matcher
// ============================================================================

interface GitIgnoreRule {
  raw: string;
  negated: boolean;
  directoryOnly: boolean;
  anchored: boolean;
  regex: RegExp;
}

function globToRegexString(pattern: string): string {
  let out = '';
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i]!;
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
          out += '(?:.*/)?';
          i += 3;
          continue;
        }
        out += '.*';
        i += 2;
        continue;
      }
      out += '[^/]*';
      i++;
    } else if (ch === '?') {
      out += '[^/]';
      i++;
    } else if (ch === '[') {
      const close = pattern.indexOf(']', i + 1);
      if (close !== -1) {
        out += pattern.slice(i, close + 1);
        i = close + 1;
      } else {
        out += '\\[';
        i++;
      }
    } else if ('.+^${}()|\\'.includes(ch)) {
      out += `\\${ch}`;
      i++;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function compileGitIgnoreRule(line: string): GitIgnoreRule | null {
  const trimmed = line.replace(/\r$/, '').trim();
  if (!trimmed || trimmed.startsWith('#')) return null;

  let pattern = trimmed;
  let negated = false;
  if (pattern.startsWith('!')) {
    negated = true;
    pattern = pattern.slice(1);
  }
  if (!pattern) return null;

  let directoryOnly = false;
  if (pattern.endsWith('/')) {
    directoryOnly = true;
    pattern = pattern.slice(0, -1);
  }

  const anchored = pattern.includes('/');
  if (pattern.startsWith('/')) {
    pattern = pattern.slice(1);
  }

  const globRegex = globToRegexString(pattern);
  const regex = anchored
    ? new RegExp(`^${globRegex}(?:/.*)?$`)
    : new RegExp(`(?:^|/)${globRegex}(?:/.*)?$`);

  return { raw: trimmed, negated, directoryOnly, anchored, regex };
}

/**
 * F042: `.gitignore` rule parser and path matcher supporting wildcards,
 * `**`, rooted paths, directory-only patterns, and `!` negations.
 */
export class GitIgnoreMatcher {
  private rules: GitIgnoreRule[] = [];

  constructor(gitignoreContent?: string) {
    if (gitignoreContent) {
      this.addPatterns(gitignoreContent);
    }
  }

  addPatterns(content: string): void {
    for (const line of content.split('\n')) {
      const rule = compileGitIgnoreRule(line);
      if (rule) this.rules.push(rule);
    }
  }

  ignores(path: string, isDirectory: boolean = false): boolean {
    const normalized = normalizePath(path);
    if (!normalized) return false;

    let ignored = false;
    for (const rule of this.rules) {
      if (rule.directoryOnly && !isDirectory) {
        // Also ignore files inside an ignored directory
        const dirOnlyPattern = rule.anchored
          ? new RegExp(`^${globToRegexString(rule.raw.replace(/^!?\/?/, '').replace(/\/$/, ''))}/`)
          : new RegExp(
              `(?:^|/)${globToRegexString(rule.raw.replace(/^!?\/?/, '').replace(/\/$/, ''))}/`
            );
        if (dirOnlyPattern.test(normalized)) {
          ignored = !rule.negated;
        }
        continue;
      }

      if (rule.regex.test(normalized)) {
        ignored = !rule.negated;
      }
    }

    return ignored;
  }

  filter(paths: string[]): string[] {
    return paths.filter((p) => !this.ignores(p, false));
  }
}

// ============================================================================
// F039: Quick File Tree Filter
// ============================================================================

export interface FileTreeFilterOptions {
  query?: string;
  extensions?: string[];
  includeDirectories?: boolean;
  ignoreMatcher?: GitIgnoreMatcher;
}

/**
 * F039: Filters file paths quickly by query substring, extensions, and optional `.gitignore` matcher.
 */
export function filterFileTree(
  files: Map<string, VirtualFile> | string[],
  options: FileTreeFilterOptions | string
): string[] {
  const opts: FileTreeFilterOptions = typeof options === 'string' ? { query: options } : options;
  const query = opts.query?.trim().toLowerCase() ?? '';
  const extSet = opts.extensions
    ? new Set(opts.extensions.map((e) => e.replace(/^\./, '').toLowerCase()))
    : null;

  const entries: Array<{ path: string; isDirectory: boolean }> =
    files instanceof Map
      ? Array.from(files.values()).map((f) => ({
          path: normalizePath(f.path),
          isDirectory: f.isDirectory,
        }))
      : files.map((p) => ({ path: normalizePath(p), isDirectory: false }));

  const matched: string[] = [];
  for (const item of entries) {
    if (!opts.includeDirectories && item.isDirectory) continue;
    if (opts.ignoreMatcher && opts.ignoreMatcher.ignores(item.path, item.isDirectory)) continue;
    if (extSet && !extSet.has(getFileExtension(item.path))) continue;
    if (query && !item.path.toLowerCase().includes(query)) continue;
    matched.push(item.path);
  }

  return matched.sort((a, b) => a.localeCompare(b));
}

// ============================================================================
// F040: Quick Open with Fuzzy Search & Recent Files Ranking
// ============================================================================

export interface FuzzySearchResult {
  path: string;
  score: number;
  matches: number[];
  isRecent: boolean;
}

export interface FuzzySearchOptions {
  recentFiles?: string[];
  limit?: number;
}

/**
 * F040: Fuzzy file search with boundary/consecutive bonuses and recent-files ranking boost.
 */
export function fuzzySearchFiles(
  paths: string[],
  query: string,
  options?: FuzzySearchOptions
): FuzzySearchResult[] {
  const cleanQuery = query.trim().toLowerCase();
  const recentOrder = new Map<string, number>();
  const recentList = options?.recentFiles ?? [];
  for (let i = 0; i < recentList.length; i++) {
    recentOrder.set(normalizePath(recentList[i]!), i);
  }

  const limit = options?.limit ?? 50;

  if (!cleanQuery) {
    const results: FuzzySearchResult[] = paths.map((raw) => {
      const path = normalizePath(raw);
      const recIdx = recentOrder.get(path);
      const isRecent = recIdx !== undefined;
      const score = isRecent ? 1000 - recIdx : 0;
      return { path, score, matches: [], isRecent };
    });
    results.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
    return results.slice(0, limit);
  }

  const results: FuzzySearchResult[] = [];

  for (const raw of paths) {
    const path = normalizePath(raw);
    const lower = path.toLowerCase();
    const matches: number[] = [];

    let qi = 0;
    let score = 0;
    let consecutive = 0;
    const fileNameStart = path.lastIndexOf('/') + 1;

    for (let pi = 0; pi < lower.length && qi < cleanQuery.length; pi++) {
      if (lower[pi] === cleanQuery[qi]) {
        matches.push(pi);
        consecutive++;
        score += 10 + consecutive * 6;

        // Bonus for matching at start of filename or word boundary
        if (pi === fileNameStart) {
          score += 25;
        } else if (pi === 0 || '/_- .'.includes(path[pi - 1]!)) {
          score += 15;
        } else if (
          path[pi]! >= 'A' &&
          path[pi]! <= 'Z' &&
          path[pi - 1]! >= 'a' &&
          path[pi - 1]! <= 'z'
        ) {
          score += 12; // camelCase boundary
        }

        if (pi >= fileNameStart) {
          score += 8; // filename match bonus
        }

        qi++;
      } else {
        consecutive = 0;
      }
    }

    if (qi !== cleanQuery.length) continue;

    // Exact filename bonus
    const fileName = lower.slice(fileNameStart);
    if (fileName === cleanQuery) {
      score += 100;
    } else if (fileName.startsWith(cleanQuery)) {
      score += 40;
    }

    // Prefer shorter paths slightly
    score -= Math.min(path.length * 0.25, 20);

    // Recent file boost
    const recIdx = recentOrder.get(path);
    const isRecent = recIdx !== undefined;
    if (isRecent) {
      score += Math.max(50 - recIdx * 5, 10);
    }

    results.push({ path, score: Math.round(score * 100) / 100, matches, isRecent });
  }

  results.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  return results.slice(0, limit);
}

// ============================================================================
// F041: Internal Trash (Soft Delete & Restore)
// ============================================================================

export interface TrashedItem {
  id: string;
  originalPath: string;
  file: VirtualFile;
  deletedAt: number;
  relatedFiles: VirtualFile[];
}

/**
 * F041: Internal recycle bin supporting soft-delete, restore, listing, and purging.
 */
export class TrashManager {
  private items: TrashedItem[] = [];
  private sequence = 0;

  softDelete(
    files: Map<string, VirtualFile>,
    path: string,
    deletedAt: number = Date.now()
  ): TrashedItem | undefined {
    const normalized = normalizePath(path);
    const target = files.get(normalized);
    const relatedFiles: VirtualFile[] = [];

    for (const [k, f] of Array.from(files.entries())) {
      const normK = normalizePath(k);
      if (isParentPath(normalized, normK)) {
        relatedFiles.push({ ...f, path: normK });
        files.delete(k);
      }
    }

    if (!target && relatedFiles.length === 0) {
      return undefined;
    }

    if (target) {
      files.delete(normalized);
    }

    const rootFile: VirtualFile = target
      ? { ...target, path: normalized }
      : {
          path: normalized,
          content: '',
          isDirectory: true,
          size: 0,
          createdAt: deletedAt,
          modifiedAt: deletedAt,
        };

    const item: TrashedItem = {
      id: `trash-${deletedAt}-${++this.sequence}`,
      originalPath: normalized,
      file: rootFile,
      deletedAt,
      relatedFiles,
    };

    this.items.push(item);
    return item;
  }

  restore(
    idOrPath: string,
    files: Map<string, VirtualFile>,
    options?: { overwrite?: boolean }
  ): TrashedItem | undefined {
    const normalizedQuery = normalizePath(idOrPath);
    const idx = this.items.findIndex(
      (i) => i.id === idOrPath || i.originalPath === normalizedQuery
    );
    if (idx === -1) return undefined;

    const item = this.items[idx]!;
    const overwrite = options?.overwrite ?? true;

    if (!overwrite && files.has(item.originalPath)) {
      throw new Error(`Cannot restore "${item.originalPath}": file already exists`);
    }

    if (!item.file.isDirectory || item.relatedFiles.length === 0) {
      files.set(item.originalPath, { ...item.file, modifiedAt: Date.now() });
    }
    for (const child of item.relatedFiles) {
      if (!overwrite && files.has(child.path)) {
        throw new Error(`Cannot restore "${child.path}": file already exists`);
      }
      files.set(child.path, { ...child, modifiedAt: Date.now() });
    }

    this.items.splice(idx, 1);
    return item;
  }

  listTrash(): TrashedItem[] {
    return [...this.items].sort((a, b) => b.deletedAt - a.deletedAt);
  }

  emptyTrash(): number {
    const count = this.items.length;
    this.items = [];
    return count;
  }

  purgeOlderThan(maxAgeMs: number, now: number = Date.now()): number {
    const before = this.items.length;
    this.items = this.items.filter((item) => now - item.deletedAt <= maxAgeMs);
    return before - this.items.length;
  }
}

// ============================================================================
// F043: File Status Tracker
// ============================================================================

export type FileStatus = 'modified' | 'unsaved' | 'error' | 'clean';

export interface FileStatusEntry {
  path: string;
  status: FileStatus;
  errorCount?: number;
  message?: string;
  updatedAt: number;
}

/**
 * F043: Tracks visual status badges for files (`modified`, `unsaved`, `error`, `clean`).
 */
export class FileStatusTracker {
  private statuses = new Map<string, FileStatusEntry>();

  setStatus(
    path: string,
    status: FileStatus,
    details?: { errorCount?: number; message?: string }
  ): void {
    const normalized = normalizePath(path);
    if (status === 'clean' && !details?.message) {
      this.statuses.delete(normalized);
      return;
    }

    this.statuses.set(normalized, {
      path: normalized,
      status,
      ...(details?.errorCount !== undefined ? { errorCount: details.errorCount } : {}),
      ...(details?.message !== undefined ? { message: details.message } : {}),
      updatedAt: Date.now(),
    });
  }

  getStatus(path: string): FileStatus {
    return this.statuses.get(normalizePath(path))?.status ?? 'clean';
  }

  getEntry(path: string): FileStatusEntry | undefined {
    return this.statuses.get(normalizePath(path));
  }

  markSaved(path: string): void {
    const normalized = normalizePath(path);
    const current = this.statuses.get(normalized);
    if (current && current.status === 'unsaved') {
      this.statuses.set(normalized, {
        ...current,
        status: 'modified',
        updatedAt: Date.now(),
      });
    } else if (current && current.status !== 'error') {
      this.statuses.delete(normalized);
    }
  }

  markClean(path: string): void {
    this.statuses.delete(normalizePath(path));
  }

  markAllClean(): void {
    this.statuses.clear();
  }

  getFilesByStatus(status: FileStatus): string[] {
    const out: string[] = [];
    for (const entry of this.statuses.values()) {
      if (entry.status === status) out.push(entry.path);
    }
    return out.sort();
  }

  getAllStatuses(): Map<string, FileStatusEntry> {
    return new Map(this.statuses);
  }

  clear(path?: string): void {
    if (path !== undefined) {
      this.statuses.delete(normalizePath(path));
    } else {
      this.statuses.clear();
    }
  }
}
