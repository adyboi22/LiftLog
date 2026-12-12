import type { ReactNode } from 'react';
import { CheckCircle2, Download, RefreshCw, Smartphone, Sun, Wifi, WifiOff } from 'lucide-react';
import type { PwaState } from '../../hooks/usePwaStatus';
import type { WakeLockStatus } from '../../utils/wakeLock';

interface AppInstallCardProps {
  pwa: PwaState;
  keepScreenAwake: boolean;
  wakeLockStatus: WakeLockStatus;
  hasActiveWorkout?: boolean;
  onToggleKeepAwake: (next: boolean) => void;
}

export default function AppInstallCard({
  pwa,
  keepScreenAwake,
  wakeLockStatus,
  hasActiveWorkout = false,
  onToggleKeepAwake,
}: AppInstallCardProps) {
  let environmentDescription: string;
  let environmentBadge: ReactNode;
  let environmentPillClass = 'pill';

  if (pwa.isNative) {
    environmentDescription =
      'Running inside the Android native Capacitor shell. All assets and local workout storage live on device.';
    environmentBadge = <><Smartphone size={12} /> Android App</>;
    environmentPillClass = 'pill green-pill';
  } else if (!pwa.isOnline) {
    environmentDescription = pwa.offlineReady
      ? 'Offline mode active. Your cached app shell and local IndexedDB workouts remain fully functional.'
      : 'Offline mode active. Your local IndexedDB workouts remain available while disconnected.';
    environmentBadge = <><WifiOff size={12} /> Offline ready</>;
  } else if (pwa.offlineReady) {
    environmentDescription =
      'Online & app shell cached. LiftLog continues working identically offline with local IndexedDB storage.';
    environmentBadge = <><Wifi size={12} /> Cached &amp; ready</>;
    environmentPillClass = 'pill green-pill';
  } else if (pwa.isCaching) {
    environmentDescription =
      'Online. Caching app shell assets for offline launches — local IndexedDB workouts are active.';
    environmentBadge = <><Wifi size={12} /> Caching shell…</>;
  } else if (pwa.swRegistered) {
    environmentDescription =
      'Online with service worker active. Your local IndexedDB workout records work with or without an internet connection.';
    environmentBadge = <><Wifi size={12} /> Online · SW active</>;
    environmentPillClass = 'pill green-pill';
  } else if (!pwa.swSupported) {
    environmentDescription =
      'Online only. Offline shell caching is unavailable in this browser context, while local IndexedDB still stores your data.';
    environmentBadge = <><Wifi size={12} /> Online only</>;
  } else {
    environmentDescription =
      'Online. Preparing offline cache while local IndexedDB workout storage stays ready.';
    environmentBadge = <><Wifi size={12} /> Online</>;
    environmentPillClass = 'pill green-pill';
  }

  return (
    <div className="pwa-settings-stack">
      <div className="setting-row">
        <div>
          <strong>App environment &amp; offline status</strong>
          <p>{environmentDescription}</p>
        </div>
        <span className={environmentPillClass}>{environmentBadge}</span>
      </div>

      {!pwa.isNative && (
        <div className="setting-row">
          <div>
            <strong>Install LiftLog</strong>
            {pwa.isStandalone ? (
              <p>Running in standalone app mode on this device.</p>
            ) : pwa.canPromptInstall ? (
              <p>Install LiftLog to your home screen for full-screen launch and offline access.</p>
            ) : pwa.installOutcome === 'dismissed' ? (
              <p>Install prompt was dismissed. You can install anytime from your browser menu.</p>
            ) : pwa.isAppleTouch ? (
              <p>To install on iOS Safari: tap Share, then select &ldquo;Add to Home Screen&rdquo;.</p>
            ) : (
              <p>If automatic prompt is unavailable, open your browser menu and select &ldquo;Install app&rdquo; or &ldquo;Add to Home screen&rdquo;.</p>
            )}
          </div>
          {pwa.isStandalone ? (
            <span className="pill green-pill"><CheckCircle2 size={12} /> Installed</span>
          ) : pwa.canPromptInstall ? (
            <button
              type="button"
              className="primary-button install-app-btn"
              onClick={() => void pwa.promptInstall()}
            >
              <Download size={14} /> Install
            </button>
          ) : (
            <span className="pill">Browser menu</span>
          )}
        </div>
      )}

      {!pwa.isNative && pwa.updateAvailable && (
        <div className="setting-row pwa-update-row">
          <div>
            <strong>App update ready</strong>
            <p>
              {hasActiveWorkout
                ? 'A newer version is ready, paused while your workout is in progress. Finish or discard your active workout before updating.'
                : 'A newer version of LiftLog has been cached. Local workouts are preserved when updating.'}
            </p>
            {pwa.updateCheckNotice && <p className="muted">{pwa.updateCheckNotice}</p>}
          </div>
          <button
            type="button"
            className="primary-button install-app-btn"
            disabled={hasActiveWorkout}
            onClick={() => pwa.applyUpdate()}
          >
            <RefreshCw size={14} /> {hasActiveWorkout ? 'Finish workout first' : 'Update now'}
          </button>
        </div>
      )}

      {!pwa.isNative && !pwa.updateAvailable && (
        <div className="setting-row pwa-update-row">
          <div>
            <strong>App updates</strong>
            <p>
              {pwa.updateCheckNotice
                ?? 'Updates download quietly in the background and never reload while a workout is active.'}
            </p>
          </div>
          <button
            type="button"
            className="secondary-button install-app-btn"
            disabled={pwa.checkingForUpdate || !pwa.swSupported || !pwa.swRegistered}
            onClick={() => void pwa.checkForUpdates()}
          >
            <RefreshCw size={14} /> {pwa.checkingForUpdate ? 'Checking…' : 'Check for updates'}
          </button>
        </div>
      )}

      <div className="setting-row">
        <div>
          <strong>Keep screen awake during workout</strong>
          <p>
            Prevents your screen from sleeping during active set and rest logging when supported
            {wakeLockStatus === 'unsupported' ? ' (not supported on this browser — set logging unaffected)' : ''}.
          </p>
        </div>
        <label className="wake-toggle-label">
          <input
            type="checkbox"
            checked={keepScreenAwake}
            onChange={(e) => onToggleKeepAwake(e.target.checked)}
          />
          <Sun size={14} />
          <span>{keepScreenAwake ? 'On' : 'Off'}</span>
        </label>
      </div>
    </div>
  );
}
