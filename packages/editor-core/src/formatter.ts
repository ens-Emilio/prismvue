import { keymap, type EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { parseSfcBlocks } from './languageService';

// ---------------------------------------------------------------------------
// F009: In-Browser Code Formatter (.vue, .ts, .js, .css, .json, .html)
// ---------------------------------------------------------------------------

export interface FormatOptions {
  tabWidth?: number;
  useTabs?: boolean;
  semi?: boolean;
  singleQuote?: boolean;
  trailingComma?: 'none' | 'es5' | 'all';
  endOfLine?: 'lf' | 'crlf';
}

const DEFAULT_FORMAT_OPTIONS: Required<FormatOptions> = {
  tabWidth: 2,
  useTabs: false,
  semi: true,
  singleQuote: true,
  trailingComma: 'es5',
  endOfLine: 'lf',
};

function makeIndent(level: number, opts: Required<FormatOptions>): string {
  if (level <= 0) return '';
  return opts.useTabs ? '\t'.repeat(level) : ' '.repeat(level * opts.tabWidth);
}

function normalizeQuotes(line: string, singleQuote: boolean): string {
  const target = singleQuote ? "'" : '"';
  const source = singleQuote ? '"' : "'";
  let out = '';
  let i = 0;

  while (i < line.length) {
    const ch = line[i]!;

    // Skip line comments
    if (ch === '/' && line[i + 1] === '/') {
      out += line.slice(i);
      break;
    }

    // Skip template literals
    if (ch === '`') {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === '`') {
          j++;
          break;
        }
        j++;
      }
      out += line.slice(i, j);
      i = j;
      continue;
    }

    // Keep already-matching string literals untouched
    if (ch === target) {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === target) {
          j++;
          break;
        }
        j++;
      }
      out += line.slice(i, j);
      i = j;
      continue;
    }

    // Convert source quote to target quote if it does not contain unescaped target quote
    if (ch === source) {
      let j = i + 1;
      let containsTarget = false;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === target) {
          containsTarget = true;
        }
        if (line[j] === source) {
          break;
        }
        j++;
      }
      if (j < line.length && !containsTarget) {
        const inner = line.slice(i + 1, j);
        out += target + inner + target;
        i = j + 1;
        continue;
      }
      out += line.slice(i, Math.min(j + 1, line.length));
      i = Math.min(j + 1, line.length);
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

function applySemiOption(line: string, semi: boolean): string {
  const trimmed = line.trim();
  if (!trimmed) return trimmed;
  // Don't modify comments, blank lines, lines ending with block/continuation tokens
  if (
    trimmed.startsWith('//') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('*') ||
    trimmed.endsWith('{') ||
    trimmed.endsWith('}') ||
    trimmed.endsWith(',') ||
    trimmed.endsWith(':') ||
    trimmed.endsWith('(') ||
    trimmed.endsWith('[') ||
    trimmed.endsWith('=>') ||
    trimmed.endsWith('?') ||
    trimmed.endsWith('&&') ||
    trimmed.endsWith('||')
  ) {
    return trimmed;
  }

  // Split trailing comment if present
  const commentIdx = findTrailingCommentIndex(trimmed);
  const codePart = (commentIdx === -1 ? trimmed : trimmed.slice(0, commentIdx)).trimEnd();
  const commentPart = commentIdx === -1 ? '' : ' ' + trimmed.slice(commentIdx).trim();

  if (!codePart) return trimmed;

  if (semi) {
    // Add semicolon to statements (import, export, return, const/let/var, expression calls, assignments, type aliases)
    if (
      !codePart.endsWith(';') &&
      !codePart.endsWith('{') &&
      !codePart.endsWith('}') &&
      !codePart.endsWith(',') &&
      !codePart.endsWith(':') &&
      !codePart.endsWith('(') &&
      !codePart.endsWith('[') &&
      /^(?:import\b|export\s+(?:default|const|let|var|type|\*|\{)|const\b|let\b|var\b|return\b|throw\b|break\b|continue\b|type\b|[A-Za-z_$][\w$.]*\s*(?:=|\+=|-=|\+\+|--|\())/.test(
        codePart
      )
    ) {
      return `${codePart};${commentPart}`;
    }
  } else {
    if (codePart.endsWith(';')) {
      return `${codePart.slice(0, -1)}${commentPart}`;
    }
  }

  return `${codePart}${commentPart}`;
}

function findTrailingCommentIndex(line: string): number {
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === "'" && !inDouble && !inBacktick) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && !inBacktick) inDouble = !inDouble;
    else if (ch === '`' && !inSingle && !inDouble) inBacktick = !inBacktick;
    else if (
      ch === '/' &&
      line[i + 1] === '/' &&
      !inSingle &&
      !inDouble &&
      !inBacktick
    ) {
      return i;
    }
  }
  return -1;
}

function countBracesOutsideStrings(line: string): { opens: number; closes: number } {
  let opens = 0;
  let closes = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === "'" && !inDouble && !inBacktick) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && !inBacktick) inDouble = !inDouble;
    else if (ch === '`' && !inSingle && !inDouble) inBacktick = !inBacktick;
    else if (!inSingle && !inDouble && !inBacktick) {
      if (ch === '/' && line[i + 1] === '/') break;
      if (ch === '{' || ch === '[' || ch === '(') opens++;
      else if (ch === '}' || ch === ']' || ch === ')') closes++;
    }
  }
  return { opens, closes };
}

function formatScript(code: string, opts: Required<FormatOptions>): string {
  const rawLines = code.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let indentLevel = 0;
  let consecutiveBlanks = 0;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      consecutiveBlanks++;
      if (consecutiveBlanks <= 1 && out.length > 0) {
        out.push('');
      }
      continue;
    }
    consecutiveBlanks = 0;

    // Dedent before lines starting with closing brackets
    const leadingClosers = /^([}\])]+)/.exec(trimmed)?.[1]?.length ?? 0;
    const effectiveIndent = Math.max(0, indentLevel - leadingClosers);

    let formatted = normalizeQuotes(trimmed, opts.singleQuote);
    formatted = applySemiOption(formatted, opts.semi);

    out.push(makeIndent(effectiveIndent, opts) + formatted);

    const { opens, closes } = countBracesOutsideStrings(formatted);
    indentLevel = Math.max(0, indentLevel + opens - closes);
  }

  while (out.length > 0 && out[out.length - 1] === '') {
    out.pop();
  }

  return out.join('\n');
}

function formatCss(code: string, opts: Required<FormatOptions>): string {
  // Normalize single-line rules like `.a{color:red;margin:0}` into multiline cleanly
  let prepared = code.replace(/\r\n/g, '\n');
  prepared = prepared.replace(/\s*\{\s*/g, ' {\n');
  prepared = prepared.replace(/;\s*(?!\n)(?=[^}\s])/g, ';\n');
  prepared = prepared.replace(/\s*\}\s*/g, '\n}\n');

  const lines = prepared.split('\n');
  const out: string[] = [];
  let indentLevel = 0;
  let consecutiveBlanks = 0;

  for (const rawLine of lines) {
    let trimmed = rawLine.trim();
    if (!trimmed) {
      consecutiveBlanks++;
      if (consecutiveBlanks <= 1 && out.length > 0) {
        out.push('');
      }
      continue;
    }
    consecutiveBlanks = 0;

    if (trimmed.startsWith('}')) {
      indentLevel = Math.max(0, indentLevel - 1);
    }

    // Normalize property: value spacing (skip selectors with pseudo-classes when ending with '{')
    if (!trimmed.endsWith('{') && !trimmed.startsWith('@') && trimmed.includes(':') && !trimmed.startsWith('/*')) {
      const colonIdx = trimmed.indexOf(':');
      const prop = trimmed.slice(0, colonIdx).trim();
      let val = trimmed.slice(colonIdx + 1).trim();
      if (val && !val.endsWith(';') && !val.endsWith('{') && !val.endsWith(',')) {
        val += ';';
      }
      trimmed = `${prop}: ${val}`;
    }

    out.push(makeIndent(indentLevel, opts) + trimmed);

    if (trimmed.endsWith('{')) {
      indentLevel++;
    }
  }

  while (out.length > 0 && out[out.length - 1] === '') {
    out.pop();
  }

  return out.join('\n');
}

const HTML_VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function formatHtml(code: string, opts: Required<FormatOptions>, baseIndent = 0): string {
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let indentLevel = baseIndent;
  let consecutiveBlanks = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      consecutiveBlanks++;
      if (consecutiveBlanks <= 1 && out.length > 0) {
        out.push('');
      }
      continue;
    }
    consecutiveBlanks = 0;

    const startsWithClosing = /^<\/[A-Za-z]/.test(trimmed);
    if (startsWithClosing) {
      indentLevel = Math.max(baseIndent, indentLevel - 1);
    }

    out.push(makeIndent(indentLevel, opts) + trimmed);

    // Count net open tags on this line
    const openMatches = trimmed.match(/<([A-Za-z][\w-]*)(?:\s[^>]*)?(?<!\/)>/g) ?? [];
    const closeMatches = trimmed.match(/<\/([A-Za-z][\w-]*)\s*>/g) ?? [];

    let net = 0;
    for (const tag of openMatches) {
      const nameMatch = /^<([A-Za-z][\w-]*)/.exec(tag);
      const tagName = (nameMatch?.[1] ?? '').toLowerCase();
      if (!HTML_VOID_TAGS.has(tagName)) {
        net++;
      }
    }
    // If we already decremented for a leading closing tag, don't double-count it
    const effectiveCloses = startsWithClosing ? Math.max(0, closeMatches.length - 1) : closeMatches.length;
    net -= effectiveCloses;

    indentLevel = Math.max(baseIndent, indentLevel + net);
  }

  while (out.length > 0 && out[out.length - 1] === '') {
    out.pop();
  }

  return out.join('\n');
}

function formatJson(code: string, opts: Required<FormatOptions>): string {
  try {
    const parsed = JSON.parse(code);
    const indent = opts.useTabs ? '\t' : opts.tabWidth;
    return JSON.stringify(parsed, null, indent);
  } catch {
    return code;
  }
}

function serializeBlockOpenTag(
  type: string,
  attrs: Record<string, string | boolean>
): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(attrs)) {
    if (v === true) {
      parts.push(k);
    } else if (typeof v === 'string') {
      parts.push(`${k}="${v}"`);
    }
  }
  return parts.length > 0 ? `<${type} ${parts.join(' ')}>` : `<${type}>`;
}

function formatVueSfc(code: string, opts: Required<FormatOptions>): string {
  const blocks = parseSfcBlocks(code);
  if (blocks.length === 0) {
    return formatHtml(code, opts, 0);
  }

  const formattedBlocks: string[] = [];

  for (const block of blocks) {
    const openTag = serializeBlockOpenTag(block.type, block.attrs);
    const closeTag = `</${block.type}>`;
    let inner = '';

    if (block.type === 'template') {
      inner = formatHtml(block.content, opts, 1);
    } else if (block.type === 'script') {
      inner = formatScript(block.content, opts);
    } else if (block.type === 'style') {
      inner = formatCss(block.content, opts);
    }

    if (inner.trim()) {
      formattedBlocks.push(`${openTag}\n${inner}\n${closeTag}`);
    } else {
      formattedBlocks.push(`${openTag}\n${closeTag}`);
    }
  }

  return formattedBlocks.join('\n\n');
}

export function formatCode(
  code: string,
  filePath: string,
  options: FormatOptions = {}
): string {
  const opts: Required<FormatOptions> = { ...DEFAULT_FORMAT_OPTIONS, ...options };
  const ext = filePath.split('.').pop()?.toLowerCase() ?? '';

  let result: string;
  switch (ext) {
    case 'vue':
      result = formatVueSfc(code, opts);
      break;
    case 'ts':
    case 'tsx':
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      result = formatScript(code, opts);
      break;
    case 'css':
    case 'scss':
    case 'less':
      result = formatCss(code, opts);
      break;
    case 'json':
      result = formatJson(code, opts);
      break;
    case 'html':
    case 'htm':
      result = formatHtml(code, opts, 0);
      break;
    default:
      result = code.replace(/\r\n/g, '\n').trimEnd();
      break;
  }

  if (result && !result.endsWith('\n')) {
    result += '\n';
  }
  if (opts.endOfLine === 'crlf') {
    result = result.replace(/\n/g, '\r\n');
  }
  return result;
}

export interface FormatterExtensionOptions {
  filePath?: string;
  getFilePath?: () => string;
  formatOptions?: FormatOptions;
  onFormat?: (formatted: string) => void;
}

export function formatDocumentCommand(
  options: FormatterExtensionOptions = {}
): (view: EditorView) => boolean {
  return (view: EditorView): boolean => {
    const filePath = options.getFilePath?.() ?? options.filePath ?? 'App.vue';
    const current = view.state.doc.toString();
    const formatted = formatCode(current, filePath, options.formatOptions);
    if (formatted !== current) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: formatted },
      });
      options.onFormat?.(formatted);
    }
    return true;
  };
}

export function formatterExtension(options: FormatterExtensionOptions = {}): Extension {
  const run = formatDocumentCommand(options);
  return keymap.of([
    {
      key: 'Shift-Alt-f',
      run,
    },
  ]);
}
