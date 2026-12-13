import type { Diagnostic, DiagnosticRange } from '@prismvue/shared';

// ---------------------------------------------------------------------------
// Shared Path & Module Parsing Helpers
// ---------------------------------------------------------------------------

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function getLineAndColumn(content: string, offset: number): { line: number; column: number } {
  const slice = content.slice(0, Math.max(0, offset));
  const lines = slice.split('\n');
  const last = lines[lines.length - 1] ?? '';
  return { line: lines.length, column: last.length + 1 };
}

function rangeFromOffsets(content: string, start: number, end: number): DiagnosticRange {
  const s = getLineAndColumn(content, start);
  const e = getLineAndColumn(content, end);
  return {
    startLine: s.line,
    startColumn: s.column,
    endLine: e.line,
    endColumn: e.column,
  };
}

function buildFileIndex(files: Record<string, string>): Map<string, string> {
  const map = new Map<string, string>();
  for (const key of Object.keys(files)) {
    map.set(normalizePath(key), key);
  }
  return map;
}

function resolveImportPath(
  fromFile: string,
  specifier: string,
  fileIndex: Map<string, string>
): string | null {
  if (!specifier.startsWith('.') && !specifier.startsWith('@/')) {
    return null;
  }

  let target: string;
  if (specifier.startsWith('@/')) {
    target = `src/${specifier.slice(2)}`;
  } else {
    const baseParts = normalizePath(fromFile).split('/').slice(0, -1);
    const specParts = specifier.split('/');
    for (const part of specParts) {
      if (part === '.' || part === '') continue;
      if (part === '..') baseParts.pop();
      else baseParts.push(part);
    }
    target = baseParts.join('/');
  }

  // Also handle .js -> .ts ESM specifier mapping
  const withoutJsExt = target.replace(/\.js$/, '');
  const candidates = [
    target,
    `${target}.ts`,
    `${target}.tsx`,
    `${target}.js`,
    `${target}.jsx`,
    `${target}.mts`,
    `${target}.mjs`,
    `${target}.vue`,
    `${withoutJsExt}.ts`,
    `${withoutJsExt}.tsx`,
    `${target}/index.ts`,
    `${target}/index.tsx`,
    `${target}/index.js`,
  ];

  for (const cand of candidates) {
    const found = fileIndex.get(normalizePath(cand));
    if (found) return found;
  }
  return null;
}

interface ParsedImport {
  specifier: string;
  named: string[];
  defaultName?: string;
  namespaceName?: string;
  isTypeOnly: boolean;
  isReExport: boolean;
  isStarExport: boolean;
  offset: number;
  length: number;
}

function extractScriptBody(filePath: string, content: string): { script: string; offset: number; isTs: boolean; isSetup: boolean } {
  if (!filePath.endsWith('.vue')) {
    return {
      script: content,
      offset: 0,
      isTs: /\.(ts|tsx|mts)$/.test(filePath),
      isSetup: false,
    };
  }
  const openMatch = /<script\b([^>]*)>/i.exec(content);
  if (!openMatch) {
    return { script: '', offset: 0, isTs: false, isSetup: false };
  }
  const attrs = openMatch[1] ?? '';
  const bodyStart = openMatch.index + openMatch[0].length;
  const closeIdx = content.slice(bodyStart).search(/<\/script>/i);
  const body = closeIdx === -1 ? content.slice(bodyStart) : content.slice(bodyStart, bodyStart + closeIdx);
  return {
    script: body,
    offset: bodyStart,
    isTs: /lang\s*=\s*['"](?:ts|tsx)['"]/i.test(attrs),
    isSetup: /\bsetup\b/i.test(attrs),
  };
}

function parseImports(script: string, baseOffset = 0): ParsedImport[] {
  const results: ParsedImport[] = [];

  // Static import statements
  const importRegex =
    /^\s*import\s+(type\s+)?(?:(\*\s+as\s+[A-Za-z_$][\w$]*)|([A-Za-z_$][\w$]*)(?:\s*,\s*\{([^}]*)\})?|\{([^}]*)\})?\s*(?:from\s+)?['"]([^'"]+)['"]\s*;?/gm;
  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(script)) !== null) {
    const isTypeOnly = Boolean(match[1]);
    const nsClause = match[2];
    const defaultName = match[3];
    const namedClause = match[4] ?? match[5];
    const specifier = match[6];
    if (!specifier) continue;

    const named = namedClause
      ? namedClause
          .split(',')
          .map((s) => s.replace(/^\s*type\s+/, '').trim())
          .filter(Boolean)
          .map((s) => s.split(/\s+as\s+/)[0]?.trim() ?? '')
          .filter(Boolean)
      : [];

    const namespaceName = nsClause ? nsClause.replace(/^\*\s+as\s+/, '').trim() : undefined;

    results.push({
      specifier,
      named,
      defaultName,
      namespaceName,
      isTypeOnly,
      isReExport: false,
      isStarExport: false,
      offset: baseOffset + match.index,
      length: match[0].length,
    });
  }

  // Re-export statements: export { a, b } from './x' or export * from './x'
  const reExportRegex =
    /^\s*export\s+(type\s+)?(\*|\{([^}]*)\})\s+from\s+['"]([^'"]+)['"]\s*;?/gm;
  while ((match = reExportRegex.exec(script)) !== null) {
    const isTypeOnly = Boolean(match[1]);
    const isStarExport = match[2] === '*';
    const namedClause = match[3];
    const specifier = match[4];
    if (!specifier) continue;

    const named = namedClause
      ? namedClause
          .split(',')
          .map((s) => s.replace(/^\s*type\s+/, '').trim())
          .filter(Boolean)
          .map((s) => s.split(/\s+as\s+/)[0]?.trim() ?? '')
          .filter(Boolean)
      : [];

    results.push({
      specifier,
      named,
      isTypeOnly,
      isReExport: true,
      isStarExport,
      offset: baseOffset + match.index,
      length: match[0].length,
    });
  }

  // Dynamic import('...')
  const dynRegex = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  while ((match = dynRegex.exec(script)) !== null) {
    const specifier = match[1];
    if (!specifier) continue;
    results.push({
      specifier,
      named: [],
      isTypeOnly: false,
      isReExport: false,
      isStarExport: false,
      offset: baseOffset + match.index,
      length: match[0].length,
    });
  }

  return results;
}

interface ExportInfo {
  name: string;
  kind: 'function' | 'const' | 'class' | 'type' | 'interface' | 'default' | 're-export';
  line: number;
}

function parseExports(filePath: string, content: string): ExportInfo[] {
  const { script, offset } = extractScriptBody(filePath, content);
  const exports: ExportInfo[] = [];

  if (filePath.endsWith('.vue')) {
    exports.push({ name: 'default', kind: 'default', line: 1 });
  }

  const declRegex =
    /^\s*export\s+(?:(default)\s+)?(?:async\s+)?(function|const|let|var|class|interface|type)\s+([A-Za-z_$][\w$]*)/gm;
  let match: RegExpExecArray | null;
  while ((match = declRegex.exec(script)) !== null) {
    const isDefault = Boolean(match[1]);
    const rawKind = match[2] ?? 'const';
    const name = match[3];
    if (!name) continue;
    const line = getLineAndColumn(content, offset + match.index).line;
    const kind: ExportInfo['kind'] = isDefault
      ? 'default'
      : rawKind === 'function'
        ? 'function'
        : rawKind === 'class'
          ? 'class'
          : rawKind === 'interface'
            ? 'interface'
            : rawKind === 'type'
              ? 'type'
              : 'const';
    exports.push({ name: isDefault ? 'default' : name, kind, line });
  }

  // `export default { ... }` or `export default expr`
  const defaultExprRegex = /^\s*export\s+default\s+(?!function\b|class\b|async\s+function\b)/gm;
  while ((match = defaultExprRegex.exec(script)) !== null) {
    const line = getLineAndColumn(content, offset + match.index).line;
    if (!exports.some((e) => e.name === 'default')) {
      exports.push({ name: 'default', kind: 'default', line });
    }
  }

  // `export { a, b as c }` (without `from`)
  const namedBlockRegex = /^\s*export\s+(?:type\s+)?\{([^}]+)\}\s*(?!from\b)/gm;
  while ((match = namedBlockRegex.exec(script)) !== null) {
    const body = match[1] ?? '';
    const line = getLineAndColumn(content, offset + match.index).line;
    for (const part of body.split(',')) {
      const cleaned = part.replace(/^\s*type\s+/, '').trim();
      if (!cleaned) continue;
      const pieces = cleaned.split(/\s+as\s+/);
      const exportedName = (pieces[1] ?? pieces[0] ?? '').trim();
      if (exportedName) {
        exports.push({ name: exportedName, kind: 're-export', line });
      }
    }
  }

  return exports;
}

// ---------------------------------------------------------------------------
// F122 — Project Typecheck (vue-tsc style in-worker)
// ---------------------------------------------------------------------------

export interface PropDefinition {
  name: string;
  type: string;
  optional: boolean;
}

export interface TypecheckOptions {
  strictProps?: boolean;
}

export interface TypecheckResult {
  success: boolean;
  diagnostics: Diagnostic[];
  errorCount: number;
  warningCount: number;
  checkedFiles: number;
  durationMs: number;
}

function inferLiteralType(rawExpr: string): 'string' | 'number' | 'boolean' | 'null' | 'undefined' | 'array' | 'object' | null {
  const expr = rawExpr.trim().replace(/;$/, '').trim();
  if (/^(['"`])[\s\S]*\1$/.test(expr)) return 'string';
  if (/^-?\d+(?:\.\d+)?$/.test(expr)) return 'number';
  if (expr === 'true' || expr === 'false') return 'boolean';
  if (expr === 'null') return 'null';
  if (expr === 'undefined') return 'undefined';
  if (expr.startsWith('[') && expr.endsWith(']')) return 'array';
  if (expr.startsWith('{') && expr.endsWith('}')) return 'object';
  return null;
}

function isPrimitiveTypeCompatible(declaredType: string, literalType: string): boolean {
  const normalized = declaredType.trim();
  const unionParts = normalized.split('|').map((p) => p.trim());
  for (const part of unionParts) {
    if (part === 'any' || part === 'unknown') return true;
    if (part === literalType) return true;
    if (literalType === 'string' && /^['"].*['"]$/.test(part)) return true;
    if (literalType === 'number' && /^-?\d+(?:\.\d+)?$/.test(part)) return true;
    if (literalType === 'array' && (part.endsWith('[]') || part.startsWith('Array<'))) return true;
    if (literalType === 'object' && (part === 'object' || part.startsWith('Record<') || part.startsWith('{'))) {
      return true;
    }
  }
  return false;
}

function extractVuePropsSchema(content: string): PropDefinition[] {
  const props: PropDefinition[] = [];
  const genericMatch = /defineProps\s*<\s*\{([\s\S]*?)\}\s*>\s*\(/.exec(content);
  if (!genericMatch || !genericMatch[1]) return props;

  const body = genericMatch[1];
  const propRegex = /([A-Za-z_$][\w$]*)(\?)?\s*:\s*([^;\n,]+)/g;
  let match: RegExpExecArray | null;
  while ((match = propRegex.exec(body)) !== null) {
    const name = match[1];
    const optional = Boolean(match[2]);
    const type = match[3]?.trim() ?? 'unknown';
    if (name) {
      props.push({ name, type, optional });
    }
  }
  return props;
}

/**
 * Performs `vue-tsc`-style static typechecking across `.ts`, `.tsx`, and `.vue`
 * (`<script setup lang="ts">`) project files: validates relative imports, named
 * exports, annotated variable types, and Vue component prop bindings (F122).
 */
export function runProjectTypecheck(
  files: Record<string, string>,
  options: TypecheckOptions = {}
): TypecheckResult {
  const start = Date.now();
  const strictProps = options.strictProps ?? true;
  const fileIndex = buildFileIndex(files);
  const diagnostics: Diagnostic[] = [];

  // Precompute exports & Vue props schemas for all files
  const exportsByFile = new Map<string, Set<string>>();
  const vuePropsByFile = new Map<string, PropDefinition[]>();

  for (const [filePath, content] of Object.entries(files)) {
    const exps = parseExports(filePath, content);
    exportsByFile.set(filePath, new Set(exps.map((e) => e.name)));
    if (filePath.endsWith('.vue')) {
      vuePropsByFile.set(filePath, extractVuePropsSchema(content));
    }
  }

  let checkedFiles = 0;

  for (const [filePath, content] of Object.entries(files)) {
    const isVue = filePath.endsWith('.vue');
    const isTs = /\.(ts|tsx|mts)$/.test(filePath);
    if (!isVue && !isTs) continue;
    checkedFiles++;

    const { script, offset, isTs: scriptIsTs } = extractScriptBody(filePath, content);
    const imports = parseImports(script, offset);

    // Map imported component names -> resolved .vue file path
    const importedComponents = new Map<string, string>();

    // 1. Validate relative imports & named exports
    for (const imp of imports) {
      if (!imp.specifier.startsWith('.') && !imp.specifier.startsWith('@/')) {
        continue;
      }
      const resolved = resolveImportPath(filePath, imp.specifier, fileIndex);
      if (!resolved) {
        diagnostics.push({
          id: `${filePath}:TS2307:${imp.offset}`,
          file: filePath,
          message: `Cannot find module '${imp.specifier}' or its corresponding type declarations.`,
          severity: 'error',
          source: 'ts',
          code: 'TS2307',
          range: rangeFromOffsets(content, imp.offset, imp.offset + imp.length),
          timestamp: Date.now(),
        });
        continue;
      }

      if (imp.defaultName && resolved.endsWith('.vue')) {
        importedComponents.set(imp.defaultName, resolved);
      }

      if (!imp.isStarExport && imp.named.length > 0) {
        const targetExports = exportsByFile.get(resolved) ?? new Set<string>();
        for (const sym of imp.named) {
          if (!targetExports.has(sym)) {
            diagnostics.push({
              id: `${filePath}:TS2305:${sym}:${imp.offset}`,
              file: filePath,
              message: `Module '${imp.specifier}' has no exported member '${sym}'.`,
              severity: 'error',
              source: 'ts',
              code: 'TS2305',
              range: rangeFromOffsets(content, imp.offset, imp.offset + imp.length),
              timestamp: Date.now(),
            });
          }
        }
      }
    }

    // 2. Check primitive type annotations in TS or `<script setup lang="ts">`
    if (isTs || scriptIsTs) {
      const typedDeclRegex =
        /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*:\s*(string|number|boolean|null|undefined|(?:\w+(?:\[\])?(?:\s*\|\s*\w+(?:\[\])?)*))\s*=\s*([^;\n]+)/g;
      let match: RegExpExecArray | null;
      while ((match = typedDeclRegex.exec(script)) !== null) {
        const declaredType = match[2]?.trim() ?? '';
        const rhs = match[3]?.trim() ?? '';
        const inferred = inferLiteralType(rhs);
        if (inferred && !isPrimitiveTypeCompatible(declaredType, inferred)) {
          const absStart = offset + match.index;
          const absEnd = absStart + match[0].length;
          diagnostics.push({
            id: `${filePath}:TS2322:${absStart}`,
            file: filePath,
            message: `Type '${inferred}' is not assignable to type '${declaredType}'.`,
            severity: 'error',
            source: 'ts',
            code: 'TS2322',
            range: rangeFromOffsets(content, absStart, absEnd),
            timestamp: Date.now(),
          });
        }
      }
    }

    // 3. Check Vue template prop bindings against imported child component `defineProps<{...}>`
    if (isVue && strictProps && importedComponents.size > 0) {
      const tplMatch = /<template\b[^>]*>([\s\S]*?)<\/template>/i.exec(content);
      if (tplMatch && tplMatch[1] !== undefined) {
        const tplBody = tplMatch[1];
        const tplOffset = tplMatch.index + tplMatch[0].indexOf(tplBody);

        for (const [compName, compFile] of importedComponents.entries()) {
          const propDefs = vuePropsByFile.get(compFile) ?? [];
          if (propDefs.length === 0) continue;

          const compTagRegex = new RegExp(`<${compName}\\b([^>]*)/?>`, 'g');
          let tagMatch: RegExpExecArray | null;
          while ((tagMatch = compTagRegex.exec(tplBody)) !== null) {
            const rawAttrs = tagMatch[1] ?? '';
            const tagStart = tplOffset + tagMatch.index;
            const tagEnd = tagStart + tagMatch[0].length;

            const passedProps = new Map<string, { value: string; dynamic: boolean }>();
            const attrRegex = /(:|v-bind:)?([A-Za-z_][\w-]*)(?:=["']([^"']*)["'])?/g;
            let attrMatch: RegExpExecArray | null;
            while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
              const dynamic = Boolean(attrMatch[1]);
              const attrName = attrMatch[2];
              const attrVal = attrMatch[3] ?? '';
              if (attrName && !attrName.startsWith('v-')) {
                passedProps.set(attrName, { value: attrVal, dynamic });
              }
            }

            for (const propDef of propDefs) {
              const passed = passedProps.get(propDef.name);
              if (!passed) {
                if (!propDef.optional) {
                  diagnostics.push({
                    id: `${filePath}:TS2741:${compName}:${propDef.name}:${tagStart}`,
                    file: filePath,
                    message: `Property '${propDef.name}' is missing in component <${compName}> but required in its props definition.`,
                    severity: 'error',
                    source: 'vue',
                    code: 'TS2741',
                    range: rangeFromOffsets(content, tagStart, tagEnd),
                    timestamp: Date.now(),
                  });
                }
                continue;
              }

              const inferred = passed.dynamic ? inferLiteralType(passed.value) : 'string';
              if (inferred && !isPrimitiveTypeCompatible(propDef.type, inferred)) {
                diagnostics.push({
                  id: `${filePath}:TS2322:${compName}:${propDef.name}:${tagStart}`,
                  file: filePath,
                  message: `Prop '${propDef.name}' on <${compName}> expects type '${propDef.type}', but received '${inferred}'.`,
                  severity: 'error',
                  source: 'vue',
                  code: 'TS2322',
                  range: rangeFromOffsets(content, tagStart, tagEnd),
                  timestamp: Date.now(),
                });
              }
            }
          }
        }
      }
    }
  }

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  return {
    success: errorCount === 0,
    diagnostics,
    errorCount,
    warningCount,
    checkedFiles,
    durationMs: Date.now() - start,
  };
}

// ---------------------------------------------------------------------------
// F123 — Circular Dependency Detector
// ---------------------------------------------------------------------------

export interface CircularDependency {
  cycle: string[];
  length: number;
}

export interface CircularDependencyReport {
  hasCycles: boolean;
  cycles: CircularDependency[];
  graph: Record<string, string[]>;
}

function canonicalizeCycle(cycleNodes: string[]): string {
  // cycleNodes has no repeated tail element: e.g. [b, c, a] -> rotate so lexicographically smallest is first
  if (cycleNodes.length === 0) return '';
  let minIdx = 0;
  for (let i = 1; i < cycleNodes.length; i++) {
    if ((cycleNodes[i] ?? '') < (cycleNodes[minIdx] ?? '')) {
      minIdx = i;
    }
  }
  const rotated = [...cycleNodes.slice(minIdx), ...cycleNodes.slice(0, minIdx)];
  return rotated.join(' -> ');
}

/**
 * Detects all circular import dependencies across project files and returns
 * exact cycle chains (e.g. `['src/a.ts', 'src/b.ts', 'src/a.ts']`) (F123).
 */
export function detectCircularDependencies(
  files: Record<string, string>
): CircularDependencyReport {
  const fileIndex = buildFileIndex(files);
  const graph: Record<string, string[]> = {};

  for (const [filePath, content] of Object.entries(files)) {
    if (!/\.(ts|tsx|js|jsx|mts|mjs|vue)$/.test(filePath)) continue;
    const { script } = extractScriptBody(filePath, content);
    const imports = parseImports(script, 0);
    const deps = new Set<string>();
    for (const imp of imports) {
      if (imp.isTypeOnly) continue;
      const resolved = resolveImportPath(filePath, imp.specifier, fileIndex);
      if (resolved) deps.add(resolved);
    }
    graph[filePath] = [...deps].sort();
  }

  const seenCanonical = new Set<string>();
  const cycles: CircularDependency[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const stack: string[] = [];

  function dfs(node: string): void {
    visiting.add(node);
    stack.push(node);

    const neighbors = graph[node] ?? [];
    for (const next of neighbors) {
      if (visiting.has(next)) {
        const startIdx = stack.indexOf(next);
        if (startIdx !== -1) {
          const cycleBody = stack.slice(startIdx);
          const key = canonicalizeCycle(cycleBody);
          if (!seenCanonical.has(key)) {
            seenCanonical.add(key);
            cycles.push({
              cycle: [...cycleBody, next],
              length: cycleBody.length,
            });
          }
        }
      } else if (!visited.has(next)) {
        dfs(next);
      }
    }

    stack.pop();
    visiting.delete(node);
    visited.add(node);
  }

  for (const node of Object.keys(graph).sort()) {
    if (!visited.has(node)) {
      dfs(node);
    }
  }

  return {
    hasCycles: cycles.length > 0,
    cycles,
    graph,
  };
}

// ---------------------------------------------------------------------------
// F124 — Dead Code Detector (Unused Files & Unused Exports)
// ---------------------------------------------------------------------------

export interface UnusedExport {
  file: string;
  exportName: string;
  kind: ExportInfo['kind'];
  line: number;
}

export interface DeadCodeOptions {
  ignoreTestFiles?: boolean;
}

export interface DeadCodeReport {
  entryPoints: string[];
  reachableFiles: string[];
  unusedFiles: string[];
  unusedExports: UnusedExport[];
  summary: {
    totalFiles: number;
    reachableCount: number;
    unusedFileCount: number;
    unusedExportCount: number;
  };
}

/**
 * Detects unreachable project files and unused named exports starting from
 * the specified entry points (F124).
 */
export function detectDeadCode(
  files: Record<string, string>,
  entryPoints: string[],
  options: DeadCodeOptions = {}
): DeadCodeReport {
  const ignoreTestFiles = options.ignoreTestFiles ?? true;
  const fileIndex = buildFileIndex(files);

  const sourceFiles = Object.keys(files).filter((f) => {
    if (!/\.(ts|tsx|js|jsx|mts|mjs|vue)$/.test(f)) return false;
    if (ignoreTestFiles && /\.(test|spec)\.(ts|tsx|js|jsx|mts|mjs)$/.test(f)) return false;
    return true;
  });

  const resolvedEntries = entryPoints
    .map((e) => fileIndex.get(normalizePath(e)))
    .filter((e): e is string => Boolean(e));

  const reachable = new Set<string>();
  const queue = [...resolvedEntries];
  const importedSymbolsByTarget = new Map<string, Set<string>>();
  const wildcardImportedFiles = new Set<string>();

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (reachable.has(current)) continue;
    reachable.add(current);

    const content = files[current] ?? '';
    const { script } = extractScriptBody(current, content);
    const imports = parseImports(script, 0);

    for (const imp of imports) {
      const target = resolveImportPath(current, imp.specifier, fileIndex);
      if (!target) continue;

      if (!reachable.has(target)) {
        queue.push(target);
      }

      if (imp.namespaceName || imp.isStarExport) {
        wildcardImportedFiles.add(target);
      }

      const usedSet = importedSymbolsByTarget.get(target) ?? new Set<string>();
      if (imp.defaultName) usedSet.add('default');
      for (const name of imp.named) {
        usedSet.add(name);
      }
      importedSymbolsByTarget.set(target, usedSet);
    }
  }

  const unusedFiles = sourceFiles.filter((f) => !reachable.has(f)).sort();
  const entrySet = new Set(resolvedEntries);
  const unusedExports: UnusedExport[] = [];

  for (const file of [...reachable].sort()) {
    // Entry points' exports are public API by definition
    if (entrySet.has(file)) continue;
    if (wildcardImportedFiles.has(file)) continue;

    const usedSymbols = importedSymbolsByTarget.get(file) ?? new Set<string>();
    const declaredExports = parseExports(file, files[file] ?? '');

    for (const exp of declaredExports) {
      if (!usedSymbols.has(exp.name)) {
        unusedExports.push({
          file,
          exportName: exp.name,
          kind: exp.kind,
          line: exp.line,
        });
      }
    }
  }

  return {
    entryPoints: resolvedEntries,
    reachableFiles: [...reachable].sort(),
    unusedFiles,
    unusedExports,
    summary: {
      totalFiles: sourceFiles.length,
      reachableCount: reachable.size,
      unusedFileCount: unusedFiles.length,
      unusedExportCount: unusedExports.length,
    },
  };
}
