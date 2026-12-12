import { isNativeApp } from './platform';

export const PWA_CACHE_ID = 'liftlog-v11.1';

export type UpdateCheckStatus =
  | 'update-available'
  | 'up-to-date'
  | 'throttled'
  | 'offline'
  | 'unsupported'
  | 'error';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export interface RegisterServiceWorkerCallbacks {
  onUpdateAvailable?: (applyUpdate: () => boolean) => void;
  onUpdateCleared?: () => void;
  onOfflineReady?: () => void;
  onCachingStart?: () => void;
  onReloadRequest?: () => void;
  onError?: (err: unknown) => void;
}

export interface CheckForUpdatesOptions {
  force?: boolean;
}

export interface ServiceWorkerHandle {
  registered: boolean;
  precacheReady: boolean;
  applyUpdate: () => boolean;
  checkForUpdates: (options?: CheckForUpdatesOptions) => Promise<UpdateCheckStatus>;
  dispose: () => void;
}

const UPDATE_CHECK_COOLDOWN_MS = 5 * 60 * 1000;

export function isServiceWorkerSupported(): boolean {
  if (isNativeApp() || typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const sw = navigator.serviceWorker;
  return Boolean(
    sw
    && typeof sw.register === 'function'
    && typeof sw.addEventListener === 'function',
  );
}

export async function registerAppServiceWorker(
  callbacks: RegisterServiceWorkerCallbacks = {},
): Promise<ServiceWorkerHandle> {
  const noopHandle: ServiceWorkerHandle = {
    registered: false,
    precacheReady: false,
    applyUpdate: () => false,
    checkForUpdates: async () => (typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unsupported'),
    dispose: () => {},
  };

  // Capacitor Android serves bundled assets locally from APK storage; never register web SW inside native WebView.
  if (!isServiceWorkerSupported()) {
    return noopHandle;
  }

  const sw = navigator.serviceWorker;
  const hadInitialController = Boolean(sw.controller);

  let disposed = false;
  let reloading = false;
  let userApprovedUpdate = false;
  let offlineReadyNotified = false;
  let registrationRef: ServiceWorkerRegistration | null = null;
  let lastUpdateCheckMs = Date.now();
  const trackedWorkers = new WeakSet<ServiceWorker>();
  const workerCleanupFns: Array<() => void> = [];

  const onControllerChange = () => {
    // Only reload after the user explicitly confirmed an update via applyUpdate().
    // First-visit installs (where no controller existed initially) must never trigger an automatic reload.
    if (reloading || disposed || !userApprovedUpdate) return;
    reloading = true;
    if (callbacks.onReloadRequest) {
      callbacks.onReloadRequest();
    } else {
      window.location.reload();
    }
  };

  const applyUpdate = (): boolean => {
    const waiting = registrationRef?.waiting;
    if (!waiting) {
      userApprovedUpdate = false;
      callbacks.onUpdateCleared?.();
      return false;
    }
    userApprovedUpdate = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
    return true;
  };

  const notifyOfflineReadyOnce = () => {
    if (offlineReadyNotified || disposed) return;
    offlineReadyNotified = true;
    callbacks.onOfflineReady?.();
  };

  const hasExistingController = () => Boolean(sw.controller) || hadInitialController;

  const notifyWaitingIfReady = (reg: ServiceWorkerRegistration): boolean => {
    if (reg.waiting && hasExistingController()) {
      callbacks.onUpdateAvailable?.(applyUpdate);
      return true;
    }
    return false;
  };

  const watchWorker = (worker: ServiceWorker | null | undefined) => {
    if (!worker || trackedWorkers.has(worker) || disposed) return;
    trackedWorkers.add(worker);

    if (worker.state === 'installing') {
      callbacks.onCachingStart?.();
    }

    const handleWorkerState = () => {
      if (disposed) return;
      if (worker.state === 'installed') {
        if (hasExistingController()) {
          callbacks.onUpdateAvailable?.(applyUpdate);
        } else {
          notifyOfflineReadyOnce();
        }
      }
    };

    if (worker.state === 'installed' || worker.state === 'activated') {
      handleWorkerState();
      if (worker.state === 'activated' && !hasExistingController()) {
        notifyOfflineReadyOnce();
      }
      return;
    }

    worker.addEventListener('statechange', handleWorkerState);
    workerCleanupFns.push(() => {
      worker.removeEventListener?.('statechange', handleWorkerState);
    });
  };

  const waitForInstallingWorker = async (worker: ServiceWorker): Promise<void> => {
    if (worker.state !== 'installing') return;
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        worker.removeEventListener?.('statechange', onStateChange);
        window.clearTimeout(timerId);
        resolve();
      };
      const onStateChange = () => {
        if (worker.state !== 'installing') {
          done();
        }
      };
      const timerId = window.setTimeout(done, 5000);
      worker.addEventListener('statechange', onStateChange);
    });
  };

  const checkForUpdates = async (
    options: CheckForUpdatesOptions = {},
  ): Promise<UpdateCheckStatus> => {
    if (!registrationRef || disposed) return 'unsupported';
    if (typeof navigator.onLine === 'boolean' && !navigator.onLine) return 'offline';
    const now = Date.now();
    if (!options.force && now - lastUpdateCheckMs < UPDATE_CHECK_COOLDOWN_MS) {
      return 'throttled';
    }
    lastUpdateCheckMs = now;
    try {
      await registrationRef.update();
      if (disposed) return 'error';
      if (notifyWaitingIfReady(registrationRef)) {
        return 'update-available';
      }
      const installing = registrationRef.installing;
      if (installing) {
        watchWorker(installing);
        await waitForInstallingWorker(installing);
        if (disposed) return 'error';
        if (notifyWaitingIfReady(registrationRef) || (installing.state === 'installed' && hasExistingController())) {
          return 'update-available';
        }
      }
      if (!registrationRef.waiting) {
        callbacks.onUpdateCleared?.();
      }
      return 'up-to-date';
    } catch {
      return 'error';
    }
  };

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void checkForUpdates();
    }
  };

  const onUpdateFound = () => {
    if (!registrationRef) return;
    watchWorker(registrationRef.installing);
  };

  sw.addEventListener('controllerchange', onControllerChange);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  try {
    const registration = await sw.register('/sw.js', { scope: '/' });
    if (disposed) {
      return noopHandle;
    }
    registrationRef = registration;
    registration.addEventListener('updatefound', onUpdateFound);

    if (registration.installing) {
      watchWorker(registration.installing);
    }

    const hasWaitingUpdate = notifyWaitingIfReady(registration);
    const hasActivePrecache = Boolean(registration.active) && !registration.waiting;
    if (hasActivePrecache) {
      notifyOfflineReadyOnce();
    }

    return {
      registered: true,
      precacheReady: hasActivePrecache || hasWaitingUpdate,
      applyUpdate,
      checkForUpdates,
      dispose: () => {
        disposed = true;
        registration.removeEventListener('updatefound', onUpdateFound);
        sw.removeEventListener('controllerchange', onControllerChange);
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', onVisibilityChange);
        }
        while (workerCleanupFns.length > 0) {
          workerCleanupFns.pop()?.();
        }
      },
    };
  } catch (err) {
    callbacks.onError?.(err);
    sw.removeEventListener('controllerchange', onControllerChange);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    return noopHandle;
  }
}
