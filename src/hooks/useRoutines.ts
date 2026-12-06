import { useCallback, useEffect, useState } from 'react';
import type { Routine, RoutineFormData } from '../types/routine';
import {
  createRoutineId,
  duplicateRoutineData,
  loadRoutines,
  saveRoutines,
} from '../utils/routineStorage';

export function useRoutines() {
  const [routines, setRoutines] = useState<Routine[]>(() => loadRoutines());

  useEffect(() => {
    saveRoutines(routines);
  }, [routines]);

  const addRoutine = useCallback((data: RoutineFormData): Routine => {
    const now = new Date().toISOString();
    const created: Routine = {
      ...data,
      id: createRoutineId(),
      createdAt: now,
      updatedAt: now,
    };
    setRoutines((current) => [...current, created]);
    return created;
  }, []);

  const updateRoutine = useCallback((id: string, data: RoutineFormData) => {
    setRoutines((current) =>
      current.map((routine) =>
        routine.id === id
          ? { ...routine, ...data, updatedAt: new Date().toISOString() }
          : routine,
      ),
    );
  }, []);

  const deleteRoutine = useCallback((id: string) => {
    setRoutines((current) => current.filter((routine) => routine.id !== id));
  }, []);

  const duplicateRoutine = useCallback((id: string): Routine | null => {
    let duplicated: Routine | null = null;
    setRoutines((current) => {
      const source = current.find((routine) => routine.id === id);
      if (!source) return current;
      duplicated = duplicateRoutineData(source, current);
      return [...current, duplicated];
    });
    return duplicated;
  }, []);

  return {
    routines,
    addRoutine,
    updateRoutine,
    deleteRoutine,
    duplicateRoutine,
  };
}
