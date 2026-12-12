import { ref, onMounted } from 'vue';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'prismvue_theme_v1';
const theme = ref<ThemeMode>('dark');
let initialized = false;

function applyTheme(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', mode === 'dark');
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export function useTheme(defaultMode: ThemeMode = 'dark') {
  onMounted(() => {
    if (!initialized) {
      initialized = true;
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === 'light' || stored === 'dark') {
          theme.value = stored;
        } else {
          theme.value = defaultMode;
        }
      } catch {
        theme.value = defaultMode;
      }
      applyTheme(theme.value);
    }
  });

  function setTheme(mode: ThemeMode) {
    theme.value = mode;
    applyTheme(mode);
  }

  function toggleTheme() {
    setTheme(theme.value === 'dark' ? 'light' : 'dark');
  }

  return {
    theme,
    setTheme,
    toggleTheme,
  };
}
