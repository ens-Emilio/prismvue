import { ref, readonly } from 'vue';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export type ToastActionKind = 'undo' | 'reload' | 'details' | 'custom';

export interface ToastAction {
  label: string;
  kind?: ToastActionKind;
  dismissOnClick?: boolean;
  onClick: () => void | Promise<void>;
}

export interface ToastOptions {
  id?: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
  /** Duration in ms before auto-dismiss. Set to 0 for a persistent toast. Default: 5000. */
  duration?: number;
  dismissible?: boolean;
  actions?: ToastAction[];
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  duration: number;
  dismissible: boolean;
  actions: ToastAction[];
  createdAt: number;
}

const DEFAULT_DURATION_MS = 5000;
const MAX_TOASTS = 5;

let sequence = 0;
const toastList = ref<ToastItem[]>([]);
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function clearTimer(id: string) {
  const handle = timers.get(id);
  if (handle !== undefined) {
    clearTimeout(handle);
    timers.delete(id);
  }
}

export function dismissToast(id: string): boolean {
  clearTimer(id);
  const index = toastList.value.findIndex((item) => item.id === id);
  if (index === -1) return false;
  toastList.value.splice(index, 1);
  return true;
}

export function clearToasts(): void {
  for (const id of timers.keys()) {
    clearTimer(id);
  }
  toastList.value = [];
}

export function pushToast(options: ToastOptions): string {
  const id = options.id ?? `pv-toast-${++sequence}`;
  const duration = options.duration ?? DEFAULT_DURATION_MS;

  // Replace existing toast with the same id if present
  const existingIdx = toastList.value.findIndex((item) => item.id === id);
  if (existingIdx !== -1) {
    clearTimer(id);
    toastList.value.splice(existingIdx, 1);
  }

  const item: ToastItem = {
    id,
    title: options.title,
    description: options.description,
    variant: options.variant ?? 'info',
    duration,
    dismissible: options.dismissible ?? true,
    actions: options.actions ? [...options.actions] : [],
    createdAt: Date.now(),
  };

  toastList.value.push(item);

  while (toastList.value.length > MAX_TOASTS) {
    const oldest = toastList.value.shift();
    if (oldest) clearTimer(oldest.id);
  }

  if (duration > 0) {
    const timer = setTimeout(() => {
      dismissToast(id);
    }, duration);
    timers.set(id, timer);
  }

  return id;
}

export async function triggerToastAction(toastId: string, actionIndex: number): Promise<boolean> {
  const toast = toastList.value.find((item) => item.id === toastId);
  if (!toast) return false;
  const action = toast.actions[actionIndex];
  if (!action) return false;

  await action.onClick();
  if (action.dismissOnClick !== false) {
    dismissToast(toastId);
  }
  return true;
}

export function useToast() {
  return {
    toasts: readonly(toastList),
    push: pushToast,
    addToast: pushToast,
    dismiss: dismissToast,
    clear: clearToasts,
    triggerAction: triggerToastAction,
    info(title: string, options: Omit<ToastOptions, 'title' | 'variant'> = {}) {
      return pushToast({ ...options, title, variant: 'info' });
    },
    success(title: string, options: Omit<ToastOptions, 'title' | 'variant'> = {}) {
      return pushToast({ ...options, title, variant: 'success' });
    },
    warning(title: string, options: Omit<ToastOptions, 'title' | 'variant'> = {}) {
      return pushToast({ ...options, title, variant: 'warning' });
    },
    error(title: string, options: Omit<ToastOptions, 'title' | 'variant'> = {}) {
      return pushToast({ ...options, title, variant: 'error' });
    },
  };
}
