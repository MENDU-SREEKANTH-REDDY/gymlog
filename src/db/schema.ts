import type { SQLiteDatabase } from 'expo-sqlite';
import { DEFAULT_USER_SETTINGS } from '../types/models';
import { generateId } from '../utils/id';
import { SEED_EXERCISES, SEED_TEMPLATES } from './seedData';

export const DATABASE_NAME = 'gymlog.db';
export const CURRENT_SCHEMA_VERSION = 1;

export async function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  // Connection pragmas must run outside a transaction.
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (row === null) {
    throw new Error('Unable to inspect SQLite database version.');
  }

  if (row.user_version > CURRENT_SCHEMA_VERSION) {
    throw new Error(
      `Database schema version (${row.user_version}) is newer than this version of GymLog supports.`
    );
  }

  if (row.user_version < CURRENT_SCHEMA_VERSION) {
    await db.withTransactionAsync(async () => {
      if (row.user_version < 1) {
        await createSchemaV1(db);
      }
      await db.execAsync(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION}`);
    });
  }

  // Ensure baseline exercises/templates/settings exist if database is fresh.
  await seedDefaultsIfEmpty(db);
}

async function createSchemaV1(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS exercises (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      muscle_group TEXT NOT NULL,
      secondary_muscle_group TEXT,
      category TEXT NOT NULL,
      equipment TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_custom INTEGER NOT NULL DEFAULT 0,
      is_bodyweight INTEGER NOT NULL DEFAULT 0,
      is_time_based INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exercise_photos (
      id TEXT PRIMARY KEY NOT NULL,
      exercise_id TEXT NOT NULL,
      local_uri TEXT NOT NULL,
      file_name TEXT NOT NULL,
      is_primary INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (exercise_id) REFERENCES exercises(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workout_templates (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS template_exercises (
      id TEXT PRIMARY KEY NOT NULL,
      template_id TEXT NOT NULL,
      exercise_id TEXT NOT NULL,
      order_index INTEGER NOT NULL,
      target_sets INTEGER NOT NULL DEFAULT 3,
      target_rep_min INTEGER NOT NULL DEFAULT 8,
      target_rep_max INTEGER NOT NULL DEFAULT 12,
      rest_seconds INTEGER NOT NULL DEFAULT 90,
      notes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (template_id) REFERENCES workout_templates(id) ON DELETE CASCADE,
      FOREIGN KEY (exercise_id) REFERENCES exercises(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workouts (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      date TEXT NOT NULL,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'in_progress',
      notes TEXT NOT NULL DEFAULT '',
      template_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (template_id) REFERENCES workout_templates(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS workout_exercises (
      id TEXT PRIMARY KEY NOT NULL,
      workout_id TEXT NOT NULL,
      exercise_id TEXT NOT NULL,
      order_index INTEGER NOT NULL,
      target_sets INTEGER NOT NULL DEFAULT 3,
      target_rep_min INTEGER NOT NULL DEFAULT 8,
      target_rep_max INTEGER NOT NULL DEFAULT 12,
      rest_seconds INTEGER NOT NULL DEFAULT 90,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (workout_id) REFERENCES workouts(id) ON DELETE CASCADE,
      FOREIGN KEY (exercise_id) REFERENCES exercises(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS exercise_sets (
      id TEXT PRIMARY KEY NOT NULL,
      workout_exercise_id TEXT NOT NULL,
      set_number INTEGER NOT NULL,
      weight_kg REAL,
      reps INTEGER,
      rpe REAL,
      duration_seconds INTEGER,
      rest_seconds INTEGER,
      completed INTEGER NOT NULL DEFAULT 0,
      is_warmup INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (workout_exercise_id) REFERENCES workout_exercises(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS personal_records (
      id TEXT PRIMARY KEY NOT NULL,
      exercise_id TEXT NOT NULL,
      record_type TEXT NOT NULL,
      value REAL NOT NULL,
      weight_kg REAL,
      reps INTEGER,
      duration_seconds INTEGER,
      workout_id TEXT,
      set_id TEXT,
      achieved_at TEXT NOT NULL,
      FOREIGN KEY (exercise_id) REFERENCES exercises(id) ON DELETE CASCADE,
      FOREIGN KEY (workout_id) REFERENCES workouts(id) ON DELETE SET NULL,
      FOREIGN KEY (set_id) REFERENCES exercise_sets(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_exercises_muscle ON exercises(muscle_group);
    CREATE INDEX IF NOT EXISTS idx_exercises_equipment ON exercises(equipment);
    CREATE INDEX IF NOT EXISTS idx_exercise_photos_exercise ON exercise_photos(exercise_id);
    CREATE INDEX IF NOT EXISTS idx_template_exercises_template ON template_exercises(template_id, order_index);
    CREATE INDEX IF NOT EXISTS idx_workouts_date ON workouts(date DESC);
    CREATE INDEX IF NOT EXISTS idx_workouts_status ON workouts(status);
    CREATE INDEX IF NOT EXISTS idx_workout_exercises_workout ON workout_exercises(workout_id, order_index);
    CREATE INDEX IF NOT EXISTS idx_workout_exercises_exercise ON workout_exercises(exercise_id);
    CREATE INDEX IF NOT EXISTS idx_exercise_sets_we ON exercise_sets(workout_exercise_id, set_number);
    CREATE INDEX IF NOT EXISTS idx_personal_records_exercise ON personal_records(exercise_id, record_type);
  `);
}

export async function seedDefaultsIfEmpty(db: SQLiteDatabase): Promise<void> {
  const now = new Date().toISOString();

  const exCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM exercises');
  if (!exCount || exCount.count === 0) {
    await db.withTransactionAsync(async () => {
      const stmt = await db.prepareAsync(`
        INSERT OR IGNORE INTO exercises (
          id, name, muscle_group, secondary_muscle_group, category, equipment,
          description, is_custom, is_bodyweight, is_time_based, created_at, updated_at
        ) VALUES ($id, $name, $mg, $smg, $cat, $eq, $desc, 0, $bw, $tb, $now, $now)
      `);
      try {
        for (const ex of SEED_EXERCISES) {
          await stmt.executeAsync({
            $id: ex.id,
            $name: ex.name,
            $mg: ex.muscleGroup,
            $smg: ex.secondaryMuscleGroup,
            $cat: ex.category,
            $eq: ex.equipment,
            $desc: ex.description,
            $bw: ex.isBodyweight ? 1 : 0,
            $tb: ex.isTimeBased ? 1 : 0,
            $now: now,
          });
        }
      } finally {
        await stmt.finalizeAsync();
      }
    });
  }

  const tplCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM workout_templates');
  if (!tplCount || tplCount.count === 0) {
    await db.withTransactionAsync(async () => {
      for (const tpl of SEED_TEMPLATES) {
        await db.runAsync(
          `INSERT OR IGNORE INTO workout_templates (id, name, description, is_default, created_at, updated_at)
           VALUES (?, ?, ?, 1, ?, ?)`,
          tpl.id,
          tpl.name,
          tpl.description,
          now,
          now
        );
        for (let i = 0; i < tpl.exercises.length; i++) {
          const item = tpl.exercises[i];
          await db.runAsync(
            `INSERT OR IGNORE INTO template_exercises (
              id, template_id, exercise_id, order_index, target_sets, target_rep_min, target_rep_max, rest_seconds, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '')`,
            generateId('tex'),
            tpl.id,
            item.exerciseId,
            i,
            item.targetSets,
            item.targetRepMin,
            item.targetRepMax,
            item.restSeconds
          );
        }
      }
    });
  }

  const settingsCount = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM user_settings');
  if (!settingsCount || settingsCount.count === 0) {
    await db.withTransactionAsync(async () => {
      const entries = Object.entries(DEFAULT_USER_SETTINGS);
      for (const [key, value] of entries) {
        await db.runAsync(
          `INSERT OR IGNORE INTO user_settings (key, value, updated_at) VALUES (?, ?, ?)`,
          key,
          JSON.stringify(value),
          now
        );
      }
    });
  }
}
