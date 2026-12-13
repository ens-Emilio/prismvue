/**
 * Phase 3 — Preprocessors & Style/JSX Engines (F055, F056, F057, F058, F059)
 * - F055: SCSS/Sass preprocessor + PostCSS pipeline in-browser
 * - F056: Tailwind CSS JIT engine + autocomplete class list
 * - F057: UnoCSS on-demand engine with utility rules and shortcuts
 * - F058: CSS Modules (<style module>) and v-bind() in <style>
 * - F059: JSX/TSX transpiler to Vue h()
 */

// ---------------------------------------------------------------------------
// F055: SCSS/Sass Preprocessor & PostCSS Pipeline
// ---------------------------------------------------------------------------

export interface ScssCompileOptions {
  /** Virtual project files used to resolve @use and @import statements */
  files?: Record<string, string>;
  /** Current file path for relative @use/@import resolution */
  filename?: string;
}

export interface ScssCompileResult {
  css: string;
  variables: Record<string, string>;
  mixins: string[];
  resolvedImports: string[];
}

export interface PostCssPlugin {
  name: string;
  transform: (css: string) => string;
}

export interface PostCssResult {
  css: string;
  appliedPlugins: string[];
}

function stripScssLineComments(source: string): string {
  // Preserve URLs like http:// or https:// while removing // comments
  return source
    .split('\n')
    .map((line) => {
      let inSingle = false;
      let inDouble = false;
      for (let i = 0; i < line.length - 1; i++) {
        const ch = line[i];
        if (ch === "'" && !inDouble) inSingle = !inSingle;
        else if (ch === '"' && !inSingle) inDouble = !inDouble;
        else if (!inSingle && !inDouble && ch === '/' && line[i + 1] === '/') {
          return line.slice(0, i);
        }
      }
      return line;
    })
    .join('\n');
}

function resolveScssImportPath(
  importPath: string,
  files: Record<string, string>,
  currentFilename?: string
): string | null {
  const clean = importPath.replace(/^['"]|['"]$/g, '');
  const baseDir = currentFilename
    ? currentFilename.slice(0, Math.max(0, currentFilename.lastIndexOf('/')))
    : '';

  const candidates: string[] = [];
  const joined = clean.startsWith('/') ? clean : baseDir ? `${baseDir}/${clean}` : clean;
  const normalized = joined.replace(/\/\.\//g, '/').replace(/^\.\//, '');

  const variants = [
    normalized,
    `${normalized}.scss`,
    `${normalized}.sass`,
    `${normalized}.css`,
    clean,
    `${clean}.scss`,
  ];

  // Also check SCSS partial naming convention (_filename.scss)
  for (const v of [...variants]) {
    const slashIdx = v.lastIndexOf('/');
    const partial =
      slashIdx >= 0 ? `${v.slice(0, slashIdx + 1)}_${v.slice(slashIdx + 1)}` : `_${v}`;
    variants.push(partial);
  }

  for (const candidate of variants) {
    if (candidate in files) {
      candidates.push(candidate);
      break;
    }
    const withLeadingSlash = candidate.startsWith('/') ? candidate : `/${candidate}`;
    if (withLeadingSlash in files) {
      candidates.push(withLeadingSlash);
      break;
    }
    const withoutLeadingSlash = candidate.replace(/^\//, '');
    if (withoutLeadingSlash in files) {
      candidates.push(withoutLeadingSlash);
      break;
    }
  }

  return candidates[0] ?? null;
}

interface ParsedMixin {
  name: string;
  params: Array<{ name: string; defaultValue?: string }>;
  body: string;
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of input) {
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function findMatchingBrace(source: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function expandScssImports(
  source: string,
  files: Record<string, string>,
  filename: string | undefined,
  resolvedImports: string[],
  visited: Set<string>
): string {
  const importRegex = /@(?:use|import)\s+(['"][^'"]+['"])(?:\s+as\s+([a-zA-Z0-9_*-]+))?\s*;/g;
  return source.replace(importRegex, (match, rawPath: string, namespace?: string) => {
    const resolved = resolveScssImportPath(rawPath, files, filename);
    if (!resolved || visited.has(resolved)) {
      return resolved ? '' : match;
    }
    visited.add(resolved);
    resolvedImports.push(resolved);
    const importedContent = files[resolved] ?? '';
    const expanded = expandScssImports(importedContent, files, resolved, resolvedImports, visited);
    if (namespace && namespace !== '*') {
      // Prefix variables with namespace. for basic @use ... as ns support
      return expanded.replace(/\$([a-zA-Z0-9_-]+)/g, `$${namespace}.$1`);
    }
    return expanded;
  });
}

function extractMixins(source: string, mixins: Map<string, ParsedMixin>): string {
  let result = '';
  let idx = 0;
  while (idx < source.length) {
    const mixinStart = source.indexOf('@mixin', idx);
    if (mixinStart === -1) {
      result += source.slice(idx);
      break;
    }
    result += source.slice(idx, mixinStart);
    const openBrace = source.indexOf('{', mixinStart);
    if (openBrace === -1) {
      result += source.slice(mixinStart);
      break;
    }
    const closeBrace = findMatchingBrace(source, openBrace);
    if (closeBrace === -1) {
      result += source.slice(mixinStart);
      break;
    }
    const header = source.slice(mixinStart + 6, openBrace).trim();
    const headerMatch = /^([a-zA-Z0-9_-]+)(?:\(([^)]*)\))?/.exec(header);
    if (headerMatch && headerMatch[1]) {
      const name = headerMatch[1];
      const rawParams = headerMatch[2]?.trim() ?? '';
      const params = rawParams
        ? splitTopLevelCommas(rawParams).map((p) => {
            const [pName, pDef] = p.split(':').map((s) => s.trim());
            return { name: pName ?? '', defaultValue: pDef };
          })
        : [];
      const body = source.slice(openBrace + 1, closeBrace).trim();
      mixins.set(name, { name, params, body });
    }
    idx = closeBrace + 1;
  }
  return result;
}

function expandIncludes(source: string, mixins: Map<string, ParsedMixin>): string {
  return source.replace(/@include\s+([a-zA-Z0-9_-]+)(?:\(([^)]*)\))?\s*;/g, (match, name: string, rawArgs?: string) => {
    const mixin = mixins.get(name);
    if (!mixin) return match;
    let body = mixin.body;
    const args = rawArgs ? splitTopLevelCommas(rawArgs) : [];
    mixin.params.forEach((param, i) => {
      const val = args[i] ?? param.defaultValue ?? '';
      if (param.name) {
        const escaped = param.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        body = body.replace(new RegExp(escaped, 'g'), val);
      }
    });
    return body;
  });
}

function extractAndSubstituteVariables(
  source: string,
  variables: Record<string, string>
): string {
  // Extract variable declarations ($var: value;)
  const withoutDecls = source.replace(
    /(\$[a-zA-Z0-9_.-]+)\s*:\s*([^;{}]+?)\s*(!default)?\s*;/g,
    (_match, varName: string, rawVal: string, isDefault?: string) => {
      const trimmedVal = rawVal.trim();
      if (isDefault && varName in variables) {
        return '';
      }
      variables[varName] = trimmedVal;
      return '';
    }
  );

  // Resolve variable references inside variable values (multi-pass)
  for (let pass = 0; pass < 3; pass++) {
    for (const [k, v] of Object.entries(variables)) {
      let next = v;
      for (const [refK, refV] of Object.entries(variables)) {
        if (refK !== k && next.includes(refK)) {
          next = next.split(refK).join(refV);
        }
      }
      variables[k] = next;
    }
  }

  // Substitute in CSS body (longest variable names first to avoid prefix collisions)
  let output = withoutDecls;
  const sortedNames = Object.keys(variables).sort((a, b) => b.length - a.length);
  for (const name of sortedNames) {
    const val = variables[name];
    if (val !== undefined) {
      output = output.split(name).join(val);
    }
  }
  return output;
}

function combineSelectors(parents: string[], children: string[]): string[] {
  if (parents.length === 0) return children;
  const result: string[] = [];
  for (const parent of parents) {
    for (const child of children) {
      if (child.includes('&')) {
        result.push(child.replace(/&/g, parent));
      } else {
        result.push(`${parent} ${child}`);
      }
    }
  }
  return result;
}

function flattenNestedBlocks(source: string, parentSelectors: string[] = []): string {
  const rules: string[] = [];
  const declarations: string[] = [];
  let i = 0;

  while (i < source.length) {
    // Skip whitespace
    while (i < source.length && /\s/.test(source[i] ?? '')) i++;
    if (i >= source.length) break;

    // Skip block comments
    if (source[i] === '/' && source[i + 1] === '*') {
      const endComment = source.indexOf('*/', i + 2);
      i = endComment === -1 ? source.length : endComment + 2;
      continue;
    }

    // Find next ; or {
    let nextSemi = -1;
    let nextBrace = -1;
    for (let j = i; j < source.length; j++) {
      if (source[j] === ';' && nextSemi === -1) nextSemi = j;
      if (source[j] === '{' && nextBrace === -1) nextBrace = j;
      if (nextSemi !== -1 && nextBrace !== -1) break;
    }

    if (nextBrace !== -1 && (nextSemi === -1 || nextBrace < nextSemi)) {
      const header = source.slice(i, nextBrace).trim();
      const closeBrace = findMatchingBrace(source, nextBrace);
      if (closeBrace === -1) break;
      const body = source.slice(nextBrace + 1, closeBrace);

      if (header.startsWith('@media') || header.startsWith('@supports') || header.startsWith('@layer')) {
        const inner = flattenNestedBlocks(body, parentSelectors);
        if (inner.trim()) {
          rules.push(`${header} {\n${inner}\n}`);
        }
      } else if (header.startsWith('@keyframes') || header.startsWith('@font-face')) {
        rules.push(`${header} {\n${body.trim()}\n}`);
      } else {
        const childSelectors = splitTopLevelCommas(header);
        const combined = combineSelectors(parentSelectors, childSelectors);
        const nestedCss = flattenNestedBlocks(body, combined);
        if (nestedCss.trim()) {
          rules.push(nestedCss);
        }
      }

      i = closeBrace + 1;
    } else if (nextSemi !== -1) {
      const decl = source.slice(i, nextSemi).trim();
      if (decl) declarations.push(decl);
      i = nextSemi + 1;
    } else {
      const rest = source.slice(i).trim();
      if (rest) declarations.push(rest);
      break;
    }
  }

  const outputParts: string[] = [];
  if (declarations.length > 0 && parentSelectors.length > 0) {
    outputParts.push(`${parentSelectors.join(', ')} {\n  ${declarations.join(';\n  ')};\n}`);
  } else if (declarations.length > 0) {
    outputParts.push(declarations.map((d) => `${d};`).join('\n'));
  }
  if (rules.length > 0) {
    outputParts.push(rules.join('\n'));
  }

  return outputParts.join('\n');
}

/**
 * F055: Compile SCSS/Sass to CSS in-browser (variables, nesting, mixins, @use/@import).
 */
export function compileScss(source: string, options: ScssCompileOptions = {}): ScssCompileResult {
  const files = options.files ?? {};
  const resolvedImports: string[] = [];
  const visited = new Set<string>();
  const mixins = new Map<string, ParsedMixin>();
  const variables: Record<string, string> = {};

  let working = stripScssLineComments(source);
  working = expandScssImports(working, files, options.filename, resolvedImports, visited);
  working = stripScssLineComments(working);
  working = extractMixins(working, mixins);
  working = expandIncludes(working, mixins);
  working = extractAndSubstituteVariables(working, variables);
  const css = flattenNestedBlocks(working).trim();

  return {
    css,
    variables,
    mixins: Array.from(mixins.keys()),
    resolvedImports,
  };
}

/** Built-in autoprefixer PostCSS plugin for common browser-prefixed properties */
export const autoprefixerPlugin: PostCssPlugin = {
  name: 'autoprefixer',
  transform(css: string): string {
    const prefixMap: Array<[RegExp, string]> = [
      [/(\buser-select\s*:\s*[^;]+;)/g, '-webkit-$1 $1'],
      [/(\bbackdrop-filter\s*:\s*[^;]+;)/g, '-webkit-$1 $1'],
      [/(\bappearance\s*:\s*[^;]+;)/g, '-webkit-$1 $1'],
      [/(\bhyphens\s*:\s*[^;]+;)/g, '-webkit-$1 $1'],
    ];
    let result = css;
    for (const [regex, replacement] of prefixMap) {
      result = result.replace(regex, replacement);
    }
    return result;
  },
};

/** Built-in CSS nesting flattening PostCSS plugin */
export const postcssNestingPlugin: PostCssPlugin = {
  name: 'postcss-nesting',
  transform(css: string): string {
    return flattenNestedBlocks(css).trim();
  },
};

/**
 * F055: Run an in-browser PostCSS pipeline over CSS.
 */
export function runPostCssPipeline(
  css: string,
  plugins: PostCssPlugin[] = [postcssNestingPlugin, autoprefixerPlugin]
): PostCssResult {
  let output = css;
  const appliedPlugins: string[] = [];
  for (const plugin of plugins) {
    output = plugin.transform(output);
    appliedPlugins.push(plugin.name);
  }
  return { css: output, appliedPlugins };
}

// ---------------------------------------------------------------------------
// F056: Tailwind CSS JIT Engine + Autocomplete
// ---------------------------------------------------------------------------

const TAILWIND_COLORS: Record<string, string> = {
  white: '#ffffff',
  black: '#000000',
  transparent: 'transparent',
  current: 'currentColor',
  'slate-50': '#f8fafc',
  'slate-100': '#f1f5f9',
  'slate-200': '#e2e8f0',
  'slate-400': '#94a3b8',
  'slate-500': '#64748b',
  'slate-700': '#334155',
  'slate-800': '#1e293b',
  'slate-900': '#0f172a',
  'gray-100': '#f3f4f6',
  'gray-200': '#e5e7eb',
  'gray-500': '#6b7280',
  'gray-700': '#374151',
  'gray-800': '#1f2937',
  'gray-900': '#111827',
  'red-500': '#ef4444',
  'red-600': '#dc2626',
  'orange-500': '#f97316',
  'amber-500': '#f59e0b',
  'yellow-400': '#facc15',
  'green-500': '#22c55e',
  'green-600': '#16a34a',
  'emerald-500': '#10b981',
  'teal-500': '#14b8a6',
  'cyan-500': '#06b6d4',
  'sky-500': '#0ea5e9',
  'blue-500': '#3b82f6',
  'blue-600': '#2563eb',
  'blue-700': '#1d4ed8',
  'indigo-500': '#6366f1',
  'indigo-600': '#4f46e5',
  'violet-500': '#8b5cf6',
  'purple-500': '#a855f7',
  'pink-500': '#ec4899',
  'rose-500': '#f43f5e',
};

const SPACING_SCALE = (token: string): string | null => {
  if (token === 'px') return '1px';
  if (token === 'auto') return 'auto';
  if (token === 'full') return '100%';
  if (token === 'screen') return '100vw';
  if (token.startsWith('[') && token.endsWith(']')) {
    return token.slice(1, -1).replace(/_/g, ' ');
  }
  const num = Number(token);
  if (!Number.isNaN(num) && token !== '') {
    return `${num * 0.25}rem`;
  }
  const fractionMatch = /^(\d+)\/(\d+)$/.exec(token);
  if (fractionMatch && fractionMatch[1] && fractionMatch[2]) {
    const pct = (Number(fractionMatch[1]) / Number(fractionMatch[2])) * 100;
    return `${Number(pct.toFixed(4))}%`;
  }
  return null;
};

const STATIC_UTILITIES: Record<string, string> = {
  flex: 'display: flex;',
  'inline-flex': 'display: inline-flex;',
  grid: 'display: grid;',
  block: 'display: block;',
  'inline-block': 'display: inline-block;',
  inline: 'display: inline;',
  hidden: 'display: none;',
  'flex-row': 'flex-direction: row;',
  'flex-col': 'flex-direction: column;',
  'flex-wrap': 'flex-wrap: wrap;',
  'flex-1': 'flex: 1 1 0%;',
  'items-start': 'align-items: flex-start;',
  'items-center': 'align-items: center;',
  'items-end': 'align-items: flex-end;',
  'items-stretch': 'align-items: stretch;',
  'justify-start': 'justify-content: flex-start;',
  'justify-center': 'justify-content: center;',
  'justify-end': 'justify-content: flex-end;',
  'justify-between': 'justify-content: space-between;',
  'justify-around': 'justify-content: space-around;',
  relative: 'position: relative;',
  absolute: 'position: absolute;',
  fixed: 'position: fixed;',
  sticky: 'position: sticky;',
  'inset-0': 'inset: 0px;',
  'overflow-hidden': 'overflow: hidden;',
  'overflow-auto': 'overflow: auto;',
  'font-thin': 'font-weight: 100;',
  'font-normal': 'font-weight: 400;',
  'font-medium': 'font-weight: 500;',
  'font-semibold': 'font-weight: 600;',
  'font-bold': 'font-weight: 700;',
  'text-xs': 'font-size: 0.75rem; line-height: 1rem;',
  'text-sm': 'font-size: 0.875rem; line-height: 1.25rem;',
  'text-base': 'font-size: 1rem; line-height: 1.5rem;',
  'text-lg': 'font-size: 1.125rem; line-height: 1.75rem;',
  'text-xl': 'font-size: 1.25rem; line-height: 1.75rem;',
  'text-2xl': 'font-size: 1.5rem; line-height: 2rem;',
  'text-3xl': 'font-size: 1.875rem; line-height: 2.25rem;',
  'text-left': 'text-align: left;',
  'text-center': 'text-align: center;',
  'text-right': 'text-align: right;',
  underline: 'text-decoration-line: underline;',
  uppercase: 'text-transform: uppercase;',
  lowercase: 'text-transform: lowercase;',
  capitalize: 'text-transform: capitalize;',
  border: 'border-width: 1px;',
  'border-0': 'border-width: 0px;',
  'border-2': 'border-width: 2px;',
  'border-4': 'border-width: 4px;',
  rounded: 'border-radius: 0.25rem;',
  'rounded-sm': 'border-radius: 0.125rem;',
  'rounded-md': 'border-radius: 0.375rem;',
  'rounded-lg': 'border-radius: 0.5rem;',
  'rounded-xl': 'border-radius: 0.75rem;',
  'rounded-2xl': 'border-radius: 1rem;',
  'rounded-full': 'border-radius: 9999px;',
  shadow: 'box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1);',
  'shadow-sm': 'box-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.05);',
  'shadow-md': 'box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);',
  'shadow-lg': 'box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1);',
  'cursor-pointer': 'cursor: pointer;',
  transition: 'transition-property: color, background-color, border-color, opacity, box-shadow, transform; transition-duration: 150ms;',
  'select-none': 'user-select: none;',
  'w-full': 'width: 100%;',
  'h-full': 'height: 100%;',
  'min-h-screen': 'min-height: 100vh;',
};

const BREAKPOINTS: Record<string, string> = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
  '2xl': '1536px',
};

function escapeCssSelector(className: string): string {
  return className.replace(/([:[\]/#.%!])/g, '\\$1');
}

function resolveColorToken(token: string): string | null {
  if (token in TAILWIND_COLORS) {
    return TAILWIND_COLORS[token] ?? null;
  }
  if (token.startsWith('[') && token.endsWith(']')) {
    return token.slice(1, -1);
  }
  return null;
}

function resolveBaseUtilityDeclaration(utility: string): string | null {
  if (utility in STATIC_UTILITIES) {
    return STATIC_UTILITIES[utility] ?? null;
  }

  // Spacing utilities
  const spacingPrefixes: Record<string, string[]> = {
    'p-': ['padding'],
    'px-': ['padding-left', 'padding-right'],
    'py-': ['padding-top', 'padding-bottom'],
    'pt-': ['padding-top'],
    'pr-': ['padding-right'],
    'pb-': ['padding-bottom'],
    'pl-': ['padding-left'],
    'm-': ['margin'],
    'mx-': ['margin-left', 'margin-right'],
    'my-': ['margin-top', 'margin-bottom'],
    'mt-': ['margin-top'],
    'mr-': ['margin-right'],
    'mb-': ['margin-bottom'],
    'ml-': ['margin-left'],
    'gap-': ['gap'],
    'w-': ['width'],
    'h-': ['height'],
    'min-w-': ['min-width'],
    'max-w-': ['max-width'],
    'min-h-': ['min-height'],
    'max-h-': ['max-height'],
  };

  for (const [prefix, props] of Object.entries(spacingPrefixes)) {
    if (utility.startsWith(prefix)) {
      const val = SPACING_SCALE(utility.slice(prefix.length));
      if (val) {
        return props.map((prop) => `${prop}: ${val};`).join(' ');
      }
    }
  }

  // Color utilities
  if (utility.startsWith('bg-')) {
    const color = resolveColorToken(utility.slice(3));
    if (color) return `background-color: ${color};`;
  }
  if (utility.startsWith('text-')) {
    const rest = utility.slice(5);
    const color = resolveColorToken(rest);
    if (color) return `color: ${color};`;
    if (rest.startsWith('[') && rest.endsWith(']')) {
      return `font-size: ${rest.slice(1, -1)};`;
    }
  }
  if (utility.startsWith('border-')) {
    const color = resolveColorToken(utility.slice(7));
    if (color) return `border-color: ${color};`;
  }

  // Grid columns
  const gridCols = /^grid-cols-(\d+)$/.exec(utility);
  if (gridCols && gridCols[1]) {
    return `grid-template-columns: repeat(${gridCols[1]}, minmax(0, 1fr));`;
  }

  // Opacity
  const opacityMatch = /^opacity-(\d+)$/.exec(utility);
  if (opacityMatch && opacityMatch[1]) {
    return `opacity: ${Number(opacityMatch[1]) / 100};`;
  }

  // Z-index
  const zMatch = /^z-(\d+)$/.exec(utility);
  if (zMatch && zMatch[1]) {
    return `z-index: ${zMatch[1]};`;
  }

  return null;
}

export function extractClassTokens(code: string): string[] {
  const tokens = new Set<string>();
  const attrRegex = /(?:class|className)\s*=\s*(?:"([^"]+)"|'([^']+)'|`([^`]+)`)/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(code)) !== null) {
    const raw = match[1] ?? match[2] ?? match[3] ?? '';
    for (const token of raw.split(/\s+/)) {
      const trimmed = token.trim();
      if (trimmed) tokens.add(trimmed);
    }
  }
  // Also capture string literals inside :class="[...]" or :class="{ 'foo': cond }"
  const dynamicClassRegex = /:class\s*=\s*"([^"]+)"/g;
  while ((match = dynamicClassRegex.exec(code)) !== null) {
    const expr = match[1] ?? '';
    const strLiteralRegex = /'([^']+)'/g;
    let strMatch: RegExpExecArray | null;
    while ((strMatch = strLiteralRegex.exec(expr)) !== null) {
      for (const token of (strMatch[1] ?? '').split(/\s+/)) {
        if (token.trim()) tokens.add(token.trim());
      }
    }
  }
  return Array.from(tokens);
}

export interface TailwindJitResult {
  css: string;
  matchedClasses: string[];
  unmatchedClasses: string[];
}

export const TAILWIND_AUTOCOMPLETE_CLASSES: string[] = [
  ...Object.keys(STATIC_UTILITIES),
  'p-1', 'p-2', 'p-3', 'p-4', 'p-6', 'p-8',
  'px-2', 'px-3', 'px-4', 'px-6',
  'py-1', 'py-2', 'py-3', 'py-4',
  'm-1', 'm-2', 'm-4', 'mx-auto', 'my-4', 'mt-2', 'mt-4', 'mb-2', 'mb-4',
  'gap-1', 'gap-2', 'gap-3', 'gap-4', 'gap-6',
  'w-4', 'w-8', 'w-12', 'w-1/2', 'w-full',
  'h-4', 'h-8', 'h-12', 'h-full', 'h-screen',
  'grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4',
  'opacity-0', 'opacity-50', 'opacity-75', 'opacity-100',
  'z-10', 'z-20', 'z-50',
  ...Object.keys(TAILWIND_COLORS).flatMap((c) => [`bg-${c}`, `text-${c}`, `border-${c}`]),
];

export function getTailwindCompletions(prefix: string, limit = 25): string[] {
  const normalized = prefix.trim().toLowerCase();
  if (!normalized) return TAILWIND_AUTOCOMPLETE_CLASSES.slice(0, limit);
  return TAILWIND_AUTOCOMPLETE_CLASSES
    .filter((cls) => cls.toLowerCase().startsWith(normalized) || cls.toLowerCase().includes(normalized))
    .slice(0, limit);
}

/**
 * F056: In-browser Tailwind CSS JIT engine.
 */
export function generateTailwindUtilities(htmlOrVueCode: string): TailwindJitResult {
  const tokens = extractClassTokens(htmlOrVueCode);
  const rules: string[] = [];
  const matchedClasses: string[] = [];
  const unmatchedClasses: string[] = [];

  for (const token of tokens) {
    const parts = token.split(':');
    const baseUtility = parts[parts.length - 1] ?? '';
    const variants = parts.slice(0, -1);

    const decl = resolveBaseUtilityDeclaration(baseUtility);
    if (!decl) {
      unmatchedClasses.push(token);
      continue;
    }

    matchedClasses.push(token);
    let selector = `.${escapeCssSelector(token)}`;
    let mediaWrapper: string | null = null;
    let isDark = false;

    for (const variant of variants) {
      if (variant === 'hover' || variant === 'focus' || variant === 'active' || variant === 'disabled') {
        selector += `:${variant}`;
      } else if (variant === 'dark') {
        isDark = true;
      } else if (variant in BREAKPOINTS) {
        mediaWrapper = `@media (min-width: ${BREAKPOINTS[variant]})`;
      }
    }

    if (isDark) {
      selector = `.dark ${selector}`;
    }

    const rule = `${selector} { ${decl} }`;
    rules.push(mediaWrapper ? `${mediaWrapper} { ${rule} }` : rule);
  }

  return {
    css: rules.join('\n'),
    matchedClasses,
    unmatchedClasses,
  };
}

// ---------------------------------------------------------------------------
// F057: UnoCSS On-Demand Engine
// ---------------------------------------------------------------------------

export type UnoRule = [RegExp, (match: RegExpExecArray) => string | null];

export interface UnoConfig {
  shortcuts?: Record<string, string>;
  rules?: UnoRule[];
}

export interface UnoGenerateResult {
  css: string;
  matched: string[];
  expandedShortcuts: Record<string, string>;
}

const DEFAULT_UNO_SHORTCUTS: Record<string, string> = {
  'flex-center': 'flex items-center justify-center',
  btn: 'inline-flex items-center justify-center px-4 py-2 rounded-md font-medium cursor-pointer transition',
  'btn-primary': 'btn bg-blue-600 text-white hover:bg-blue-700',
  card: 'p-4 rounded-lg border border-gray-200 bg-white shadow-sm',
};

const DEFAULT_UNO_RULES: UnoRule[] = [
  [/^size-(\d+)$/, (m) => `width: ${Number(m[1]) * 0.25}rem; height: ${Number(m[1]) * 0.25}rem;`],
  [/^c-([a-z]+-\d+|white|black)$/, (m) => {
    const color = resolveColorToken(m[1] ?? '');
    return color ? `color: ${color};` : null;
  }],
  [/^pa-(\d+)$/, (m) => `padding: ${Number(m[1]) * 0.25}rem;`],
  [/^ma-(\d+)$/, (m) => `margin: ${Number(m[1]) * 0.25}rem;`],
];

/**
 * F057: UnoCSS on-demand engine supporting shortcuts and custom atomic rules.
 */
export function generateUnoUtilities(code: string, config: UnoConfig = {}): UnoGenerateResult {
  const shortcuts: Record<string, string> = {
    ...DEFAULT_UNO_SHORTCUTS,
    ...(config.shortcuts ?? {}),
  };
  const customRules: UnoRule[] = [...(config.rules ?? []), ...DEFAULT_UNO_RULES];

  const rawTokens = extractClassTokens(code);
  const rulesOut: string[] = [];
  const matched: string[] = [];
  const expandedShortcuts: Record<string, string> = {};

  function resolveShortcutChain(token: string, depth = 0): string[] {
    if (depth > 5) return [token];
    const expansion = shortcuts[token];
    if (!expansion) return [token];
    return expansion.split(/\s+/).flatMap((part) => resolveShortcutChain(part, depth + 1));
  }

  for (const token of rawTokens) {
    if (token in shortcuts) {
      const expandedTokens = resolveShortcutChain(token);
      expandedShortcuts[token] = expandedTokens.join(' ');
      const declarations: string[] = [];

      for (const sub of expandedTokens) {
        const decl = resolveUnoSingleDeclaration(sub, customRules);
        if (decl) declarations.push(decl);
      }

      if (declarations.length > 0) {
        matched.push(token);
        rulesOut.push(`.${escapeCssSelector(token)} { ${declarations.join(' ')} }`);
      }
      continue;
    }

    const customDecl = resolveUnoSingleDeclaration(token, customRules);
    if (customDecl) {
      matched.push(token);
      rulesOut.push(`.${escapeCssSelector(token)} { ${customDecl} }`);
    }
  }

  return {
    css: rulesOut.join('\n'),
    matched,
    expandedShortcuts,
  };
}

function resolveUnoSingleDeclaration(token: string, customRules: UnoRule[]): string | null {
  for (const [regex, handler] of customRules) {
    const match = regex.exec(token);
    if (match) {
      const decl = handler(match);
      if (decl) return decl;
    }
  }
  return resolveBaseUtilityDeclaration(token);
}

// ---------------------------------------------------------------------------
// F058: CSS Modules & v-bind() in <style>
// ---------------------------------------------------------------------------

export interface CssModuleResult {
  code: string;
  classes: Record<string, string>;
  moduleName: string;
}

function shortHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).slice(0, 6);
}

/**
 * F058: Compile CSS Modules (<style module>), returning scoped CSS and $style class map.
 */
export function compileCssModule(
  css: string,
  filename: string,
  moduleName = '$style'
): CssModuleResult {
  const hash = shortHash(filename);
  const classes: Record<string, string> = {};

  // Replace class selectors outside of declaration values (before '{' or inside selector lists)
  const code = css.replace(/(^|[\s,+>~(:])\.([a-zA-Z_-][a-zA-Z0-9_-]*)(?=[\s,{:.#[\])>+~]|$)/gm, (full, prefix: string, cls: string) => {
    const scoped = `_${cls}_${hash}`;
    classes[cls] = scoped;
    return `${prefix}.${scoped}`;
  });

  return {
    code,
    classes,
    moduleName,
  };
}

export interface StyleVBindVariable {
  expression: string;
  cssVarName: string;
}

export interface StyleVBindResult {
  code: string;
  bindings: StyleVBindVariable[];
  runtimeHelperCode: string;
}

/**
 * F058: Transform Vue `v-bind()` inside `<style>` into reactive CSS custom properties.
 */
export function transformStyleVBind(css: string, scopeId: string): StyleVBindResult {
  const cleanScope = scopeId.replace(/^data-v-/, '');
  const seen = new Map<string, string>();
  const bindings: StyleVBindVariable[] = [];

  const code = css.replace(
    /v-bind\(\s*(?:"([^"]+)"|'([^']+)'|([^)]+))\s*\)/g,
    (_match, dq?: string, sq?: string, bare?: string) => {
      const expr = (dq ?? sq ?? bare ?? '').trim();
    let cssVarName = seen.get(expr);
    if (!cssVarName) {
      const sanitized = expr.replace(/[^a-zA-Z0-9_-]/g, '_');
      cssVarName = `--${cleanScope}-${sanitized}`;
      seen.set(expr, cssVarName);
      bindings.push({ expression: expr, cssVarName });
    }
    return `var(${cssVarName})`;
  });

  const helperEntries = bindings
    .map((b) => `  '${b.cssVarName}': () => (${b.expression})`)
    .join(',\n');

  const runtimeHelperCode =
    bindings.length > 0
      ? `useCssVars((_ctx) => ({\n${helperEntries}\n}));`
      : '';

  return {
    code,
    bindings,
    runtimeHelperCode,
  };
}

// ---------------------------------------------------------------------------
// F059: JSX/TSX Transpiler to Vue h()
// ---------------------------------------------------------------------------

export interface VueJsxTransformOptions {
  /** Auto-inject `import { h, Fragment } from 'vue'` if JSX was transformed */
  injectImport?: boolean;
}

export interface VueJsxTransformResult {
  code: string;
  transformed: boolean;
  usedFragment: boolean;
}

interface JsxParseResult {
  code: string;
  endIndex: number;
  usedFragment: boolean;
}

function parseJsxProps(rawProps: string): string {
  const trimmed = rawProps.trim();
  if (!trimmed) return 'null';

  const entries: string[] = [];
  let i = 0;

  while (i < trimmed.length) {
    while (i < trimmed.length && /\s/.test(trimmed[i] ?? '')) i++;
    if (i >= trimmed.length) break;

    // Spread props {...obj}
    if (trimmed[i] === '{' && trimmed.slice(i, i + 4) === '{...') {
      const end = findMatchingCurly(trimmed, i);
      if (end === -1) break;
      entries.push(`...${trimmed.slice(i + 4, end).trim()}`);
      i = end + 1;
      continue;
    }

    // Attribute name
    const nameStart = i;
    while (i < trimmed.length && /[a-zA-Z0-9_:-]/.test(trimmed[i] ?? '')) i++;
    const attrName = trimmed.slice(nameStart, i);
    if (!attrName) {
      i++;
      continue;
    }

    while (i < trimmed.length && /\s/.test(trimmed[i] ?? '')) i++;
    const key = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(attrName) ? attrName : JSON.stringify(attrName);

    if (trimmed[i] !== '=') {
      // Boolean shorthand prop
      entries.push(`${key}: true`);
      continue;
    }
    i++; // skip '='
    while (i < trimmed.length && /\s/.test(trimmed[i] ?? '')) i++;

    if (trimmed[i] === '"' || trimmed[i] === "'") {
      const quote = trimmed[i];
      const valStart = i + 1;
      const valEnd = trimmed.indexOf(quote!, valStart);
      const val = valEnd === -1 ? trimmed.slice(valStart) : trimmed.slice(valStart, valEnd);
      entries.push(`${key}: ${JSON.stringify(val)}`);
      i = valEnd === -1 ? trimmed.length : valEnd + 1;
    } else if (trimmed[i] === '{') {
      const end = findMatchingCurly(trimmed, i);
      if (end === -1) break;
      const expr = trimmed.slice(i + 1, end).trim();
      entries.push(`${key}: ${expr}`);
      i = end + 1;
    }
  }

  return entries.length > 0 ? `{ ${entries.join(', ')} }` : 'null';
}

function findMatchingCurly(source: string, openIndex: number): number {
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
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

function parseJsxElement(source: string, startIndex: number): JsxParseResult | null {
  if (source[startIndex] !== '<') return null;

  // Fragment <>...</>
  if (source[startIndex + 1] === '>') {
    return parseJsxChildrenAndClose(source, startIndex + 2, '', 'Fragment', 'null', true);
  }

  // Opening tag name
  const tagMatch = /^<([A-Za-z][A-Za-z0-9_.-]*)/.exec(source.slice(startIndex));
  if (!tagMatch || !tagMatch[1]) return null;
  const tagName = tagMatch[1];
  const isComponent = /^[A-Z]/.test(tagName) || tagName.includes('.');
  const tagExpr = isComponent ? tagName : JSON.stringify(tagName);

  // Scan until closing '>' or '/>' respecting {...} and quotes
  let i = startIndex + tagMatch[0].length;
  let inSingle = false;
  let inDouble = false;
  let curlyDepth = 0;

  while (i < source.length) {
    const ch = source[i];
    if (ch === "'" && !inDouble && curlyDepth === 0) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && curlyDepth === 0) inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === '{') curlyDepth++;
      else if (ch === '}') curlyDepth = Math.max(0, curlyDepth - 1);
      else if (curlyDepth === 0 && ch === '/' && source[i + 1] === '>') {
        const rawProps = source.slice(startIndex + tagMatch[0].length, i);
        const propsExpr = parseJsxProps(rawProps);
        return {
          code: `h(${tagExpr}, ${propsExpr})`,
          endIndex: i + 2,
          usedFragment: false,
        };
      } else if (curlyDepth === 0 && ch === '>') {
        const rawProps = source.slice(startIndex + tagMatch[0].length, i);
        const propsExpr = parseJsxProps(rawProps);
        return parseJsxChildrenAndClose(source, i + 1, tagName, tagExpr, propsExpr, false);
      }
    }
    i++;
  }

  return null;
}

function parseJsxChildrenAndClose(
  source: string,
  contentStart: number,
  tagName: string,
  tagExpr: string,
  propsExpr: string,
  isFragment: boolean
): JsxParseResult | null {
  const closeToken = isFragment ? '</>' : `</${tagName}>`;
  const children: string[] = [];
  let usedFragment = isFragment;
  let i = contentStart;
  let textBuf = '';

  const flushText = () => {
    const cleaned = textBuf.replace(/\s+/g, ' ');
    if (cleaned.trim()) {
      children.push(JSON.stringify(cleaned.trim()));
    }
    textBuf = '';
  };

  while (i < source.length) {
    if (source.startsWith(closeToken, i)) {
      flushText();
      const childrenArg =
        children.length === 0
          ? ''
          : children.length === 1
            ? `, ${children[0]}`
            : `, [${children.join(', ')}]`;
      return {
        code: `h(${tagExpr}, ${propsExpr}${childrenArg})`,
        endIndex: i + closeToken.length,
        usedFragment,
      };
    }

    if (source[i] === '{') {
      flushText();
      const end = findMatchingCurly(source, i);
      if (end === -1) return null;
      const innerExpr = source.slice(i + 1, end).trim();
      if (innerExpr) {
        const transformedInner = transformVueJsxInternal(innerExpr);
        if (transformedInner.usedFragment) usedFragment = true;
        children.push(transformedInner.code);
      }
      i = end + 1;
      continue;
    }

    if (source[i] === '<' && (source[i + 1] === '>' || /[A-Za-z]/.test(source[i + 1] ?? ''))) {
      flushText();
      const childEl = parseJsxElement(source, i);
      if (childEl) {
        if (childEl.usedFragment) usedFragment = true;
        children.push(childEl.code);
        i = childEl.endIndex;
        continue;
      }
    }

    textBuf += source[i];
    i++;
  }

  return null;
}

function transformVueJsxInternal(source: string): { code: string; transformed: boolean; usedFragment: boolean } {
  let out = '';
  let i = 0;
  let transformed = false;
  let usedFragment = false;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  while (i < source.length) {
    const ch = source[i];
    const prev = i > 0 ? source[i - 1] : '';

    if (ch === "'" && !inDouble && !inTemplate && prev !== '\\') {
      inSingle = !inSingle;
      out += ch;
      i++;
      continue;
    }
    if (ch === '"' && !inSingle && !inTemplate && prev !== '\\') {
      inDouble = !inDouble;
      out += ch;
      i++;
      continue;
    }
    if (ch === '`' && !inSingle && !inDouble && prev !== '\\') {
      inTemplate = !inTemplate;
      out += ch;
      i++;
      continue;
    }

    if (!inSingle && !inDouble && !inTemplate && ch === '<') {
      const nextCh = source[i + 1] ?? '';
      // Heuristic: JSX starts after return, (, =>, ?, :, ,, [, =, or start of string/whitespace
      const before = out.trimEnd();
      const lastChar = before[before.length - 1] ?? '';
      const looksLikeJsxPosition =
        before === '' ||
        /[(=,:?[;{!&|>]/.test(lastChar) ||
        /\breturn$/.test(before);

      if (looksLikeJsxPosition && (nextCh === '>' || /[A-Za-z]/.test(nextCh))) {
        const parsed = parseJsxElement(source, i);
        if (parsed) {
          out += parsed.code;
          i = parsed.endIndex;
          transformed = true;
          if (parsed.usedFragment) usedFragment = true;
          continue;
        }
      }
    }

    out += ch;
    i++;
  }

  return { code: out, transformed, usedFragment };
}

/**
 * F059: Transpile Vue JSX/TSX syntax into Vue `h()` render calls.
 */
export function transformVueJsx(
  code: string,
  options: VueJsxTransformOptions = {}
): VueJsxTransformResult {
  const { injectImport = true } = options;
  const result = transformVueJsxInternal(code);

  let finalCode = result.code;
  if (result.transformed && injectImport) {
    const needed: string[] = [];
    if (!/\bimport\s*\{[^}]*\bh\b[^}]*\}\s*from\s*['"]vue['"]/.test(finalCode)) {
      needed.push('h');
    }
    if (
      result.usedFragment &&
      !/\bimport\s*\{[^}]*\bFragment\b[^}]*\}\s*from\s*['"]vue['"]/.test(finalCode)
    ) {
      needed.push('Fragment');
    }
    if (needed.length > 0) {
      finalCode = `import { ${needed.join(', ')} } from 'vue';\n${finalCode}`;
    }
  }

  return {
    code: finalCode,
    transformed: result.transformed,
    usedFragment: result.usedFragment,
  };
}
