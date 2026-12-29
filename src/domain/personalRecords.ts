import {
  Exercise,
  ExerciseSet,
  PersonalRecord,
  RecordType,
} from '../types/models';
import { calculateEstimated1RM, calculateSetVolumeKg } from './calculations';
import { generateId } from '../utils/id';

export interface PrCandidate {
  recordType: RecordType;
  value: number;
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  workoutId: string;
  setId: string;
  achievedAt: string;
}

/**
 * Extracts best PR candidates from a list of completed working sets for a single exercise.
 * Strictly ignores incomplete sets and warmup sets.
 */
export function evaluateExerciseSetRecords(
  exercise: Pick<Exercise, 'isBodyweight' | 'isTimeBased'>,
  sets: (ExerciseSet & { workoutId: string; workoutDate: string })[]
): PrCandidate[] {
  const bestByType = new Map<RecordType, PrCandidate>();

  const consider = (candidate: PrCandidate) => {
    const existing = bestByType.get(candidate.recordType);
    if (
      !existing ||
      candidate.value > existing.value ||
      (candidate.value === existing.value && candidate.achievedAt < existing.achievedAt)
    ) {
      bestByType.set(candidate.recordType, candidate);
    }
  };

  for (const s of sets) {
    if (!s.completed || s.isWarmup) continue;

    if (exercise.isTimeBased) {
      if ((s.durationSeconds ?? 0) > 0) {
        consider({
          recordType: 'max_duration',
          value: s.durationSeconds!,
          weightKg: s.weightKg,
          reps: s.reps,
          durationSeconds: s.durationSeconds,
          workoutId: s.workoutId,
          setId: s.id,
          achievedAt: s.workoutDate,
        });
      }
      if (!exercise.isBodyweight && (s.weightKg ?? 0) > 0) {
        consider({
          recordType: 'max_weight',
          value: s.weightKg!,
          weightKg: s.weightKg,
          reps: s.reps,
          durationSeconds: s.durationSeconds,
          workoutId: s.workoutId,
          setId: s.id,
          achievedAt: s.workoutDate,
        });
      }
      continue;
    }

    if (exercise.isBodyweight) {
      if ((s.reps ?? 0) > 0) {
        consider({
          recordType: 'max_reps',
          value: s.reps!,
          weightKg: null,
          reps: s.reps,
          durationSeconds: s.durationSeconds,
          workoutId: s.workoutId,
          setId: s.id,
          achievedAt: s.workoutDate,
        });
      }
      continue;
    }

    // Weighted exercise
    if ((s.weightKg ?? 0) > 0 && (s.reps ?? 0) > 0) {
      consider({
        recordType: 'max_weight',
        value: s.weightKg!,
        weightKg: s.weightKg,
        reps: s.reps,
        durationSeconds: s.durationSeconds,
        workoutId: s.workoutId,
        setId: s.id,
        achievedAt: s.workoutDate,
      });

      const e1rm = calculateEstimated1RM(s.weightKg, s.reps, false);
      if (e1rm !== null) {
        consider({
          recordType: 'best_e1rm',
          value: e1rm,
          weightKg: s.weightKg,
          reps: s.reps,
          durationSeconds: s.durationSeconds,
          workoutId: s.workoutId,
          setId: s.id,
          achievedAt: s.workoutDate,
        });
      }

      const vol = calculateSetVolumeKg(s, false);
      if (vol > 0) {
        consider({
          recordType: 'max_volume',
          value: vol,
          weightKg: s.weightKg,
          reps: s.reps,
          durationSeconds: s.durationSeconds,
          workoutId: s.workoutId,
          setId: s.id,
          achievedAt: s.workoutDate,
        });
      }
    }

    if ((s.reps ?? 0) > 0) {
      consider({
        recordType: 'max_reps',
        value: s.reps!,
        weightKg: s.weightKg,
        reps: s.reps,
        durationSeconds: s.durationSeconds,
        workoutId: s.workoutId,
        setId: s.id,
        achievedAt: s.workoutDate,
      });
    }
  }

  return Array.from(bestByType.values());
}

export function buildPersonalRecords(
  exercise: Pick<Exercise, 'id' | 'isBodyweight' | 'isTimeBased'>,
  sets: (ExerciseSet & { workoutId: string; workoutDate: string })[]
): PersonalRecord[] {
  return evaluateExerciseSetRecords(exercise, sets).map((c) => ({
    id: generateId('pr'),
    exerciseId: exercise.id,
    recordType: c.recordType,
    value: c.value,
    weightKg: c.weightKg,
    reps: c.reps,
    durationSeconds: c.durationSeconds,
    workoutId: c.workoutId,
    setId: c.setId,
    achievedAt: c.achievedAt,
  }));
}

export function getRecordTypeLabel(type: RecordType): string {
  switch (type) {
    case 'max_weight':
      return 'Max Weight';
    case 'best_e1rm':
      return 'Est. 1RM';
    case 'max_reps':
      return 'Max Reps';
    case 'max_volume':
      return 'Set Volume';
    case 'max_duration':
      return 'Max Duration';
  }
}

export function isEstimatedRecord(type: RecordType): boolean {
  return type === 'best_e1rm';
}
