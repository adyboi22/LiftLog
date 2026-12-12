import { useState } from 'react';
import {
  Bell,
  BellOff,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Timer,
  Vibrate,
} from 'lucide-react';
import {
  MAX_REST_SECONDS,
  MIN_REST_SECONDS,
  PRESET_REST_SECONDS,
  type RestTimerState,
  formatCountdown,
  isAudioSupported,
  isVibrationSupported,
} from '../../utils/restTimer';

interface RestTimerProps {
  timer: RestTimerState;
  remainingMs: number;
  onStart: (seconds?: number) => void;
  onPause: () => void;
  onResume: () => void;
  onSkip: () => void;
  onReset: () => void;
  onSelectDuration: (seconds: number, autoRun?: boolean) => void;
  onUpdatePrefs: (changes: Partial<Pick<RestTimerState, 'autoStart' | 'soundEnabled' | 'vibrationEnabled'>>) => void;
}

export default function RestTimer({
  timer,
  remainingMs,
  onStart,
  onPause,
  onResume,
  onSkip,
  onReset,
  onSelectDuration,
  onUpdatePrefs,
}: RestTimerProps) {
  const [expanded, setExpanded] = useState(false);
  const [customInput, setCustomInput] = useState(String(timer.durationSeconds));

  const totalMs = Math.max(1000, timer.durationSeconds * 1000);
  const progress = timer.status === 'idle'
    ? 1
    : Math.max(0, Math.min(1, remainingMs / totalMs));

  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const vibrationAvailable = isVibrationSupported();
  const audioAvailable = isAudioSupported();

  function applyCustomDuration(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = Number(customInput);
    if (!Number.isFinite(parsed) || parsed < MIN_REST_SECONDS || parsed > MAX_REST_SECONDS) return;
    onSelectDuration(Math.round(parsed), true);
  }

  const statusText = timer.status === 'running'
    ? 'Resting'
    : timer.status === 'paused'
      ? 'Paused'
      : timer.status === 'completed'
        ? 'Rest complete!'
        : 'Rest timer ready';

  return (
    <section className={`rest-timer-card status-${timer.status}`} aria-label="Rest timer">
      <div className="rest-timer-main">
        <div className="rest-ring-wrap" aria-hidden="true">
          <svg className="rest-ring" viewBox="0 0 56 56">
            <circle className="rest-ring-bg" cx="28" cy="28" r={radius} />
            <circle
              className="rest-ring-fill"
              cx="28"
              cy="28"
              r={radius}
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <Timer size={16} className="rest-ring-icon" />
        </div>

        <div className="rest-timer-readout">
          <span className="rest-status-label">{statusText}</span>
          <strong className="rest-digits" aria-live="polite">
            {formatCountdown(remainingMs)}
          </strong>
        </div>

        <div className="rest-timer-controls">
          {timer.status === 'running' ? (
            <button type="button" className="timer-btn timer-btn-primary" onClick={onPause} aria-label="Pause timer">
              <Pause size={16} /> Pause
            </button>
          ) : timer.status === 'paused' ? (
            <button type="button" className="timer-btn timer-btn-primary" onClick={onResume} aria-label="Resume timer">
              <Play size={16} /> Resume
            </button>
          ) : (
            <button type="button" className="timer-btn timer-btn-primary" onClick={() => onStart()} aria-label="Start timer">
              <Play size={16} /> Start
            </button>
          )}

          {(timer.status === 'running' || timer.status === 'paused') && (
            <button type="button" className="timer-btn" onClick={onSkip} aria-label="Skip rest">
              <SkipForward size={15} /> Skip
            </button>
          )}

          <button
            type="button"
            className="timer-icon-btn"
            onClick={onReset}
            aria-label="Reset timer"
            title="Reset timer"
          >
            <RotateCcw size={15} />
          </button>

          <button
            type="button"
            className="timer-icon-btn"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Hide timer options' : 'Show timer options'}
            title="Timer settings"
          >
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </div>

      <div className="rest-presets" role="group" aria-label="Rest duration presets">
        {PRESET_REST_SECONDS.map((sec) => (
          <button
            key={sec}
            type="button"
            className={`rest-preset-chip ${timer.durationSeconds === sec ? 'active' : ''}`}
            onClick={() => {
              setCustomInput(String(sec));
              onSelectDuration(sec, timer.status === 'running');
            }}
          >
            {sec}s
          </button>
        ))}
        <span className="rest-preset-hint">
          {timer.autoStart ? 'Auto-starts on set' : 'Manual start'}
        </span>
      </div>

      {expanded && (
        <div className="rest-timer-drawer">
          <form className="rest-custom-form" onSubmit={applyCustomDuration}>
            <label className="rest-custom-label" htmlFor="custom-rest-seconds">Custom (sec)</label>
            <input
              id="custom-rest-seconds"
              type="number"
              inputMode="numeric"
              min={MIN_REST_SECONDS}
              max={MAX_REST_SECONDS}
              value={customInput}
              onChange={(event) => setCustomInput(event.target.value)}
            />
            <button type="submit" className="secondary-button">Set &amp; start</button>
          </form>

          <div className="rest-toggles">
            <label className="rest-toggle">
              <input
                type="checkbox"
                checked={timer.autoStart}
                onChange={(event) => onUpdatePrefs({ autoStart: event.target.checked })}
              />
              <span>Auto-start timer when completing a set</span>
            </label>

            <label className={`rest-toggle ${!audioAvailable ? 'disabled' : ''}`}>
              <input
                type="checkbox"
                checked={timer.soundEnabled && audioAvailable}
                disabled={!audioAvailable}
                onChange={(event) => onUpdatePrefs({ soundEnabled: event.target.checked })}
              />
              <span>
                {timer.soundEnabled && audioAvailable ? <Bell size={13} /> : <BellOff size={13} />}
                {' '}Sound alert {audioAvailable ? '' : '(unsupported in this browser)'}
              </span>
            </label>

            <label className={`rest-toggle ${!vibrationAvailable ? 'disabled' : ''}`}>
              <input
                type="checkbox"
                checked={timer.vibrationEnabled && vibrationAvailable}
                disabled={!vibrationAvailable}
                onChange={(event) => onUpdatePrefs({ vibrationEnabled: event.target.checked })}
              />
              <span>
                <Vibrate size={13} /> Vibration alert {vibrationAvailable ? '' : '(not supported on this device)'}
              </span>
            </label>
          </div>
        </div>
      )}
    </section>
  );
}
