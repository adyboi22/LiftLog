import { isRecord, saveJson } from './storageHelpers';

export const REST_TIMER_KEY = 'liftlog_rest_timer';
export const PRESET_REST_SECONDS = [60, 90, 120] as const;
export const MIN_REST_SECONDS = 5;
export const MAX_REST_SECONDS = 3600;

export type RestTimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export interface RestTimerState {
  status: RestTimerStatus;
  durationSeconds: number;
  remainingMs: number;
  endTimeMs: number | null;
  autoStart: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
}

export function isVibrationSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function isAudioSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  return Boolean(win.AudioContext || win.webkitAudioContext);
}

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (!isAudioSupported()) return null;
  try {
    if (!sharedAudioContext) {
      const win = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const Ctor = win.AudioContext ?? win.webkitAudioContext;
      if (!Ctor) return null;
      sharedAudioContext = new Ctor();
    }
    return sharedAudioContext;
  } catch {
    return null;
  }
}

/** Call inside a user click/tap handler so mobile browsers permit later timer chimes. */
export function unlockAudioContext(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignore autoplay blocks.
    });
  }
}

export function playTimerChime(): boolean {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + index * 0.18);

      gain.gain.setValueAtTime(0.001, now + index * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.18, now + index * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.18 + 0.24);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + index * 0.18);
      osc.stop(now + index * 0.18 + 0.26);
    });
    return true;
  } catch {
    return false;
  }
}

export function triggerTimerAlert(soundEnabled: boolean, vibrationEnabled: boolean): void {
  if (soundEnabled) {
    playTimerChime();
  }
  if (vibrationEnabled && isVibrationSupported()) {
    try {
      navigator.vibrate([180, 80, 180]);
    } catch {
      // Ignore device-level vibration restrictions.
    }
  }
}

export function clampDurationSeconds(seconds: number): number {
  if (!Number.isFinite(seconds)) return 90;
  return Math.max(MIN_REST_SECONDS, Math.min(MAX_REST_SECONDS, Math.round(seconds)));
}

export function createInitialTimerState(durationSeconds = 90): RestTimerState {
  const clamped = clampDurationSeconds(durationSeconds);
  return {
    status: 'idle',
    durationSeconds: clamped,
    remainingMs: clamped * 1000,
    endTimeMs: null,
    autoStart: true,
    soundEnabled: isAudioSupported(),
    vibrationEnabled: isVibrationSupported(),
  };
}

export interface TimerRecoveryResult {
  state: RestTimerState;
  /** Original end timestamp if the timer was running and expired while closed. */
  expiredAtIso: string | null;
}

export function recoverTimerStateWithExpiry(parsed: unknown, nowMs = Date.now()): TimerRecoveryResult {
  const fallback = createInitialTimerState();
  if (!isRecord(parsed)) return { state: fallback, expiredAtIso: null };

  const durationSeconds = typeof parsed.durationSeconds === 'number'
    ? clampDurationSeconds(parsed.durationSeconds)
    : fallback.durationSeconds;

  const validStatus: RestTimerStatus =
    parsed.status === 'idle' || parsed.status === 'running' || parsed.status === 'paused' || parsed.status === 'completed'
      ? parsed.status
      : 'idle';

  const endTimeMs = typeof parsed.endTimeMs === 'number' && Number.isFinite(parsed.endTimeMs)
    ? parsed.endTimeMs
    : null;

  const remainingMs = typeof parsed.remainingMs === 'number' && Number.isFinite(parsed.remainingMs)
    ? Math.max(0, Math.min(MAX_REST_SECONDS * 1000, parsed.remainingMs))
    : durationSeconds * 1000;

  let resolvedStatus = validStatus;
  let resolvedRemaining = remainingMs;
  let resolvedEnd = endTimeMs;
  let expiredAtIso: string | null = null;

  if (validStatus === 'running') {
    if (endTimeMs === null) {
      resolvedStatus = 'idle';
      resolvedRemaining = durationSeconds * 1000;
    } else {
      const left = endTimeMs - nowMs;
      if (left <= 0) {
        resolvedStatus = 'completed';
        resolvedRemaining = 0;
        resolvedEnd = null;
        expiredAtIso = new Date(endTimeMs).toISOString();
      } else {
        resolvedRemaining = left;
      }
    }
  }

  return {
    state: {
      status: resolvedStatus,
      durationSeconds,
      remainingMs: resolvedRemaining,
      endTimeMs: resolvedEnd,
      autoStart: typeof parsed.autoStart === 'boolean' ? parsed.autoStart : true,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : fallback.soundEnabled,
      vibrationEnabled: isVibrationSupported()
        ? (typeof parsed.vibrationEnabled === 'boolean' ? parsed.vibrationEnabled : true)
        : false,
    },
    expiredAtIso,
  };
}

export function sanitizeTimerState(parsed: unknown, nowMs = Date.now()): RestTimerState {
  return recoverTimerStateWithExpiry(parsed, nowMs).state;
}

export function loadTimerState(): RestTimerState {
  const fallback = createInitialTimerState();
  let raw: string | null;
  try {
    raw = localStorage.getItem(REST_TIMER_KEY);
  } catch {
    return fallback;
  }
  if (!raw) return fallback;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fallback;
  }
  return sanitizeTimerState(parsed);
}

export function saveTimerState(state: RestTimerState): void {
  saveJson(REST_TIMER_KEY, state);
}

/** Always computes remaining time from wall-clock timestamps when running. */
export function computeRemainingMs(state: RestTimerState, nowMs = Date.now()): number {
  if (state.status === 'running' && state.endTimeMs !== null) {
    return Math.max(0, state.endTimeMs - nowMs);
  }
  return Math.max(0, state.remainingMs);
}

export function startRestTimer(
  state: RestTimerState,
  overrideSeconds?: number,
  nowMs = Date.now(),
): RestTimerState {
  const durationSeconds = overrideSeconds !== undefined
    ? clampDurationSeconds(overrideSeconds)
    : state.durationSeconds;
  const remainingMs = durationSeconds * 1000;
  return {
    ...state,
    status: 'running',
    durationSeconds,
    remainingMs,
    endTimeMs: nowMs + remainingMs,
  };
}

export function pauseRestTimer(state: RestTimerState, nowMs = Date.now()): RestTimerState {
  if (state.status !== 'running') return state;
  const remainingMs = computeRemainingMs(state, nowMs);
  if (remainingMs <= 0) {
    return { ...state, status: 'completed', remainingMs: 0, endTimeMs: null };
  }
  return {
    ...state,
    status: 'paused',
    remainingMs,
    endTimeMs: null,
  };
}

export function resumeRestTimer(state: RestTimerState, nowMs = Date.now()): RestTimerState {
  if (state.status !== 'paused') return state;
  const remainingMs = Math.max(0, state.remainingMs);
  if (remainingMs <= 0) {
    return { ...state, status: 'completed', remainingMs: 0, endTimeMs: null };
  }
  return {
    ...state,
    status: 'running',
    endTimeMs: nowMs + remainingMs,
  };
}

export function skipRestTimer(state: RestTimerState): RestTimerState {
  return {
    ...state,
    status: 'idle',
    remainingMs: state.durationSeconds * 1000,
    endTimeMs: null,
  };
}

export function resetRestTimer(state: RestTimerState): RestTimerState {
  return {
    ...state,
    status: 'idle',
    remainingMs: state.durationSeconds * 1000,
    endTimeMs: null,
  };
}

export function setRestDuration(
  state: RestTimerState,
  seconds: number,
  startImmediately = false,
  nowMs = Date.now(),
): RestTimerState {
  const durationSeconds = clampDurationSeconds(seconds);
  if (startImmediately) {
    return startRestTimer({ ...state, durationSeconds }, durationSeconds, nowMs);
  }
  return {
    ...state,
    status: 'idle',
    durationSeconds,
    remainingMs: durationSeconds * 1000,
    endTimeMs: null,
  };
}

export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.ceil(Math.max(0, remainingMs) / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
