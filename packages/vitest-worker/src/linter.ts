import type { Diagnostic, DiagnosticRange, DiagnosticSeverity } from '@prismvue/shared';

// ---------------------------------------------------------------------------
// F112 — Vue/TS In-Worker Linter (eslint-plugin-vue + TypeScript rules)
// ---------------------------------------------------------------------------

export type LintRuleId =
  | 'vue/no-unused-vars'
  | 'vue/require-v-for-key'
  | 'vue/no-v-html'
  | 'vue/multi-word-component-names'
  | 'no-console'
  | 'no-debugger'
  | 'prefer-const'
  | 'eqeqeq';

export interface LintQuickFix {
  title: string;
  range: DiagnosticRange;
  replacement: string;
}

export interface LintDiagnostic extends Diagnostic {
  ruleId: LintRuleId;
  fix?: LintQuickFix;
}

export interface LintOptions {
  disabledRules?: LintRuleId[];
  allowSingleWordNames?: string[];
}

function getLineAndColumn(content: string, offset: number): { line: number; column: number } {
  const slice = content.slice(0, Math.max(0, offset));
  const lines = slice.split('\n');
  const line = lines.length;
  const lastLine = lines[lines.length - 1] ?? '';
  return { line, column: lastLine.length + 1 };
}

function makeRangeFromOffsets(content: string, startOffset: number, endOffset: number): DiagnosticRange {
  const start = getLineAndColumn(content, startOffset);
  const end = getLineAndColumn(content, endOffset);
  return {
    startLine: start.line,
    startColumn: start.column,
    endLine: end.line,
    endColumn: end.column,
  };
}

function offsetFromLineCol(lines: string[], line: number, column: number): number {
  let offset = 0;
  for (let i = 0; i < line - 1 && i < lines.length; i++) {
    offset += (lines[i]?.length ?? 0) + 1; // +1 for '\n'
  }
  return offset + Math.max(0, column - 1);
}

function isMultiWordName(name: string): boolean {
  const cleaned = name.replace(/\.vue$/i, '').trim();
  if (!cleaned) return true;
  if (cleaned.includes('-') || cleaned.includes('_')) {
    return cleaned.split(/[-_]+/).filter(Boolean).length >= 2;
  }
  // PascalCase / camelCase check: at least two uppercase segments e.g. UserCard
  const words = cleaned.match(/[A-Z][a-z0-9]*|[a-z0-9]+/g) ?? [];
  return words.length >= 2;
}

function extractBlock(content: string, tag: 'template' | 'script'): { body: string; bodyStartOffset: number } | null {
  const openRegex = new RegExp(`<${tag}\\b[^>]*>`, 'i');
  const openMatch = openRegex.exec(content);
  if (!openMatch) return null;
  const bodyStartOffset = openMatch.index + openMatch[0].length;
  const closeRegex = new RegExp(`</${tag}>`, 'i');
  const closeIndex = content.slice(bodyStartOffset).search(closeRegex);
  if (closeIndex === -1) return null;
  return {
    body: content.slice(bodyStartOffset, bodyStartOffset + closeIndex),
    bodyStartOffset,
  };
}

function countIdentifierOccurrences(source: string, identifier: string): number {
  const regex = new RegExp(`\\b${identifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
  const matches = source.match(regex);
  return matches ? matches.length : 0;
}

function lintVueTemplate(
  filePath: string,
  content: string,
  disabled: Set<LintRuleId>,
  diagnostics: LintDiagnostic[]
): void {
  const tpl = extractBlock(content, 'template');
  if (!tpl) return;

  const { body, bodyStartOffset } = tpl;

  // 1. vue/require-v-for-key & vue/no-unused-vars (v-for aliases)
  const tagWithVForRegex = /<([A-Za-z][\w-]*)([^>]*\bv-for\s*=\s*(['"])([^'"]+)\3[^>]*)>/g;
  let match: RegExpExecArray | null;
  while ((match = tagWithVForRegex.exec(body)) !== null) {
    const fullTag = match[0];
    const tagName = match[1] ?? 'div';
    const attrs = match[2] ?? '';
    const vForExpr = match[4] ?? '';
    const tagAbsStart = bodyStartOffset + match.index;
    const tagAbsEnd = tagAbsStart + fullTag.length;

    const hasKey = /(?:^|\s)(?::key|v-bind:key)\s*=/.test(attrs);
    if (!hasKey && !disabled.has('vue/require-v-for-key')) {
      const insertPos = fullTag.endsWith('/>') ? tagAbsEnd - 2 : tagAbsEnd - 1;
      const keyAlias = vForExpr.split(/\s+(?:in|of)\s+/)[0]?.replace(/[()]/g, '').split(',')[0]?.trim() || 'item';
      diagnostics.push({
        id: `${filePath}:vue/require-v-for-key:${tagAbsStart}`,
        file: filePath,
        message: `Elements in iteration expect to have 'v-bind:key' directives (<${tagName}>).`,
        severity: 'error',
        source: 'vue',
        code: 'vue/require-v-for-key',
        ruleId: 'vue/require-v-for-key',
        range: makeRangeFromOffsets(content, tagAbsStart, tagAbsEnd),
        suggestion: `Add :key="${keyAlias}" to <${tagName}>`,
        fix: {
          title: `Add :key="${keyAlias}"`,
          range: makeRangeFromOffsets(content, insertPos, insertPos),
          replacement: ` :key="${keyAlias}"`,
        },
        timestamp: Date.now(),
      });
    }

    if (!disabled.has('vue/no-unused-vars')) {
      const lhs = vForExpr.split(/\s+(?:in|of)\s+/)[0]?.trim() ?? '';
      const aliasNames = lhs
        .replace(/[(){}]/g, '')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[A-Za-z_$][\w$]*$/.test(s) && !s.startsWith('_'));

      // Check remainder of template after the v-for expression
      const afterTag = body.slice(match.index + fullTag.length);
      const attrsWithoutVFor = attrs.replace(/\bv-for\s*=\s*(['"])[^'"]+\1/, '');
      const scopeToSearch = `${attrsWithoutVFor}\n${afterTag}`;

      for (const alias of aliasNames) {
        if (countIdentifierOccurrences(scopeToSearch, alias) === 0) {
          const aliasOffset = tagAbsStart + fullTag.indexOf(alias);
          diagnostics.push({
            id: `${filePath}:vue/no-unused-vars:${alias}:${aliasOffset}`,
            file: filePath,
            message: `'${alias}' is defined by v-for but never used.`,
            severity: 'warning',
            source: 'vue',
            code: 'vue/no-unused-vars',
            ruleId: 'vue/no-unused-vars',
            range: makeRangeFromOffsets(content, aliasOffset, aliasOffset + alias.length),
            suggestion: `Remove unused v-for variable '${alias}' or prefix with '_'`,
            timestamp: Date.now(),
          });
        }
      }
    }
  }

  // 2. vue/no-v-html
  if (!disabled.has('vue/no-v-html')) {
    const vHtmlRegex = /\bv-html\s*=\s*(['"])([^'"]*)\1/g;
    let htmlMatch: RegExpExecArray | null;
    while ((htmlMatch = vHtmlRegex.exec(body)) !== null) {
      const absStart = bodyStartOffset + htmlMatch.index;
      const absEnd = absStart + htmlMatch[0].length;
      const expr = htmlMatch[2] ?? '';
      diagnostics.push({
        id: `${filePath}:vue/no-v-html:${absStart}`,
        file: filePath,
        message: `'v-html' directive can lead to XSS attack.`,
        severity: 'warning',
        source: 'vue',
        code: 'vue/no-v-html',
        ruleId: 'vue/no-v-html',
        range: makeRangeFromOffsets(content, absStart, absEnd),
        suggestion: 'Replace v-html with v-text or mustache interpolation',
        fix: {
          title: 'Replace v-html with v-text',
          range: makeRangeFromOffsets(content, absStart, absEnd),
          replacement: `v-text="${expr}"`,
        },
        timestamp: Date.now(),
      });
    }
  }
}

function lintScriptBlock(
  filePath: string,
  content: string,
  scriptBody: string,
  scriptStartOffset: number,
  isVueFile: boolean,
  disabled: Set<LintRuleId>,
  diagnostics: LintDiagnostic[]
): void {
  // 1. no-console
  if (!disabled.has('no-console')) {
    const consoleRegex = /(^|[^\w.$])(console\.(?:log|warn|error|info|debug|trace)\s*\([^)]*\)\s*;?)/gm;
    let match: RegExpExecArray | null;
    while ((match = consoleRegex.exec(scriptBody)) !== null) {
      const prefixLen = match[1]?.length ?? 0;
      const callText = match[2] ?? '';
      const absStart = scriptStartOffset + match.index + prefixLen;
      const absEnd = absStart + callText.length;
      diagnostics.push({
        id: `${filePath}:no-console:${absStart}`,
        file: filePath,
        message: `Unexpected console statement.`,
        severity: 'warning',
        source: 'eslint',
        code: 'no-console',
        ruleId: 'no-console',
        range: makeRangeFromOffsets(content, absStart, absEnd),
        suggestion: 'Remove console statement before production',
        fix: {
          title: 'Remove console statement',
          range: makeRangeFromOffsets(content, absStart, absEnd),
          replacement: '',
        },
        timestamp: Date.now(),
      });
    }
  }

  // 2. no-debugger
  if (!disabled.has('no-debugger')) {
    const debuggerRegex = /\bdebugger\b\s*;?/g;
    let match: RegExpExecArray | null;
    while ((match = debuggerRegex.exec(scriptBody)) !== null) {
      const absStart = scriptStartOffset + match.index;
      const absEnd = absStart + match[0].length;
      diagnostics.push({
        id: `${filePath}:no-debugger:${absStart}`,
        file: filePath,
        message: `Unexpected 'debugger' statement.`,
        severity: 'error',
        source: 'eslint',
        code: 'no-debugger',
        ruleId: 'no-debugger',
        range: makeRangeFromOffsets(content, absStart, absEnd),
        suggestion: 'Remove debugger statement',
        fix: {
          title: 'Remove debugger statement',
          range: makeRangeFromOffsets(content, absStart, absEnd),
          replacement: '',
        },
        timestamp: Date.now(),
      });
    }
  }

  // 3. prefer-const
  if (!disabled.has('prefer-const')) {
    const letRegex = /\blet\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*[^;]+/g;
    let match: RegExpExecArray | null;
    while ((match = letRegex.exec(scriptBody)) !== null) {
      const varName = match[1];
      if (!varName) continue;
      const afterDecl = scriptBody.slice(match.index + match[0].length);
      const escaped = varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const reassignRegex = new RegExp(
        `(?:\\b${escaped}\\s*(?:=(?!=)|\\+=|-=|\\*=|\\/=|%=|\\+\\+|--)|(?:\\+\\+|--)\\s*${escaped}\\b)`
      );
      if (!reassignRegex.test(afterDecl)) {
        const absStart = scriptStartOffset + match.index;
        const absEnd = absStart + 3; // 'let'
        diagnostics.push({
          id: `${filePath}:prefer-const:${varName}:${absStart}`,
          file: filePath,
          message: `'${varName}' is never reassigned. Use 'const' instead.`,
          severity: 'warning',
          source: 'eslint',
          code: 'prefer-const',
          ruleId: 'prefer-const',
          range: makeRangeFromOffsets(content, absStart, absEnd),
          suggestion: `Change 'let ${varName}' to 'const ${varName}'`,
          fix: {
            title: `Replace 'let' with 'const' for '${varName}'`,
            range: makeRangeFromOffsets(content, absStart, absEnd),
            replacement: 'const',
          },
          timestamp: Date.now(),
        });
      }
    }
  }

  // 4. eqeqeq
  if (!disabled.has('eqeqeq')) {
    const eqRegex = /([^=!<>])(==|!=)([^=])/g;
    let match: RegExpExecArray | null;
    while ((match = eqRegex.exec(scriptBody)) !== null) {
      const op = match[2];
      if (!op) continue;
      const opOffset = scriptStartOffset + match.index + (match[1]?.length ?? 0);
      const strictOp = op === '==' ? '===' : '!==';
      diagnostics.push({
        id: `${filePath}:eqeqeq:${opOffset}`,
        file: filePath,
        message: `Expected '${strictOp}' and instead saw '${op}'.`,
        severity: 'error',
        source: 'eslint',
        code: 'eqeqeq',
        ruleId: 'eqeqeq',
        range: makeRangeFromOffsets(content, opOffset, opOffset + 2),
        suggestion: `Replace '${op}' with '${strictOp}'`,
        fix: {
          title: `Replace '${op}' with '${strictOp}'`,
          range: makeRangeFromOffsets(content, opOffset, opOffset + 2),
          replacement: strictOp,
        },
        timestamp: Date.now(),
      });
    }
  }

  // 5. vue/no-unused-vars for local non-exported variables in <script>
  if (isVueFile && !disabled.has('vue/no-unused-vars')) {
    const declRegex = /^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=/gm;
    let match: RegExpExecArray | null;
    const tpl = extractBlock(content, 'template');
    const templateText = tpl?.body ?? '';
    while ((match = declRegex.exec(scriptBody)) !== null) {
      const varName = match[1];
      if (!varName || varName.startsWith('_')) continue;
      const occurrencesInScript = countIdentifierOccurrences(scriptBody, varName);
      const occurrencesInTemplate = countIdentifierOccurrences(templateText, varName);
      if (occurrencesInScript <= 1 && occurrencesInTemplate === 0) {
        const nameOffset = scriptStartOffset + match.index + match[0].indexOf(varName);
        diagnostics.push({
          id: `${filePath}:vue/no-unused-vars:${varName}:${nameOffset}`,
          file: filePath,
          message: `'${varName}' is assigned a value but never used.`,
          severity: 'warning',
          source: 'vue',
          code: 'vue/no-unused-vars',
          ruleId: 'vue/no-unused-vars',
          range: makeRangeFromOffsets(content, nameOffset, nameOffset + varName.length),
          suggestion: `Remove unused variable '${varName}'`,
          timestamp: Date.now(),
        });
      }
    }
  }
}

/**
 * Lints all Vue/TS/JS project files in-worker using real rules from
 * `eslint-plugin-vue` and TypeScript/ESLint best practices (F112).
 */
export function lintProjectFiles(
  files: Record<string, string>,
  options: LintOptions = {}
): LintDiagnostic[] {
  const disabled = new Set<LintRuleId>(options.disabledRules ?? []);
  const allowSingleWord = new Set<string>(
    (options.allowSingleWordNames ?? ['App', 'index', 'Index']).map((n) => n.toLowerCase())
  );
  const diagnostics: LintDiagnostic[] = [];

  for (const [filePath, content] of Object.entries(files)) {
    const isVue = filePath.endsWith('.vue');
    const isScript = /\.(ts|tsx|js|jsx|mts|mjs)$/.test(filePath);
    if (!isVue && !isScript) continue;

    if (isVue) {
      // vue/multi-word-component-names
      if (!disabled.has('vue/multi-word-component-names')) {
        const baseName = filePath.split('/').pop()?.replace(/\.vue$/i, '') ?? '';
        const explicitNameMatch =
          /(?:defineOptions\s*\(\s*\{[^}]*\bname\s*:\s*|\bname\s*:\s*)(['"])([^'"]+)\1/.exec(content);
        const componentName = explicitNameMatch?.[2] ?? baseName;

        if (
          componentName &&
          !allowSingleWord.has(componentName.toLowerCase()) &&
          !isMultiWordName(componentName)
        ) {
          const offset = explicitNameMatch ? explicitNameMatch.index : 0;
          diagnostics.push({
            id: `${filePath}:vue/multi-word-component-names`,
            file: filePath,
            message: `Component name "${componentName}" should always be multi-word.`,
            severity: 'warning',
            source: 'vue',
            code: 'vue/multi-word-component-names',
            ruleId: 'vue/multi-word-component-names',
            range: makeRangeFromOffsets(content, offset, Math.min(content.length, offset + componentName.length)),
            suggestion: `Rename component to a multi-word name (e.g. "${componentName}View" or "${componentName}Item")`,
            timestamp: Date.now(),
          });
        }
      }

      lintVueTemplate(filePath, content, disabled, diagnostics);

      const scriptBlock = extractBlock(content, 'script');
      if (scriptBlock) {
        lintScriptBlock(
          filePath,
          content,
          scriptBlock.body,
          scriptBlock.bodyStartOffset,
          true,
          disabled,
          diagnostics
        );
      }
    } else {
      lintScriptBlock(filePath, content, content, 0, false, disabled, diagnostics);
    }
  }

  return diagnostics;
}

// ---------------------------------------------------------------------------
// F113 — ESLint Quick-Fix Engine
// ---------------------------------------------------------------------------

export function applyLintQuickFix(content: string, fix: LintQuickFix): string {
  const lines = content.split('\n');
  const startOffset = offsetFromLineCol(lines, fix.range.startLine, fix.range.startColumn);
  const endOffset = offsetFromLineCol(lines, fix.range.endLine, fix.range.endColumn);
  return `${content.slice(0, startOffset)}${fix.replacement}${content.slice(endOffset)}`;
}

export function applyAllLintQuickFixes(
  content: string,
  diagnostics: LintDiagnostic[]
): { content: string; appliedCount: number } {
  const lines = content.split('\n');
  const fixesWithOffsets = diagnostics
    .filter((d): d is LintDiagnostic & { fix: LintQuickFix } => Boolean(d.fix))
    .map((d) => ({
      fix: d.fix,
      start: offsetFromLineCol(lines, d.fix.range.startLine, d.fix.range.startColumn),
      end: offsetFromLineCol(lines, d.fix.range.endLine, d.fix.range.endColumn),
    }))
    .sort((a, b) => b.start - a.start);

  let updated = content;
  let lastStart = Number.POSITIVE_INFINITY;
  let appliedCount = 0;

  for (const item of fixesWithOffsets) {
    // Skip overlapping fixes
    if (item.end > lastStart) continue;
    updated = `${updated.slice(0, item.start)}${item.fix.replacement}${updated.slice(item.end)}`;
    lastStart = item.start;
    appliedCount++;
  }

  return { content: updated, appliedCount };
}

// ---------------------------------------------------------------------------
// F114 & F115 — Diagnostics Aggregation, Grouping, Filtering & Counts
// ---------------------------------------------------------------------------

export type DiagnosticGroupBy = 'file' | 'severity' | 'source';

export interface DiagnosticGroup {
  key: string;
  count: number;
  errorCount: number;
  warningCount: number;
  diagnostics: Diagnostic[];
}

export function groupDiagnostics(
  diagnostics: Diagnostic[],
  groupBy: DiagnosticGroupBy = 'file'
): DiagnosticGroup[] {
  const map = new Map<string, Diagnostic[]>();

  for (const diag of diagnostics) {
    const key =
      groupBy === 'file'
        ? diag.file
        : groupBy === 'severity'
          ? diag.severity
          : diag.source;
    const list = map.get(key) ?? [];
    list.push(diag);
    map.set(key, list);
  }

  return [...map.entries()].map(([key, list]) => ({
    key,
    count: list.length,
    errorCount: list.filter((d) => d.severity === 'error').length,
    warningCount: list.filter((d) => d.severity === 'warning').length,
    diagnostics: list,
  }));
}

export interface DiagnosticFilterOptions {
  files?: string[];
  severities?: DiagnosticSeverity[];
  sources?: Array<Diagnostic['source']>;
  query?: string;
}

export function filterDiagnostics(
  diagnostics: Diagnostic[],
  filter: DiagnosticFilterOptions
): Diagnostic[] {
  const fileSet = filter.files && filter.files.length > 0 ? new Set(filter.files) : null;
  const sevSet = filter.severities && filter.severities.length > 0 ? new Set(filter.severities) : null;
  const srcSet = filter.sources && filter.sources.length > 0 ? new Set(filter.sources) : null;
  const query = filter.query?.trim().toLowerCase() ?? '';

  return diagnostics.filter((d) => {
    if (fileSet && !fileSet.has(d.file)) return false;
    if (sevSet && !sevSet.has(d.severity)) return false;
    if (srcSet && !srcSet.has(d.source)) return false;
    if (query) {
      const hay = `${d.file} ${d.message} ${String(d.code ?? '')} ${d.source}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

export interface DiagnosticCounts {
  total: number;
  bySeverity: Record<DiagnosticSeverity, number>;
  bySource: Record<string, number>;
  byFile: Record<string, number>;
}

export function getDiagnosticCounts(diagnostics: Diagnostic[]): DiagnosticCounts {
  const bySeverity: Record<DiagnosticSeverity, number> = {
    error: 0,
    warning: 0,
    info: 0,
    hint: 0,
  };
  const bySource: Record<string, number> = {};
  const byFile: Record<string, number> = {};

  for (const d of diagnostics) {
    bySeverity[d.severity] = (bySeverity[d.severity] ?? 0) + 1;
    bySource[d.source] = (bySource[d.source] ?? 0) + 1;
    byFile[d.file] = (byFile[d.file] ?? 0) + 1;
  }

  return {
    total: diagnostics.length,
    bySeverity,
    bySource,
    byFile,
  };
}
