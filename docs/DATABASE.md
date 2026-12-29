# GymLog Database Architecture

GymLog stores all user data locally on the Android device using **Expo SQLite** (`gymlog.db`) with `PRAGMA journal_mode = WAL;` and `PRAGMA foreign_keys = ON;`.

Large image binaries are **never** stored inside SQLite. Exercise photos are copied into app-managed persistent local storage under `Paths.document/exercise-photos/`, and SQLite stores only the file reference metadata.

## Entity Relationship Diagram

```mermaid
erDiagram
    EXERCISES ||--o{ EXERCISE_PHOTOS : has
    EXERCISES ||--o{ WORKOUT_EXERCISES : logged_in
    EXERCISES ||--o{ TEMPLATE_EXERCISES : used_in
    EXERCISES ||--o{ PERSONAL_RECORDS : achieves

    WORKOUT_TEMPLATES ||--o{ TEMPLATE_EXERCISES : contains
    WORKOUT_TEMPLATES ||--o{ WORKOUTS : instantiates

    WORKOUTS ||--o{ WORKOUT_EXERCISES : contains
    WORKOUT_EXERCISES ||--o{ EXERCISE_SETS : records

    WORKOUTS ||--o{ PERSONAL_RECORDS : source
    EXERCISE_SETS ||--o{ PERSONAL_RECORDS : best_set
```

## Tables

| Table | Purpose | Key Constraints |
|---|---|---|
| `exercises` | Default (37) + user-created exercises across 11 muscle groups | `PK(id)`, `is_bodyweight`, `is_time_based`, `is_custom` |
| `exercise_photos` | Local file URI metadata for camera/gallery photos | `PK(id)`, `FK(exercise_id) ON DELETE CASCADE` |
| `workout_templates` | Default 6 splits (`Push`, `Pull`, `Legs`, `Upper Body`, `Lower Body`, `Full Body`) + custom templates | `PK(id)`, `is_default` |
| `template_exercises` | Ordered exercise list & targets inside templates | `PK(id)`, `FK(template_id) CASCADE`, `FK(exercise_id) CASCADE` |
| `workouts` | Workout sessions (`in_progress` or `completed`) | `PK(id)`, `FK(template_id) SET NULL`, local `YYYY-MM-DD` date |
| `workout_exercises` | Ordered exercises inside a workout session | `PK(id)`, `FK(workout_id) CASCADE`, `FK(exercise_id) CASCADE` |
| `exercise_sets` | Individual sets with canonical `weight_kg`, `reps`, `rpe`, `duration_seconds`, `rest_seconds`, `completed`, `is_warmup` | `PK(id)`, `FK(workout_exercise_id) CASCADE` |
| `personal_records` | Recomputed confirmed PRs (`max_weight`, `max_reps`, `max_volume`, `max_duration`) and Epley `best_e1rm` estimate | `PK(id)`, `FK(exercise_id) CASCADE`, `FK(workout_id) SET NULL`, `FK(set_id) SET NULL` |
| `user_settings` | Key/value JSON preferences (display name, unit, rest timer, theme, coach rules) | `PK(key)` |

## Canonical Weight Storage

Weights are **always stored in kilograms (`weight_kg`)** inside SQLite regardless of the active display unit (`kg` or `lb`). Switching units in Profile converts values cleanly for display and input without rounding drift.

## Indexes

- `idx_exercises_muscle`, `idx_exercises_equipment`
- `idx_exercise_photos_exercise`
- `idx_template_exercises_template(template_id, order_index)`
- `idx_workouts_date(date DESC)`, `idx_workouts_status`
- `idx_workout_exercises_workout(workout_id, order_index)`, `idx_workout_exercises_exercise`
- `idx_exercise_sets_we(workout_exercise_id, set_number)`
- `idx_personal_records_exercise(exercise_id, record_type)`

## Migrations & Transactions

- Schema version is tracked with SQLite `PRAGMA user_version`.
- `initializeDatabase()` applies pending schema changes inside `db.withTransactionAsync(...)` alongside updating `PRAGMA user_version`, so partial migrations roll back cleanly.
- If `user_version` is newer than the app supports, initialization surfaces a clear error rather than wiping data.
- Default exercises, templates, and settings seed idempotently (`INSERT OR IGNORE`) only when tables are empty. **No fabricated workout records are ever inserted.**

## Backup Format (JSON v1)

Exported backups contain `schemaVersion: 1`, `app: "GymLog"`, `exportedAt`, `includePhotos`, and all normalized table arrays. Optional photo bundling encodes files ≤ 1.5 MB as base64 and restores them back into `Paths.document/exercise-photos/` using a pure-TypeScript decoder.
