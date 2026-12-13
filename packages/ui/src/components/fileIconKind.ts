export type FileIconKind =
  | 'test'
  | 'pinia'
  | 'tailwind'
  | 'vue'
  | 'tsx'
  | 'ts'
  | 'jsx'
  | 'js'
  | 'json'
  | 'markdown'
  | 'svg'
  | 'scss'
  | 'css'
  | 'html'
  | 'env'
  | 'git'
  | 'image'
  | 'default';

export interface FileIconMeta {
  label: string;
  color: string;
}

export const FILE_ICON_META: Record<FileIconKind, FileIconMeta> = {
  test: { label: 'Vitest Test', color: 'var(--sfc-test)' },
  pinia: { label: 'Pinia Store', color: '#FACC15' },
  tailwind: { label: 'Tailwind Config', color: '#38BDF8' },
  vue: { label: 'Vue SFC', color: 'var(--sfc-template)' },
  tsx: { label: 'TypeScript JSX', color: '#38BDF8' },
  ts: { label: 'TypeScript', color: 'var(--sfc-script)' },
  jsx: { label: 'JavaScript JSX', color: '#F59E0B' },
  js: { label: 'JavaScript', color: '#FACC15' },
  json: { label: 'JSON', color: 'var(--text-muted)' },
  markdown: { label: 'Markdown', color: '#60A5FA' },
  svg: { label: 'SVG Vector', color: '#F59E0B' },
  scss: { label: 'SCSS / Sass', color: '#EC4899' },
  css: { label: 'CSS', color: 'var(--sfc-style)' },
  html: { label: 'HTML', color: '#F97316' },
  env: { label: 'Environment Config', color: '#EAB308' },
  git: { label: 'Git Config', color: '#F97316' },
  image: { label: 'Image Asset', color: '#A78BFA' },
  default: { label: 'File', color: 'var(--text-muted)' },
};

export function resolveFileIconKind(path: string, language?: string): FileIconKind {
  const normalized = path.trim().toLowerCase();
  const baseName = normalized.split('/').pop() ?? normalized;

  // Test files (Vitest)
  if (
    baseName.endsWith('.test.ts') ||
    baseName.endsWith('.spec.ts') ||
    baseName.endsWith('.test.tsx') ||
    baseName.endsWith('.spec.tsx') ||
    baseName.endsWith('.test.js') ||
    baseName.endsWith('.spec.js')
  ) {
    return 'test';
  }

  // Tailwind config
  if (/^tailwind\.config\.[a-z0-9]+$/.test(baseName)) {
    return 'tailwind';
  }

  // Pinia store files
  if (
    /(^|\/)stores?\//.test(normalized) ||
    baseName.includes('.store.') ||
    baseName.startsWith('use') && baseName.includes('store') ||
    baseName.includes('pinia')
  ) {
    if (baseName.endsWith('.ts') || baseName.endsWith('.js') || baseName.endsWith('.mts') || baseName.endsWith('.mjs')) {
      return 'pinia';
    }
  }

  // Dotfiles: .env and .gitignore
  if (baseName === '.env' || baseName.startsWith('.env.')) {
    return 'env';
  }
  if (baseName === '.gitignore' || baseName === '.gitattributes' || baseName === '.gitmodules') {
    return 'git';
  }

  // Vue SFC
  if (language === 'vue' || baseName.endsWith('.vue')) {
    return 'vue';
  }

  // TypeScript / TSX
  if (baseName.endsWith('.tsx')) return 'tsx';
  if (language === 'typescript' || baseName.endsWith('.ts') || baseName.endsWith('.mts') || baseName.endsWith('.cts')) {
    return 'ts';
  }

  // JavaScript / JSX
  if (baseName.endsWith('.jsx')) return 'jsx';
  if (language === 'javascript' || baseName.endsWith('.js') || baseName.endsWith('.mjs') || baseName.endsWith('.cjs')) {
    return 'js';
  }

  // Styles
  if (language === 'scss' || baseName.endsWith('.scss') || baseName.endsWith('.sass')) {
    return 'scss';
  }
  if (language === 'css' || baseName.endsWith('.css')) {
    return 'css';
  }

  // Markup & Docs
  if (language === 'html' || baseName.endsWith('.html') || baseName.endsWith('.htm')) {
    return 'html';
  }
  if (language === 'markdown' || baseName.endsWith('.md') || baseName.endsWith('.mdx')) {
    return 'markdown';
  }

  // JSON
  if (language === 'json' || baseName.endsWith('.json') || baseName.endsWith('.jsonc')) {
    return 'json';
  }

  // SVG & Raster Images
  if (baseName.endsWith('.svg')) return 'svg';
  if (
    baseName.endsWith('.png') ||
    baseName.endsWith('.webp') ||
    baseName.endsWith('.jpg') ||
    baseName.endsWith('.jpeg') ||
    baseName.endsWith('.gif') ||
    baseName.endsWith('.avif') ||
    baseName.endsWith('.ico')
  ) {
    return 'image';
  }

  return 'default';
}
