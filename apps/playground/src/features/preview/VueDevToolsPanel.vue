<template>
  <section class="devtools-panel" aria-label="Vue DevTools">
    <header class="devtools-header">
      <div class="devtools-tabs" role="tablist" aria-label="DevTools sections">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          role="tab"
          class="tab-btn"
          :class="{ active: activeTab === tab.id }"
          :aria-selected="activeTab === tab.id"
          @click="activeTab = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>
      <div class="devtools-actions">
        <button
          type="button"
          class="action-btn"
          :class="{ active: pickerActive }"
          @click="emit('toggle-picker')"
        >
          Picker
        </button>
        <button
          type="button"
          class="action-btn"
          :class="{ active: perfOverlayEnabled }"
          @click="emit('toggle-perf-overlay')"
        >
          FPS: {{ fps }}
        </button>
        <button type="button" class="action-btn" @click="emit('export-debug-report')">
          Export JSON
        </button>
      </div>
    </header>

    <div class="devtools-body">
      <!-- Components Tab (F080, F081, F082, F092, F093) -->
      <div v-if="activeTab === 'components'" class="tab-pane split-pane">
        <div class="pane-left">
          <input
            v-model="componentSearch"
            type="search"
            class="search-input"
            placeholder="Search components..."
            aria-label="Search Vue components"
          />
          <ul class="node-list">
            <li
              v-for="node in filteredComponents"
              :key="node.id"
              class="node-item"
              :class="{ selected: selectedComponentId === node.id }"
              @click="selectComponent(node.id)"
            >
              <span class="node-name">&lt;{{ node.name }}&gt;</span>
              <span v-if="node.file" class="node-file">{{ node.file }}</span>
            </li>
          </ul>
        </div>

        <div class="pane-right">
          <template v-if="selectedComponent">
            <h4 class="section-heading">&lt;{{ selectedComponent.name }}&gt;</h4>
            <div class="state-group">
              <h5>Props</h5>
              <div
                v-for="(val, key) in selectedComponent.props"
                :key="String(key)"
                class="kv-row"
              >
                <span class="kv-key">{{ key }}</span>
                <input
                  class="kv-input"
                  :value="formatEditable(val)"
                  :aria-label="`Edit prop ${String(key)}`"
                  @change="onEditField('prop', String(key), $event)"
                />
              </div>
            </div>
            <div class="state-group">
              <h5>Refs</h5>
              <div
                v-for="(val, key) in selectedComponent.state.refs"
                :key="String(key)"
                class="kv-row"
              >
                <span class="kv-key">{{ key }}</span>
                <input
                  class="kv-input"
                  :value="formatEditable(val)"
                  :aria-label="`Edit ref ${String(key)}`"
                  @change="onEditField('ref', String(key), $event)"
                />
              </div>
            </div>
            <div class="state-group">
              <h5>Reactive</h5>
              <div
                v-for="(val, key) in selectedComponent.state.reactive"
                :key="String(key)"
                class="kv-row"
              >
                <span class="kv-key">{{ key }}</span>
                <input
                  class="kv-input"
                  :value="formatEditable(val)"
                  :aria-label="`Edit reactive ${String(key)}`"
                  @change="onEditField('reactive', String(key), $event)"
                />
              </div>
            </div>
            <div class="state-group">
              <h5>Computed</h5>
              <div
                v-for="(val, key) in selectedComponent.state.computed"
                :key="String(key)"
                class="kv-row"
              >
                <span class="kv-key">{{ key }}</span>
                <span class="kv-readonly">{{ formatEditable(val) }}</span>
              </div>
            </div>
            <div v-if="inspectedStyles" class="state-group">
              <h5>CSS Tokens ({{ inspectedStyles.selector }})</h5>
              <div
                v-for="token in inspectedStyles.tokens"
                :key="token.name"
                class="kv-row"
              >
                <span class="kv-key">{{ token.name }}</span>
                <span class="kv-readonly">{{ token.resolvedValue }}</span>
              </div>
            </div>
          </template>
          <p v-else class="empty-msg">Select a Vue component to inspect state and props.</p>
        </div>
      </div>

      <!-- Pinia Tab (F083) -->
      <div v-else-if="activeTab === 'pinia'" class="tab-pane">
        <div v-for="store in piniaStores" :key="store.id" class="card">
          <div class="card-header">
            <strong>{{ store.id }}</strong>
            <div class="action-chips">
              <button
                v-for="action in store.actions"
                :key="action"
                type="button"
                class="chip-btn"
                @click="emit('dispatch-pinia-action', store.id, action)"
              >
                {{ action }}()
              </button>
            </div>
          </div>
          <pre class="code-block">{{ JSON.stringify({ state: store.state, getters: store.getters }, null, 2) }}</pre>
        </div>
        <p v-if="piniaStores.length === 0" class="empty-msg">No Pinia stores detected.</p>
      </div>

      <!-- Router Tab (F085) -->
      <div v-else-if="activeTab === 'router'" class="tab-pane">
        <div v-if="currentRoute" class="card">
          <strong>Active Route: {{ currentRoute.fullPath }}</strong>
          <pre class="code-block">{{ JSON.stringify({ name: currentRoute.name, params: currentRoute.params, query: currentRoute.query }, null, 2) }}</pre>
        </div>
        <div class="card">
          <strong>Registered Routes ({{ routes.length }})</strong>
          <ul class="simple-list">
            <li v-for="route in routes" :key="route.path">
              <code>{{ route.path }}</code>
              <span v-if="route.name"> ({{ route.name }})</span>
            </li>
          </ul>
        </div>
        <div class="card">
          <strong>Active Guards ({{ activeGuards.length }})</strong>
          <ul class="simple-list">
            <li v-for="guard in activeGuards" :key="guard.id">
              <code>{{ guard.type }}</code> — {{ guard.name }}
            </li>
          </ul>
        </div>
      </div>

      <!-- Timeline Tab (F084) -->
      <div v-else-if="activeTab === 'timeline'" class="tab-pane">
        <div class="filter-bar">
          <select v-model="timelineTypeFilter" class="tb-select" aria-label="Filter timeline">
            <option value="all">All events</option>
            <option value="vue-emit">Vue emits</option>
            <option value="pinia-mutation">Pinia mutations</option>
            <option value="router-navigation">Router navigations</option>
          </select>
          <button type="button" class="action-btn" @click="emit('clear-timeline')">Clear</button>
        </div>
        <ul class="simple-list">
          <li v-for="event in filteredTimeline" :key="event.id" class="timeline-row">
            <span class="badge">{{ event.type }}</span>
            <strong>{{ event.source }}</strong>: {{ event.name }}
          </li>
        </ul>
      </div>

      <!-- Network Tab (F086, F087) -->
      <div v-else-if="activeTab === 'network'" class="tab-pane">
        <div class="filter-bar">
          <span>Requests: {{ networkEntries.length }} | Active Mocks: {{ apiMocks.length }}</span>
          <button type="button" class="action-btn" @click="emit('clear-network')">Clear</button>
        </div>
        <ul class="simple-list">
          <li v-for="entry in networkEntries" :key="entry.id" class="network-row">
            <span class="badge">{{ entry.method }}</span>
            <span>{{ entry.status }}</span>
            <code>{{ entry.url }}</code>
            <span class="muted">{{ entry.durationMs }}ms</span>
            <span v-if="entry.mocked" class="badge mock">MOCK</span>
          </li>
        </ul>
      </div>

      <!-- Storage Tab (F094) -->
      <div v-else-if="activeTab === 'storage'" class="tab-pane">
        <div class="card">
          <strong>localStorage ({{ Object.keys(storage.localStorage).length }})</strong>
          <pre class="code-block">{{ JSON.stringify(storage.localStorage, null, 2) }}</pre>
        </div>
        <div class="card">
          <strong>sessionStorage ({{ Object.keys(storage.sessionStorage).length }})</strong>
          <pre class="code-block">{{ JSON.stringify(storage.sessionStorage, null, 2) }}</pre>
        </div>
        <div class="card">
          <strong>Cookies ({{ storage.cookies.length }})</strong>
          <ul class="simple-list">
            <li v-for="cookie in storage.cookies" :key="cookie.name">
              <code>{{ cookie.name }}={{ cookie.value }}</code>
            </li>
          </ul>
        </div>
      </div>

      <!-- A11y Tab (F098) -->
      <div v-else-if="activeTab === 'a11y'" class="tab-pane">
        <div v-if="a11yResult" class="card">
          <strong>A11y Score: {{ a11yResult.score }}/100 ({{ a11yResult.totalIssues }} issues)</strong>
          <ul class="simple-list">
            <li v-for="issue in a11yResult.issues" :key="issue.id">
              <span class="badge">{{ issue.severity }}</span>
              <strong>[{{ issue.category }}]</strong> {{ issue.message }}
            </li>
          </ul>
        </div>
        <p v-else class="empty-msg">Run an A11y audit from the toolbar to see results.</p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type {
  VueComponentNode,
  ComponentEditTarget,
  PiniaStoreSnapshot,
  RouterRouteRecord,
  RouterGuardInfo,
  ActiveRouteSnapshot,
  TimelineEvent,
  TimelineEventType,
  InspectedStyles,
} from './devtools';
import type {
  NetworkRequestEntry,
  ApiMockRoute,
  PreviewStorageSnapshot,
  A11yAuditResult,
} from './networkAndStorage';

type DevToolsTabId =
  | 'components'
  | 'pinia'
  | 'router'
  | 'timeline'
  | 'network'
  | 'storage'
  | 'a11y';

interface Props {
  components: VueComponentNode[];
  piniaStores?: PiniaStoreSnapshot[];
  routes?: RouterRouteRecord[];
  currentRoute?: ActiveRouteSnapshot | null;
  activeGuards?: RouterGuardInfo[];
  timeline?: TimelineEvent[];
  networkEntries?: NetworkRequestEntry[];
  apiMocks?: ApiMockRoute[];
  storage?: PreviewStorageSnapshot;
  a11yResult?: A11yAuditResult | null;
  inspectedStyles?: InspectedStyles | null;
  pickerActive?: boolean;
  perfOverlayEnabled?: boolean;
  fps?: number;
}

interface Emits {
  'select-component': [nodeId: string];
  'edit-component': [payload: { nodeId: string; target: ComponentEditTarget; key: string; value: unknown }];
  'toggle-picker': [];
  'toggle-perf-overlay': [];
  'dispatch-pinia-action': [storeId: string, actionName: string];
  'clear-timeline': [];
  'clear-network': [];
  'export-debug-report': [];
}

const props = withDefaults(defineProps<Props>(), {
  piniaStores: () => [],
  routes: () => [],
  currentRoute: null,
  activeGuards: () => [],
  timeline: () => [],
  networkEntries: () => [],
  apiMocks: () => [],
  storage: () => ({ localStorage: {}, sessionStorage: {}, cookies: [] }),
  a11yResult: null,
  inspectedStyles: null,
  pickerActive: false,
  perfOverlayEnabled: false,
  fps: 60,
});

const emit = defineEmits<Emits>();

const tabs: ReadonlyArray<{ id: DevToolsTabId; label: string }> = [
  { id: 'components', label: 'Components' },
  { id: 'pinia', label: 'Pinia' },
  { id: 'router', label: 'Router' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'network', label: 'Network' },
  { id: 'storage', label: 'Storage' },
  { id: 'a11y', label: 'A11y' },
];

const activeTab = ref<DevToolsTabId>('components');
const componentSearch = ref('');
const selectedComponentId = ref<string | null>(null);
const timelineTypeFilter = ref<'all' | TimelineEventType>('all');

function flattenTree(nodes: VueComponentNode[]): VueComponentNode[] {
  const result: VueComponentNode[] = [];
  for (const node of nodes) {
    result.push(node);
    if (node.children.length > 0) {
      result.push(...flattenTree(node.children));
    }
  }
  return result;
}

const flatComponents = computed(() => flattenTree(props.components));

const filteredComponents = computed(() => {
  const q = componentSearch.value.trim().toLowerCase();
  if (!q) return flatComponents.value;
  return flatComponents.value.filter(
    (node) =>
      node.name.toLowerCase().includes(q) ||
      (node.file?.toLowerCase().includes(q) ?? false),
  );
});

const selectedComponent = computed(
  () => flatComponents.value.find((node) => node.id === selectedComponentId.value) ?? null,
);

const filteredTimeline = computed(() => {
  if (timelineTypeFilter.value === 'all') return props.timeline;
  return props.timeline.filter((evt) => evt.type === timelineTypeFilter.value);
});

function selectComponent(nodeId: string): void {
  selectedComponentId.value = nodeId;
  emit('select-component', nodeId);
}

function formatEditable(value: unknown): string {
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

function parseEditedValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null') return null;
  if (trimmed !== '' && !Number.isNaN(Number(trimmed))) return Number(trimmed);
  try {
    return JSON.parse(trimmed);
  } catch {
    return raw;
  }
}

function onEditField(target: ComponentEditTarget, key: string, event: Event): void {
  if (!selectedComponentId.value) return;
  const raw = (event.target as HTMLInputElement).value;
  emit('edit-component', {
    nodeId: selectedComponentId.value,
    target,
    key,
    value: parseEditedValue(raw),
  });
}
</script>

<style scoped>
.devtools-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--bg-primary, #0b1120);
  color: var(--text-primary, #e5e7eb);
  font-size: 12px;
}

.devtools-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  background: var(--bg-secondary, #111827);
  border-bottom: 1px solid var(--border-color, #1f2937);
}

.devtools-tabs,
.devtools-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.tab-btn,
.action-btn,
.chip-btn,
.tb-select {
  padding: 4px 8px;
  border-radius: 4px;
  border: 1px solid var(--border-color, #374151);
  background: var(--bg-tertiary, #1f2937);
  color: inherit;
  font-size: 11px;
  cursor: pointer;
}

.tab-btn.active,
.action-btn.active {
  background: #2563eb;
  border-color: #3b82f6;
  color: #ffffff;
}

.devtools-body {
  flex: 1;
  overflow: auto;
  padding: 8px;
}

.split-pane {
  display: grid;
  grid-template-columns: 220px 1fr;
  gap: 10px;
}

.search-input,
.kv-input {
  width: 100%;
  padding: 4px 6px;
  border-radius: 4px;
  border: 1px solid #374151;
  background: #111827;
  color: inherit;
  font-size: 11px;
}

.node-list,
.simple-list {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.node-item {
  display: flex;
  justify-content: space-between;
  padding: 4px 6px;
  border-radius: 4px;
  cursor: pointer;
}

.node-item.selected {
  background: #1d4ed8;
}

.node-file,
.muted {
  opacity: 0.7;
  font-size: 11px;
}

.state-group {
  margin-bottom: 10px;
}

.state-group h5 {
  margin: 0 0 4px;
  font-size: 11px;
  text-transform: uppercase;
  opacity: 0.75;
}

.kv-row {
  display: grid;
  grid-template-columns: 120px 1fr;
  gap: 6px;
  align-items: center;
  margin-bottom: 4px;
}

.card {
  padding: 8px;
  border: 1px solid #1f2937;
  border-radius: 6px;
  margin-bottom: 8px;
  background: #111827;
}

.card-header,
.filter-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.code-block {
  margin: 0;
  padding: 6px;
  border-radius: 4px;
  background: #030712;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  overflow: auto;
}

.badge {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 4px;
  background: #1f2937;
  font-size: 10px;
  margin-right: 6px;
}

.badge.mock {
  background: #065f46;
  color: #a7f3d0;
}

.empty-msg {
  opacity: 0.65;
  margin: 8px 0;
}
</style>
