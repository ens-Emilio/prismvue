import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ref } from 'vue';
import {
  BUILTIN_THEMES,
  applyThemeTokens,
  getCodeMirrorThemeColors,
  getThemeDefinition,
  listThemes,
  registerCustomTheme,
  unregisterCustomTheme,
  type BuiltinThemeId,
  type ThemeDefinition,
} from '../themes';
import { useTheme, type ThemeMode } from '../composables/useTheme';
import { useToast, clearToasts } from '../composables/useToast';
import { useRovingTabindex, useAriaAnnouncer, useReducedMotion } from '../composables/useA11y';
import { I18N_MESSAGES, SUPPORTED_LOCALES, translate, useI18n, t } from '../i18n';
import { DENSITY_MODES, DENSITY_TOKENS, applyDensity, useDensity } from '../composables/useDensity';
import { resolveFileIconKind, FILE_ICON_META } from '../components/fileIconKind';
import {
  UI_COMPONENT_CATALOG,
  getCatalogByCategory,
  getCatalogEntry,
  searchCatalog,
} from '../catalog';

function createMockRootElement() {
  const classes = new Set<string>();
  const attrs = new Map<string, string>();
  const props = new Map<string, string>();
  const style = {
    colorScheme: '',
    setProperty(name: string, value: string) {
      props.set(name, value);
    },
    getPropertyValue(name: string) {
      return props.get(name) ?? '';
    },
  };
  return {
    classList: {
      toggle(cls: string, force?: boolean) {
        if (force === undefined) {
          if (classes.has(cls)) {
            classes.delete(cls);
            return false;
          }
          classes.add(cls);
          return true;
        }
        if (force) classes.add(cls);
        else classes.delete(cls);
        return force;
      },
      contains(cls: string) {
        return classes.has(cls);
      },
    },
    setAttribute(name: string, value: string) {
      attrs.set(name, value);
    },
    getAttribute(name: string) {
      return attrs.get(name) ?? null;
    },
    style,
    _props: props,
    _classes: classes,
    _attrs: attrs,
  };
}

describe('@prismvue/ui — Themes (F202 & F203)', () => {
  const expectedBuiltins: BuiltinThemeId[] = [
    'dark',
    'light',
    'high-contrast',
    'dracula',
    'tokyo-night',
    'catppuccin',
    'github-dark',
  ];

  afterEach(() => {
    unregisterCustomTheme('nord-custom');
  });

  it('provides all 7 built-in themes with CSS tokens and CodeMirror palettes', () => {
    for (const id of expectedBuiltins) {
      const def = BUILTIN_THEMES[id];
      expect(def).toBeDefined();
      expect(def.id).toBe(id);
      expect(def.tokens['--bg-canvas']).toBeTruthy();
      expect(def.tokens['--text-primary']).toBeTruthy();
      expect(def.tokens['--accent-primary']).toBeTruthy();

      const cm = getCodeMirrorThemeColors(id);
      expect(cm.background).toBeTruthy();
      expect(cm.keyword).toBeTruthy();
      expect(cm.string).toBeTruthy();
      expect(cm.tag).toBeTruthy();
    }
  });

  it('registers and unregisters custom themes cleanly', () => {
    const custom: ThemeDefinition = {
      id: 'nord-custom',
      name: 'Nord Custom',
      description: 'Arctic bluish custom theme',
      colorScheme: 'dark',
      tokens: {
        ...BUILTIN_THEMES.dark.tokens,
        '--bg-canvas': '#2E3440',
        '--accent-primary': '#88C0D0',
      },
      codeMirror: {
        ...BUILTIN_THEMES.dark.codeMirror,
        background: '#2E3440',
        keyword: '#81A1C1',
      },
    };

    registerCustomTheme(custom);
    expect(getThemeDefinition('nord-custom').name).toBe('Nord Custom');
    expect(getCodeMirrorThemeColors('nord-custom').background).toBe('#2E3440');
    expect(listThemes().some((entry) => entry.id === 'nord-custom')).toBe(true);

    expect(unregisterCustomTheme('nord-custom')).toBe(true);
    expect(getThemeDefinition('nord-custom').id).toBe('dark');
  });

  it('applies theme tokens and colorScheme to a root element', () => {
    const root = createMockRootElement();
    applyThemeTokens('dracula', root as unknown as HTMLElement);

    expect(root.getAttribute('data-theme')).toBe('dracula');
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.style.colorScheme).toBe('dark');
    expect(root.style.getPropertyValue('--bg-surface')).toBe('#282A36');

    applyThemeTokens('light', root as unknown as HTMLElement);
    expect(root.getAttribute('data-theme')).toBe('light');
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.style.colorScheme).toBe('light');
  });

  it('preserves backward-compatible useTheme API with ThemeMode', () => {
    const api = useTheme('dark');
    api.setTheme('dark');
    const mode: ThemeMode = api.theme.value;
    expect(mode).toBe('dark');

    api.toggleTheme();
    expect(api.theme.value).toBe('light');
    expect(api.themeId.value).toBe('light');

    api.setTheme('tokyo-night');
    expect(api.themeId.value).toBe('tokyo-night');
    expect(api.theme.value).toBe('dark');
    expect(api.codeMirrorColors.value.background).toBe('#1A1B26');
  });
});

describe('@prismvue/ui — i18n (F219)', () => {
  beforeEach(() => {
    const { setLocale } = useI18n('en');
    setLocale('en');
  });

  it('has parity across en, pt-BR, and es dictionaries', () => {
    const enKeys = Object.keys(I18N_MESSAGES.en).sort();
    for (const locale of SUPPORTED_LOCALES) {
      expect(Object.keys(I18N_MESSAGES[locale]).sort()).toEqual(enKeys);
    }
  });

  it('translates keys with parameter interpolation and switches locales instantaneously', () => {
    const i18n = useI18n('en');
    expect(i18n.t('build.ready', { ms: 42 })).toBe('Ready in 42ms');

    i18n.setLocale('pt-BR');
    expect(i18n.locale.value).toBe('pt-BR');
    expect(t('build.ready', { ms: 42 })).toBe('Pronto em 42ms');
    expect(t('files.title')).toBe('Explorador');

    i18n.setLocale('es');
    expect(t('tests.summary', { passed: 5, total: 6 })).toBe('5/6 pruebas aprobadas');
  });

  it('falls back to key name for unknown translation keys', () => {
    expect(translate('en', 'non.existent.key')).toBe('non.existent.key');
  });
});

describe('@prismvue/ui — UI Density (F224)', () => {
  it('applies compact, comfortable, and spacious CSS variables to root', () => {
    const root = createMockRootElement();
    const { density, setDensity, tokens } = useDensity('comfortable');

    for (const mode of DENSITY_MODES) {
      setDensity(mode, root as unknown as HTMLElement);
      expect(density.value).toBe(mode);
      expect(root.getAttribute('data-density')).toBe(mode);
      expect(root.style.getPropertyValue('--pv-tree-row-height')).toBe(
        DENSITY_TOKENS[mode]['--pv-tree-row-height']
      );
      expect(tokens.value['--pv-density-scale']).toBe(DENSITY_TOKENS[mode]['--pv-density-scale']);
    }

    const applied = applyDensity('compact', root as unknown as HTMLElement);
    expect(applied['--pv-control-height-md']).toBe('28px');
  });
});

describe('@prismvue/ui — Accessibility (F216, F217, F218)', () => {
  it('supports roving tabindex navigation with looping, Home, and End (F216)', () => {
    const count = ref(4);
    const roving = useRovingTabindex({ count, orientation: 'vertical', loop: true });

    expect(roving.activeIndex.value).toBe(0);
    expect(roving.getTabIndex(0)).toBe(0);
    expect(roving.getTabIndex(1)).toBe(-1);

    roving.onKeydown({ key: 'ArrowDown' });
    expect(roving.activeIndex.value).toBe(1);

    roving.onKeydown({ key: 'End' });
    expect(roving.activeIndex.value).toBe(3);

    roving.onKeydown({ key: 'ArrowDown' });
    expect(roving.activeIndex.value).toBe(0);

    roving.onKeydown({ key: 'ArrowUp' });
    expect(roving.activeIndex.value).toBe(3);

    roving.onKeydown({ key: 'Home' });
    expect(roving.activeIndex.value).toBe(0);
  });

  it('announces build, tests, and diagnostics via polite and assertive live regions (F217)', () => {
    const announcer = useAriaAnnouncer();
    announcer.clear();

    announcer.announceBuild('started');
    expect(announcer.politeMessage.value).toContain('Build started');

    announcer.announceBuild('failed', 'SyntaxError in App.vue');
    expect(announcer.assertiveMessage.value).toContain('Build failed: SyntaxError in App.vue');

    announcer.announceTests(12, 0);
    expect(announcer.politeMessage.value).toContain('12 passed, 0 failed');

    announcer.announceTests(10, 2);
    expect(announcer.assertiveMessage.value).toContain('10 passed, 2 failed');

    announcer.announceDiagnostics(0, 0);
    expect(announcer.politeMessage.value).toContain('No diagnostics problems found');

    expect(announcer.history.value.length).toBe(5);
  });

  it('toggles reduced-motion class and override state (F218)', () => {
    const root = createMockRootElement();
    const { reducedMotion, setReducedMotion } = useReducedMotion();

    setReducedMotion(true, root as unknown as HTMLElement);
    expect(reducedMotion.value).toBe(true);
    expect(root.classList.contains('reduced-motion')).toBe(true);

    setReducedMotion(false, root as unknown as HTMLElement);
    expect(reducedMotion.value).toBe(false);
    expect(root.classList.contains('reduced-motion')).toBe(false);

    setReducedMotion(null, root as unknown as HTMLElement);
  });
});

describe('@prismvue/ui — Toast Queue (F213)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearToasts();
  });

  afterEach(() => {
    clearToasts();
    vi.useRealTimers();
  });

  it('queues toasts, executes inline Undo/Reload/View Details actions, and auto-dismisses', async () => {
    const toast = useToast();
    const undoSpy = vi.fn();
    const reloadSpy = vi.fn();
    const detailsSpy = vi.fn();

    const id = toast.warning('File deleted', {
      description: 'src/Counter.vue was removed.',
      duration: 4000,
      actions: [
        { label: 'Undo', kind: 'undo', onClick: undoSpy },
        { label: 'Reload', kind: 'reload', onClick: reloadSpy },
        { label: 'View Details', kind: 'details', dismissOnClick: false, onClick: detailsSpy },
      ],
    });

    expect(toast.toasts.value).toHaveLength(1);
    expect(toast.toasts.value[0]?.actions).toHaveLength(3);

    // Non-dismissing action keeps toast open
    await toast.triggerAction(id, 2);
    expect(detailsSpy).toHaveBeenCalledTimes(1);
    expect(toast.toasts.value).toHaveLength(1);

    // Default action dismisses toast
    await toast.triggerAction(id, 0);
    expect(undoSpy).toHaveBeenCalledTimes(1);
    expect(toast.toasts.value).toHaveLength(0);

    // Auto-dismiss timer
    toast.success('Build ready', { duration: 2000 });
    expect(toast.toasts.value).toHaveLength(1);
    vi.advanceTimersByTime(2000);
    expect(toast.toasts.value).toHaveLength(0);
  });
});

describe('@prismvue/ui — SemanticFileIcon Mapping (F222)', () => {
  it('resolves all supported semantic file kinds accurately', () => {
    const cases: Array<[string, string]> = [
      ['src/App.vue', 'vue'],
      ['src/main.ts', 'ts'],
      ['src/Card.tsx', 'tsx'],
      ['src/helper.js', 'js'],
      ['src/Widget.jsx', 'jsx'],
      ['src/App.test.ts', 'test'],
      ['src/App.spec.ts', 'test'],
      ['src/stores/counter.ts', 'pinia'],
      ['src/user.store.ts', 'pinia'],
      ['tailwind.config.ts', 'tailwind'],
      ['tailwind.config.js', 'tailwind'],
      ['package.json', 'json'],
      ['README.md', 'markdown'],
      ['public/logo.svg', 'svg'],
      ['src/styles/main.css', 'css'],
      ['src/styles/theme.scss', 'scss'],
      ['index.html', 'html'],
      ['.env.local', 'env'],
      ['.gitignore', 'git'],
      ['assets/hero.png', 'image'],
      ['assets/banner.webp', 'image'],
      ['LICENSE', 'default'],
    ];

    for (const [path, expected] of cases) {
      const kind = resolveFileIconKind(path);
      expect(kind, `Expected ${path} -> ${expected}`).toBe(expected);
      expect(FILE_ICON_META[kind]).toBeDefined();
    }
  });
});

describe('@prismvue/ui — Component Catalog (F225)', () => {
  it('registers all UI components with props, examples, and search helpers', () => {
    const requiredNames = [
      'PrismMark',
      'SemanticFileIcon',
      'PvButton',
      'PvInput',
      'PvSelect',
      'PvModal',
      'PvTooltip',
      'PvTabs',
      'PvBadge',
      'PvDropdown',
      'PvToast',
      'PvSkeleton',
    ];

    for (const name of requiredNames) {
      const entry = getCatalogEntry(name);
      expect(entry, `Missing catalog entry for ${name}`).toBeDefined();
      expect(entry!.props.length).toBeGreaterThan(0);
      expect(entry!.examples.length).toBeGreaterThan(0);
    }

    expect(UI_COMPONENT_CATALOG.length).toBe(requiredNames.length);
    expect(getCatalogByCategory('feedback').map((c) => c.name)).toEqual(['PvToast', 'PvSkeleton']);
    expect(searchCatalog('roving').some((c) => c.name === 'PvTabs')).toBe(true);
  });
});
