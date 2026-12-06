import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type RestTimerState,
  computeRemainingMs,
  createInitialTimerState,
  pauseRestTimer,
  resetRestTimer,
  resumeRestTimer,
  setRestDuration,
  skipRestTimer,
  startRestTimer,
  triggerTimerAlert,
  unlockAudioContext,
} from '../utils/restTimer';

export function useRestTimer(options?: {
  onNaturalComplete?: (completedAtIso: string) => void;
  onPersist?: (state: RestTimerState) => void;
}) {
  const [timer, setTimer] = useState<RestTimerState>(() => createInitialTimerState());
  const [remainingMs, setRemainingMs] = useState<number>(() => computeRemainingMs(timer));
  const timerRef = useRef(timer);
  timerRef.current = timer;

  const onNaturalCompleteRef = useRef(options?.onNaturalComplete);
  onNaturalCompleteRef.current = options?.onNaturalComplete;
  const onPersistRef = useRef(options?.onPersist);
  onPersistRef.current = options?.onPersist;

  const updateAndPersist = useCallback((updater: (current: RestTimerState) => RestTimerState) => {
    setTimer((current) => {
      const next = updater(current);
      if (next !== current) {
        onPersistRef.current?.(next);
      }
      return next;
    });
  }, []);

  const hydrateTimer = useCallback((loaded: RestTimerState) => {
    setTimer(loaded);
    setRemainingMs(computeRemainingMs(loaded));
  }, []);

  useEffect(() => {
    setRemainingMs(computeRemainingMs(timer));
  }, [timer]);

  useEffect(() => {
    if (timer.status !== 'running') return;

    const tick = () => {
      const current = timerRef.current;
      if (current.status !== 'running') return;
      const left = computeRemainingMs(current);
      setRemainingMs(left);
      if (left <= 0) {
        const endIso = current.endTimeMs !== null
          ? new Date(current.endTimeMs).toISOString()
          : new Date().toISOString();
        triggerTimerAlert(current.soundEnabled, current.vibrationEnabled);
        updateAndPersist((prev) => (prev.status === 'running'
          ? { ...prev, status: 'completed', remainingMs: 0, endTimeMs: null }
          : prev));
        onNaturalCompleteRef.current?.(endIso);
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 200);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', tick);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', tick);
    };
  }, [timer.status, timer.endTimeMs, updateAndPersist]);

  const start = useCallback((seconds?: number) => {
    unlockAudioContext();
    updateAndPersist((current) => startRestTimer(current, seconds));
  }, [updateAndPersist]);

  const triggerAutoStart = useCallback(() => {
    unlockAudioContext();
    updateAndPersist((current) => (current.autoStart ? startRestTimer(current) : current));
  }, [updateAndPersist]);

  const pause = useCallback(() => {
    updateAndPersist((current) => pauseRestTimer(current));
  }, [updateAndPersist]);

  const resume = useCallback(() => {
    unlockAudioContext();
    updateAndPersist((current) => resumeRestTimer(current));
  }, [updateAndPersist]);

  const skip = useCallback(() => {
    updateAndPersist((current) => skipRestTimer(current));
  }, [updateAndPersist]);

  const reset = useCallback(() => {
    updateAndPersist((current) => resetRestTimer(current));
  }, [updateAndPersist]);

  const selectDuration = useCallback((seconds: number, autoRun = false) => {
    if (autoRun) unlockAudioContext();
    updateAndPersist((current) => setRestDuration(current, seconds, autoRun));
  }, [updateAndPersist]);

  const updatePrefs = useCallback(
    (changes: Partial<Pick<RestTimerState, 'autoStart' | 'soundEnabled' | 'vibrationEnabled'>>) => {
      if (changes.soundEnabled) unlockAudioContext();
      updateAndPersist((current) => ({ ...current, ...changes }));
    },
    [updateAndPersist],
  );

  return {
    timer,
    remainingMs,
    hydrateTimer,
    start,
    triggerAutoStart,
    pause,
    resume,
    skip,
    reset,
    selectDuration,
    updatePrefs,
  };
}
