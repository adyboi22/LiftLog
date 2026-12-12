import fs from 'node:fs';
import path from 'node:path';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding } from '@capacitor/filesystem';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  splashHideMock,
  appAddListenerMock,
  appExitMock,
} = vi.hoisted(() => ({
  splashHideMock: vi.fn().mockResolvedValue(undefined),
  appAddListenerMock: vi.fn(),
  appExitMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@capacitor/splash-screen', () => ({
  SplashScreen: { hide: splashHideMock },
}));

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: appAddListenerMock,
    exitApp: appExitMock,
  },
}));

import App from '../src/App';
import AppInstallCard from '../src/components/settings/AppInstallCard';
import DataManagement from '../src/components/settings/DataManagement';
import type { LiftLogBackup } from '../src/db/backup';
import { db } from '../src/db/liftlogDb';
import { usePwaStatus } from '../src/hooks/usePwaStatus';
import type { WorkoutSession } from '../src/types/session';
import { isNativeApp, resolveAndroidBackDecision } from '../src/utils/platform';
import { PWA_CACHE_ID, registerAppServiceWorker } from '../src/utils/pwa';

const PROJECT_ROOT = path.resolve(__dirname, '..');

function PwaSettingsHarness({ hasActiveWorkout = false }: { hasActiveWorkout?: boolean }) {
  const pwa = usePwaStatus();
  return (
    <div>
      <span data-testid="sw-registered">{String(pwa.swRegistered)}</span>
      <span data-testid="offline-ready">{String(pwa.offlineReady)}</span>
      <span data-testid="update-available">{String(pwa.updateAvailable)}</span>
      <AppInstallCard
        pwa={pwa}
        keepScreenAwake={true}
        wakeLockStatus="idle"
        hasActiveWorkout={hasActiveWorkout}
        onToggleKeepAwake={() => {}}
      />
    </div>
  );
}

function makeSampleBackup(): LiftLogBackup {
  return {
    app: 'LiftLog',
    formatVersion: 1,
    exportedAt: '2026-12-06T12:00:00.000Z',
    sourceDbVersion: 1,
    data: {
      workouts: [
        {
          id: 'w-bak-1',
          date: '2026-12-06',
          type: 'Push',
          customName: null,
          status: 'completed',
          notes: 'Backup export regression check',
          createdAt: '2026-12-06T10:00:00.000Z',
          updatedAt: '2026-12-06T11:00:00.000Z',
        },
      ],
      customExercises: [],
      routines: [],
      sessions: [] as WorkoutSession[],
      activeWorkout: null,
      restTimer: null,
    },
  };
}

describe('V11.1 Audit Fixes — Reliability, Native Android, PWA & Safe-Area Regression Suite', () => {
  const originalSw = navigator.serviceWorker;

  beforeEach(async () => {
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: originalSw,
    });
    window.localStorage.clear();
    await db.open();
    await Promise.all([
      db.workouts.clear(),
      db.customExercises.clear(),
      db.routines.clear(),
      db.sessions.clear(),
      db.activeWorkouts.clear(),
      db.appState.clear(),
    ]);
  });

  describe('Fix 1 & Fix 5 — Service Worker First-Visit Reload, Race Handling & Update Controls', () => {
    it('removes clientsClaim:true and excludes sw.js / workbox runtime from navigateFallbackDenylist in vite.config.ts', () => {
      const viteConfig = fs.readFileSync(path.join(PROJECT_ROOT, 'vite.config.ts'), 'utf-8');
      expect(viteConfig).not.toContain('clientsClaim: true');
      expect(viteConfig).toContain("registerType: 'prompt'");
      expect(viteConfig).toContain(`cacheId: '${PWA_CACHE_ID}'`);
      expect(viteConfig).toContain('/^\\/sw\\.js$/');
      expect(viteConfig).toContain('/^\\/workbox-.*\\.js$/');
    });

    it('never triggers onReloadRequest on first-visit SW install or spurious controllerchange without user approval', async () => {
      const swListeners = new Map<string, Set<EventListener>>();
      const installingListeners = new Map<string, Set<EventListener>>();
      const installingWorker = {
        state: 'installing',
        addEventListener: (name: string, fn: EventListener) => {
          if (!installingListeners.has(name)) installingListeners.set(name, new Set());
          installingListeners.get(name)!.add(fn);
        },
        removeEventListener: vi.fn(),
      };
      const fakeReg = {
        waiting: null,
        active: null,
        installing: installingWorker,
        update: vi.fn().mockResolvedValue(undefined),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      };

      const swObj: Record<string, unknown> = {
        controller: null,
        register: vi.fn().mockResolvedValue(fakeReg),
        addEventListener: (name: string, fn: EventListener) => {
          if (!swListeners.has(name)) swListeners.set(name, new Set());
          swListeners.get(name)!.add(fn);
        },
        removeEventListener: (name: string, fn: EventListener) => {
          swListeners.get(name)?.delete(fn);
        },
      };

      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: swObj,
      });

      const onUpdateAvailable = vi.fn();
      const onOfflineReady = vi.fn();
      const onReloadRequest = vi.fn();

      const handle = await registerAppServiceWorker({
        onUpdateAvailable,
        onOfflineReady,
        onReloadRequest,
      });

      // Simulate pre-existing installing worker completing WITHOUT a second updatefound event
      installingWorker.state = 'installed';
      installingListeners.get('statechange')?.forEach((fn) => fn(new Event('statechange')));
      expect(onOfflineReady).toHaveBeenCalledTimes(1);
      expect(onUpdateAvailable).not.toHaveBeenCalled();

      // Even if browser claims client / fires controllerchange after first install, must NOT reload
      swObj.controller = {};
      swListeners.get('controllerchange')?.forEach((fn) => fn(new Event('controllerchange')));
      expect(onReloadRequest).not.toHaveBeenCalled();

      // applyUpdate when no waiting worker exists returns false and does not arm reload
      expect(handle.applyUpdate()).toBe(false);
      swListeners.get('controllerchange')?.forEach((fn) => fn(new Event('controllerchange')));
      expect(onReloadRequest).not.toHaveBeenCalled();

      handle.dispose();
    });

    it('supports forced manual Check for updates, differentiates SW cache state, and disables Update now during active workout', async () => {
      const regListeners = new Map<string, Set<EventListener>>();
      const updateMock = vi.fn().mockResolvedValue(undefined);
      const fakeReg: {
        waiting: { state: string; postMessage: ReturnType<typeof vi.fn>; addEventListener: ReturnType<typeof vi.fn> } | null;
        active: { state: string } | null;
        installing: null;
        update: typeof updateMock;
        addEventListener: (name: string, fn: EventListener) => void;
        removeEventListener: (name: string, fn: EventListener) => void;
      } = {
        waiting: null,
        active: { state: 'activated' },
        installing: null,
        update: updateMock,
        addEventListener: (name: string, fn: EventListener) => {
          if (!regListeners.has(name)) regListeners.set(name, new Set());
          regListeners.get(name)!.add(fn);
        },
        removeEventListener: (name: string, fn: EventListener) => {
          regListeners.get(name)?.delete(fn);
        },
      };

      const registerMock = vi.fn().mockResolvedValue(fakeReg);
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: {
          controller: {},
          register: registerMock,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        },
      });

      const originalOnLine = navigator.onLine;
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });

      const { rerender } = render(<PwaSettingsHarness hasActiveWorkout={false} />);

      await waitFor(() => expect(screen.getByTestId('sw-registered')).toHaveTextContent('true'));
      expect(screen.getByTestId('offline-ready')).toHaveTextContent('true');
      expect(screen.getByText('Cached & ready')).toBeInTheDocument();

      // Click Check for updates immediately (bypasses 5-minute background cooldown)
      const checkBtn = screen.getByRole('button', { name: /Check for updates/i });
      await act(async () => {
        fireEvent.click(checkBtn);
      });
      expect(updateMock).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(screen.getByText(/LiftLog is up to date/i)).toBeInTheDocument();
      });

      // Now simulate an update waiting on next check and test active/minimized workout gating
      fakeReg.waiting = {
        state: 'installed',
        postMessage: vi.fn(),
        addEventListener: vi.fn(),
      };
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Check for updates/i }));
      });
      await waitFor(() => expect(screen.getByTestId('update-available')).toHaveTextContent('true'));

      const updateBtnIdle = screen.getByRole('button', { name: /Update now/i });
      expect(updateBtnIdle).toBeEnabled();

      // Re-render as if an active workout exists (open or minimized)
      rerender(<PwaSettingsHarness hasActiveWorkout={true} />);
      const blockedBtn = screen.getByRole('button', { name: /Finish workout first/i });
      expect(blockedBtn).toBeDisabled();
      expect(screen.getByText(/paused while your workout is in progress/i)).toBeInTheDocument();

      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
    });

    it('reports Online only cleanly when service workers are unsupported', async () => {
      Object.defineProperty(navigator, 'serviceWorker', {
        configurable: true,
        value: undefined,
      });
      const originalOnLine = navigator.onLine;
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });

      render(<PwaSettingsHarness />);
      expect(screen.getByText('Online only')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Check for updates/i })).toBeDisabled();

      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
    });
  });

  describe('Fix 2 — Native Android Capacitor Backup Export & Cancel Handling', () => {
    it('exports backup via Blob download on web and via Capacitor Filesystem + Share on Android native (handling cancel vs error)', async () => {
      const sampleBackup = makeSampleBackup();
      const baseProps = {
        counts: { workouts: 1, customExercises: 0, routines: 0, sessions: 0, hasActiveWorkout: false },
        migrationReport: null,
        autosaveStatus: 'saved' as const,
        onExportBackup: vi.fn().mockResolvedValue(sampleBackup),
        onRestoreBackup: vi.fn(),
        onRerunMigration: vi.fn(),
      };

      // 1) Web Blob export
      vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
      const createObjectUrlSpy = vi.fn().mockReturnValue('blob:mock-backup');
      const revokeObjectUrlSpy = vi.fn();
      const originalCreateObjectUrl = URL.createObjectURL;
      const originalRevokeObjectUrl = URL.revokeObjectURL;
      URL.createObjectURL = createObjectUrlSpy;
      URL.revokeObjectURL = revokeObjectUrlSpy;
      const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      const { unmount } = render(<DataManagement {...baseProps} />);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      });
      expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
      expect(anchorClickSpy).toHaveBeenCalledTimes(1);
      expect(await screen.findByText(/Exported backup/i)).toBeInTheDocument();
      unmount();

      URL.createObjectURL = originalCreateObjectUrl;
      URL.revokeObjectURL = originalRevokeObjectUrl;

      // 2) Native Android export success
      vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
      const writeFileMock = vi.fn().mockResolvedValue({ uri: 'file:///cache/liftlog-backup-test.json' });
      const shareSuccessMock = vi.fn().mockResolvedValue({ activityType: 'com.google.android.apps.docs' });

      const nativeView = render(
        <DataManagement
          {...baseProps}
          nativeExporter={{ writeFile: writeFileMock, share: shareSuccessMock }}
        />,
      );
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      });
      expect(writeFileMock).toHaveBeenCalledWith(expect.objectContaining({
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      }));
      expect(shareSuccessMock).toHaveBeenCalledWith(expect.objectContaining({
        files: ['file:///cache/liftlog-backup-test.json'],
      }));
      expect(await screen.findByText(/Prepared & opened share sheet/i)).toBeInTheDocument();
      nativeView.unmount();

      // 3) Native Android user cancels share chooser -> neutral status, NO false "Exported" success and NO error alert
      const shareCancelMock = vi.fn().mockRejectedValue(new Error('Share canceled'));
      const cancelView = render(
        <DataManagement
          {...baseProps}
          nativeExporter={{ writeFile: writeFileMock, share: shareCancelMock }}
        />,
      );
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      });
      expect(await screen.findByText(/Share canceled/i)).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.queryByText(/Prepared & opened share sheet/i)).not.toBeInTheDocument();
      cancelView.unmount();

      // 4) Native write/IO error -> error alert surfaced
      const failWriteMock = vi.fn().mockRejectedValue(new Error('Disk full'));
      render(
        <DataManagement
          {...baseProps}
          nativeExporter={{ writeFile: failWriteMock, share: shareSuccessMock }}
        />,
      );
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
      });
      expect(await screen.findByRole('alert')).toHaveTextContent(/Could not create or share backup file/i);
    });
  });

  describe('Fix 3, Fix 6, Fix 7 & Fix 8 — Safe Area CSS, Manifest Permissions, Version Sync & Unused Resources', () => {
    it('applies env(safe-area-inset-*) to topbar, active-topbar, bottom-nav, modal-backdrop, and undo-toast with viewport-fit=cover', () => {
      const indexHtml = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf-8');
      const css = fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'styles.css'), 'utf-8');

      expect(indexHtml).toContain('viewport-fit=cover');
      expect(css).toMatch(/\.topbar\s*\{[^}]*env\(safe-area-inset-top/s);
      expect(css).toMatch(/\.active-topbar\s*\{[^}]*env\(safe-area-inset-top/s);
      expect(css).toMatch(/\.bottom-nav\s*\{[^}]*env\(safe-area-inset-bottom/s);
      expect(css).toMatch(/\.modal-backdrop\s*\{[^}]*env\(safe-area-inset-top/s);
      expect(css).toMatch(/\.undo-toast\s*\{[^}]*env\(safe-area-inset-bottom/s);
    });

    it('declares VIBRATE permission in AndroidManifest.xml and removes leftover unused default Bugdroid resources', () => {
      const manifest = fs.readFileSync(
        path.join(PROJECT_ROOT, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'),
        'utf-8',
      );
      expect(manifest).toContain('<uses-permission android:name="android.permission.INTERNET" />');
      expect(manifest).toContain('<uses-permission android:name="android.permission.VIBRATE" />');
      expect(manifest).not.toContain('CAMERA');

      expect(
        fs.existsSync(path.join(PROJECT_ROOT, 'android', 'app', 'src', 'main', 'res', 'drawable-v24', 'ic_launcher_foreground.xml')),
      ).toBe(false);
      expect(
        fs.existsSync(path.join(PROJECT_ROOT, 'android', 'app', 'src', 'main', 'res', 'drawable', 'ic_launcher_background.xml')),
      ).toBe(false);
      expect(
        fs.existsSync(path.join(PROJECT_ROOT, 'android', 'app', 'src', 'main', 'res', 'mipmap-xxxhdpi', 'ic_launcher_foreground.png')),
      ).toBe(true);
    });

    it('aligns package.json, package-lock.json, and Android build.gradle versions and includes Filesystem + Share plugins', () => {
      const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf-8')) as {
        version: string;
        dependencies: Record<string, string>;
      };
      const lock = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package-lock.json'), 'utf-8')) as {
        version: string;
        packages?: { ''?: { version?: string } };
      };
      const gradle = fs.readFileSync(path.join(PROJECT_ROOT, 'android', 'app', 'build.gradle'), 'utf-8');

      expect(pkg.version).toBe('11.1.0');
      expect(lock.version).toBe(pkg.version);
      expect(lock.packages?.['']?.version).toBe(pkg.version);
      expect(gradle).toContain(`versionName "${pkg.version}"`);
      expect(pkg.dependencies['@capacitor/filesystem']).toBeDefined();
      expect(pkg.dependencies['@capacitor/share']).toBeDefined();
    });
  });

  describe('Fix 4 — Android Hardware Back Navigation Across Tab Forms, Pickers & Confirm Dialogs', () => {
    it('prioritizes close-tab-overlay before go-home in resolveAndroidBackDecision', () => {
      const base = {
        hasEditingSession: false,
        hasDuplicateTarget: false,
        hasSummarySession: false,
        hasPendingStart: false,
        hasDeleteTarget: false,
        hasFormOpen: false,
        isActiveWorkoutOpen: false,
        hasTabOverlayOpen: true,
        activeTab: 'Routines',
      };
      expect(resolveAndroidBackDecision(base)).toBe('close-tab-overlay');
      expect(resolveAndroidBackDecision({ ...base, hasTabOverlayOpen: false })).toBe('go-home');
    });

    it('closes Routine picker without losing draft, then closes RoutineForm/ExerciseForm, then goes Home, then exits', async () => {
      vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
      splashHideMock.mockClear();
      appExitMock.mockClear();
      appAddListenerMock.mockReset();

      let backListener: (() => void) | null = null;
      appAddListenerMock.mockImplementation((eventName: string, cb: () => void) => {
        if (eventName === 'backButton') {
          backListener = cb;
        }
        return Promise.resolve({ remove: vi.fn().mockResolvedValue(undefined) });
      });

      expect(isNativeApp()).toBe(true);
      render(<App />);

      await waitFor(() => expect(screen.getByRole('navigation', { name: /Main navigation/i })).toBeInTheDocument());
      await waitFor(() => expect(backListener).not.toBeNull());
      expect(splashHideMock).toHaveBeenCalled();

      // Open Routines tab -> New routine -> enter unsaved draft -> open Add exercise picker
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Routines$/i }));
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /New routine/i }));
      });

      const routineNameInput = screen.getByPlaceholderText(/Upper Strength A/i) as HTMLInputElement;
      await act(async () => {
        fireEvent.change(routineNameInput, { target: { value: 'Unsaved Push Draft' } });
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Browse exercise library/i }));
      });

      expect(screen.getByText(/Add exercises to routine/i)).toBeInTheDocument();

      // 1st Back press: closes ONLY picker modal; preserves RoutineForm & unsaved draft name
      await act(async () => {
        backListener?.();
      });
      expect(screen.queryByText(/Add exercises to routine/i)).not.toBeInTheDocument();
      expect((screen.getByPlaceholderText(/Upper Strength A/i) as HTMLInputElement).value).toBe('Unsaved Push Draft');

      // 2nd Back press: closes RoutineForm, stays on Routines tab
      await act(async () => {
        backListener?.();
      });
      expect(screen.queryByPlaceholderText(/Upper Strength A/i)).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /^Routines$/i })).toBeInTheDocument();

      // 3rd Back press: navigates from Routines to Home
      await act(async () => {
        backListener?.();
      });
      expect(screen.getByRole('heading', { name: /Start a workout/i })).toBeInTheDocument();

      // Switch to Exercises -> Create exercise -> Back closes ExerciseForm cleanly without leaving Exercises tab
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Exercises$/i }));
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Create exercise/i }));
      });
      expect(screen.getByRole('heading', { name: /Create custom exercise/i })).toBeInTheDocument();

      await act(async () => {
        backListener?.();
      });
      expect(screen.queryByRole('heading', { name: /Create custom exercise/i })).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /Exercise library/i })).toBeInTheDocument();

      // Back from Exercises returns to Home; Back from Home exits app
      await act(async () => {
        backListener?.();
      });
      expect(screen.getByRole('heading', { name: /Start a workout/i })).toBeInTheDocument();
      expect(appExitMock).not.toHaveBeenCalled();

      await act(async () => {
        backListener?.();
      });
      expect(appExitMock).toHaveBeenCalledTimes(1);
    });
  });
});
