import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgBarChart, SvgLineChart } from '../../components/Charts';
import { ExercisePickerModal } from '../../components/ExercisePickerModal';
import { Badge, Button, Card, Chip, EmptyState, SectionHeader } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import {
  getAllExercises,
  getCompletedWorkoutDates,
  getExerciseChartSeries,
  getMuscleGroupSetCounts,
  getPersonalRecords,
  getVolumeByWorkout,
} from '../../db/repository';
import {
  calculateMuscleFrequency,
  formatDuration,
  formatReadableDate,
  getTimeframeStartDate,
  getWeeklyFrequencySeries,
} from '../../domain/calculations';
import { getRecordTypeLabel, isEstimatedRecord } from '../../domain/personalRecords';
import { formatVolume, formatWeight, kgToDisplayWeight } from '../../domain/units';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { Exercise, MuscleGroup, PersonalRecord, TimeframeKey } from '../../types/models';

const TIMEFRAMES: { key: TimeframeKey; label: string }[] = [
  { key: '7d', label: '7D' },
  { key: '30d', label: '30D' },
  { key: '3m', label: '3M' },
  { key: '6m', label: '6M' },
  { key: 'all', label: 'ALL' },
];

type ChartMetric = 'weight' | 'e1rm' | 'reps' | 'volume' | 'duration';

export default function ProgressScreen() {
  const db = useSQLiteContext();
  const { colors, settings, refreshToken } = useApp();
  const [timeframe, setTimeframe] = useState<TimeframeKey>('3m');
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [metric, setMetric] = useState<ChartMetric>('weight');

  const [completedDates, setCompletedDates] = useState<string[]>([]);
  const [volumePoints, setVolumePoints] = useState<{ date: string; volumeKg: number }[]>([]);
  const [muscleFreq, setMuscleFreq] = useState<{ muscleGroup: MuscleGroup; sets: number }[]>([]);
  const [prs, setPrs] = useState<PersonalRecord[]>([]);
  const [series, setSeries] = useState<{
    dates: string[];
    maxWeightsKg: number[];
    e1rmsKg: number[];
    bestReps: number[];
    volumesKg: number[];
    bestDurations: number[];
  }>({
    dates: [],
    maxWeightsKg: [],
    e1rmsKg: [],
    bestReps: [],
    volumesKg: [],
    bestDurations: [],
  });

  const load = useCallback(async () => {
    const sinceDate = getTimeframeStartDate(timeframe);
    const [allEx, dates, vols, muscleRaw, allPrs] = await Promise.all([
      getAllExercises(db),
      getCompletedWorkoutDates(db, sinceDate),
      getVolumeByWorkout(db, sinceDate),
      getMuscleGroupSetCounts(db, sinceDate),
      getPersonalRecords(db, { limit: 12 }),
    ]);

    setExercises(allEx);
    setCompletedDates(dates);
    setVolumePoints(vols);
    setMuscleFreq(calculateMuscleFrequency(muscleRaw));
    setPrs(allPrs);

    let activeEx = selectedExercise
      ? allEx.find((e) => e.id === selectedExercise.id) ?? null
      : null;
    if (!activeEx && allPrs.length > 0) {
      activeEx = allEx.find((e) => e.id === allPrs[0].exerciseId) ?? null;
    }
    if (!activeEx && allEx.length > 0) {
      activeEx = allEx[0];
    }
    setSelectedExercise(activeEx);

    if (activeEx) {
      const s = await getExerciseChartSeries(db, activeEx, sinceDate);
      setSeries(s);
      if (activeEx.isTimeBased) {
        setMetric('duration');
      } else if (activeEx.isBodyweight) {
        setMetric('reps');
      }
    }
  }, [db, selectedExercise, timeframe]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, refreshToken])
  );

  const handleSelectExercise = async (ex: Exercise) => {
    setSelectedExercise(ex);
    if (ex.isTimeBased) setMetric('duration');
    else if (ex.isBodyweight) setMetric('reps');
    else setMetric('weight');

    const s = await getExerciseChartSeries(db, ex, getTimeframeStartDate(timeframe));
    setSeries(s);
  };

  const weeklyFreq = useMemo(() => getWeeklyFrequencySeries(completedDates, 6), [completedDates]);
  const totalPeriodVolume = useMemo(
    () => volumePoints.reduce((acc, p) => acc + p.volumeKg, 0),
    [volumePoints]
  );

  const shortLabels = (dates: string[]) =>
    dates.map((d) => {
      const parts = d.split('-');
      return parts.length === 3 ? `${parseInt(parts[1], 10)}/${parseInt(parts[2], 10)}` : d;
    });

  const activeChart = useMemo(() => {
    if (!selectedExercise) return { values: [] as number[], suffix: '', label: '' };
    const unit = settings.weightUnit;
    switch (metric) {
      case 'weight':
        return {
          values: series.maxWeightsKg.map((w) => kgToDisplayWeight(w, unit)),
          suffix: ` ${unit}`,
          label: 'Max Weight',
        };
      case 'e1rm':
        return {
          values: series.e1rmsKg
            .filter((v) => v > 0)
            .map((w) => kgToDisplayWeight(w, unit)),
          suffix: ` ${unit}`,
          label: 'Est. 1RM (Epley)',
        };
      case 'reps':
        return { values: series.bestReps, suffix: ' reps', label: 'Best Reps' };
      case 'volume':
        return {
          values: series.volumesKg.map((w) => Math.round(kgToDisplayWeight(w, unit))),
          suffix: ` ${unit}`,
          label: 'Session Volume',
        };
      case 'duration':
        return { values: series.bestDurations, suffix: 's', label: 'Best Hold (s)' };
    }
  }, [metric, selectedExercise, series, settings.weightUnit]);

  const maxMuscleSets = Math.max(1, ...muscleFreq.map((m) => m.sets));

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[TYPOGRAPHY.display, { color: colors.text }]}>Progress</Text>
          <Button
            label="Coach"
            icon="sparkles-outline"
            variant="secondary"
            compact
            onPress={() => router.push('/coach')}
          />
        </View>

        {/* Timeframe Selector */}
        <View style={styles.timeframeRow}>
          {TIMEFRAMES.map((tf) => {
            const active = timeframe === tf.key;
            return (
              <Pressable
                key={tf.key}
                onPress={() => setTimeframe(tf.key)}
                style={[
                  styles.tfBtn,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.captionMedium,
                    { color: active ? colors.primaryText : colors.textSecondary },
                  ]}
                >
                  {tf.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Period Summary KPIs */}
        <View style={styles.kpiRow}>
          <Card style={styles.kpiCard}>
            <Text style={[TYPOGRAPHY.micro, { color: colors.textMuted }]}>WORKOUTS</Text>
            <Text style={[styles.kpiVal, { color: colors.text }]}>{completedDates.length}</Text>
          </Card>
          <Card style={styles.kpiCard}>
            <Text style={[TYPOGRAPHY.micro, { color: colors.textMuted }]}>TOTAL VOLUME</Text>
            <Text style={[styles.kpiVal, { color: colors.text }]}>
              {formatVolume(totalPeriodVolume, settings.weightUnit)}
            </Text>
          </Card>
        </View>

        {/* Exercise Progression Chart */}
        <Card style={{ gap: SPACING.md }}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[TYPOGRAPHY.micro, { color: colors.textMuted }]}>
                EXERCISE PROGRESSION
              </Text>
              <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>
                {selectedExercise?.name ?? 'Select exercise'}
              </Text>
            </View>
            <Button
              label="Change"
              variant="secondary"
              compact
              onPress={() => setPickerVisible(true)}
            />
          </View>

          {selectedExercise ? (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {!selectedExercise.isBodyweight && !selectedExercise.isTimeBased ? (
                  <>
                    <Chip
                      label="Weight"
                      active={metric === 'weight'}
                      onPress={() => setMetric('weight')}
                    />
                    <Chip
                      label="Est. 1RM"
                      active={metric === 'e1rm'}
                      onPress={() => setMetric('e1rm')}
                    />
                    <Chip
                      label="Reps"
                      active={metric === 'reps'}
                      onPress={() => setMetric('reps')}
                    />
                    <Chip
                      label="Volume"
                      active={metric === 'volume'}
                      onPress={() => setMetric('volume')}
                    />
                  </>
                ) : selectedExercise.isTimeBased ? (
                  <Chip label="Duration" active={true} onPress={() => setMetric('duration')} />
                ) : (
                  <Chip label="Reps" active={true} onPress={() => setMetric('reps')} />
                )}
              </ScrollView>

              {selectedExercise.isBodyweight && !selectedExercise.isTimeBased ? (
                <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                  Bodyweight exercises track repetitions rather than assumed external load.
                </Text>
              ) : null}

              {metric === 'e1rm' ? (
                <Badge label="CALCULATED ESTIMATE (EPLEY, ≤12 REPS)" tone="neutral" />
              ) : null}

              <SvgLineChart
                labels={shortLabels(series.dates)}
                values={activeChart.values}
                unitSuffix={activeChart.suffix}
                emptyMessage="Need at least 2 completed sessions with valid working sets in this timeframe."
              />
            </>
          ) : null}
        </Card>

        {/* Weekly Frequency */}
        <Card style={{ gap: SPACING.sm }}>
          <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>
            Weekly Workout Frequency
          </Text>
          <SvgBarChart
            labels={weeklyFreq.map((w) => w.label)}
            values={weeklyFreq.map((w) => w.count)}
            emptyMessage="Complete workouts to see your weekly training consistency."
          />
        </Card>

        {/* Total Training Volume Over Time */}
        <Card style={{ gap: SPACING.sm }}>
          <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>
            Training Volume ({settings.weightUnit})
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
            Weight × Repetitions × Sets (working weighted sets only)
          </Text>
          <SvgLineChart
            labels={shortLabels(volumePoints.map((v) => v.date))}
            values={volumePoints.map((v) =>
              Math.round(kgToDisplayWeight(v.volumeKg, settings.weightUnit))
            )}
            unitSuffix={` ${settings.weightUnit}`}
            emptyMessage="Log at least 2 weighted workouts in this period to graph total volume."
          />
        </Card>

        {/* Muscle Group Frequency */}
        <View>
          <SectionHeader title="Muscle Group Sets" />
          <Card style={{ gap: SPACING.sm }}>
            {muscleFreq.length === 0 ? (
              <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                No completed sets logged in this timeframe.
              </Text>
            ) : (
              muscleFreq.map((row) => (
                <View key={row.muscleGroup} style={{ gap: 4 }}>
                  <View style={styles.rowBetween}>
                    <Text style={[TYPOGRAPHY.captionMedium, { color: colors.text }]}>
                      {row.muscleGroup}
                    </Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                      {row.sets} sets
                    </Text>
                  </View>
                  <View style={[styles.barTrack, { backgroundColor: colors.surfaceElevated }]}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          width: `${Math.round((row.sets / maxMuscleSets) * 100)}%`,
                          backgroundColor: colors.primary,
                        },
                      ]}
                    />
                  </View>
                </View>
              ))
            )}
          </Card>
        </View>

        {/* Personal Records */}
        <View>
          <SectionHeader title="Personal Records" />
          {prs.length === 0 ? (
            <EmptyState
              icon="trophy-outline"
              title="No personal records yet"
              subtitle="Complete your first workout to establish verified personal records."
            />
          ) : (
            <View style={{ gap: SPACING.sm }}>
              {prs.map((pr) => {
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
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text }]}>
                          {pr.exerciseName ?? 'Exercise'}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Badge
                            label={isEst ? 'ESTIMATE' : 'CONFIRMED PR'}
                            tone={isEst ? 'neutral' : 'positive'}
                          />
                          <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                            {getRecordTypeLabel(pr.recordType)} · {formatReadableDate(pr.achievedAt)}
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={[
                          styles.prVal,
                          { color: isEst ? colors.text : colors.positive },
                        ]}
                      >
                        {valText}
                      </Text>
                    </View>
                  </Card>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      <ExercisePickerModal
        visible={pickerVisible}
        exercises={exercises}
        title="Select Exercise"
        onSelect={handleSelectExercise}
        onClose={() => setPickerVisible(false)}
      />
    </SafeAreaView>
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
  },
  timeframeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tfBtn: {
    flex: 1,
    height: 38,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  kpiCard: {
    flex: 1,
    gap: 4,
  },
  kpiVal: {
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  barTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 4,
  },
  prVal: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
