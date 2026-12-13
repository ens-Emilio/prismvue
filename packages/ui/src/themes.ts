export type BuiltinThemeId =
  | 'dark'
  | 'light'
  | 'high-contrast'
  | 'dracula'
  | 'tokyo-night'
  | 'catppuccin'
  | 'github-dark';

export type ThemeId = BuiltinThemeId | (string & {});

export type ThemeColorScheme = 'dark' | 'light';

export interface CodeMirrorThemeColors {
  background: string;
  foreground: string;
  caret: string;
  selection: string;
  selectionMatch: string;
  lineHighlight: string;
  gutterBackground: string;
  gutterForeground: string;
  gutterBorder: string;
  keyword: string;
  string: string;
  number: string;
  comment: string;
  variable: string;
  function: string;
  type: string;
  operator: string;
  tag: string;
  attribute: string;
  punctuation: string;
  property: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  description: string;
  colorScheme: ThemeColorScheme;
  tokens: Record<string, string>;
  codeMirror: CodeMirrorThemeColors;
}

export const BUILTIN_THEMES: Record<BuiltinThemeId, ThemeDefinition> = {
  dark: {
    id: 'dark',
    name: 'Obsidian Dark',
    description: 'Default PrismVue dark theme with optical emerald accents.',
    colorScheme: 'dark',
    tokens: {
      '--bg-canvas': '#090C10',
      '--bg-surface': '#0F141B',
      '--bg-elevated': '#161D27',
      '--bg-hover': '#1C2430',
      '--border-subtle': 'rgba(255, 255, 255, 0.07)',
      '--border-strong': 'rgba(255, 255, 255, 0.14)',
      '--border-focus': '#10B981',
      '--text-primary': '#F1F5F9',
      '--text-secondary': '#94A3B8',
      '--text-muted': '#64748B',
      '--accent-primary': '#10B981',
      '--accent-primary-hover': '#34D399',
      '--accent-primary-soft': 'rgba(16, 185, 129, 0.14)',
      '--sfc-template': '#10B981',
      '--sfc-script': '#38BDF8',
      '--sfc-style': '#F59E0B',
      '--sfc-test': '#A78BFA',
      '--status-error': '#F87171',
      '--status-warn': '#FBBF24',
      '--status-success': '#10B981',
      '--glass-bg': 'rgba(15, 20, 27, 0.72)',
      '--glass-bg-strong': 'rgba(22, 29, 39, 0.86)',
      '--glass-border': 'rgba(255, 255, 255, 0.1)',
      '--glass-outline': 'rgba(255, 255, 255, 0.08)',
      '--glass-shadow': '0 18px 40px -14px rgba(0, 0, 0, 0.65), 0 2px 8px rgba(0, 0, 0, 0.4)',
      '--glass-specular': 'inset 0 1px 0 rgba(255, 255, 255, 0.09)',
    },
    codeMirror: {
      background: '#0F141B',
      foreground: '#E2E8F0',
      caret: '#10B981',
      selection: 'rgba(16, 185, 129, 0.24)',
      selectionMatch: 'rgba(56, 189, 248, 0.2)',
      lineHighlight: 'rgba(255, 255, 255, 0.04)',
      gutterBackground: '#0F141B',
      gutterForeground: '#475569',
      gutterBorder: 'rgba(255, 255, 255, 0.06)',
      keyword: '#C084FC',
      string: '#34D399',
      number: '#FBBF24',
      comment: '#64748B',
      variable: '#E2E8F0',
      function: '#38BDF8',
      type: '#2DD4BF',
      operator: '#94A3B8',
      tag: '#10B981',
      attribute: '#F59E0B',
      punctuation: '#94A3B8',
      property: '#7DD3FC',
    },
  },
  light: {
    id: 'light',
    name: 'Optical Lab Light',
    description: 'Clean high-clarity light theme for bright environments.',
    colorScheme: 'light',
    tokens: {
      '--bg-canvas': '#F4F6F9',
      '--bg-surface': '#FFFFFF',
      '--bg-elevated': '#F8FAFC',
      '--bg-hover': '#EFF3F8',
      '--border-subtle': 'rgba(15, 23, 42, 0.08)',
      '--border-strong': 'rgba(15, 23, 42, 0.14)',
      '--border-focus': '#059669',
      '--text-primary': '#0F172A',
      '--text-secondary': '#475569',
      '--text-muted': '#64748B',
      '--accent-primary': '#059669',
      '--accent-primary-hover': '#047857',
      '--accent-primary-soft': 'rgba(5, 150, 105, 0.1)',
      '--sfc-template': '#059669',
      '--sfc-script': '#0284C7',
      '--sfc-style': '#D97706',
      '--sfc-test': '#7C3AED',
      '--status-error': '#DC2626',
      '--status-warn': '#D97706',
      '--status-success': '#059669',
      '--glass-bg': 'rgba(255, 255, 255, 0.72)',
      '--glass-bg-strong': 'rgba(255, 255, 255, 0.86)',
      '--glass-border': 'rgba(255, 255, 255, 0.75)',
      '--glass-outline': 'rgba(15, 23, 42, 0.08)',
      '--glass-shadow': '0 12px 32px -12px rgba(15, 23, 42, 0.12), 0 2px 6px rgba(15, 23, 42, 0.04)',
      '--glass-specular': 'inset 0 1px 0 rgba(255, 255, 255, 0.9)',
    },
    codeMirror: {
      background: '#FFFFFF',
      foreground: '#0F172A',
      caret: '#059669',
      selection: 'rgba(5, 150, 105, 0.18)',
      selectionMatch: 'rgba(2, 132, 199, 0.16)',
      lineHighlight: 'rgba(15, 23, 42, 0.035)',
      gutterBackground: '#F8FAFC',
      gutterForeground: '#94A3B8',
      gutterBorder: 'rgba(15, 23, 42, 0.08)',
      keyword: '#7C3AED',
      string: '#059669',
      number: '#B45309',
      comment: '#64748B',
      variable: '#0F172A',
      function: '#0284C7',
      type: '#0D9488',
      operator: '#475569',
      tag: '#047857',
      attribute: '#B45309',
      punctuation: '#475569',
      property: '#0369A1',
    },
  },
  'high-contrast': {
    id: 'high-contrast',
    name: 'High Contrast',
    description: 'WCAG AAA high-contrast dark theme with crisp borders and focus rings.',
    colorScheme: 'dark',
    tokens: {
      '--bg-canvas': '#000000',
      '--bg-surface': '#0A0A0A',
      '--bg-elevated': '#141414',
      '--bg-hover': '#1F1F1F',
      '--border-subtle': 'rgba(255, 255, 255, 0.35)',
      '--border-strong': 'rgba(255, 255, 255, 0.72)',
      '--border-focus': '#00FFAA',
      '--text-primary': '#FFFFFF',
      '--text-secondary': '#E5E7EB',
      '--text-muted': '#D1D5DB',
      '--accent-primary': '#00FFAA',
      '--accent-primary-hover': '#5CFFC8',
      '--accent-primary-soft': 'rgba(0, 255, 170, 0.22)',
      '--sfc-template': '#00FFAA',
      '--sfc-script': '#5CE1FF',
      '--sfc-style': '#FFD166',
      '--sfc-test': '#D6A8FF',
      '--status-error': '#FF6B6B',
      '--status-warn': '#FFD166',
      '--status-success': '#00FFAA',
      '--glass-bg': 'rgba(0, 0, 0, 0.92)',
      '--glass-bg-strong': 'rgba(10, 10, 10, 0.96)',
      '--glass-border': 'rgba(255, 255, 255, 0.65)',
      '--glass-outline': 'rgba(255, 255, 255, 0.55)',
      '--glass-shadow': '0 0 0 1px rgba(255, 255, 255, 0.6)',
      '--glass-specular': 'inset 0 1px 0 rgba(255, 255, 255, 0.35)',
    },
    codeMirror: {
      background: '#000000',
      foreground: '#FFFFFF',
      caret: '#00FFAA',
      selection: 'rgba(0, 255, 170, 0.35)',
      selectionMatch: 'rgba(92, 225, 255, 0.32)',
      lineHighlight: 'rgba(255, 255, 255, 0.12)',
      gutterBackground: '#000000',
      gutterForeground: '#D1D5DB',
      gutterBorder: 'rgba(255, 255, 255, 0.45)',
      keyword: '#FF9CEE',
      string: '#00FFAA',
      number: '#FFD166',
      comment: '#BDBDBD',
      variable: '#FFFFFF',
      function: '#5CE1FF',
      type: '#72F1B8',
      operator: '#FFFFFF',
      tag: '#00FFAA',
      attribute: '#FFD166',
      punctuation: '#E5E7EB',
      property: '#8BE9FD',
    },
  },
  dracula: {
    id: 'dracula',
    name: 'Dracula',
    description: 'Vibrant vampire-inspired dark palette.',
    colorScheme: 'dark',
    tokens: {
      '--bg-canvas': '#21222C',
      '--bg-surface': '#282A36',
      '--bg-elevated': '#303341',
      '--bg-hover': '#3A3E4E',
      '--border-subtle': 'rgba(248, 248, 242, 0.09)',
      '--border-strong': 'rgba(248, 248, 242, 0.18)',
      '--border-focus': '#BD93F9',
      '--text-primary': '#F8F8F2',
      '--text-secondary': '#C5C8E6',
      '--text-muted': '#6272A4',
      '--accent-primary': '#BD93F9',
      '--accent-primary-hover': '#D0B0FF',
      '--accent-primary-soft': 'rgba(189, 147, 249, 0.16)',
      '--sfc-template': '#50FA7B',
      '--sfc-script': '#8BE9FD',
      '--sfc-style': '#FFB86C',
      '--sfc-test': '#FF79C6',
      '--status-error': '#FF5555',
      '--status-warn': '#F1FA8C',
      '--status-success': '#50FA7B',
      '--glass-bg': 'rgba(40, 42, 54, 0.78)',
      '--glass-bg-strong': 'rgba(48, 51, 65, 0.9)',
      '--glass-border': 'rgba(189, 147, 249, 0.2)',
      '--glass-outline': 'rgba(248, 248, 242, 0.1)',
      '--glass-shadow': '0 18px 40px -14px rgba(0, 0, 0, 0.65)',
      '--glass-specular': 'inset 0 1px 0 rgba(255, 255, 255, 0.08)',
    },
    codeMirror: {
      background: '#282A36',
      foreground: '#F8F8F2',
      caret: '#F8F8F2',
      selection: 'rgba(68, 71, 90, 0.85)',
      selectionMatch: 'rgba(139, 233, 253, 0.22)',
      lineHighlight: 'rgba(68, 71, 90, 0.45)',
      gutterBackground: '#282A36',
      gutterForeground: '#6272A4',
      gutterBorder: 'rgba(248, 248, 242, 0.08)',
      keyword: '#FF79C6',
      string: '#F1FA8C',
      number: '#BD93F9',
      comment: '#6272A4',
      variable: '#F8F8F2',
      function: '#50FA7B',
      type: '#8BE9FD',
      operator: '#FF79C6',
      tag: '#FF79C6',
      attribute: '#50FA7B',
      punctuation: '#F8F8F2',
      property: '#8BE9FD',
    },
  },
  'tokyo-night': {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    description: 'Deep indigo night tones with electric cyan and violet highlights.',
    colorScheme: 'dark',
    tokens: {
      '--bg-canvas': '#16161E',
      '--bg-surface': '#1A1B26',
      '--bg-elevated': '#24283B',
      '--bg-hover': '#292E42',
      '--border-subtle': 'rgba(169, 177, 214, 0.1)',
      '--border-strong': 'rgba(169, 177, 214, 0.2)',
      '--border-focus': '#7AA2F7',
      '--text-primary': '#C0CAF5',
      '--text-secondary': '#9AA5CE',
      '--text-muted': '#565F89',
      '--accent-primary': '#7AA2F7',
      '--accent-primary-hover': '#89B4FA',
      '--accent-primary-soft': 'rgba(122, 162, 247, 0.16)',
      '--sfc-template': '#9ECE6A',
      '--sfc-script': '#7DCFFF',
      '--sfc-style': '#E0AF68',
      '--sfc-test': '#BB9AF7',
      '--status-error': '#F7768E',
      '--status-warn': '#E0AF68',
      '--status-success': '#9ECE6A',
      '--glass-bg': 'rgba(26, 27, 38, 0.78)',
      '--glass-bg-strong': 'rgba(36, 40, 59, 0.9)',
      '--glass-border': 'rgba(122, 162, 247, 0.18)',
      '--glass-outline': 'rgba(169, 177, 214, 0.1)',
      '--glass-shadow': '0 18px 40px -14px rgba(0, 0, 0, 0.7)',
      '--glass-specular': 'inset 0 1px 0 rgba(192, 202, 245, 0.08)',
    },
    codeMirror: {
      background: '#1A1B26',
      foreground: '#C0CAF5',
      caret: '#7AA2F7',
      selection: 'rgba(51, 70, 124, 0.65)',
      selectionMatch: 'rgba(125, 207, 255, 0.22)',
      lineHighlight: 'rgba(41, 46, 66, 0.55)',
      gutterBackground: '#1A1B26',
      gutterForeground: '#565F89',
      gutterBorder: 'rgba(169, 177, 214, 0.08)',
      keyword: '#BB9AF7',
      string: '#9ECE6A',
      number: '#FF9E64',
      comment: '#565F89',
      variable: '#C0CAF5',
      function: '#7AA2F7',
      type: '#2AC3DE',
      operator: '#89DDFF',
      tag: '#F7768E',
      attribute: '#73DACA',
      punctuation: '#89DDFF',
      property: '#7DCFFF',
    },
  },
  catppuccin: {
    id: 'catppuccin',
    name: 'Catppuccin Mocha',
    description: 'Soothing pastel dark theme designed for long coding sessions.',
    colorScheme: 'dark',
    tokens: {
      '--bg-canvas': '#181825',
      '--bg-surface': '#1E1E2E',
      '--bg-elevated': '#2A2B3C',
      '--bg-hover': '#313244',
      '--border-subtle': 'rgba(205, 214, 244, 0.09)',
      '--border-strong': 'rgba(205, 214, 244, 0.18)',
      '--border-focus': '#CBA6F7',
      '--text-primary': '#CDD6F4',
      '--text-secondary': '#BAC2DE',
      '--text-muted': '#6C7086',
      '--accent-primary': '#CBA6F7',
      '--accent-primary-hover': '#DDBDFC',
      '--accent-primary-soft': 'rgba(203, 166, 247, 0.16)',
      '--sfc-template': '#A6E3A1',
      '--sfc-script': '#89B4FA',
      '--sfc-style': '#FAB387',
      '--sfc-test': '#F5C2E7',
      '--status-error': '#F38BA8',
      '--status-warn': '#F9E2AF',
      '--status-success': '#A6E3A1',
      '--glass-bg': 'rgba(30, 30, 46, 0.78)',
      '--glass-bg-strong': 'rgba(42, 43, 60, 0.9)',
      '--glass-border': 'rgba(203, 166, 247, 0.18)',
      '--glass-outline': 'rgba(205, 214, 244, 0.1)',
      '--glass-shadow': '0 18px 40px -14px rgba(17, 17, 27, 0.72)',
      '--glass-specular': 'inset 0 1px 0 rgba(205, 214, 244, 0.08)',
    },
    codeMirror: {
      background: '#1E1E2E',
      foreground: '#CDD6F4',
      caret: '#F5E0DC',
      selection: 'rgba(88, 91, 112, 0.6)',
      selectionMatch: 'rgba(137, 180, 250, 0.24)',
      lineHighlight: 'rgba(49, 50, 68, 0.55)',
      gutterBackground: '#1E1E2E',
      gutterForeground: '#6C7086',
      gutterBorder: 'rgba(205, 214, 244, 0.08)',
      keyword: '#CBA6F7',
      string: '#A6E3A1',
      number: '#FAB387',
      comment: '#6C7086',
      variable: '#CDD6F4',
      function: '#89B4FA',
      type: '#F9E2AF',
      operator: '#89DCEB',
      tag: '#89B4FA',
      attribute: '#F9E2AF',
      punctuation: '#9399B2',
      property: '#94E2D5',
    },
  },
  'github-dark': {
    id: 'github-dark',
    name: 'GitHub Dark',
    description: 'Familiar GitHub Dark Default palette with balanced syntax contrast.',
    colorScheme: 'dark',
    tokens: {
      '--bg-canvas': '#0D1117',
      '--bg-surface': '#161B22',
      '--bg-elevated': '#21262D',
      '--bg-hover': '#292E36',
      '--border-subtle': 'rgba(240, 246, 252, 0.1)',
      '--border-strong': 'rgba(240, 246, 252, 0.2)',
      '--border-focus': '#58A6FF',
      '--text-primary': '#E6EDF3',
      '--text-secondary': '#8B949E',
      '--text-muted': '#6E7681',
      '--accent-primary': '#58A6FF',
      '--accent-primary-hover': '#79C0FF',
      '--accent-primary-soft': 'rgba(88, 166, 255, 0.16)',
      '--sfc-template': '#3FB950',
      '--sfc-script': '#58A6FF',
      '--sfc-style': '#D29922',
      '--sfc-test': '#BC8CFF',
      '--status-error': '#F85149',
      '--status-warn': '#D29922',
      '--status-success': '#3FB950',
      '--glass-bg': 'rgba(22, 27, 34, 0.78)',
      '--glass-bg-strong': 'rgba(33, 38, 45, 0.9)',
      '--glass-border': 'rgba(240, 246, 252, 0.12)',
      '--glass-outline': 'rgba(240, 246, 252, 0.1)',
      '--glass-shadow': '0 18px 40px -14px rgba(1, 4, 9, 0.75)',
      '--glass-specular': 'inset 0 1px 0 rgba(240, 246, 252, 0.08)',
    },
    codeMirror: {
      background: '#0D1117',
      foreground: '#E6EDF3',
      caret: '#58A6FF',
      selection: 'rgba(56, 139, 253, 0.32)',
      selectionMatch: 'rgba(63, 185, 80, 0.24)',
      lineHighlight: 'rgba(110, 118, 129, 0.12)',
      gutterBackground: '#0D1117',
      gutterForeground: '#6E7681',
      gutterBorder: 'rgba(240, 246, 252, 0.08)',
      keyword: '#FF7B72',
      string: '#A5D6FF',
      number: '#79C0FF',
      comment: '#8B949E',
      variable: '#FFA657',
      function: '#D2A8FF',
      type: '#79C0FF',
      operator: '#FF7B72',
      tag: '#7EE787',
      attribute: '#79C0FF',
      punctuation: '#E6EDF3',
      property: '#79C0FF',
    },
  },
};

const customThemes = new Map<string, ThemeDefinition>();

export function registerCustomTheme(theme: ThemeDefinition): ThemeDefinition {
  if (!theme.id || typeof theme.id !== 'string') {
    throw new Error('Custom theme must have a non-empty string id.');
  }
  const normalized: ThemeDefinition = {
    ...theme,
    tokens: { ...theme.tokens },
    codeMirror: { ...theme.codeMirror },
  };
  customThemes.set(theme.id, normalized);
  return normalized;
}

export function unregisterCustomTheme(themeId: string): boolean {
  return customThemes.delete(themeId);
}

export function isRegisteredTheme(themeId: string): boolean {
  return Object.prototype.hasOwnProperty.call(BUILTIN_THEMES, themeId) || customThemes.has(themeId);
}

export function getThemeDefinition(themeId: ThemeId): ThemeDefinition {
  const custom = customThemes.get(themeId);
  if (custom) return custom;
  if (Object.prototype.hasOwnProperty.call(BUILTIN_THEMES, themeId)) {
    return BUILTIN_THEMES[themeId as BuiltinThemeId];
  }
  return BUILTIN_THEMES.dark;
}

export function listThemes(): ThemeDefinition[] {
  return [...Object.values(BUILTIN_THEMES), ...customThemes.values()];
}

export function getCodeMirrorThemeColors(themeId: ThemeId): CodeMirrorThemeColors {
  return { ...getThemeDefinition(themeId).codeMirror };
}

export function applyThemeTokens(themeId: ThemeId, target?: HTMLElement | null): ThemeDefinition {
  const definition = getThemeDefinition(themeId);
  const root = target ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!root) return definition;

  root.classList.toggle('dark', definition.colorScheme === 'dark');
  root.setAttribute('data-theme', definition.id);
  root.style.colorScheme = definition.colorScheme;

  for (const [token, value] of Object.entries(definition.tokens)) {
    root.style.setProperty(token, value);
  }

  return definition;
}
