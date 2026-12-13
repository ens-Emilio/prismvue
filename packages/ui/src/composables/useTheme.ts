import { ref, computed, onMounted, getCurrentInstance } from 'vue';
import {
  applyThemeTokens,
  getCodeMirrorThemeColors,
  getThemeDefinition,
  isRegisteredTheme,
  listThemes,
  registerCustomTheme,
  type CodeMirrorThemeColors,
  type ThemeDefinition,
  type ThemeId,
} from '../themes';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'prismvue_theme_v1';
const themeId = ref<ThemeId>('dark');
const theme = ref<ThemeMode>('dark');
const registryVersion = ref(0);
let initialized = false;

function persistTheme(id: ThemeId) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, id);
    }
  } catch {
    // ignore storage errors
  }
}

function applyTheme(id: ThemeId): ThemeDefinition {
  const def = applyThemeTokens(id);
  themeId.value = def.id;
  theme.value = def.colorScheme;
  persistTheme(def.id);
  return def;
}

function initFromStorage(defaultTheme: ThemeId) {
  if (initialized) return;
  initialized = true;
  let initial: ThemeId = defaultTheme;
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored && isRegisteredTheme(stored)) {
        initial = stored;
      }
    }
  } catch {
    initial = defaultTheme;
  }
  applyTheme(initial);
}

export function useTheme(defaultMode: ThemeId = 'dark') {
  if (getCurrentInstance()) {
    onMounted(() => {
      initFromStorage(defaultMode);
    });
  } else if (!initialized) {
    initFromStorage(defaultMode);
  }

  function setTheme(modeOrId: ThemeMode | ThemeId) {
    applyTheme(modeOrId);
  }

  function toggleTheme() {
    setTheme(theme.value === 'dark' ? 'light' : 'dark');
  }

  function registerTheme(definition: ThemeDefinition): ThemeDefinition {
    const registered = registerCustomTheme(definition);
    registryVersion.value += 1;
    return registered;
  }

  const activeTheme = computed<ThemeDefinition>(() => {
    void registryVersion.value;
    return getThemeDefinition(themeId.value);
  });

  const themes = computed<ThemeDefinition[]>(() => {
    void registryVersion.value;
    return listThemes();
  });

  const codeMirrorColors = computed<CodeMirrorThemeColors>(() => {
    void registryVersion.value;
    return getCodeMirrorThemeColors(themeId.value);
  });

  return {
    theme,
    themeId,
    activeTheme,
    themes,
    codeMirrorColors,
    setTheme,
    toggleTheme,
    registerTheme,
  };
}
