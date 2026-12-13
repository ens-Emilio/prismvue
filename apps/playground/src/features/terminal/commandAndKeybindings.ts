/**
 * Unified Command Palette (F137–F138), Keybindings Manager (F139),
 * Task Runner (F140), Local Webhook Manager (F149),
 * and Output Channel Manager (F150).
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function resolveDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore restricted storage access
  }
  return null;
}

// ============================================================================
// F137 & F138: Unified Command Palette with MRU Ranking
// ============================================================================

export type PaletteMode = 'commands' | 'files' | 'symbols' | 'goto-line';

export interface PaletteCommandItem {
  id: string;
  label: string;
  category?: string;
  shortcut?: string;
  keywords?: string[];
  handler?: () => void | Promise<void>;
}

export interface PaletteFileItem {
  path: string;
  name?: string;
}

export interface PaletteSymbolItem {
  id?: string;
  name: string;
  kind: 'function' | 'class' | 'component' | 'variable' | 'interface' | 'method' | 'prop';
  filePath: string;
  line: number;
}

export interface PaletteSearchResultItem {
  id: string;
  mode: PaletteMode;
  label: string;
  detail?: string;
  score: number;
  mruRank?: number;
  line?: number;
  filePath?: string;
  shortcut?: string;
}

export interface PaletteQueryResult {
  mode: PaletteMode;
  query: string;
  lineNumber?: number;
  items: PaletteSearchResultItem[];
}

function fuzzyScore(query: string, target: string): number {
  const q = query.trim().toLowerCase();
  const t = target.toLowerCase();
  if (!q) return 1;
  if (t === q) return 100;
  if (t.startsWith(q)) return 85;
  const idx = t.indexOf(q);
  if (idx !== -1) return 70 - Math.min(idx, 20);

  // Subsequence fuzzy match
  let qi = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      consecutive++;
      if (consecutive > maxConsecutive) maxConsecutive = consecutive;
    } else {
      consecutive = 0;
    }
  }
  if (qi < q.length) return 0;
  return 20 + maxConsecutive * 5;
}

export class UnifiedCommandPalette {
  private readonly commands = new Map<string, PaletteCommandItem>();
  private files: PaletteFileItem[] = [];
  private symbols: PaletteSymbolItem[] = [];
  private mruOrder: string[] = [];
  private readonly maxMru: number;
  private readonly storage: StorageLike | null;
  private readonly storageKey: string;

  constructor(options?: {
    maxMru?: number;
    storage?: StorageLike | null;
    storageKey?: string;
  }) {
    this.maxMru = options?.maxMru ?? 50;
    this.storage = options?.storage !== undefined ? options.storage : resolveDefaultStorage();
    this.storageKey = options?.storageKey ?? 'prismvue:palette-mru';
    this.loadMru();
  }

  public registerCommand(item: PaletteCommandItem): void {
    this.commands.set(item.id, item);
  }

  public unregisterCommand(id: string): boolean {
    return this.commands.delete(id);
  }

  public setFiles(files: Array<string | PaletteFileItem>): void {
    this.files = files.map((f) =>
      typeof f === 'string'
        ? { path: f, name: f.split('/').pop() ?? f }
        : { path: f.path, name: f.name ?? f.path.split('/').pop() ?? f.path }
    );
  }

  public setSymbols(symbols: PaletteSymbolItem[]): void {
    this.symbols = [...symbols];
  }

  public parseMode(rawInput: string): { mode: PaletteMode; query: string } {
    if (rawInput.startsWith('>')) {
      return { mode: 'commands', query: rawInput.slice(1).trim() };
    }
    if (rawInput.startsWith('@')) {
      return { mode: 'symbols', query: rawInput.slice(1).trim() };
    }
    if (rawInput.startsWith(':')) {
      return { mode: 'goto-line', query: rawInput.slice(1).trim() };
    }
    return { mode: 'files', query: rawInput.trim() };
  }

  public recordUsage(id: string): void {
    this.mruOrder = [id, ...this.mruOrder.filter((x) => x !== id)].slice(0, this.maxMru);
    this.saveMru();
  }

  public getMruList(): string[] {
    return [...this.mruOrder];
  }

  public async executeCommand(id: string): Promise<boolean> {
    const cmd = this.commands.get(id);
    if (!cmd) return false;
    this.recordUsage(id);
    if (cmd.handler) {
      await cmd.handler();
    }
    return true;
  }

  public search(rawInput: string): PaletteQueryResult {
    const { mode, query } = this.parseMode(rawInput);

    if (mode === 'goto-line') {
      const parsedLine = Number.parseInt(query, 10);
      const validLine = !Number.isNaN(parsedLine) && parsedLine > 0 ? parsedLine : undefined;
      return {
        mode,
        query,
        lineNumber: validLine,
        items: validLine
          ? [
              {
                id: `goto:${validLine}`,
                mode: 'goto-line',
                label: `Go to Line ${validLine}`,
                line: validLine,
                score: 100,
              },
            ]
          : [],
      };
    }

    const candidates: PaletteSearchResultItem[] = [];

    if (mode === 'commands') {
      for (const cmd of this.commands.values()) {
        const searchText = [cmd.category, cmd.label, ...(cmd.keywords ?? [])]
          .filter(Boolean)
          .join(' ');
        const score = fuzzyScore(query, searchText);
        if (score > 0) {
          const mruIdx = this.mruOrder.indexOf(cmd.id);
          candidates.push({
            id: cmd.id,
            mode: 'commands',
            label: cmd.category ? `${cmd.category}: ${cmd.label}` : cmd.label,
            detail: cmd.shortcut,
            shortcut: cmd.shortcut,
            score,
            mruRank: mruIdx >= 0 ? mruIdx : undefined,
          });
        }
      }
    } else if (mode === 'files') {
      for (const file of this.files) {
        const score = Math.max(
          fuzzyScore(query, file.path),
          fuzzyScore(query, file.name ?? file.path)
        );
        if (score > 0) {
          const id = `file:${file.path}`;
          const mruIdx = this.mruOrder.indexOf(id);
          candidates.push({
            id,
            mode: 'files',
            label: file.name ?? file.path,
            detail: file.path,
            filePath: file.path,
            score,
            mruRank: mruIdx >= 0 ? mruIdx : undefined,
          });
        }
      }
    } else if (mode === 'symbols') {
      for (const sym of this.symbols) {
        const score = fuzzyScore(query, `${sym.name} ${sym.kind}`);
        if (score > 0) {
          const id = sym.id ?? `sym:${sym.filePath}:${sym.line}:${sym.name}`;
          const mruIdx = this.mruOrder.indexOf(id);
          candidates.push({
            id,
            mode: 'symbols',
            label: sym.name,
            detail: `${sym.kind} • ${sym.filePath}:${sym.line}`,
            filePath: sym.filePath,
            line: sym.line,
            score,
            mruRank: mruIdx >= 0 ? mruIdx : undefined,
          });
        }
      }
    }

    // F138: Sort by MRU boost first when query is empty or equal score, with MRU bonus on filtered queries
    candidates.sort((a, b) => {
      const aMruBonus = a.mruRank !== undefined ? Math.max(10, 60 - a.mruRank * 2) : 0;
      const bMruBonus = b.mruRank !== undefined ? Math.max(10, 60 - b.mruRank * 2) : 0;
      const aTotal = a.score + aMruBonus;
      const bTotal = b.score + bMruBonus;
      if (bTotal !== aTotal) return bTotal - aTotal;
      return a.label.localeCompare(b.label);
    });

    return { mode, query, items: candidates };
  }

  private loadMru(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.mruOrder = parsed.filter((x): x is string => typeof x === 'string');
        }
      }
    } catch {
      // Ignore corrupt storage
    }
  }

  private saveMru(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.mruOrder));
    } catch {
      // Ignore quota errors
    }
  }
}

// ============================================================================
// F139: Keybindings Manager with Conflict Detection, Reset & Persistence
// ============================================================================

export interface KeybindingEntry {
  commandId: string;
  combo: string;
  description?: string;
  isCustom: boolean;
}

export interface KeybindingConflict {
  combo: string;
  commandIds: string[];
}

export function normalizeKeyCombo(combo: string): string {
  const parts = combo
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);

  const modifiers: string[] = [];
  const keys: string[] = [];

  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === 'ctrl' || lower === 'control') modifiers.push('Ctrl');
    else if (lower === 'cmd' || lower === 'meta' || lower === 'mod') modifiers.push('Mod');
    else if (lower === 'alt' || lower === 'option') modifiers.push('Alt');
    else if (lower === 'shift') modifiers.push('Shift');
    else keys.push(part.length === 1 ? part.toUpperCase() : part);
  }

  const modOrder = ['Mod', 'Ctrl', 'Alt', 'Shift'];
  const uniqueMods = Array.from(new Set(modifiers)).sort(
    (a, b) => modOrder.indexOf(a) - modOrder.indexOf(b)
  );
  return [...uniqueMods, ...keys].join('+');
}

export class KeybindingsManager {
  private readonly defaults = new Map<string, { combo: string; description?: string }>();
  private readonly overrides = new Map<string, string>();
  private readonly storage: StorageLike | null;
  private readonly storageKey: string;

  constructor(options?: {
    defaults?: Array<{ commandId: string; combo: string; description?: string }>;
    storage?: StorageLike | null;
    storageKey?: string;
  }) {
    this.storage = options?.storage !== undefined ? options.storage : resolveDefaultStorage();
    this.storageKey = options?.storageKey ?? 'prismvue:keybindings';

    if (options?.defaults) {
      for (const item of options.defaults) {
        this.registerDefault(item.commandId, item.combo, item.description);
      }
    }
    this.loadFromStorage();
  }

  public registerDefault(commandId: string, combo: string, description?: string): void {
    this.defaults.set(commandId, { combo: normalizeKeyCombo(combo), description });
  }

  public setKeybinding(commandId: string, combo: string): {
    combo: string;
    conflicts: KeybindingConflict[];
  } {
    const normalized = normalizeKeyCombo(combo);
    this.overrides.set(commandId, normalized);
    this.saveToStorage();
    return {
      combo: normalized,
      conflicts: this.getConflictsFor(normalized),
    };
  }

  public resetKeybinding(commandId: string): void {
    this.overrides.delete(commandId);
    this.saveToStorage();
  }

  public resetAll(): void {
    this.overrides.clear();
    if (this.storage) {
      this.storage.removeItem(this.storageKey);
    }
  }

  public getKeybinding(commandId: string): string | undefined {
    return this.overrides.get(commandId) ?? this.defaults.get(commandId)?.combo;
  }

  public listKeybindings(): KeybindingEntry[] {
    const ids = new Set<string>([...this.defaults.keys(), ...this.overrides.keys()]);
    const result: KeybindingEntry[] = [];
    for (const id of ids) {
      const override = this.overrides.get(id);
      const def = this.defaults.get(id);
      const combo = override ?? def?.combo;
      if (combo) {
        result.push({
          commandId: id,
          combo,
          description: def?.description,
          isCustom: override !== undefined && override !== def?.combo,
        });
      }
    }
    return result.sort((a, b) => a.commandId.localeCompare(b.commandId));
  }

  public detectConflicts(): KeybindingConflict[] {
    const byCombo = new Map<string, string[]>();
    for (const entry of this.listKeybindings()) {
      const list = byCombo.get(entry.combo) ?? [];
      list.push(entry.commandId);
      byCombo.set(entry.combo, list);
    }
    const conflicts: KeybindingConflict[] = [];
    for (const [combo, commandIds] of byCombo.entries()) {
      if (commandIds.length > 1) {
        conflicts.push({ combo, commandIds });
      }
    }
    return conflicts;
  }

  public getConflictsFor(combo: string): KeybindingConflict[] {
    const normalized = normalizeKeyCombo(combo);
    return this.detectConflicts().filter((c) => c.combo === normalized);
  }

  public resolveCommand(combo: string): string[] {
    const normalized = normalizeKeyCombo(combo);
    return this.listKeybindings()
      .filter((entry) => entry.combo === normalized)
      .map((entry) => entry.commandId);
  }

  public exportJson(): string {
    return JSON.stringify(Object.fromEntries(this.overrides.entries()), null, 2);
  }

  public importJson(raw: string): void {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Keybindings JSON must be an object mapping commandId to combo.');
    }
    this.overrides.clear();
    for (const [commandId, combo] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof combo === 'string' && combo.trim()) {
        this.overrides.set(commandId, normalizeKeyCombo(combo));
      }
    }
    this.saveToStorage();
  }

  private loadFromStorage(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof v === 'string') {
              this.overrides.set(k, normalizeKeyCombo(v));
            }
          }
        }
      }
    } catch {
      // Ignore corrupt storage
    }
  }

  private saveToStorage(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(
        this.storageKey,
        JSON.stringify(Object.fromEntries(this.overrides.entries()))
      );
    } catch {
      // Ignore quota errors
    }
  }
}

// ============================================================================
// F140: Task Runner (Sequential / Parallel Project Macros)
// ============================================================================

export interface TaskStepDefinition {
  name: string;
  command: string;
}

export interface TaskDefinition {
  id: string;
  label: string;
  mode: 'sequential' | 'parallel';
  steps: TaskStepDefinition[];
  continueOnError?: boolean;
}

export interface TaskStepExecutionResult {
  name: string;
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface TaskRunResult {
  taskId: string;
  label: string;
  mode: 'sequential' | 'parallel';
  success: boolean;
  steps: TaskStepExecutionResult[];
  totalDurationMs: number;
}

export type TaskCommandExecutor = (
  command: string
) => Promise<{ exitCode: number; stdout: string; stderr: string }> | { exitCode: number; stdout: string; stderr: string };

export class TaskRunner {
  private readonly tasks = new Map<string, TaskDefinition>();
  private readonly executor: TaskCommandExecutor;

  constructor(executor: TaskCommandExecutor) {
    this.executor = executor;
  }

  public registerTask(task: TaskDefinition): void {
    this.tasks.set(task.id, task);
  }

  public removeTask(id: string): boolean {
    return this.tasks.delete(id);
  }

  public getTask(id: string): TaskDefinition | undefined {
    return this.tasks.get(id);
  }

  public listTasks(): TaskDefinition[] {
    return Array.from(this.tasks.values());
  }

  public async runTask(id: string): Promise<TaskRunResult> {
    const task = this.tasks.get(id);
    if (!task) {
      throw new Error(`Task "${id}" is not registered.`);
    }

    const runStart = Date.now();
    const runStep = async (step: TaskStepDefinition): Promise<TaskStepExecutionResult> => {
      const stepStart = Date.now();
      try {
        const res = await this.executor(step.command);
        return {
          name: step.name,
          command: step.command,
          exitCode: res.exitCode,
          stdout: res.stdout,
          stderr: res.stderr,
          durationMs: Date.now() - stepStart,
        };
      } catch (err) {
        return {
          name: step.name,
          command: step.command,
          exitCode: 1,
          stdout: '',
          stderr: err instanceof Error ? err.message : String(err),
          durationMs: Date.now() - stepStart,
        };
      }
    };

    let stepResults: TaskStepExecutionResult[] = [];
    if (task.mode === 'parallel') {
      stepResults = await Promise.all(task.steps.map(runStep));
    } else {
      for (const step of task.steps) {
        const res = await runStep(step);
        stepResults.push(res);
        if (res.exitCode !== 0 && !task.continueOnError) {
          break;
        }
      }
    }

    const success = stepResults.every((s) => s.exitCode === 0);
    return {
      taskId: task.id,
      label: task.label,
      mode: task.mode,
      success,
      steps: stepResults,
      totalDurationMs: Date.now() - runStart,
    };
  }
}

// ============================================================================
// F149: Local Webhook Manager (post-build, post-test, etc.)
// ============================================================================

export type LocalWebhookEvent = 'post-build' | 'post-test' | 'post-lint' | 'custom';

export interface LocalWebhookPayload {
  event: LocalWebhookEvent;
  timestamp: number;
  success: boolean;
  metadata?: Record<string, unknown>;
}

export interface LocalWebhookRegistration {
  id: string;
  event: LocalWebhookEvent;
  name: string;
  enabled: boolean;
  handler: (payload: LocalWebhookPayload) => void | Promise<void>;
}

export interface LocalWebhookDelivery {
  hookId: string;
  hookName: string;
  event: LocalWebhookEvent;
  timestamp: number;
  ok: boolean;
  error?: string;
}

export class LocalWebhookManager {
  private readonly hooks = new Map<string, LocalWebhookRegistration>();
  private readonly deliveries: LocalWebhookDelivery[] = [];

  public register(hook: Omit<LocalWebhookRegistration, 'enabled'> & { enabled?: boolean }): void {
    this.hooks.set(hook.id, {
      ...hook,
      enabled: hook.enabled ?? true,
    });
  }

  public unregister(id: string): boolean {
    return this.hooks.delete(id);
  }

  public setEnabled(id: string, enabled: boolean): boolean {
    const hook = this.hooks.get(id);
    if (!hook) return false;
    hook.enabled = enabled;
    return true;
  }

  public listHooks(event?: LocalWebhookEvent): LocalWebhookRegistration[] {
    const all = Array.from(this.hooks.values());
    return event ? all.filter((h) => h.event === event) : all;
  }

  public async trigger(
    event: LocalWebhookEvent,
    payload: Omit<LocalWebhookPayload, 'event' | 'timestamp'>
  ): Promise<LocalWebhookDelivery[]> {
    const fullPayload: LocalWebhookPayload = {
      event,
      timestamp: Date.now(),
      ...payload,
    };

    const targets = this.listHooks(event).filter((h) => h.enabled);
    const results: LocalWebhookDelivery[] = [];

    for (const hook of targets) {
      try {
        await hook.handler(fullPayload);
        const delivery: LocalWebhookDelivery = {
          hookId: hook.id,
          hookName: hook.name,
          event,
          timestamp: Date.now(),
          ok: true,
        };
        this.deliveries.push(delivery);
        results.push(delivery);
      } catch (err) {
        const delivery: LocalWebhookDelivery = {
          hookId: hook.id,
          hookName: hook.name,
          event,
          timestamp: Date.now(),
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
        this.deliveries.push(delivery);
        results.push(delivery);
      }
    }

    return results;
  }

  public getDeliveryHistory(): LocalWebhookDelivery[] {
    return [...this.deliveries];
  }
}

// ============================================================================
// F150: Output Channel Manager (Vite Worker, VFS, Collab, Vitest, Tasks)
// ============================================================================

export type DefaultOutputChannel = 'Vite Worker' | 'VFS' | 'Collab' | 'Vitest' | 'Tasks';
export type OutputLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface OutputLogEntry {
  id: string;
  channel: string;
  level: OutputLogLevel;
  message: string;
  timestamp: number;
}

export interface OutputChannelFilter {
  levels?: OutputLogLevel[];
  search?: string;
  since?: number;
  until?: number;
}

export const DEFAULT_OUTPUT_CHANNELS: readonly DefaultOutputChannel[] = [
  'Vite Worker',
  'VFS',
  'Collab',
  'Vitest',
  'Tasks',
] as const;

export class OutputChannelManager {
  private readonly channels = new Map<string, OutputLogEntry[]>();
  private readonly listeners = new Set<(entry: OutputLogEntry) => void>();
  private counter = 0;

  constructor(initialChannels: readonly string[] = DEFAULT_OUTPUT_CHANNELS) {
    for (const name of initialChannels) {
      this.channels.set(name, []);
    }
  }

  public ensureChannel(name: string): void {
    if (!this.channels.has(name)) {
      this.channels.set(name, []);
    }
  }

  public listChannels(): string[] {
    return Array.from(this.channels.keys());
  }

  public append(
    channel: string,
    message: string,
    level: OutputLogLevel = 'info',
    timestamp = Date.now()
  ): OutputLogEntry {
    this.ensureChannel(channel);
    this.counter++;
    const entry: OutputLogEntry = {
      id: `out-${this.counter}`,
      channel,
      level,
      message,
      timestamp,
    };
    this.channels.get(channel)!.push(entry);
    for (const listener of this.listeners) {
      listener(entry);
    }
    return entry;
  }

  public clear(channel?: string): void {
    if (channel) {
      const list = this.channels.get(channel);
      if (list) list.length = 0;
      return;
    }
    for (const list of this.channels.values()) {
      list.length = 0;
    }
  }

  public getEntries(channel: string, filter?: OutputChannelFilter): OutputLogEntry[] {
    const entries = this.channels.get(channel) ?? [];
    if (!filter) return [...entries];

    const q = filter.search?.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filter.levels && filter.levels.length > 0 && !filter.levels.includes(entry.level)) {
        return false;
      }
      if (q && !entry.message.toLowerCase().includes(q)) {
        return false;
      }
      if (filter.since !== undefined && entry.timestamp < filter.since) {
        return false;
      }
      if (filter.until !== undefined && entry.timestamp > filter.until) {
        return false;
      }
      return true;
    });
  }

  public formatEntry(entry: OutputLogEntry): string {
    const iso = new Date(entry.timestamp).toISOString();
    return `[${iso}] [${entry.channel}] [${entry.level.toUpperCase()}] ${entry.message}`;
  }

  public subscribe(listener: (entry: OutputLogEntry) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
