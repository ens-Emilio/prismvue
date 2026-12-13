/**
 * Vue DevTools Inspection, State Editing, Picker, Pinia, Router, Performance, CSS Tokens & Debug Export
 * Covers Phase 4 features: F080, F081, F082, F083, F084, F085, F092, F093, F099
 */

// ---------------------------------------------------------------------------
// F080 & F081 — Vue Component Tree & Live State / Props Inspector
// ---------------------------------------------------------------------------

export interface VueComponentState {
  refs: Record<string, unknown>;
  reactive: Record<string, unknown>;
  computed: Record<string, unknown>;
}

export interface VueComponentNode {
  id: string;
  name: string;
  file?: string;
  tagName?: string;
  elementSelector?: string;
  props: Record<string, unknown>;
  state: VueComponentState;
  children: VueComponentNode[];
  renderCount?: number;
}

export type ComponentEditTarget = 'prop' | 'ref' | 'reactive' | 'computed';

export interface ComponentEditEvent {
  nodeId: string;
  target: ComponentEditTarget;
  key: string;
  previousValue: unknown;
  nextValue: unknown;
  timestamp: number;
}

export type ComponentEditBridge = (event: ComponentEditEvent) => void;

export class ComponentTreeInspector {
  private roots: VueComponentNode[] = [];
  private selectedId: string | null = null;
  private readonly editListeners = new Set<ComponentEditBridge>();

  constructor(initialTree: VueComponentNode[] = []) {
    this.setTree(initialTree);
  }

  setTree(roots: VueComponentNode[]): void {
    this.roots = roots.map((node) => this.cloneNode(node));
    if (this.selectedId && !this.getNodeById(this.selectedId)) {
      this.selectedId = null;
    }
  }

  getTree(): VueComponentNode[] {
    return this.roots;
  }

  flatten(): VueComponentNode[] {
    const result: VueComponentNode[] = [];
    const visit = (nodes: VueComponentNode[]) => {
      for (const node of nodes) {
        result.push(node);
        if (node.children.length > 0) {
          visit(node.children);
        }
      }
    };
    visit(this.roots);
    return result;
  }

  getNodeById(id: string): VueComponentNode | null {
    return this.findNode(this.roots, id);
  }

  select(id: string | null): VueComponentNode | null {
    if (id === null) {
      this.selectedId = null;
      return null;
    }
    const found = this.getNodeById(id);
    if (!found) {
      return null;
    }
    this.selectedId = found.id;
    return found;
  }

  getSelected(): VueComponentNode | null {
    return this.selectedId ? this.getNodeById(this.selectedId) : null;
  }

  search(query: string): VueComponentNode[] {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return this.flatten();
    }
    return this.flatten().filter((node) => {
      const nameMatch = node.name.toLowerCase().includes(normalized);
      const idMatch = node.id.toLowerCase().includes(normalized);
      const fileMatch = node.file?.toLowerCase().includes(normalized) ?? false;
      return nameMatch || idMatch || fileMatch;
    });
  }

  updateProp(nodeId: string, key: string, value: unknown): boolean {
    return this.applyEdit(nodeId, 'prop', key, value);
  }

  updateRef(nodeId: string, key: string, value: unknown): boolean {
    return this.applyEdit(nodeId, 'ref', key, value);
  }

  updateReactive(nodeId: string, key: string, value: unknown): boolean {
    return this.applyEdit(nodeId, 'reactive', key, value);
  }

  updateComputed(nodeId: string, key: string, value: unknown): boolean {
    return this.applyEdit(nodeId, 'computed', key, value);
  }

  onEdit(listener: ComponentEditBridge): () => void {
    this.editListeners.add(listener);
    return () => {
      this.editListeners.delete(listener);
    };
  }

  private applyEdit(
    nodeId: string,
    target: ComponentEditTarget,
    key: string,
    value: unknown,
  ): boolean {
    const node = this.getNodeById(nodeId);
    if (!node) return false;

    let bucket: Record<string, unknown>;
    if (target === 'prop') {
      bucket = node.props;
    } else if (target === 'ref') {
      bucket = node.state.refs;
    } else if (target === 'reactive') {
      bucket = node.state.reactive;
    } else {
      bucket = node.state.computed;
    }

    const previousValue = bucket[key];
    bucket[key] = value;

    const event: ComponentEditEvent = {
      nodeId,
      target,
      key,
      previousValue,
      nextValue: value,
      timestamp: Date.now(),
    };
    for (const listener of this.editListeners) {
      listener(event);
    }
    return true;
  }

  private findNode(nodes: VueComponentNode[], id: string): VueComponentNode | null {
    for (const node of nodes) {
      if (node.id === id) return node;
      if (node.children.length > 0) {
        const match = this.findNode(node.children, id);
        if (match) return match;
      }
    }
    return null;
  }

  private cloneNode(node: VueComponentNode): VueComponentNode {
    return {
      ...node,
      props: { ...node.props },
      state: {
        refs: { ...node.state.refs },
        reactive: { ...node.state.reactive },
        computed: { ...node.state.computed },
      },
      children: node.children.map((child) => this.cloneNode(child)),
    };
  }
}

// ---------------------------------------------------------------------------
// F082 — Element Picker (DOM Element -> Vue Component + .vue File)
// ---------------------------------------------------------------------------

export interface PickedElementMapping {
  selector: string;
  tagName: string;
  componentId: string;
  componentName: string;
  filePath: string;
  line?: number;
  column?: number;
}

export interface PickableDomElementLike {
  selector: string;
  tagName: string;
  attributes?: Record<string, string>;
}

export class ElementPickerController {
  private active = false;
  private lastPicked: PickedElementMapping | null = null;
  private readonly mappings = new Map<string, PickedElementMapping>();
  private readonly listeners = new Set<(picked: PickedElementMapping) => void>();

  get isActive(): boolean {
    return this.active;
  }

  get selectedMapping(): PickedElementMapping | null {
    return this.lastPicked;
  }

  activate(): void {
    this.active = true;
  }

  deactivate(): void {
    this.active = false;
  }

  toggle(): boolean {
    this.active = !this.active;
    return this.active;
  }

  registerMapping(mapping: PickedElementMapping): void {
    this.mappings.set(mapping.selector, { ...mapping });
  }

  clearMappings(): void {
    this.mappings.clear();
  }

  /**
   * Resolves a DOM element to its owning Vue component and `.vue` source file.
   * Supports explicit registered mappings as well as `data-v-inspector="src/App.vue:12:4"`
   * and `data-vue-component` attributes injected by the preview runtime.
   */
  resolveElement(target: string | PickableDomElementLike): PickedElementMapping | null {
    const selector = typeof target === 'string' ? target : target.selector;
    const direct = this.mappings.get(selector);
    if (direct) {
      return { ...direct };
    }

    if (typeof target !== 'string' && target.attributes) {
      const inspectorAttr = target.attributes['data-v-inspector'];
      if (inspectorAttr) {
        const parts = inspectorAttr.split(':');
        const filePath = parts[0] ?? '';
        const line = parts[1] ? Number.parseInt(parts[1], 10) : undefined;
        const column = parts[2] ? Number.parseInt(parts[2], 10) : undefined;
        const fileName = filePath.split('/').pop() ?? 'Anonymous.vue';
        const inferredName =
          target.attributes['data-vue-component'] ??
          fileName.replace(/\.vue$/i, '');

        return {
          selector: target.selector,
          tagName: target.tagName.toLowerCase(),
          componentId: target.attributes['data-vue-uid'] ?? `${inferredName}:${selector}`,
          componentName: inferredName,
          filePath,
          ...(Number.isFinite(line) ? { line } : {}),
          ...(Number.isFinite(column) ? { column } : {}),
        };
      }
    }

    return null;
  }

  pick(target: string | PickableDomElementLike): PickedElementMapping | null {
    if (!this.active) {
      return null;
    }
    const resolved = this.resolveElement(target);
    if (!resolved) {
      return null;
    }
    this.lastPicked = resolved;
    this.active = false;
    for (const listener of this.listeners) {
      listener(resolved);
    }
    return resolved;
  }

  onPick(listener: (picked: PickedElementMapping) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

// ---------------------------------------------------------------------------
// F083 — Pinia Store Inspector & Remote Action Dispatch
// ---------------------------------------------------------------------------

export interface PiniaStoreSnapshot {
  id: string;
  state: Record<string, unknown>;
  getters: Record<string, unknown>;
  actions: string[];
}

export type PiniaActionRunner = (
  actionName: string,
  args: unknown[],
  store: PiniaStoreSnapshot,
) => unknown | Promise<unknown>;

export interface PiniaActionDispatchRecord {
  storeId: string;
  actionName: string;
  args: unknown[];
  result?: unknown;
  error?: string;
  timestamp: number;
  durationMs: number;
}

export class PiniaInspector {
  private readonly stores = new Map<string, PiniaStoreSnapshot>();
  private readonly runners = new Map<string, PiniaActionRunner>();
  private readonly dispatchLog: PiniaActionDispatchRecord[] = [];
  private readonly mutationListeners = new Set<
    (storeId: string, mutationName: string, payload: unknown) => void
  >();

  registerStore(snapshot: PiniaStoreSnapshot, runner?: PiniaActionRunner): void {
    this.stores.set(snapshot.id, {
      id: snapshot.id,
      state: { ...snapshot.state },
      getters: { ...snapshot.getters },
      actions: [...snapshot.actions],
    });
    if (runner) {
      this.runners.set(snapshot.id, runner);
    }
  }

  unregisterStore(id: string): void {
    this.stores.delete(id);
    this.runners.delete(id);
  }

  listStores(): PiniaStoreSnapshot[] {
    return Array.from(this.stores.values()).map((store) => ({
      id: store.id,
      state: { ...store.state },
      getters: { ...store.getters },
      actions: [...store.actions],
    }));
  }

  getStore(id: string): PiniaStoreSnapshot | null {
    const store = this.stores.get(id);
    if (!store) return null;
    return {
      id: store.id,
      state: { ...store.state },
      getters: { ...store.getters },
      actions: [...store.actions],
    };
  }

  patchState(id: string, patch: Record<string, unknown>): boolean {
    const store = this.stores.get(id);
    if (!store) return false;
    Object.assign(store.state, patch);
    for (const listener of this.mutationListeners) {
      listener(id, '$patch', patch);
    }
    return true;
  }

  async dispatchAction(
    storeId: string,
    actionName: string,
    ...args: unknown[]
  ): Promise<PiniaActionDispatchRecord> {
    const store = this.stores.get(storeId);
    if (!store) {
      throw new Error(`Pinia store "${storeId}" not found.`);
    }
    if (!store.actions.includes(actionName)) {
      throw new Error(`Action "${actionName}" is not registered on store "${storeId}".`);
    }

    const startedAt = Date.now();
    const runner = this.runners.get(storeId);

    try {
      const result = runner ? await runner(actionName, args, store) : undefined;
      const record: PiniaActionDispatchRecord = {
        storeId,
        actionName,
        args,
        result,
        timestamp: startedAt,
        durationMs: Math.max(0, Date.now() - startedAt),
      };
      this.dispatchLog.push(record);
      for (const listener of this.mutationListeners) {
        listener(storeId, actionName, { args, result });
      }
      return record;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const record: PiniaActionDispatchRecord = {
        storeId,
        actionName,
        args,
        error: message,
        timestamp: startedAt,
        durationMs: Math.max(0, Date.now() - startedAt),
      };
      this.dispatchLog.push(record);
      throw error;
    }
  }

  getDispatchHistory(): readonly PiniaActionDispatchRecord[] {
    return [...this.dispatchLog];
  }

  onMutation(
    listener: (storeId: string, mutationName: string, payload: unknown) => void,
  ): () => void {
    this.mutationListeners.add(listener);
    return () => {
      this.mutationListeners.delete(listener);
    };
  }
}

// ---------------------------------------------------------------------------
// F084 — Event Timeline (Vue Emits, Store Mutations & Route Navigations)
// ---------------------------------------------------------------------------

export type TimelineEventType =
  | 'vue-emit'
  | 'pinia-mutation'
  | 'router-navigation';

export interface TimelineEvent {
  id: string;
  type: TimelineEventType;
  timestamp: number;
  source: string;
  name: string;
  payload?: unknown;
  durationMs?: number;
}

export interface TimelineFilter {
  types?: TimelineEventType[];
  source?: string;
  search?: string;
  since?: number;
}

export class EventTimelineStore {
  private events: TimelineEvent[] = [];
  private sequence = 0;

  constructor(private readonly maxEvents = 500) {}

  record(
    event: Omit<TimelineEvent, 'id' | 'timestamp'> & { timestamp?: number },
  ): TimelineEvent {
    this.sequence += 1;
    const entry: TimelineEvent = {
      id: `evt-${this.sequence}`,
      type: event.type,
      timestamp: event.timestamp ?? Date.now(),
      source: event.source,
      name: event.name,
      ...(event.payload !== undefined ? { payload: event.payload } : {}),
      ...(event.durationMs !== undefined ? { durationMs: event.durationMs } : {}),
    };

    this.events.push(entry);
    if (this.events.length > this.maxEvents) {
      this.events.splice(0, this.events.length - this.maxEvents);
    }
    return entry;
  }

  recordEmit(componentName: string, eventName: string, payload?: unknown): TimelineEvent {
    return this.record({
      type: 'vue-emit',
      source: componentName,
      name: eventName,
      payload,
    });
  }

  recordStoreMutation(storeId: string, mutationName: string, payload?: unknown): TimelineEvent {
    return this.record({
      type: 'pinia-mutation',
      source: storeId,
      name: mutationName,
      payload,
    });
  }

  recordNavigation(from: string, to: string, durationMs?: number): TimelineEvent {
    return this.record({
      type: 'router-navigation',
      source: 'vue-router',
      name: `${from} -> ${to}`,
      payload: { from, to },
      durationMs,
    });
  }

  getEvents(filter: TimelineFilter = {}): TimelineEvent[] {
    const search = filter.search?.trim().toLowerCase();
    const sourceFilter = filter.source?.trim().toLowerCase();

    return this.events.filter((event) => {
      if (filter.types && filter.types.length > 0 && !filter.types.includes(event.type)) {
        return false;
      }
      if (sourceFilter && !event.source.toLowerCase().includes(sourceFilter)) {
        return false;
      }
      if (filter.since !== undefined && event.timestamp < filter.since) {
        return false;
      }
      if (search) {
        const inName = event.name.toLowerCase().includes(search);
        const inSource = event.source.toLowerCase().includes(search);
        const inPayload =
          event.payload !== undefined &&
          JSON.stringify(event.payload).toLowerCase().includes(search);
        if (!inName && !inSource && !inPayload) {
          return false;
        }
      }
      return true;
    });
  }

  clear(): void {
    this.events = [];
  }
}

// ---------------------------------------------------------------------------
// F085 — Vue Router Inspector (Routes, Params, Query & Active Guards)
// ---------------------------------------------------------------------------

export interface RouterRouteRecord {
  name?: string;
  path: string;
  componentName?: string;
  meta?: Record<string, unknown>;
  children?: RouterRouteRecord[];
}

export interface RouterGuardInfo {
  id: string;
  type: 'beforeEach' | 'beforeResolve' | 'afterEach' | 'beforeEnter';
  name: string;
  active: boolean;
}

export interface ActiveRouteSnapshot {
  path: string;
  fullPath: string;
  name?: string;
  params: Record<string, string>;
  query: Record<string, string | string[]>;
  hash?: string;
  meta?: Record<string, unknown>;
}

export class RouterInspector {
  private routes: RouterRouteRecord[] = [];
  private guards: RouterGuardInfo[] = [];
  private currentRoute: ActiveRouteSnapshot = {
    path: '/',
    fullPath: '/',
    params: {},
    query: {},
  };

  setRoutes(routes: RouterRouteRecord[]): void {
    this.routes = routes.map((route) => ({ ...route }));
  }

  getRoutes(): RouterRouteRecord[] {
    return this.routes;
  }

  setGuards(guards: RouterGuardInfo[]): void {
    this.guards = guards.map((guard) => ({ ...guard }));
  }

  getGuards(): RouterGuardInfo[] {
    return [...this.guards];
  }

  getActiveGuards(): RouterGuardInfo[] {
    return this.guards.filter((guard) => guard.active);
  }

  setCurrentRoute(snapshot: ActiveRouteSnapshot): void {
    this.currentRoute = {
      ...snapshot,
      params: { ...snapshot.params },
      query: { ...snapshot.query },
      ...(snapshot.meta ? { meta: { ...snapshot.meta } } : {}),
    };
  }

  getCurrentRoute(): ActiveRouteSnapshot {
    return this.currentRoute;
  }

  /**
   * Matches a path (with optional `?query` and `#hash`) against registered routes,
   * extracting dynamic `:param` segments.
   */
  matchPath(fullPath: string): {
    route: RouterRouteRecord | null;
    params: Record<string, string>;
    query: Record<string, string>;
  } {
    const [withoutHash = '/'] = fullPath.split('#');
    const [rawPath = '/', rawQuery = ''] = withoutHash.split('?');
    const query: Record<string, string> = {};
    if (rawQuery) {
      const searchParams = new URLSearchParams(rawQuery);
      for (const [k, v] of searchParams.entries()) {
        query[k] = v;
      }
    }

    const pathSegments = rawPath.split('/').filter(Boolean);

    for (const route of this.routes) {
      const routeSegments = route.path.split('/').filter(Boolean);
      if (routeSegments.length !== pathSegments.length) {
        continue;
      }
      const params: Record<string, string> = {};
      let matched = true;
      for (let i = 0; i < routeSegments.length; i += 1) {
        const routeSeg = routeSegments[i];
        const pathSeg = pathSegments[i];
        if (!routeSeg || !pathSeg) {
          matched = false;
          break;
        }
        if (routeSeg.startsWith(':')) {
          params[routeSeg.slice(1)] = decodeURIComponent(pathSeg);
        } else if (routeSeg !== pathSeg) {
          matched = false;
          break;
        }
      }
      if (matched) {
        return { route, params, query };
      }
    }

    return { route: null, params: {}, query };
  }
}

// ---------------------------------------------------------------------------
// F092 — Performance Overlay (FPS Meter + Component Render Count & Highlight)
// ---------------------------------------------------------------------------

export interface ComponentRenderMetric {
  componentId: string;
  componentName: string;
  renderCount: number;
  lastRenderDurationMs: number;
  totalRenderDurationMs: number;
  lastRenderedAt: number;
  highlighted: boolean;
}

export class PerformanceOverlayTracker {
  private enabled = false;
  private readonly frameTimestamps: number[] = [];
  private readonly metrics = new Map<string, ComponentRenderMetric>();
  private readonly highlightDurationMs: number;

  constructor(highlightDurationMs = 600) {
    this.highlightDurationMs = Math.max(50, highlightDurationMs);
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  recordFrame(timestampMs = Date.now()): number {
    this.frameTimestamps.push(timestampMs);
    const cutoff = timestampMs - 1000;
    while (
      this.frameTimestamps.length > 0 &&
      (this.frameTimestamps[0] ?? 0) < cutoff
    ) {
      this.frameTimestamps.shift();
    }
    return this.getFps(timestampMs);
  }

  getFps(nowMs?: number): number {
    if (this.frameTimestamps.length === 0) return 0;
    const reference = nowMs ?? this.frameTimestamps[this.frameTimestamps.length - 1] ?? 0;
    const cutoff = reference - 1000;
    const framesInWindow = this.frameTimestamps.filter((ts) => ts >= cutoff);
    return framesInWindow.length;
  }

  recordRender(
    componentId: string,
    componentName: string,
    durationMs: number,
    timestampMs = Date.now(),
  ): ComponentRenderMetric {
    const existing = this.metrics.get(componentId);
    const safeDuration = Math.max(0, Number(durationMs.toFixed(2)));
    const next: ComponentRenderMetric = existing
      ? {
          ...existing,
          componentName,
          renderCount: existing.renderCount + 1,
          lastRenderDurationMs: safeDuration,
          totalRenderDurationMs: Number(
            (existing.totalRenderDurationMs + safeDuration).toFixed(2),
          ),
          lastRenderedAt: timestampMs,
          highlighted: true,
        }
      : {
          componentId,
          componentName,
          renderCount: 1,
          lastRenderDurationMs: safeDuration,
          totalRenderDurationMs: safeDuration,
          lastRenderedAt: timestampMs,
          highlighted: true,
        };

    this.metrics.set(componentId, next);
    return { ...next };
  }

  getComponentMetrics(nowMs = Date.now()): ComponentRenderMetric[] {
    return Array.from(this.metrics.values()).map((metric) => ({
      ...metric,
      highlighted:
        metric.highlighted && nowMs - metric.lastRenderedAt <= this.highlightDurationMs,
    }));
  }

  getHotComponents(minRenderCount = 5): ComponentRenderMetric[] {
    return this.getComponentMetrics()
      .filter((metric) => metric.renderCount >= minRenderCount)
      .sort((a, b) => b.renderCount - a.renderCount);
  }

  reset(): void {
    this.frameTimestamps.length = 0;
    this.metrics.clear();
  }
}

// ---------------------------------------------------------------------------
// F093 — CSS & Design Token Inspector
// ---------------------------------------------------------------------------

export interface CssTokenEntry {
  name: string;
  value: string;
  resolvedValue: string;
  source: 'inline' | 'stylesheet' | 'inherited' | 'root';
}

export interface InspectedStyles {
  selector: string;
  computed: Record<string, string>;
  tokens: CssTokenEntry[];
}

export class CssTokenInspector {
  private lastInspection: InspectedStyles | null = null;

  inspect(
    selector: string,
    computedStyles: Record<string, string>,
    rootVariables: Record<string, string> = {},
  ): InspectedStyles {
    const tokenMap = new Map<string, CssTokenEntry>();

    for (const [name, value] of Object.entries(rootVariables)) {
      if (name.startsWith('--')) {
        tokenMap.set(name, {
          name,
          value,
          resolvedValue: this.resolveVarReferences(value, rootVariables),
          source: 'root',
        });
      }
    }

    const computed: Record<string, string> = {};
    const mergedVars: Record<string, string> = { ...rootVariables };

    for (const [key, value] of Object.entries(computedStyles)) {
      if (key.startsWith('--')) {
        mergedVars[key] = value;
      }
    }

    for (const [key, value] of Object.entries(computedStyles)) {
      if (key.startsWith('--')) {
        tokenMap.set(key, {
          name: key,
          value,
          resolvedValue: this.resolveVarReferences(value, mergedVars),
          source: 'inline',
        });
      } else {
        computed[key] = this.resolveVarReferences(value, mergedVars);
      }
    }

    this.lastInspection = {
      selector,
      computed,
      tokens: Array.from(tokenMap.values()),
    };
    return this.lastInspection;
  }

  getLastInspection(): InspectedStyles | null {
    return this.lastInspection;
  }

  searchTokens(query: string): CssTokenEntry[] {
    if (!this.lastInspection) return [];
    const normalized = query.trim().toLowerCase();
    if (!normalized) return this.lastInspection.tokens;
    return this.lastInspection.tokens.filter(
      (token) =>
        token.name.toLowerCase().includes(normalized) ||
        token.value.toLowerCase().includes(normalized) ||
        token.resolvedValue.toLowerCase().includes(normalized),
    );
  }

  private resolveVarReferences(
    rawValue: string,
    variables: Record<string, string>,
    depth = 0,
  ): string {
    if (depth > 5 || !rawValue.includes('var(')) {
      return rawValue;
    }
    return rawValue.replace(
      /var\(\s*(--[a-zA-Z0-9-_]+)\s*(?:,\s*([^)]+))?\)/g,
      (_match, varName: string, fallback?: string) => {
        const resolved = variables[varName];
        if (resolved !== undefined) {
          return this.resolveVarReferences(resolved.trim(), variables, depth + 1);
        }
        return fallback ? fallback.trim() : `var(${varName})`;
      },
    );
  }
}

// ---------------------------------------------------------------------------
// F099 — Export DOM / Component Debug Report as JSON
// ---------------------------------------------------------------------------

export interface DomDebugReportInput {
  url?: string;
  domHtml?: string;
  components: VueComponentNode[];
  piniaStores?: PiniaStoreSnapshot[];
  router?: {
    currentRoute: ActiveRouteSnapshot;
    routes: RouterRouteRecord[];
    activeGuards: RouterGuardInfo[];
  };
  timeline?: TimelineEvent[];
  performance?: {
    fps: number;
    components: ComponentRenderMetric[];
  };
  inspectedStyles?: InspectedStyles | null;
}

export interface DomDebugReport {
  version: '1.0';
  generatedAt: string;
  url: string;
  domSummary: {
    htmlLength: number;
    componentCount: number;
  };
  components: VueComponentNode[];
  piniaStores?: PiniaStoreSnapshot[];
  router?: DomDebugReportInput['router'];
  timeline?: TimelineEvent[];
  performance?: DomDebugReportInput['performance'];
  inspectedStyles?: InspectedStyles | null;
}

function countComponents(nodes: VueComponentNode[]): number {
  let total = 0;
  for (const node of nodes) {
    total += 1 + countComponents(node.children);
  }
  return total;
}

function safeJsonStringify(value: unknown, pretty: boolean): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(
    value,
    (_key, val: unknown) => {
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) {
          return '[Circular]';
        }
        seen.add(val);
      }
      if (typeof val === 'bigint') {
        return val.toString();
      }
      return val;
    },
    pretty ? 2 : undefined,
  );
}

export function exportDomDebugReport(
  input: DomDebugReportInput,
  options: { pretty?: boolean } = {},
): { report: DomDebugReport; json: string } {
  const report: DomDebugReport = {
    version: '1.0',
    generatedAt: new Date().toISOString(),
    url: input.url ?? '/',
    domSummary: {
      htmlLength: input.domHtml?.length ?? 0,
      componentCount: countComponents(input.components),
    },
    components: input.components,
    ...(input.piniaStores ? { piniaStores: input.piniaStores } : {}),
    ...(input.router ? { router: input.router } : {}),
    ...(input.timeline ? { timeline: input.timeline } : {}),
    ...(input.performance ? { performance: input.performance } : {}),
    ...(input.inspectedStyles !== undefined
      ? { inspectedStyles: input.inspectedStyles }
      : {}),
  };

  return {
    report,
    json: safeJsonStringify(report, options.pretty ?? true),
  };
}
