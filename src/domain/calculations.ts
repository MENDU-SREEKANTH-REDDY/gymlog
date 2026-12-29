import {
  Exercise,
  ExerciseSet,
  MuscleGroup,
  TimeframeKey,
  WorkoutDetail,
} from '../types/models';

export function calculateSetVolumeKg(
  set: Pick<ExerciseSet, 'weightKg' | 'reps' | 'completed' | 'isWarmup'>,
  isBodyweight: boolean
): number {
  if (!set.completed || set.isWarmup || isBodyweight) return 0;
  if (
    set.weightKg === null ||
    set.reps === null ||
    !Number.isFinite(set.weightKg) ||
    !Number.isFinite(set.reps) ||
    set.weightKg <= 0 ||
    set.reps <= 0
  ) {
    return 0;
  }
  return set.weightKg * set.reps;
}

/**
 * Epley estimated 1RM for working weighted sets.
 * Returns null for bodyweight exercises, >12 reps (where linear e1RM diverges sharply),
 * warmups, or invalid inputs so users never see misleading estimates.
 */
export function calculateEstimated1RM(
  weightKg: number | null,
  reps: number | null,
  isBodyweight = false
): number | null {
  if (isBodyweight) return null;
  if (
    weightKg === null ||
    reps === null ||
    !Number.isFinite(weightKg) ||
    !Number.isFinite(reps) ||
    weightKg <= 0 ||
    reps < 1 ||
    reps > 12
  ) {
    return null;
  }
  if (reps === 1) return Math.round(weightKg * 100) / 100;
  return Math.round(weightKg * (1 + reps / 30) * 100) / 100;
}

export function calculateWorkoutVolumeKg(detail: WorkoutDetail): {
  totalVolumeKg: number;
  hasOnlyBodyweight: boolean;
  completedSets: number;
  totalSets: number;
} {
  let totalVolumeKg = 0;
  let completedSets = 0;
  let totalSets = 0;
  let hasWeightedCompletedSet = false;

  for (const we of detail.exercises) {
    const isBw = Boolean(we.exercise?.isBodyweight);
    for (const s of we.sets) {
      totalSets += 1;
      if (s.completed) {
        completedSets += 1;
        if (!s.isWarmup && !isBw && (s.weightKg ?? 0) > 0 && (s.reps ?? 0) > 0) {
          hasWeightedCompletedSet = true;
          totalVolumeKg += calculateSetVolumeKg(s, isBw);
        }
      }
    }
  }

  return {
    totalVolumeKg: Math.round(totalVolumeKg * 100) / 100,
    hasOnlyBodyweight: completedSets > 0 && !hasWeightedCompletedSet,
    completedSets,
    totalSets,
  };
}

/** Format a Date into local YYYY-MM-DD (never UTC shifted). */
export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDate(dateStr: string): Date {
  const parts = dateStr.split('-').map((p) => parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return new Date();
  }
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
}

export function formatReadableDate(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  const today = toLocalDateString();
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = toLocalDateString(yesterdayDate);

  if (dateStr === today) return 'Today';
  if (dateStr === yesterday) return 'Yesterday';

  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0m';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getTimeframeStartDate(timeframe: TimeframeKey, now: Date = new Date()): string | null {
  if (timeframe === 'all') return null;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  switch (timeframe) {
    case '7d':
      d.setDate(d.getDate() - 6);
      break;
    case '30d':
      d.setDate(d.getDate() - 29);
      break;
    case '3m':
      d.setDate(d.getDate() - 89);
      break;
    case '6m':
      d.setDate(d.getDate() - 179);
      break;
  }
  return toLocalDateString(d);
}

/**
 * Consecutive active workout days ending today or yesterday.
 * Multiple workouts on the same day count as 1 day in the streak.
 */
export function calculateWorkoutStreak(
  completedDates: string[],
  now: Date = new Date()
): number {
  if (completedDates.length === 0) return 0;
  const uniqueDates = new Set(completedDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
  if (uniqueDates.size === 0) return 0;

  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  const todayStr = toLocalDateString(cursor);

  if (!uniqueDates.has(todayStr)) {
    cursor.setDate(cursor.getDate() - 1);
    const yesterdayStr = toLocalDateString(cursor);
    if (!uniqueDates.has(yesterdayStr)) {
      return 0;
    }
  }

  let streak = 0;
  while (uniqueDates.has(toLocalDateString(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Counts completed workouts in the current local Monday-Sunday week. */
export function countWorkoutsThisWeek(
  completedDates: string[],
  now: Date = new Date()
): number {
  const dayOfWeek = now.getDay(); // 0=Sun..6=Sat
  const offsetToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offsetToMonday, 0, 0, 0);
  const mondayStr = toLocalDateString(monday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 23, 59, 59);
  const sundayStr = toLocalDateString(sunday);

  return completedDates.filter((d) => d >= mondayStr && d <= sundayStr).length;
}

export function getWeeklyFrequencySeries(
  completedDates: string[],
  weeksCount = 8,
  now: Date = new Date()
): { label: string; count: number; weekStart: string }[] {
  const dayOfWeek = now.getDay();
  const offsetToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const currentMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offsetToMonday, 12, 0, 0);

  const buckets: { label: string; count: number; weekStart: string; weekEnd: string }[] = [];
  for (let i = weeksCount - 1; i >= 0; i--) {
    const start = new Date(currentMonday.getTime());
    start.setDate(start.getDate() - i * 7);
    const end = new Date(start.getTime());
    end.setDate(end.getDate() + 6);
    const startStr = toLocalDateString(start);
    const endStr = toLocalDateString(end);
    const label = `${start.getMonth() + 1}/${start.getDate()}`;
    buckets.push({ label, count: 0, weekStart: startStr, weekEnd: endStr });
  }

  for (const d of completedDates) {
    for (const b of buckets) {
      if (d >= b.weekStart && d <= b.weekEnd) {
        b.count += 1;
        break;
      }
    }
  }

  return buckets.map(({ label, count, weekStart }) => ({ label, count, weekStart }));
}

export function calculateMuscleFrequency(
  entries: { exercise: Pick<Exercise, 'muscleGroup' | 'secondaryMuscleGroup'>; completedSets: number }[]
): { muscleGroup: MuscleGroup; sets: number }[] {
  const map = new Map<MuscleGroup, number>();
  for (const entry of entries) {
    if (entry.completedSets <= 0) continue;
    const primary = entry.exercise.muscleGroup;
    map.set(primary, (map.get(primary) ?? 0) + entry.completedSets);
    if (entry.exercise.secondaryMuscleGroup) {
      const sec = entry.exercise.secondaryMuscleGroup;
      map.set(sec, (map.get(sec) ?? 0) + Math.round(entry.completedSets * 0.5 * 10) / 10);
    }
  }
  return Array.from(map.entries())
    .map(([muscleGroup, sets]) => ({ muscleGroup, sets: Math.round(sets * 10) / 10 }))
    .sort((a, b) => b.sets - a.sets);
}
