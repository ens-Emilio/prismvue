import { ref, onMounted } from 'vue';
import { useFileSystemStore } from '@/stores/fileSystem';
import { useRuntimeStore } from '@/stores/runtime';

export function useFileSystemAccess() {
  const fileSystem = useFileSystemStore();
  const runtime = useRuntimeStore();
  
  const isSupported = ref(false);
  const directoryHandle = ref<FileSystemDirectoryHandle | null>(null);
  const isSyncing = ref(false);

  onMounted(() => {
    isSupported.value = 'showDirectoryPicker' in window;
  });

  async function requestDirectoryAccess(): Promise<FileSystemDirectoryHandle | null> {
    if (!isSupported.value) {
      runtime.addLog('error', 'File System Access API not supported');
      return null;
    }

    try {
      const handle = await (window as any).showDirectoryPicker({
        mode: 'readwrite',
      });
      directoryHandle.value = handle;
      return handle;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return null;
      }
      runtime.addLog('error', `Failed to get directory access: ${error}`);
      return null;
    }
  }

  async function syncToDisk(): Promise<void> {
    if (!directoryHandle.value) {
      const handle = await requestDirectoryAccess();
      if (!handle) return;
    }

    isSyncing.value = true;
    runtime.addLog('info', 'Syncing project to disk...');

    try {
      const projectFiles = Object.fromEntries(fileSystem.files);
      
      for (const [path, file] of Object.entries(projectFiles)) {
        if (file.isDirectory) continue;
        
        await writeFileToDisk(path, file.content);
      }
      
      runtime.addLog('success', 'Project synced to disk successfully');
    } catch (error) {
      runtime.addLog('error', `Sync failed: ${error}`);
    } finally {
      isSyncing.value = false;
    }
  }

  async function writeFileToDisk(path: string, content: string): Promise<void> {
    if (!directoryHandle.value) return;
    
    const parts = path.split('/').filter(Boolean);
    let currentHandle = directoryHandle.value;
    
    for (let i = 0; i < parts.length - 1; i++) {
      const segment = parts[i];
      if (segment) {
        currentHandle = await currentHandle.getDirectoryHandle(segment, { create: true });
      }
    }

    const fileName = parts[parts.length - 1];
    if (!fileName) return;
    const fileHandle = await currentHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
  }

  async function readFromDisk(): Promise<void> {
    if (!directoryHandle.value) {
      const handle = await requestDirectoryAccess();
      if (!handle) return;
    }

    isSyncing.value = true;
    runtime.addLog('info', 'Reading project from disk...');

    try {
      const files = await readDirectory(directoryHandle.value!);
      
      for (const { path, content } of files) {
        fileSystem.createFile(path, content);
      }
      
      runtime.addLog('success', `Loaded ${files.length} files from disk`);
    } catch (error) {
      runtime.addLog('error', `Read failed: ${error}`);
    } finally {
      isSyncing.value = false;
    }
  }

  async function readDirectory(
    dirHandle: FileSystemDirectoryHandle,
    prefix = ''
  ): Promise<Array<{ path: string; content: string }>> {
    const results: Array<{ path: string; content: string }> = [];
    
    for await (const [name, handle] of (dirHandle as any).entries()) {
      const path = prefix ? `${prefix}/${name}` : name;
      
      if (handle.kind === 'file') {
        const file = await handle.getFile();
        const content = await file.text();
        results.push({ path, content });
      } else if (handle.kind === 'directory') {
        const subFiles = await readDirectory(handle, path);
        results.push(...subFiles);
      }
    }
    
    return results;
  }

  async function watchForChanges(): Promise<void> {
    // File System Access API doesn't have a built-in watch API yet
    // This would need polling or a separate mechanism
  }

  async function openDirectory(): Promise<FileSystemDirectoryHandle | null> {
    return requestDirectoryAccess();
  }

  function closeDirectory(): void {
    directoryHandle.value = null;
  }

  async function syncToLocal(filesRecord?: Record<string, string>): Promise<void> {
    if (!filesRecord) {
      await syncToDisk();
      return;
    }
    if (!directoryHandle.value) {
      const handle = await requestDirectoryAccess();
      if (!handle) return;
    }
    isSyncing.value = true;
    try {
      for (const [path, content] of Object.entries(filesRecord)) {
        await writeFileToDisk(path, content);
      }
      runtime.addLog('success', 'Project synced to local folder');
    } catch (error) {
      runtime.addLog('error', `Sync failed: ${error}`);
    } finally {
      isSyncing.value = false;
    }
  }

  return {
    isSupported,
    directoryHandle,
    isSyncing,
    requestDirectoryAccess,
    openDirectory,
    closeDirectory,
    syncToLocal,
    syncToDisk,
    readFromDisk,
    watchForChanges,
  };
}