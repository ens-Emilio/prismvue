import {
  generatePiniaStore,
  generateVueComponent,
  generateVueComposable,
} from './generatorsAndRefactors';

/**
 * Virtual Shell, Terminal Session Manager, File Link Parser,
 * and ANSI SGR / Spinner / Progress Bar utilities (F126–F136).
 */

export interface ScriptExecutionContext {
  scriptName: string;
  command: string;
  args: string[];
  cwd: string;
  files: Record<string, string>;
}

export interface ScriptExecutionResult {
  stdout: string;
  stderr?: string;
  exitCode: number;
}

export interface ProjectExportBundle {
  format: 'json' | 'manifest';
  exportedAt: string;
  projectName: string;
  fileCount: number;
  files: Record<string, string>;
}

export interface VirtualFsAdapter {
  files: Record<string, string>;
  onWrite?: (path: string, content: string) => void;
  onDelete?: (path: string) => void;
  onClear?: () => void;
  onRunScript?: (
    ctx: ScriptExecutionContext
  ) => Promise<ScriptExecutionResult> | ScriptExecutionResult;
  onExport?: (bundle: ProjectExportBundle) => void;
}

export interface ShellCommandResult {
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  cwd: string;
  cleared?: boolean;
  data?: unknown;
}

export interface TabCompletionResult {
  suggestions: string[];
  completed: string;
  commonPrefix: string;
}

export interface DoctorCheckItem {
  id: string;
  status: 'ok' | 'warn' | 'error';
  message: string;
}

export interface DoctorReport {
  healthy: boolean;
  checks: DoctorCheckItem[];
}

export interface TerminalFileLink {
  raw: string;
  filePath: string;
  line: number;
  column?: number;
  startIndex: number;
  endIndex: number;
}

export interface AnsiStyleState {
  color?: string;
  background?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface AnsiSegment {
  text: string;
  style: AnsiStyleState;
}

export interface TerminalOutputLine {
  id: string;
  timestamp: number;
  stream: 'input' | 'stdout' | 'stderr' | 'system';
  text: string;
  segments: AnsiSegment[];
  links: TerminalFileLink[];
}

export interface TerminalSession {
  id: string;
  title: string;
  shell: VirtualShell;
  lines: TerminalOutputLine[];
  createdAt: number;
}

const POSIX_COMMANDS = [
  'ls',
  'cd',
  'cat',
  'mkdir',
  'rm',
  'touch',
  'cp',
  'mv',
  'pwd',
  'clear',
  'echo',
  'help',
  'pnpm',
  'prism',
] as const;

const KNOWN_PACKAGE_VERSIONS: Record<string, string> = {
  vue: '^3.5.0',
  pinia: '^2.2.0',
  'vue-router': '^4.4.0',
  '@vueuse/core': '^11.0.0',
  'lucide-vue-next': '^0.450.0',
  vite: '^5.4.0',
  vitest: '^2.1.0',
  typescript: '^5.6.0',
  tailwindcss: '^3.4.0',
};

const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'] as const;

export const ANSI = {
  reset: '\x1b[0m',
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  underline: (s: string) => `\x1b[4m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  blue: (s: string) => `\x1b[34m${s}\x1b[0m`,
  magenta: (s: string) => `\x1b[35m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
} as const;

const FG_COLOR_MAP: Record<number, string> = {
  30: 'black',
  31: 'red',
  32: 'green',
  33: 'yellow',
  34: 'blue',
  35: 'magenta',
  36: 'cyan',
  37: 'white',
  90: 'brightBlack',
  91: 'brightRed',
  92: 'brightGreen',
  93: 'brightYellow',
  94: 'brightBlue',
  95: 'brightMagenta',
  96: 'brightCyan',
  97: 'brightWhite',
};

const BG_COLOR_MAP: Record<number, string> = {
  40: 'black',
  41: 'red',
  42: 'green',
  43: 'yellow',
  44: 'blue',
  45: 'magenta',
  46: 'cyan',
  47: 'white',
  100: 'brightBlack',
  101: 'brightRed',
  102: 'brightGreen',
  103: 'brightYellow',
  104: 'brightBlue',
  105: 'brightMagenta',
  106: 'brightCyan',
  107: 'brightWhite',
};

/**
 * F133: Strips ANSI escape sequences from text.
 */
export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\x1b\[[0-9;]*m/g, '');
}

/**
 * F133: Parses ANSI SGR escape codes into styled segments for rich terminal rendering.
 */
export function parseAnsiSegments(text: string): AnsiSegment[] {
  // eslint-disable-next-line no-control-regex
  const ansiRegex = /\x1b\[([0-9;]*)m/g;
  const segments: AnsiSegment[] = [];
  let currentStyle: AnsiStyleState = {};
  let lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = ansiRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: text.slice(lastIndex, match.index),
        style: { ...currentStyle },
      });
    }

    const codes = (match[1] || '0')
      .split(';')
      .map((n) => Number.parseInt(n, 10))
      .filter((n) => !Number.isNaN(n));

    if (codes.length === 0) codes.push(0);

    for (const code of codes) {
      if (code === 0) {
        currentStyle = {};
      } else if (code === 1) {
        currentStyle.bold = true;
      } else if (code === 2) {
        currentStyle.dim = true;
      } else if (code === 3) {
        currentStyle.italic = true;
      } else if (code === 4) {
        currentStyle.underline = true;
      } else if (code === 22) {
        delete currentStyle.bold;
        delete currentStyle.dim;
      } else if (code === 23) {
        delete currentStyle.italic;
      } else if (code === 24) {
        delete currentStyle.underline;
      } else if (code === 39) {
        delete currentStyle.color;
      } else if (code === 49) {
        delete currentStyle.background;
      } else if (FG_COLOR_MAP[code]) {
        currentStyle.color = FG_COLOR_MAP[code];
      } else if (BG_COLOR_MAP[code]) {
        currentStyle.background = BG_COLOR_MAP[code];
      }
    }

    lastIndex = ansiRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({
      text: text.slice(lastIndex),
      style: { ...currentStyle },
    });
  }

  return segments;
}

/**
 * F133: Spinner frame helper for CLI feedback.
 */
export function renderSpinnerFrame(frameIndex: number, label = ''): string {
  const frame = SPINNER_FRAMES[Math.abs(frameIndex) % SPINNER_FRAMES.length] ?? '⠋';
  return label ? `${ANSI.cyan(frame)} ${label}` : ANSI.cyan(frame);
}

/**
 * F133: Progress bar helper for CLI feedback.
 */
export function renderProgressBar(
  current: number,
  total: number,
  width = 20,
  label = ''
): string {
  const safeTotal = total <= 0 ? 1 : total;
  const ratio = Math.max(0, Math.min(1, current / safeTotal));
  const filled = Math.round(ratio * width);
  const empty = Math.max(0, width - filled);
  const percent = Math.round(ratio * 100);
  const bar = `${'█'.repeat(filled)}${'░'.repeat(empty)}`;
  return `${ANSI.green(`[${bar}]`)} ${percent}%${label ? ` ${label}` : ''}`;
}

/**
 * F132: Detects clickable file:line(:col) links inside a terminal output line.
 */
export function parseTerminalFileLinks(line: string): TerminalFileLink[] {
  const clean = stripAnsi(line);
  const links: TerminalFileLink[] = [];
  const regex =
    /(?:^|[\s([{'"])((?:\.?\.?\/)?(?:[\w@.-]+\/)*[\w.-]+\.(?:vue|ts|tsx|js|jsx|mjs|cjs|json|css|scss|html|md)):(\d+)(?::(\d+))?/g;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(clean)) !== null) {
    const fileMatch = match[1] ?? '';
    const lineMatch = match[2] ?? '1';
    const colMatch = match[3];
    const raw = colMatch
      ? `${fileMatch}:${lineMatch}:${colMatch}`
      : `${fileMatch}:${lineMatch}`;
    const startIndex = clean.indexOf(raw, match.index);
    links.push({
      raw,
      filePath: fileMatch.replace(/^\.\//, ''),
      line: Number.parseInt(lineMatch, 10),
      column: colMatch ? Number.parseInt(colMatch, 10) : undefined,
      startIndex,
      endIndex: startIndex + raw.length,
    });
  }

  return links;
}

function tokenizeCommand(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i] ?? '';
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }

  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

function longestCommonPrefix(items: string[]): string {
  if (items.length === 0) return '';
  let prefix = items[0] ?? '';
  for (let i = 1; i < items.length; i++) {
    const item = items[i] ?? '';
    while (!item.startsWith(prefix) && prefix.length > 0) {
      prefix = prefix.slice(0, -1);
    }
  }
  return prefix;
}

/**
 * F126–F130, F134–F136: Full-featured Virtual Shell operating on a VFS adapter.
 */
export class VirtualShell {
  private readonly adapter: VirtualFsAdapter;
  private cwd = '/';
  private readonly directories = new Set<string>(['']);
  private readonly history: string[] = [];
  private historyCursor = 0;

  constructor(adapterOrFiles: VirtualFsAdapter | Record<string, string>) {
    if ('files' in adapterOrFiles && typeof adapterOrFiles.files === 'object') {
      this.adapter = adapterOrFiles as VirtualFsAdapter;
    } else {
      this.adapter = { files: adapterOrFiles as Record<string, string> };
    }
    this.syncDirectoriesFromFiles();
  }

  private syncDirectoriesFromFiles(): void {
    for (const rawKey of Object.keys(this.adapter.files)) {
      const key = this.stripLeadingSlash(rawKey);
      const parts = key.split('/');
      parts.pop();
      let acc = '';
      for (const part of parts) {
        acc = acc ? `${acc}/${part}` : part;
        this.directories.add(acc);
      }
    }
  }

  private stripLeadingSlash(p: string): string {
    return p.replace(/^\/+/, '').replace(/\/+$/, '');
  }

  private resolvePath(target: string): string {
    const raw = target.startsWith('/')
      ? target
      : `${this.cwd === '/' ? '' : this.cwd}/${target}`;
    const parts = raw.split('/').filter(Boolean);
    const stack: string[] = [];
    for (const part of parts) {
      if (part === '.') continue;
      if (part === '..') {
        stack.pop();
      } else {
        stack.push(part);
      }
    }
    return stack.join('/');
  }

  private formatCwd(relPath: string): string {
    return relPath ? `/${relPath}` : '/';
  }

  private getFileKey(relPath: string): string | undefined {
    if (relPath in this.adapter.files) return relPath;
    if (`/${relPath}` in this.adapter.files) return `/${relPath}`;
    return undefined;
  }

  private readFile(relPath: string): string | undefined {
    const key = this.getFileKey(relPath);
    return key !== undefined ? this.adapter.files[key] : undefined;
  }

  private writeFile(relPath: string, content: string): void {
    const normalized = this.stripLeadingSlash(relPath);
    const parts = normalized.split('/');
    parts.pop();
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      this.directories.add(acc);
    }
    this.adapter.files[normalized] = content;
    this.adapter.onWrite?.(normalized, content);
  }

  private deleteFile(relPath: string): boolean {
    const key = this.getFileKey(relPath);
    if (key === undefined) return false;
    delete this.adapter.files[key];
    this.adapter.onDelete?.(this.stripLeadingSlash(key));
    return true;
  }

  private isDirectory(relPath: string): boolean {
    if (relPath === '') return true;
    this.syncDirectoriesFromFiles();
    if (this.directories.has(relPath)) return true;
    const prefix = `${relPath}/`;
    return Object.keys(this.adapter.files).some((k) =>
      this.stripLeadingSlash(k).startsWith(prefix)
    );
  }

  private listEntries(dirPath: string): Array<{ name: string; isDir: boolean; size: number }> {
    this.syncDirectoriesFromFiles();
    const entries = new Map<string, { name: string; isDir: boolean; size: number }>();
    const prefix = dirPath ? `${dirPath}/` : '';

    for (const dir of this.directories) {
      if (!dir) continue;
      if (dirPath === '') {
        const top = dir.split('/')[0];
        if (top && !entries.has(top)) {
          entries.set(top, { name: top, isDir: true, size: 0 });
        }
      } else if (dir.startsWith(prefix)) {
        const rest = dir.slice(prefix.length);
        const child = rest.split('/')[0];
        if (child && !entries.has(child)) {
          entries.set(child, { name: child, isDir: true, size: 0 });
        }
      }
    }

    for (const [rawKey, content] of Object.entries(this.adapter.files)) {
      const key = this.stripLeadingSlash(rawKey);
      if (dirPath === '') {
        if (!key.includes('/')) {
          entries.set(key, { name: key, isDir: false, size: content.length });
        } else {
          const top = key.split('/')[0];
          if (top && !entries.has(top)) {
            entries.set(top, { name: top, isDir: true, size: 0 });
          }
        }
      } else if (key.startsWith(prefix)) {
        const rest = key.slice(prefix.length);
        if (!rest.includes('/')) {
          entries.set(rest, { name: rest, isDir: false, size: content.length });
        } else {
          const child = rest.split('/')[0];
          if (child && !entries.has(child)) {
            entries.set(child, { name: child, isDir: true, size: 0 });
          }
        }
      }
    }

    return Array.from(entries.values()).sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  public getCwd(): string {
    return this.cwd;
  }

  public getFiles(): Record<string, string> {
    return this.adapter.files;
  }

  /**
   * F129: Command history navigation & reverse search.
   */
  public getHistory(): string[] {
    return [...this.history];
  }

  public prev(): string | null {
    if (this.history.length === 0) return null;
    if (this.historyCursor > 0) {
      this.historyCursor--;
    }
    return this.history[this.historyCursor] ?? null;
  }

  public next(): string | null {
    if (this.history.length === 0) return null;
    if (this.historyCursor < this.history.length - 1) {
      this.historyCursor++;
      return this.history[this.historyCursor] ?? null;
    }
    this.historyCursor = this.history.length;
    return '';
  }

  public reverseSearch(query: string): string | null {
    const q = query.trim().toLowerCase();
    if (!q) return this.history[this.history.length - 1] ?? null;
    for (let i = this.history.length - 1; i >= 0; i--) {
      const entry = this.history[i];
      if (entry && entry.toLowerCase().includes(q)) {
        return entry;
      }
    }
    return null;
  }

  public reverseSearchAll(query: string): string[] {
    const q = query.trim().toLowerCase();
    const matches: string[] = [];
    for (let i = this.history.length - 1; i >= 0; i--) {
      const entry = this.history[i];
      if (entry !== undefined && (!q || entry.toLowerCase().includes(q))) {
        matches.push(entry);
      }
    }
    return matches;
  }

  /**
   * F130: Tab autocomplete for commands, package.json scripts, prism subcommands, and VFS paths.
   */
  public complete(input: string): TabCompletionResult {
    const endsWithSpace = /\s$/.test(input);
    const tokens = tokenizeCommand(input);

    if (tokens.length === 0) {
      const suggestions = [...POSIX_COMMANDS];
      return { suggestions, completed: input, commonPrefix: '' };
    }

    // Complete first token (command name)
    if (tokens.length === 1 && !endsWithSpace) {
      const prefix = tokens[0] ?? '';
      const suggestions = POSIX_COMMANDS.filter((c) => c.startsWith(prefix));
      const common = longestCommonPrefix(suggestions);
      return {
        suggestions,
        completed: common || input,
        commonPrefix: common,
      };
    }

    const cmd = tokens[0] ?? '';
    const currentArg = endsWithSpace ? '' : (tokens[tokens.length - 1] ?? '');
    const basePrefix = endsWithSpace
      ? input
      : input.slice(0, input.length - currentArg.length);

    // Complete pnpm subcommands + scripts
    if (cmd === 'pnpm') {
      const pkgScripts = Object.keys(this.readPackageJson()?.scripts ?? {});
      if ((tokens.length === 1 && endsWithSpace) || (tokens.length === 2 && !endsWithSpace)) {
        const candidates = Array.from(
          new Set(['add', 'remove', 'install', 'run', ...pkgScripts])
        );
        const suggestions = candidates.filter((c) => c.startsWith(currentArg)).sort();
        const common = longestCommonPrefix(suggestions);
        return {
          suggestions,
          completed: common ? `${basePrefix}${common}` : input,
          commonPrefix: common,
        };
      }
      if (
        tokens[1] === 'run' &&
        ((tokens.length === 2 && endsWithSpace) || (tokens.length === 3 && !endsWithSpace))
      ) {
        const suggestions = pkgScripts.filter((s) => s.startsWith(currentArg)).sort();
        const common = longestCommonPrefix(suggestions);
        return {
          suggestions,
          completed: common ? `${basePrefix}${common}` : input,
          commonPrefix: common,
        };
      }
    }

    // Complete prism subcommands
    if (cmd === 'prism') {
      if ((tokens.length === 1 && endsWithSpace) || (tokens.length === 2 && !endsWithSpace)) {
        const candidates = ['gen', 'doctor', 'export'];
        const suggestions = candidates.filter((c) => c.startsWith(currentArg));
        const common = longestCommonPrefix(suggestions);
        return {
          suggestions,
          completed: common ? `${basePrefix}${common}` : input,
          commonPrefix: common,
        };
      }
      if (
        tokens[1] === 'gen' &&
        ((tokens.length === 2 && endsWithSpace) || (tokens.length === 3 && !endsWithSpace))
      ) {
        const candidates = ['component', 'composable', 'store'];
        const suggestions = candidates.filter((c) => c.startsWith(currentArg));
        const common = longestCommonPrefix(suggestions);
        return {
          suggestions,
          completed: common ? `${basePrefix}${common}` : input,
          commonPrefix: common,
        };
      }
    }

    // Complete VFS file/directory paths
    const slashIdx = currentArg.lastIndexOf('/');
    const dirPart = slashIdx >= 0 ? currentArg.slice(0, slashIdx + 1) : '';
    const namePrefix = slashIdx >= 0 ? currentArg.slice(slashIdx + 1) : currentArg;
    const lookupDir = dirPart
      ? this.resolvePath(dirPart)
      : this.stripLeadingSlash(this.cwd);

    const entries = this.listEntries(lookupDir);
    const suggestions = entries
      .filter((e) => e.name.startsWith(namePrefix))
      .map((e) => `${dirPart}${e.name}${e.isDir ? '/' : ''}`);
    const common = longestCommonPrefix(suggestions);

    return {
      suggestions,
      completed: common ? `${basePrefix}${common}` : input,
      commonPrefix: common,
    };
  }

  private readPackageJson(): {
    name?: string;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    scripts?: Record<string, string>;
    [key: string]: unknown;
  } | null {
    const raw = this.readFile('package.json');
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  private writePackageJson(pkg: Record<string, unknown>): void {
    this.writeFile('package.json', `${JSON.stringify(pkg, null, 2)}\n`);
  }

  /**
   * Executes a shell command line and returns structured output.
   */
  public async exec(rawCommand: string): Promise<ShellCommandResult> {
    const trimmed = rawCommand.trim();
    if (!trimmed) {
      return { command: rawCommand, stdout: '', stderr: '', exitCode: 0, cwd: this.cwd };
    }

    this.history.push(trimmed);
    this.historyCursor = this.history.length;

    const tokens = tokenizeCommand(trimmed);
    const cmd = tokens[0];
    const args = tokens.slice(1);

    const makeResult = (
      stdout: string,
      stderr = '',
      exitCode = 0,
      extra?: { cleared?: boolean; data?: unknown }
    ): ShellCommandResult => ({
      command: trimmed,
      stdout,
      stderr,
      exitCode,
      cwd: this.cwd,
      ...extra,
    });

    switch (cmd) {
      case 'pwd':
        return makeResult(this.cwd);

      case 'clear':
        this.adapter.onClear?.();
        return makeResult('', '', 0, { cleared: true });

      case 'help':
        return makeResult(
          [
            ANSI.bold('PrismVue Virtual Shell — Available Commands'),
            '  POSIX: ls, cd, cat, mkdir, rm, touch, cp, mv, pwd, clear, echo, help',
            '  pnpm:  pnpm add [-D] <pkg>, pnpm remove <pkg>, pnpm install, pnpm run <script>, pnpm build|test|lint|typecheck',
            '  prism: prism gen component|composable|store <Name>, prism doctor, prism export',
          ].join('\n')
        );

      case 'echo':
        return this.handleEcho(args, makeResult);

      case 'ls':
        return this.handleLs(args, makeResult);

      case 'cd':
        return this.handleCd(args, makeResult);

      case 'cat':
        return this.handleCat(args, makeResult);

      case 'mkdir':
        return this.handleMkdir(args, makeResult);

      case 'touch':
        return this.handleTouch(args, makeResult);

      case 'rm':
        return this.handleRm(args, makeResult);

      case 'cp':
        return this.handleCp(args, makeResult);

      case 'mv':
        return this.handleMv(args, makeResult);

      case 'pnpm':
        return this.handlePnpm(args, makeResult);

      case 'prism':
        return this.handlePrism(args, makeResult);

      default:
        return makeResult('', `sh: command not found: ${cmd}`, 127);
    }
  }

  private handleEcho(
    args: string[],
    makeResult: (stdout: string, stderr?: string, exitCode?: number) => ShellCommandResult
  ): ShellCommandResult {
    const redirectIdx = args.findIndex((a) => a === '>' || a === '>>');
    const redirectTarget = redirectIdx !== -1 ? args[redirectIdx + 1] : undefined;
    if (redirectIdx !== -1 && redirectTarget) {
      const mode = args[redirectIdx];
      const target = this.resolvePath(redirectTarget);
      const text = args.slice(0, redirectIdx).join(' ');
      if (mode === '>>') {
        const existing = this.readFile(target) ?? '';
        this.writeFile(target, existing ? `${existing}\n${text}` : text);
      } else {
        this.writeFile(target, text);
      }
      return makeResult('');
    }
    return makeResult(args.join(' '));
  }

  private handleLs(
    args: string[],
    makeResult: (stdout: string, stderr?: string, exitCode?: number) => ShellCommandResult
  ): ShellCommandResult {
    const flags = new Set<string>();
    const paths: string[] = [];
    for (const arg of args) {
      if (arg.startsWith('-')) {
        for (const ch of arg.slice(1)) flags.add(ch);
      } else {
        paths.push(arg);
      }
    }

    const targetRel = paths[0]
      ? this.resolvePath(paths[0])
      : this.stripLeadingSlash(this.cwd);

    if (this.readFile(targetRel) !== undefined) {
      return makeResult(paths[0] ?? targetRel);
    }

    if (!this.isDirectory(targetRel)) {
      return makeResult('', `ls: cannot access '${paths[0]}': No such file or directory`, 1);
    }

    const entries = this.listEntries(targetRel).filter(
      (e) => flags.has('a') || !e.name.startsWith('.')
    );

    if (flags.has('l')) {
      const lines = entries.map((e) =>
        `${e.isDir ? 'drwxr-xr-x' : '-rw-r--r--'} ${String(e.size).padStart(6, ' ')} ${
          e.isDir ? ANSI.blue(`${e.name}/`) : e.name
        }`
      );
      return makeResult(lines.join('\n'));
    }

    return makeResult(
      entries.map((e) => (e.isDir ? `${e.name}/` : e.name)).join('  ')
    );
  }

  private handleCd(
    args: string[],
    makeResult: (stdout: string, stderr?: string, exitCode?: number) => ShellCommandResult
  ): ShellCommandResult {
    const target = args[0] ?? '/';
    const resolved = this.resolvePath(target);
    if (!this.isDirectory(resolved)) {
      return makeResult('', `cd: no such file or directory: ${target}`, 1);
    }
    this.cwd = this.formatCwd(resolved);
    return makeResult('');
  }

  private handleCat(
    args: string[],
    makeResult: (stdout: string, stderr?: string, exitCode?: number) => ShellCommandResult
  ): ShellCommandResult {
    if (args.length === 0) {
      return makeResult('', 'cat: missing file operand', 1);
    }
    const outputs: string[] = [];
    for (const arg of args) {
      const resolved = this.resolvePath(arg);
      const content = this.readFile(resolved);
      if (content === undefined) {
        return makeResult('', `cat: ${arg}: No such file or directory`, 1);
      }
      outputs.push(content);
    }
    return makeResult(outputs.join('\n'));
  }

  private handleMkdir(
    args: string[],
    makeResult: (stdout: string, stderr?: string, exitCode?: number) => ShellCommandResult
  ): ShellCommandResult {
    const targets = args.filter((a) => !a.startsWith('-'));
    if (targets.length === 0) {
      return makeResult('', 'mkdir: missing operand', 1);
    }
    for (const target of targets) {
      const resolved = this.resolvePath(target);
      const parts = resolved.split('/').filter(Boolean);
      let acc = '';
      for (const part of parts) {
        acc = acc ? `${acc}/${part}` : part;
        this.directories.add(acc);
      }
    }
    return makeResult('');
  }

  private handleTouch(
    args: string[],
    makeResult: (stdout: string, stderr?: string, exitCode?: number) => ShellCommandResult
  ): ShellCommandResult {
    if (args.length === 0) {
      return makeResult('', 'touch: missing file operand', 1);
    }
    for (const arg of args) {
      const resolved = this.resolvePath(arg);
      if (this.readFile(resolved) === undefined) {
        this.writeFile(resolved, '');
      }
    }
    return makeResult('');
  }

  private handleRm(
    args: string[],
    makeResult: (stdout: string, stderr?: string, exitCode?: number) => ShellCommandResult
  ): ShellCommandResult {
    let recursive = false;
    let force = false;
    const targets: string[] = [];

    for (const arg of args) {
      if (arg.startsWith('-')) {
        if (arg.includes('r') || arg.includes('R')) recursive = true;
        if (arg.includes('f')) force = true;
      } else {
        targets.push(arg);
      }
    }

    if (targets.length === 0) {
      return makeResult('', 'rm: missing operand', 1);
    }

    for (const target of targets) {
      const resolved = this.resolvePath(target);
      if (this.deleteFile(resolved)) {
        continue;
      }
      if (this.isDirectory(resolved)) {
        if (!recursive) {
          return makeResult('', `rm: cannot remove '${target}': Is a directory`, 1);
        }
        const prefix = resolved ? `${resolved}/` : '';
        for (const rawKey of Object.keys(this.adapter.files)) {
          const k = this.stripLeadingSlash(rawKey);
          if (k.startsWith(prefix)) {
            this.deleteFile(k);
          }
        }
        for (const dir of Array.from(this.directories)) {
          if (dir === resolved || dir.startsWith(prefix)) {
            this.directories.delete(dir);
          }
        }
        continue;
      }
      if (!force) {
        return makeResult('', `rm: cannot remove '${target}': No such file or directory`, 1);
      }
    }
    return makeResult('');
  }

  private handleCp(
    args: string[],
    makeResult: (stdout: string, stderr?: string, exitCode?: number) => ShellCommandResult
  ): ShellCommandResult {
    const recursive = args.some((a) => a.startsWith('-') && (a.includes('r') || a.includes('R')));
    const paths = args.filter((a) => !a.startsWith('-'));
    const srcArg = paths[0];
    const dstArg = paths[1];
    if (!srcArg || !dstArg) {
      return makeResult('', 'cp: missing destination file operand', 1);
    }
    const src = this.resolvePath(srcArg);
    const dst = this.resolvePath(dstArg);

    const srcContent = this.readFile(src);
    if (srcContent !== undefined) {
      const finalDst = this.isDirectory(dst)
        ? `${dst}/${src.split('/').pop()}`
        : dst;
      this.writeFile(finalDst, srcContent);
      return makeResult('');
    }

    if (this.isDirectory(src)) {
      if (!recursive) {
        return makeResult('', `cp: -r not specified; omitting directory '${paths[0]}'`, 1);
      }
      const prefix = `${src}/`;
      this.directories.add(dst);
      for (const [rawKey, content] of Object.entries(this.adapter.files)) {
        const k = this.stripLeadingSlash(rawKey);
        if (k.startsWith(prefix)) {
          this.writeFile(`${dst}/${k.slice(prefix.length)}`, content);
        }
      }
      return makeResult('');
    }

    return makeResult('', `cp: cannot stat '${paths[0]}': No such file or directory`, 1);
  }

  private handleMv(
    args: string[],
    makeResult: (stdout: string, stderr?: string, exitCode?: number) => ShellCommandResult
  ): ShellCommandResult {
    const paths = args.filter((a) => !a.startsWith('-'));
    const srcArg = paths[0];
    const dstArg = paths[1];
    if (!srcArg || !dstArg) {
      return makeResult('', 'mv: missing destination file operand', 1);
    }
    const src = this.resolvePath(srcArg);
    const dst = this.resolvePath(dstArg);

    const srcContent = this.readFile(src);
    if (srcContent !== undefined) {
      const finalDst = this.isDirectory(dst)
        ? `${dst}/${src.split('/').pop()}`
        : dst;
      this.writeFile(finalDst, srcContent);
      this.deleteFile(src);
      return makeResult('');
    }

    if (this.isDirectory(src)) {
      const prefix = `${src}/`;
      this.directories.add(dst);
      for (const [rawKey, content] of Object.entries(this.adapter.files)) {
        const k = this.stripLeadingSlash(rawKey);
        if (k.startsWith(prefix)) {
          this.writeFile(`${dst}/${k.slice(prefix.length)}`, content);
          this.deleteFile(k);
        }
      }
      this.directories.delete(src);
      return makeResult('');
    }

    return makeResult('', `mv: cannot stat '${paths[0]}': No such file or directory`, 1);
  }

  /**
   * F127 & F128: pnpm package management & script execution.
   */
  private async handlePnpm(
    args: string[],
    makeResult: (
      stdout: string,
      stderr?: string,
      exitCode?: number,
      extra?: { data?: unknown }
    ) => ShellCommandResult
  ): Promise<ShellCommandResult> {
    const sub = args[0];
    if (!sub) {
      return makeResult('', 'Usage: pnpm <add|remove|install|run|build|test|lint|typecheck>', 1);
    }

    if (sub === 'add') {
      const isDev = args.includes('-D') || args.includes('--save-dev');
      const pkgs = args.slice(1).filter((a) => !a.startsWith('-'));
      if (pkgs.length === 0) {
        return makeResult('', 'pnpm add: please specify at least one package name', 1);
      }
      const pkgJson = this.readPackageJson() ?? {
        name: 'prismvue-app',
        version: '0.0.0',
        dependencies: {},
        devDependencies: {},
      };
      const targetField = isDev ? 'devDependencies' : 'dependencies';
      const deps = { ...(pkgJson[targetField] ?? {}) };
      const added: string[] = [];

      for (const rawSpec of pkgs) {
        const atIdx = rawSpec.lastIndexOf('@');
        const hasVersion = atIdx > 0;
        const name = hasVersion ? rawSpec.slice(0, atIdx) : rawSpec;
        const version = hasVersion
          ? rawSpec.slice(atIdx + 1)
          : (KNOWN_PACKAGE_VERSIONS[name] ?? '^1.0.0');
        deps[name] = version;
        added.push(`${name}@${version}`);
      }

      pkgJson[targetField] = deps;
      this.writePackageJson(pkgJson);
      return makeResult(
        `${ANSI.green('✓')} Added to ${targetField}: ${added.join(', ')}`
      );
    }

    if (sub === 'remove' || sub === 'rm' || sub === 'uninstall') {
      const pkgs = args.slice(1).filter((a) => !a.startsWith('-'));
      if (pkgs.length === 0) {
        return makeResult('', 'pnpm remove: please specify at least one package name', 1);
      }
      const pkgJson = this.readPackageJson();
      if (!pkgJson) {
        return makeResult('', 'pnpm remove: package.json not found', 1);
      }
      const removed: string[] = [];
      for (const name of pkgs) {
        let found = false;
        if (pkgJson.dependencies && name in pkgJson.dependencies) {
          delete pkgJson.dependencies[name];
          found = true;
        }
        if (pkgJson.devDependencies && name in pkgJson.devDependencies) {
          delete pkgJson.devDependencies[name];
          found = true;
        }
        if (found) removed.push(name);
      }
      if (removed.length === 0) {
        return makeResult('', `pnpm remove: packages not found in package.json: ${pkgs.join(', ')}`, 1);
      }
      this.writePackageJson(pkgJson);
      return makeResult(`${ANSI.yellow('−')} Removed: ${removed.join(', ')}`);
    }

    if (sub === 'install' || sub === 'i') {
      const pkgJson = this.readPackageJson();
      if (!pkgJson) {
        return makeResult('', 'pnpm install: package.json not found', 1);
      }
      const deps = Object.entries(pkgJson.dependencies ?? {});
      const devDeps = Object.entries(pkgJson.devDependencies ?? {});
      const total = deps.length + devDeps.length;
      const lockLines = [
        'lockfileVersion: 9.0',
        'importers:',
        '  .:',
        ...deps.map(([k, v]) => `    ${k}: ${v}`),
        ...devDeps.map(([k, v]) => `    ${k}: ${v}`),
      ];
      this.writeFile('pnpm-lock.yaml', `${lockLines.join('\n')}\n`);
      return makeResult(
        `${ANSI.green('✓')} Resolved and installed ${total} package(s) from package.json`
      );
    }

    // F128: Script execution (pnpm run <script> or pnpm build|test|lint|typecheck|<script>)
    const scriptName = sub === 'run' ? args[1] : sub;
    const scriptArgs = sub === 'run' ? args.slice(2) : args.slice(1);
    if (!scriptName) {
      return makeResult('', 'pnpm run: missing script name', 1);
    }

    const pkgJson = this.readPackageJson();
    const scripts = pkgJson?.scripts ?? {};
    const scriptCmd = scripts[scriptName];
    if (!scriptCmd) {
      return makeResult(
        '',
        `ERR_PNPM_NO_SCRIPT  Missing script: "${scriptName}"`,
        1
      );
    }

    if (this.adapter.onRunScript) {
      const res = await this.adapter.onRunScript({
        scriptName,
        command: scriptCmd,
        args: scriptArgs,
        cwd: this.cwd,
        files: this.adapter.files,
      });
      return makeResult(res.stdout, res.stderr ?? '', res.exitCode);
    }

    const argSuffix = scriptArgs.length ? ` ${scriptArgs.join(' ')}` : '';
    return makeResult(
      [
        ANSI.dim(`> ${pkgJson?.name ?? 'prismvue-app'} ${scriptName}`),
        ANSI.cyan(`> ${scriptCmd}${argSuffix}`),
        `${ANSI.green('✓')} Script "${scriptName}" finished successfully.`,
      ].join('\n')
    );
  }

  /**
   * F134, F135, F136: prism gen / prism doctor / prism export.
   */
  private handlePrism(
    args: string[],
    makeResult: (
      stdout: string,
      stderr?: string,
      exitCode?: number,
      extra?: { data?: unknown }
    ) => ShellCommandResult
  ): ShellCommandResult {
    const sub = args[0];

    // F134: prism gen component|composable|store <Name>
    if (sub === 'gen' || sub === 'generate') {
      const kind = args[1];
      const name = args[2];
      if (!kind || !name) {
        return makeResult(
          '',
          'Usage: prism gen <component|composable|store> <Name>',
          1
        );
      }

      if (kind === 'component') {
        const generated = generateVueComponent({ name });
        this.writeFile(generated.path, generated.content);
        return makeResult(
          `${ANSI.green('✓')} Created component ${ANSI.cyan(generated.path)}`,
          '',
          0,
          { data: generated }
        );
      }

      if (kind === 'composable') {
        const generated = generateVueComposable({ name });
        this.writeFile(generated.path, generated.content);
        return makeResult(
          `${ANSI.green('✓')} Created composable ${ANSI.cyan(generated.path)}`,
          '',
          0,
          { data: generated }
        );
      }

      if (kind === 'store') {
        const generated = generatePiniaStore({ name });
        this.writeFile(generated.storeFile.path, generated.storeFile.content);
        return makeResult(
          `${ANSI.green('✓')} Created Pinia store ${ANSI.cyan(generated.storeFile.path)}`,
          '',
          0,
          { data: generated }
        );
      }

      return makeResult('', `prism gen: unknown schematic "${kind}"`, 1);
    }

    // F135: prism doctor
    if (sub === 'doctor') {
      const report = this.runDoctor();
      const lines = [
        ANSI.bold('PrismVue Doctor Report'),
        ...report.checks.map((c) => {
          const badge =
            c.status === 'ok'
              ? ANSI.green('[OK]')
              : c.status === 'warn'
                ? ANSI.yellow('[WARN]')
                : ANSI.red('[ERR]');
          return `  ${badge} ${c.message}`;
        }),
      ];
      return makeResult(lines.join('\n'), '', report.healthy ? 0 : 1, { data: report });
    }

    // F136: prism export
    if (sub === 'export') {
      const formatArg = args.find((a) => a.startsWith('--format='));
      const outArg = args.find((a) => a.startsWith('--out='));
      const format = formatArg?.split('=')[1] === 'manifest' ? 'manifest' : 'json';
      const pkg = this.readPackageJson();
      const bundle: ProjectExportBundle = {
        format,
        exportedAt: new Date().toISOString(),
        projectName: pkg?.name ?? 'prismvue-project',
        fileCount: Object.keys(this.adapter.files).length,
        files: { ...this.adapter.files },
      };

      if (outArg) {
        const outTarget = outArg.split('=')[1];
        if (outTarget) {
          const outPath = this.resolvePath(outTarget);
          this.writeFile(outPath, JSON.stringify(bundle, null, 2));
        }
      }
      this.adapter.onExport?.(bundle);

      return makeResult(
        `${ANSI.green('✓')} Exported ${bundle.fileCount} file(s) (${bundle.format}) for ${bundle.projectName}`,
        '',
        0,
        { data: bundle }
      );
    }

    return makeResult('', 'Usage: prism <gen|doctor|export>', 1);
  }

  private runDoctor(): DoctorReport {
    const checks: DoctorCheckItem[] = [];
    const pkgRaw = this.readFile('package.json');

    if (!pkgRaw) {
      checks.push({ id: 'package-json', status: 'error', message: 'Missing package.json in project root.' });
    } else {
      try {
        const pkg = JSON.parse(pkgRaw);
        checks.push({ id: 'package-json', status: 'ok', message: 'package.json is valid JSON.' });
        const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
        if (allDeps.vue) {
          checks.push({ id: 'vue-dep', status: 'ok', message: `Vue dependency found (${allDeps.vue}).` });
        } else {
          checks.push({ id: 'vue-dep', status: 'warn', message: 'Vue is not listed in dependencies.' });
        }
      } catch {
        checks.push({ id: 'package-json', status: 'error', message: 'package.json contains invalid JSON.' });
      }
    }

    if (this.readFile('tsconfig.json') !== undefined) {
      checks.push({ id: 'tsconfig', status: 'ok', message: 'tsconfig.json found.' });
    } else {
      checks.push({ id: 'tsconfig', status: 'warn', message: 'tsconfig.json is missing.' });
    }

    // Validate .vue SFC files have at least a <template> or <script>
    const vueFiles = Object.entries(this.adapter.files).filter(([k]) => k.endsWith('.vue'));
    let malformedVue = 0;
    for (const [filePath, content] of vueFiles) {
      const hasTemplate = /<template[\s>]/.test(content) && /<\/template>/.test(content);
      const hasScript = /<script[\s>]/.test(content) && /<\/script>/.test(content);
      if (!hasTemplate && !hasScript) {
        malformedVue++;
        checks.push({
          id: `sfc:${filePath}`,
          status: 'error',
          message: `${filePath}: missing balanced <template> or <script> block.`,
        });
      }
    }
    if (malformedVue === 0) {
      checks.push({
        id: 'sfc-integrity',
        status: 'ok',
        message: `Checked ${vueFiles.length} Vue SFC file(s): all valid.`,
      });
    }

    const healthy = checks.every((c) => c.status !== 'error');
    return { healthy, checks };
  }
}

/**
 * F131: Manages multiple independent terminal tabs/sessions.
 */
export class TerminalSessionManager {
  private readonly sessions = new Map<string, TerminalSession>();
  private activeSessionId: string | null = null;
  private counter = 0;
  private lineCounter = 0;
  private readonly adapterFactory: () => VirtualFsAdapter | Record<string, string>;

  constructor(adapterFactory: () => VirtualFsAdapter | Record<string, string>) {
    this.adapterFactory = adapterFactory;
  }

  public createSession(title?: string): TerminalSession {
    this.counter++;
    const id = `term-${this.counter}`;
    const session: TerminalSession = {
      id,
      title: title ?? `Terminal ${this.counter}`,
      shell: new VirtualShell(this.adapterFactory()),
      lines: [],
      createdAt: Date.now(),
    };
    this.sessions.set(id, session);
    if (!this.activeSessionId) {
      this.activeSessionId = id;
    }
    return session;
  }

  public closeSession(id: string): boolean {
    if (!this.sessions.has(id)) return false;
    this.sessions.delete(id);
    if (this.activeSessionId === id) {
      const next = this.sessions.keys().next();
      this.activeSessionId = next.done ? null : next.value;
    }
    return true;
  }

  public switchSession(id: string): TerminalSession | null {
    const found = this.sessions.get(id);
    if (!found) return null;
    this.activeSessionId = id;
    return found;
  }

  public renameSession(id: string, title: string): boolean {
    const found = this.sessions.get(id);
    if (!found) return false;
    found.title = title;
    return true;
  }

  public getSession(id: string): TerminalSession | undefined {
    return this.sessions.get(id);
  }

  public getActiveSession(): TerminalSession | null {
    return this.activeSessionId ? (this.sessions.get(this.activeSessionId) ?? null) : null;
  }

  public listSessions(): TerminalSession[] {
    return Array.from(this.sessions.values());
  }

  public async executeInSession(id: string, command: string): Promise<ShellCommandResult> {
    const session = this.sessions.get(id);
    if (!session) {
      throw new Error(`Terminal session "${id}" does not exist.`);
    }

    this.pushLine(session, 'input', `${session.shell.getCwd()} $ ${command}`);
    const result = await session.shell.exec(command);

    if (result.cleared) {
      session.lines.length = 0;
    } else {
      if (result.stdout) {
        for (const line of result.stdout.split('\n')) {
          this.pushLine(session, 'stdout', line);
        }
      }
      if (result.stderr) {
        for (const line of result.stderr.split('\n')) {
          this.pushLine(session, 'stderr', line);
        }
      }
    }

    return result;
  }

  public async executeInActive(command: string): Promise<ShellCommandResult> {
    const active = this.getActiveSession() ?? this.createSession();
    return this.executeInSession(active.id, command);
  }

  private pushLine(
    session: TerminalSession,
    stream: TerminalOutputLine['stream'],
    text: string
  ): void {
    this.lineCounter++;
    session.lines.push({
      id: `line-${this.lineCounter}`,
      timestamp: Date.now(),
      stream,
      text,
      segments: parseAnsiSegments(text),
      links: parseTerminalFileLinks(text),
    });
  }
}
