export type ComponentCategory = 'brand' | 'inputs' | 'navigation' | 'overlay' | 'feedback' | 'display';

export interface ComponentPropDoc {
  name: string;
  type: string;
  default?: string;
  required?: boolean;
  description: string;
}

export interface ComponentExampleDoc {
  title: string;
  code: string;
}

export interface ComponentCatalogEntry {
  name: string;
  category: ComponentCategory;
  description: string;
  accessibilityNotes: string;
  props: readonly ComponentPropDoc[];
  examples: readonly ComponentExampleDoc[];
}

export const UI_COMPONENT_CATALOG: readonly ComponentCatalogEntry[] = [
  {
    name: 'PrismMark',
    category: 'brand',
    description: 'Optical prism SVG brand mark representing PrismVue.',
    accessibilityNotes: 'Decorative SVG; wrap in labeled link or button when interactive.',
    props: [
      { name: 'size', type: 'number', default: '24', description: 'Width and height in pixels.' },
    ],
    examples: [
      { title: 'Default mark', code: '<PrismMark :size="28" />' },
    ],
  },
  {
    name: 'SemanticFileIcon',
    category: 'display',
    description: 'Semantic 16x16 SVG file icon supporting Vue, TS/TSX, JS/JSX, Vitest, Pinia, Tailwind, CSS/SCSS, HTML, JSON, Markdown, SVG, .env, .gitignore, and images.',
    accessibilityNotes: 'Uses aria-hidden="true" so surrounding file labels remain uncluttered for screen readers.',
    props: [
      { name: 'path', type: 'string', required: true, description: 'File path or filename used to resolve semantic icon kind.' },
      { name: 'language', type: 'string', description: 'Optional language hint override.' },
      { name: 'className', type: 'string', default: "'w-4 h-4 shrink-0'", description: 'CSS classes applied to the SVG element.' },
    ],
    examples: [
      { title: 'Vue SFC', code: '<SemanticFileIcon path="src/App.vue" />' },
      { title: 'Pinia Store', code: '<SemanticFileIcon path="src/stores/counter.ts" />' },
      { title: 'Vitest Spec', code: '<SemanticFileIcon path="src/App.spec.ts" />' },
    ],
  },
  {
    name: 'PvButton',
    category: 'inputs',
    description: 'Accessible action button with primary, secondary, ghost, and danger variants plus loading state.',
    accessibilityNotes: 'Sets aria-busy, aria-disabled, and visible focus rings.',
    props: [
      { name: 'variant', type: "'primary' | 'secondary' | 'ghost' | 'danger'", default: "'primary'", description: 'Visual hierarchy variant.' },
      { name: 'size', type: "'sm' | 'md' | 'lg'", default: "'md'", description: 'Density-aware button height and padding.' },
      { name: 'loading', type: 'boolean', default: 'false', description: 'Displays spinner and disables interaction.' },
      { name: 'disabled', type: 'boolean', default: 'false', description: 'Disables click interaction.' },
      { name: 'ariaLabel', type: 'string', description: 'Accessible label for icon-only buttons.' },
    ],
    examples: [
      { title: 'Primary action', code: '<PvButton variant="primary" size="md">Run Tests</PvButton>' },
      { title: 'Loading danger button', code: '<PvButton variant="danger" :loading="true">Deleting</PvButton>' },
    ],
  },
  {
    name: 'PvInput',
    category: 'inputs',
    description: 'Text input with v-model, label, error/hint messaging, prefix/suffix slots, and clear button.',
    accessibilityNotes: 'Associates label via generated id, sets aria-invalid and aria-describedby for errors and hints.',
    props: [
      { name: 'modelValue', type: 'string', default: "''", description: 'Bound input value.' },
      { name: 'label', type: 'string', description: 'Visible field label.' },
      { name: 'error', type: 'string', description: 'Error message announced via role="alert".' },
      { name: 'clearable', type: 'boolean', default: 'false', description: 'Shows a clear button when non-empty.' },
      { name: 'disabled', type: 'boolean', default: 'false', description: 'Disables the input.' },
    ],
    examples: [
      { title: 'Clearable search', code: '<PvInput v-model="query" label="Filter" clearable placeholder="Search files..." />' },
    ],
  },
  {
    name: 'PvSelect',
    category: 'inputs',
    description: 'Typed select dropdown bound via v-model with keyboard accessibility.',
    accessibilityNotes: 'Native keyboard navigation with linked label and error aria-describedby.',
    props: [
      { name: 'modelValue', type: 'string | number', required: true, description: 'Currently selected value.' },
      { name: 'options', type: 'PvSelectOption[]', required: true, description: 'Typed array of { label, value, disabled? }.' },
      { name: 'label', type: 'string', description: 'Visible field label.' },
      { name: 'disabled', type: 'boolean', default: 'false', description: 'Disables selection.' },
    ],
    examples: [
      { title: 'Theme picker', code: '<PvSelect v-model="themeId" label="Theme" :options="themeOptions" />' },
    ],
  },
  {
    name: 'PvModal',
    category: 'overlay',
    description: 'Teleported modal dialog with Escape handler, backdrop click close, and focus trap.',
    accessibilityNotes: 'Uses role="dialog", aria-modal="true", aria-labelledby, and cycles Tab focus within the modal.',
    props: [
      { name: 'open', type: 'boolean', required: true, description: 'Controls dialog visibility (v-model:open).' },
      { name: 'title', type: 'string', description: 'Dialog heading text.' },
      { name: 'description', type: 'string', description: 'Optional subtitle linked with aria-describedby.' },
      { name: 'size', type: "'sm' | 'md' | 'lg'", default: "'md'", description: 'Max width preset.' },
      { name: 'closeOnBackdrop', type: 'boolean', default: 'true', description: 'Close when clicking outside the panel.' },
      { name: 'closeOnEscape', type: 'boolean', default: 'true', description: 'Close when pressing Escape.' },
    ],
    examples: [
      { title: 'Confirm modal', code: '<PvModal v-model:open="isOpen" title="Delete File">Are you sure?</PvModal>' },
    ],
  },
  {
    name: 'PvTooltip',
    category: 'overlay',
    description: 'Lightweight tooltip supporting hover, focus, Escape dismiss, and directional placement.',
    accessibilityNotes: 'Links trigger wrapper to role="tooltip" via aria-describedby.',
    props: [
      { name: 'text', type: 'string', required: true, description: 'Tooltip text content.' },
      { name: 'placement', type: "'top' | 'bottom' | 'left' | 'right'", default: "'top'", description: 'Tooltip position relative to trigger.' },
      { name: 'delay', type: 'number', default: '150', description: 'Delay in milliseconds before showing.' },
    ],
    examples: [
      { title: 'Top tooltip', code: '<PvTooltip text="Format document (Shift+Alt+F)" placement="top"><PvButton size="sm">Format</PvButton></PvTooltip>' },
    ],
  },
  {
    name: 'PvTabs',
    category: 'navigation',
    description: 'Typed tablist component with v-model active tab and roving tabindex keyboard navigation.',
    accessibilityNotes: 'Implements WAI-ARIA Tabs pattern with role="tablist", role="tab", aria-selected, ArrowLeft/ArrowRight/Home/End.',
    props: [
      { name: 'tabs', type: 'PvTabItem[]', required: true, description: 'Array of { id, label, disabled?, badge? }.' },
      { name: 'modelValue', type: 'string', required: true, description: 'Active tab id.' },
      { name: 'ariaLabel', type: 'string', default: "'Tabs'", description: 'Accessible name for the tablist.' },
    ],
    examples: [
      { title: 'IDE panel tabs', code: '<PvTabs v-model="panel" :tabs="[{ id: \'preview\', label: \'Preview\' }, { id: \'tests\', label: \'Tests\', badge: 4 }]" />' },
    ],
  },
  {
    name: 'PvBadge',
    category: 'display',
    description: 'Compact status pill with semantic variants and optional status indicator dot.',
    accessibilityNotes: 'Uses high-contrast semantic tokens and tabular-nums for numeric counts.',
    props: [
      { name: 'variant', type: "'neutral' | 'info' | 'success' | 'warning' | 'error'", default: "'neutral'", description: 'Semantic color variant.' },
      { name: 'size', type: "'sm' | 'md'", default: "'md'", description: 'Badge size.' },
      { name: 'dot', type: 'boolean', default: 'false', description: 'Renders a leading status dot.' },
    ],
    examples: [
      { title: 'Build passed badge', code: '<PvBadge variant="success" dot>Ready</PvBadge>' },
    ],
  },
  {
    name: 'PvDropdown',
    category: 'navigation',
    description: 'Accessible menu dropdown with Escape, ArrowDown, ArrowUp, Home, and End keyboard navigation.',
    accessibilityNotes: 'Implements role="menu" and role="menuitem" with roving tabindex and focus restoration on close.',
    props: [
      { name: 'items', type: 'PvDropdownItem[]', required: true, description: 'Menu items with optional shortcut and danger flag.' },
      { name: 'align', type: "'left' | 'right'", default: "'left'", description: 'Horizontal menu alignment.' },
      { name: 'label', type: 'string', default: "'Menu'", description: 'Accessible menu label.' },
    ],
    examples: [
      { title: 'Actions menu', code: '<PvDropdown label="File actions" :items="[{ id: \'rename\', label: \'Rename\', shortcut: \'F2\' }]" @select="onSelect" />' },
    ],
  },
  {
    name: 'PvToast',
    category: 'feedback',
    description: 'Toast notification queue renderer backed by useToast with inline Undo, Reload, and View Details actions.',
    accessibilityNotes: 'Uses role="alert" + aria-live="assertive" for errors and role="status" + aria-live="polite" for other variants.',
    props: [
      { name: 'items', type: 'ToastItem[]', description: 'Optional explicit list; defaults to global useToast() queue.' },
      { name: 'position', type: "'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'", default: "'bottom-right'", description: 'Viewport anchor position.' },
    ],
    examples: [
      { title: 'Global toast host', code: '<PvToast position="bottom-right" />' },
    ],
  },
  {
    name: 'PvSkeleton',
    category: 'feedback',
    description: 'Zero-layout-shift loading skeleton (text, rect, circle) and thin progress bar (determinate or indeterminate).',
    accessibilityNotes: 'Sets aria-busy="true", role="status" or role="progressbar", and respects prefers-reduced-motion.',
    props: [
      { name: 'variant', type: "'text' | 'rect' | 'circle' | 'progress'", default: "'rect'", description: 'Skeleton shape or progress bar mode.' },
      { name: 'width', type: 'string', description: 'CSS width value.' },
      { name: 'height', type: 'string', description: 'CSS height value.' },
      { name: 'lines', type: 'number', default: '1', description: 'Line count for text variant.' },
      { name: 'progress', type: 'number', description: '0-100 value for determinate progress bar.' },
    ],
    examples: [
      { title: 'Thin compile bar', code: '<PvSkeleton variant="progress" :progress="65" />' },
      { title: 'Text placeholder', code: '<PvSkeleton variant="text" :lines="3" />' },
    ],
  },
] as const;

export function getCatalogEntry(name: string): ComponentCatalogEntry | undefined {
  return UI_COMPONENT_CATALOG.find((entry) => entry.name === name);
}

export function getCatalogByCategory(category: ComponentCategory): ComponentCatalogEntry[] {
  return UI_COMPONENT_CATALOG.filter((entry) => entry.category === category);
}

export function searchCatalog(query: string): ComponentCatalogEntry[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...UI_COMPONENT_CATALOG];
  return UI_COMPONENT_CATALOG.filter(
    (entry) =>
      entry.name.toLowerCase().includes(normalized) ||
      entry.description.toLowerCase().includes(normalized) ||
      entry.category.toLowerCase().includes(normalized)
  );
}
