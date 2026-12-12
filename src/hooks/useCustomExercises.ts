import { useCallback, useEffect, useState } from 'react';
import type { CustomExercise, ExerciseFormData } from '../types/exercise';
import { createExerciseId, loadCustomExercises, saveCustomExercises } from '../utils/exerciseStorage';

/** Owns the list of user-created exercises and keeps it saved in localStorage. */
export function useCustomExercises() {
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>(() => loadCustomExercises());

  useEffect(() => {
    saveCustomExercises(customExercises);
  }, [customExercises]);

  const addExercise = useCallback((data: ExerciseFormData): CustomExercise => {
    const now = new Date().toISOString();
    const created: CustomExercise = {
      ...data,
      id: createExerciseId(),
      isCustom: true,
      createdAt: now,
      updatedAt: now,
    };
    setCustomExercises((current) => [...current, created]);
    return created;
  }, []);

  const updateExercise = useCallback((id: string, data: ExerciseFormData) => {
    setCustomExercises((current) => current.map((exercise) => (
      exercise.id === id
        ? { ...exercise, ...data, updatedAt: new Date().toISOString() }
        : exercise
    )));
  }, []);

  const deleteExercise = useCallback((id: string) => {
    setCustomExercises((current) => current.filter((exercise) => exercise.id !== id));
  }, []);

  return { customExercises, addExercise, updateExercise, deleteExercise };
}
