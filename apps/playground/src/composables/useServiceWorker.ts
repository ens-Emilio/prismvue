import { ref, onMounted, onUnmounted } from 'vue';

export function useServiceWorker() {
  const isRegistered = ref(false);
  const registration = ref<ServiceWorkerRegistration | null>(null);
  const updateAvailable = ref(false);

  async function register(): Promise<void> {
    if (!('serviceWorker' in navigator)) {
      console.warn('Service Worker not supported');
      return;
    }

    try {
      const reg = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
      });

      registration.value = reg;
      isRegistered.value = true;

      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (newWorker) {
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              updateAvailable.value = true;
            }
          });
        }
      });

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });

      console.log('Service Worker registered:', reg.scope);
    } catch (error) {
      console.error('Service Worker registration failed:', error);
    }
  }

  async function update(): Promise<void> {
    if (registration.value?.waiting) {
      registration.value.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
  }

  function onUpdateAvailable(callback: () => void): void {
    if (updateAvailable.value) {
      callback();
    } else {
      const handler = () => {
        updateAvailable.value = true;
        callback();
      };
      window.addEventListener('beforeunload', handler, { once: true });
    }
  }

  async function unregister(): Promise<boolean> {
    if (registration.value) {
      const result = await registration.value.unregister();
      registration.value = null;
      isRegistered.value = false;
      return result;
    }
    return false;
  }

  async function clearCache(): Promise<void> {
    if ('caches' in window) {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.map(name => caches.delete(name)));
    }
  }

  onMounted(() => {
    register();
  });

  onUnmounted(() => {
    // Cleanup if needed
  });

  return {
    isRegistered,
    registration,
    updateAvailable,
    register,
    update,
    onUpdateAvailable,
    unregister,
    clearCache,
  };
}