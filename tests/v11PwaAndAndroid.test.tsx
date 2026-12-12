import fs from 'node:fs';
import path from 'node:path';
import { Capacitor } from '@capacitor/core';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import capacitorConfig from '../capacitor.config';
import AppInstallCard from '../src/components/settings/AppInstallCard';
import { DB_NAME, DB_VERSION, LiftLogDatabase } from '../src/db/liftlogDb';
import { usePwaStatus } from '../src/hooks/usePwaStatus';
import { useWakeLock } from '../src/hooks/useWakeLock';
import {
  isStandaloneDisplayMode,
  resolveAndroidBackDecision,
} from '../src/utils/platform';
import { PWA_CACHE_ID, registerAppServiceWorker } from '../src/utils/pwa';
import { acquireScreenWakeLock } from '../src/utils/wakeLock';

const PROJECT_ROOT = path.resolve(__dirname, '..');

function WakeLockHarness({ enabled }: { enabled: boolean }) {
  const { status } = useWakeLock(enabled);
  return <span data-testid="wake-status">{status}</span>;
}

function PwaSettingsHarness() {
  const pwa = usePwaStatus();
  return (
    <div>
      <span data-testid="sw-registered">{String(pwa.swRegistered)}</span>
      <span data-testid="update-available">{String(pwa.updateAvailable)}</span>
      <span data-testid="offline-ready">{String(pwa.offlineReady)}</span>
      <AppInstallCard
        pwa={pwa}
        keepScreenAwake={true}
        wakeLockStatus="idle"
        onToggleKeepAwake={() => {}}
      />
    </div>
  );
}

describe('Phase 11 — PWA, Wake Lock, Capacitor & Offline Verification', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. PWA Manifest & Icon Assets', () => {
    it('defines valid standalone LiftLog manifest and existing PNG/SVG icon assets with exact dimensions', () => {
      const manifestPath = path.join(PROJECT_ROOT, 'public', 'manifest.webmanifest');
      const manifestRaw = fs.readFileSync(manifestPath, 'utf-8');
      const manifest = JSON.parse(manifestRaw) as {
        name: string;
        short_name: string;
        description: string;
        start_url: string;
        scope: string;
        display: string;
        orientation: string;
        background_color: string;
        theme_color: string;
        icons: { src: string; sizes: string; type: string; purpose?: string }[];
      };

      expect(manifest.name).toBe('LiftLog');
      expect(manifest.short_name).toBe('LiftLog');
      expect(manifest.description.length).toBeGreaterThan(15);
      expect(manifest.display).toBe('standalone');
      expect(manifest.start_url).toBe('/');
      expect(manifest.scope).toBe('/');
      expect(manifest.background_color).toBe('#10120f');
      expect(manifest.theme_color).toBe('#10120f');
      expect(manifest.orientation).toMatch(/portrait/);

      const requiredIcons = [
        { sizes: '192x192', purpose: 'any', expectedPx: 192 },
        { sizes: '512x512', purpose: 'any', expectedPx: 512 },
        { sizes: '192x192', purpose: 'maskable', expectedPx: 192 },
        { sizes: '512x512', purpose: 'maskable', expectedPx: 512 },
      ];

      for (const req of requiredIcons) {
        const entry = manifest.icons.find(
          (icon) => icon.sizes === req.sizes && (icon.purpose ?? 'any') === req.purpose,
        );
        expect(entry).toBeDefined();
        const filePath = path.join(PROJECT_ROOT, 'public', entry!.src.replace(/^\//, ''));
        expect(fs.existsSync(filePath)).toBe(true);

        const buf = fs.readFileSync(filePath);
        expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
        expect(buf.readUInt32BE(16)).toBe(req.expectedPx);
        expect(buf.readUInt32BE(20)).toBe(req.expectedPx);
      }

      const indexHtml = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf-8');
      expect(indexHtml).toContain('rel="manifest" href="/manifest.webmanifest"');
      expect(indexHtml).toContain('apple-touch-icon');
    });
  });

  describe('2. Service Worker Registration, Cache Versioning & Safe Updates', () => {
    it('configures vite-plugin-pwa cleanly with versioned cache ID, outdated cache cleanup, and prompt updates', () => {
      const viteConfig = fs.readFileSync(path.join(PROJECT_ROOT, 'vite.config.ts'), 'utf-8');
      expect(viteConfig).toContain("registerType: 'prompt'");
      expect(viteConfig).toContain(`cacheId: '${PWA_CACHE_ID}'`);
      expect(viteConfig).toContain('cleanupOutdatedCaches: true');
      expect(viteConfig).toContain("navigateFallback: '/index.html'");
    });

    it('registers /sw.js on web, notifies safe update without auto-reload, and reloads once on controllerchange', async () => {
      const swListeners = new Map<string, Set<EventListener>>();
      const regListeners = new Map<string, Set<EventListener>>();
      const waitingWorker = {
        state: 'installed',
        postMessage: vi.fn(),
        addEventListener: vi.fn(),
      };
      const fakeReg = {
        waiting: waitingWorker,
        installing: null,
        update: vi.fn().mockResolvedValue(undefined),
        addEventListener: (name: string, fn: EventListener) => {
          if (!regListeners.has(name)) regListeners.set(name, new Set());
          regListeners.get(name)!.add(fn);
        },
        removeEventListener: (name: string, fn: EventListener) => {
          regListeners.get(name)?.delete(fn);
        },
      };

      const registerMock = vi.fn().mockResolvedValue(fakeReg);
      const originalSw = navigator.serviceWorker;
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
          controller: {},
          register: registerMock,
          addEventListener: (name: string, fn: EventListener) => {
            if (!swListeners.has(name)) swListeners.set(name, new Set());
            swListeners.get(name)!.add(fn);
          },
          removeEventListener: (name: string, fn: EventListener) => {
            swListeners.get(name)?.delete(fn);
          },
        },
      });

      const onUpdateAvailable = vi.fn();
      const onReloadRequest = vi.fn();
      const handle = await registerAppServiceWorker({
        onUpdateAvailable,
        onReloadRequest,
      });

      expect(handle.registered).toBe(true);
      expect(registerMock).toHaveBeenCalledWith('/sw.js', { scope: '/' });
      expect(onUpdateAvailable).toHaveBeenCalledTimes(1);
      expect(onReloadRequest).not.toHaveBeenCalled();

      handle.applyUpdate();
      expect(waitingWorker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });

      swListeners.get('controllerchange')?.forEach((fn) => fn(new Event('controllerchange')));
      swListeners.get('controllerchange')?.forEach((fn) => fn(new Event('controllerchange')));
      expect(onReloadRequest).toHaveBeenCalledTimes(1);

      handle.dispose();
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: originalSw,
      });
    });

    it('skips web service worker registration inside native Capacitor runtime', async () => {
      vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
      const registerMock = vi.fn();
      const originalSw = navigator.serviceWorker;
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
          register: registerMock,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        },
      });

      const handle = await registerAppServiceWorker();
      expect(handle.registered).toBe(false);
      expect(registerMock).not.toHaveBeenCalled();

      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: originalSw,
      });
    });

    it('triggers offline-ready callback on first service worker install without active controller', async () => {
      const installingListeners = new Map<string, Set<EventListener>>();
      const regListeners = new Map<string, Set<EventListener>>();
      const installingWorker = {
        state: 'installing',
        addEventListener: (name: string, fn: EventListener) => {
          if (!installingListeners.has(name)) installingListeners.set(name, new Set());
          installingListeners.get(name)!.add(fn);
        },
      };
      const fakeReg = {
        waiting: null,
        installing: installingWorker,
        update: vi.fn().mockResolvedValue(undefined),
        addEventListener: (name: string, fn: EventListener) => {
          if (!regListeners.has(name)) regListeners.set(name, new Set());
          regListeners.get(name)!.add(fn);
        },
        removeEventListener: vi.fn(),
      };

      const originalSw = navigator.serviceWorker;
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
          controller: null,
          register: vi.fn().mockResolvedValue(fakeReg),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        },
      });

      const onOfflineReady = vi.fn();
      const handle = await registerAppServiceWorker({ onOfflineReady });
      regListeners.get('updatefound')?.forEach((fn) => fn(new Event('updatefound')));
      installingWorker.state = 'installed';
      installingListeners.get('statechange')?.forEach((fn) => fn(new Event('statechange')));

      expect(onOfflineReady).toHaveBeenCalledTimes(1);

      handle.dispose();
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: originalSw,
      });
    });
  });

  describe('3. Offline State & PWA Install Prompt UI', () => {
    it('captures beforeinstallprompt cleanly, triggers prompt on Install click, and renders fallback instructions when unavailable', async () => {
      const originalOnLine = navigator.onLine;
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });

      render(<PwaSettingsHarness />);
      expect(screen.getByText('Offline ready')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Install/i })).not.toBeInTheDocument();
      expect(screen.getByText(/open your browser menu and select/i)).toBeInTheDocument();

      const promptFn = vi.fn().mockResolvedValue(undefined);
      const installEvent = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
        platforms: string[];
        userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
        prompt: () => Promise<void>;
      };
      installEvent.platforms = ['web'];
      installEvent.prompt = promptFn;
      installEvent.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });

      act(() => {
        window.dispatchEvent(installEvent);
      });
      expect(installEvent.defaultPrevented).toBe(true);

      const installBtn = await screen.findByRole('button', { name: /Install/i });
      await act(async () => {
        fireEvent.click(installBtn);
      });
      expect(promptFn).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: /Install/i })).not.toBeInTheDocument();
      });

      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
    });

    it('detects standalone display mode cleanly', () => {
      const originalMatchMedia = window.matchMedia;
      window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
      expect(isStandaloneDisplayMode()).toBe(true);
      window.matchMedia = originalMatchMedia;
    });
  });

  describe('4. Screen Wake Lock (Web & Native Fallback)', () => {
    it('acquires wake lock when active workout mounts, releases on hidden/unmount, and reacquires on visible', async () => {
      const sentinelListeners = new Map<string, Set<EventListener>>();
      const releaseFn = vi.fn().mockResolvedValue(undefined);
      const requestMock = vi.fn().mockImplementation(async () => ({
        released: false,
        release: releaseFn,
        addEventListener: (ev: string, fn: EventListener) => {
          if (!sentinelListeners.has(ev)) sentinelListeners.set(ev, new Set());
          sentinelListeners.get(ev)!.add(fn);
        },
        removeEventListener: (ev: string, fn: EventListener) => {
          sentinelListeners.get(ev)?.delete(fn);
        },
      }));

      const originalWakeLock = (navigator as Navigator & { wakeLock?: unknown }).wakeLock;
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: { request: requestMock },
      });

      const { rerender, unmount } = render(<WakeLockHarness enabled={true} />);
      await waitFor(() => expect(screen.getByTestId('wake-status')).toHaveTextContent('active'));
      expect(requestMock).toHaveBeenCalledTimes(1);

      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(releaseFn).toHaveBeenCalledTimes(1);

      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await waitFor(() => expect(requestMock).toHaveBeenCalledTimes(2));

      rerender(<WakeLockHarness enabled={false} />);
      await waitFor(() => expect(screen.getByTestId('wake-status')).toHaveTextContent('idle'));
      expect(releaseFn).toHaveBeenCalledTimes(2);

      unmount();
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: originalWakeLock,
      });
    });

    it('handles unsupported Wake Lock browsers and permission rejections gracefully', async () => {
      const originalWakeLock = (navigator as Navigator & { wakeLock?: unknown }).wakeLock;
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: undefined,
      });

      const unsupported = await acquireScreenWakeLock();
      expect(unsupported.status).toBe('unsupported');
      await unsupported.release();

      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: {
          request: vi.fn().mockRejectedValue(Object.assign(new Error('Denied'), { name: 'NotAllowedError' })),
        },
      });
      const denied = await acquireScreenWakeLock();
      expect(denied.status).toBe('denied');
      await denied.release();

      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: originalWakeLock,
      });
    });

    it('uses @capacitor-community/keep-awake cleanly inside native Capacitor runtime', async () => {
      vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
      const mockKeepAwake = {
        isSupported: vi.fn().mockResolvedValue({ isSupported: true }),
        keepAwake: vi.fn().mockResolvedValue(undefined),
        allowSleep: vi.fn().mockResolvedValue(undefined),
      };

      const handle = await acquireScreenWakeLock(undefined, mockKeepAwake);
      expect(handle.status).toBe('active');
      expect(mockKeepAwake.isSupported).toHaveBeenCalledTimes(1);
      expect(mockKeepAwake.keepAwake).toHaveBeenCalledTimes(1);

      await handle.release();
      expect(mockKeepAwake.allowSleep).toHaveBeenCalledTimes(1);
    });
  });

  describe('5. Capacitor Config, Android Project Structure, Back Handling & DB Persistence', () => {
    it('configures Capacitor with com.liftlog.app, LiftLog, dist webDir, and Android project files', () => {
      expect(capacitorConfig.appId).toBe('com.liftlog.app');
      expect(capacitorConfig.appName).toBe('LiftLog');
      expect(capacitorConfig.webDir).toBe('dist');
      expect(capacitorConfig.server?.androidScheme).toBe('https');

      const androidDir = path.join(PROJECT_ROOT, 'android');
      const gradleFile = fs.readFileSync(path.join(androidDir, 'app', 'build.gradle'), 'utf-8');
      const manifestFile = fs.readFileSync(
        path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml'),
        'utf-8',
      );
      const stringsFile = fs.readFileSync(
        path.join(androidDir, 'app', 'src', 'main', 'res', 'values', 'strings.xml'),
        'utf-8',
      );
      const mainActivity = fs.readFileSync(
        path.join(androidDir, 'app', 'src', 'main', 'java', 'com', 'liftlog', 'app', 'MainActivity.java'),
        'utf-8',
      );

      expect(gradleFile).toContain('applicationId "com.liftlog.app"');
      expect(stringsFile).toContain('<string name="app_name">LiftLog</string>');
      expect(stringsFile).toContain('<string name="title_activity_main">LiftLog</string>');
      expect(mainActivity).toContain('extends BridgeActivity');
      expect(manifestFile).toContain('android:allowBackup="true"');
      expect(manifestFile).not.toContain('CAMERA');
      expect(manifestFile).not.toContain('ACCESS_FINE_LOCATION');
      expect(manifestFile).not.toContain('READ_EXTERNAL_STORAGE');
    });

    it('resolves Android hardware back button safely without unexpected exit during workouts or modals', () => {
      const base = {
        hasEditingSession: false,
        hasDuplicateTarget: false,
        hasSummarySession: false,
        hasPendingStart: false,
        hasDeleteTarget: false,
        hasFormOpen: false,
        isActiveWorkoutOpen: false,
        activeTab: 'Home',
      };

      expect(resolveAndroidBackDecision({ ...base, hasSummarySession: true, isActiveWorkoutOpen: true })).toBe('close-summary');
      expect(resolveAndroidBackDecision({ ...base, isActiveWorkoutOpen: true, activeTab: 'Routines' })).toBe('minimize-active-workout');
      expect(resolveAndroidBackDecision({ ...base, activeTab: 'Progress' })).toBe('go-home');
      expect(resolveAndroidBackDecision(base)).toBe('exit-app');
    });

    it('preserves Dexie schema v1 and workout data across database close and reopen cycles', async () => {
      expect(DB_NAME).toBe('liftlog_db');
      expect(DB_VERSION).toBe(1);

      const testDbName = 'liftlog_restart_persistence_test';
      const firstOpen = new LiftLogDatabase(testDbName);
      await firstOpen.open();
      await firstOpen.workouts.put({
        id: 'w-persist-1',
        date: '2026-12-06',
        type: 'Push',
        customName: null,
        status: 'completed',
        notes: 'Saved offline in Android WebView / PWA',
        createdAt: '2026-12-06T12:00:00.000Z',
        updatedAt: '2026-12-06T12:00:00.000Z',
      });
      firstOpen.close();

      const reopened = new LiftLogDatabase(testDbName);
      await reopened.open();
      const loaded = await reopened.workouts.get('w-persist-1');
      expect(loaded).toBeDefined();
      expect(loaded?.notes).toBe('Saved offline in Android WebView / PWA');
      await reopened.delete();
    });
  });
});
