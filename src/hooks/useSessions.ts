import { useCallback, useEffect, useState } from 'react';
import type { ActiveWorkoutSession, WorkoutSession } from '../types/session';
import {
  clearActiveWorkout,
  loadActiveWorkout,
  loadSessions,
  saveActiveWorkout,
  saveSessions,
} from '../utils/sessionStorage';

export function useSessions() {
  const [sessions, setSessions] = useState<WorkoutSession[]>(() => loadSessions());
  const [activeWorkout, setActiveWorkout] = useState<ActiveWorkoutSession | null>(() => loadActiveWorkout());

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveActiveWorkout(activeWorkout);
  }, [activeWorkout]);

  const addCompletedSession = useCallback((session: WorkoutSession) => {
    setSessions((current) => [session, ...current.filter((item) => item.id !== session.id)]);
  }, []);

  const discardActiveWorkout = useCallback(() => {
    clearActiveWorkout();
    setActiveWorkout(null);
  }, []);

  return {
    sessions,
    activeWorkout,
    setActiveWorkout,
    addCompletedSession,
    discardActiveWorkout,
  };
}
