// Brand & Semantic Components (Preserved exports)
export { default as PrismMark } from './components/PrismMark.vue';
export { default as SemanticFileIcon } from './components/SemanticFileIcon.vue';
export {
  resolveFileIconKind,
  FILE_ICON_META,
  type FileIconKind,
  type FileIconMeta,
} from './components/fileIconKind';

// Reusable UI Primitives (F201, F213, F223)
export { default as PvButton } from './components/primitives/PvButton.vue';
export { default as PvInput } from './components/primitives/PvInput.vue';
export { default as PvSelect } from './components/primitives/PvSelect.vue';
export { default as PvModal } from './components/primitives/PvModal.vue';
export { default as PvTooltip } from './components/primitives/PvTooltip.vue';
export { default as PvTabs } from './components/primitives/PvTabs.vue';
export { default as PvBadge } from './components/primitives/PvBadge.vue';
export { default as PvDropdown } from './components/primitives/PvDropdown.vue';
export { default as PvToast } from './components/primitives/PvToast.vue';
export { default as PvSkeleton } from './components/primitives/PvSkeleton.vue';

// Themes (F202 & F203)
export {
  BUILTIN_THEMES,
  registerCustomTheme,
  unregisterCustomTheme,
  isRegisteredTheme,
  getThemeDefinition,
  listThemes,
  applyThemeTokens,
  getCodeMirrorThemeColors,
  type BuiltinThemeId,
  type ThemeId,
  type ThemeColorScheme,
  type ThemeDefinition,
  type CodeMirrorThemeColors,
} from './themes';
export { useTheme, type ThemeMode } from './composables/useTheme';

// Toast Queue (F213)
export {
  useToast,
  pushToast,
  dismissToast,
  clearToasts,
  triggerToastAction,
  type ToastVariant,
  type ToastActionKind,
  type ToastAction,
  type ToastOptions,
  type ToastItem,
} from './composables/useToast';

// Accessibility (F216, F217, F218)
export {
  useRovingTabindex,
  useAriaAnnouncer,
  announce,
  useReducedMotion,
  type RovingOrientation,
  type RovingTabindexOptions,
  type KeydownLikeEvent,
  type AriaPoliteness,
  type AriaAnnouncement,
} from './composables/useA11y';

// Internationalization (F219)
export {
  I18N_MESSAGES,
  SUPPORTED_LOCALES,
  isSupportedLocale,
  translate,
  t,
  useI18n,
  type Locale,
  type I18nParams,
} from './i18n';

// UI Density (F224)
export {
  DENSITY_MODES,
  DENSITY_TOKENS,
  isValidDensity,
  applyDensity,
  useDensity,
  type UiDensity,
} from './composables/useDensity';

// Component Catalog (F225)
export {
  UI_COMPONENT_CATALOG,
  getCatalogEntry,
  getCatalogByCategory,
  searchCatalog,
  type ComponentCategory,
  type ComponentPropDoc,
  type ComponentExampleDoc,
  type ComponentCatalogEntry,
} from './catalog';
