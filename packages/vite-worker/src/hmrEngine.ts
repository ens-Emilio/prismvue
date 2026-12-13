/**
 * Phase 3 — Granular HMR, Error Overlay, Dependency Graph, Source Map Mapper & SFC Inspector
 * (F065, F066, F071, F072, F073)
 * - F065: Granular HMR engine (computeHmrUpdate) distinguishing <style>, <template>, <script>
 * - F066: Structured Error Overlay with code frame and clickable file:line:column links
 * - F071: DependencyGraph & incremental compilation (only affected modules invalidated/recompiled)
 * - F072: Source Map v3 VLQ mapper for runtime stack traces (mapStackTraceToSource)
 * - F073: Compiled SFC inspector (JS, template, CSS, bindings, SSR output side-by-side)
 */

import {
  parse,
  compileScript,
  compileTemplate,
  compileStyle,
  type BindingMetadata,
} from '@vue/compiler-sfc';

function hashScopeId(filePath: string): string {
  let hash = 0;
  for (let i = 0; i < filePath.length; i++) {
    hash = (hash << 5) - hash + filePath.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

// ---------------------------------------------------------------------------
// F065: Granular HMR Engine
// ---------------------------------------------------------------------------

export type GranularHmrType = 'none' | 'style' | 'template' | 'script' | 'full';

export interface GranularHmrUpdate {
  type: GranularHmrType;
  path: string;
  scopeId: string;
  /** True when component state (ref/reactive/Pinia) is preserved across the hot update */
  preserveState: boolean;
  affectedBlocks: Array<'script' | 'template' | 'style'>;
  code: string;
  styleCode?: string;
  templateCode?: string;
  scriptCode?: string;
  timestamp: number;
}

/**
 * F065: Compute a granular HMR update between previous and next file contents.
 * - Style-only changes: hot-swap CSS (`preserveState: true`)
 * - Template-only changes: hot-rerender template preserving `ref`/`reactive`/Pinia (`preserveState: true`)
 * - Script changes: reload component (`preserveState: false`)
 */
export function computeHmrUpdate(
  filePath: string,
  prevContent: string,
  nextContent: string
): GranularHmrUpdate {
  const scopeId = `data-v-${hashScopeId(filePath)}`;
  const timestamp = Date.now();

  if (prevContent === nextContent) {
    return {
      type: 'none',
      path: filePath,
      scopeId,
      preserveState: true,
      affectedBlocks: [],
      code: '',
      timestamp,
    };
  }

  // Pure CSS/SCSS file
  if (/\.(css|scss|sass|less)$/.test(filePath)) {
    return {
      type: 'style',
      path: filePath,
      scopeId,
      preserveState: true,
      affectedBlocks: ['style'],
      code: nextContent,
      styleCode: nextContent,
      timestamp,
    };
  }

  // Non-Vue JS/TS file
  if (!filePath.endsWith('.vue')) {
    return {
      type: 'script',
      path: filePath,
      scopeId,
      preserveState: false,
      affectedBlocks: ['script'],
      code: nextContent,
      scriptCode: nextContent,
      timestamp,
    };
  }

  const prevDesc = parse(prevContent, { filename: filePath }).descriptor;
  const nextDesc = parse(nextContent, { filename: filePath }).descriptor;

  const prevScript = `${prevDesc.script?.content ?? ''}\n${prevDesc.scriptSetup?.content ?? ''}`;
  const nextScript = `${nextDesc.script?.content ?? ''}\n${nextDesc.scriptSetup?.content ?? ''}`;
  const scriptChanged = prevScript !== nextScript;

  const prevTemplate = prevDesc.template?.content ?? '';
  const nextTemplate = nextDesc.template?.content ?? '';
  const templateChanged = prevTemplate !== nextTemplate;

  const prevStyles = prevDesc.styles.map((s) => `${s.scoped ? 's' : ''}:${s.lang ?? ''}:${s.content}`).join('\n---\n');
  const nextStyles = nextDesc.styles.map((s) => `${s.scoped ? 's' : ''}:${s.lang ?? ''}:${s.content}`).join('\n---\n');
  const styleChanged = prevStyles !== nextStyles;

  const affectedBlocks: Array<'script' | 'template' | 'style'> = [];
  if (scriptChanged) affectedBlocks.push('script');
  if (templateChanged) affectedBlocks.push('template');
  if (styleChanged) affectedBlocks.push('style');

  if (affectedBlocks.length === 0) {
    return {
      type: 'none',
      path: filePath,
      scopeId,
      preserveState: true,
      affectedBlocks: [],
      code: '',
      timestamp,
    };
  }

  const compileAllStyles = (): string =>
    nextDesc.styles
      .map(
        (style) =>
          compileStyle({
            source: style.content,
            filename: filePath,
            id: scopeId,
            scoped: Boolean(style.scoped),
          }).code
      )
      .join('\n');

  // Case 1: Style-only change
  if (!scriptChanged && !templateChanged && styleChanged) {
    const styleCode = compileAllStyles();
    return {
      type: 'style',
      path: filePath,
      scopeId,
      preserveState: true,
      affectedBlocks,
      code: styleCode,
      styleCode,
      timestamp,
    };
  }

  // Case 2: Template-only (or template + style) change — preserves ref/reactive/Pinia state!
  if (!scriptChanged && templateChanged) {
    let bindings: BindingMetadata | undefined;
    if (nextDesc.script || nextDesc.scriptSetup) {
      bindings = compileScript(nextDesc, { id: scopeId }).bindings;
    }

    const templateCode = nextDesc.template
      ? compileTemplate({
          id: scopeId,
          source: nextDesc.template.content,
          filename: filePath,
          scoped: nextDesc.styles.some((s) => s.scoped),
          compilerOptions: {
            hoistStatic: true,
            bindingMetadata: bindings,
          },
        }).code
      : '';

    const styleCode = styleChanged ? compileAllStyles() : undefined;

    return {
      type: 'template',
      path: filePath,
      scopeId,
      preserveState: true,
      affectedBlocks,
      code: templateCode,
      templateCode,
      ...(styleCode !== undefined ? { styleCode } : {}),
      timestamp,
    };
  }

  // Case 3: Script changed — requires component reload
  const scriptCompiled =
    nextDesc.script || nextDesc.scriptSetup
      ? compileScript(nextDesc, { id: scopeId, sourceMap: true })
      : null;

  const templateCompiled = nextDesc.template
    ? compileTemplate({
        id: scopeId,
        source: nextDesc.template.content,
        filename: filePath,
        scoped: nextDesc.styles.some((s) => s.scoped),
        compilerOptions: {
          hoistStatic: true,
          bindingMetadata: scriptCompiled?.bindings,
        },
      })
    : null;

  const styleCode = nextDesc.styles.length > 0 ? compileAllStyles() : undefined;
  const scriptCode = scriptCompiled?.content ?? '';
  const templateCode = templateCompiled?.code ?? '';

  return {
    type: 'script',
    path: filePath,
    scopeId,
    preserveState: false,
    affectedBlocks,
    code: [scriptCode, templateCode].filter(Boolean).join('\n\n'),
    scriptCode,
    templateCode,
    ...(styleCode !== undefined ? { styleCode } : {}),
    timestamp,
  };
}

// ---------------------------------------------------------------------------
// F066: Structured Error Overlay with Code Frame & Clickable Links
// ---------------------------------------------------------------------------

export interface ErrorOverlayData {
  title: string;
  message: string;
  file: string;
  line: number;
  column: number;
  /** Clickable location string in `file:line:column` format */
  locationLink: string;
  /** Editor deep-link URI */
  editorUri: string;
  /** Formatted source code frame with line numbers and caret indicator */
  codeFrame: string;
  stack?: string;
}

function buildCodeFrame(source: string, line: number, column: number, contextLines = 2): string {
  const lines = source.split(/\r?\n/);
  const targetIdx = Math.max(0, Math.min(lines.length - 1, line - 1));
  const start = Math.max(0, targetIdx - contextLines);
  const end = Math.min(lines.length - 1, targetIdx + contextLines);
  const gutterWidth = String(end + 1).length;

  const output: string[] = [];
  for (let i = start; i <= end; i++) {
    const lineNum = i + 1;
    const isTarget = i === targetIdx;
    const marker = isTarget ? '>' : ' ';
    const numStr = String(lineNum).padStart(gutterWidth, ' ');
    const text = lines[i] ?? '';
    output.push(`${marker} ${numStr} | ${text}`);
    if (isTarget) {
      const caretOffset = Math.max(0, column - 1);
      output.push(`  ${' '.repeat(gutterWidth)} | ${' '.repeat(caretOffset)}^`);
    }
  }
  return output.join('\n');
}

/**
 * F066: Format a compile or runtime error into a structured Error Overlay payload
 * with code frame and clickable `file:line:column` link.
 */
export function formatCompileErrorOverlay(
  error: unknown,
  filePath: string,
  sourceCode = ''
): ErrorOverlayData {
  const errObj = error instanceof Error ? error : null;
  const rawMessage = errObj ? errObj.message : String(error);

  let line = 1;
  let column = 1;

  // Check compiler-sfc style `loc.start`
  const anyErr = error as { loc?: { start?: { line?: number; column?: number }; line?: number; column?: number } } | null;
  if (anyErr?.loc?.start?.line) {
    line = anyErr.loc.start.line;
    column = anyErr.loc.start.column ?? 1;
  } else if (anyErr?.loc?.line) {
    line = anyErr.loc.line;
    column = anyErr.loc.column ?? 1;
  } else {
    // Fallback: extract :line:column from error message or stack
    const locMatch = /:(\d+):(\d+)/.exec(rawMessage) ?? /:(\d+):(\d+)/.exec(errObj?.stack ?? '');
    if (locMatch && locMatch[1] && locMatch[2]) {
      line = Number(locMatch[1]);
      column = Number(locMatch[2]);
    }
  }

  const locationLink = `${filePath}:${line}:${column}`;
  const editorUri = `prismvue://open?file=${encodeURIComponent(filePath)}&line=${line}&column=${column}`;
  const codeFrame = sourceCode ? buildCodeFrame(sourceCode, line, column) : '';

  return {
    title: errObj?.name || 'CompileError',
    message: rawMessage,
    file: filePath,
    line,
    column,
    locationLink,
    editorUri,
    codeFrame,
    stack: errObj?.stack,
  };
}

// ---------------------------------------------------------------------------
// F071: Dependency Graph & Incremental Compilation
// ---------------------------------------------------------------------------

export interface IncrementalCompileResult<T> {
  recompiled: string[];
  cached: string[];
  results: Record<string, T>;
}

function normalizeGraphPath(p: string): string {
  const clean = p.replace(/\\/g, '/').replace(/^\.\//, '');
  return clean.startsWith('/') ? clean : `/${clean}`;
}

function resolveRelativeGraphPath(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('.') && !specifier.startsWith('/')) {
    return null; // bare external package
  }
  if (specifier.startsWith('/')) {
    return normalizeGraphPath(specifier);
  }
  const fromNorm = normalizeGraphPath(fromFile);
  const dirParts = fromNorm.slice(1).split('/').slice(0, -1);
  for (const seg of specifier.split('/')) {
    if (seg === '.' || seg === '') continue;
    if (seg === '..') dirParts.pop();
    else dirParts.push(seg);
  }
  return `/${dirParts.join('/')}`;
}

function extractModuleImports(filePath: string, content: string): string[] {
  const imports = new Set<string>();
  const patterns = [
    /(?:import|export)\s+[\s\S]*?\s+from\s+['"]([^'"]+)['"]/g,
    /import\s+['"]([^'"]+)['"]/g,
    /import\(\s*['"]([^'"]+)['"]\s*\)/g,
    /@(?:import|use)\s+['"]([^'"]+)['"]/g,
  ];

  for (const regex of patterns) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(content)) !== null) {
      const spec = m[1];
      if (!spec) continue;
      const resolved = resolveRelativeGraphPath(filePath, spec.split('?')[0] ?? spec);
      if (resolved) imports.add(resolved);
    }
  }
  return Array.from(imports);
}

/**
 * F071: Module Dependency Graph enabling incremental invalidation and recompilation.
 */
export class DependencyGraph {
  private readonly forwardEdges = new Map<string, Set<string>>();
  private readonly reverseEdges = new Map<string, Set<string>>();
  private readonly contentHashes = new Map<string, string>();
  private readonly compiledCache = new Map<string, unknown>();

  private resolveKnownTarget(candidate: string, knownFiles: Iterable<string>): string {
    const known = new Set(Array.from(knownFiles, normalizeGraphPath));
    const norm = normalizeGraphPath(candidate);
    if (known.has(norm)) return norm;
    const exts = ['.ts', '.tsx', '.js', '.jsx', '.vue', '.css', '.scss', '.json'];
    for (const ext of exts) {
      if (known.has(`${norm}${ext}`)) return `${norm}${ext}`;
    }
    return norm;
  }

  updateModule(filePath: string, content: string, knownFiles: Iterable<string> = []): void {
    const normPath = normalizeGraphPath(filePath);

    // Clear old forward edges from reverse index
    const oldDeps = this.forwardEdges.get(normPath);
    if (oldDeps) {
      for (const dep of oldDeps) {
        this.reverseEdges.get(dep)?.delete(normPath);
      }
    }

    const rawDeps = extractModuleImports(normPath, content);
    const resolvedDeps = new Set(rawDeps.map((d) => this.resolveKnownTarget(d, knownFiles)));
    this.forwardEdges.set(normPath, resolvedDeps);

    for (const dep of resolvedDeps) {
      let rev = this.reverseEdges.get(dep);
      if (!rev) {
        rev = new Set<string>();
        this.reverseEdges.set(dep, rev);
      }
      rev.add(normPath);
    }

    this.contentHashes.set(normPath, content);
  }

  buildFromProject(projectFiles: Record<string, string>): void {
    const keys = Object.keys(projectFiles);
    for (const [path, content] of Object.entries(projectFiles)) {
      this.updateModule(path, content, keys);
    }
  }

  removeModule(filePath: string): void {
    const normPath = normalizeGraphPath(filePath);
    const deps = this.forwardEdges.get(normPath);
    if (deps) {
      for (const dep of deps) {
        this.reverseEdges.get(dep)?.delete(normPath);
      }
    }
    this.forwardEdges.delete(normPath);
    this.reverseEdges.delete(normPath);
    this.contentHashes.delete(normPath);
    this.compiledCache.delete(normPath);
  }

  getDependencies(filePath: string): string[] {
    return Array.from(this.forwardEdges.get(normalizeGraphPath(filePath)) ?? []);
  }

  getDependents(filePath: string): string[] {
    return Array.from(this.reverseEdges.get(normalizeGraphPath(filePath)) ?? []);
  }

  /**
   * Returns the changed module and all transitive importers affected by it.
   */
  getAffectedModules(changedFilePath: string): string[] {
    const start = normalizeGraphPath(changedFilePath);
    const visited = new Set<string>();
    const queue: string[] = [start];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;
      visited.add(current);
      const dependents = this.reverseEdges.get(current);
      if (dependents) {
        for (const dep of dependents) {
          if (!visited.has(dep)) queue.push(dep);
        }
      }
    }

    return Array.from(visited);
  }

  /**
   * Incrementally compile only modules affected by `changedFiles`, returning cached results for all others.
   */
  compileIncremental<T>(
    changedFiles: string[],
    projectFiles: Record<string, string>,
    compileFn: (filePath: string, content: string) => T
  ): IncrementalCompileResult<T> {
    const knownKeys = Object.keys(projectFiles);
    const normalizedMap = new Map<string, { originalKey: string; content: string }>();
    for (const [k, v] of Object.entries(projectFiles)) {
      normalizedMap.set(normalizeGraphPath(k), { originalKey: k, content: v });
    }

    const invalidated = new Set<string>();
    for (const changed of changedFiles) {
      const norm = normalizeGraphPath(changed);
      const entry = normalizedMap.get(norm);
      if (entry) {
        this.updateModule(norm, entry.content, knownKeys);
      }
      for (const affected of this.getAffectedModules(norm)) {
        invalidated.add(affected);
      }
    }

    const recompiled: string[] = [];
    const cached: string[] = [];
    const results: Record<string, T> = {};

    for (const [normPath, { content }] of normalizedMap.entries()) {
      if (invalidated.has(normPath) || !this.compiledCache.has(normPath)) {
        const compiled = compileFn(normPath, content);
        this.compiledCache.set(normPath, compiled);
        recompiled.push(normPath);
        results[normPath] = compiled;
      } else {
        cached.push(normPath);
        results[normPath] = this.compiledCache.get(normPath) as T;
      }
    }

    return { recompiled, cached, results };
  }
}

// ---------------------------------------------------------------------------
// F072: Source Map v3 Mapper for Runtime Errors
// ---------------------------------------------------------------------------

export interface RawSourceMapV3 {
  version: number;
  file?: string;
  sources: string[];
  names?: string[];
  mappings: string;
}

export interface MappedStackFrame {
  raw: string;
  functionName?: string;
  generatedFile: string;
  generatedLine: number;
  generatedColumn: number;
  originalSource?: string;
  originalLine?: number;
  originalColumn?: number;
  originalName?: string;
  mapped: boolean;
}

export interface MappedStackTraceResult {
  frames: MappedStackFrame[];
  formatted: string;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_MAP = new Map<string, number>();
for (let i = 0; i < BASE64_CHARS.length; i++) {
  BASE64_MAP.set(BASE64_CHARS[i]!, i);
}

function decodeVlqSegment(segment: string): number[] {
  const values: number[] = [];
  let i = 0;
  while (i < segment.length) {
    let result = 0;
    let shift = 0;
    let continuation = true;
    while (continuation && i < segment.length) {
      const digit = BASE64_MAP.get(segment[i++] ?? '') ?? 0;
      continuation = (digit & 32) !== 0;
      result += (digit & 31) << shift;
      shift += 5;
    }
    const isNegative = (result & 1) === 1;
    const value = result >> 1;
    values.push(isNegative ? -value : value);
  }
  return values;
}

interface DecodedMappingPoint {
  genLine: number; // 1-based
  genColumn: number; // 0-based
  sourceIndex: number;
  origLine: number; // 1-based
  origColumn: number; // 0-based
  nameIndex?: number;
}

function decodeSourceMapMappings(mappings: string): DecodedMappingPoint[] {
  const points: DecodedMappingPoint[] = [];
  let sourceIndex = 0;
  let origLine = 0;
  let origColumn = 0;
  let nameIndex = 0;

  const lines = mappings.split(';');
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const lineStr = lines[lineIdx] ?? '';
    if (!lineStr) continue;
    let genColumn = 0;
    const segments = lineStr.split(',');
    for (const seg of segments) {
      if (!seg) continue;
      const fields = decodeVlqSegment(seg);
      if (fields.length === 0) continue;
      genColumn += fields[0] ?? 0;
      if (fields.length >= 4) {
        sourceIndex += fields[1] ?? 0;
        origLine += fields[2] ?? 0;
        origColumn += fields[3] ?? 0;
        let currentNameIdx: number | undefined;
        if (fields.length >= 5) {
          nameIndex += fields[4] ?? 0;
          currentNameIdx = nameIndex;
        }
        points.push({
          genLine: lineIdx + 1,
          genColumn,
          sourceIndex,
          origLine: origLine + 1,
          origColumn,
          nameIndex: currentNameIdx,
        });
      }
    }
  }
  return points;
}

function lookupSourcePosition(
  map: RawSourceMapV3,
  genLine: number,
  genColumn1Based: number
): { source: string; line: number; column: number; name?: string } | null {
  const points = decodeSourceMapMappings(map.mappings);
  const targetCol0 = Math.max(0, genColumn1Based - 1);

  let best: DecodedMappingPoint | null = null;
  for (const pt of points) {
    if (pt.genLine === genLine && pt.genColumn <= targetCol0) {
      if (!best || pt.genColumn >= best.genColumn) {
        best = pt;
      }
    }
  }
  if (!best) {
    // Fallback to first point on the same generated line
    best = points.find((p) => p.genLine === genLine) ?? null;
  }
  if (!best) return null;

  const source = map.sources[best.sourceIndex];
  if (!source) return null;

  return {
    source,
    line: best.origLine,
    column: best.origColumn + 1,
    name: best.nameIndex !== undefined ? map.names?.[best.nameIndex] : undefined,
  };
}

/**
 * F072: Map a runtime error stack trace back to original source positions using Source Maps v3.
 */
export function mapStackTraceToSource(
  stackTrace: string,
  sourceMaps: Record<string, RawSourceMapV3 | string>
): MappedStackTraceResult {
  const parsedMaps = new Map<string, RawSourceMapV3>();
  for (const [file, raw] of Object.entries(sourceMaps)) {
    const parsed = typeof raw === 'string' ? (JSON.parse(raw) as RawSourceMapV3) : raw;
    parsedMaps.set(file, parsed);
  }

  const frames: MappedStackFrame[] = [];
  const formattedLines: string[] = [];

  for (const rawLine of stackTrace.split(/\r?\n/)) {
    // Match Chrome/V8 style: `    at fnName (file.js:10:5)` or `    at file.js:10:5`
    const v8Match = /^\s*at\s+(?:(.+?)\s+\()?([^():]+):(\d+):(\d+)\)?/.exec(rawLine);
    if (!v8Match || !v8Match[2] || !v8Match[3] || !v8Match[4]) {
      formattedLines.push(rawLine);
      continue;
    }

    const fnName = v8Match[1]?.trim();
    const genFile = v8Match[2].trim();
    const genLine = Number(v8Match[3]);
    const genCol = Number(v8Match[4]);

    const map =
      parsedMaps.get(genFile) ??
      parsedMaps.get(genFile.replace(/^\//, '')) ??
      parsedMaps.get(`/${genFile.replace(/^\//, '')}`);

    const mappedPos = map ? lookupSourcePosition(map, genLine, genCol) : null;

    if (mappedPos) {
      const frame: MappedStackFrame = {
        raw: rawLine,
        functionName: fnName,
        generatedFile: genFile,
        generatedLine: genLine,
        generatedColumn: genCol,
        originalSource: mappedPos.source,
        originalLine: mappedPos.line,
        originalColumn: mappedPos.column,
        originalName: mappedPos.name,
        mapped: true,
      };
      frames.push(frame);
      const label = mappedPos.name ?? fnName;
      formattedLines.push(
        label
          ? `    at ${label} (${mappedPos.source}:${mappedPos.line}:${mappedPos.column})`
          : `    at ${mappedPos.source}:${mappedPos.line}:${mappedPos.column}`
      );
    } else {
      frames.push({
        raw: rawLine,
        functionName: fnName,
        generatedFile: genFile,
        generatedLine: genLine,
        generatedColumn: genCol,
        mapped: false,
      });
      formattedLines.push(rawLine);
    }
  }

  return {
    frames,
    formatted: formattedLines.join('\n'),
  };
}

// ---------------------------------------------------------------------------
// F073: Compiled SFC Code Inspector (JS, Template, CSS, Bindings, SSR)
// ---------------------------------------------------------------------------

export interface CompiledSfcInspection {
  filePath: string;
  scopeId: string;
  js: string;
  template: string;
  css: string;
  bindings: BindingMetadata;
  ssr: string;
  diagnostics: Array<{ message: string; severity: 'error' | 'warning' }>;
}

/**
 * F073: Inspect a Vue SFC's compiled outputs side-by-side: JS, client template, CSS, bindings, and SSR render code.
 */
export function inspectCompiledSfc(filePath: string, content: string): CompiledSfcInspection {
  const scopeId = `data-v-${hashScopeId(filePath)}`;
  const parsed = parse(content, { filename: filePath, sourceMap: true });
  const descriptor = parsed.descriptor;
  const diagnostics: Array<{ message: string; severity: 'error' | 'warning' }> = parsed.errors.map(
    (err) => ({ message: err.message, severity: 'error' })
  );

  let js = '';
  let bindings: BindingMetadata = {};

  if (descriptor.script || descriptor.scriptSetup) {
    const scriptResult = compileScript(descriptor, {
      id: scopeId,
      sourceMap: true,
      templateOptions: {
        compilerOptions: { hoistStatic: true },
      },
    });
    js = scriptResult.content;
    bindings = scriptResult.bindings ?? {};
  }

  const hasScoped = descriptor.styles.some((s) => s.scoped);

  let template = '';
  let ssr = '';

  if (descriptor.template) {
    const clientTpl = compileTemplate({
      id: scopeId,
      source: descriptor.template.content,
      filename: filePath,
      scoped: hasScoped,
      compilerOptions: {
        hoistStatic: true,
        bindingMetadata: bindings,
      },
    });
    template = clientTpl.code;
    for (const tip of clientTpl.tips) {
      diagnostics.push({ message: tip, severity: 'warning' });
    }

    const ssrTpl = compileTemplate({
      id: scopeId,
      source: descriptor.template.content,
      filename: filePath,
      scoped: hasScoped,
      ssr: true,
      ssrCssVars: descriptor.cssVars,
      compilerOptions: {
        bindingMetadata: bindings,
      },
    });
    ssr = ssrTpl.code;
  }

  const css = descriptor.styles
    .map(
      (style) =>
        compileStyle({
          source: style.content,
          filename: filePath,
          id: scopeId,
          scoped: Boolean(style.scoped),
        }).code
    )
    .join('\n');

  return {
    filePath,
    scopeId,
    js,
    template,
    css,
    bindings,
    ssr,
    diagnostics,
  };
}
