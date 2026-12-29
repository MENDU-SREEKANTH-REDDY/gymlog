import { BackupPayload } from '../types/models';

export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  payload?: BackupPayload;
  summary?: {
    exercises: number;
    workouts: number;
    sets: number;
    templates: number;
    photos: number;
    exportedAt: string;
  };
}

function isObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isStringArrayField(obj: Record<string, unknown>, key: string): boolean {
  return Array.isArray(obj[key]);
}

export function validateBackupJson(rawText: string): BackupValidationResult {
  if (!rawText || !rawText.trim()) {
    return { valid: false, error: 'Backup file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, error: 'Invalid JSON format. Please choose a valid GymLog backup file.' };
  }

  if (!isObject(parsed)) {
    return { valid: false, error: 'Backup root must be a JSON object.' };
  }

  if (parsed.app !== 'GymLog') {
    return { valid: false, error: 'This file is not a GymLog backup.' };
  }

  if (
    typeof parsed.schemaVersion !== 'number' ||
    parsed.schemaVersion < 1 ||
    parsed.schemaVersion > BACKUP_SCHEMA_VERSION
  ) {
    return {
      valid: false,
      error: `Unsupported backup schema version (${String(parsed.schemaVersion)}).`,
    };
  }

  if (!isObject(parsed.data)) {
    return { valid: false, error: 'Backup is missing the data section.' };
  }

  const data = parsed.data;
  const requiredArrays = [
    'exercises',
    'workouts',
    'workoutExercises',
    'exerciseSets',
    'workoutTemplates',
    'templateExercises',
    'personalRecords',
    'userSettings',
  ];

  for (const key of requiredArrays) {
    if (!isStringArrayField(data, key)) {
      return { valid: false, error: `Backup is missing valid "${key}" records.` };
    }
  }

  // Spot-check IDs on core entities
  const hasId = (arr: unknown[]) =>
    arr.every((item) => isObject(item) && typeof item.id === 'string' && item.id.length > 0);

  if (
    !hasId(data.exercises as unknown[]) ||
    !hasId(data.workouts as unknown[]) ||
    !hasId(data.workoutExercises as unknown[]) ||
    !hasId(data.exerciseSets as unknown[]) ||
    !hasId(data.workoutTemplates as unknown[])
  ) {
    return { valid: false, error: 'Backup contains malformed records missing required IDs.' };
  }

  const photos = Array.isArray(data.exercisePhotos) ? data.exercisePhotos : [];
  const payload = parsed as unknown as BackupPayload;

  return {
    valid: true,
    payload: {
      ...payload,
      data: {
        ...payload.data,
        exercisePhotos: photos as BackupPayload['data']['exercisePhotos'],
      },
    },
    summary: {
      exercises: (data.exercises as unknown[]).length,
      workouts: (data.workouts as unknown[]).length,
      sets: (data.exerciseSets as unknown[]).length,
      templates: (data.workoutTemplates as unknown[]).length,
      photos: photos.length,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : 'Unknown date',
    },
  };
}
