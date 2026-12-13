import { ref, computed, onMounted, getCurrentInstance } from 'vue';

export type UiDensity = 'compact' | 'comfortable' | 'spacious';

export const DENSITY_MODES: readonly UiDensity[] = ['compact', 'comfortable', 'spacious'] as const;

export const DENSITY_TOKENS: Record<UiDensity, Record<string, string>> = {
  compact: {
    '--pv-density-scale': '0.85',
    '--pv-control-height-sm': '24px',
    '--pv-control-height-md': '28px',
    '--pv-control-height-lg': '34px',
    '--pv-spacing-xs': '2px',
    '--pv-spacing-sm': '6px',
    '--pv-spacing-md': '8px',
    '--pv-spacing-lg': '12px',
    '--pv-font-size-ui': '12px',
    '--pv-tree-row-height': '22px',
  },
  comfortable: {
    '--pv-density-scale': '1',
    '--pv-control-height-sm': '28px',
    '--pv-control-height-md': '34px',
    '--pv-control-height-lg': '42px',
    '--pv-spacing-xs': '4px',
    '--pv-spacing-sm': '8px',
    '--pv-spacing-md': '12px',
    '--pv-spacing-lg': '16px',
    '--pv-font-size-ui': '13px',
    '--pv-tree-row-height': '28px',
  },
  spacious: {
    '--pv-density-scale': '1.15',
    '--pv-control-height-sm': '32px',
    '--pv-control-height-md': '40px',
    '--pv-control-height-lg': '48px',
    '--pv-spacing-xs': '6px',
    '--pv-spacing-sm': '10px',
    '--pv-spacing-md': '16px',
    '--pv-spacing-lg': '22px',
    '--pv-font-size-ui': '14px',
    '--pv-tree-row-height': '34px',
  },
};

const STORAGE_KEY = 'prismvue_density_v1';
const density = ref<UiDensity>('comfortable');
let initialized = false;

export function isValidDensity(value: unknown): value is UiDensity {
  return value === 'compact' || value === 'comfortable' || value === 'spacious';
}

export function applyDensity(mode: UiDensity, target?: HTMLElement | null): Record<string, string> {
  const tokens = DENSITY_TOKENS[mode];
  const root = target ?? (typeof document !== 'undefined' ? document.documentElement : null);

  if (root) {
    root.setAttribute('data-density', mode);
    for (const [key, value] of Object.entries(tokens)) {
      root.style.setProperty(key, value);
    }
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, mode);
    }
  } catch {
    // ignore storage errors
  }

  return { ...tokens };
}

function initDensity(defaultMode: UiDensity) {
  if (initialized) return;
  initialized = true;
  let initial: UiDensity = defaultMode;
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (isValidDensity(stored)) {
        initial = stored;
      }
    }
  } catch {
    initial = defaultMode;
  }
  density.value = initial;
  applyDensity(initial);
}

export function useDensity(defaultMode: UiDensity = 'comfortable') {
  if (getCurrentInstance()) {
    onMounted(() => {
      initDensity(defaultMode);
    });
  } else if (!initialized) {
    initDensity(defaultMode);
  }

  function setDensity(mode: UiDensity, target?: HTMLElement | null) {
    density.value = mode;
    applyDensity(mode, target);
  }

  const tokens = computed<Record<string, string>>(() => ({ ...DENSITY_TOKENS[density.value] }));

  return {
    density,
    tokens,
    modes: DENSITY_MODES,
    setDensity,
  };
}
