export type SidebarPosition = 'left' | 'right';
export type PanelPosition = 'bottom' | 'right' | 'left';
export type PreviewPosition = 'right' | 'left' | 'bottom' | 'hidden';
export type EditorSplitDirection = 'horizontal' | 'vertical';

export interface EditorGroup {
  id: string;
  tabs: string[];
  activeTab: string | null;
}

export type DrawerTabId = 'console' | 'vitest' | 'bundle' | 'problems' | 'terminal';

export interface WorkbenchLayoutState {
  sidebarOpen: boolean;
  sidebarPosition: SidebarPosition;
  panelOpen: boolean;
  panelPosition: PanelPosition;
  panelSize: number; // px (height if bottom, width if left/right)
  previewPosition: PreviewPosition;
  previewSplitPercent: number; // % allocated to editors vs preview
  editorSplitDirection: EditorSplitDirection;
  editorGroupRatio: number; // % for first editor group when split
  editorGroups: EditorGroup[];
  focusedGroupId: string;
  drawerTabOrder: DrawerTabId[];
  activeDrawerTab: DrawerTabId;
  zenMode: boolean;
  wordWrap: boolean;
  fontSize: number;
  tabSize: 2 | 4;
}

export type LayoutPresetId = 'standard' | 'split-code' | 'preview-left' | 'code-only' | 'zen';

export function createDefaultWorkbenchLayout(initialTabs: string[], activeFile: string): WorkbenchLayoutState {
  const safeTabs = initialTabs.length > 0 ? [...initialTabs] : [activeFile];
  return {
    sidebarOpen: true,
    sidebarPosition: 'left',
    panelOpen: true,
    panelPosition: 'bottom',
    panelSize: 235,
    previewPosition: 'right',
    previewSplitPercent: 54,
    editorSplitDirection: 'horizontal',
    editorGroupRatio: 50,
    editorGroups: [
      {
        id: 'group-1',
        tabs: safeTabs,
        activeTab: safeTabs.includes(activeFile) ? activeFile : safeTabs[0] ?? null,
      },
    ],
    focusedGroupId: 'group-1',
    drawerTabOrder: ['console', 'vitest', 'bundle', 'problems', 'terminal'],
    activeDrawerTab: 'vitest',
    zenMode: false,
    wordWrap: false,
    fontSize: 13,
    tabSize: 2,
  };
}

export function openFileInGroup(
  layout: WorkbenchLayoutState,
  filePath: string,
  targetGroupId?: string
): WorkbenchLayoutState {
  const groupId = targetGroupId ?? layout.focusedGroupId;
  const targetExists = layout.editorGroups.some((g) => g.id === groupId);
  const resolvedGroupId = targetExists ? groupId : (layout.editorGroups[0]?.id ?? 'group-1');

  return {
    ...layout,
    focusedGroupId: resolvedGroupId,
    editorGroups: layout.editorGroups.map((group) => {
      if (group.id !== resolvedGroupId) return group;
      const tabs = group.tabs.includes(filePath) ? group.tabs : [...group.tabs, filePath];
      return { ...group, tabs, activeTab: filePath };
    }),
  };
}

export function closeTabInGroup(
  layout: WorkbenchLayoutState,
  groupId: string,
  filePath: string
): WorkbenchLayoutState {
  let nextGroups = layout.editorGroups.map((group) => {
    if (group.id !== groupId) return group;
    const idx = group.tabs.indexOf(filePath);
    if (idx === -1) return group;
    const nextTabs = group.tabs.filter((t) => t !== filePath);
    let nextActive = group.activeTab;
    if (group.activeTab === filePath) {
      nextActive = nextTabs[Math.min(idx, nextTabs.length - 1)] ?? null;
    }
    return { ...group, tabs: nextTabs, activeTab: nextActive };
  });

  // Collapse empty secondary groups cleanly like VS Code
  if (nextGroups.length > 1) {
    nextGroups = nextGroups.filter((g) => g.tabs.length > 0);
    if (nextGroups.length === 0) {
      nextGroups = [{ id: 'group-1', tabs: [], activeTab: null }];
    }
  }

  const nextFocused = nextGroups.some((g) => g.id === layout.focusedGroupId)
    ? layout.focusedGroupId
    : (nextGroups[0]?.id ?? 'group-1');

  return {
    ...layout,
    editorGroups: nextGroups,
    focusedGroupId: nextFocused,
  };
}

export function splitEditorGroup(
  layout: WorkbenchLayoutState,
  sourceGroupId: string,
  filePath: string,
  direction: EditorSplitDirection = 'horizontal',
  moveInsteadOfCopy = false
): WorkbenchLayoutState {
  if (layout.editorGroups.length >= 2) {
    const otherGroup = layout.editorGroups.find((g) => g.id !== sourceGroupId) ?? layout.editorGroups[1];
    if (otherGroup) {
      if (moveInsteadOfCopy) {
        return moveTabBetweenGroups(layout, sourceGroupId, otherGroup.id, filePath);
      }
      return {
        ...openFileInGroup(layout, filePath, otherGroup.id),
        editorSplitDirection: direction,
      };
    }
  }

  const newGroupId = `group-${Date.now().toString(36)}`;
  let baseLayout = layout;
  if (moveInsteadOfCopy) {
    const source = layout.editorGroups.find((g) => g.id === sourceGroupId);
    if (source && source.tabs.length > 1) {
      baseLayout = closeTabInGroup(layout, sourceGroupId, filePath);
    }
  }

  return {
    ...baseLayout,
    editorSplitDirection: direction,
    editorGroupRatio: 50,
    focusedGroupId: newGroupId,
    editorGroups: [
      ...baseLayout.editorGroups,
      {
        id: newGroupId,
        tabs: [filePath],
        activeTab: filePath,
      },
    ],
  };
}

export function moveTabBetweenGroups(
  layout: WorkbenchLayoutState,
  sourceGroupId: string,
  targetGroupId: string,
  filePath: string,
  targetIndex?: number
): WorkbenchLayoutState {
  if (sourceGroupId === targetGroupId) {
    return {
      ...layout,
      editorGroups: layout.editorGroups.map((group) => {
        if (group.id !== sourceGroupId) return group;
        const fromIdx = group.tabs.indexOf(filePath);
        if (fromIdx === -1) return group;
        const without = group.tabs.filter((t) => t !== filePath);
        const insertAt =
          targetIndex === undefined
            ? without.length
            : Math.max(0, Math.min(without.length, targetIndex));
        without.splice(insertAt, 0, filePath);
        return { ...group, tabs: without, activeTab: filePath };
      }),
    };
  }

  let nextGroups = layout.editorGroups.map((group) => {
    if (group.id === sourceGroupId) {
      const nextTabs = group.tabs.filter((t) => t !== filePath);
      const nextActive =
        group.activeTab === filePath ? nextTabs[nextTabs.length - 1] ?? null : group.activeTab;
      return { ...group, tabs: nextTabs, activeTab: nextActive };
    }
    if (group.id === targetGroupId) {
      const without = group.tabs.filter((t) => t !== filePath);
      const insertAt =
        targetIndex === undefined
          ? without.length
          : Math.max(0, Math.min(without.length, targetIndex));
      without.splice(insertAt, 0, filePath);
      return { ...group, tabs: without, activeTab: filePath };
    }
    return group;
  });

  if (nextGroups.length > 1) {
    nextGroups = nextGroups.filter((g) => g.tabs.length > 0);
  }

  const nextFocused = nextGroups.some((g) => g.id === targetGroupId)
    ? targetGroupId
    : (nextGroups[0]?.id ?? 'group-1');

  return {
    ...layout,
    editorGroups: nextGroups,
    focusedGroupId: nextFocused,
  };
}

export function reorderDrawerTabs(
  order: DrawerTabId[],
  sourceTab: DrawerTabId,
  targetTab: DrawerTabId
): DrawerTabId[] {
  if (sourceTab === targetTab) return order;
  const next = order.filter((t) => t !== sourceTab);
  const targetIdx = next.indexOf(targetTab);
  if (targetIdx === -1) return order;
  next.splice(targetIdx, 0, sourceTab);
  return next;
}

export function removeFileFromAllGroups(
  layout: WorkbenchLayoutState,
  filePath: string
): WorkbenchLayoutState {
  let current = layout;
  for (const group of layout.editorGroups) {
    if (group.tabs.includes(filePath)) {
      current = closeTabInGroup(current, group.id, filePath);
    }
  }
  return current;
}

export function applyLayoutPreset(
  layout: WorkbenchLayoutState,
  preset: LayoutPresetId,
  fallbackSecondFile?: string
): WorkbenchLayoutState {
  const primaryActive = layout.editorGroups[0]?.activeTab ?? '/src/App.vue';

  switch (preset) {
    case 'standard':
      return {
        ...layout,
        zenMode: false,
        sidebarOpen: true,
        sidebarPosition: 'left',
        panelOpen: true,
        panelPosition: 'bottom',
        previewPosition: 'right',
        previewSplitPercent: 54,
        editorGroups: [
          {
            id: layout.editorGroups[0]?.id ?? 'group-1',
            tabs: Array.from(new Set(layout.editorGroups.flatMap((g) => g.tabs))),
            activeTab: primaryActive,
          },
        ],
        focusedGroupId: layout.editorGroups[0]?.id ?? 'group-1',
      };

    case 'split-code': {
      const secondFile = fallbackSecondFile ?? '/src/App.spec.ts';
      const base =
        layout.editorGroups.length >= 2
          ? layout
          : splitEditorGroup(layout, layout.editorGroups[0]?.id ?? 'group-1', secondFile, 'horizontal', false);
      return {
        ...base,
        zenMode: false,
        sidebarOpen: true,
        panelOpen: true,
        panelPosition: 'bottom',
        previewPosition: 'right',
        previewSplitPercent: 64,
        editorSplitDirection: 'horizontal',
      };
    }

    case 'preview-left':
      return {
        ...layout,
        zenMode: false,
        sidebarOpen: false,
        panelOpen: true,
        panelPosition: 'bottom',
        previewPosition: 'left',
        previewSplitPercent: 56,
      };

    case 'code-only':
      return {
        ...layout,
        zenMode: false,
        sidebarOpen: true,
        sidebarPosition: 'left',
        panelOpen: true,
        panelPosition: 'bottom',
        previewPosition: 'hidden',
      };

    case 'zen':
      return {
        ...layout,
        zenMode: true,
        sidebarOpen: false,
        panelOpen: false,
        previewPosition: 'hidden',
      };
  }
}
