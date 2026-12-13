<template>
  <header class="preview-toolbar" role="toolbar" aria-label="Preview controls">
    <!-- URL Bar & Navigation (F076) -->
    <div class="toolbar-group url-group">
      <button
        type="button"
        class="tb-btn"
        :disabled="!canGoBack"
        aria-label="Go back"
        title="Back"
        @click="emit('back')"
      >
        ←
      </button>
      <button
        type="button"
        class="tb-btn"
        :disabled="!canGoForward"
        aria-label="Go forward"
        title="Forward"
        @click="emit('forward')"
      >
        →
      </button>
      <button
        type="button"
        class="tb-btn"
        aria-label="Reload preview"
        title="Reload"
        @click="emit('reload')"
      >
        ↻
      </button>
      <form class="url-form" @submit.prevent="submitUrl">
        <input
          v-model="urlDraft"
          type="text"
          class="url-input"
          aria-label="Preview route URL"
          placeholder="/"
        />
      </form>
    </div>

    <!-- Viewport Presets & Rotation (F077) -->
    <div class="toolbar-group">
      <select
        class="tb-select"
        aria-label="Viewport preset"
        :value="viewportPresetId"
        @change="onViewportChange"
      >
        <option v-for="preset in presets" :key="preset.id" :value="preset.id">
          {{ preset.label }} ({{ preset.width }}×{{ preset.height }})
        </option>
      </select>

      <button
        type="button"
        class="tb-btn"
        aria-label="Rotate viewport"
        title="Rotate viewport"
        @click="emit('rotate')"
      >
        ⟳
      </button>

      <!-- Zoom (F078) -->
      <select
        class="tb-select"
        aria-label="Preview zoom"
        :value="String(zoom)"
        @change="onZoomChange"
      >
        <option v-for="level in zoomLevels" :key="String(level)" :value="String(level)">
          {{ level === 'fit' ? 'Fit' : `${level}%` }}
        </option>
      </select>
    </div>

    <!-- Network Throttle & Media Emulation (F088, F089) -->
    <div class="toolbar-group">
      <select
        class="tb-select"
        aria-label="Network throttling"
        :value="throttle"
        @change="onThrottleChange"
      >
        <option
          v-for="profile in throttleProfiles"
          :key="profile.id"
          :value="profile.id"
        >
          {{ profile.label }}
        </option>
      </select>

      <select
        class="tb-select"
        aria-label="Color scheme emulation"
        :value="mediaEmulation.prefersColorScheme"
        @change="onColorSchemeChange"
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>

      <button
        type="button"
        class="tb-btn"
        :class="{ active: mediaEmulation.prefersReducedMotion }"
        aria-label="Toggle reduced motion"
        title="Emulate prefers-reduced-motion"
        @click="toggleReducedMotion"
      >
        RM
      </button>
    </div>

    <!-- Modes, Popout, Capture, A11y, Hard Reset (F079, F090, F091, F095, F096, F097, F098) -->
    <div class="toolbar-group actions-group">
      <button
        type="button"
        class="tb-btn"
        :class="{ active: mode.dualPreview }"
        aria-label="Toggle dual preview"
        title="Dual Preview (Mobile + Desktop)"
        @click="emit('toggle-dual-preview')"
      >
        Dual
      </button>
      <button
        type="button"
        class="tb-btn"
        :class="{ active: mode.previewOnly }"
        aria-label="Toggle preview fullscreen"
        title="Preview-only fullscreen"
        @click="emit('toggle-fullscreen')"
      >
        Full
      </button>
      <button
        type="button"
        class="tb-btn"
        aria-label="Pop out preview"
        title="Open in separate window"
        @click="emit('popout')"
      >
        ↗
      </button>
      <button
        type="button"
        class="tb-btn"
        aria-label="Capture screenshot"
        title="Capture PNG screenshot"
        @click="emit('screenshot')"
      >
        Cam
      </button>
      <button
        type="button"
        class="tb-btn"
        :class="{ recording: isRecording }"
        aria-label="Toggle video recording"
        title="Record WebM video"
        @click="emit('toggle-record')"
      >
        {{ isRecording ? 'Stop' : 'Rec' }}
      </button>
      <button
        type="button"
        class="tb-btn"
        aria-label="Run accessibility audit"
        title="Run A11y audit"
        @click="emit('run-a11y')"
      >
        A11y
      </button>
      <button
        type="button"
        class="tb-btn danger"
        aria-label="Hard reset preview"
        title="Hard reset iframe & Service Worker cache"
        @click="emit('hard-reset')"
      >
        Reset
      </button>
    </div>

    <!-- Health Indicator (F100) -->
    <div
      class="health-badge"
      :class="health.healthy ? 'healthy' : 'degraded'"
      :title="`SW: ${health.serviceWorkerStatus} | HMR: ${health.lastHmrLatencyMs ?? '-'}ms`"
    >
      <span class="health-dot" aria-hidden="true" />
      <span>{{ health.serviceWorkerStatus }}</span>
      <span v-if="health.lastHmrLatencyMs !== null" class="hmr-ms">
        {{ health.lastHmrLatencyMs }}ms
      </span>
    </div>
  </header>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  VIEWPORT_PRESETS,
  ZOOM_LEVELS,
  NETWORK_THROTTLE_PROFILES,
  type ViewportPresetId,
  type ZoomLevel,
  type NetworkThrottleProfileId,
  type MediaEmulationState,
  type PreviewModeState,
  type PreviewHealthStatus,
  type ColorSchemeEmulation,
} from './viewport';

interface Props {
  url: string;
  canGoBack: boolean;
  canGoForward: boolean;
  viewportPresetId: ViewportPresetId;
  zoom: ZoomLevel;
  throttle: NetworkThrottleProfileId;
  mediaEmulation: MediaEmulationState;
  mode: PreviewModeState;
  health: PreviewHealthStatus;
  isRecording?: boolean;
}

interface Emits {
  navigate: [url: string];
  back: [];
  forward: [];
  reload: [];
  'update:viewportPresetId': [presetId: ViewportPresetId];
  rotate: [];
  'update:zoom': [zoom: ZoomLevel];
  'update:throttle': [profileId: NetworkThrottleProfileId];
  'update:mediaEmulation': [state: MediaEmulationState];
  'toggle-dual-preview': [];
  'toggle-fullscreen': [];
  popout: [];
  screenshot: [];
  'toggle-record': [];
  'run-a11y': [];
  'hard-reset': [];
}

const props = withDefaults(defineProps<Props>(), {
  isRecording: false,
});

const emit = defineEmits<Emits>();

const presets = VIEWPORT_PRESETS;
const zoomLevels = ZOOM_LEVELS;
const throttleProfiles = Object.values(NETWORK_THROTTLE_PROFILES);

const urlDraft = ref(props.url);

watch(
  () => props.url,
  (nextUrl) => {
    urlDraft.value = nextUrl;
  },
);

function submitUrl(): void {
  emit('navigate', urlDraft.value);
}

function onViewportChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value as ViewportPresetId;
  emit('update:viewportPresetId', value);
}

function onZoomChange(event: Event): void {
  const raw = (event.target as HTMLSelectElement).value;
  const next: ZoomLevel = raw === 'fit' ? 'fit' : (Number(raw) as ZoomLevel);
  emit('update:zoom', next);
}

function onThrottleChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value as NetworkThrottleProfileId;
  emit('update:throttle', value);
}

function onColorSchemeChange(event: Event): void {
  const scheme = (event.target as HTMLSelectElement).value as ColorSchemeEmulation;
  emit('update:mediaEmulation', {
    ...props.mediaEmulation,
    prefersColorScheme: scheme,
  });
}

function toggleReducedMotion(): void {
  emit('update:mediaEmulation', {
    ...props.mediaEmulation,
    prefersReducedMotion: !props.mediaEmulation.prefersReducedMotion,
  });
}
</script>

<style scoped>
.preview-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: var(--bg-secondary, #111827);
  border-bottom: 1px solid var(--border-color, #1f2937);
  color: var(--text-primary, #f3f4f6);
  font-size: 12px;
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 4px;
}

.url-group {
  flex: 1 1 200px;
  min-width: 180px;
}

.url-form {
  flex: 1;
  display: flex;
}

.url-input {
  width: 100%;
  padding: 4px 8px;
  border-radius: 4px;
  border: 1px solid var(--border-color, #374151);
  background: var(--bg-primary, #0b1120);
  color: inherit;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}

.tb-btn,
.tb-select {
  padding: 4px 7px;
  border-radius: 4px;
  border: 1px solid var(--border-color, #374151);
  background: var(--bg-tertiary, #1f2937);
  color: inherit;
  font-size: 11px;
  cursor: pointer;
}

.tb-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.tb-btn.active {
  background: #2563eb;
  border-color: #3b82f6;
  color: #ffffff;
}

.tb-btn.recording {
  background: #dc2626;
  border-color: #ef4444;
  color: #ffffff;
}

.tb-btn.danger:hover {
  border-color: #ef4444;
  color: #fca5a5;
}

.health-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  background: #1f2937;
}

.health-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f59e0b;
}

.health-badge.healthy .health-dot {
  background: #22c55e;
}

.hmr-ms {
  opacity: 0.8;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
</style>
