import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Card, EmptyState, SectionHeader } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import {
  getAllExercises,
  getCompletedWorkoutDates,
  getExerciseSessionHistory,
  getRecentAverageRpe,
} from '../../db/repository';
import { formatReadableDate } from '../../domain/calculations';
import {
  analyzeExerciseProgression,
  buildConsistencyInsights,
} from '../../domain/strengthCoach';
import { formatWeight } from '../../domain/units';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { CoachInsight, ConsistencyInsight } from '../../types/models';

export default function StrengthCoachScreen() {
  const db = useSQLiteContext();
  const { colors, settings, refreshToken } = useApp();
  const [insights, setInsights] = useState<CoachInsight[]>([]);
  const [consistency, setConsistency] = useState<ConsistencyInsight[]>([]);

  const load = useCallback(async () => {
    const [exercises, dates, avgRpe] = await Promise.all([
      getAllExercises(db),
      getCompletedWorkoutDates(db),
      getRecentAverageRpe(db),
    ]);

    const list: CoachInsight[] = [];
    for (const ex of exercises) {
      const hist = await getExerciseSessionHistory(db, ex.id);
      if (hist.length === 0) continue;
      list.push(analyzeExerciseProgression(ex, hist, settings));
    }

    const priority = (t: CoachInsight['trend']) =>
      t === 'improving'
        ? 5
        : t === 'plateau'
        ? 4
        : t === 'declining'
        ? 4
        : t === 'steady'
        ? 2
        : 1;

    list.sort((a, b) => priority(b.trend) - priority(a.trend) || b.sessionCount - a.sessionCount);
    setInsights(list);
    setConsistency(buildConsistencyInsights(dates, avgRpe, settings.coachTargetRpeCeiling));
  }, [db, settings]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, refreshToken])
  );

  const improvingCount = insights.filter((i) => i.trend === 'improving').length;
  const plateauCount = insights.filter((i) => i.trend === 'plateau').length;
  const declineCount = insights.filter((i) => i.trend === 'declining').length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={{ gap: 6 }}>
          <View style={styles.rowBetween}>
            <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>
              Offline Rule-Based Coach
            </Text>
            <Badge label="NO AI / LOCAL" tone="positive" />
          </View>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 19 }]}>
            Analyzes your recorded weights, reps, sets, and RPE using your configured rep range (
            {settings.coachRepMin}–{settings.coachRepMax}), increments (+
            {formatWeight(settings.coachIncrementKgUpper, settings.weightUnit)} upper / +
            {formatWeight(settings.coachIncrementKgLower, settings.weightUnit)} lower), and RPE
            ceiling ({settings.coachTargetRpeCeiling}). Recommendations are training suggestions,
            not medical advice or guarantees.
          </Text>
        </Card>

        {insights.length > 0 ? (
          <View style={styles.kpiRow}>
            <SummaryPill label="Improving" value={improvingCount} color={colors.positive} />
            <SummaryPill label="Plateau" value={plateauCount} color={colors.warning} />
            <SummaryPill label="Check Recovery" value={declineCount} color={colors.danger} />
          </View>
        ) : null}

        {/* Consistency Observations */}
        <View>
          <SectionHeader title="Training Consistency" />
          <View style={{ gap: SPACING.sm }}>
            {consistency.map((c) => (
              <Card key={c.id} style={{ gap: 4 }}>
                <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text }]}>{c.title}</Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 19 }]}>
                  {c.detail}
                </Text>
              </Card>
            ))}
          </View>
        </View>

        {/* Per-Exercise Insights */}
        <View>
          <SectionHeader title="Exercise Analysis" />
          {insights.length === 0 ? (
            <EmptyState
              icon="analytics-outline"
              title="No logged exercise history yet"
              subtitle="Complete workouts to unlock personalized next-session targets, plateau checks, and PR analysis."
              actionLabel="Start Workout"
              onAction={() => router.push('/workout/new')}
            />
          ) : (
            <View style={{ gap: SPACING.sm }}>
              {insights.map((ins) => (
                <Card
                  key={ins.exerciseId}
                  onPress={() => router.push(`/exercise/${ins.exerciseId}`)}
                  style={{ gap: 8 }}
                >
                  <View style={styles.rowBetween}>
                    <Text style={[TYPOGRAPHY.heading, { color: colors.text, flex: 1 }]}>
                      {ins.exerciseName}
                    </Text>
                    <Badge
                      label={ins.trend.replace('_', ' ').toUpperCase()}
                      tone={
                        ins.trend === 'improving'
                          ? 'positive'
                          : ins.trend === 'plateau'
                          ? 'warning'
                          : ins.trend === 'declining'
                          ? 'danger'
                          : 'neutral'
                      }
                    />
                  </View>

                  <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.text }]}>{ins.summary}</Text>
                  <Text
                    style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 19 }]}
                  >
                    {ins.explanation}
                  </Text>

                  <View
                    style={[
                      styles.detailBox,
                      { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[TYPOGRAPHY.micro, { color: colors.textMuted }]}>
                      SUGGESTED TARGET
                    </Text>
                    <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text }]}>
                      {ins.suggestedTarget.label}
                    </Text>

                    {ins.confirmedPr ? (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.positive, marginTop: 4 }]}>
                        Confirmed PR: {ins.confirmedPr.label} ({formatReadableDate(ins.confirmedPr.date)})
                      </Text>
                    ) : null}

                    {ins.calculatedEstimate ? (
                      <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted, marginTop: 2 }]}>
                        Calculated Est. 1RM:{' '}
                        {formatWeight(ins.calculatedEstimate.e1rmKg, settings.weightUnit)} (Epley)
                      </Text>
                    ) : null}
                  </View>
                </Card>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SummaryPill({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  const { colors } = useApp();
  return (
    <Card style={styles.pillCard}>
      <Text style={[styles.pillValue, { color }]}>{value}</Text>
      <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>{label}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.lg,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  pillCard: {
    flex: 1,
    alignItems: 'center',
    padding: SPACING.md,
    gap: 2,
  },
  pillValue: {
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  detailBox: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 2,
  },
});
