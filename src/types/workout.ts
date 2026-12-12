export type WorkoutType = 'Push' | 'Pull' | 'Legs' | 'Custom';
export type WorkoutStatus = 'planned' | 'completed';

export interface Workout {
  id: string;
  date: string;
  type: WorkoutType;
  customName: string | null;
  status: WorkoutStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
  /** V4: Links a diary entry to a detailed completed session in `liftlog_sessions`. */
  sessionId?: string;
  /** V4: Source routine ID if started from a custom routine. */
  routineId?: string | null;
  /** V4: Total workout duration in seconds. */
  durationSeconds?: number;
  /** V4: Number of completed (non-skipped) exercises in the session. */
  exerciseCount?: number;
  /** V4: Number of completed sets in the session. */
  completedSetCount?: number;
}
