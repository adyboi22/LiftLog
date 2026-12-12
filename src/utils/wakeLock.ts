import { KeepAwake, type KeepAwakePlugin } from '@capacitor-community/keep-awake';
import { isNativeApp } from './platform';

export type WakeLockStatus = 'idle' | 'active' | 'unsupported' | 'denied';

export interface WakeLockSessionHandle {
  status: WakeLockStatus;
  release: () => Promise<void>;
}

/**
 * Acquires screen wake lock using `@capacitor-community/keep-awake` on native
 * Android/iOS builds or the Web Wake Lock API (`navigator.wakeLock`) on web.
 * Fails gracefully when unsupported or denied so workout logging never blocks.
 */
export async function acquireScreenWakeLock(
  onSystemRelease?: () => void,
  nativePlugin: Pick<KeepAwakePlugin, 'isSupported' | 'keepAwake' | 'allowSleep'> = KeepAwake,
): Promise<WakeLockSessionHandle> {
  if (isNativeApp()) {
    try {
      const support = await nativePlugin.isSupported();
      if (!support.isSupported) {
        return { status: 'unsupported', release: async () => {} };
      }
      await nativePlugin.keepAwake();
      return {
        status: 'active',
        release: async () => {
          try {
            await nativePlugin.allowSleep();
          } catch {
            // Safe no-op on teardown
          }
        },
      };
    } catch {
      return { status: 'denied', release: async () => {} };
    }
  }

  if (typeof navigator === 'undefined' || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') {
    return { status: 'unsupported', release: async () => {} };
  }

  try {
    const sentinel = await navigator.wakeLock.request('screen');
    let released = false;
    const handleReleaseEvent = () => {
      released = true;
      onSystemRelease?.();
    };
    sentinel.addEventListener?.('release', handleReleaseEvent);

    return {
      status: 'active',
      release: async () => {
        if (released) return;
        released = true;
        sentinel.removeEventListener?.('release', handleReleaseEvent);
        try {
          await sentinel.release();
        } catch {
          // Sentinel may already have been released by browser visibility change
        }
      },
    };
  } catch (err) {
    const errName = err instanceof Error ? err.name : '';
    if (errName === 'NotSupportedError') {
      return { status: 'unsupported', release: async () => {} };
    }
    return { status: 'denied', release: async () => {} };
  }
}
