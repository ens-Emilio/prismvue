import { cloneFileMap, normalizePath, type VirtualFile } from './types';

export interface VFSCheckpoint {
  id: string;
  label: string;
  timestamp: number;
  hash: string;
  fileCount: number;
  totalSize: number;
  files: Map<string, VirtualFile>;
  parentId?: string;
}

export type CheckpointSummary = Omit<VFSCheckpoint, 'files'>;

export interface SnapshotDiffEntry {
  path: string;
  status: 'added' | 'removed' | 'modified' | 'unchanged';
  oldContent?: string;
  newContent?: string;
  oldSize?: number;
  newSize?: number;
}

export interface SnapshotDiff {
  fromId: string;
  toId: string;
  added: string[];
  removed: string[];
  modified: string[];
  unchanged: string[];
  entries: SnapshotDiffEntry[];
}

export interface SnapshotManagerOptions {
  maxSnapshots?: number;
}

/**
 * Computes a deterministic FNV-1a hex hash over a map of VirtualFiles.
 */
export function computeFilesHash(files: Map<string, VirtualFile>): string {
  const sortedPaths = Array.from(files.keys()).sort();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;

  for (const path of sortedPaths) {
    const file = files.get(path);
    if (!file) continue;
    const record = `${path}\0${file.isDirectory ? 'd' : 'f'}\0${file.content}\0`;
    for (let i = 0; i < record.length; i++) {
      const code = record.charCodeAt(i);
      h1 ^= code;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= code;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
  }

  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function diffFileMaps(
  fromId: string,
  fromFiles: Map<string, VirtualFile>,
  toId: string,
  toFiles: Map<string, VirtualFile>
): SnapshotDiff {
  const allPaths = new Set<string>();
  for (const [p, f] of fromFiles) if (!f.isDirectory) allPaths.add(normalizePath(p));
  for (const [p, f] of toFiles) if (!f.isDirectory) allPaths.add(normalizePath(p));

  const added: string[] = [];
  const removed: string[] = [];
  const modified: string[] = [];
  const unchanged: string[] = [];
  const entries: SnapshotDiffEntry[] = [];

  for (const path of Array.from(allPaths).sort()) {
    const oldFile = fromFiles.get(path);
    const newFile = toFiles.get(path);

    if (!oldFile && newFile) {
      added.push(path);
      entries.push({
        path,
        status: 'added',
        newContent: newFile.content,
        newSize: newFile.size,
      });
    } else if (oldFile && !newFile) {
      removed.push(path);
      entries.push({
        path,
        status: 'removed',
        oldContent: oldFile.content,
        oldSize: oldFile.size,
      });
    } else if (oldFile && newFile) {
      if (oldFile.content !== newFile.content) {
        modified.push(path);
        entries.push({
          path,
          status: 'modified',
          oldContent: oldFile.content,
          newContent: newFile.content,
          oldSize: oldFile.size,
          newSize: newFile.size,
        });
      } else {
        unchanged.push(path);
        entries.push({
          path,
          status: 'unchanged',
          oldSize: oldFile.size,
          newSize: newFile.size,
        });
      }
    }
  }

  return { fromId, toId, added, removed, modified, unchanged, entries };
}

/**
 * F028 & F029: Local Time Machine — creates versioned workspace checkpoints,
 * computes diffs between snapshots, and restores individual files or entire workspaces.
 */
export class SnapshotManager {
  private readonly maxSnapshots: number;
  private checkpoints: VFSCheckpoint[] = [];
  private sequence = 0;

  constructor(options?: SnapshotManagerOptions) {
    this.maxSnapshots = options?.maxSnapshots ?? 50;
  }

  createSnapshot(
    files: Map<string, VirtualFile>,
    label?: string,
    timestamp: number = Date.now()
  ): VFSCheckpoint {
    const cloned = cloneFileMap(files);
    let totalSize = 0;
    let fileCount = 0;
    for (const file of cloned.values()) {
      if (!file.isDirectory) {
        fileCount++;
        totalSize += file.size;
      }
    }

    const parent = this.checkpoints[this.checkpoints.length - 1];
    const seq = ++this.sequence;
    const checkpoint: VFSCheckpoint = {
      id: `snap-${timestamp}-${seq}`,
      label: label?.trim() || `Checkpoint #${seq}`,
      timestamp,
      hash: computeFilesHash(cloned),
      fileCount,
      totalSize,
      files: cloned,
      ...(parent ? { parentId: parent.id } : {}),
    };

    this.checkpoints.push(checkpoint);
    if (this.checkpoints.length > this.maxSnapshots) {
      this.checkpoints.splice(0, this.checkpoints.length - this.maxSnapshots);
    }

    return checkpoint;
  }

  listSnapshots(order: 'desc' | 'asc' = 'desc'): CheckpointSummary[] {
    const summaries = this.checkpoints.map(({ files: _files, ...meta }) => ({ ...meta }));
    return order === 'desc' ? summaries.reverse() : summaries;
  }

  getSnapshot(id: string): VFSCheckpoint | undefined {
    const found = this.checkpoints.find((c) => c.id === id);
    if (!found) return undefined;
    return {
      ...found,
      files: cloneFileMap(found.files),
    };
  }

  deleteSnapshot(id: string): boolean {
    const idx = this.checkpoints.findIndex((c) => c.id === id);
    if (idx === -1) return false;
    this.checkpoints.splice(idx, 1);
    return true;
  }

  diffSnapshots(fromId: string, toId: string): SnapshotDiff {
    const fromSnap = this.checkpoints.find((c) => c.id === fromId);
    const toSnap = this.checkpoints.find((c) => c.id === toId);
    if (!fromSnap) throw new Error(`Snapshot "${fromId}" not found`);
    if (!toSnap) throw new Error(`Snapshot "${toId}" not found`);
    return diffFileMaps(fromId, fromSnap.files, toId, toSnap.files);
  }

  diffWithCurrent(snapshotId: string, currentFiles: Map<string, VirtualFile>): SnapshotDiff {
    const snap = this.checkpoints.find((c) => c.id === snapshotId);
    if (!snap) throw new Error(`Snapshot "${snapshotId}" not found`);
    return diffFileMaps(snapshotId, snap.files, 'current', currentFiles);
  }

  restoreFile(
    snapshotId: string,
    path: string,
    targetFiles: Map<string, VirtualFile>
  ): VirtualFile | undefined {
    const snap = this.checkpoints.find((c) => c.id === snapshotId);
    if (!snap) throw new Error(`Snapshot "${snapshotId}" not found`);

    const normalized = normalizePath(path);
    const file = snap.files.get(normalized);
    if (!file) return undefined;

    const restored: VirtualFile = { ...file, modifiedAt: Date.now() };
    targetFiles.set(normalized, restored);
    return restored;
  }

  restoreWorkspace(snapshotId: string): Map<string, VirtualFile> {
    const snap = this.checkpoints.find((c) => c.id === snapshotId);
    if (!snap) throw new Error(`Snapshot "${snapshotId}" not found`);
    return cloneFileMap(snap.files);
  }

  clear(): void {
    this.checkpoints = [];
  }
}
