import { useCallback, useEffect, useRef, useState } from 'react';
import { isAppleTouchBrowser, isNativeApp, isStandaloneDisplayMode } from '../utils/platform';
import {
  type BeforeInstallPromptEvent,
  type CheckForUpdatesOptions,
  type UpdateCheckStatus,
  isServiceWorkerSupported,
  registerAppServiceWorker,
} from '../utils/pwa';

export interface PwaState {
  isOnline: boolean;
  isNative: boolean;
  isStandalone: boolean;
  isAppleTouch: boolean;
  canPromptInstall: boolean;
  swSupported: boolean;
  swRegistered: boolean;
  isCaching: boolean;
  offlineReady: boolean;
  updateAvailable: boolean;
  checkingForUpdate: boolean;
  updateCheckNotice: string | null;
  installOutcome: 'accepted' | 'dismissed' | null;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  applyUpdate: () => boolean;
  checkForUpdates: () => Promise<UpdateCheckStatus>;
  dismissUpdateNotice: () => void;
  dismissOfflineReady: () => void;
}

function describeUpdateCheckStatus(status: UpdateCheckStatus): string | null {
  switch (status) {
    case 'update-available':
      return 'A new version of LiftLog is downloaded and ready to install.';
    case 'up-to-date':
      return 'LiftLog is up to date — latest cached version active.';
    case 'offline':
      return 'Offline right now. Reconnect to check for app updates.';
    case 'unsupported':
      return 'Service worker updates are unavailable in this browser context.';
    case 'error':
      return 'Could not check for updates right now. Please try again.';
    case 'throttled':
      return null;
  }
}

export function usePwaStatus(): PwaState {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true,
  );
  const [isStandalone, setIsStandalone] = useState<boolean>(() => isStandaloneDisplayMode());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [swRegistered, setSwRegistered] = useState(false);
  const [isCaching, setIsCaching] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [checkingForUpdate, setCheckingForUpdate] = useState(false);
  const [updateCheckNotice, setUpdateCheckNotice] = useState<string | null>(null);
  const [installOutcome, setInstallOutcome] = useState<'accepted' | 'dismissed' | null>(null);

  const swSupported = isServiceWorkerSupported();
  const applyUpdateRef = useRef<() => boolean>(() => false);
  const checkForUpdatesRef = useRef<(options?: CheckForUpdatesOptions) => Promise<UpdateCheckStatus>>(
    async () => (navigator.onLine === false ? 'offline' : 'unsupported'),
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setInstallOutcome('accepted');
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);

    let media: MediaQueryList | null = null;
    const onMediaChange = () => setIsStandalone(isStandaloneDisplayMode());
    try {
      media = window.matchMedia?.('(display-mode: standalone)') ?? null;
      media?.addEventListener?.('change', onMediaChange);
    } catch {
      // Ignore matchMedia issues in test runners
    }

    let cancelled = false;
    let swDispose = () => {};
    void registerAppServiceWorker({
      onUpdateAvailable: (apply) => {
        if (cancelled) return;
        applyUpdateRef.current = apply;
        setIsCaching(false);
        setOfflineReady(true);
        setUpdateAvailable(true);
        setUpdateCheckNotice('A new version of LiftLog is downloaded and ready to install.');
      },
      onUpdateCleared: () => {
        if (cancelled) return;
        setUpdateAvailable(false);
      },
      onCachingStart: () => {
        if (cancelled) return;
        setIsCaching(true);
      },
      onOfflineReady: () => {
        if (cancelled) return;
        setIsCaching(false);
        setOfflineReady(true);
      },
    }).then((handle) => {
      if (cancelled) {
        handle.dispose();
        return;
      }
      swDispose = handle.dispose;
      setSwRegistered(handle.registered);
      if (handle.precacheReady) {
        setOfflineReady(true);
        setIsCaching(false);
      }
      applyUpdateRef.current = handle.applyUpdate;
      checkForUpdatesRef.current = handle.checkForUpdates;
    });

    return () => {
      cancelled = true;
      swDispose();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      media?.removeEventListener?.('change', onMediaChange);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      setInstallOutcome(outcome);
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
      return outcome;
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt]);

  const checkForUpdates = useCallback(async (): Promise<UpdateCheckStatus> => {
    setCheckingForUpdate(true);
    setUpdateCheckNotice(null);
    try {
      const status = await checkForUpdatesRef.current({ force: true });
      const msg = describeUpdateCheckStatus(status);
      if (msg) {
        setUpdateCheckNotice(msg);
      }
      return status;
    } finally {
      setCheckingForUpdate(false);
    }
  }, []);

  const applyUpdate = useCallback((): boolean => {
    const applied = applyUpdateRef.current();
    if (!applied) {
      setUpdateAvailable(false);
      setUpdateCheckNotice('No waiting update was found — checking for the latest version.');
      void checkForUpdates();
    }
    return applied;
  }, [checkForUpdates]);

  return {
    isOnline,
    isNative: isNativeApp(),
    isStandalone,
    isAppleTouch: isAppleTouchBrowser(),
    canPromptInstall: Boolean(deferredPrompt) && !isStandalone,
    swSupported,
    swRegistered,
    isCaching,
    offlineReady,
    updateAvailable,
    checkingForUpdate,
    updateCheckNotice,
    installOutcome,
    promptInstall,
    applyUpdate,
    checkForUpdates,
    dismissUpdateNotice: () => setUpdateAvailable(false),
    dismissOfflineReady: () => setOfflineReady(false),
  };
}
