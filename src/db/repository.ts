import type { SQLiteDatabase } from 'expo-sqlite';
import {
  BackupPayload,
  DEFAULT_USER_SETTINGS,
  EquipmentType,
  Exercise,
  ExerciseCategory,
  ExercisePhoto,
  ExerciseSessionSnapshot,
  ExerciseSet,
  MuscleGroup,
  PersonalRecord,
  RecordType,
  TemplateExercise,
  UserSettings,
  Workout,
  WorkoutDetail,
  WorkoutExercise,
  WorkoutSummary,
  WorkoutTemplate,
} from '../types/models';
import { BACKUP_SCHEMA_VERSION } from '../domain/backup';
import {
  calculateEstimated1RM,
  calculateSetVolumeKg,
  toLocalDateString,
} from '../domain/calculations';
import { buildPersonalRecords } from '../domain/personalRecords';
import { generateId } from '../utils/id';
import {
  clearAllLocalPhotos,
  deleteLocalPhotoFile,
  readPhotoAsBase64,
  resolveAccessiblePhotoUri,
  restorePhotoFromBase64,
} from './photoStorage';
import { seedDefaultsIfEmpty } from './schema';

// ---- Row types ----
interface ExerciseRow {
  id: string;
  name: string;
  muscle_group: string;
  secondary_muscle_group: string | null;
  category: string;
  equipment: string;
  description: string;
  is_custom: number;
  is_bodyweight: number;
  is_time_based: number;
  created_at: string;
  updated_at: string;
  photo_uri?: string | null;
}

interface PhotoRow {
  id: string;
  exercise_id: string;
  local_uri: string;
  file_name: string;
  is_primary: number;
  created_at: string;
}

interface WorkoutRow {
  id: string;
  name: string;
  date: string;
  started_at: string;
  completed_at: string | null;
  duration_seconds: number;
  status: string;
  notes: string;
  template_id: string | null;
  created_at: string;
  updated_at: string;
}

interface WorkoutExerciseRow {
  id: string;
  workout_id: string;
  exercise_id: string;
  order_index: number;
  target_sets: number;
  target_rep_min: number;
  target_rep_max: number;
  rest_seconds: number;
  notes: string;
  created_at: string;
}

interface SetRow {
  id: string;
  workout_exercise_id: string;
  set_number: number;
  weight_kg: number | null;
  reps: number | null;
  rpe: number | null;
  duration_seconds: number | null;
  rest_seconds: number | null;
  completed: number;
  is_warmup: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

interface TemplateRow {
  id: string;
  name: string;
  description: string;
  is_default: number;
  created_at: string;
  updated_at: string;
}

interface TemplateExerciseRow {
  id: string;
  template_id: string;
  exercise_id: string;
  order_index: number;
  target_sets: number;
  target_rep_min: number;
  target_rep_max: number;
  rest_seconds: number;
  notes: string;
}

interface PrRow {
  id: string;
  exercise_id: string;
  record_type: string;
  value: number;
  weight_kg: number | null;
  reps: number | null;
  duration_seconds: number | null;
  workout_id: string | null;
  set_id: string | null;
  achieved_at: string;
  exercise_name?: string;
}

// ---- Mappers ----
function mapExercise(row: ExerciseRow): Exercise {
  return {
    id: row.id,
    name: row.name,
    muscleGroup: row.muscle_group as MuscleGroup,
    secondaryMuscleGroup: row.secondary_muscle_group
      ? (row.secondary_muscle_group as MuscleGroup)
      : null,
    category: row.category as ExerciseCategory,
    equipment: row.equipment as EquipmentType,
    description: row.description ?? '',
    isCustom: row.is_custom === 1,
    isBodyweight: row.is_bodyweight === 1,
    isTimeBased: row.is_time_based === 1,
    photoUri: resolveAccessiblePhotoUri(row.photo_uri),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapWorkout(row: WorkoutRow): Workout {
  return {
    id: row.id,
    name: row.name,
    date: row.date,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    durationSeconds: row.duration_seconds ?? 0,
    status: row.status === 'completed' ? 'completed' : 'in_progress',
    notes: row.notes ?? '',
    templateId: row.template_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSet(row: SetRow): ExerciseSet {
  return {
    id: row.id,
    workoutExerciseId: row.workout_exercise_id,
    setNumber: row.set_number,
    weightKg: row.weight_kg,
    reps: row.reps,
    rpe: row.rpe,
    durationSeconds: row.duration_seconds,
    restSeconds: row.rest_seconds,
    completed: row.completed === 1,
    isWarmup: row.is_warmup === 1,
    notes: row.notes ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPr(row: PrRow): PersonalRecord {
  return {
    id: row.id,
    exerciseId: row.exercise_id,
    exerciseName: row.exercise_name,
    recordType: row.record_type as RecordType,
    value: row.value,
    weightKg: row.weight_kg,
    reps: row.reps,
    durationSeconds: row.duration_seconds,
    workoutId: row.workout_id,
    setId: row.set_id,
    achievedAt: row.achieved_at,
  };
}

// =====================================================================
// EXERCISES
// =====================================================================

export async function getAllExercises(db: SQLiteDatabase): Promise<Exercise[]> {
  const rows = await db.getAllAsync<ExerciseRow>(`
    SELECT e.*,
      (SELECT ep.local_uri FROM exercise_photos ep
       WHERE ep.exercise_id = e.id AND ep.is_primary = 1
       ORDER BY ep.created_at DESC LIMIT 1) AS photo_uri
    FROM exercises e
    ORDER BY e.name COLLATE NOCASE ASC
  `);
  return rows.map(mapExercise);
}

export async function getExerciseById(db: SQLiteDatabase, id: string): Promise<Exercise | null> {
  const row = await db.getFirstAsync<ExerciseRow>(
    `SELECT e.*,
      (SELECT ep.local_uri FROM exercise_photos ep
       WHERE ep.exercise_id = e.id AND ep.is_primary = 1
       ORDER BY ep.created_at DESC LIMIT 1) AS photo_uri
     FROM exercises e WHERE e.id = ?`,
    id
  );
  return row ? mapExercise(row) : null;
}

export async function createExercise(
  db: SQLiteDatabase,
  input: {
    name: string;
    muscleGroup: MuscleGroup;
    secondaryMuscleGroup: MuscleGroup | null;
    category: ExerciseCategory;
    equipment: EquipmentType;
    description: string;
    isBodyweight: boolean;
    isTimeBased: boolean;
  }
): Promise<Exercise> {
  const now = new Date().toISOString();
  const id = generateId('ex');
  await db.runAsync(
    `INSERT INTO exercises (
      id, name, muscle_group, secondary_muscle_group, category, equipment,
      description, is_custom, is_bodyweight, is_time_based, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
    id,
    input.name.trim(),
    input.muscleGroup,
    input.secondaryMuscleGroup,
    input.category,
    input.equipment,
    input.description.trim(),
    input.isBodyweight ? 1 : 0,
    input.isTimeBased ? 1 : 0,
    now,
    now
  );
  return {
    id,
    name: input.name.trim(),
    muscleGroup: input.muscleGroup,
    secondaryMuscleGroup: input.secondaryMuscleGroup,
    category: input.category,
    equipment: input.equipment,
    description: input.description.trim(),
    isCustom: true,
    isBodyweight: input.isBodyweight,
    isTimeBased: input.isTimeBased,
    photoUri: null,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateExercise(
  db: SQLiteDatabase,
  id: string,
  input: {
    name: string;
    muscleGroup: MuscleGroup;
    secondaryMuscleGroup: MuscleGroup | null;
    category: ExerciseCategory;
    equipment: EquipmentType;
    description: string;
    isBodyweight: boolean;
    isTimeBased: boolean;
  }
): Promise<void> {
  const now = new Date().toISOString();
  await db.runAsync(
    `UPDATE exercises SET
      name = ?, muscle_group = ?, secondary_muscle_group = ?, category = ?,
      equipment = ?, description = ?, is_bodyweight = ?, is_time_based = ?, updated_at = ?
     WHERE id = ?`,
    input.name.trim(),
    input.muscleGroup,
    input.secondaryMuscleGroup,
    input.category,
    input.equipment,
    input.description.trim(),
    input.isBodyweight ? 1 : 0,
    input.isTimeBased ? 1 : 0,
    now,
    id
  );
  await recomputePersonalRecordsForExercise(db, id);
}

export async function deleteExercise(db: SQLiteDatabase, id: string): Promise<void> {
  const photos = await db.getAllAsync<PhotoRow>(
    'SELECT * FROM exercise_photos WHERE exercise_id = ?',
    id
  );
  await db.runAsync('DELETE FROM exercises WHERE id = ?', id);
  for (const p of photos) {
    deleteLocalPhotoFile(p.local_uri);
  }
}

export async function setExercisePhoto(
  db: SQLiteDatabase,
  exerciseId: string,
  localUri: string,
  fileName: string
): Promise<ExercisePhoto> {
  const existing = await db.getAllAsync<PhotoRow>(
    'SELECT * FROM exercise_photos WHERE exercise_id = ?',
    exerciseId
  );
  const now = new Date().toISOString();
  const id = generateId('photo');
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM exercise_photos WHERE exercise_id = ?', exerciseId);
    await db.runAsync(
      `INSERT INTO exercise_photos (id, exercise_id, local_uri, file_name, is_primary, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`,
      id,
      exerciseId,
      localUri,
      fileName,
      now
    );
  });
  for (const old of existing) {
    if (old.local_uri !== localUri) {
      deleteLocalPhotoFile(old.local_uri);
    }
  }
  return { id, exerciseId, localUri, fileName, isPrimary: true, createdAt: now };
}

export async function deleteExercisePhoto(db: SQLiteDatabase, exerciseId: string): Promise<void> {
  const existing = await db.getAllAsync<PhotoRow>(
    'SELECT * FROM exercise_photos WHERE exercise_id = ?',
    exerciseId
  );
  await db.runAsync('DELETE FROM exercise_photos WHERE exercise_id = ?', exerciseId);
  for (const old of existing) {
    deleteLocalPhotoFile(old.local_uri);
  }
}

// =====================================================================
// TEMPLATES
// =====================================================================

export async function getAllTemplates(db: SQLiteDatabase): Promise<WorkoutTemplate[]> {
  const tplRows = await db.getAllAsync<TemplateRow>(
    'SELECT * FROM workout_templates ORDER BY is_default DESC, name COLLATE NOCASE ASC'
  );
  const exMap = new Map((await getAllExercises(db)).map((e) => [e.id, e]));
  const teRows = await db.getAllAsync<TemplateExerciseRow>(
    'SELECT * FROM template_exercises ORDER BY order_index ASC'
  );

  const grouped = new Map<string, TemplateExercise[]>();
  for (const te of teRows) {
    const list = grouped.get(te.template_id) ?? [];
    list.push({
      id: te.id,
      templateId: te.template_id,
      exerciseId: te.exercise_id,
      orderIndex: te.order_index,
      targetSets: te.target_sets,
      targetRepMin: te.target_rep_min,
      targetRepMax: te.target_rep_max,
      restSeconds: te.rest_seconds,
      notes: te.notes ?? '',
      exercise: exMap.get(te.exercise_id),
    });
    grouped.set(te.template_id, list);
  }

  return tplRows.map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description ?? '',
    isDefault: t.is_default === 1,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    exercises: grouped.get(t.id) ?? [],
  }));
}

export async function getTemplateById(
  db: SQLiteDatabase,
  id: string
): Promise<WorkoutTemplate | null> {
  const all = await getAllTemplates(db);
  return all.find((t) => t.id === id) ?? null;
}

export async function saveTemplate(
  db: SQLiteDatabase,
  input: {
    id?: string;
    name: string;
    description: string;
    exercises: {
      exerciseId: string;
      targetSets: number;
      targetRepMin: number;
      targetRepMax: number;
      restSeconds: number;
      notes?: string;
    }[];
  }
): Promise<string> {
  const now = new Date().toISOString();
  const id = input.id ?? generateId('tpl');
  await db.withTransactionAsync(async () => {
    if (input.id) {
      await db.runAsync(
        'UPDATE workout_templates SET name = ?, description = ?, updated_at = ? WHERE id = ?',
        input.name.trim(),
        input.description.trim(),
        now,
        id
      );
      await db.runAsync('DELETE FROM template_exercises WHERE template_id = ?', id);
    } else {
      await db.runAsync(
        `INSERT INTO workout_templates (id, name, description, is_default, created_at, updated_at)
         VALUES (?, ?, ?, 0, ?, ?)`,
        id,
        input.name.trim(),
        input.description.trim(),
        now,
        now
      );
    }
    for (let i = 0; i < input.exercises.length; i++) {
      const item = input.exercises[i];
      await db.runAsync(
        `INSERT INTO template_exercises (
          id, template_id, exercise_id, order_index, target_sets, target_rep_min, target_rep_max, rest_seconds, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        generateId('tex'),
        id,
        item.exerciseId,
        i,
        Math.max(1, item.targetSets),
        Math.max(1, item.targetRepMin),
        Math.max(item.targetRepMin, item.targetRepMax),
        Math.max(10, item.restSeconds),
        item.notes ?? ''
      );
    }
  });
  return id;
}

export async function deleteTemplate(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('DELETE FROM workout_templates WHERE id = ?', id);
}

// =====================================================================
// WORKOUTS & SETS
// =====================================================================

export async function getActiveWorkout(db: SQLiteDatabase): Promise<Workout | null> {
  const row = await db.getFirstAsync<WorkoutRow>(
    `SELECT * FROM workouts WHERE status = 'in_progress' ORDER BY updated_at DESC LIMIT 1`
  );
  return row ? mapWorkout(row) : null;
}

export async function createWorkout(
  db: SQLiteDatabase,
  input: {
    name: string;
    date?: string;
    templateId?: string | null;
    notes?: string;
    defaultRestSeconds?: number;
  }
): Promise<string> {
  const now = new Date().toISOString();
  const date = input.date ?? toLocalDateString();
  const workoutId = generateId('wk');

  const template = input.templateId ? await getTemplateById(db, input.templateId) : null;
  const previousMap = new Map<string, ExerciseSet[]>();

  if (template?.exercises) {
    for (const te of template.exercises) {
      const prevSets = await getLatestCompletedSetsForExercise(db, te.exerciseId);
      previousMap.set(te.exerciseId, prevSets);
    }
  }

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO workouts (
        id, name, date, started_at, completed_at, duration_seconds, status, notes, template_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, 0, 'in_progress', ?, ?, ?, ?)`,
      workoutId,
      input.name.trim() || template?.name || 'Workout',
      date,
      now,
      input.notes ?? '',
      input.templateId ?? null,
      now,
      now
    );

    if (template?.exercises) {
      for (let i = 0; i < template.exercises.length; i++) {
        const te = template.exercises[i];
        const weId = generateId('we');
        await db.runAsync(
          `INSERT INTO workout_exercises (
            id, workout_id, exercise_id, order_index, target_sets, target_rep_min, target_rep_max, rest_seconds, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          weId,
          workoutId,
          te.exerciseId,
          i,
          te.targetSets,
          te.targetRepMin,
          te.targetRepMax,
          te.restSeconds || input.defaultRestSeconds || 90,
          te.notes ?? '',
          now
        );

        const prevSets = previousMap.get(te.exerciseId) ?? [];
        const setsToCreate = Math.max(1, te.targetSets);
        for (let s = 0; s < setsToCreate; s++) {
          const prev = prevSets[s] ?? prevSets[prevSets.length - 1] ?? null;
          await db.runAsync(
            `INSERT INTO exercise_sets (
              id, workout_exercise_id, set_number, weight_kg, reps, rpe, duration_seconds, rest_seconds, completed, is_warmup, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, '', ?, ?)`,
            generateId('set'),
            weId,
            s + 1,
            te.exercise?.isBodyweight ? null : prev?.weightKg ?? null,
            te.exercise?.isTimeBased ? null : prev?.reps ?? te.targetRepMin,
            null,
            te.exercise?.isTimeBased ? prev?.durationSeconds ?? 45 : null,
            te.restSeconds || input.defaultRestSeconds || 90,
            now,
            now
          );
        }
      }
    }
  });

  return workoutId;
}

export async function duplicateWorkout(
  db: SQLiteDatabase,
  sourceWorkoutId: string
): Promise<string> {
  const source = await getWorkoutDetail(db, sourceWorkoutId);
  if (!source) {
    throw new Error('Workout not found.');
  }
  const now = new Date().toISOString();
  const newWorkoutId = generateId('wk');

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO workouts (
        id, name, date, started_at, completed_at, duration_seconds, status, notes, template_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, 0, 'in_progress', ?, ?, ?, ?)`,
      newWorkoutId,
      source.name,
      toLocalDateString(),
      now,
      source.notes,
      source.templateId,
      now,
      now
    );

    for (let i = 0; i < source.exercises.length; i++) {
      const we = source.exercises[i];
      const weId = generateId('we');
      await db.runAsync(
        `INSERT INTO workout_exercises (
          id, workout_id, exercise_id, order_index, target_sets, target_rep_min, target_rep_max, rest_seconds, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        weId,
        newWorkoutId,
        we.exerciseId,
        i,
        we.targetSets,
        we.targetRepMin,
        we.targetRepMax,
        we.restSeconds,
        we.notes,
        now
      );

      for (let s = 0; s < we.sets.length; s++) {
        const srcSet = we.sets[s];
        await db.runAsync(
          `INSERT INTO exercise_sets (
            id, workout_exercise_id, set_number, weight_kg, reps, rpe, duration_seconds, rest_seconds, completed, is_warmup, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 0, ?, '', ?, ?)`,
          generateId('set'),
          weId,
          s + 1,
          srcSet.weightKg,
          srcSet.reps,
          srcSet.durationSeconds,
          srcSet.restSeconds ?? we.restSeconds,
          srcSet.isWarmup ? 1 : 0,
          now,
          now
        );
      }
    }
  });

  return newWorkoutId;
}

export async function getWorkoutDetail(
  db: SQLiteDatabase,
  workoutId: string
): Promise<WorkoutDetail | null> {
  const wkRow = await db.getFirstAsync<WorkoutRow>('SELECT * FROM workouts WHERE id = ?', workoutId);
  if (!wkRow) return null;

  const weRows = await db.getAllAsync<WorkoutExerciseRow>(
    'SELECT * FROM workout_exercises WHERE workout_id = ? ORDER BY order_index ASC',
    workoutId
  );

  const exercises = await getAllExercises(db);
  const exMap = new Map(exercises.map((e) => [e.id, e]));

  const detailedExercises: WorkoutDetail['exercises'] = [];
  for (const we of weRows) {
    const setRows = await db.getAllAsync<SetRow>(
      'SELECT * FROM exercise_sets WHERE workout_exercise_id = ? ORDER BY set_number ASC',
      we.id
    );
    const ex = exMap.get(we.exercise_id);
    if (!ex) continue;
    detailedExercises.push({
      id: we.id,
      workoutId: we.workout_id,
      exerciseId: we.exercise_id,
      orderIndex: we.order_index,
      targetSets: we.target_sets,
      targetRepMin: we.target_rep_min,
      targetRepMax: we.target_rep_max,
      restSeconds: we.rest_seconds,
      notes: we.notes ?? '',
      createdAt: we.created_at,
      exercise: ex,
      sets: setRows.map(mapSet),
    });
  }

  return {
    ...mapWorkout(wkRow),
    exercises: detailedExercises,
  };
}

export async function getWorkoutSummaries(
  db: SQLiteDatabase,
  options?: { status?: 'completed' | 'in_progress'; limit?: number; sinceDate?: string | null }
): Promise<WorkoutSummary[]> {
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  if (options?.status) {
    clauses.push('w.status = ?');
    params.push(options.status);
  }
  if (options?.sinceDate) {
    clauses.push('w.date >= ?');
    params.push(options.sinceDate);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limitSql = options?.limit ? `LIMIT ${Math.max(1, Math.floor(options.limit))}` : '';

  const rows = await db.getAllAsync<WorkoutRow>(
    `SELECT w.* FROM workouts w ${where} ORDER BY w.date DESC, w.started_at DESC ${limitSql}`,
    ...params
  );

  const summaries: WorkoutSummary[] = [];
  for (const w of rows) {
    const weRows = await db.getAllAsync<{
      id: string;
      name: string;
      is_bodyweight: number;
    }>(
      `SELECT we.id, e.name, e.is_bodyweight
       FROM workout_exercises we
       JOIN exercises e ON e.id = we.exercise_id
       WHERE we.workout_id = ?
       ORDER BY we.order_index ASC`,
      w.id
    );

    let totalSets = 0;
    let completedSets = 0;
    let totalVolumeKg = 0;
    let hasWeightedCompleted = false;

    for (const we of weRows) {
      const sets = await db.getAllAsync<SetRow>(
        'SELECT * FROM exercise_sets WHERE workout_exercise_id = ?',
        we.id
      );
      totalSets += sets.length;
      for (const s of sets) {
        if (s.completed === 1) {
          completedSets += 1;
          const isBw = we.is_bodyweight === 1;
          if (!isBw && s.is_warmup === 0 && (s.weight_kg ?? 0) > 0 && (s.reps ?? 0) > 0) {
            hasWeightedCompleted = true;
            totalVolumeKg += calculateSetVolumeKg(mapSet(s), false);
          }
        }
      }
    }

    summaries.push({
      ...mapWorkout(w),
      exerciseCount: weRows.length,
      completedSets,
      totalSets,
      totalVolumeKg: Math.round(totalVolumeKg * 100) / 100,
      hasOnlyBodyweight: completedSets > 0 && !hasWeightedCompleted,
      exerciseNames: weRows.map((x) => x.name),
    });
  }

  return summaries;
}

export async function updateWorkoutMeta(
  db: SQLiteDatabase,
  workoutId: string,
  patch: Partial<Pick<Workout, 'name' | 'date' | 'notes' | 'durationSeconds'>>
): Promise<void> {
  const now = new Date().toISOString();
  const current = await db.getFirstAsync<WorkoutRow>('SELECT * FROM workouts WHERE id = ?', workoutId);
  if (!current) return;
  await db.runAsync(
    `UPDATE workouts SET name = ?, date = ?, notes = ?, duration_seconds = ?, updated_at = ? WHERE id = ?`,
    patch.name !== undefined ? patch.name.trim() || current.name : current.name,
    patch.date ?? current.date,
    patch.notes ?? current.notes,
    patch.durationSeconds ?? current.duration_seconds,
    now,
    workoutId
  );
}

export async function addExerciseToWorkout(
  db: SQLiteDatabase,
  workoutId: string,
  exerciseId: string,
  defaults?: { targetSets?: number; targetRepMin?: number; targetRepMax?: number; restSeconds?: number }
): Promise<string> {
  const now = new Date().toISOString();
  const weId = generateId('we');
  const maxOrder = await db.getFirstAsync<{ max_idx: number | null }>(
    'SELECT MAX(order_index) as max_idx FROM workout_exercises WHERE workout_id = ?',
    workoutId
  );
  const nextIndex = (maxOrder?.max_idx ?? -1) + 1;
  const exercise = await getExerciseById(db, exerciseId);
  const prevSets = await getLatestCompletedSetsForExercise(db, exerciseId, workoutId);
  const targetSets = defaults?.targetSets ?? Math.max(1, prevSets.length || 3);
  const restSeconds = defaults?.restSeconds ?? 90;

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO workout_exercises (
        id, workout_id, exercise_id, order_index, target_sets, target_rep_min, target_rep_max, rest_seconds, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', ?)`,
      weId,
      workoutId,
      exerciseId,
      nextIndex,
      targetSets,
      defaults?.targetRepMin ?? 8,
      defaults?.targetRepMax ?? 12,
      restSeconds,
      now
    );

    const prev = prevSets[0] ?? null;
    await db.runAsync(
      `INSERT INTO exercise_sets (
        id, workout_exercise_id, set_number, weight_kg, reps, rpe, duration_seconds, rest_seconds, completed, is_warmup, notes, created_at, updated_at
      ) VALUES (?, ?, 1, ?, ?, NULL, ?, ?, 0, 0, '', ?, ?)`,
      generateId('set'),
      weId,
      exercise?.isBodyweight ? null : prev?.weightKg ?? null,
      exercise?.isTimeBased ? null : prev?.reps ?? defaults?.targetRepMin ?? 10,
      exercise?.isTimeBased ? prev?.durationSeconds ?? 45 : null,
      restSeconds,
      now,
      now
    );
    await db.runAsync('UPDATE workouts SET updated_at = ? WHERE id = ?', now, workoutId);
  });

  return weId;
}

export async function updateWorkoutExerciseNotes(
  db: SQLiteDatabase,
  workoutExerciseId: string,
  notes: string
): Promise<void> {
  await db.runAsync('UPDATE workout_exercises SET notes = ? WHERE id = ?', notes, workoutExerciseId);
}

export async function removeExerciseFromWorkout(
  db: SQLiteDatabase,
  workoutExerciseId: string
): Promise<void> {
  const row = await db.getFirstAsync<{ exercise_id: string }>(
    'SELECT exercise_id FROM workout_exercises WHERE id = ?',
    workoutExerciseId
  );
  await db.runAsync('DELETE FROM workout_exercises WHERE id = ?', workoutExerciseId);
  if (row) {
    await recomputePersonalRecordsForExercise(db, row.exercise_id);
  }
}

export async function addSetToWorkoutExercise(
  db: SQLiteDatabase,
  workoutExerciseId: string,
  template?: Partial<Pick<ExerciseSet, 'weightKg' | 'reps' | 'rpe' | 'durationSeconds' | 'restSeconds' | 'isWarmup'>>
): Promise<ExerciseSet> {
  const now = new Date().toISOString();
  const last = await db.getFirstAsync<SetRow>(
    'SELECT * FROM exercise_sets WHERE workout_exercise_id = ? ORDER BY set_number DESC LIMIT 1',
    workoutExerciseId
  );
  const nextNumber = (last?.set_number ?? 0) + 1;
  const id = generateId('set');

  const weightKg = template?.weightKg !== undefined ? template.weightKg : last?.weight_kg ?? null;
  const reps = template?.reps !== undefined ? template.reps : last?.reps ?? null;
  const rpe = template?.rpe !== undefined ? template.rpe : null;
  const durationSeconds =
    template?.durationSeconds !== undefined ? template.durationSeconds : last?.duration_seconds ?? null;
  const restSeconds =
    template?.restSeconds !== undefined ? template.restSeconds : last?.rest_seconds ?? 90;
  const isWarmup = template?.isWarmup ?? false;

  await db.runAsync(
    `INSERT INTO exercise_sets (
      id, workout_exercise_id, set_number, weight_kg, reps, rpe, duration_seconds, rest_seconds, completed, is_warmup, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, '', ?, ?)`,
    id,
    workoutExerciseId,
    nextNumber,
    weightKg,
    reps,
    rpe,
    durationSeconds,
    restSeconds,
    isWarmup ? 1 : 0,
    now,
    now
  );

  return {
    id,
    workoutExerciseId,
    setNumber: nextNumber,
    weightKg,
    reps,
    rpe,
    durationSeconds,
    restSeconds,
    completed: false,
    isWarmup,
    notes: '',
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateExerciseSet(
  db: SQLiteDatabase,
  setId: string,
  patch: Partial<
    Pick<
      ExerciseSet,
      'weightKg' | 'reps' | 'rpe' | 'durationSeconds' | 'restSeconds' | 'completed' | 'isWarmup' | 'notes'
    >
  >
): Promise<void> {
  const existing = await db.getFirstAsync<SetRow>('SELECT * FROM exercise_sets WHERE id = ?', setId);
  if (!existing) return;
  const now = new Date().toISOString();

  await db.runAsync(
    `UPDATE exercise_sets SET
      weight_kg = ?, reps = ?, rpe = ?, duration_seconds = ?, rest_seconds = ?,
      completed = ?, is_warmup = ?, notes = ?, updated_at = ?
     WHERE id = ?`,
    patch.weightKg !== undefined ? patch.weightKg : existing.weight_kg,
    patch.reps !== undefined ? patch.reps : existing.reps,
    patch.rpe !== undefined ? patch.rpe : existing.rpe,
    patch.durationSeconds !== undefined ? patch.durationSeconds : existing.duration_seconds,
    patch.restSeconds !== undefined ? patch.restSeconds : existing.rest_seconds,
    patch.completed !== undefined ? (patch.completed ? 1 : 0) : existing.completed,
    patch.isWarmup !== undefined ? (patch.isWarmup ? 1 : 0) : existing.is_warmup,
    patch.notes !== undefined ? patch.notes : existing.notes,
    now,
    setId
  );

  // If this belongs to an already-completed workout, keep PRs strictly consistent.
  const meta = await db.getFirstAsync<{ exercise_id: string; status: string }>(
    `SELECT we.exercise_id, w.status
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.id = ?`,
    existing.workout_exercise_id
  );
  if (meta?.status === 'completed') {
    await recomputePersonalRecordsForExercise(db, meta.exercise_id);
  }
}

export async function deleteExerciseSet(db: SQLiteDatabase, setId: string): Promise<void> {
  const existing = await db.getFirstAsync<{
    workout_exercise_id: string;
    exercise_id: string;
    status: string;
  }>(
    `SELECT es.workout_exercise_id, we.exercise_id, w.status
     FROM exercise_sets es
     JOIN workout_exercises we ON we.id = es.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE es.id = ?`,
    setId
  );
  if (!existing) return;

  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM exercise_sets WHERE id = ?', setId);
    const remaining = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM exercise_sets WHERE workout_exercise_id = ? ORDER BY set_number ASC',
      existing.workout_exercise_id
    );
    for (let i = 0; i < remaining.length; i++) {
      await db.runAsync('UPDATE exercise_sets SET set_number = ? WHERE id = ?', i + 1, remaining[i].id);
    }
  });

  if (existing.status === 'completed') {
    await recomputePersonalRecordsForExercise(db, existing.exercise_id);
  }
}

export async function finishWorkout(
  db: SQLiteDatabase,
  workoutId: string,
  elapsedSeconds?: number
): Promise<{ newPrCount: number }> {
  const wk = await getWorkoutDetail(db, workoutId);
  if (!wk) throw new Error('Workout not found.');
  const now = new Date().toISOString();

  const startedMs = new Date(wk.startedAt).getTime();
  const computedDuration = Number.isFinite(startedMs)
    ? Math.max(60, Math.round((Date.now() - startedMs) / 1000))
    : 0;
  const finalDuration =
    elapsedSeconds !== undefined && elapsedSeconds > 0
      ? Math.round(elapsedSeconds)
      : wk.durationSeconds > 0
      ? wk.durationSeconds
      : computedDuration;

  const beforePrIds = new Set(
    (await db.getAllAsync<{ id: string; exercise_id: string; record_type: string; value: number }>(
      'SELECT id, exercise_id, record_type, value FROM personal_records'
    )).map((r) => `${r.exercise_id}:${r.record_type}:${r.value}`)
  );

  await db.runAsync(
    `UPDATE workouts SET status = 'completed', completed_at = ?, duration_seconds = ?, updated_at = ? WHERE id = ?`,
    now,
    finalDuration,
    now,
    workoutId
  );

  const uniqueExerciseIds = Array.from(new Set(wk.exercises.map((e) => e.exerciseId)));
  for (const exId of uniqueExerciseIds) {
    await recomputePersonalRecordsForExercise(db, exId);
  }

  const afterPrs = await db.getAllAsync<{ exercise_id: string; record_type: string; value: number }>(
    'SELECT exercise_id, record_type, value FROM personal_records WHERE workout_id = ?',
    workoutId
  );
  let newPrCount = 0;
  for (const r of afterPrs) {
    if (!beforePrIds.has(`${r.exercise_id}:${r.record_type}:${r.value}`)) {
      newPrCount += 1;
    }
  }
  return { newPrCount };
}

export async function deleteWorkout(db: SQLiteDatabase, workoutId: string): Promise<void> {
  const affected = await db.getAllAsync<{ exercise_id: string }>(
    'SELECT DISTINCT exercise_id FROM workout_exercises WHERE workout_id = ?',
    workoutId
  );
  await db.runAsync('DELETE FROM workouts WHERE id = ?', workoutId);
  for (const a of affected) {
    await recomputePersonalRecordsForExercise(db, a.exercise_id);
  }
}

export async function getLatestCompletedSetsForExercise(
  db: SQLiteDatabase,
  exerciseId: string,
  excludeWorkoutId?: string
): Promise<ExerciseSet[]> {
  const params: string[] = [exerciseId];
  let excludeClause = '';
  if (excludeWorkoutId) {
    excludeClause = 'AND w.id != ?';
    params.push(excludeWorkoutId);
  }

  const latestWe = await db.getFirstAsync<{ id: string }>(
    `SELECT we.id
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND w.status = 'completed' ${excludeClause}
     ORDER BY w.date DESC, w.started_at DESC
     LIMIT 1`,
    ...params
  );
  if (!latestWe) return [];

  const rows = await db.getAllAsync<SetRow>(
    'SELECT * FROM exercise_sets WHERE workout_exercise_id = ? AND completed = 1 ORDER BY set_number ASC',
    latestWe.id
  );
  return rows.map(mapSet);
}

// =====================================================================
// PERSONAL RECORDS, ANALYTICS & COACH SNAPSHOTS
// =====================================================================

export async function recomputePersonalRecordsForExercise(
  db: SQLiteDatabase,
  exerciseId: string
): Promise<void> {
  const exercise = await getExerciseById(db, exerciseId);
  if (!exercise) return;

  const setRows = await db.getAllAsync<SetRow & { workout_id: string; workout_date: string }>(
    `SELECT es.*, w.id AS workout_id, w.date AS workout_date
     FROM exercise_sets es
     JOIN workout_exercises we ON we.id = es.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND w.status = 'completed' AND es.completed = 1 AND es.is_warmup = 0
     ORDER BY w.date ASC, es.set_number ASC`,
    exerciseId
  );

  const records = buildPersonalRecords(
    exercise,
    setRows.map((r) => ({
      ...mapSet(r),
      workoutId: r.workout_id,
      workoutDate: r.workout_date,
    }))
  );

  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM personal_records WHERE exercise_id = ?', exerciseId);
    for (const pr of records) {
      await db.runAsync(
        `INSERT INTO personal_records (
          id, exercise_id, record_type, value, weight_kg, reps, duration_seconds, workout_id, set_id, achieved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        pr.id,
        pr.exerciseId,
        pr.recordType,
        pr.value,
        pr.weightKg,
        pr.reps,
        pr.durationSeconds,
        pr.workoutId,
        pr.setId,
        pr.achievedAt
      );
    }
  });
}

export async function getPersonalRecords(
  db: SQLiteDatabase,
  options?: { exerciseId?: string; limit?: number }
): Promise<PersonalRecord[]> {
  const params: string[] = [];
  let where = '';
  if (options?.exerciseId) {
    where = 'WHERE pr.exercise_id = ?';
    params.push(options.exerciseId);
  }
  const limitSql = options?.limit ? `LIMIT ${Math.max(1, Math.floor(options.limit))}` : '';
  const rows = await db.getAllAsync<PrRow>(
    `SELECT pr.*, e.name AS exercise_name
     FROM personal_records pr
     JOIN exercises e ON e.id = pr.exercise_id
     ${where}
     ORDER BY pr.achieved_at DESC, pr.id DESC
     ${limitSql}`,
    ...params
  );
  return rows.map(mapPr);
}

export async function getExerciseSessionHistory(
  db: SQLiteDatabase,
  exerciseId: string,
  sinceDate?: string | null
): Promise<ExerciseSessionSnapshot[]> {
  const params: string[] = [exerciseId];
  let dateFilter = '';
  if (sinceDate) {
    dateFilter = 'AND w.date >= ?';
    params.push(sinceDate);
  }

  const weRows = await db.getAllAsync<{
    we_id: string;
    workout_id: string;
    workout_name: string;
    date: string;
  }>(
    `SELECT we.id AS we_id, w.id AS workout_id, w.name AS workout_name, w.date
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND w.status = 'completed' ${dateFilter}
     ORDER BY w.date ASC, w.started_at ASC`,
    ...params
  );

  const snapshots: ExerciseSessionSnapshot[] = [];
  for (const row of weRows) {
    const sets = await db.getAllAsync<SetRow>(
      'SELECT * FROM exercise_sets WHERE workout_exercise_id = ? ORDER BY set_number ASC',
      row.we_id
    );
    snapshots.push({
      workoutId: row.workout_id,
      workoutName: row.workout_name,
      date: row.date,
      sets: sets.map(mapSet),
    });
  }
  return snapshots;
}

export async function getExerciseChartSeries(
  db: SQLiteDatabase,
  exercise: Exercise,
  sinceDate: string | null
): Promise<{
  dates: string[];
  maxWeightsKg: number[];
  e1rmsKg: number[];
  bestReps: number[];
  volumesKg: number[];
  bestDurations: number[];
}> {
  const sessions = await getExerciseSessionHistory(db, exercise.id, sinceDate);
  const dates: string[] = [];
  const maxWeightsKg: number[] = [];
  const e1rmsKg: number[] = [];
  const bestReps: number[] = [];
  const volumesKg: number[] = [];
  const bestDurations: number[] = [];

  for (const s of sessions) {
    const working = s.sets.filter((x) => x.completed && !x.isWarmup);
    if (working.length === 0) continue;

    let maxW = 0;
    let maxE1rm = 0;
    let maxR = 0;
    let vol = 0;
    let maxD = 0;

    for (const set of working) {
      if ((set.weightKg ?? 0) > maxW) maxW = set.weightKg!;
      const est = calculateEstimated1RM(set.weightKg, set.reps, exercise.isBodyweight);
      if (est !== null && est > maxE1rm) maxE1rm = est;
      if ((set.reps ?? 0) > maxR) maxR = set.reps!;
      vol += calculateSetVolumeKg(set, exercise.isBodyweight);
      if ((set.durationSeconds ?? 0) > maxD) maxD = set.durationSeconds!;
    }

    dates.push(s.date);
    maxWeightsKg.push(Math.round(maxW * 100) / 100);
    e1rmsKg.push(Math.round(maxE1rm * 100) / 100);
    bestReps.push(maxR);
    volumesKg.push(Math.round(vol * 100) / 100);
    bestDurations.push(maxD);
  }

  return { dates, maxWeightsKg, e1rmsKg, bestReps, volumesKg, bestDurations };
}

export async function getTrackedExerciseCount(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(DISTINCT we.exercise_id) as count
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.status = 'completed'`
  );
  return row?.count ?? 0;
}

export async function getCompletedWorkoutDates(
  db: SQLiteDatabase,
  sinceDate?: string | null
): Promise<string[]> {
  const rows = sinceDate
    ? await db.getAllAsync<{ date: string }>(
        `SELECT date FROM workouts WHERE status = 'completed' AND date >= ? ORDER BY date ASC`,
        sinceDate
      )
    : await db.getAllAsync<{ date: string }>(
        `SELECT date FROM workouts WHERE status = 'completed' ORDER BY date ASC`
      );
  return rows.map((r) => r.date);
}

export async function getMuscleGroupSetCounts(
  db: SQLiteDatabase,
  sinceDate?: string | null
): Promise<{ exercise: Pick<Exercise, 'muscleGroup' | 'secondaryMuscleGroup'>; completedSets: number }[]> {
  const rows = sinceDate
    ? await db.getAllAsync<{
        muscle_group: string;
        secondary_muscle_group: string | null;
        cnt: number;
      }>(
        `SELECT e.muscle_group, e.secondary_muscle_group, COUNT(es.id) AS cnt
         FROM exercise_sets es
         JOIN workout_exercises we ON we.id = es.workout_exercise_id
         JOIN workouts w ON w.id = we.workout_id
         JOIN exercises e ON e.id = we.exercise_id
         WHERE w.status = 'completed' AND es.completed = 1 AND es.is_warmup = 0 AND w.date >= ?
         GROUP BY e.id`,
        sinceDate
      )
    : await db.getAllAsync<{
        muscle_group: string;
        secondary_muscle_group: string | null;
        cnt: number;
      }>(
        `SELECT e.muscle_group, e.secondary_muscle_group, COUNT(es.id) AS cnt
         FROM exercise_sets es
         JOIN workout_exercises we ON we.id = es.workout_exercise_id
         JOIN workouts w ON w.id = we.workout_id
         JOIN exercises e ON e.id = we.exercise_id
         WHERE w.status = 'completed' AND es.completed = 1 AND es.is_warmup = 0
         GROUP BY e.id`
      );

  return rows.map((r) => ({
    exercise: {
      muscleGroup: r.muscle_group as MuscleGroup,
      secondaryMuscleGroup: r.secondary_muscle_group
        ? (r.secondary_muscle_group as MuscleGroup)
        : null,
    },
    completedSets: r.cnt,
  }));
}

export async function getRecentAverageRpe(db: SQLiteDatabase): Promise<number | null> {
  const row = await db.getFirstAsync<{ avg_rpe: number | null }>(
    `SELECT AVG(es.rpe) AS avg_rpe
     FROM exercise_sets es
     JOIN workout_exercises we ON we.id = es.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.status = 'completed' AND es.completed = 1 AND es.is_warmup = 0 AND es.rpe IS NOT NULL
       AND w.id IN (SELECT id FROM workouts WHERE status = 'completed' ORDER BY date DESC LIMIT 5)`
  );
  if (!row || row.avg_rpe === null) return null;
  return Math.round(row.avg_rpe * 10) / 10;
}

export async function getVolumeByWorkout(
  db: SQLiteDatabase,
  sinceDate: string | null
): Promise<{ date: string; volumeKg: number; workoutName: string }[]> {
  const summaries = await getWorkoutSummaries(db, { status: 'completed', sinceDate });
  return summaries
    .filter((s) => !s.hasOnlyBodyweight && s.totalVolumeKg > 0)
    .reverse()
    .map((s) => ({
      date: s.date,
      volumeKg: s.totalVolumeKg,
      workoutName: s.name,
    }));
}

// =====================================================================
// USER SETTINGS
// =====================================================================

export async function loadUserSettings(db: SQLiteDatabase): Promise<UserSettings> {
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM user_settings'
  );
  const result: UserSettings = { ...DEFAULT_USER_SETTINGS };
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.value);
      if (row.key in result) {
        (result as unknown as Record<string, unknown>)[row.key] = parsed;
      }
    } catch {
      // Fallback safely to default
    }
  }
  return result;
}

export async function saveUserSetting<K extends keyof UserSettings>(
  db: SQLiteDatabase,
  key: K,
  value: UserSettings[K]
): Promise<void> {
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO user_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    String(key),
    JSON.stringify(value),
    now
  );
}

// =====================================================================
// BACKUP, RESTORE & CLEAR DATA
// =====================================================================

export async function exportBackupPayload(
  db: SQLiteDatabase,
  includePhotos: boolean
): Promise<BackupPayload> {
  const exercisesRaw = await db.getAllAsync<ExerciseRow>('SELECT * FROM exercises');
  const photosRaw = await db.getAllAsync<PhotoRow>('SELECT * FROM exercise_photos');
  const workoutsRaw = await db.getAllAsync<WorkoutRow>('SELECT * FROM workouts');
  const weRaw = await db.getAllAsync<WorkoutExerciseRow>('SELECT * FROM workout_exercises');
  const setsRaw = await db.getAllAsync<SetRow>('SELECT * FROM exercise_sets');
  const tplRaw = await db.getAllAsync<TemplateRow>('SELECT * FROM workout_templates');
  const teRaw = await db.getAllAsync<TemplateExerciseRow>('SELECT * FROM template_exercises');
  const prRaw = await db.getAllAsync<PrRow>('SELECT * FROM personal_records');
  const settingsRaw = await db.getAllAsync<{ key: string; value: string; updated_at: string }>(
    'SELECT key, value, updated_at FROM user_settings'
  );

  const exercisePhotos: BackupPayload['data']['exercisePhotos'] = [];
  for (const p of photosRaw) {
    let base64Data: string | undefined;
    if (includePhotos) {
      const b64 = await readPhotoAsBase64(p.local_uri);
      if (b64) base64Data = b64;
    }
    exercisePhotos.push({
      id: p.id,
      exerciseId: p.exercise_id,
      localUri: p.local_uri,
      fileName: p.file_name,
      isPrimary: p.is_primary === 1,
      createdAt: p.created_at,
      base64Data,
    });
  }

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    app: 'GymLog',
    exportedAt: new Date().toISOString(),
    includePhotos,
    data: {
      exercises: exercisesRaw.map((r) => {
        const mapped = mapExercise(r);
        delete mapped.photoUri;
        return mapped;
      }),
      exercisePhotos,
      workouts: workoutsRaw.map(mapWorkout),
      workoutExercises: weRaw.map((r) => ({
        id: r.id,
        workoutId: r.workout_id,
        exerciseId: r.exercise_id,
        orderIndex: r.order_index,
        targetSets: r.target_sets,
        targetRepMin: r.target_rep_min,
        targetRepMax: r.target_rep_max,
        restSeconds: r.rest_seconds,
        notes: r.notes ?? '',
        createdAt: r.created_at,
      })),
      exerciseSets: setsRaw.map(mapSet),
      workoutTemplates: tplRaw.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description ?? '',
        isDefault: r.is_default === 1,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
      templateExercises: teRaw.map((r) => ({
        id: r.id,
        templateId: r.template_id,
        exerciseId: r.exercise_id,
        orderIndex: r.order_index,
        targetSets: r.target_sets,
        targetRepMin: r.target_rep_min,
        targetRepMax: r.target_rep_max,
        restSeconds: r.rest_seconds,
        notes: r.notes ?? '',
      })),
      personalRecords: prRaw.map(mapPr),
      userSettings: settingsRaw.map((s) => ({
        key: s.key,
        value: s.value,
        updatedAt: s.updated_at,
      })),
    },
  };
}

export async function importBackupPayload(
  db: SQLiteDatabase,
  payload: BackupPayload,
  mode: 'merge' | 'replace'
): Promise<{ restoredPhotos: number; skippedRecords: number }> {
  let restoredPhotos = 0;
  let skippedRecords = 0;

  if (mode === 'replace') {
    await clearAllLocalPhotos();
  }

  await db.withTransactionAsync(async () => {
    if (mode === 'replace') {
      await db.execAsync(`
        DELETE FROM personal_records;
        DELETE FROM exercise_sets;
        DELETE FROM workout_exercises;
        DELETE FROM workouts;
        DELETE FROM template_exercises;
        DELETE FROM workout_templates;
        DELETE FROM exercise_photos;
        DELETE FROM exercises;
        DELETE FROM user_settings;
      `);
    }

    const insertMode = mode === 'replace' ? 'INSERT OR REPLACE' : 'INSERT OR IGNORE';

    for (const ex of payload.data.exercises) {
      const res = await db.runAsync(
        `${insertMode} INTO exercises (
          id, name, muscle_group, secondary_muscle_group, category, equipment,
          description, is_custom, is_bodyweight, is_time_based, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ex.id,
        ex.name,
        ex.muscleGroup,
        ex.secondaryMuscleGroup ?? null,
        ex.category,
        ex.equipment,
        ex.description ?? '',
        ex.isCustom ? 1 : 0,
        ex.isBodyweight ? 1 : 0,
        ex.isTimeBased ? 1 : 0,
        ex.createdAt ?? new Date().toISOString(),
        ex.updatedAt ?? new Date().toISOString()
      );
      if (mode === 'merge' && res.changes === 0) skippedRecords += 1;
    }

    for (const tpl of payload.data.workoutTemplates) {
      await db.runAsync(
        `${insertMode} INTO workout_templates (id, name, description, is_default, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        tpl.id,
        tpl.name,
        tpl.description ?? '',
        tpl.isDefault ? 1 : 0,
        tpl.createdAt ?? new Date().toISOString(),
        tpl.updatedAt ?? new Date().toISOString()
      );
    }

    for (const te of payload.data.templateExercises) {
      await db.runAsync(
        `${insertMode} INTO template_exercises (
          id, template_id, exercise_id, order_index, target_sets, target_rep_min, target_rep_max, rest_seconds, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        te.id,
        te.templateId,
        te.exerciseId,
        te.orderIndex,
        te.targetSets,
        te.targetRepMin,
        te.targetRepMax,
        te.restSeconds,
        te.notes ?? ''
      );
    }

    for (const wk of payload.data.workouts) {
      const res = await db.runAsync(
        `${insertMode} INTO workouts (
          id, name, date, started_at, completed_at, duration_seconds, status, notes, template_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        wk.id,
        wk.name,
        wk.date,
        wk.startedAt,
        wk.completedAt ?? null,
        wk.durationSeconds ?? 0,
        wk.status,
        wk.notes ?? '',
        wk.templateId ?? null,
        wk.createdAt ?? new Date().toISOString(),
        wk.updatedAt ?? new Date().toISOString()
      );
      if (mode === 'merge' && res.changes === 0) skippedRecords += 1;
    }

    for (const we of payload.data.workoutExercises) {
      await db.runAsync(
        `${insertMode} INTO workout_exercises (
          id, workout_id, exercise_id, order_index, target_sets, target_rep_min, target_rep_max, rest_seconds, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        we.id,
        we.workoutId,
        we.exerciseId,
        we.orderIndex,
        we.targetSets,
        we.targetRepMin,
        we.targetRepMax,
        we.restSeconds,
        we.notes ?? '',
        we.createdAt ?? new Date().toISOString()
      );
    }

    for (const s of payload.data.exerciseSets) {
      await db.runAsync(
        `${insertMode} INTO exercise_sets (
          id, workout_exercise_id, set_number, weight_kg, reps, rpe, duration_seconds, rest_seconds, completed, is_warmup, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        s.id,
        s.workoutExerciseId,
        s.setNumber,
        s.weightKg ?? null,
        s.reps ?? null,
        s.rpe ?? null,
        s.durationSeconds ?? null,
        s.restSeconds ?? null,
        s.completed ? 1 : 0,
        s.isWarmup ? 1 : 0,
        s.notes ?? '',
        s.createdAt ?? new Date().toISOString(),
        s.updatedAt ?? new Date().toISOString()
      );
    }

    for (const setting of payload.data.userSettings) {
      await db.runAsync(
        `${insertMode} INTO user_settings (key, value, updated_at) VALUES (?, ?, ?)`,
        setting.key,
        setting.value,
        setting.updatedAt ?? new Date().toISOString()
      );
    }
  });

  // Restore photos outside SQLite transaction (filesystem I/O)
  for (const photo of payload.data.exercisePhotos ?? []) {
    if (!photo.base64Data) continue;
    const saved = await restorePhotoFromBase64(photo.fileName, photo.base64Data);
    if (saved) {
      await db.runAsync(
        `INSERT OR IGNORE INTO exercise_photos (id, exercise_id, local_uri, file_name, is_primary, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        photo.id,
        photo.exerciseId,
        saved.localUri,
        saved.fileName,
        photo.isPrimary ? 1 : 0,
        photo.createdAt ?? new Date().toISOString()
      );
      restoredPhotos += 1;
    }
  }

  // Recompute PRs cleanly from imported completed sets
  const allEx = await db.getAllAsync<{ id: string }>('SELECT id FROM exercises');
  for (const ex of allEx) {
    await recomputePersonalRecordsForExercise(db, ex.id);
  }

  return { restoredPhotos, skippedRecords };
}

export async function clearAllAppData(db: SQLiteDatabase): Promise<void> {
  await clearAllLocalPhotos();
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM personal_records;
      DELETE FROM exercise_sets;
      DELETE FROM workout_exercises;
      DELETE FROM workouts;
      DELETE FROM template_exercises;
      DELETE FROM workout_templates;
      DELETE FROM exercise_photos;
      DELETE FROM exercises;
      DELETE FROM user_settings;
    `);
  });
  await seedDefaultsIfEmpty(db);
}
