export type MuscleGroup =
  | 'Chest'
  | 'Back'
  | 'Shoulders'
  | 'Biceps'
  | 'Triceps'
  | 'Forearms'
  | 'Quadriceps'
  | 'Hamstrings'
  | 'Glutes'
  | 'Calves'
  | 'Abs';

export type EquipmentType =
  | 'Barbell'
  | 'Dumbbell'
  | 'Cable'
  | 'Machine'
  | 'Bodyweight'
  | 'Kettlebell'
  | 'Band'
  | 'Smith Machine'
  | 'Other';

export type ExerciseCategory =
  | 'Compound'
  | 'Isolation'
  | 'Core'
  | 'Carry'
  | 'Cardio';

export type WeightUnit = 'kg' | 'lb';
export type ThemeMode = 'dark' | 'light' | 'system';
export type WorkoutStatus = 'in_progress' | 'completed';
export type TimeframeKey = '7d' | '30d' | '3m' | '6m' | 'all';

export type RecordType =
  | 'max_weight'
  | 'best_e1rm'
  | 'max_reps'
  | 'max_volume'
  | 'max_duration';

export const MUSCLE_GROUPS: MuscleGroup[] = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Forearms',
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Abs',
];

export const LOWER_BODY_MUSCLES: MuscleGroup[] = [
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Calves',
];

export const EQUIPMENT_TYPES: EquipmentType[] = [
  'Barbell',
  'Dumbbell',
  'Cable',
  'Machine',
  'Bodyweight',
  'Kettlebell',
  'Band',
  'Smith Machine',
  'Other',
];

export const EXERCISE_CATEGORIES: ExerciseCategory[] = [
  'Compound',
  'Isolation',
  'Core',
  'Carry',
  'Cardio',
];

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  secondaryMuscleGroup: MuscleGroup | null;
  category: ExerciseCategory;
  equipment: EquipmentType;
  description: string;
  isCustom: boolean;
  isBodyweight: boolean;
  isTimeBased: boolean;
  photoUri?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExercisePhoto {
  id: string;
  exerciseId: string;
  localUri: string;
  fileName: string;
  isPrimary: boolean;
  createdAt: string;
}

export interface Workout {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD local date
  startedAt: string; // ISO
  completedAt: string | null; // ISO
  durationSeconds: number;
  status: WorkoutStatus;
  notes: string;
  templateId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkoutExercise {
  id: string;
  workoutId: string;
  exerciseId: string;
  orderIndex: number;
  targetSets: number;
  targetRepMin: number;
  targetRepMax: number;
  restSeconds: number;
  notes: string;
  createdAt: string;
  exercise?: Exercise;
  sets?: ExerciseSet[];
}

export interface ExerciseSet {
  id: string;
  workoutExerciseId: string;
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  rpe: number | null;
  durationSeconds: number | null;
  restSeconds: number | null;
  completed: boolean;
  isWarmup: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkoutDetail extends Workout {
  exercises: (WorkoutExercise & {
    exercise: Exercise;
    sets: ExerciseSet[];
  })[];
}

export interface WorkoutSummary extends Workout {
  exerciseCount: number;
  completedSets: number;
  totalSets: number;
  totalVolumeKg: number;
  hasOnlyBodyweight: boolean;
  exerciseNames: string[];
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  description: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
  exercises?: TemplateExercise[];
}

export interface TemplateExercise {
  id: string;
  templateId: string;
  exerciseId: string;
  orderIndex: number;
  targetSets: number;
  targetRepMin: number;
  targetRepMax: number;
  restSeconds: number;
  notes: string;
  exercise?: Exercise;
}

export interface PersonalRecord {
  id: string;
  exerciseId: string;
  exerciseName?: string;
  recordType: RecordType;
  value: number;
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  workoutId: string | null;
  setId: string | null;
  achievedAt: string;
}

export interface UserSettings {
  displayName: string;
  weightUnit: WeightUnit;
  defaultRestSeconds: number;
  defaultRpeEnabled: boolean;
  defaultRpe: number;
  theme: ThemeMode;
  coachRepMin: number;
  coachRepMax: number;
  coachIncrementKgUpper: number;
  coachIncrementKgLower: number;
  coachTargetRpeCeiling: number;
  remindersEnabled: boolean;
  reminderTime: string; // HH:MM
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  displayName: 'Athlete',
  weightUnit: 'kg',
  defaultRestSeconds: 90,
  defaultRpeEnabled: true,
  defaultRpe: 8,
  theme: 'dark',
  coachRepMin: 8,
  coachRepMax: 12,
  coachIncrementKgUpper: 2.5,
  coachIncrementKgLower: 5,
  coachTargetRpeCeiling: 8.5,
  remindersEnabled: false,
  reminderTime: '18:00',
};

export interface ExerciseSessionSnapshot {
  workoutId: string;
  workoutName: string;
  date: string; // YYYY-MM-DD
  sets: ExerciseSet[];
}

export type CoachTrend =
  | 'improving'
  | 'plateau'
  | 'declining'
  | 'steady'
  | 'new_exercise'
  | 'insufficient_data';

export interface CoachTargetSuggestion {
  label: string;
  weightKg: number | null;
  repsMin: number;
  repsMax: number;
  durationSeconds: number | null;
  action: 'increase_weight' | 'increase_reps' | 'hold' | 'deload_check' | 'baseline';
}

export interface CoachInsight {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: MuscleGroup;
  isBodyweight: boolean;
  isTimeBased: boolean;
  trend: CoachTrend;
  sessionCount: number;
  confirmedPr: {
    label: string;
    weightKg: number | null;
    reps: number | null;
    durationSeconds: number | null;
    date: string;
  } | null;
  calculatedEstimate: {
    e1rmKg: number;
    basis: string;
  } | null;
  suggestedTarget: CoachTargetSuggestion;
  summary: string;
  explanation: string;
  avgRecentRpe: number | null;
  recentBestWeightKg: number | null;
  recentBestReps: number | null;
  recentBestDuration: number | null;
}

export interface ConsistencyInsight {
  id: string;
  title: string;
  detail: string;
  tone: 'positive' | 'neutral' | 'warning';
}

export interface BackupPayload {
  schemaVersion: number;
  app: 'GymLog';
  exportedAt: string;
  includePhotos: boolean;
  data: {
    exercises: Omit<Exercise, 'photoUri'>[];
    exercisePhotos: (ExercisePhoto & { base64Data?: string })[];
    workouts: Workout[];
    workoutExercises: Omit<WorkoutExercise, 'exercise' | 'sets'>[];
    exerciseSets: ExerciseSet[];
    workoutTemplates: Omit<WorkoutTemplate, 'exercises'>[];
    templateExercises: Omit<TemplateExercise, 'exercise'>[];
    personalRecords: PersonalRecord[];
    userSettings: { key: string; value: string; updatedAt: string }[];
  };
}
