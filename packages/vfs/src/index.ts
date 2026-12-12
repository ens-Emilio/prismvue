import Dexie, { type Table } from 'dexie';
import type { Project, FileSystemEvent } from '@prismvue/shared';

export type { Project, FileSystemEvent };

export interface VirtualFile {
  path: string;
  content: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: number;
  createdAt: number;
}

export interface ProjectSnapshot {
  id: string;
  project: Project;
  files: Map<string, VirtualFile>;
  version: number;
  lastSyncedAt: number;
}

export class VirtualFileSystem extends Dexie {
  projects!: Table<ProjectSnapshot, string>;
  events!: Table<FileSystemEvent, number>;

  constructor(dbName: string = 'prismvue-vfs') {
    super(dbName);
    this.version(1).stores({
      projects: 'id, updatedAt',
      events: '++id, path, timestamp',
    });
  }

  async saveProject(project: Project, files: Map<string, VirtualFile>): Promise<void> {
    const snapshot: ProjectSnapshot = {
      id: project.id,
      project,
      files: new Map(files),
      version: (await this.projects.get(project.id))?.version ?? 0 + 1,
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
    snapshot.files.set(file.path, file);
    snapshot.version++;
    await this.projects.put(snapshot);
    await this.addEvent({ type: 'update', path: file.path, content: file.content, timestamp: Date.now() });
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
    await this.addEvent({ type: 'create', path, timestamp: Date.now() });
  }

  async addEvent(event: Omit<FileSystemEvent, 'id'>): Promise<void> {
    await this.events.add(event as FileSystemEvent);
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

export function pathToName(path: string): string {
  return path.split('/').pop() || path;
}

export function pathToDir(path: string): string {
  const parts = path.split('/');
  parts.pop();
  return parts.join('/') || '/';
}

export function normalizePath(path: string): string {
  return path.replace(/\/+/g, '/').replace(/^\//, '').replace(/\/$/, '');
}

export function joinPaths(...paths: string[]): string {
  return normalizePath(paths.join('/'));
}

export function isParentPath(parent: string, child: string): boolean {
  const normalizedParent = normalizePath(parent);
  const normalizedChild = normalizePath(child);
  return normalizedChild.startsWith(normalizedParent + '/');
}

export function getFileExtension(path: string): string {
  const name = pathToName(path);
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(idx + 1) : '';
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
  return path.endsWith('.spec.ts') || path.endsWith('.spec.js') || path.endsWith('.test.ts') || path.endsWith('.test.js');
}