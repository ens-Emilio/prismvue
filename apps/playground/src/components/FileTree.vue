<template>
  <div class="file-tree" role="tree" aria-label="Project files">
    <FileTreeNode
      v-for="node in nodes"
      :key="node.path"
      :node="node"
      :level="0"
      @select="handleSelect"
      @create-file="handleCreateFile"
      @create-folder="handleCreateFolder"
      @rename="handleRename"
      @delete="handleDelete"
    />
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import FileTreeNode from './FileTreeNode.vue';

interface Props {
  nodes: any[];
}

interface Emits {
  select: [string];
  'create-file': [string];
  'create-folder': [string];
  rename: [{ oldPath: string; newPath: string }];
  delete: [string];
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

function handleSelect(path: string): void {
  emit('select', path);
}

function handleCreateFile(folderPath: string): void {
  emit('create-file', folderPath);
}

function handleCreateFolder(folderPath: string): void {
  emit('create-folder', folderPath);
}

function handleRename(data: { oldPath: string; newPath: string }): void {
  emit('rename', data);
}

function handleDelete(path: string): void {
  emit('delete', path);
}
</script>

<style scoped>
.file-tree {
  font-size: 0.8125rem;
  line-height: 1.6;
  color: var(--color-text);
}

.file-tree :deep(.file-tree-node) {
  outline: none;
}

.file-tree :deep(.file-tree-node:focus-visible) {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
  border-radius: var(--radius-sm);
}
</style>