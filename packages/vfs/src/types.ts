import type { Project, FileSystemEvent } from '@prismvue/shared';

export type { Project, FileSystemEvent };

export interface VirtualFile {
  path: string;
  content: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: number;
  createdAt: number;
  encoding?: 'utf-8' | 'base64';
  mimeType?: string;
}

export interface ProjectSnapshot {
  id: string;
  project: Project;
  files: Map<string, VirtualFile>;
  version: number;
  lastSyncedAt: number;
}

export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\//, '').replace(/\/$/, '');
}

export function pathToName(path: string): string {
  const normalized = normalizePath(path);
  return normalized.split('/').pop() || normalized;
}

export function pathToDir(path: string): string {
  const normalized = normalizePath(path);
  const parts = normalized.split('/');
  parts.pop();
  return parts.join('/') || '/';
}

export function joinPaths(...paths: string[]): string {
  return normalizePath(paths.join('/'));
}

export function isParentPath(parent: string, child: string): boolean {
  const normalizedParent = normalizePath(parent);
  const normalizedChild = normalizePath(child);
  if (!normalizedParent) return normalizedChild.length > 0;
  return normalizedChild.startsWith(normalizedParent + '/');
}

export function getFileExtension(path: string): string {
  const name = pathToName(path);
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : '';
}

export function createVirtualFile(
  path: string,
  content: string,
  options?: Partial<Omit<VirtualFile, 'path' | 'content'>>
): VirtualFile {
  const now = Date.now();
  const normalized = normalizePath(path);
  return {
    path: normalized,
    content,
    isDirectory: options?.isDirectory ?? false,
    size: options?.size ?? new TextEncoder().encode(content).byteLength,
    createdAt: options?.createdAt ?? now,
    modifiedAt: options?.modifiedAt ?? now,
    ...(options?.encoding ? { encoding: options.encoding } : {}),
    ...(options?.mimeType ? { mimeType: options.mimeType } : {}),
  };
}

export function cloneFileMap(files: Map<string, VirtualFile>): Map<string, VirtualFile> {
  const copy = new Map<string, VirtualFile>();
  for (const [key, value] of files.entries()) {
    copy.set(key, { ...value });
  }
  return copy;
}
