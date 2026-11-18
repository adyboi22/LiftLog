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
}
