import assert from 'node:assert/strict';
import test from 'node:test';

import {
  calculateEstimated1RM,
  calculateMuscleFrequency,
  calculateSetVolumeKg,
  calculateWorkoutStreak,
  countWorkoutsThisWeek,
  formatClock,
  formatDuration,
  getTimeframeStartDate,
  getWeeklyFrequencySeries,
} from '../.test-dist/domain/calculations.js';
import {
  displayWeightToKg,
  formatVolume,
  formatWeight,
  kgToDisplayWeight,
  parseDecimalInput,
  parseIntInput,
  parseRpeInput,
} from '../.test-dist/domain/units.js';
import { evaluateExerciseSetRecords } from '../.test-dist/domain/personalRecords.js';
import {
  analyzeExerciseProgression,
  buildConsistencyInsights,
} from '../.test-dist/domain/strengthCoach.js';
import { validateBackupJson } from '../.test-dist/domain/backup.js';

const DEFAULT_COACH_SETTINGS = {
  weightUnit: 'kg',
  coachRepMin: 8,
  coachRepMax: 12,
  coachIncrementKgUpper: 2.5,
  coachIncrementKgLower: 5,
  coachTargetRpeCeiling: 8.5,
};

function makeSet(overrides) {
  return {
    id: overrides.id ?? 's1',
    workoutExerciseId: 'we1',
    setNumber: overrides.setNumber ?? 1,
    weightKg: overrides.weightKg ?? null,
    reps: overrides.reps ?? null,
    rpe: overrides.rpe ?? null,
    durationSeconds: overrides.durationSeconds ?? null,
    restSeconds: 90,
    completed: overrides.completed ?? true,
    isWarmup: overrides.isWarmup ?? false,
    notes: '',
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:00:00Z',
  };
}

// =========================================================================
// UNITS & INPUT PARSING
// =========================================================================

test('units: kg to lb conversion and round-trip stability', () => {
  assert.equal(kgToDisplayWeight(100, 'kg'), 100);
  assert.equal(kgToDisplayWeight(100, 'lb'), 220.5);
  const backKg = displayWeightToKg(220.5, 'lb');
  assert.ok(Math.abs(backKg - 100) < 0.05);
  assert.equal(formatWeight(32.5, 'kg'), '32.5 kg');
  assert.equal(formatWeight(null, 'kg'), '—');
  assert.equal(formatVolume(12500, 'kg'), '12.5k kg');
});

test('units: safe input parsers handle commas, blanks, and invalid values', () => {
  assert.equal(parseDecimalInput('32,5'), 32.5);
  assert.equal(parseDecimalInput(''), null);
  assert.equal(parseDecimalInput('-10'), null);
  assert.equal(parseDecimalInput('abc'), null);
  assert.equal(parseIntInput('12'), 12);
  assert.equal(parseIntInput('12.5'), null);
  assert.equal(parseRpeInput('8.5'), 8.5);
  assert.equal(parseRpeInput('11'), null);
  assert.equal(parseRpeInput('0.5'), null);
});

// =========================================================================
// CALCULATIONS
// =========================================================================

test('calculations: volume ignores warmups, incomplete sets, and bodyweight', () => {
  assert.equal(calculateSetVolumeKg(makeSet({ weightKg: 60, reps: 10 }), false), 600);
  assert.equal(calculateSetVolumeKg(makeSet({ weightKg: 60, reps: 10, isWarmup: true }), false), 0);
  assert.equal(calculateSetVolumeKg(makeSet({ weightKg: 60, reps: 10, completed: false }), false), 0);
  assert.equal(calculateSetVolumeKg(makeSet({ weightKg: 60, reps: 10 }), true), 0);
});

test('calculations: Epley e1RM avoids misleading estimates', () => {
  assert.equal(calculateEstimated1RM(100, 1, false), 100);
  assert.equal(calculateEstimated1RM(60, 10, false), 80);
  assert.equal(calculateEstimated1RM(60, 15, false), null); // >12 reps excluded
  assert.equal(calculateEstimated1RM(60, 10, true), null); // bodyweight excluded
  assert.equal(calculateEstimated1RM(null, 8, false), null);
});

test('calculations: streak and weekly frequency respect local dates', () => {
  const now = new Date(2026, 11, 28, 12, 0, 0); // Mon Dec 28, 2026
  const dates = ['2026-12-28', '2026-12-27', '2026-12-27', '2026-12-26', '2026-12-24'];
  assert.equal(calculateWorkoutStreak(dates, now), 3);
  assert.equal(countWorkoutsThisWeek(dates, now), 1);

  const staleDates = ['2026-12-20', '2026-12-19'];
  assert.equal(calculateWorkoutStreak(staleDates, now), 0);

  const series = getWeeklyFrequencySeries(dates, 4, now);
  assert.equal(series.length, 4);
  assert.equal(series[3].count, 1);
  assert.equal(series[2].count, 4);
});

test('calculations: muscle frequency credits secondary muscles at 0.5x', () => {
  const freq = calculateMuscleFrequency([
    { exercise: { muscleGroup: 'Chest', secondaryMuscleGroup: 'Triceps' }, completedSets: 4 },
    { exercise: { muscleGroup: 'Triceps', secondaryMuscleGroup: null }, completedSets: 3 },
  ]);
  assert.deepEqual(freq, [
    { muscleGroup: 'Triceps', sets: 5 },
    { muscleGroup: 'Chest', sets: 4 },
  ]);
});

test('calculations: timeframe start dates and clock formatting', () => {
  const now = new Date(2026, 11, 28, 12, 0, 0);
  assert.equal(getTimeframeStartDate('all', now), null);
  assert.equal(getTimeframeStartDate('7d', now), '2026-12-22');
  assert.equal(formatDuration(3660), '1h 1m');
  assert.equal(formatDuration(95), '1m');
  assert.equal(formatClock(95), '01:35');
});

// =========================================================================
// PERSONAL RECORDS
// =========================================================================

test('personalRecords: detects confirmed PRs and skips warmup/incomplete', () => {
  const sets = [
    { ...makeSet({ id: 'w1', weightKg: 100, reps: 5, isWarmup: true }), workoutId: 'wk1', workoutDate: '2026-12-01' },
    { ...makeSet({ id: 'i1', weightKg: 120, reps: 5, completed: false }), workoutId: 'wk1', workoutDate: '2026-12-01' },
    { ...makeSet({ id: 's1', weightKg: 30, reps: 10 }), workoutId: 'wk1', workoutDate: '2026-12-01' },
    { ...makeSet({ id: 's2', weightKg: 32.5, reps: 8 }), workoutId: 'wk2', workoutDate: '2026-12-08' },
  ];
  const prs = evaluateExerciseSetRecords({ isBodyweight: false, isTimeBased: false }, sets);
  const byType = Object.fromEntries(prs.map((p) => [p.recordType, p]));

  assert.equal(byType.max_weight.value, 32.5);
  assert.equal(byType.max_reps.value, 10);
  assert.equal(byType.max_volume.value, 300);
  assert.ok(byType.best_e1rm.value > 40);
});

test('personalRecords: handles time-based and bodyweight exercises accurately', () => {
  const plankSets = [
    { ...makeSet({ id: 'p1', durationSeconds: 45 }), workoutId: 'wk1', workoutDate: '2026-12-01' },
    { ...makeSet({ id: 'p2', durationSeconds: 70 }), workoutId: 'wk2', workoutDate: '2026-12-05' },
  ];
  const prs = evaluateExerciseSetRecords({ isBodyweight: true, isTimeBased: true }, plankSets);
  assert.equal(prs.length, 1);
  assert.equal(prs[0].recordType, 'max_duration');
  assert.equal(prs[0].value, 70);
});

// =========================================================================
// STRENGTH COACH
// =========================================================================

test('coach: empty and single session return baseline insights without fabricating trends', () => {
  const ex = { id: 'bp', name: 'Bench Press', muscleGroup: 'Chest', isBodyweight: false, isTimeBased: false };
  const empty = analyzeExerciseProgression(ex, [], DEFAULT_COACH_SETTINGS);
  assert.equal(empty.trend, 'insufficient_data');
  assert.equal(empty.confirmedPr, null);

  const single = analyzeExerciseProgression(
    ex,
    [{ workoutId: 'w1', workoutName: 'Push', date: '2026-12-01', sets: [makeSet({ weightKg: 30, reps: 10 })] }],
    DEFAULT_COACH_SETTINGS
  );
  assert.equal(single.trend, 'new_exercise');
  assert.equal(single.confirmedPr?.label, '30 kg × 10');
});

test('coach: suggests small weight increase when all working sets hit repMax at acceptable RPE', () => {
  const ex = { id: 'bp', name: 'Bench Press', muscleGroup: 'Chest', isBodyweight: false, isTimeBased: false };
  const sessions = [
    {
      workoutId: 'w1',
      workoutName: 'Push',
      date: '2026-12-01',
      sets: [makeSet({ weightKg: 30, reps: 10, rpe: 8 }), makeSet({ id: 's2', weightKg: 30, reps: 10, rpe: 8 })],
    },
    {
      workoutId: 'w2',
      workoutName: 'Push',
      date: '2026-12-08',
      sets: [makeSet({ weightKg: 30, reps: 12, rpe: 8 }), makeSet({ id: 's2', weightKg: 30, reps: 12, rpe: 8 })],
    },
  ];
  const res = analyzeExerciseProgression(ex, sessions, DEFAULT_COACH_SETTINGS);
  assert.equal(res.trend, 'improving');
  assert.equal(res.suggestedTarget.action, 'increase_weight');
  assert.equal(res.suggestedTarget.weightKg, 32.5);
});

test('coach: holds load when hit repMax but RPE exceeds ceiling', () => {
  const ex = { id: 'bp', name: 'Bench Press', muscleGroup: 'Chest', isBodyweight: false, isTimeBased: false };
  const sessions = [
    {
      workoutId: 'w1',
      workoutName: 'Push',
      date: '2026-12-01',
      sets: [makeSet({ weightKg: 40, reps: 12, rpe: 9.5 })],
    },
    {
      workoutId: 'w2',
      workoutName: 'Push',
      date: '2026-12-08',
      sets: [makeSet({ weightKg: 40, reps: 12, rpe: 9.5 })],
    },
  ];
  const res = analyzeExerciseProgression(ex, sessions, DEFAULT_COACH_SETTINGS);
  assert.equal(res.suggestedTarget.action, 'hold');
  assert.equal(res.suggestedTarget.weightKg, 40);
});

test('coach: detects plateau across 3 flat sessions and repeated decline', () => {
  const ex = { id: 'sq', name: 'Back Squat', muscleGroup: 'Quadriceps', isBodyweight: false, isTimeBased: false };
  const plateauSessions = [
    { workoutId: 'w1', workoutName: 'Legs', date: '2026-12-01', sets: [makeSet({ weightKg: 60, reps: 8 })] },
    { workoutId: 'w2', workoutName: 'Legs', date: '2026-12-08', sets: [makeSet({ weightKg: 60, reps: 8 })] },
    { workoutId: 'w3', workoutName: 'Legs', date: '2026-12-15', sets: [makeSet({ weightKg: 60, reps: 8 })] },
  ];
  const plateau = analyzeExerciseProgression(ex, plateauSessions, DEFAULT_COACH_SETTINGS);
  assert.equal(plateau.trend, 'plateau');

  const declineSessions = [
    { workoutId: 'w1', workoutName: 'Legs', date: '2026-12-01', sets: [makeSet({ weightKg: 60, reps: 10 })] },
    { workoutId: 'w2', workoutName: 'Legs', date: '2026-12-08', sets: [makeSet({ weightKg: 60, reps: 9 })] },
    { workoutId: 'w3', workoutName: 'Legs', date: '2026-12-15', sets: [makeSet({ weightKg: 60, reps: 7 })] },
  ];
  const decline = analyzeExerciseProgression(ex, declineSessions, DEFAULT_COACH_SETTINGS);
  assert.equal(decline.trend, 'declining');
  assert.equal(decline.suggestedTarget.action, 'deload_check');
});

test('coach: consistency insights reflect empty and active states truthfully', () => {
  const empty = buildConsistencyInsights([], null, 8.5);
  assert.equal(empty[0].id, 'empty_history');

  const now = new Date(2026, 11, 28, 12, 0, 0);
  const active = buildConsistencyInsights(
    ['2026-12-28', '2026-12-27', '2026-12-26'],
    9.2,
    8.5,
    now
  );
  assert.ok(active.some((i) => i.id === 'streak'));
  assert.ok(active.some((i) => i.id === 'high_rpe'));
});

// =========================================================================
// BACKUP VALIDATION
// =========================================================================

test('backup: validates proper GymLog backups and rejects invalid payloads', () => {
  assert.equal(validateBackupJson('').valid, false);
  assert.equal(validateBackupJson('{bad').valid, false);
  assert.equal(validateBackupJson(JSON.stringify({ app: 'OtherApp' })).valid, false);
  assert.equal(validateBackupJson(JSON.stringify({ app: 'GymLog', schemaVersion: 99, data: {} })).valid, false);

  const valid = {
    schemaVersion: 1,
    app: 'GymLog',
    exportedAt: '2026-12-28T10:00:00Z',
    includePhotos: false,
    data: {
      exercises: [{ id: 'ex_1', name: 'Bench Press' }],
      exercisePhotos: [],
      workouts: [{ id: 'wk_1', name: 'Push' }],
      workoutExercises: [{ id: 'we_1' }],
      exerciseSets: [{ id: 's_1' }],
      workoutTemplates: [{ id: 'tpl_1' }],
      templateExercises: [],
      personalRecords: [],
      userSettings: [],
    },
  };
  const res = validateBackupJson(JSON.stringify(valid));
  assert.equal(res.valid, true);
  assert.equal(res.summary?.workouts, 1);
  assert.equal(res.summary?.exercises, 1);
});
