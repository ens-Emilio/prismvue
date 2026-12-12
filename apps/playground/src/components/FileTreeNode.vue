<template>
  <div class="file-tree-node" role="treeitem" :aria-expanded="expanded" :aria-selected="isSelected" tabindex="0" @click.stop="handleClick" @keydown="handleKeydown" @contextmenu.prevent="showContextMenu">
    <div class="node-content" ref="contentRef">
      <button 
        v-if="node.isDirectory" 
        class="expand-toggle" 
        @click.stop="toggleExpand"
        :aria-label="expanded ? 'Collapse' : 'Expand'"
        :aria-expanded="expanded"
      >
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <polyline :points="expanded ? '9 18 15 12 9 6' : '9 6 15 12 9 18'"/>
        </svg>
      </button>
      <span class="node-icon" :class="iconClass" aria-hidden="true"></span>
      <span class="node-name">{{ node.name }}</span>
    </div>
    
    <div class="node-children" v-show="expanded && node.isDirectory" role="group">
      <FileTreeNode
        v-for="child in node.children"
        :key="child.path"
        :node="child"
        :level="level + 1"
        @select="handleSelect"
        @create-file="$emit('create-file', $event)"
        @create-folder="$emit('create-folder', $event)"
        @rename="$emit('rename', $event)"
        @delete="$emit('delete', $event)"
      />
    </div>
    
    <div class="context-menu" v-show="showMenu" ref="menuRef" role="menu">
      <button class="context-menu-item" role="menuitem" @click="createFile">
        <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
        </svg>
        New File
      </button>
      <button class="context-menu-item" role="menuitem" @click="createFolder">
        <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>
        </svg>
        New Folder
      </button>
      <hr class="context-menu-divider" role="separator" />
      <button class="context-menu-item" role="menuitem" @click="startRename">
        <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
        </svg>
        Rename
      </button>
      <button class="context-menu-item context-menu-danger" role="menuitem" @click="deleteNode">
        <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <polyline points="3 6 5 6 21 6"/>
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
        </svg>
        Delete
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch, nextTick } from 'vue';
import FileTreeNode from './FileTreeNode.vue';

interface Props {
  node: {
    name: string;
    path: string;
    isDirectory: boolean;
    children: any[];
    expanded: boolean;
  };
  level: number;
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

const expanded = ref(props.node.expanded);
const showMenu = ref(false);
const isRenaming = ref(false);
const renameValue = ref('');
const contentRef = ref<HTMLElement | null>(null);
const menuRef = ref<HTMLElement | null>(null);
const isSelected = ref(false);

const iconClass = computed(() => {
  if (props.node.isDirectory) {
    return expanded.value ? 'icon-folder-open' : 'icon-folder';
  }
  const ext = props.node.name.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'vue': return 'icon-vue';
    case 'ts': case 'tsx': return 'icon-ts';
    case 'js': case 'jsx': return 'icon-js';
    case 'css': case 'scss': case 'sass': return 'icon-css';
    case 'html': return 'icon-html';
    case 'json': return 'icon-json';
    case 'md': return 'icon-md';
    default: return 'icon-file';
  }
});

const indentStyle = computed(() => ({
  paddingLeft: `${(props.level + 1) * 16}px`,
}));

function handleClick(): void {
  if (!props.node.isDirectory) {
    emit('select', props.node.path);
  } else {
    toggleExpand();
  }
}

function handleKeydown(event: KeyboardEvent): void {
  switch (event.key) {
    case 'Enter':
    case ' ':
      event.preventDefault();
      handleClick();
      break;
    case 'ArrowRight':
      if (props.node.isDirectory && !expanded.value) {
        event.preventDefault();
        toggleExpand();
      }
      break;
    case 'ArrowLeft':
      if (props.node.isDirectory && expanded.value) {
        event.preventDefault();
        toggleExpand();
      }
      break;
    case 'Escape':
      if (showMenu.value) {
        showMenu.value = false;
      }
      break;
    case 'F2':
      event.preventDefault();
      startRename();
      break;
    case 'Delete':
      event.preventDefault();
      deleteNode();
      break;
  }
}

function toggleExpand(): void {
  expanded.value = !expanded.value;
}

function handleSelect(path: string): void {
  emit('select', path);
}

function showContextMenu(event: MouseEvent): void {
  event.preventDefault();
  event.stopPropagation();
  showMenu.value = true;
  
  nextTick(() => {
    document.addEventListener('click', handleOutsideClick, { once: true });
  });
}

function handleOutsideClick(): void {
  showMenu.value = false;
}

function createFile(): void {
  showMenu.value = false;
  const name = prompt('Enter file name:');
  if (name) {
    const path = `${props.node.path}/${name}`;
    emit('create-file', path);
  }
}

function createFolder(): void {
  showMenu.value = false;
  const name = prompt('Enter folder name:');
  if (name) {
    const path = `${props.node.path}/${name}`;
    emit('create-folder', path);
  }
}

function startRename(): void {
  showMenu.value = false;
  isRenaming.value = true;
  renameValue.value = props.node.name;
  
  nextTick(() => {
    (contentRef.value?.querySelector('.rename-input') as HTMLInputElement | null)?.focus();
  });
}

function confirmRename(): void {
  if (renameValue.value && renameValue.value !== props.node.name) {
    const newPath = props.node.path.replace(props.node.name, renameValue.value);
    emit('rename', { oldPath: props.node.path, newPath });
  }
  isRenaming.value = false;
}

function cancelRename(): void {
  isRenaming.value = false;
  renameValue.value = '';
}

function deleteNode(): void {
  showMenu.value = false;
  if (confirm(`Delete ${props.node.name}?`)) {
    emit('delete', props.node.path);
  }
}

watch(() => props.node.expanded, (value) => {
  expanded.value = value;
});
</script>

<style scoped>
.file-tree-node {
  position: relative;
  user-select: none;
}

.node-content {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.125rem 0.375rem;
  border-radius: var(--radius-sm);
  transition: background var(--transition-fast);
  :deep(input.rename-input) {
    flex: 1;
    border: 1px solid var(--color-primary);
    border-radius: var(--radius-sm);
    padding: 0.125rem 0.375rem;
    font-size: 0.8125rem;
    background: var(--color-background);
    color: var(--color-text);
  }
}

.node-content:hover {
  background: var(--color-surface-hover);
}

.expand-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  color: var(--color-text-muted);
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}

.expand-toggle:hover {
  background: var(--color-surface-hover);
  color: var(--color-text);
}

.node-icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  color: var(--color-text-secondary);
}

.icon-folder {
  mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'%3E%3Cpath d='M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'/%3E%3C/svg%3E");
  background: currentColor;
  -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'%3E%3Cpath d='M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z'/%3E%3C/svg%3E");
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-position: center;
  mask-repeat: no-repeat;
  mask-position: center;
}

.icon-folder-open {
  mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'%3E%3Cpath d='M6 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9'/%3E%3Cpath d='M4 18v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6'/%3E%3Cline x1='2' y1='9' x2='9.75' y2='9'/%3E%3C/svg%3E");
  background: currentColor;
  -webkit-mask-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'%3E%3Cpath d='M6 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9'/%3E%3Cpath d='M4 18v-6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6'/%3E%3Cline x1='2' y1='9' x2='9.75' y2='9'/%3E%3C/svg%3E");
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-position: center;
  mask-repeat: no-repeat;
  mask-position: center;
}

.icon-vue { color: #42b883; }
.icon-ts { color: #3178c6; }
.icon-js { color: #f7df1e; }
.icon-css { color: #1572b6; }
.icon-html { color: #e34f26; }
.icon-json { color: var(--color-text-secondary); }
.icon-md { color: var(--color-text-secondary); }
.icon-file { color: var(--color-text-muted); }

.node-name {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 0.8125rem;
}

.node-children {
  overflow: hidden;
}

.context-menu {
  position: absolute;
  top: 100%;
  left: 0;
  min-width: 160px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  padding: 0.25rem;
  z-index: 100;
}

.context-menu-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-sm);
  color: var(--color-text);
  font-size: 0.8125rem;
  font-weight: 500;
  text-align: left;
}

.context-menu-item:hover {
  background: var(--color-surface-hover);
}

.context-menu-danger {
  color: var(--color-error);
}

.context-menu-divider {
  border: none;
  border-top: 1px solid var(--color-border);
  margin: 0.25rem 0;
}
</style>