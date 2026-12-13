import { z } from 'zod';

export const WORKSPACE_SETTINGS_PATH = '.prismvue/settings.json';

export const EditorSettingsSchema = z.object({
  fontSize: z.number().int().min(10).max(32).default(14),
  fontFamily: z
    .string()
    .default("'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, monospace"),
  tabSize: z.number().int().min(1).max(8).default(2),
  insertSpaces: z.boolean().default(true),
  wordWrap: z.enum(['off', 'on', 'bounded']).default('off'),
  lineNumbers: z.enum(['on', 'off', 'relative']).default('on'),
  minimap: z.boolean().default(false),
  bracketPairColorization: z.boolean().default(true),
  cursorStyle: z.enum(['line', 'block', 'underline']).default('line'),
  scrollBeyondLastLine: z.boolean().default(false),
});

export const ThemeSettingsSchema = z.object({
  mode: z.enum(['light', 'dark', 'system']).default('dark'),
  name: z.string().default('prismvue-default'),
  highContrast: z.boolean().default(false),
});

export const DensitySchema = z.enum(['compact', 'comfortable', 'spacious']);

export const FormattingSettingsSchema = z.object({
  formatOnSave: z.boolean().default(true),
  formatOnPaste: z.boolean().default(false),
  semi: z.boolean().default(true),
  singleQuote: z.boolean().default(true),
  trailingComma: z.enum(['none', 'es5', 'all']).default('es5'),
  printWidth: z.number().int().min(40).max(200).default(100),
});

export const AutoSaveSettingsSchema = z.object({
  mode: z.enum(['off', 'afterDelay', 'onFocusChange']).default('afterDelay'),
  delayMs: z.number().int().min(100).max(60000).default(800),
});

export const I18nSettingsSchema = z.object({
  locale: z.string().min(2).max(16).default('en'),
  fallbackLocale: z.string().min(2).max(16).default('en'),
});

export const KeymapSettingsSchema = z.object({
  preset: z.enum(['default', 'vscode', 'vim', 'emacs']).default('default'),
  customBindings: z.record(z.string()).default({}),
});

export const LayoutSettingsSchema = z.object({
  sidebarPosition: z.enum(['left', 'right']).default('left'),
  sidebarVisible: z.boolean().default(true),
  panelPosition: z.enum(['bottom', 'right']).default('bottom'),
  panelVisible: z.boolean().default(true),
  activePanel: z.enum(['terminal', 'problems', 'tests', 'build', 'console']).default('terminal'),
  splitRatio: z.number().min(0.15).max(0.85).default(0.5),
  showStatusBar: z.boolean().default(true),
  showBreadcrumbs: z.boolean().default(true),
});

export const WorkspaceSettingsSchema = z.object({
  schemaVersion: z.string().default('2.0.0'),
  editor: EditorSettingsSchema.default({}),
  theme: ThemeSettingsSchema.default({}),
  density: DensitySchema.default('comfortable'),
  formatting: FormattingSettingsSchema.default({}),
  autoSave: AutoSaveSettingsSchema.default({}),
  i18n: I18nSettingsSchema.default({}),
  keymap: KeymapSettingsSchema.default({}),
  layout: LayoutSettingsSchema.default({}),
});

export type EditorSettings = z.infer<typeof EditorSettingsSchema>;
export type ThemeSettings = z.infer<typeof ThemeSettingsSchema>;
export type WorkspaceDensity = z.infer<typeof DensitySchema>;
export type FormattingSettings = z.infer<typeof FormattingSettingsSchema>;
export type AutoSaveSettings = z.infer<typeof AutoSaveSettingsSchema>;
export type I18nSettings = z.infer<typeof I18nSettingsSchema>;
export type KeymapSettings = z.infer<typeof KeymapSettingsSchema>;
export type LayoutSettings = z.infer<typeof LayoutSettingsSchema>;
export type WorkspaceSettings = z.infer<typeof WorkspaceSettingsSchema>;

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Record<string, unknown> ? DeepPartial<T[K]> : T[K];
};

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = WorkspaceSettingsSchema.parse({});

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deepMergeObjects(
  base: Record<string, unknown>,
  override: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    const existing = result[key];
    if (isPlainObject(existing) && isPlainObject(value)) {
      result[key] = deepMergeObjects(existing, value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Parses `.prismvue/settings.json` from a raw JSON string or partial object,
 * filling all omitted fields with validated defaults.
 */
export function parseWorkspaceSettings(raw: string | unknown): WorkspaceSettings {
  if (raw === undefined || raw === null || raw === '') {
    return WorkspaceSettingsSchema.parse({});
  }

  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new Error(
        `Invalid JSON in ${WORKSPACE_SETTINGS_PATH}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  if (!isPlainObject(parsed)) {
    throw new Error(`${WORKSPACE_SETTINGS_PATH} must contain a JSON object`);
  }

  const merged = deepMergeObjects(
    DEFAULT_WORKSPACE_SETTINGS as unknown as Record<string, unknown>,
    parsed
  );

  return WorkspaceSettingsSchema.parse(merged);
}

/**
 * Deeply merges a base `WorkspaceSettings` object with partial overrides
 * and validates the resulting configuration against `WorkspaceSettingsSchema`.
 */
export function mergeWorkspaceSettings(
  base: WorkspaceSettings,
  override: DeepPartial<WorkspaceSettings>
): WorkspaceSettings {
  const merged = deepMergeObjects(
    base as unknown as Record<string, unknown>,
    override as unknown as Record<string, unknown>
  );
  return WorkspaceSettingsSchema.parse(merged);
}

/**
 * Serializes workspace settings to normalized JSON for `.prismvue/settings.json`.
 */
export function serializeWorkspaceSettings(
  settings: DeepPartial<WorkspaceSettings>,
  pretty = true
): string {
  const normalized = mergeWorkspaceSettings(DEFAULT_WORKSPACE_SETTINGS, settings);
  return JSON.stringify(normalized, null, pretty ? 2 : 0) + (pretty ? '\n' : '');
}
