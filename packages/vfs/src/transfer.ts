import {
  createVirtualFile,
  normalizePath,
  type Project,
  type VirtualFile,
} from './types';
import {
  createBinaryVirtualFile,
  decodeBinaryContent,
  getMimeType,
  isBinaryPath,
} from './binary';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

// Precomputed IEEE 802.3 CRC-32 table
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(timestamp: number): { time: number; date: number } {
  const d = new Date(timestamp);
  const year = Math.max(1980, d.getFullYear()) - 1980;
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = d.getHours();
  const minutes = d.getMinutes();
  const seconds = Math.floor(d.getSeconds() / 2);
  const time = (hours << 11) | (minutes << 5) | seconds;
  const date = (year << 9) | (month << 5) | day;
  return { time, date };
}

/**
 * F030: Pure TypeScript ZIP creator (STORE method, UTF-8 filenames, IEEE CRC-32).
 * Supports both text and binary files.
 */
export function createZip(
  input: Map<string, VirtualFile> | Record<string, string | Uint8Array>,
  timestamp: number = Date.now()
): Uint8Array {
  const entries: Array<{ nameBytes: Uint8Array; data: Uint8Array; crc: number; mtime: number }> = [];

  if (input instanceof Map) {
    for (const [rawPath, file] of input.entries()) {
      if (file.isDirectory) continue;
      const path = normalizePath(rawPath);
      if (!path) continue;
      const data =
        file.encoding === 'base64' || isBinaryPath(path)
          ? decodeBinaryContent(file.content)
          : textEncoder.encode(file.content);
      entries.push({
        nameBytes: textEncoder.encode(path),
        data,
        crc: crc32(data),
        mtime: file.modifiedAt || timestamp,
      });
    }
  } else {
    for (const [rawPath, value] of Object.entries(input)) {
      const path = normalizePath(rawPath);
      if (!path) continue;
      const data = typeof value === 'string' ? textEncoder.encode(value) : value;
      entries.push({
        nameBytes: textEncoder.encode(path),
        data,
        crc: crc32(data),
        mtime: timestamp,
      });
    }
  }

  let localTotalSize = 0;
  let centralTotalSize = 0;
  for (const entry of entries) {
    localTotalSize += 30 + entry.nameBytes.length + entry.data.length;
    centralTotalSize += 46 + entry.nameBytes.length;
  }

  const totalSize = localTotalSize + centralTotalSize + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  const localOffsets: number[] = [];

  let offset = 0;
  for (const entry of entries) {
    localOffsets.push(offset);
    const { time, date } = toDosDateTime(entry.mtime);

    // Local File Header (0x04034b50)
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true); // version needed
    view.setUint16(offset + 6, 0x0800, true); // UTF-8 filename flag
    view.setUint16(offset + 8, 0, true); // compression method: STORE
    view.setUint16(offset + 10, time, true);
    view.setUint16(offset + 12, date, true);
    view.setUint32(offset + 14, entry.crc, true);
    view.setUint32(offset + 18, entry.data.length, true);
    view.setUint32(offset + 22, entry.data.length, true);
    view.setUint16(offset + 26, entry.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true); // extra field length
    out.set(entry.nameBytes, offset + 30);
    out.set(entry.data, offset + 30 + entry.nameBytes.length);
    offset += 30 + entry.nameBytes.length + entry.data.length;
  }

  const centralDirOffset = offset;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    const localOffset = localOffsets[i]!;
    const { time, date } = toDosDateTime(entry.mtime);

    // Central Directory File Header (0x02014b50)
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true); // version made by
    view.setUint16(offset + 6, 20, true); // version needed
    view.setUint16(offset + 8, 0x0800, true); // UTF-8 flag
    view.setUint16(offset + 10, 0, true); // STORE
    view.setUint16(offset + 12, time, true);
    view.setUint16(offset + 14, date, true);
    view.setUint32(offset + 16, entry.crc, true);
    view.setUint32(offset + 20, entry.data.length, true);
    view.setUint32(offset + 24, entry.data.length, true);
    view.setUint16(offset + 28, entry.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true); // extra len
    view.setUint16(offset + 32, 0, true); // comment len
    view.setUint16(offset + 34, 0, true); // disk number
    view.setUint16(offset + 36, 0, true); // internal file attrs
    view.setUint32(offset + 38, 0, true); // external file attrs
    view.setUint32(offset + 42, localOffset, true);
    out.set(entry.nameBytes, offset + 46);
    offset += 46 + entry.nameBytes.length;
  }

  // End of Central Directory Record (0x06054b50)
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true); // disk number
  view.setUint16(offset + 6, 0, true); // start disk
  view.setUint16(offset + 8, entries.length, true);
  view.setUint16(offset + 10, entries.length, true);
  view.setUint32(offset + 12, centralTotalSize, true);
  view.setUint32(offset + 16, centralDirOffset, true);
  view.setUint16(offset + 20, 0, true); // comment len

  return out;
}

/**
 * F030: Convenience helper to export a VFS file map into a `.zip` Uint8Array.
 */
export function exportProjectToZip(files: Map<string, VirtualFile>): Uint8Array {
  return createZip(files);
}

/**
 * F031: Pure TypeScript ZIP reader (validates EOCD, Central Directory, and CRC-32).
 */
export function readZip(zipBytes: Uint8Array): Map<string, Uint8Array> {
  if (zipBytes.length < 22) {
    throw new Error('Invalid ZIP archive: too short');
  }
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);

  // Locate End of Central Directory (0x06054b50) scanning backwards
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBytes.length - 65557);
  for (let i = zipBytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP archive: missing End of Central Directory record');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const result = new Map<string, Uint8Array>();

  let offset = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error(`Invalid ZIP Central Directory header at offset ${offset}`);
    }

    const compressionMethod = view.getUint16(offset + 10, true);
    const expectedCrc = view.getUint32(offset + 16, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const name = textDecoder.decode(zipBytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue; // skip directory entry

    if (compressionMethod !== 0) {
      throw new Error(`Unsupported ZIP compression method ${compressionMethod} for "${name}"`);
    }

    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid ZIP Local File Header at offset ${localHeaderOffset}`);
    }

    const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const data = zipBytes.slice(dataStart, dataStart + compressedSize);

    const actualCrc = crc32(data);
    if (actualCrc !== expectedCrc) {
      throw new Error(`CRC-32 mismatch for ZIP entry "${name}"`);
    }

    result.set(normalizePath(name), data);
  }

  return result;
}

/**
 * F031: Imports a `.zip` archive into a VFS file map, automatically encoding binary files.
 */
export function importProjectFromZip(
  zipBytes: Uint8Array,
  options?: { stripRootDir?: boolean }
): Map<string, VirtualFile> {
  const rawEntries = readZip(zipBytes);
  const paths = Array.from(rawEntries.keys());

  let commonRoot: string | null = null;
  if (options?.stripRootDir !== false && paths.length > 0) {
    const firstSegment = paths[0]!.split('/')[0];
    if (
      firstSegment &&
      paths.every((p) => p.includes('/') && p.startsWith(firstSegment + '/'))
    ) {
      commonRoot = firstSegment + '/';
    }
  }

  const now = Date.now();
  const files = new Map<string, VirtualFile>();

  for (const [rawPath, bytes] of rawEntries.entries()) {
    const path = normalizePath(commonRoot ? rawPath.slice(commonRoot.length) : rawPath);
    if (!path) continue;
    if (isBinaryPath(path)) {
      files.set(path, createBinaryVirtualFile(path, bytes, now));
    } else {
      const content = textDecoder.decode(bytes);
      files.set(
        path,
        createVirtualFile(path, content, {
          size: bytes.byteLength,
          createdAt: now,
          modifiedAt: now,
          encoding: 'utf-8',
          mimeType: getMimeType(path),
        })
      );
    }
  }

  return files;
}

export interface DroppedFileInput {
  name: string;
  path?: string;
  content: string | Uint8Array;
  lastModified?: number;
}

/**
 * F031: Imports a list of dropped files/folders into a VFS file map.
 */
export function importDroppedFiles(dropped: DroppedFileInput[]): Map<string, VirtualFile> {
  const files = new Map<string, VirtualFile>();
  const now = Date.now();

  for (const item of dropped) {
    const path = normalizePath(item.path || item.name);
    if (!path) continue;
    const modifiedAt = item.lastModified ?? now;

    if (item.content instanceof Uint8Array) {
      if (isBinaryPath(path)) {
        files.set(path, createBinaryVirtualFile(path, item.content, modifiedAt));
      } else {
        files.set(
          path,
          createVirtualFile(path, textDecoder.decode(item.content), {
            size: item.content.byteLength,
            createdAt: modifiedAt,
            modifiedAt,
            encoding: 'utf-8',
            mimeType: getMimeType(path),
          })
        );
      }
    } else {
      files.set(
        path,
        createVirtualFile(path, item.content, {
          createdAt: modifiedAt,
          modifiedAt,
          encoding: 'utf-8',
          mimeType: getMimeType(path),
        })
      );
    }
  }

  return files;
}

// ============================================================================
// F032: GitHub Repository Importer
// ============================================================================

export interface GitHubRepoRef {
  owner: string;
  repo: string;
  branch?: string;
  subPath?: string;
}

export function parseGitHubUrl(url: string): GitHubRepoRef {
  const trimmed = url.trim().replace(/\/+$/, '');

  // Support shorthand: github:owner/repo or owner/repo
  const shortMatch = trimmed.match(/^(?:github:)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return {
      owner: shortMatch[1]!,
      repo: shortMatch[2]!.replace(/\.git$/, ''),
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid GitHub repository URL: "${url}"`);
  }

  if (!/^(www\.)?github\.com$/i.test(parsed.hostname)) {
    throw new Error(`Unsupported host "${parsed.hostname}"; expected github.com`);
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2) {
    throw new Error(`GitHub URL must include owner and repository: "${url}"`);
  }

  const owner = segments[0]!;
  const repo = segments[1]!.replace(/\.git$/, '');

  if ((segments[2] === 'tree' || segments[2] === 'blob') && segments[3]) {
    const branch = segments[3];
    const subPath = segments.length > 4 ? segments.slice(4).join('/') : undefined;
    return { owner, repo, branch, ...(subPath ? { subPath } : {}) };
  }

  return { owner, repo };
}

export interface GitHubImportOptions {
  fetchFn?: typeof fetch;
  token?: string;
  maxFiles?: number;
}

export async function importFromGitHub(
  url: string,
  options?: GitHubImportOptions
): Promise<{ ref: GitHubRepoRef; files: Map<string, VirtualFile> }> {
  const fetchFn = options?.fetchFn ?? globalThis.fetch;
  if (!fetchFn) {
    throw new Error('No fetch implementation available for GitHub import');
  }

  const ref = parseGitHubUrl(url);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (options?.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  let branch = ref.branch;
  if (!branch) {
    const repoResp = await fetchFn(`https://api.github.com/repos/${ref.owner}/${ref.repo}`, {
      headers,
    });
    if (!repoResp.ok) {
      throw new Error(`Failed to fetch GitHub repository metadata (${repoResp.status})`);
    }
    const repoData = (await repoResp.json()) as { default_branch?: string };
    branch = repoData.default_branch || 'main';
  }

  const treeResp = await fetchFn(
    `https://api.github.com/repos/${ref.owner}/${ref.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers }
  );
  if (!treeResp.ok) {
    throw new Error(`Failed to fetch GitHub repository tree (${treeResp.status})`);
  }

  const treeData = (await treeResp.json()) as {
    tree?: Array<{ path: string; type: 'blob' | 'tree'; size?: number }>;
  };

  const maxFiles = options?.maxFiles ?? 200;
  const subPrefix = ref.subPath ? `${normalizePath(ref.subPath)}/` : '';
  const blobs = (treeData.tree ?? [])
    .filter((item) => item.type === 'blob')
    .filter((item) => (!subPrefix ? true : item.path.startsWith(subPrefix)))
    .slice(0, maxFiles);

  const files = new Map<string, VirtualFile>();
  const now = Date.now();

  for (const blob of blobs) {
    const rawUrl = `https://raw.githubusercontent.com/${ref.owner}/${ref.repo}/${encodeURIComponent(branch)}/${blob.path}`;
    const fileResp = await fetchFn(rawUrl, { headers });
    if (!fileResp.ok) continue;

    const targetPath = normalizePath(subPrefix ? blob.path.slice(subPrefix.length) : blob.path);
    if (!targetPath) continue;

    if (isBinaryPath(targetPath)) {
      const buf = new Uint8Array(await fileResp.arrayBuffer());
      files.set(targetPath, createBinaryVirtualFile(targetPath, buf, now));
    } else {
      const text = await fileResp.text();
      files.set(
        targetPath,
        createVirtualFile(targetPath, text, {
          createdAt: now,
          modifiedAt: now,
          encoding: 'utf-8',
          mimeType: getMimeType(targetPath),
        })
      );
    }
  }

  return { ref: { ...ref, branch }, files };
}

// ============================================================================
// F033: GitHub Gist Importer
// ============================================================================

export interface GitHubGistRef {
  gistId: string;
  owner?: string;
}

export function parseGistUrl(url: string): GitHubGistRef {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (/^[a-f0-9]{10,40}$/i.test(trimmed)) {
    return { gistId: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid GitHub Gist URL: "${url}"`);
  }

  if (!/^(www\.)?gist\.github\.com$/i.test(parsed.hostname)) {
    throw new Error(`Unsupported host "${parsed.hostname}"; expected gist.github.com`);
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length === 1) {
    return { gistId: segments[0]! };
  }
  if (segments.length >= 2) {
    return { owner: segments[0]!, gistId: segments[1]! };
  }

  throw new Error(`Could not extract Gist ID from URL: "${url}"`);
}

export async function importFromGist(
  url: string,
  options?: { fetchFn?: typeof fetch; token?: string }
): Promise<{ ref: GitHubGistRef; description: string; files: Map<string, VirtualFile> }> {
  const fetchFn = options?.fetchFn ?? globalThis.fetch;
  if (!fetchFn) {
    throw new Error('No fetch implementation available for Gist import');
  }

  const ref = parseGistUrl(url);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (options?.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const resp = await fetchFn(`https://api.github.com/gists/${ref.gistId}`, { headers });
  if (!resp.ok) {
    throw new Error(`Failed to fetch GitHub Gist (${resp.status})`);
  }

  const data = (await resp.json()) as {
    description?: string | null;
    files?: Record<
      string,
      { filename?: string; content?: string; truncated?: boolean; raw_url?: string }
    >;
  };

  const files = new Map<string, VirtualFile>();
  const now = Date.now();

  for (const [key, entry] of Object.entries(data.files ?? {})) {
    const filename = normalizePath(entry.filename || key);
    if (!filename) continue;

    let content = entry.content ?? '';
    if (entry.truncated && entry.raw_url) {
      const rawResp = await fetchFn(entry.raw_url, { headers });
      if (rawResp.ok) {
        content = await rawResp.text();
      }
    }

    files.set(
      filename,
      createVirtualFile(filename, content, {
        createdAt: now,
        modifiedAt: now,
        encoding: 'utf-8',
        mimeType: getMimeType(filename),
      })
    );
  }

  return {
    ref,
    description: data.description ?? '',
    files,
  };
}

// ============================================================================
// F050: External Platform Manifest Export (StackBlitz / CodeSandbox / GitHub Template)
// ============================================================================

export type ExternalExportTarget = 'stackblitz' | 'codesandbox' | 'github-template';

export interface StackBlitzManifest {
  target: 'stackblitz';
  title: string;
  description?: string;
  template: 'node' | 'javascript' | 'typescript';
  files: Record<string, string>;
  dependencies: Record<string, string>;
}

export interface CodeSandboxManifest {
  target: 'codesandbox';
  title: string;
  parameters: {
    files: Record<string, { content: string; isBinary: boolean }>;
  };
}

export interface GitHubTemplateManifest {
  target: 'github-template';
  name: string;
  description?: string;
  defaultBranch: string;
  files: Array<{ path: string; content: string; encoding: 'utf-8' | 'base64' }>;
}

export type ExternalProjectManifest =
  | StackBlitzManifest
  | CodeSandboxManifest
  | GitHubTemplateManifest;

export function exportToExternalManifest(
  target: ExternalExportTarget,
  project: Pick<Project, 'title' | 'dependencies'> & { description?: string },
  files: Map<string, VirtualFile>
): ExternalProjectManifest {
  if (target === 'stackblitz') {
    const fileRecord: Record<string, string> = {};
    for (const [rawPath, file] of files.entries()) {
      if (file.isDirectory) continue;
      fileRecord[normalizePath(rawPath)] = file.content;
    }
    return {
      target: 'stackblitz',
      title: project.title,
      ...(project.description ? { description: project.description } : {}),
      template: 'node',
      files: fileRecord,
      dependencies: { ...project.dependencies },
    };
  }

  if (target === 'codesandbox') {
    const csbFiles: Record<string, { content: string; isBinary: boolean }> = {};
    for (const [rawPath, file] of files.entries()) {
      if (file.isDirectory) continue;
      const path = normalizePath(rawPath);
      csbFiles[path] = {
        content: file.content,
        isBinary: file.encoding === 'base64' || isBinaryPath(path),
      };
    }
    return {
      target: 'codesandbox',
      title: project.title,
      parameters: {
        files: csbFiles,
      },
    };
  }

  const slug =
    project.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'prismvue-template';

  const templateFiles: Array<{ path: string; content: string; encoding: 'utf-8' | 'base64' }> = [];
  for (const [rawPath, file] of files.entries()) {
    if (file.isDirectory) continue;
    const path = normalizePath(rawPath);
    templateFiles.push({
      path,
      content: file.content,
      encoding: file.encoding === 'base64' || isBinaryPath(path) ? 'base64' : 'utf-8',
    });
  }

  return {
    target: 'github-template',
    name: slug,
    ...(project.description ? { description: project.description } : {}),
    defaultBranch: 'main',
    files: templateFiles,
  };
}
