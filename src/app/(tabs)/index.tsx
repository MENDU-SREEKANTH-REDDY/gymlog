import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, Card, EmptyState, SectionHeader } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import {
  getActiveWorkout,
  getAllExercises,
  getCompletedWorkoutDates,
  getExerciseSessionHistory,
  getPersonalRecords,
  getRecentAverageRpe,
  getTrackedExerciseCount,
  getWorkoutSummaries,
} from '../../db/repository';
import {
  calculateWorkoutStreak,
  countWorkoutsThisWeek,
  formatDuration,
  formatReadableDate,
} from '../../domain/calculations';
import { getRecordTypeLabel, isEstimatedRecord } from '../../domain/personalRecords';
import {
  analyzeExerciseProgression,
  buildConsistencyInsights,
} from '../../domain/strengthCoach';
import { formatVolume, formatWeight } from '../../domain/units';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import {
  CoachInsight,
  ConsistencyInsight,
  PersonalRecord,
  Workout,
  WorkoutSummary,
} from '../../types/models';

interface DashboardState {
  activeWorkout: Workout | null;
  recentWorkout: WorkoutSummary | null;
  totalWorkouts: number;
  weeklyWorkouts: number;
  trackedExercises: number;
  streak: number;
  recentPrs: PersonalRecord[];
  coachHighlights: CoachInsight[];
  consistencyNotes: ConsistencyInsight[];
}

export default function HomeScreen() {
  const db = useSQLiteContext();
  const { colors, settings, refreshToken } = useApp();
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<DashboardState>({
    activeWorkout: null,
    recentWorkout: null,
    totalWorkouts: 0,
    weeklyWorkouts: 0,
    trackedExercises: 0,
    streak: 0,
    recentPrs: [],
    coachHighlights: [],
    consistencyNotes: [],
  });

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [
        active,
        recentList,
        completedDates,
        trackedCount,
        prs,
        exercises,
        avgRpe,
      ] = await Promise.all([
        getActiveWorkout(db),
        getWorkoutSummaries(db, { status: 'completed', limit: 1 }),
        getCompletedWorkoutDates(db),
        getTrackedExerciseCount(db),
        getPersonalRecords(db, { limit: 4 }),
        getAllExercises(db),
        getRecentAverageRpe(db),
      ]);

      const coachHighlights: CoachInsight[] = [];
      for (const ex of exercises) {
        const hist = await getExerciseSessionHistory(db, ex.id);
        if (hist.length === 0) continue;
        const insight = analyzeExerciseProgression(ex, hist, settings);
        coachHighlights.push(insight);
      }
      coachHighlights.sort((a, b) => {
        const weight = (t: CoachInsight['trend']) =>
          t === 'improving' ? 4 : t === 'plateau' ? 3 : t === 'declining' ? 3 : 1;
        return weight(b.trend) - weight(a.trend) || b.sessionCount - a.sessionCount;
      });

      const consistencyNotes = buildConsistencyInsights(
        completedDates,
        avgRpe,
        settings.coachTargetRpeCeiling
      );

      setData({
        activeWorkout: active,
        recentWorkout: recentList[0] ?? null,
        totalWorkouts: completedDates.length,
        weeklyWorkouts: countWorkoutsThisWeek(completedDates),
        trackedExercises: trackedCount,
        streak: calculateWorkoutStreak(completedDates),
        recentPrs: prs,
        coachHighlights: coachHighlights.slice(0, 3),
        consistencyNotes,
      });
    } catch {
      // Keep previous state cleanly
    } finally {
      setLoading(false);
    }
  }, [db, settings]);

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [loadDashboard, refreshToken])
  );

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const trendTone = (trend: CoachInsight['trend']) =>
    trend === 'improving'
      ? 'positive'
      : trend === 'plateau'
      ? 'warning'
      : trend === 'declining'
      ? 'danger'
      : 'neutral';

  const trendLabel = (trend: CoachInsight['trend']) =>
    trend === 'improving'
      ? 'IMPROVING'
      : trend === 'plateau'
      ? 'PLATEAU CHECK'
      : trend === 'declining'
      ? 'RECOVERY CHECK'
      : trend === 'new_exercise'
      ? 'BASELINE'
      : 'STEADY';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadDashboard}
            tintColor={colors.text}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={{ gap: 2 }}>
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textMuted }]}>
              {todayLabel.toUpperCase()}
            </Text>
            <Text style={[TYPOGRAPHY.display, { color: colors.text }]}>
              {greeting}, {settings.displayName || 'Athlete'}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/history')}
            style={[styles.historyBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Ionicons name="time-outline" size={20} color={colors.text} />
          </Pressable>
        </View>

        {/* Active / Primary CTA */}
        {data.activeWorkout ? (
          <Card
            style={{
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.positive,
              gap: SPACING.md,
            }}
          >
            <View style={styles.rowBetween}>
              <Badge label="IN PROGRESS" tone="positive" />
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                {formatReadableDate(data.activeWorkout.date)}
              </Text>
            </View>
            <Text style={[TYPOGRAPHY.title, { color: colors.text }]}>
              {data.activeWorkout.name}
            </Text>
            <View style={styles.ctaRow}>
              <Button
                label="Resume Workout"
                icon="play"
                onPress={() => router.push(`/workout/${data.activeWorkout!.id}`)}
                style={{ flex: 1 }}
              />
              <Button
                label="New"
                variant="secondary"
                onPress={() => router.push('/workout/new')}
              />
            </View>
          </Card>
        ) : (
          <Button
            label="Start Workout"
            icon="add"
            onPress={() => router.push('/workout/new')}
            style={{ minHeight: 54 }}
          />
        )}

        {/* Real DB Stats Grid */}
        <View style={styles.statsGrid}>
          <StatTile label="Total Workouts" value={String(data.totalWorkouts)} />
          <StatTile label="This Week" value={String(data.weeklyWorkouts)} />
          <StatTile label="Exercises Tracked" value={String(data.trackedExercises)} />
          <StatTile
            label="Workout Streak"
            value={data.streak > 0 ? `${data.streak}d` : '0d'}
            highlight={data.streak >= 3}
          />
        </View>

        {/* Recent Workout */}
        <View style={styles.section}>
          <SectionHeader
            title="Recent Workout"
            actionLabel={data.totalWorkouts > 0 ? 'History' : undefined}
            onAction={() => router.push('/history')}
          />
          {data.recentWorkout ? (
            <Card onPress={() => router.push(`/workout/${data.recentWorkout!.id}`)}>
              <View style={styles.rowBetween}>
                <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>
                  {data.recentWorkout.name}
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                  {formatReadableDate(data.recentWorkout.date)}
                </Text>
              </View>
              <Text
                style={[TYPOGRAPHY.caption, { color: colors.textSecondary, marginTop: 4 }]}
                numberOfLines={1}
              >
                {data.recentWorkout.exerciseNames.length > 0
                  ? data.recentWorkout.exerciseNames.join(' · ')
                  : 'No exercises recorded'}
              </Text>
              <View style={[styles.metaRow, { borderTopColor: colors.border }]}>
                <MetaPill
                  label="Sets"
                  value={`${data.recentWorkout.completedSets}/${data.recentWorkout.totalSets}`}
                />
                <MetaPill
                  label="Duration"
                  value={formatDuration(data.recentWorkout.durationSeconds)}
                />
                <MetaPill
                  label="Volume"
                  value={
                    data.recentWorkout.hasOnlyBodyweight
                      ? 'BW'
                      : formatVolume(data.recentWorkout.totalVolumeKg, settings.weightUnit)
                  }
                />
              </View>
            </Card>
          ) : (
            <EmptyState
              icon="barbell-outline"
              title="No workouts completed yet"
              subtitle="Start a template or custom workout to begin tracking real volume, records, and progression."
              actionLabel="Browse Templates"
              onAction={() => router.push('/(tabs)/workouts')}
            />
          )}
        </View>

        {/* Strength Coach Insights */}
        <View style={styles.section}>
          <SectionHeader
            title="Strength Coach"
            actionLabel="All Insights"
            onAction={() => router.push('/coach')}
          />
          {data.consistencyNotes[0] ? (
            <Card style={{ gap: 6, marginBottom: SPACING.sm }}>
              <View style={styles.rowBetween}>
                <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text, flex: 1 }]}>
                  {data.consistencyNotes[0].title}
                </Text>
                <Badge
                  label="OFFLINE COACH"
                  tone={
                    data.consistencyNotes[0].tone === 'positive'
                      ? 'positive'
                      : data.consistencyNotes[0].tone === 'warning'
                      ? 'warning'
                      : 'neutral'
                  }
                />
              </View>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 19 }]}>
                {data.consistencyNotes[0].detail}
              </Text>
            </Card>
          ) : null}

          {data.coachHighlights.map((insight) => (
            <Card
              key={insight.exerciseId}
              style={{ gap: 6, marginBottom: SPACING.sm }}
              onPress={() => router.push(`/exercise/${insight.exerciseId}`)}
            >
              <View style={styles.rowBetween}>
                <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text }]}>
                  {insight.exerciseName}
                </Text>
                <Badge label={trendLabel(insight.trend)} tone={trendTone(insight.trend)} />
              </View>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 19 }]}>
                {insight.summary}
              </Text>
              <Text style={[TYPOGRAPHY.captionMedium, { color: colors.text }]}>
                Next target: {insight.suggestedTarget.label}
              </Text>
            </Card>
          ))}
        </View>

        {/* Personal Records */}
        {data.recentPrs.length > 0 ? (
          <View style={styles.section}>
            <SectionHeader
              title="Recent Personal Records"
              actionLabel="Progress"
              onAction={() => router.push('/(tabs)/progress')}
            />
            <View style={{ gap: SPACING.sm }}>
              {data.recentPrs.map((pr) => {
                const isEst = isEstimatedRecord(pr.recordType);
                const valText =
                  pr.recordType === 'max_duration'
                    ? formatDuration(pr.durationSeconds ?? pr.value)
                    : pr.recordType === 'max_reps'
                    ? `${pr.reps ?? pr.value} reps`
                    : pr.recordType === 'max_volume'
                    ? formatVolume(pr.value, settings.weightUnit)
                    : formatWeight(pr.value, settings.weightUnit);

                return (
                  <Card
                    key={pr.id}
                    style={{ padding: SPACING.md }}
                    onPress={() => router.push(`/exercise/${pr.exerciseId}`)}
                  >
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.text }]}>
                          {pr.exerciseName ?? 'Exercise'}
                        </Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                          {getRecordTypeLabel(pr.recordType)} ·{' '}
                          {isEst ? 'Calculated estimate' : 'Confirmed PR'} ·{' '}
                          {formatReadableDate(pr.achievedAt)}
                        </Text>
                      </View>
                      <Text style={[styles.prVal, { color: colors.positive }]}>{valText}</Text>
                    </View>
                  </Card>
                );
              })}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function StatTile({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  const { colors } = useApp();
  return (
    <View
      style={[
        styles.statTile,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      <Text
        style={[
          styles.statValue,
          { color: highlight ? colors.positive : colors.text },
        ]}
      >
        {value}
      </Text>
      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

function MetaPill({ label, value }: { label: string; value: string }) {
  const { colors } = useApp();
  return (
    <View style={{ flex: 1 }}>
      <Text style={[TYPOGRAPHY.micro, { color: colors.textMuted }]}>{label.toUpperCase()}</Text>
      <Text style={[styles.metaValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  historyBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  statTile: {
    width: '48.5%',
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 2,
  },
  statValue: {
    fontSize: 26,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  section: {
    gap: 2,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  metaRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
  },
  metaValue: {
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  prVal: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
