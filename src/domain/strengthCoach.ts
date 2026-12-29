import {
  CoachInsight,
  CoachTrend,
  ConsistencyInsight,
  Exercise,
  ExerciseSessionSnapshot,
  LOWER_BODY_MUSCLES,
  UserSettings,
  WeightUnit,
} from '../types/models';
import {
  calculateEstimated1RM,
  calculateSetVolumeKg,
  calculateWorkoutStreak,
  countWorkoutsThisWeek,
  formatDuration,
} from './calculations';
import { formatWeight, roundToStep } from './units';

interface SessionMetrics {
  workoutId: string;
  date: string;
  workingSets: number;
  bestWeightKg: number | null;
  bestRepsAtTopWeight: number | null;
  bestRepsOverall: number | null;
  bestDurationSeconds: number | null;
  bestE1rmKg: number | null;
  totalVolumeKg: number;
  avgRpe: number | null;
  hitRepMaxOnAllSets: boolean;
  hitRepMinOnAllSets: boolean;
}

function summarizeSession(
  snapshot: ExerciseSessionSnapshot,
  exercise: Pick<Exercise, 'isBodyweight' | 'isTimeBased'>,
  repMin: number,
  repMax: number
): SessionMetrics | null {
  const working = snapshot.sets.filter((s) => s.completed && !s.isWarmup);
  if (working.length === 0) return null;

  let bestWeightKg: number | null = null;
  let bestRepsAtTopWeight: number | null = null;
  let bestRepsOverall: number | null = null;
  let bestDurationSeconds: number | null = null;
  let bestE1rmKg: number | null = null;
  let totalVolumeKg = 0;

  const rpes: number[] = [];
  let setsWithReps = 0;
  let setsMeetingMax = 0;
  let setsMeetingMin = 0;

  for (const s of working) {
    if (s.rpe !== null && Number.isFinite(s.rpe)) {
      rpes.push(s.rpe);
    }

    if (s.durationSeconds !== null && s.durationSeconds > 0) {
      if (bestDurationSeconds === null || s.durationSeconds > bestDurationSeconds) {
        bestDurationSeconds = s.durationSeconds;
      }
    }

    if (s.reps !== null && s.reps > 0) {
      setsWithReps += 1;
      if (s.reps >= repMax) setsMeetingMax += 1;
      if (s.reps >= repMin) setsMeetingMin += 1;
      if (bestRepsOverall === null || s.reps > bestRepsOverall) {
        bestRepsOverall = s.reps;
      }
    }

    if (!exercise.isBodyweight && s.weightKg !== null && s.weightKg > 0) {
      if (
        bestWeightKg === null ||
        s.weightKg > bestWeightKg ||
        (s.weightKg === bestWeightKg && (s.reps ?? 0) > (bestRepsAtTopWeight ?? 0))
      ) {
        bestWeightKg = s.weightKg;
        bestRepsAtTopWeight = s.reps ?? 0;
      }
      totalVolumeKg += calculateSetVolumeKg(s, false);
      const e1rm = calculateEstimated1RM(s.weightKg, s.reps, false);
      if (e1rm !== null && (bestE1rmKg === null || e1rm > bestE1rmKg)) {
        bestE1rmKg = e1rm;
      }
    }
  }

  return {
    workoutId: snapshot.workoutId,
    date: snapshot.date,
    workingSets: working.length,
    bestWeightKg,
    bestRepsAtTopWeight,
    bestRepsOverall,
    bestDurationSeconds,
    bestE1rmKg,
    totalVolumeKg: Math.round(totalVolumeKg * 100) / 100,
    avgRpe: rpes.length > 0 ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10 : null,
    hitRepMaxOnAllSets: setsWithReps > 0 && setsMeetingMax === setsWithReps,
    hitRepMinOnAllSets: setsWithReps > 0 && setsMeetingMin === setsWithReps,
  };
}

function getScoreForMetric(m: SessionMetrics, isBodyweight: boolean, isTimeBased: boolean): number {
  if (isTimeBased) return m.bestDurationSeconds ?? 0;
  if (isBodyweight) return m.bestRepsOverall ?? 0;
  if (m.bestE1rmKg !== null) return m.bestE1rmKg;
  if (m.bestWeightKg !== null) return m.bestWeightKg * (1 + (m.bestRepsAtTopWeight ?? 1) / 30);
  return m.totalVolumeKg;
}

/**
 * Offline rule-based Strength Coach engine.
 * Analyses chronological completed workout history for a single exercise.
 * Always distinguishes confirmed personal records, calculated estimates, and suggested targets.
 */
export function analyzeExerciseProgression(
  exercise: Pick<Exercise, 'id' | 'name' | 'muscleGroup' | 'isBodyweight' | 'isTimeBased'>,
  chronologicalSessions: ExerciseSessionSnapshot[],
  settings: Pick<
    UserSettings,
    | 'weightUnit'
    | 'coachRepMin'
    | 'coachRepMax'
    | 'coachIncrementKgUpper'
    | 'coachIncrementKgLower'
    | 'coachTargetRpeCeiling'
  >
): CoachInsight {
  const unit: WeightUnit = settings.weightUnit;
  const repMin = Math.max(1, settings.coachRepMin);
  const repMax = Math.max(repMin, settings.coachRepMax);
  const isLower = LOWER_BODY_MUSCLES.includes(exercise.muscleGroup);
  const incrementKg = isLower ? settings.coachIncrementKgLower : settings.coachIncrementKgUpper;
  const rpeCeiling = settings.coachTargetRpeCeiling;

  // Sort oldest -> newest
  const sorted = [...chronologicalSessions].sort((a, b) => a.date.localeCompare(b.date));
  const metrics = sorted
    .map((s) => summarizeSession(s, exercise, repMin, repMax))
    .filter((m): m is SessionMetrics => m !== null);

  if (metrics.length === 0) {
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup,
      isBodyweight: exercise.isBodyweight,
      isTimeBased: exercise.isTimeBased,
      trend: 'insufficient_data',
      sessionCount: 0,
      confirmedPr: null,
      calculatedEstimate: null,
      suggestedTarget: {
        label: exercise.isTimeBased
          ? 'Log your first timed hold'
          : exercise.isBodyweight
          ? `Start with ${repMin}–${repMax} clean reps`
          : `Establish baseline (${repMin}–${repMax} reps)`,
        weightKg: null,
        repsMin: repMin,
        repsMax: repMax,
        durationSeconds: null,
        action: 'baseline',
      },
      summary: 'No completed sessions logged yet.',
      explanation: 'Log at least 1–2 working sessions to unlock personalized progression analysis.',
      avgRecentRpe: null,
      recentBestWeightKg: null,
      recentBestReps: null,
      recentBestDuration: null,
    };
  }

  // Confirmed PR across all recorded sessions
  let bestMetric = metrics[0];
  for (const m of metrics) {
    if (
      getScoreForMetric(m, exercise.isBodyweight, exercise.isTimeBased) >
      getScoreForMetric(bestMetric, exercise.isBodyweight, exercise.isTimeBased)
    ) {
      bestMetric = m;
    }
  }

  const confirmedPr = exercise.isTimeBased
    ? bestMetric.bestDurationSeconds !== null
      ? {
          label: formatDuration(bestMetric.bestDurationSeconds),
          weightKg: bestMetric.bestWeightKg,
          reps: null,
          durationSeconds: bestMetric.bestDurationSeconds,
          date: bestMetric.date,
        }
      : null
    : exercise.isBodyweight
    ? bestMetric.bestRepsOverall !== null
      ? {
          label: `${bestMetric.bestRepsOverall} reps`,
          weightKg: null,
          reps: bestMetric.bestRepsOverall,
          durationSeconds: null,
          date: bestMetric.date,
        }
      : null
    : bestMetric.bestWeightKg !== null
    ? {
        label: `${formatWeight(bestMetric.bestWeightKg, unit)} × ${bestMetric.bestRepsAtTopWeight ?? 0}`,
        weightKg: bestMetric.bestWeightKg,
        reps: bestMetric.bestRepsAtTopWeight,
        durationSeconds: null,
        date: bestMetric.date,
      }
    : null;

  const latest = metrics[metrics.length - 1];
  const calculatedEstimate =
    !exercise.isBodyweight && !exercise.isTimeBased && latest.bestE1rmKg !== null
      ? {
          e1rmKg: latest.bestE1rmKg,
          basis: `Calculated using Epley formula from ${formatWeight(latest.bestWeightKg, unit)} × ${latest.bestRepsAtTopWeight ?? 0} reps`,
        }
      : null;

  // Single session only
  if (metrics.length === 1) {
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup,
      isBodyweight: exercise.isBodyweight,
      isTimeBased: exercise.isTimeBased,
      trend: 'new_exercise',
      sessionCount: 1,
      confirmedPr,
      calculatedEstimate,
      suggestedTarget: exercise.isTimeBased
        ? {
            label: `Match ${formatDuration(latest.bestDurationSeconds ?? 30)} or add +5s`,
            weightKg: null,
            repsMin: repMin,
            repsMax: repMax,
            durationSeconds: (latest.bestDurationSeconds ?? 30) + 5,
            action: 'hold',
          }
        : exercise.isBodyweight
        ? {
            label: `Aim for ${(latest.bestRepsOverall ?? repMin) + 1} reps on set 1`,
            weightKg: null,
            repsMin: latest.bestRepsOverall ?? repMin,
            repsMax: Math.max(repMax, (latest.bestRepsOverall ?? repMin) + 1),
            durationSeconds: null,
            action: 'increase_reps',
          }
        : {
            label: `Repeat ${formatWeight(latest.bestWeightKg, unit)} × ${repMin}–${repMax}`,
            weightKg: latest.bestWeightKg,
            repsMin: repMin,
            repsMax: repMax,
            durationSeconds: null,
            action: 'hold',
          },
      summary: 'Baseline session recorded.',
      explanation:
        'Only one completed session exists so far. Log one more session to establish a trend before changing load.',
      avgRecentRpe: latest.avgRpe,
      recentBestWeightKg: latest.bestWeightKg,
      recentBestReps: exercise.isBodyweight ? latest.bestRepsOverall : latest.bestRepsAtTopWeight,
      recentBestDuration: latest.bestDurationSeconds,
    };
  }

  const prev = metrics[metrics.length - 2];
  const recentWindow = metrics.slice(-3);
  const recentRpes = recentWindow.map((m) => m.avgRpe).filter((v): v is number => v !== null);
  const avgRecentRpe =
    recentRpes.length > 0
      ? Math.round((recentRpes.reduce((a, b) => a + b, 0) / recentRpes.length) * 10) / 10
      : null;

  const latestScore = getScoreForMetric(latest, exercise.isBodyweight, exercise.isTimeBased);
  const prevScore = getScoreForMetric(prev, exercise.isBodyweight, exercise.isTimeBased);

  // Determine trend across last 2-3 sessions
  let trend: CoachTrend = 'steady';
  if (exercise.isTimeBased) {
    const delta = (latest.bestDurationSeconds ?? 0) - (prev.bestDurationSeconds ?? 0);
    if (delta >= 5) trend = 'improving';
    else if (delta <= -10) trend = 'declining';
    else if (recentWindow.length >= 3) {
      const oldest = recentWindow[0].bestDurationSeconds ?? 0;
      const spread = Math.abs((latest.bestDurationSeconds ?? 0) - oldest);
      trend = spread < 5 ? 'plateau' : 'steady';
    }
    const nextDur =
      trend === 'improving'
        ? (latest.bestDurationSeconds ?? 30) + 5
        : latest.bestDurationSeconds ?? 30;
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup,
      isBodyweight: true,
      isTimeBased: true,
      trend,
      sessionCount: metrics.length,
      confirmedPr,
      calculatedEstimate: null,
      suggestedTarget: {
        label:
          trend === 'declining'
            ? `Hold at ${formatDuration(prev.bestDurationSeconds ?? 30)} and check recovery`
            : `Target ${formatDuration(nextDur)}`,
        weightKg: null,
        repsMin: repMin,
        repsMax: repMax,
        durationSeconds: nextDur,
        action: trend === 'improving' ? 'increase_reps' : trend === 'declining' ? 'deload_check' : 'hold',
      },
      summary:
        trend === 'improving'
          ? `Hold time improved from ${formatDuration(prev.bestDurationSeconds ?? 0)} to ${formatDuration(latest.bestDurationSeconds ?? 0)}.`
          : trend === 'plateau'
          ? `Hold time has stayed steady around ${formatDuration(latest.bestDurationSeconds ?? 0)} for ${recentWindow.length} sessions.`
          : trend === 'declining'
          ? `Recent hold dropped from ${formatDuration(prev.bestDurationSeconds ?? 0)} to ${formatDuration(latest.bestDurationSeconds ?? 0)}.`
          : `Maintaining ${formatDuration(latest.bestDurationSeconds ?? 0)}.`,
      explanation:
        trend === 'improving'
          ? 'Consistent duration gains indicate good adaptation. Adding +5s next session is a conservative next step.'
          : trend === 'declining'
          ? 'A shorter hold can reflect accumulated fatigue or pacing. Maintain the current duration and monitor recovery.'
          : 'Try keeping breathing steady and adding 5 seconds on your first set when effort feels manageable.',
      avgRecentRpe,
      recentBestWeightKg: null,
      recentBestReps: null,
      recentBestDuration: latest.bestDurationSeconds,
    };
  }

  if (exercise.isBodyweight) {
    const latestReps = latest.bestRepsOverall ?? 0;
    const prevReps = prev.bestRepsOverall ?? 0;
    const deltaReps = latestReps - prevReps;
    if (deltaReps > 0) trend = 'improving';
    else if (deltaReps < -1 && recentWindow.length >= 2) trend = 'declining';
    else if (recentWindow.length >= 3) {
      const oldestReps = recentWindow[0].bestRepsOverall ?? 0;
      trend = latestReps <= oldestReps ? 'plateau' : 'steady';
    }
    const targetReps = trend === 'declining' ? prevReps : latestReps + 1;
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup,
      isBodyweight: true,
      isTimeBased: false,
      trend,
      sessionCount: metrics.length,
      confirmedPr,
      calculatedEstimate: null,
      suggestedTarget: {
        label:
          trend === 'declining'
            ? `Match ${prevReps} clean reps & review recovery`
            : `Aim for ${targetReps} reps on top set`,
        weightKg: null,
        repsMin: Math.max(1, targetReps - 1),
        repsMax: targetReps,
        durationSeconds: null,
        action: trend === 'declining' ? 'deload_check' : 'increase_reps',
      },
      summary:
        trend === 'improving'
          ? `Best bodyweight set rose from ${prevReps} to ${latestReps} reps.`
          : trend === 'plateau'
          ? `Top set has stayed around ${latestReps} reps across your last ${recentWindow.length} sessions.`
          : trend === 'declining'
          ? `Reps dipped from ${prevReps} to ${latestReps} compared with your prior session.`
          : `Steady at ${latestReps} reps.`,
      explanation:
        'Bodyweight exercises track repetitions rather than assumed external load. Focus on clean range of motion and gradual rep progression.',
      avgRecentRpe,
      recentBestWeightKg: null,
      recentBestReps: latestReps,
      recentBestDuration: null,
    };
  }

  // Weighted resistance exercise logic
  const scorePctChange = prevScore > 0 ? (latestScore - prevScore) / prevScore : 0;
  const highRpe = avgRecentRpe !== null && avgRecentRpe > rpeCeiling;
  const weightIncreased =
    (latest.bestWeightKg ?? 0) > (prev.bestWeightKg ?? 0) &&
    (latest.bestRepsAtTopWeight ?? 0) >= Math.max(1, repMin - 2);

  // Check repeated decline across last 3 sessions
  const repeatedDecline =
    recentWindow.length >= 3 &&
    getScoreForMetric(recentWindow[2], false, false) < getScoreForMetric(recentWindow[1], false, false) &&
    getScoreForMetric(recentWindow[1], false, false) < getScoreForMetric(recentWindow[0], false, false);

  const recentScores = recentWindow.map((m) => getScoreForMetric(m, false, false));
  const maxRecent = Math.max(...recentScores);
  const minRecent = Math.min(...recentScores);
  const flatBand = maxRecent > 0 ? (maxRecent - minRecent) / maxRecent < 0.025 : false;

  if (weightIncreased || scorePctChange >= 0.02) {
    trend = 'improving';
  } else if (repeatedDecline || scorePctChange <= -0.05) {
    trend = 'declining';
  } else if (recentWindow.length >= 3 && flatBand) {
    trend = 'plateau';
  } else {
    trend = 'steady';
  }

  const currentWeightKg = latest.bestWeightKg ?? 0;
  const currentReps = latest.bestRepsAtTopWeight ?? 0;
  const prevWeightKg = prev.bestWeightKg ?? 0;
  const prevReps = prev.bestRepsAtTopWeight ?? 0;

  let suggestedTarget: CoachInsight['suggestedTarget'];
  let summary = '';
  let explanation = '';

  if (trend === 'declining') {
    suggestedTarget = {
      label: `Hold at ${formatWeight(currentWeightKg, unit)} × ${repMin}–${repMax}`,
      weightKg: currentWeightKg,
      repsMin: repMin,
      repsMax: repMax,
      durationSeconds: null,
      action: 'deload_check',
    };
    summary = `${exercise.name} moved from ${formatWeight(prevWeightKg, unit)} × ${prevReps} to ${formatWeight(currentWeightKg, unit)} × ${currentReps}.`;
    explanation = repeatedDecline
      ? 'Performance declined across the last 3 sessions. Avoid adding weight right now—maintain load and consider reviewing sleep, nutrition, or weekly training stress.'
      : 'Recent output dipped compared with your previous session. Hold the current weight and focus on crisp form and adequate rest before pushing higher.';
  } else if (latest.hitRepMaxOnAllSets && !highRpe && currentWeightKg > 0) {
    const nextWeightKg = roundToStep(currentWeightKg + incrementKg, 0.25);
    suggestedTarget = {
      label: `Try ${formatWeight(nextWeightKg, unit)} × ${repMin}–${repMax}`,
      weightKg: nextWeightKg,
      repsMin: repMin,
      repsMax: repMax,
      durationSeconds: null,
      action: 'increase_weight',
    };
    summary =
      trend === 'improving'
        ? `${exercise.name} progressed from ${formatWeight(prevWeightKg, unit)} × ${prevReps} to ${formatWeight(currentWeightKg, unit)} × ${currentReps}.`
        : `Completed all working sets at or above ${repMax} reps with ${formatWeight(currentWeightKg, unit)}.`;
    explanation =
      avgRecentRpe !== null
        ? `You hit the top of your ${repMin}–${repMax} rep target on every working set with an average RPE of ${avgRecentRpe} (within your ${rpeCeiling} ceiling). A small +${formatWeight(incrementKg, unit)} increase is suggested.`
        : `You hit the top of your ${repMin}–${repMax} rep target across all working sets. A small +${formatWeight(incrementKg, unit)} step is a reasonable next target.`;
  } else if (latest.hitRepMaxOnAllSets && highRpe) {
    suggestedTarget = {
      label: `Hold ${formatWeight(currentWeightKg, unit)} × ${repMax} (lower RPE)`,
      weightKg: currentWeightKg,
      repsMin: repMin,
      repsMax: repMax,
      durationSeconds: null,
      action: 'hold',
    };
    summary = `Hit ${repMax} reps at ${formatWeight(currentWeightKg, unit)}, but recent RPE averaged ${avgRecentRpe}.`;
    explanation = `Average RPE (${avgRecentRpe}) is above your configured ${rpeCeiling} ceiling. Maintain this weight until the same reps feel more controlled before increasing load.`;
  } else if (trend === 'improving') {
    suggestedTarget = {
      label: `Keep ${formatWeight(currentWeightKg, unit)}, aim for ${Math.min(repMax, currentReps + 1)} reps`,
      weightKg: currentWeightKg,
      repsMin: repMin,
      repsMax: repMax,
      durationSeconds: null,
      action: 'increase_reps',
    };
    summary = `${exercise.name} improved from ${formatWeight(prevWeightKg, unit)} × ${prevReps} to ${formatWeight(currentWeightKg, unit)} × ${currentReps}.`;
    explanation = `Your performance is trending upward. Maintain ${formatWeight(currentWeightKg, unit)} until you can complete all working sets at ${repMax} reps comfortably.`;
  } else if (trend === 'plateau') {
    suggestedTarget = {
      label: `Hold ${formatWeight(currentWeightKg, unit)}, add +1 rep on set 1`,
      weightKg: currentWeightKg,
      repsMin: repMin,
      repsMax: repMax,
      durationSeconds: null,
      action: 'increase_reps',
    };
    summary = `${exercise.name} has stayed within a narrow range around ${formatWeight(currentWeightKg, unit)} × ${currentReps} for ${recentWindow.length} sessions.`;
    explanation =
      'Estimated output has barely moved across your last 3 sessions. Rather than jumping weight, try earning 1 extra controlled rep on your first set or slightly extending rest time.';
  } else {
    suggestedTarget = {
      label: `Target ${formatWeight(currentWeightKg, unit)} × ${Math.min(repMax, Math.max(repMin, currentReps + 1))}`,
      weightKg: currentWeightKg,
      repsMin: repMin,
      repsMax: repMax,
      durationSeconds: null,
      action: 'hold',
    };
    summary = `Steady performance around ${formatWeight(currentWeightKg, unit)} × ${currentReps}.`;
    explanation = `Build consistency in the ${repMin}–${repMax} rep range at ${formatWeight(currentWeightKg, unit)} before stepping up by +${formatWeight(incrementKg, unit)}.`;
  }

  return {
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    muscleGroup: exercise.muscleGroup,
    isBodyweight: false,
    isTimeBased: false,
    trend,
    sessionCount: metrics.length,
    confirmedPr,
    calculatedEstimate,
    suggestedTarget,
    summary,
    explanation,
    avgRecentRpe,
    recentBestWeightKg: currentWeightKg,
    recentBestReps: currentReps,
    recentBestDuration: null,
  };
}

export function buildConsistencyInsights(
  completedWorkoutDates: string[],
  avgOverallRpe: number | null,
  rpeCeiling: number,
  now: Date = new Date()
): ConsistencyInsight[] {
  const insights: ConsistencyInsight[] = [];
  if (completedWorkoutDates.length === 0) {
    insights.push({
      id: 'empty_history',
      title: 'Ready for your first session',
      detail: 'Complete workouts to build real strength trends and progression targets. No sample stats are shown.',
      tone: 'neutral',
    });
    return insights;
  }

  const weekCount = countWorkoutsThisWeek(completedWorkoutDates, now);
  const streak = calculateWorkoutStreak(completedWorkoutDates, now);

  if (weekCount >= 4) {
    insights.push({
      id: 'week_strong',
      title: `${weekCount} sessions logged this week`,
      detail: 'Strong training frequency this week. Prioritize sleep and rest days between demanding muscle groups.',
      tone: 'positive',
    });
  } else if (weekCount >= 2) {
    insights.push({
      id: 'week_solid',
      title: `${weekCount} sessions this week`,
      detail: 'Steady momentum. Consistent weekly sessions support gradual progressive overload.',
      tone: 'positive',
    });
  } else if (weekCount === 1) {
    insights.push({
      id: 'week_started',
      title: '1 session completed this week',
      detail: 'You are on the board this week. Scheduling 1–2 more sessions helps maintain trend visibility.',
      tone: 'neutral',
    });
  } else {
    insights.push({
      id: 'week_none',
      title: 'No workouts completed yet this week',
      detail: 'Start a quick session from Home or Workouts to keep your log up to date.',
      tone: 'neutral',
    });
  }

  if (streak >= 3) {
    insights.push({
      id: 'streak',
      title: `${streak}-day workout streak`,
      detail: 'You have logged completed sessions on consecutive days. Watch effort levels so recovery stays balanced.',
      tone: 'positive',
    });
  }

  if (avgOverallRpe !== null && avgOverallRpe >= rpeCeiling + 0.5) {
    insights.push({
      id: 'high_rpe',
      title: `Recent RPE averages ${avgOverallRpe}`,
      detail: `Your recent logged effort is above your ${rpeCeiling} target ceiling. Consider holding loads steady before pushing heavier.`,
      tone: 'warning',
    });
  }

  return insights;
}
