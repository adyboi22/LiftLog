import { useEffect, useState } from 'react';
import {
  type WakeLockSessionHandle,
  type WakeLockStatus,
  acquireScreenWakeLock,
} from '../utils/wakeLock';

export function useWakeLock(enabled: boolean): { status: WakeLockStatus } {
  const [status, setStatus] = useState<WakeLockStatus>('idle');

  useEffect(() => {
    if (!enabled) {
      setStatus('idle');
      return;
    }

    let cancelled = false;
    let activeHandle: WakeLockSessionHandle | null = null;
    let requesting = false;

    const releaseCurrent = async () => {
      const handle = activeHandle;
      activeHandle = null;
      if (handle) {
        await handle.release();
      }
    };

    const requestLock = async () => {
      if (cancelled || requesting) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      requesting = true;
      try {
        await releaseCurrent();
        const next = await acquireScreenWakeLock(() => {
          if (!cancelled) {
            activeHandle = null;
            setStatus((cur) => (cur === 'active' ? 'idle' : cur));
          }
        });
        if (cancelled) {
          await next.release();
          return;
        }
        activeHandle = next;
        setStatus(next.status);
      } finally {
        requesting = false;
      }
    };

    void requestLock();

    const onVisibilityChange = () => {
      if (cancelled) return;
      if (document.visibilityState === 'visible') {
        if (!activeHandle) {
          void requestLock();
        }
      } else {
        void releaseCurrent();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      cancelled = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      void releaseCurrent();
      setStatus('idle');
    };
  }, [enabled]);

  return { status };
}
