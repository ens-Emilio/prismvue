import { getFileExtension, normalizePath, type VirtualFile } from './types';

export type FilePreviewType = 'code' | 'image' | 'svg' | 'markdown' | 'audio' | 'binary';

const IMAGE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'ico',
  'bmp',
  'avif',
  'tif',
  'tiff',
]);

const AUDIO_EXTENSIONS = new Set([
  'mp3',
  'wav',
  'ogg',
  'flac',
  'm4a',
  'aac',
  'opus',
  'weba',
]);

const MARKDOWN_EXTENSIONS = new Set(['md', 'mdx', 'markdown']);

const OTHER_BINARY_EXTENSIONS = new Set([
  'mp4',
  'webm',
  'mov',
  'avi',
  'mkv',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'eot',
  'zip',
  'gz',
  'tgz',
  'tar',
  '7z',
  'rar',
  'pdf',
  'wasm',
  'bin',
  'exe',
  'dll',
  'so',
  'dylib',
  'dmg',
  'sqlite',
  'db',
  'docx',
  'xlsx',
  'pptx',
]);

const MIME_MAP: Record<string, string> = {
  // Code & text
  vue: 'text/x-vue',
  ts: 'text/typescript',
  tsx: 'text/tsx',
  mts: 'text/typescript',
  cts: 'text/typescript',
  js: 'text/javascript',
  jsx: 'text/jsx',
  mjs: 'text/javascript',
  cjs: 'text/javascript',
  json: 'application/json',
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  scss: 'text/x-scss',
  sass: 'text/x-sass',
  less: 'text/x-less',
  xml: 'application/xml',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  toml: 'application/toml',
  txt: 'text/plain',
  md: 'text/markdown',
  mdx: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  // Vector & raster images
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  avif: 'image/avif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  // Audio
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  opus: 'audio/opus',
  weba: 'audio/webm',
  // Video
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  // Fonts
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  eot: 'application/vnd.ms-fontobject',
  // Archives & binaries
  zip: 'application/zip',
  gz: 'application/gzip',
  tar: 'application/x-tar',
  pdf: 'application/pdf',
  wasm: 'application/wasm',
};

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Uint8Array(128).fill(255);
for (let i = 0; i < BASE64_CHARS.length; i++) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}

/**
 * F034: Checks whether a file path represents a binary asset.
 * Note: `.svg` is XML text and returns `false` here (use `getFilePreviewType` for previewing).
 */
export function isBinaryPath(path: string): boolean {
  const ext = getFileExtension(path);
  if (!ext) return false;
  return IMAGE_EXTENSIONS.has(ext) || AUDIO_EXTENSIONS.has(ext) || OTHER_BINARY_EXTENSIONS.has(ext);
}

/**
 * F034: Pure TypeScript Base64 encoder that works identically in Browser and Node
 * without call-stack limits on large buffers.
 */
export function encodeBinaryContent(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let result = '';
  const len = bytes.length;
  let i = 0;

  while (i + 2 < len) {
    const b0 = bytes[i++]!;
    const b1 = bytes[i++]!;
    const b2 = bytes[i++]!;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    result +=
      BASE64_CHARS[(triplet >> 18) & 0x3f]! +
      BASE64_CHARS[(triplet >> 12) & 0x3f]! +
      BASE64_CHARS[(triplet >> 6) & 0x3f]! +
      BASE64_CHARS[triplet & 0x3f]!;
  }

  const remaining = len - i;
  if (remaining === 1) {
    const b0 = bytes[i]!;
    result += BASE64_CHARS[(b0 >> 2) & 0x3f]! + BASE64_CHARS[(b0 << 4) & 0x3f]! + '==';
  } else if (remaining === 2) {
    const b0 = bytes[i]!;
    const b1 = bytes[i + 1]!;
    result +=
      BASE64_CHARS[(b0 >> 2) & 0x3f]! +
      BASE64_CHARS[((b0 << 4) | (b1 >> 4)) & 0x3f]! +
      BASE64_CHARS[(b1 << 2) & 0x3f]! +
      '=';
  }

  return result;
}

/**
 * F034: Pure TypeScript Base64 decoder that works identically in Browser and Node.
 */
export function decodeBinaryContent(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, '');
  if (cleaned.length === 0) return new Uint8Array(0);
  if (cleaned.length % 4 !== 0) {
    throw new Error('Invalid base64 string length');
  }

  let padding = 0;
  if (cleaned.endsWith('==')) padding = 2;
  else if (cleaned.endsWith('=')) padding = 1;

  const outputLen = (cleaned.length / 4) * 3 - padding;
  const output = new Uint8Array(outputLen);
  let outIdx = 0;

  for (let i = 0; i < cleaned.length; i += 4) {
    const c0 = cleaned.charCodeAt(i);
    const c1 = cleaned.charCodeAt(i + 1);
    const c2 = cleaned.charCodeAt(i + 2);
    const c3 = cleaned.charCodeAt(i + 3);

    const v0 = c0 < 128 ? BASE64_LOOKUP[c0]! : 255;
    const v1 = c1 < 128 ? BASE64_LOOKUP[c1]! : 255;
    const v2 = c2 === 61 ? 0 : c2 < 128 ? BASE64_LOOKUP[c2]! : 255;
    const v3 = c3 === 61 ? 0 : c3 < 128 ? BASE64_LOOKUP[c3]! : 255;

    if (v0 === 255 || v1 === 255 || v2 === 255 || v3 === 255) {
      throw new Error('Invalid base64 character encountered');
    }

    const triplet = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    if (outIdx < outputLen) output[outIdx++] = (triplet >> 16) & 0xff;
    if (outIdx < outputLen) output[outIdx++] = (triplet >> 8) & 0xff;
    if (outIdx < outputLen) output[outIdx++] = triplet & 0xff;
  }

  return output;
}

/**
 * F035: Returns the MIME type for a given file path.
 */
export function getMimeType(path: string): string {
  const ext = getFileExtension(path);
  if (ext && MIME_MAP[ext]) {
    return MIME_MAP[ext]!;
  }
  return isBinaryPath(path) ? 'application/octet-stream' : 'text/plain';
}

/**
 * F035: Determines the appropriate preview renderer type for a file path.
 */
export function getFilePreviewType(path: string): FilePreviewType {
  const ext = getFileExtension(path);
  if (ext === 'svg') return 'svg';
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (MARKDOWN_EXTENSIONS.has(ext)) return 'markdown';
  if (AUDIO_EXTENSIONS.has(ext)) return 'audio';
  if (OTHER_BINARY_EXTENSIONS.has(ext)) return 'binary';
  return 'code';
}

/**
 * F034: Creates a VirtualFile storing binary bytes encoded as base64.
 */
export function createBinaryVirtualFile(
  path: string,
  bytes: Uint8Array,
  now: number = Date.now()
): VirtualFile {
  const normalized = normalizePath(path);
  return {
    path: normalized,
    content: encodeBinaryContent(bytes),
    isDirectory: false,
    size: bytes.byteLength,
    createdAt: now,
    modifiedAt: now,
    encoding: 'base64',
    mimeType: getMimeType(normalized),
  };
}

/**
 * F034: Builds a data URL from a binary VirtualFile or base64 payload.
 */
export function toBinaryDataUrl(file: Pick<VirtualFile, 'path' | 'content' | 'mimeType'>): string {
  const mime = file.mimeType ?? getMimeType(file.path);
  return `data:${mime};base64,${file.content}`;
}
