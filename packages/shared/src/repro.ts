import { z } from 'zod';
import { SCHEMA_VERSION } from './schemas.js';

export const REPRO_HASH_PREFIX = '#repro=';

const IGNORED_PATH_PATTERNS = [
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)dist(\/|$)/,
  /(^|\/)\.git(\/|$)/,
  /(^|\/)coverage(\/|$)/,
  /\.lock$/,
  /pnpm-lock\.yaml$/,
  /package-lock\.json$/,
];

export const EncodedReproPayloadSchema = z.object({
  v: z.string().default(SCHEMA_VERSION),
  t: z.string().optional(),
  a: z.string().optional(),
  d: z.record(z.string()).default({}),
  f: z.record(z.string()),
  m: z
    .object({
      vue: z.string().optional(),
      vite: z.string().optional(),
      typescript: z.string().optional(),
      vitest: z.string().optional(),
    })
    .optional(),
});

export type EncodedReproPayload = z.infer<typeof EncodedReproPayloadSchema>;

export interface EncodeReproOptions {
  dependencies?: Record<string, string>;
  activeFile?: string;
  title?: string;
  vueVersion?: string;
  viteVersion?: string;
  typescriptVersion?: string;
  vitestVersion?: string;
  maxFiles?: number;
}

export interface MinimalReproInput {
  title?: string;
  description?: string;
  steps?: string[];
  expectedBehavior?: string;
  actualBehavior?: string;
  files: Record<string, string>;
  dependencies?: Record<string, string>;
  activeFile?: string;
  baseUrl?: string;
  prismVueVersion?: string;
  browser?: string;
  os?: string;
}

export interface MinimalReproReport {
  schemaVersion: string;
  title: string;
  versions: {
    vue: string;
    vite: string;
    typescript: string;
    vitest: string;
    prismVue: string;
  };
  environment: {
    browser: string;
    os: string;
  };
  includedFiles: string[];
  omittedFiles: string[];
  totalBytes: number;
  encodedBytes: number;
  urlHash: string;
  shareUrl: string;
  description?: string;
  steps: string[];
  expectedBehavior?: string;
  actualBehavior?: string;
  files: Record<string, string>;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64Url(bytes: Uint8Array): string {
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = i + 1 < bytes.length ? (bytes[i + 1] ?? 0) : 0;
    const c = i + 2 < bytes.length ? (bytes[i + 2] ?? 0) : 0;
    const triple = (a << 16) | (b << 8) | c;

    output += BASE64_CHARS[(triple >> 18) & 0x3f];
    output += BASE64_CHARS[(triple >> 12) & 0x3f];
    output += i + 1 < bytes.length ? BASE64_CHARS[(triple >> 6) & 0x3f] : '';
    output += i + 2 < bytes.length ? BASE64_CHARS[triple & 0x3f] : '';
  }
  return output.replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
    throw new Error('Invalid base64url reproduction payload');
  }
  const clean = normalized.replace(/=+$/, '');
  const byteLength = Math.floor((clean.length * 3) / 4);
  const bytes = new Uint8Array(byteLength);

  let byteIndex = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = BASE64_CHARS.indexOf(clean[i] ?? 'A');
    const c2 = BASE64_CHARS.indexOf(clean[i + 1] ?? 'A');
    const c3 = i + 2 < clean.length ? BASE64_CHARS.indexOf(clean[i + 2] ?? 'A') : 0;
    const c4 = i + 3 < clean.length ? BASE64_CHARS.indexOf(clean[i + 3] ?? 'A') : 0;
    const triple = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;

    if (byteIndex < byteLength) bytes[byteIndex++] = (triple >> 16) & 0xff;
    if (byteIndex < byteLength) bytes[byteIndex++] = (triple >> 8) & 0xff;
    if (byteIndex < byteLength) bytes[byteIndex++] = triple & 0xff;
  }

  return bytes;
}

function utf8Encode(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function shouldIncludeFile(path: string): boolean {
  return !IGNORED_PATH_PATTERNS.some((pattern) => pattern.test(path));
}

function extractVersions(
  files: Record<string, string>,
  dependencies: Record<string, string> = {}
): { vue: string; vite: string; typescript: string; vitest: string } {
  const pkgDeps: Record<string, string> = {};
  const pkgJsonContent = files['package.json'] ?? files['/package.json'];
  if (pkgJsonContent) {
    try {
      const pkg = JSON.parse(pkgJsonContent) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      Object.assign(pkgDeps, pkg.devDependencies ?? {}, pkg.dependencies ?? {});
    } catch {
      // Ignore malformed package.json during version probing
    }
  }
  const merged = { ...pkgDeps, ...dependencies };
  return {
    vue: merged.vue ?? 'unknown',
    vite: merged.vite ?? 'unknown',
    typescript: merged.typescript ?? 'unknown',
    vitest: merged.vitest ?? 'unknown',
  };
}

/**
 * Encodes a minimal project snapshot into a URL-safe hash string (`#repro=...`)
 * suitable for sharing in GitHub issues and PrismVue playground links.
 */
export function encodeProjectToUrlHash(
  files: Record<string, string>,
  options: EncodeReproOptions = {}
): string {
  const maxFiles = options.maxFiles ?? 30;
  const filteredFiles: Record<string, string> = {};
  const sortedPaths = Object.keys(files).sort();

  for (const path of sortedPaths) {
    if (Object.keys(filteredFiles).length >= maxFiles) break;
    if (!shouldIncludeFile(path)) continue;
    const content = files[path];
    if (typeof content === 'string') {
      filteredFiles[path] = content;
    }
  }

  const detected = extractVersions(filteredFiles, options.dependencies);
  const payload: EncodedReproPayload = {
    v: SCHEMA_VERSION,
    t: options.title,
    a: options.activeFile,
    d: options.dependencies ?? {},
    f: filteredFiles,
    m: {
      vue: options.vueVersion ?? detected.vue,
      vite: options.viteVersion ?? detected.vite,
      typescript: options.typescriptVersion ?? detected.typescript,
      vitest: options.vitestVersion ?? detected.vitest,
    },
  };

  const json = JSON.stringify(payload);
  const encoded = bytesToBase64Url(utf8Encode(json));
  return `${REPRO_HASH_PREFIX}${encoded}`;
}

/**
 * Decodes a reproduction URL hash (`#repro=...`, `repro=...`, or raw base64url payload)
 * and validates its structure with Zod.
 */
export function decodeProjectFromUrlHash(hash: string): EncodedReproPayload {
  let raw = hash.trim();
  const hashIndex = raw.indexOf(REPRO_HASH_PREFIX);
  if (hashIndex !== -1) {
    raw = raw.slice(hashIndex + REPRO_HASH_PREFIX.length);
  } else if (raw.startsWith('repro=')) {
    raw = raw.slice('repro='.length);
  } else if (raw.startsWith('#')) {
    raw = raw.slice(1);
  }

  if (!raw) {
    throw new Error('Empty reproduction hash');
  }

  const bytes = base64UrlToBytes(raw);
  const jsonText = utf8Decode(bytes);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (error) {
    throw new Error(
      `Failed to parse reproduction payload JSON: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  return EncodedReproPayloadSchema.parse(parsed);
}

/**
 * Generates a structured minimal reproduction report containing Vue/Vite versions,
 * pruned workspace files, size metrics, and a shareable URL hash.
 */
export function generateMinimalRepro(input: MinimalReproInput): MinimalReproReport {
  const includedFiles: string[] = [];
  const omittedFiles: string[] = [];
  const prunedFiles: Record<string, string> = {};
  let totalBytes = 0;

  for (const path of Object.keys(input.files).sort()) {
    const content = input.files[path];
    if (typeof content !== 'string') continue;
    if (!shouldIncludeFile(path)) {
      omittedFiles.push(path);
      continue;
    }
    prunedFiles[path] = content;
    includedFiles.push(path);
    totalBytes += utf8Encode(content).byteLength;
  }

  const detected = extractVersions(prunedFiles, input.dependencies);
  const title = input.title?.trim() || 'Minimal Reproduction';
  const urlHash = encodeProjectToUrlHash(prunedFiles, {
    dependencies: input.dependencies,
    activeFile: input.activeFile ?? includedFiles[0],
    title,
    vueVersion: detected.vue,
    viteVersion: detected.vite,
    typescriptVersion: detected.typescript,
    vitestVersion: detected.vitest,
  });

  const baseUrl = (input.baseUrl ?? 'https://prismvue.dev/play/repro').replace(/#.*$/, '');
  const shareUrl = `${baseUrl}${urlHash}`;

  return {
    schemaVersion: SCHEMA_VERSION,
    title,
    versions: {
      vue: detected.vue,
      vite: detected.vite,
      typescript: detected.typescript,
      vitest: detected.vitest,
      prismVue: input.prismVueVersion ?? SCHEMA_VERSION,
    },
    environment: {
      browser: input.browser ?? 'unknown',
      os: input.os ?? 'unknown',
    },
    includedFiles,
    omittedFiles,
    totalBytes,
    encodedBytes: utf8Encode(urlHash).byteLength,
    urlHash,
    shareUrl,
    description: input.description,
    steps: input.steps ?? ['Open the reproduction link above', 'Observe the issue'],
    expectedBehavior: input.expectedBehavior,
    actualBehavior: input.actualBehavior,
    files: prunedFiles,
  };
}

/**
 * Formats a `MinimalReproReport` into GitHub-ready Markdown for bug reports.
 */
export function formatReproMarkdown(report: MinimalReproReport): string {
  const lines: string[] = [
    `## ${report.title}`,
    '',
    '### Reproduction Link',
    `[Open in PrismVue Playground](${report.shareUrl})`,
    '',
    '### Environment',
    '| Package / Runtime | Version |',
    '| --- | --- |',
    `| Vue | \`${report.versions.vue}\` |`,
    `| Vite | \`${report.versions.vite}\` |`,
    `| TypeScript | \`${report.versions.typescript}\` |`,
    `| Vitest | \`${report.versions.vitest}\` |`,
    `| PrismVue | \`${report.versions.prismVue}\` |`,
    `| Browser | \`${report.environment.browser}\` |`,
    `| OS | \`${report.environment.os}\` |`,
    '',
  ];

  if (report.description) {
    lines.push('### Description', report.description, '');
  }

  if (report.steps.length > 0) {
    lines.push('### Steps to Reproduce');
    report.steps.forEach((step, index) => {
      lines.push(`${index + 1}. ${step}`);
    });
    lines.push('');
  }

  if (report.expectedBehavior) {
    lines.push('### Expected Behavior', report.expectedBehavior, '');
  }

  if (report.actualBehavior) {
    lines.push('### Actual Behavior', report.actualBehavior, '');
  }

  lines.push(
    '### Included Files',
    `Total: ${report.includedFiles.length} file(s), ${report.totalBytes} bytes (encoded payload: ${report.encodedBytes} bytes).`,
    ''
  );

  for (const filePath of report.includedFiles) {
    lines.push(`- \`${filePath}\``);
  }

  return lines.join('\n');
}
