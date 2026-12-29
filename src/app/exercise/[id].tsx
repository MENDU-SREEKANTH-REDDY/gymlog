import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SvgLineChart } from '../../components/Charts';
import { Badge, Button, Card, ConfirmModal, SectionHeader } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import {
  persistPhotoLocally,
  pickExercisePhoto,
} from '../../db/photoStorage';
import {
  deleteExercise,
  deleteExercisePhoto,
  getExerciseById,
  getExerciseChartSeries,
  getExerciseSessionHistory,
  getPersonalRecords,
  setExercisePhoto,
} from '../../db/repository';
import { formatDuration, formatReadableDate } from '../../domain/calculations';
import { getRecordTypeLabel, isEstimatedRecord } from '../../domain/personalRecords';
import { analyzeExerciseProgression } from '../../domain/strengthCoach';
import { formatVolume, formatWeight, kgToDisplayWeight } from '../../domain/units';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import {
  CoachInsight,
  Exercise,
  ExerciseSessionSnapshot,
  PersonalRecord,
} from '../../types/models';

export default function ExerciseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const { colors, settings, notifyDataChanged } = useApp();

  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [prs, setPrs] = useState<PersonalRecord[]>([]);
  const [history, setHistory] = useState<ExerciseSessionSnapshot[]>([]);
  const [coach, setCoach] = useState<CoachInsight | null>(null);
  const [chart, setChart] = useState<{ labels: string[]; values: number[]; suffix: string }>({
    labels: [],
    values: [],
    suffix: '',
  });
  const [imageError, setImageError] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [busyPhoto, setBusyPhoto] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const ex = await getExerciseById(db, id);
    setExercise(ex);
    setImageError(false);
    if (!ex) return;

    const [exPrs, exHist, series] = await Promise.all([
      getPersonalRecords(db, { exerciseId: ex.id }),
      getExerciseSessionHistory(db, ex.id),
      getExerciseChartSeries(db, ex, null),
    ]);

    setPrs(exPrs);
    setHistory([...exHist].reverse());
    setCoach(analyzeExerciseProgression(ex, exHist, settings));

    const shortLabels = series.dates.map((d) => {
      const p = d.split('-');
      return p.length === 3 ? `${parseInt(p[1], 10)}/${parseInt(p[2], 10)}` : d;
    });
    if (ex.isTimeBased) {
      setChart({ labels: shortLabels, values: series.bestDurations, suffix: 's' });
    } else if (ex.isBodyweight) {
      setChart({ labels: shortLabels, values: series.bestReps, suffix: ' reps' });
    } else {
      setChart({
        labels: shortLabels,
        values: series.maxWeightsKg.map((w) => kgToDisplayWeight(w, settings.weightUnit)),
        suffix: ` ${settings.weightUnit}`,
      });
    }
  }, [db, id, settings]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const handlePhotoAction = async (source: 'camera' | 'gallery') => {
    if (!exercise || busyPhoto) return;
    setBusyPhoto(true);
    try {
      const res = await pickExercisePhoto(source);
      if (res.status === 'canceled') return;
      if (res.status === 'permission_denied' || res.status === 'error') {
        Alert.alert('Photo Unavailable', res.message);
        return;
      }
      const saved = await persistPhotoLocally(res.uri, exercise.id);
      await setExercisePhoto(db, exercise.id, saved.localUri, saved.fileName);
      setImageError(false);
      notifyDataChanged();
      load();
    } catch (err) {
      Alert.alert(
        'Error Saving Photo',
        err instanceof Error ? err.message : 'Unable to persist photo locally.'
      );
    } finally {
      setBusyPhoto(false);
    }
  };

  const handleDeletePhoto = async () => {
    if (!exercise) return;
    await deleteExercisePhoto(db, exercise.id);
    setImageError(false);
    notifyDataChanged();
    load();
  };

  const handleDeleteExercise = async () => {
    if (!exercise) return;
    setDeleteConfirm(false);
    await deleteExercise(db, exercise.id);
    notifyDataChanged();
    router.back();
  };

  if (!exercise) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>Exercise not found.</Text>
      </View>
    );
  }

  const hasValidPhoto = Boolean(exercise.photoUri) && !imageError;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Stack.Screen
        options={{
          title: exercise.name,
          headerRight: () => (
            <Pressable
              onPress={() => router.push(`/exercise/new?editId=${exercise.id}`)}
              hitSlop={10}
            >
              <Ionicons name="create-outline" size={22} color={colors.text} />
            </Pressable>
          ),
        }}
      />

      {/* Photo Card */}
      <Card style={{ gap: SPACING.md, padding: SPACING.md }}>
        {hasValidPhoto ? (
          <Image
            source={{ uri: exercise.photoUri! }}
            style={styles.heroImage}
            resizeMode="cover"
            onError={() => setImageError(true)}
          />
        ) : (
          <View
            style={[
              styles.heroPlaceholder,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <Ionicons name="camera-outline" size={32} color={colors.textMuted} />
            <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted, textAlign: 'center' }]}>
              {imageError
                ? 'Stored photo file is unavailable. Replace or remove it below.'
                : 'Attach a local reference photo (stored offline on device)'}
            </Text>
          </View>
        )}

        <View style={styles.photoBtns}>
          <Button
            label={hasValidPhoto ? 'Retake' : 'Camera'}
            icon="camera-outline"
            variant="secondary"
            compact
            disabled={busyPhoto}
            onPress={() => handlePhotoAction('camera')}
            style={{ flex: 1 }}
          />
          <Button
            label={hasValidPhoto ? 'Replace' : 'Gallery'}
            icon="image-outline"
            variant="secondary"
            compact
            disabled={busyPhoto}
            onPress={() => handlePhotoAction('gallery')}
            style={{ flex: 1 }}
          />
          {exercise.photoUri ? (
            <Pressable
              onPress={handleDeletePhoto}
              style={[
                styles.trashPhotoBtn,
                { backgroundColor: colors.dangerBg, borderColor: colors.danger },
              ]}
            >
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </Pressable>
          ) : null}
        </View>
      </Card>

      {/* Metadata */}
      <Card style={{ gap: SPACING.sm }}>
        <View style={styles.badgeWrap}>
          <Badge label={exercise.muscleGroup.toUpperCase()} />
          {exercise.secondaryMuscleGroup ? (
            <Badge label={exercise.secondaryMuscleGroup.toUpperCase()} />
          ) : null}
          <Badge label={exercise.equipment.toUpperCase()} />
          <Badge label={exercise.category.toUpperCase()} />
          {exercise.isTimeBased ? <Badge label="TIME-BASED" /> : null}
          {exercise.isBodyweight ? <Badge label="BODYWEIGHT" /> : null}
        </View>
        {exercise.description ? (
          <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, lineHeight: 22 }]}>
            {exercise.description}
          </Text>
        ) : null}
      </Card>

      {/* Coach Recommendation */}
      {coach ? (
        <Card style={{ gap: 8 }}>
          <View style={styles.rowBetween}>
            <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>Strength Coach</Text>
            <Badge
              label={coach.trend.replace('_', ' ').toUpperCase()}
              tone={
                coach.trend === 'improving'
                  ? 'positive'
                  : coach.trend === 'plateau'
                  ? 'warning'
                  : coach.trend === 'declining'
                  ? 'danger'
                  : 'neutral'
              }
            />
          </View>
          <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.text }]}>{coach.summary}</Text>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 19 }]}>
            {coach.explanation}
          </Text>
          <View
            style={[
              styles.targetBox,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <Text style={[TYPOGRAPHY.micro, { color: colors.textMuted }]}>SUGGESTED TARGET</Text>
            <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text }]}>
              {coach.suggestedTarget.label}
            </Text>
          </View>
          {coach.calculatedEstimate ? (
            <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
              Est. 1RM (calculated): {formatWeight(coach.calculatedEstimate.e1rmKg, settings.weightUnit)} —{' '}
              {coach.calculatedEstimate.basis}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {/* Progression Chart */}
      <Card style={{ gap: SPACING.sm }}>
        <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>Progression History</Text>
        <SvgLineChart
          labels={chart.labels}
          values={chart.values}
          unitSuffix={chart.suffix}
          emptyMessage="Log at least 2 completed sessions with this exercise to view progression."
        />
      </Card>

      {/* Personal Records */}
      {prs.length > 0 ? (
        <View>
          <SectionHeader title="Personal Records" />
          <View style={styles.prGrid}>
            {prs.map((pr) => {
              const isEst = isEstimatedRecord(pr.recordType);
              const val =
                pr.recordType === 'max_duration'
                  ? formatDuration(pr.durationSeconds ?? pr.value)
                  : pr.recordType === 'max_reps'
                  ? `${pr.reps ?? pr.value} reps`
                  : pr.recordType === 'max_volume'
                  ? formatVolume(pr.value, settings.weightUnit)
                  : formatWeight(pr.value, settings.weightUnit);
              return (
                <Card key={pr.id} style={styles.prCard}>
                  <Text style={[TYPOGRAPHY.micro, { color: colors.textMuted }]}>
                    {getRecordTypeLabel(pr.recordType).toUpperCase()}
                  </Text>
                  <Text
                    style={[
                      styles.prVal,
                      { color: isEst ? colors.text : colors.positive },
                    ]}
                  >
                    {val}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                    {isEst ? 'Estimate' : 'Confirmed'} · {formatReadableDate(pr.achievedAt)}
                  </Text>
                </Card>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* Past Sessions */}
      <View>
        <SectionHeader title="Logged Sessions" />
        {history.length === 0 ? (
          <Card>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
              No completed sessions with this exercise yet.
            </Text>
          </Card>
        ) : (
          <View style={{ gap: SPACING.sm }}>
            {history.map((snap) => (
              <Card
                key={snap.workoutId}
                onPress={() => router.push(`/workout/${snap.workoutId}`)}
                style={{ gap: 6 }}
              >
                <View style={styles.rowBetween}>
                  <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text }]}>
                    {snap.workoutName}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                    {formatReadableDate(snap.date)}
                  </Text>
                </View>
                {snap.sets
                  .filter((s) => s.completed)
                  .map((s) => (
                    <Text
                      key={s.id}
                      style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}
                    >
                      Set {s.setNumber}
                      {s.isWarmup ? ' (W)' : ''}:{' '}
                      {exercise.isTimeBased
                        ? formatDuration(s.durationSeconds ?? 0)
                        : exercise.isBodyweight
                        ? `${s.reps ?? 0} reps`
                        : `${formatWeight(s.weightKg, settings.weightUnit)} × ${s.reps ?? 0}`}
                      {s.rpe !== null ? ` · RPE ${s.rpe}` : ''}
                    </Text>
                  ))}
              </Card>
            ))}
          </View>
        )}
      </View>

      {exercise.isCustom ? (
        <Button
          label="Delete Custom Exercise"
          icon="trash-outline"
          variant="danger"
          onPress={() => setDeleteConfirm(true)}
        />
      ) : null}

      <ConfirmModal
        visible={deleteConfirm}
        title="Delete Exercise?"
        message={`Delete "${exercise.name}"? This will also remove its history rows and locally stored photo.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDeleteExercise}
        onCancel={() => setDeleteConfirm(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  heroImage: {
    width: '100%',
    height: 220,
    borderRadius: RADII.md,
  },
  heroPlaceholder: {
    width: '100%',
    height: 160,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
    gap: 8,
  },
  photoBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  trashPhotoBtn: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  targetBox: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 2,
  },
  prGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  prCard: {
    width: '48%',
    flexGrow: 1,
    gap: 2,
  },
  prVal: {
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
