import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type RestTimerState,
  computeRemainingMs,
  loadTimerState,
  pauseRestTimer,
  resetRestTimer,
  resumeRestTimer,
  saveTimerState,
  setRestDuration,
  skipRestTimer,
  startRestTimer,
  triggerTimerAlert,
  unlockAudioContext,
} from '../utils/restTimer';

export function useRestTimer(onNaturalComplete?: (completedAtIso: string) => void) {
  const [timer, setTimer] = useState<RestTimerState>(() => loadTimerState());
  const [remainingMs, setRemainingMs] = useState<number>(() => computeRemainingMs(timer));
  const timerRef = useRef(timer);
  timerRef.current = timer;
  const onNaturalCompleteRef = useRef(onNaturalComplete);
  onNaturalCompleteRef.current = onNaturalComplete;

  useEffect(() => {
    saveTimerState(timer);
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
        setTimer((prev) => (prev.status === 'running'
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
  }, [timer.status, timer.endTimeMs]);

  const start = useCallback((seconds?: number) => {
    unlockAudioContext();
    setTimer((current) => startRestTimer(current, seconds));
  }, []);

  const triggerAutoStart = useCallback(() => {
    unlockAudioContext();
    setTimer((current) => (current.autoStart ? startRestTimer(current) : current));
  }, []);

  const pause = useCallback(() => {
    setTimer((current) => pauseRestTimer(current));
  }, []);

  const resume = useCallback(() => {
    unlockAudioContext();
    setTimer((current) => resumeRestTimer(current));
  }, []);

  const skip = useCallback(() => {
    setTimer((current) => skipRestTimer(current));
  }, []);

  const reset = useCallback(() => {
    setTimer((current) => resetRestTimer(current));
  }, []);

  const selectDuration = useCallback((seconds: number, autoRun = false) => {
    if (autoRun) unlockAudioContext();
    setTimer((current) => setRestDuration(current, seconds, autoRun));
  }, []);

  const updatePrefs = useCallback(
    (changes: Partial<Pick<RestTimerState, 'autoStart' | 'soundEnabled' | 'vibrationEnabled'>>) => {
      if (changes.soundEnabled) unlockAudioContext();
      setTimer((current) => ({ ...current, ...changes }));
    },
    [],
  );

  return {
    timer,
    remainingMs,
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
