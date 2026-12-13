import { ref, computed, readonly, onMounted, onUnmounted, getCurrentInstance, type Ref } from 'vue';

/* -------------------------------------------------------------------------- */
/* F216: Roving Tabindex (FileTree, Tabs, Menus)                              */
/* -------------------------------------------------------------------------- */

export type RovingOrientation = 'vertical' | 'horizontal' | 'both';

export interface RovingTabindexOptions {
  count: Ref<number> | (() => number);
  initialIndex?: number;
  orientation?: RovingOrientation;
  loop?: boolean;
  onActivate?: (index: number) => void;
}

export interface KeydownLikeEvent {
  key: string;
  preventDefault?: () => void;
}

export function useRovingTabindex(options: RovingTabindexOptions) {
  const orientation = options.orientation ?? 'vertical';
  const loop = options.loop ?? true;
  const activeIndex = ref<number>(Math.max(0, options.initialIndex ?? 0));

  function getCount(): number {
    return typeof options.count === 'function' ? options.count() : options.count.value;
  }

  function clampIndex(index: number): number {
    const total = getCount();
    if (total <= 0) return 0;
    if (loop) {
      return ((index % total) + total) % total;
    }
    return Math.min(Math.max(index, 0), total - 1);
  }

  function setActiveIndex(index: number): number {
    const next = clampIndex(index);
    activeIndex.value = next;
    options.onActivate?.(next);
    return next;
  }

  function moveNext(): number {
    return setActiveIndex(activeIndex.value + 1);
  }

  function movePrev(): number {
    return setActiveIndex(activeIndex.value - 1);
  }

  function moveFirst(): number {
    return setActiveIndex(0);
  }

  function moveLast(): number {
    const total = getCount();
    return setActiveIndex(Math.max(0, total - 1));
  }

  function getTabIndex(index: number): 0 | -1 {
    return index === activeIndex.value ? 0 : -1;
  }

  function onKeydown(event: KeydownLikeEvent): number {
    const isVertical = orientation === 'vertical' || orientation === 'both';
    const isHorizontal = orientation === 'horizontal' || orientation === 'both';

    if ((isVertical && event.key === 'ArrowDown') || (isHorizontal && event.key === 'ArrowRight')) {
      event.preventDefault?.();
      return moveNext();
    }
    if ((isVertical && event.key === 'ArrowUp') || (isHorizontal && event.key === 'ArrowLeft')) {
      event.preventDefault?.();
      return movePrev();
    }
    if (event.key === 'Home') {
      event.preventDefault?.();
      return moveFirst();
    }
    if (event.key === 'End') {
      event.preventDefault?.();
      return moveLast();
    }

    return activeIndex.value;
  }

  return {
    activeIndex,
    getTabIndex,
    setActiveIndex,
    moveNext,
    movePrev,
    moveFirst,
    moveLast,
    onKeydown,
  };
}

/* -------------------------------------------------------------------------- */
/* F217: ARIA Live Announcer (Build, Tests, Diagnostics)                      */
/* -------------------------------------------------------------------------- */

export type AriaPoliteness = 'polite' | 'assertive';

export interface AriaAnnouncement {
  id: number;
  message: string;
  politeness: AriaPoliteness;
  timestamp: number;
}

const politeMessage = ref('');
const assertiveMessage = ref('');
const announcementHistory = ref<AriaAnnouncement[]>([]);
let announcementSeq = 0;

function ensureLiveRegion(politeness: AriaPoliteness): HTMLElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  const selector = `[data-pv-announcer="${politeness}"]`;
  let el = document.querySelector<HTMLElement>(selector);
  if (!el) {
    el = document.createElement('div');
    el.setAttribute('data-pv-announcer', politeness);
    el.setAttribute('aria-live', politeness);
    el.setAttribute('aria-atomic', 'true');
    el.setAttribute('role', politeness === 'assertive' ? 'alert' : 'status');
    Object.assign(el.style, {
      position: 'absolute',
      width: '1px',
      height: '1px',
      padding: '0',
      margin: '-1px',
      overflow: 'hidden',
      clip: 'rect(0, 0, 0, 0)',
      whiteSpace: 'nowrap',
      border: '0',
    });
    document.body.appendChild(el);
  }
  return el;
}

export function announce(message: string, politeness: AriaPoliteness = 'polite'): AriaAnnouncement {
  const entry: AriaAnnouncement = {
    id: ++announcementSeq,
    message,
    politeness,
    timestamp: Date.now(),
  };

  if (politeness === 'assertive') {
    assertiveMessage.value = message;
  } else {
    politeMessage.value = message;
  }

  announcementHistory.value.push(entry);
  if (announcementHistory.value.length > 50) {
    announcementHistory.value.shift();
  }

  const region = ensureLiveRegion(politeness);
  if (region) {
    region.textContent = '';
    region.textContent = message;
  }

  return entry;
}

export function useAriaAnnouncer() {
  function announceBuild(status: 'started' | 'succeeded' | 'failed', detail?: string) {
    const suffix = detail ? `: ${detail}` : '';
    if (status === 'failed') {
      return announce(`Build failed${suffix}`, 'assertive');
    }
    if (status === 'succeeded') {
      return announce(`Build succeeded${suffix}`, 'polite');
    }
    return announce(`Build started${suffix}`, 'polite');
  }

  function announceTests(passed: number, failed: number, total = passed + failed) {
    const politeness: AriaPoliteness = failed > 0 ? 'assertive' : 'polite';
    return announce(`Tests finished: ${passed} passed, ${failed} failed out of ${total}.`, politeness);
  }

  function announceDiagnostics(errors: number, warnings: number) {
    const politeness: AriaPoliteness = errors > 0 ? 'assertive' : 'polite';
    if (errors === 0 && warnings === 0) {
      return announce('No diagnostics problems found.', 'polite');
    }
    return announce(`Diagnostics updated: ${errors} errors, ${warnings} warnings.`, politeness);
  }

  function clear() {
    politeMessage.value = '';
    assertiveMessage.value = '';
    announcementHistory.value = [];
  }

  return {
    politeMessage: readonly(politeMessage),
    assertiveMessage: readonly(assertiveMessage),
    history: readonly(announcementHistory),
    announce,
    announceBuild,
    announceTests,
    announceDiagnostics,
    clear,
  };
}

/* -------------------------------------------------------------------------- */
/* F218: Reduced Motion                                                       */
/* -------------------------------------------------------------------------- */

const REDUCED_MOTION_STORAGE_KEY = 'prismvue_reduced_motion_v1';
const systemPrefersReducedMotion = ref(false);
const userReducedMotionOverride = ref<boolean | null>(null);

function applyReducedMotionClass(enabled: boolean, target?: HTMLElement | null) {
  const root = target ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!root) return;
  root.classList.toggle('reduced-motion', enabled);
}

export function useReducedMotion() {
  let mediaQuery: MediaQueryList | null = null;

  const reducedMotion = computed<boolean>(() => {
    if (userReducedMotionOverride.value !== null) {
      return userReducedMotionOverride.value;
    }
    return systemPrefersReducedMotion.value;
  });

  function syncFromEnvironment() {
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(REDUCED_MOTION_STORAGE_KEY);
        if (stored === 'true') userReducedMotionOverride.value = true;
        else if (stored === 'false') userReducedMotionOverride.value = false;
      }
    } catch {
      // ignore storage errors
    }

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      systemPrefersReducedMotion.value = mediaQuery.matches;
      mediaQuery.addEventListener?.('change', handleMediaChange);
    }

    applyReducedMotionClass(reducedMotion.value);
  }

  function handleMediaChange(event: MediaQueryListEvent) {
    systemPrefersReducedMotion.value = event.matches;
    applyReducedMotionClass(reducedMotion.value);
  }

  function setReducedMotion(value: boolean | null, target?: HTMLElement | null) {
    userReducedMotionOverride.value = value;
    try {
      if (typeof localStorage !== 'undefined') {
        if (value === null) {
          localStorage.removeItem(REDUCED_MOTION_STORAGE_KEY);
        } else {
          localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, String(value));
        }
      }
    } catch {
      // ignore storage errors
    }
    applyReducedMotionClass(reducedMotion.value, target);
  }

  if (getCurrentInstance()) {
    onMounted(() => {
      syncFromEnvironment();
    });
    onUnmounted(() => {
      mediaQuery?.removeEventListener?.('change', handleMediaChange);
    });
  } else {
    syncFromEnvironment();
  }

  return {
    prefersReducedMotion: readonly(systemPrefersReducedMotion),
    userOverride: readonly(userReducedMotionOverride),
    reducedMotion,
    setReducedMotion,
  };
}
