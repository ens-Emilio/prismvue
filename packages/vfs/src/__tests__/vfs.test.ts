import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  // Core types & helpers
  createVirtualFile,
  type VirtualFile,
  // F026, F027
  LocalFolderSyncManager,
  detectConflicts,
  resolveConflict,
  type FSDirectoryHandleLike,
  type FSFileHandleLike,
  type FSWritableFileStreamLike,
  // F028, F029
  SnapshotManager,
  computeFilesHash,
  // F030, F031, F032, F033, F050
  createZip,
  readZip,
  exportProjectToZip,
  importProjectFromZip,
  importDroppedFiles,
  parseGitHubUrl,
  importFromGitHub,
  parseGistUrl,
  importFromGist,
  exportToExternalManifest,
  // F034, F035
  isBinaryPath,
  encodeBinaryContent,
  decodeBinaryContent,
  getMimeType,
  getFilePreviewType,
  createBinaryVirtualFile,
  toBinaryDataUrl,
  // F036–F043
  moveWithImportRewrite,
  batchDelete,
  batchMove,
  batchDuplicate,
  getRelativePath,
  getAbsolutePath,
  formatImportStatement,
  filterFileTree,
  fuzzySearchFiles,
  TrashManager,
  GitIgnoreMatcher,
  FileStatusTracker,
  // F044–F049
  StorageQuotaManager,
  WorkspaceManager,
  forkWorkspace,
  AutoSaveController,
  WorkspaceUIStateStore,
  VFSEventBus,
} from '../index';

// ============================================================================
// In-memory mock for File System Access API (for F026 & F027 tests in Node)
// ============================================================================

class MockFileHandle implements FSFileHandleLike {
  readonly kind = 'file' as const;
  private data: Uint8Array;
  private lastModified: number;

  constructor(
    public readonly name: string,
    content: string | Uint8Array = '',
    lastModified: number = Date.now()
  ) {
    this.data = typeof content === 'string' ? new TextEncoder().encode(content) : new Uint8Array(content);
    this.lastModified = lastModified;
  }

  async getFile() {
    const bytes = this.data;
    return {
      name: this.name,
      size: bytes.byteLength,
      lastModified: this.lastModified,
      text: async () => new TextDecoder().decode(bytes),
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    };
  }

  async createWritable(): Promise<FSWritableFileStreamLike> {
    const chunks: Uint8Array[] = [];
    return {
      write: async (data: string | Uint8Array | ArrayBuffer) => {
        if (typeof data === 'string') {
          chunks.push(new TextEncoder().encode(data));
        } else if (data instanceof Uint8Array) {
          chunks.push(new Uint8Array(data));
        } else {
          chunks.push(new Uint8Array(data));
        }
      },
      close: async () => {
        const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.byteLength;
        }
        this.data = merged;
        this.lastModified = Date.now();
      },
    };
  }
}

class MockDirectoryHandle implements FSDirectoryHandleLike {
  readonly kind = 'directory' as const;
  private children = new Map<string, MockFileHandle | MockDirectoryHandle>();

  constructor(public readonly name: string = 'root') {}

  setFile(name: string, content: string | Uint8Array, mtime?: number): MockFileHandle {
    const fh = new MockFileHandle(name, content, mtime);
    this.children.set(name, fh);
    return fh;
  }

  setDir(name: string): MockDirectoryHandle {
    let dir = this.children.get(name);
    if (!dir || dir.kind !== 'directory') {
      dir = new MockDirectoryHandle(name);
      this.children.set(name, dir);
    }
    return dir;
  }

  async *entries(): AsyncIterableIterator<[string, FSFileHandleLike | FSDirectoryHandleLike]> {
    for (const entry of this.children.entries()) {
      yield entry;
    }
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FSFileHandleLike> {
    const existing = this.children.get(name);
    if (existing && existing.kind === 'file') return existing;
    if (options?.create) {
      const fh = new MockFileHandle(name, '');
      this.children.set(name, fh);
      return fh;
    }
    throw new Error(`File "${name}" not found`);
  }

  async getDirectoryHandle(
    name: string,
    options?: { create?: boolean }
  ): Promise<FSDirectoryHandleLike> {
    const existing = this.children.get(name);
    if (existing && existing.kind === 'directory') return existing;
    if (options?.create) {
      const dir = new MockDirectoryHandle(name);
      this.children.set(name, dir);
      return dir;
    }
    throw new Error(`Directory "${name}" not found`);
  }

  async removeEntry(name: string): Promise<void> {
    this.children.delete(name);
  }
}

function makeFileMap(record: Record<string, string>): Map<string, VirtualFile> {
  const map = new Map<string, VirtualFile>();
  for (const [path, content] of Object.entries(record)) {
    map.set(path, createVirtualFile(path, content));
  }
  return map;
}

afterEach(() => {
  vi.useRealTimers();
});

// ============================================================================
// F026 & F027: Sync & Conflict Detection
// ============================================================================

describe('F026 & F027: LocalFolderSyncManager & Conflict Resolution', () => {
  it('F026: diffs, pulls, and pushes files bidirectionally while respecting ignoreNames', async () => {
    const root = new MockDirectoryHandle('project');
    root.setDir('src').setFile('App.vue', '<template>Local</template>');
    root.setDir('node_modules').setFile('ignored.js', 'console.log("ignore")');

    const sync = new LocalFolderSyncManager(root);
    const vfsFiles = makeFileMap({
      'src/App.vue': '<template>VFS</template>',
      'src/main.ts': 'export const a = 1;',
    });

    const initialDiff = await sync.diff(vfsFiles);
    expect(initialDiff.hasChanges).toBe(true);
    expect(initialDiff.entries.find((e) => e.path === 'src/App.vue')?.status).toBe('modified');
    expect(initialDiff.entries.find((e) => e.path === 'src/main.ts')?.status).toBe('added-vfs');
    expect(initialDiff.entries.find((e) => e.path.includes('node_modules'))).toBeUndefined();

    // Push VFS -> local
    const pushRes = await sync.push(vfsFiles);
    expect(pushRes.written).toEqual(expect.arrayContaining(['src/App.vue', 'src/main.ts']));

    const afterPushDiff = await sync.diff(vfsFiles);
    expect(afterPushDiff.hasChanges).toBe(false);

    // Edit local file & pull -> VFS
    root.setDir('src').setFile('App.vue', '<template>Edited On Disk</template>');
    root.setDir('src').setFile('newLocal.ts', 'export const b = 2;');

    const pullRes = await sync.pull(vfsFiles);
    expect(pullRes.updated).toEqual(['src/App.vue']);
    expect(pullRes.added).toEqual(['src/newLocal.ts']);
    expect(pullRes.files.get('src/App.vue')?.content).toBe('<template>Edited On Disk</template>');
  });

  it('F027: detects 3-way conflicts and resolves with local, vfs, and manual strategies', async () => {
    const base = makeFileMap({
      'src/App.vue': 'base',
      'src/deletedLocal.ts': 'base-dl',
      'src/deletedVfs.ts': 'base-dv',
    });
    const local = makeFileMap({
      'src/App.vue': 'local-edit',
      'src/deletedVfs.ts': 'local-modified',
    });
    const vfs = makeFileMap({
      'src/App.vue': 'vfs-edit',
      'src/deletedLocal.ts': 'vfs-modified',
    });

    const conflicts = detectConflicts(local, vfs, base);
    expect(conflicts).toHaveLength(3);
    expect(conflicts.find((c) => c.path === 'src/App.vue')?.reason).toBe('both-modified');
    expect(conflicts.find((c) => c.path === 'src/deletedLocal.ts')?.reason).toBe(
      'modified-deleted-local'
    );
    expect(conflicts.find((c) => c.path === 'src/deletedVfs.ts')?.reason).toBe(
      'modified-deleted-vfs'
    );

    const appConflict = conflicts.find((c) => c.path === 'src/App.vue')!;
    expect(resolveConflict(appConflict, 'local').resolvedContent).toBe('local-edit');
    expect(resolveConflict(appConflict, 'vfs').resolvedContent).toBe('vfs-edit');
    expect(resolveConflict(appConflict, 'manual', 'merged-content').resolvedContent).toBe(
      'merged-content'
    );
    expect(() => resolveConflict(appConflict, 'manual')).toThrow();
  });

  it('F027: polls local folder for changes and conflicts', async () => {
    const root = new MockDirectoryHandle('project');
    root.setFile('README.md', 'v1');
    const sync = new LocalFolderSyncManager(root);
    const vfsFiles = makeFileMap({ 'README.md': 'v1' });

    await sync.pull(vfsFiles);

    // Diverge both sides
    root.setFile('README.md', 'v2-disk');
    vfsFiles.set('README.md', createVirtualFile('README.md', 'v2-vfs'));

    const poll = await sync.pollOnce(vfsFiles);
    expect(poll.changedLocal).toEqual(['README.md']);
    expect(poll.conflicts).toHaveLength(1);
    expect(poll.conflicts[0]?.path).toBe('README.md');
  });
});

// ============================================================================
// F028 & F029: Time Machine Snapshots
// ============================================================================

describe('F028 & F029: SnapshotManager (Time Machine)', () => {
  it('F028: creates versioned checkpoints with deterministic hashes and respects maxSnapshots', () => {
    const mgr = new SnapshotManager({ maxSnapshots: 2 });
    const files1 = makeFileMap({ 'src/App.vue': '<template>v1</template>' });
    const files2 = makeFileMap({ 'src/App.vue': '<template>v2</template>' });
    const files3 = makeFileMap({ 'src/App.vue': '<template>v3</template>' });

    const s1 = mgr.createSnapshot(files1, 'Initial', 1000);
    const s2 = mgr.createSnapshot(files2, 'Second', 2000);
    expect(s1.hash).toBe(computeFilesHash(files1));
    expect(s1.hash).not.toBe(s2.hash);
    expect(s2.parentId).toBe(s1.id);

    const s3 = mgr.createSnapshot(files3, 'Third', 3000);
    const list = mgr.listSnapshots('desc');
    expect(list).toHaveLength(2);
    expect(list[0]?.id).toBe(s3.id);
    expect(list[1]?.id).toBe(s2.id);
    expect(mgr.getSnapshot(s1.id)).toBeUndefined();
  });

  it('F029: computes diffs between snapshots and restores individual file or full workspace', () => {
    const mgr = new SnapshotManager();
    const v1 = makeFileMap({
      'src/App.vue': 'v1-app',
      'src/old.ts': 'old-file',
    });
    const v2 = makeFileMap({
      'src/App.vue': 'v2-app',
      'src/new.ts': 'new-file',
    });

    const s1 = mgr.createSnapshot(v1, 'v1', 1000);
    const s2 = mgr.createSnapshot(v2, 'v2', 2000);

    const diff = mgr.diffSnapshots(s1.id, s2.id);
    expect(diff.added).toEqual(['src/new.ts']);
    expect(diff.removed).toEqual(['src/old.ts']);
    expect(diff.modified).toEqual(['src/App.vue']);

    // Restore single file into v2
    const target = new Map(v2);
    const restored = mgr.restoreFile(s1.id, 'src/App.vue', target);
    expect(restored?.content).toBe('v1-app');
    expect(target.get('src/App.vue')?.content).toBe('v1-app');
    expect(target.has('src/new.ts')).toBe(true);

    // Restore full workspace
    const fullRestored = mgr.restoreWorkspace(s1.id);
    expect(fullRestored.size).toBe(2);
    expect(fullRestored.has('src/old.ts')).toBe(true);
    expect(fullRestored.has('src/new.ts')).toBe(false);
  });
});

// ============================================================================
// F030, F031, F032, F033, F050: Transfer (ZIP, GitHub, Gist, External Manifests)
// ============================================================================

describe('F030, F031, F032, F033, F050: Project Transfer', () => {
  it('F030 & F031: creates and reads valid ZIP archives with text and binary files', () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff]);
    const files = makeFileMap({
      'src/App.vue': '<template>Olá PrismVue 🚀</template>',
      'package.json': '{"name":"demo"}',
    });
    files.set('public/logo.png', createBinaryVirtualFile('public/logo.png', pngBytes));

    const zipBytes = exportProjectToZip(files);
    // PKZIP Local File Header signature check
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    expect(zipBytes[2]).toBe(0x03);
    expect(zipBytes[3]).toBe(0x04);

    const rawEntries = readZip(zipBytes);
    expect(rawEntries.size).toBe(3);
    expect(Array.from(rawEntries.get('public/logo.png')!)).toEqual(Array.from(pngBytes));

    // Import with common root folder stripped
    const wrappedZip = createZip({
      'my-repo-main/src/App.vue': '<template>Wrapped</template>',
      'my-repo-main/public/icon.png': pngBytes,
    });
    const imported = importProjectFromZip(wrappedZip, { stripRootDir: true });
    expect(imported.get('src/App.vue')?.content).toBe('<template>Wrapped</template>');
    expect(imported.get('public/icon.png')?.encoding).toBe('base64');
    expect(Array.from(decodeBinaryContent(imported.get('public/icon.png')!.content))).toEqual(
      Array.from(pngBytes)
    );
  });

  it('F031: imports dropped files (text and binary)', () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const imported = importDroppedFiles([
      { name: 'App.vue', path: 'src/App.vue', content: '<template>Drop</template>' },
      { name: 'sound.mp3', path: 'assets/sound.mp3', content: bytes },
    ]);

    expect(imported.get('src/App.vue')?.content).toBe('<template>Drop</template>');
    expect(imported.get('assets/sound.mp3')?.encoding).toBe('base64');
    expect(imported.get('assets/sound.mp3')?.mimeType).toBe('audio/mpeg');
  });

  it('F032: parses GitHub URLs and imports public repositories via mocked fetch', async () => {
    expect(parseGitHubUrl('https://github.com/vuejs/core')).toEqual({
      owner: 'vuejs',
      repo: 'core',
    });
    expect(parseGitHubUrl('https://github.com/vuejs/core/tree/main/packages/vue')).toEqual({
      owner: 'vuejs',
      repo: 'core',
      branch: 'main',
      subPath: 'packages/vue',
    });
    expect(parseGitHubUrl('vuejs/core')).toEqual({ owner: 'vuejs', repo: 'core' });
    expect(() => parseGitHubUrl('https://example.com/foo/bar')).toThrow();

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/repos/acme/demo')) {
        return new Response(JSON.stringify({ default_branch: 'main' }), { status: 200 });
      }
      if (url.includes('/git/trees/main')) {
        return new Response(
          JSON.stringify({
            tree: [
              { path: 'src/App.vue', type: 'blob' },
              { path: 'README.md', type: 'blob' },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/src/App.vue')) {
        return new Response('<template>GitHub</template>', { status: 200 });
      }
      if (url.endsWith('/README.md')) {
        return new Response('# Demo', { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    }) as unknown as typeof fetch;

    const result = await importFromGitHub('https://github.com/acme/demo', { fetchFn: mockFetch });
    expect(result.ref.branch).toBe('main');
    expect(result.files.get('src/App.vue')?.content).toBe('<template>GitHub</template>');
    expect(result.files.get('README.md')?.content).toBe('# Demo');
  });

  it('F033: parses Gist URLs and imports files (including truncated raw_url fallback)', async () => {
    expect(parseGistUrl('https://gist.github.com/octocat/aa5a315d61ae9438b18d')).toEqual({
      owner: 'octocat',
      gistId: 'aa5a315d61ae9438b18d',
    });
    expect(parseGistUrl('aa5a315d61ae9438b18d')).toEqual({ gistId: 'aa5a315d61ae9438b18d' });

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/gists/aa5a315d61ae9438b18d')) {
        return new Response(
          JSON.stringify({
            description: 'Vue Counter Gist',
            files: {
              'Counter.vue': {
                filename: 'Counter.vue',
                content: '<template>Count</template>',
                truncated: false,
              },
              'large.ts': {
                filename: 'large.ts',
                content: 'partial...',
                truncated: true,
                raw_url: 'https://gist.githubusercontent.com/raw/large.ts',
              },
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/raw/large.ts')) {
        return new Response('export const full = true;', { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await importFromGist('https://gist.github.com/octocat/aa5a315d61ae9438b18d', {
      fetchFn: mockFetch,
    });
    expect(res.description).toBe('Vue Counter Gist');
    expect(res.files.get('Counter.vue')?.content).toBe('<template>Count</template>');
    expect(res.files.get('large.ts')?.content).toBe('export const full = true;');
  });

  it('F050: exports external manifests for StackBlitz, CodeSandbox, and GitHub Template', () => {
    const files = makeFileMap({ 'src/App.vue': '<template>Hi</template>' });
    files.set('logo.png', createBinaryVirtualFile('logo.png', new Uint8Array([1, 2, 3])));
    const meta = { title: 'My Vue App', dependencies: { vue: '^3.5.0' }, description: 'Demo' };

    const sb = exportToExternalManifest('stackblitz', meta, files);
    expect(sb.target).toBe('stackblitz');
    if (sb.target === 'stackblitz') {
      expect(sb.files['src/App.vue']).toBe('<template>Hi</template>');
      expect(sb.dependencies.vue).toBe('^3.5.0');
    }

    const csb = exportToExternalManifest('codesandbox', meta, files);
    expect(csb.target).toBe('codesandbox');
    if (csb.target === 'codesandbox') {
      expect(csb.parameters.files['src/App.vue']?.isBinary).toBe(false);
      expect(csb.parameters.files['logo.png']?.isBinary).toBe(true);
    }

    const gh = exportToExternalManifest('github-template', meta, files);
    expect(gh.target).toBe('github-template');
    if (gh.target === 'github-template') {
      expect(gh.name).toBe('my-vue-app');
      expect(gh.files.find((f) => f.path === 'logo.png')?.encoding).toBe('base64');
    }
  });
});

// ============================================================================
// F034 & F035: Binary Support & Preview Detection
// ============================================================================

describe('F034 & F035: Binary Support & Preview Types', () => {
  it('F034: detects binary paths and round-trips base64 encoding/decoding', () => {
    expect(isBinaryPath('assets/photo.png')).toBe(true);
    expect(isBinaryPath('assets/track.mp3')).toBe(true);
    expect(isBinaryPath('lib/module.wasm')).toBe(true);
    expect(isBinaryPath('icons/logo.svg')).toBe(false);
    expect(isBinaryPath('src/App.vue')).toBe(false);

    for (const sample of [
      new Uint8Array([]),
      new Uint8Array([42]),
      new Uint8Array([1, 2]),
      new Uint8Array([0, 127, 128, 255, 10, 20, 30]),
    ]) {
      const encoded = encodeBinaryContent(sample);
      const decoded = decodeBinaryContent(encoded);
      expect(Array.from(decoded)).toEqual(Array.from(sample));
    }

    const binFile = createBinaryVirtualFile('img/a.png', new Uint8Array([1, 2, 3]));
    expect(toBinaryDataUrl(binFile)).toMatch(/^data:image\/png;base64,/);
  });

  it('F035: resolves MIME types and file preview types accurately', () => {
    expect(getMimeType('src/App.vue')).toBe('text/x-vue');
    expect(getMimeType('assets/logo.svg')).toBe('image/svg+xml');
    expect(getMimeType('assets/pic.webp')).toBe('image/webp');
    expect(getMimeType('audio/clip.wav')).toBe('audio/wav');

    expect(getFilePreviewType('src/App.vue')).toBe('code');
    expect(getFilePreviewType('assets/pic.png')).toBe('image');
    expect(getFilePreviewType('assets/logo.svg')).toBe('svg');
    expect(getFilePreviewType('README.md')).toBe('markdown');
    expect(getFilePreviewType('audio/song.mp3')).toBe('audio');
    expect(getFilePreviewType('bin/app.wasm')).toBe('binary');
  });
});

// ============================================================================
// F036–F043: Tree Operations, Search, Trash, .gitignore, Status Tracker
// ============================================================================

describe('F036–F043: Tree Operations & Utilities', () => {
  it('F036: moves/renames files and folders while rewriting relative imports', () => {
    const files = makeFileMap({
      'src/App.vue': `<script setup lang="ts">\nimport Btn from './components/Btn.vue';\nimport { sum } from './utils/math';\n</script>`,
      'src/components/Btn.vue': `<script setup lang="ts">\nimport { sum } from '../utils/math';\n</script>`,
      'src/utils/math.ts': `export const sum = (a: number, b: number) => a + b;`,
    });

    // Move math.ts -> shared/calc.ts
    const res1 = moveWithImportRewrite(files, 'src/utils/math.ts', 'src/shared/calc.ts');
    expect(res1.rewritesCount).toBe(2);
    expect(res1.files.get('src/App.vue')?.content).toContain(`from './shared/calc'`);
    expect(res1.files.get('src/components/Btn.vue')?.content).toContain(`from '../shared/calc'`);

    // Move entire folder src/components -> src/ui/components
    const res2 = moveWithImportRewrite(res1.files, 'src/components', 'src/ui/components');
    expect(res2.files.has('src/ui/components/Btn.vue')).toBe(true);
    expect(res2.files.get('src/App.vue')?.content).toContain(`from './ui/components/Btn.vue'`);
    // Moved file's own relative import updated to go up two levels
    expect(res2.files.get('src/ui/components/Btn.vue')?.content).toContain(
      `from '../../shared/calc'`
    );
  });

  it('F037: supports batch delete, batch move, and batch duplicate', () => {
    const files = makeFileMap({
      'src/a.ts': 'export const a = 1;',
      'src/b.ts': 'export const b = 2;',
      'src/c.ts': 'import { a } from "./a";',
    });

    const dup = batchDuplicate(files, ['src/a.ts']);
    expect(dup.duplicated).toEqual([{ from: 'src/a.ts', to: 'src/a.copy.ts' }]);
    expect(dup.files.get('src/a.copy.ts')?.content).toBe('export const a = 1;');

    const moved = batchMove(dup.files, 'src/lib', ['src/a.ts', 'src/b.ts'], true);
    expect(moved.files.has('src/lib/a.ts')).toBe(true);
    expect(moved.files.has('src/lib/b.ts')).toBe(true);
    expect(moved.files.get('src/c.ts')?.content).toContain('./lib/a');

    const del = batchDelete(moved.files, ['src/lib']);
    expect(del.deleted).toEqual(expect.arrayContaining(['src/lib/a.ts', 'src/lib/b.ts']));
    expect(del.files.has('src/lib/a.ts')).toBe(false);
    expect(del.files.has('src/c.ts')).toBe(true);
  });

  it('F038: generates relative paths, absolute/aliased paths, and import statements', () => {
    expect(getRelativePath('src/pages/Home.vue', 'src/components/Card.vue')).toBe(
      '../components/Card.vue'
    );
    expect(getRelativePath('src/App.vue', 'src/utils.ts')).toBe('./utils.ts');
    expect(getAbsolutePath('src/components/Card.vue')).toBe('/src/components/Card.vue');
    expect(getAbsolutePath('src/components/Card.vue', '@')).toBe('@/components/Card.vue');

    expect(formatImportStatement('src/App.vue', 'src/components/my-card.vue')).toBe(
      `import MyCard from './components/my-card.vue';`
    );
    expect(
      formatImportStatement('src/App.vue', 'src/utils/format.ts', {
        style: 'named',
        namedImports: ['formatDate'],
      })
    ).toBe(`import { formatDate } from './utils/format';`);
    expect(formatImportStatement('src/App.vue', 'src/styles/main.css')).toBe(
      `import './styles/main.css';`
    );
  });

  it('F039 & F042: filters file tree and matches .gitignore patterns including negations', () => {
    const matcher = new GitIgnoreMatcher(`
      # Comments
      node_modules/
      dist/
      *.log
      !important.log
      /secret.env
    `);

    expect(matcher.ignores('node_modules/vue/index.js')).toBe(true);
    expect(matcher.ignores('dist/bundle.js')).toBe(true);
    expect(matcher.ignores('debug.log')).toBe(true);
    expect(matcher.ignores('important.log')).toBe(false);
    expect(matcher.ignores('secret.env')).toBe(true);
    expect(matcher.ignores('nested/secret.env')).toBe(false);

    const paths = [
      'src/App.vue',
      'src/components/Button.vue',
      'src/utils/api.ts',
      'debug.log',
      'dist/app.js',
    ];

    expect(filterFileTree(paths, { query: 'btn' })).toEqual([]);
    expect(filterFileTree(paths, { query: 'button' })).toEqual(['src/components/Button.vue']);
    expect(filterFileTree(paths, { extensions: ['vue'], ignoreMatcher: matcher })).toEqual([
      'src/App.vue',
      'src/components/Button.vue',
    ]);
  });

  it('F040: fuzzy searches files with recent-files ranking boost', () => {
    const paths = [
      'src/components/UserProfileCard.vue',
      'src/pages/UserPage.vue',
      'src/utils/parser.ts',
    ];

    const res = fuzzySearchFiles(paths, 'upc');
    expect(res[0]?.path).toBe('src/components/UserProfileCard.vue');
    expect(res[0]?.matches.length).toBe(3);

    // Recent files boost on empty query
    const emptyRes = fuzzySearchFiles(paths, '', { recentFiles: ['src/utils/parser.ts'] });
    expect(emptyRes[0]?.path).toBe('src/utils/parser.ts');
    expect(emptyRes[0]?.isRecent).toBe(true);
  });

  it('F041: soft-deletes, lists, restores, and empties TrashManager', () => {
    const files = makeFileMap({
      'src/App.vue': 'app',
      'src/temp/a.ts': 'a',
      'src/temp/b.ts': 'b',
    });
    const trash = new TrashManager();

    const deleted = trash.softDelete(files, 'src/temp', 1000);
    expect(deleted).toBeDefined();
    expect(files.has('src/temp/a.ts')).toBe(false);
    expect(trash.listTrash()).toHaveLength(1);

    const restored = trash.restore(deleted!.id, files);
    expect(restored?.originalPath).toBe('src/temp');
    expect(files.get('src/temp/a.ts')?.content).toBe('a');
    expect(files.get('src/temp/b.ts')?.content).toBe('b');

    trash.softDelete(files, 'src/App.vue', 1000);
    expect(trash.purgeOlderThan(500, 2000)).toBe(1);
    expect(trash.emptyTrash()).toBe(0);
  });

  it('F043: tracks file statuses (modified, unsaved, error, clean)', () => {
    const tracker = new FileStatusTracker();
    expect(tracker.getStatus('src/App.vue')).toBe('clean');

    tracker.setStatus('src/App.vue', 'unsaved');
    tracker.setStatus('src/broken.ts', 'error', { errorCount: 2, message: 'Syntax error' });
    expect(tracker.getStatus('src/App.vue')).toBe('unsaved');
    expect(tracker.getEntry('src/broken.ts')?.errorCount).toBe(2);

    tracker.markSaved('src/App.vue');
    expect(tracker.getStatus('src/App.vue')).toBe('modified');
    expect(tracker.getFilesByStatus('error')).toEqual(['src/broken.ts']);

    tracker.markAllClean();
    expect(tracker.getStatus('src/App.vue')).toBe('clean');
    expect(tracker.getStatus('src/broken.ts')).toBe('clean');
  });
});

// ============================================================================
// F044–F049: Quota, Multi-Workspace, Fork, Auto-Save, UI State, Event Bus
// ============================================================================

describe('F044–F049: Workspace & Lifecycle Management', () => {
  it('F044: reports storage quota status and evicts old unpinned cache entries', async () => {
    const quotaMgr = new StorageQuotaManager({
      warningThreshold: 0.7,
      criticalThreshold: 0.9,
      estimateFn: async () => ({ usage: 920, quota: 1000 }),
    });

    const info = await quotaMgr.getQuotaInfo();
    expect(info.isWarning).toBe(true);
    expect(info.isCritical).toBe(true);
    expect(info.availableBytes).toBe(80);

    const entries = [
      { key: 'pinned-old', sizeBytes: 500, lastAccessedAt: 100, pinned: true },
      { key: 'old-a', sizeBytes: 200, lastAccessedAt: 200 },
      { key: 'mid-b', sizeBytes: 300, lastAccessedAt: 500 },
      { key: 'fresh-c', sizeBytes: 100, lastAccessedAt: 950 },
    ];

    const res = await quotaMgr.evictOldEntries(entries, {
      targetFreeBytes: 400,
      maxAgeMs: 600,
      now: 1000,
    });
    expect(res.evicted.map((e) => e.key)).toEqual(['old-a', 'mid-b']);
    expect(res.remaining.map((e) => e.key)).toEqual(['pinned-old', 'fresh-c']);
    expect(res.freedBytes).toBe(500);
  });

  it('F045 & F046: manages multiple workspaces, switching, and isolated local forking', () => {
    const wm = new WorkspaceManager();
    const switched: string[] = [];
    wm.onSwitch((ws) => {
      if (ws) switched.push(ws.id);
    });

    const ws1 = wm.create({
      name: 'Main App',
      files: makeFileMap({ 'src/App.vue': '<template>Main</template>' }),
    });
    const ws2 = wm.create({ name: 'Sandbox' });

    expect(wm.getActive()?.id).toBe(ws1.id);
    wm.switch(ws2.id);
    expect(wm.getActive()?.id).toBe(ws2.id);
    expect(switched).toEqual([ws2.id]);

    // F046: Fork local workspace
    const forked = wm.forkWorkspace(ws1.id, 'Main App Experiment');
    expect(forked.id).not.toBe(ws1.id);
    expect(forked.forkedFromId).toBe(ws1.id);
    expect(forked.files.get('src/App.vue')?.content).toBe('<template>Main</template>');

    // Mutating forked file does not mutate original
    forked.files.set('src/App.vue', createVirtualFile('src/App.vue', '<template>Forked</template>'));
    expect(ws1.files.get('src/App.vue')?.content).toBe('<template>Main</template>');

    // Standalone forkWorkspace helper
    const standalone = forkWorkspace(ws1);
    expect(standalone.name).toBe('Main App (Fork)');

    expect(wm.delete(ws2.id)).toBe(true);
    expect(wm.list()).toHaveLength(2);
  });

  it('F047: controls auto-save in instant, afterDelay, and manual modes', async () => {
    vi.useFakeTimers();
    const savedBatches: string[][] = [];
    const ctrl = new AutoSaveController(
      (paths) => {
        savedBatches.push(paths);
      },
      { mode: 'afterDelay', delayMs: 300 }
    );

    ctrl.notifyChange('src/App.vue');
    ctrl.notifyChange('src/main.ts');
    expect(savedBatches).toHaveLength(0);
    expect(ctrl.hasPendingChanges()).toBe(true);

    await vi.advanceTimersByTimeAsync(300);
    expect(savedBatches).toEqual([['src/App.vue', 'src/main.ts']]);

    // Instant mode
    ctrl.setMode('instant');
    ctrl.notifyChange('src/instant.ts');
    expect(savedBatches[1]).toEqual(['src/instant.ts']);

    // Manual mode
    ctrl.setMode('manual');
    ctrl.notifyChange('src/manual.ts');
    await vi.advanceTimersByTimeAsync(1000);
    expect(savedBatches).toHaveLength(2);
    await ctrl.flush();
    expect(savedBatches[2]).toEqual(['src/manual.ts']);
  });

  it('F048: persists editor UI state (tabs, cursor, scroll) per workspace', () => {
    const store = new WorkspaceUIStateStore();
    store.updateTabState('ws-1', {
      openTabs: ['src/App.vue', 'src/main.ts'],
      activeTab: 'src/App.vue',
      expandedFolders: ['src'],
    });
    store.setCursor('ws-1', 'src/App.vue', { line: 12, column: 4 });
    store.setScroll('ws-1', 'src/App.vue', { top: 240, left: 0 });

    const loaded = store.load('ws-1');
    expect(loaded?.openTabs).toEqual(['src/App.vue', 'src/main.ts']);
    expect(loaded?.activeTab).toBe('src/App.vue');
    expect(loaded?.cursors['src/App.vue']).toEqual({ line: 12, column: 4 });
    expect(loaded?.scrolls['src/App.vue']).toEqual({ top: 240, left: 0 });

    store.remove('ws-1');
    expect(store.load('ws-1')).toBeUndefined();
  });

  it('F049: emits and subscribes to reactive VFS events via VFSEventBus', () => {
    const bus = new VFSEventBus();
    const log: string[] = [];

    const offCreate = bus.onCreate((e) => log.push(`create:${e.path}`));
    bus.onUpdate((e) => log.push(`update:${e.path}`));
    bus.onDelete((e) => log.push(`delete:${e.path}`));
    bus.onRename((e) => log.push(`rename:${e.oldPath}->${e.path}`));

    bus.emit({ type: 'create', path: 'src/a.ts', content: '' });
    bus.emit({ type: 'update', path: 'src/a.ts', content: 'x' });
    bus.emit({ type: 'rename', oldPath: 'src/a.ts', path: 'src/b.ts' });
    bus.emit({ type: 'delete', path: 'src/b.ts' });

    offCreate();
    bus.emit({ type: 'create', path: 'src/c.ts' });

    expect(log).toEqual([
      'create:src/a.ts',
      'update:src/a.ts',
      'rename:src/a.ts->src/b.ts',
      'delete:src/b.ts',
    ]);
  });
});
