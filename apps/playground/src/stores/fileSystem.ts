import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { VirtualFile, Project, ProjectSnapshot } from '@prismvue/vfs';
import { vfs, normalizePath, joinPaths, isParentPath, getFileExtension } from '@prismvue/vfs';
import { pb } from '@/services/pocketbase';
import { defaultProjectFiles, defaultProjectConfig } from '@/templates/default-project';

export const useFileSystemStore = defineStore('fileSystem', () => {
  const currentProject = ref<Project | null>(null);
  const files = ref<Map<string, VirtualFile>>(new Map());
  const openTabs = ref<string[]>([]);
  const activeTab = ref<string | null>(null);
  const sidebarWidth = ref(280);
  const panelHeight = ref(300);
  const isLoading = ref(false);
  const lastSaved = ref<number | null>(null);
  const hasUnsavedChanges = ref(false);

  const fileTree = computed(() => {
    const tree: Map<string, { name: string; path: string; isDirectory: boolean; children: any[]; expanded: boolean }> = new Map();
    
    const sortedPaths = Array.from(files.value.keys()).sort();
    
    for (const path of sortedPaths) {
      const file = files.value.get(path)!;
      const parts = path.split('/').filter(Boolean);
      let currentPath = '';
      
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (!part) continue;
        currentPath = joinPaths(currentPath, part);
        const isLast = i === parts.length - 1;
        
        if (!tree.has(currentPath)) {
          tree.set(currentPath, {
            name: part,
            path: currentPath,
            isDirectory: !isLast || file.isDirectory,
            children: [],
            expanded: true,
          });
        }
        
        if (isLast) {
          tree.get(currentPath)!.isDirectory = file.isDirectory;
        }
      }
    }
    
    const root: any[] = [];
    const pathToNode = new Map<string, any>();
    
    for (const [path, node] of tree) {
      pathToNode.set(path, node);
      const parentPath = path.split('/').slice(0, -1).join('/') || '';
      if (parentPath && pathToNode.has(parentPath)) {
        pathToNode.get(parentPath).children.push(node);
      } else {
        root.push(node);
      }
    }
    
    const sortChildren = (nodes: any[]) => {
      nodes.sort((a, b) => {
        if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      nodes.forEach(n => {
        if (n.children.length > 0) sortChildren(n.children);
      });
    };
    
    sortChildren(root);
    return root;
  });

  const sortedOpenTabs = computed(() => {
    return openTabs.value.map(path => ({
      path,
      name: path.split('/').pop() || path,
      isActive: path === activeTab.value,
      isDirty: hasUnsavedChanges.value && activeTab.value === path,
    }));
  });

  async function loadProject(projectId: string, templateSlug?: string): Promise<void> {
    isLoading.value = true;
    try {
      let snapshot =
        projectId !== 'new' && !templateSlug
          ? await vfs.loadProject(projectId)
          : undefined;

      // Fallback to PocketBase remote project when not found in local IndexedDB
      if (!snapshot && projectId !== 'new' && !templateSlug) {
        try {
          const remote = await pb.collection('projects').getOne(projectId);
          const remoteFiles = (remote.files as Record<string, string>) || {};
          const now = Date.now();
          const fileMap = new Map<string, VirtualFile>();

          for (const [path, content] of Object.entries(remoteFiles)) {
            const normalized = normalizePath(path);
            fileMap.set(normalized, {
              path: normalized,
              content,
              isDirectory: false,
              size: new TextEncoder().encode(content).length,
              modifiedAt: now,
              createdAt: now,
            });
          }

          const project: Project = {
            id: remote.id,
            title: (remote.title as string) || 'Untitled Project',
            ownerId: (remote.owner as string) || '',
            visibility: ((remote.visibility as string) || 'public').toLowerCase() as Project['visibility'],
            templateBase: (remote.templateBase as string) || 'vue-ts',
            dependencies: (remote.dependencies as Record<string, string>) || {},
            files: remoteFiles,
            updatedAt: (remote.updated as string) || new Date().toISOString(),
            createdAt: (remote.created as string) || new Date().toISOString(),
          };

          snapshot = {
            id: projectId,
            project,
            files: fileMap,
            version: 1,
            lastSyncedAt: now,
          };
          await vfs.saveProject(project, fileMap);
        } catch {
          // Remote fetch optional; fall through to default/template initialization
        }
      }

      // Initialize from PocketBase template or default template when no saved project exists
      if (!snapshot) {
        let tplFiles: Record<string, string> = { ...defaultProjectFiles };
        let tplDeps: Record<string, string> = { ...(defaultProjectConfig.dependencies || {}) };
        let title = defaultProjectConfig.title;
        let templateBase = templateSlug || defaultProjectConfig.templateBase;

        if (templateSlug) {
          try {
            const tpl = await pb.collection('templates').getFirstListItem(`slug="${templateSlug}"`);
            if (tpl) {
              title = (tpl.name as string) || title;
              templateBase = (tpl.slug as string) || templateSlug;
              if (tpl.dependencies && typeof tpl.dependencies === 'object') {
                tplDeps = { ...tplDeps, ...(tpl.dependencies as Record<string, string>) };
              }
              if (tpl.files && typeof tpl.files === 'object' && Object.keys(tpl.files).length > 0) {
                tplFiles = { ...tplFiles, ...(tpl.files as Record<string, string>) };
              }
            }
          } catch {
            // Keep defaultProjectFiles fallback
          }
        }

        if (!tplFiles['/package.json']) {
          tplFiles['/package.json'] = JSON.stringify(
            { name: templateBase, private: true, dependencies: tplDeps },
            null,
            2,
          );
        }

        const now = Date.now();
        const fileMap = new Map<string, VirtualFile>();
        for (const [path, content] of Object.entries(tplFiles)) {
          const normalized = normalizePath(path);
          fileMap.set(normalized, {
            path: normalized,
            content,
            isDirectory: false,
            size: new TextEncoder().encode(content).length,
            modifiedAt: now,
            createdAt: now,
          });
        }

        const resolvedId = projectId === 'new' || templateSlug ? `vue-${now}` : projectId;
        const project: Project = {
          ...defaultProjectConfig,
          id: resolvedId,
          title,
          templateBase,
          dependencies: tplDeps,
          files: tplFiles,
          updatedAt: new Date().toISOString(),
        };

        snapshot = {
          id: resolvedId,
          project,
          files: fileMap,
          version: 1,
          lastSyncedAt: now,
        };
        await vfs.saveProject(project, fileMap);
      }

      if (snapshot) {
        currentProject.value = snapshot.project;
        files.value = new Map(snapshot.files);

        const preferred = files.value.has('/src/App.vue')
          ? '/src/App.vue'
          : Array.from(files.value.keys()).find(f => !files.value.get(f)!.isDirectory);
        if (preferred) {
          openTabs.value = [preferred];
          activeTab.value = preferred;
        }
      }
    } catch (error) {
      console.error('Failed to load project:', error);
      throw error;
    } finally {
      isLoading.value = false;
    }
  }

  async function createProject(project: Project, initialFiles: Map<string, VirtualFile> = new Map()): Promise<void> {
    currentProject.value = project;
    files.value = new Map(initialFiles);
    
    const firstFile = Array.from(files.value.keys()).find(f => !files.value.get(f)!.isDirectory);
    if (firstFile) {
      openTabs.value = [firstFile];
      activeTab.value = firstFile;
    }
    
    await saveProject();
  }

  async function saveProject(): Promise<void> {
    if (!currentProject.value) return;

    try {
      await vfs.saveProject(currentProject.value, files.value);

      // Sync with PocketBase when authenticated
      if (pb.authStore.isValid && pb.authStore.record?.id) {
        const plainFiles: Record<string, string> = {};
        for (const [path, file] of files.value.entries()) {
          if (!file.isDirectory) {
            plainFiles[path] = file.content;
          }
        }

        const payload = {
          title: currentProject.value.title,
          owner: pb.authStore.record.id,
          visibility: (currentProject.value.visibility || 'public').toUpperCase(),
          templateBase: currentProject.value.templateBase || 'vue-ts',
          dependencies: currentProject.value.dependencies || {},
          files: plainFiles,
        };

        try {
          if (currentProject.value.id.startsWith('vue-')) {
            const created = await pb.collection('projects').create(payload);
            currentProject.value.id = created.id;
            currentProject.value.ownerId = pb.authStore.record.id;
            await vfs.saveProject(currentProject.value, files.value);
          } else {
            await pb.collection('projects').update(currentProject.value.id, payload);
          }
        } catch (syncError) {
          console.warn('PocketBase cloud sync skipped:', syncError);
        }
      }

      lastSaved.value = Date.now();
      hasUnsavedChanges.value = false;
    } catch (error) {
      console.error('Failed to save project:', error);
      throw error;
    }
  }

  function getFile(path: string): VirtualFile | undefined {
    return files.value.get(normalizePath(path));
  }

  function getActiveFile(): VirtualFile | undefined {
    if (!activeTab.value) return undefined;
    return files.value.get(activeTab.value);
  }

  function setActiveFile(path: string): void {
    const normalized = normalizePath(path);
    if (files.value.has(normalized) && !files.value.get(normalized)!.isDirectory) {
      activeTab.value = normalized;
      if (!openTabs.value.includes(normalized)) {
        openTabs.value.push(normalized);
      }
    }
  }

  function closeTab(path: string): void {
    const index = openTabs.value.indexOf(path);
    if (index > -1) {
      openTabs.value.splice(index, 1);
      if (activeTab.value === path) {
        activeTab.value = openTabs.value[index] || openTabs.value[index - 1] || null;
      }
    }
  }

  function updateFileContent(path: string, content: string): void {
    const normalized = normalizePath(path);
    const file = files.value.get(normalized);
    if (file) {
      files.value.set(normalized, {
        ...file,
        content,
        size: new TextEncoder().encode(content).length,
        modifiedAt: Date.now(),
      });
      hasUnsavedChanges.value = true;
    }
  }

  function createFile(path: string, content: string = '', isDirectory = false): void {
    const normalized = normalizePath(path);
    const now = Date.now();
    
    const file: VirtualFile = {
      path: normalized,
      content: isDirectory ? '' : content,
      isDirectory,
      size: isDirectory ? 0 : new TextEncoder().encode(content).length,
      modifiedAt: now,
      createdAt: now,
    };
    
    files.value.set(normalized, file);
    hasUnsavedChanges.value = true;
    
    if (!isDirectory) {
      setActiveFile(normalized);
    }
  }

  function deleteFile(path: string): void {
    const normalized = normalizePath(path);
    files.value.delete(normalized);
    closeTab(normalized);
    hasUnsavedChanges.value = true;
  }

  function renameFile(oldPath: string, newPath: string): void {
    const normalizedOld = normalizePath(oldPath);
    const normalizedNew = normalizePath(newPath);
    const file = files.value.get(normalizedOld);
    
    if (file) {
      files.value.delete(normalizedOld);
      files.value.set(normalizedNew, { ...file, path: normalizedNew, modifiedAt: Date.now() });
      
      const tabIndex = openTabs.value.indexOf(normalizedOld);
      if (tabIndex > -1) {
        openTabs.value[tabIndex] = normalizedNew;
      }
      if (activeTab.value === normalizedOld) {
        activeTab.value = normalizedNew;
      }
      hasUnsavedChanges.value = true;
    }
  }

  function createDirectory(path: string): void {
    createFile(path, '', true);
  }

  function expandAll(): void {
    // Implementation for expanding all directories in tree view
  }

  function collapseAll(): void {
    // Implementation for collapsing all directories in tree view
  }

  return {
    currentProject,
    files,
    openTabs,
    activeTab,
    sidebarWidth,
    panelHeight,
    isLoading,
    lastSaved,
    hasUnsavedChanges,
    fileTree,
    sortedOpenTabs,
    loadProject,
    createProject,
    saveProject,
    getFile,
    getActiveFile,
    setActiveFile,
    closeTab,
    updateFileContent,
    updateFile: updateFileContent,
    createFile,
    deleteFile,
    renameFile,
    createDirectory,
    expandAll,
    collapseAll,
  };
});