import Dexie, { type Table } from 'dexie';
import type { Project, FileSystemEvent } from '@prismvue/shared';
import {
  getFileExtension,
  type ProjectSnapshot,
  type VirtualFile,
} from './types';
import { VFSEventBus } from './workspace';

export type { Project, FileSystemEvent, VirtualFile, ProjectSnapshot };
export {
  pathToName,
  pathToDir,
  normalizePath,
  joinPaths,
  isParentPath,
  getFileExtension,
  createVirtualFile,
  cloneFileMap,
} from './types';

export class VirtualFileSystem extends Dexie {
  projects!: Table<ProjectSnapshot, string>;
  events!: Table<FileSystemEvent, number>;
  public readonly eventBus = new VFSEventBus();

  constructor(dbName: string = 'prismvue-vfs') {
    super(dbName);
    this.version(1).stores({
      projects: 'id, updatedAt',
      events: '++id, path, timestamp',
    });
  }

  async saveProject(project: Project, files: Map<string, VirtualFile>): Promise<void> {
    const existing = await this.projects.get(project.id);
    const snapshot: ProjectSnapshot = {
      id: project.id,
      project,
      files: new Map(files),
      version: (existing?.version ?? 0) + 1,
      lastSyncedAt: Date.now(),
    };
    await this.projects.put(snapshot);
  }

  async loadProject(projectId: string): Promise<ProjectSnapshot | undefined> {
    return this.projects.get(projectId);
  }

  async deleteProject(projectId: string): Promise<void> {
    await this.projects.delete(projectId);
  }

  async listProjects(): Promise<Project[]> {
    const snapshots = await this.projects.toArray();
    return snapshots.map((s) => s.project);
  }

  async getFile(projectId: string, path: string): Promise<VirtualFile | undefined> {
    const snapshot = await this.projects.get(projectId);
    if (!snapshot) return undefined;
    return snapshot.files.get(path);
  }

  async setFile(projectId: string, file: VirtualFile): Promise<void> {
    const snapshot = await this.projects.get(projectId);
    if (!snapshot) throw new Error(`Project ${projectId} not found`);
    const existed = snapshot.files.has(file.path);
    snapshot.files.set(file.path, file);
    snapshot.version++;
    await this.projects.put(snapshot);
    await this.addEvent({
      type: existed ? 'update' : 'create',
      path: file.path,
      content: file.content,
      timestamp: Date.now(),
    });
  }

  async deleteFile(projectId: string, path: string): Promise<void> {
    const snapshot = await this.projects.get(projectId);
    if (!snapshot) throw new Error(`Project ${projectId} not found`);
    snapshot.files.delete(path);
    snapshot.version++;
    await this.projects.put(snapshot);
    await this.addEvent({ type: 'delete', path, timestamp: Date.now() });
  }

  async renameFile(projectId: string, oldPath: string, newPath: string): Promise<void> {
    const snapshot = await this.projects.get(projectId);
    if (!snapshot) throw new Error(`Project ${projectId} not found`);
    const file = snapshot.files.get(oldPath);
    if (!file) throw new Error(`File ${oldPath} not found`);
    snapshot.files.delete(oldPath);
    const newFile = { ...file, path: newPath, modifiedAt: Date.now() };
    snapshot.files.set(newPath, newFile);
    snapshot.version++;
    await this.projects.put(snapshot);
    await this.addEvent({ type: 'rename', path: newPath, oldPath, timestamp: Date.now() });
  }

  async createDirectory(projectId: string, path: string): Promise<void> {
    const file: VirtualFile = {
      path,
      content: '',
      isDirectory: true,
      size: 0,
      modifiedAt: Date.now(),
      createdAt: Date.now(),
    };
    await this.setFile(projectId, file);
  }

  async addEvent(event: Omit<FileSystemEvent, 'id'>): Promise<void> {
    await this.events.add(event as FileSystemEvent);
    this.eventBus.emit(event);
  }

  async getEvents(since: number): Promise<FileSystemEvent[]> {
    return this.events.where('timestamp').above(since).toArray();
  }

  async clearEvents(before: number): Promise<void> {
    await this.events.where('timestamp').below(before).delete();
  }

  async exportProject(projectId: string): Promise<ProjectSnapshot | undefined> {
    return this.loadProject(projectId);
  }

  async importProject(snapshot: ProjectSnapshot): Promise<void> {
    await this.projects.put(snapshot);
  }
}

export const vfs = new VirtualFileSystem();

export function createFileSystem() {
  return vfs;
}

export function isVueFile(path: string): boolean {
  return getFileExtension(path) === 'vue';
}

export function isTypeScriptFile(path: string): boolean {
  const ext = getFileExtension(path);
  return ext === 'ts' || ext === 'tsx';
}

export function isJavaScriptFile(path: string): boolean {
  const ext = getFileExtension(path);
  return ext === 'js' || ext === 'jsx';
}

export function isStyleFile(path: string): boolean {
  const ext = getFileExtension(path);
  return ['css', 'scss', 'sass', 'less', 'styl'].includes(ext);
}

export function isTestFile(path: string): boolean {
  return (
    path.endsWith('.spec.ts') ||
    path.endsWith('.spec.js') ||
    path.endsWith('.test.ts') ||
    path.endsWith('.test.js')
  );
}

// Phase 2 (F026–F050) exports
export * from './sync';
export * from './snapshots';
export * from './transfer';
export * from './binary';
export * from './treeOps';
export * from './workspace';
