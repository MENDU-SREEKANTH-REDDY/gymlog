import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ExercisePickerModal } from '../../components/ExercisePickerModal';
import { RestTimerBar } from '../../components/RestTimerBar';
import { Badge, Button, Card, ConfirmModal, EmptyState } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import {
  addExerciseToWorkout,
  addSetToWorkoutExercise,
  deleteExerciseSet,
  deleteWorkout,
  duplicateWorkout,
  finishWorkout,
  getAllExercises,
  getLatestCompletedSetsForExercise,
  getWorkoutDetail,
  removeExerciseFromWorkout,
  updateExerciseSet,
  updateWorkoutExerciseNotes,
  updateWorkoutMeta,
} from '../../db/repository';
import { formatClock, formatDuration } from '../../domain/calculations';
import {
  displayWeightToKg,
  formatWeight,
  formatWeightNumber,
  parseDecimalInput,
  parseIntInput,
  parseRpeInput,
} from '../../domain/units';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import {
  Exercise,
  ExerciseSet,
  WeightUnit,
  WorkoutDetail,
} from '../../types/models';

export default function WorkoutDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const { colors, settings, startRestTimer, skipRestTimer, notifyDataChanged } = useApp();

  const [workout, setWorkout] = useState<WorkoutDetail | null>(null);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [prevSummaries, setPrevSummaries] = useState<Record<string, string>>({});
  const [pickerVisible, setPickerVisible] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [removeExTarget, setRemoveExTarget] = useState<{ id: string; name: string } | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [editingMeta, setEditingMeta] = useState(false);
  const [metaName, setMetaName] = useState('');
  const [metaDate, setMetaDate] = useState('');
  const [metaNotes, setMetaNotes] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    const [detail, allEx] = await Promise.all([
      getWorkoutDetail(db, id),
      getAllExercises(db),
    ]);
    setWorkout(detail);
    setExercises(allEx);

    if (detail) {
      setMetaName(detail.name);
      setMetaDate(detail.date);
      setMetaNotes(detail.notes);

      const prevMap: Record<string, string> = {};
      for (const we of detail.exercises) {
        const prev = await getLatestCompletedSetsForExercise(db, we.exerciseId, detail.id);
        if (prev.length > 0) {
          const top = prev[0];
          if (we.exercise.isTimeBased) {
            prevMap[we.exerciseId] = `Last: ${prev.length}× ${formatDuration(top.durationSeconds ?? 0)}`;
          } else if (we.exercise.isBodyweight) {
            prevMap[we.exerciseId] = `Last: ${prev.map((s) => `${s.reps ?? 0}`).join('/')} reps`;
          } else {
            prevMap[we.exerciseId] = `Last: ${formatWeight(top.weightKg, settings.weightUnit)} × ${top.reps ?? 0}`;
          }
        }
      }
      setPrevSummaries(prevMap);
    }
  }, [db, id, settings.weightUnit]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Elapsed workout timer for active sessions (wall-clock based + instant screen-wake sync)
  useEffect(() => {
    if (!workout || workout.status !== 'in_progress') return;
    const startMs = new Date(workout.startedAt).getTime();
    const tick = () => {
      const diff = Number.isFinite(startMs)
        ? Math.max(0, Math.floor((Date.now() - startMs) / 1000))
        : 0;
      setElapsedSeconds(diff);
    };
    tick();
    const timer = setInterval(tick, 1000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [workout?.id, workout?.startedAt, workout?.status]);

  const handleSaveMeta = async () => {
    if (!workout) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(metaDate.trim())) {
      Alert.alert('Invalid Date', 'Use YYYY-MM-DD format.');
      return;
    }
    await updateWorkoutMeta(db, workout.id, {
      name: metaName.trim() || workout.name,
      date: metaDate.trim(),
      notes: metaNotes,
    });
    setEditingMeta(false);
    notifyDataChanged();
    load();
  };

  const handleAddExercise = async (ex: Exercise) => {
    if (!workout) return;
    await addExerciseToWorkout(db, workout.id, ex.id, {
      restSeconds: settings.defaultRestSeconds,
    });
    notifyDataChanged();
    load();
  };

  const handleAddSet = async (weId: string) => {
    await addSetToWorkoutExercise(db, weId);
    notifyDataChanged();
    load();
  };

  const handleDuplicateLastSet = async (weId: string, lastSet: ExerciseSet) => {
    await addSetToWorkoutExercise(db, weId, {
      weightKg: lastSet.weightKg,
      reps: lastSet.reps,
      rpe: lastSet.rpe,
      durationSeconds: lastSet.durationSeconds,
      restSeconds: lastSet.restSeconds,
      isWarmup: lastSet.isWarmup,
    });
    notifyDataChanged();
    load();
  };

  const handleToggleComplete = async (set: ExerciseSet, restSeconds: number) => {
    const next = !set.completed;
    await updateExerciseSet(db, set.id, { completed: next });
    if (next) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (workout?.status === 'in_progress') {
        startRestTimer(set.restSeconds ?? restSeconds ?? settings.defaultRestSeconds, {
          workoutId: workout.id,
          workoutName: workout.name,
        });
      }
    }
    notifyDataChanged();
    load();
  };

  const handleDeleteSet = async (setId: string) => {
    await deleteExerciseSet(db, setId);
    notifyDataChanged();
    load();
  };

  const handleFinish = async () => {
    if (!workout) return;
    const completedCount = workout.exercises.reduce(
      (sum, we) => sum + we.sets.filter((s) => s.completed).length,
      0
    );
    if (completedCount === 0) {
      Alert.alert(
        'No Completed Sets',
        'Mark at least one set complete before finishing, or keep logging.',
        [
          { text: 'Keep Logging', style: 'cancel' },
          {
            text: 'Finish Anyway',
            onPress: async () => {
              await finishWorkout(db, workout.id, elapsedSeconds);
              skipRestTimer();
              notifyDataChanged();
              load();
            },
          },
        ]
      );
      return;
    }

    const res = await finishWorkout(db, workout.id, elapsedSeconds);
    skipRestTimer();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    notifyDataChanged();
    Alert.alert(
      'Workout Saved',
      res.newPrCount > 0
        ? `Session complete! You set ${res.newPrCount} new personal record${res.newPrCount === 1 ? '' : 's'}.`
        : 'Session saved to your local workout history.',
      [{ text: 'Done', onPress: () => router.replace('/(tabs)') }]
    );
  };

  const handleDeleteWorkout = async () => {
    if (!workout) return;
    setDeleteConfirm(false);
    if (workout.status === 'in_progress') {
      skipRestTimer();
    }
    await deleteWorkout(db, workout.id);
    notifyDataChanged();
    router.back();
  };

  const handleDuplicateWorkout = async () => {
    if (!workout) return;
    const newId = await duplicateWorkout(db, workout.id);
    notifyDataChanged();
    router.replace(`/workout/${newId}`);
  };

  if (!workout) {
    return (
      <View style={[styles.center, { backgroundColor: colors.bg }]}>
        <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary }]}>Loading workout...</Text>
      </View>
    );
  }

  const isInProgress = workout.status === 'in_progress';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <Stack.Screen
        options={{
          title: workout.name,
          headerRight: () => (
            <Pressable
              onPress={() => setEditingMeta((v) => !v)}
              hitSlop={10}
              style={{ paddingHorizontal: 4 }}
            >
              <Ionicons name="create-outline" size={22} color={colors.text} />
            </Pressable>
          ),
        }}
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={80}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Status Header */}
          <Card style={{ gap: SPACING.sm }}>
            <View style={styles.rowBetween}>
              <Badge
                label={isInProgress ? 'IN PROGRESS' : 'COMPLETED'}
                tone={isInProgress ? 'positive' : 'neutral'}
              />
              <Text style={[styles.clockText, { color: colors.text }]}>
                {isInProgress
                  ? formatClock(elapsedSeconds)
                  : formatDuration(workout.durationSeconds)}
              </Text>
            </View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              Date: {workout.date}
            </Text>
            {editingMeta ? (
              <View style={{ gap: 8, marginTop: 4 }}>
                <TextInput
                  value={metaName}
                  onChangeText={setMetaName}
                  placeholder="Workout name"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.metaInput,
                    { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surfaceElevated },
                  ]}
                />
                <TextInput
                  value={metaDate}
                  onChangeText={setMetaDate}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.metaInput,
                    { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.surfaceElevated },
                  ]}
                />
                <TextInput
                  value={metaNotes}
                  onChangeText={setMetaNotes}
                  placeholder="Workout notes"
                  placeholderTextColor={colors.textMuted}
                  multiline
                  style={[
                    styles.metaInput,
                    {
                      color: colors.text,
                      borderColor: colors.borderStrong,
                      backgroundColor: colors.surfaceElevated,
                      minHeight: 60,
                      textAlignVertical: 'top',
                    },
                  ]}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button
                    label="Save"
                    compact
                    onPress={handleSaveMeta}
                    style={{ flex: 1 }}
                  />
                  <Button
                    label="Cancel"
                    variant="secondary"
                    compact
                    onPress={() => setEditingMeta(false)}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            ) : workout.notes ? (
              <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                {workout.notes}
              </Text>
            ) : null}
          </Card>

          {/* Rest Timer */}
          <RestTimerBar />

          {/* Exercises & Inline Set Loggers */}
          {workout.exercises.length === 0 ? (
            <EmptyState
              icon="barbell-outline"
              title="No exercises added yet"
              subtitle="Add exercises to start logging sets, weights, reps, RPE, and notes."
              actionLabel="Add Exercise"
              onAction={() => setPickerVisible(true)}
            />
          ) : (
            workout.exercises.map((we) => {
              const ex = we.exercise;
              const prevText = prevSummaries[we.exerciseId];
              const lastSet = we.sets[we.sets.length - 1];

              return (
                <Card key={we.id} style={{ gap: SPACING.md }}>
                  <View style={styles.rowBetween}>
                    <Pressable
                      onPress={() => router.push(`/exercise/${ex.id}`)}
                      style={styles.exTitleWrap}
                    >
                      {ex.photoUri ? (
                        <Image source={{ uri: ex.photoUri }} style={styles.exThumb} />
                      ) : (
                        <View style={[styles.exThumbPlaceholder, { backgroundColor: colors.surfaceElevated }]}>
                          <Ionicons name="barbell-outline" size={16} color={colors.textMuted} />
                        </View>
                      )}
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>{ex.name}</Text>
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                          {ex.muscleGroup} · Rest {we.restSeconds}s
                          {prevText ? ` · ${prevText}` : ''}
                        </Text>
                      </View>
                    </Pressable>
                    <Pressable
                      onPress={() => setRemoveExTarget({ id: we.id, name: ex.name })}
                      hitSlop={10}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
                    </Pressable>
                  </View>

                  {/* Set Table Headers */}
                  <View style={styles.tableHeader}>
                    <Text style={[styles.colSet, styles.headerLabel, { color: colors.textMuted }]}>
                      SET
                    </Text>
                    {ex.isTimeBased ? (
                      <Text style={[styles.colWide, styles.headerLabel, { color: colors.textMuted }]}>
                        SEC
                      </Text>
                    ) : (
                      <>
                        {!ex.isBodyweight ? (
                          <Text style={[styles.colInput, styles.headerLabel, { color: colors.textMuted }]}>
                            {settings.weightUnit.toUpperCase()}
                          </Text>
                        ) : (
                          <Text style={[styles.colInput, styles.headerLabel, { color: colors.textMuted }]}>
                            LOAD
                          </Text>
                        )}
                        <Text style={[styles.colInput, styles.headerLabel, { color: colors.textMuted }]}>
                          REPS
                        </Text>
                      </>
                    )}
                    {settings.defaultRpeEnabled ? (
                      <Text style={[styles.colRpe, styles.headerLabel, { color: colors.textMuted }]}>
                        RPE
                      </Text>
                    ) : null}
                    <Text style={[styles.colDone, styles.headerLabel, { color: colors.textMuted }]}>
                      DONE
                    </Text>
                  </View>

                  {/* Set Rows */}
                  <View style={{ gap: 6 }}>
                    {we.sets.map((s) => (
                      <SetRowEditor
                        key={s.id}
                        set={s}
                        unit={settings.weightUnit}
                        isBodyweight={ex.isBodyweight}
                        isTimeBased={ex.isTimeBased}
                        showRpe={settings.defaultRpeEnabled}
                        onChange={async (patch) => {
                          await updateExerciseSet(db, s.id, patch);
                          notifyDataChanged();
                        }}
                        onToggleComplete={() => handleToggleComplete(s, we.restSeconds)}
                        onDelete={() => handleDeleteSet(s.id)}
                        onToggleWarmup={async () => {
                          await updateExerciseSet(db, s.id, { isWarmup: !s.isWarmup });
                          notifyDataChanged();
                          load();
                        }}
                      />
                    ))}
                  </View>

                  {/* Exercise Notes */}
                  <TextInput
                    defaultValue={we.notes}
                    onEndEditing={(e) => {
                      updateWorkoutExerciseNotes(db, we.id, e.nativeEvent.text).catch(() => {});
                    }}
                    placeholder="Personal notes for this exercise..."
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.noteInput,
                      {
                        backgroundColor: colors.surfaceElevated,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />

                  {/* Set Controls */}
                  <View style={styles.setButtons}>
                    <Button
                      label="Add Set"
                      icon="add"
                      variant="secondary"
                      compact
                      onPress={() => handleAddSet(we.id)}
                      style={{ flex: 1 }}
                    />
                    {lastSet ? (
                      <Button
                        label="Duplicate"
                        icon="copy-outline"
                        variant="secondary"
                        compact
                        onPress={() => handleDuplicateLastSet(we.id, lastSet)}
                      />
                    ) : null}
                    <Pressable
                      onPress={() =>
                        startRestTimer(we.restSeconds || settings.defaultRestSeconds, {
                          workoutId: workout.id,
                          workoutName: workout.name,
                        })
                      }
                      style={[
                        styles.timerShortcut,
                        { backgroundColor: colors.surfaceElevated, borderColor: colors.borderStrong },
                      ]}
                    >
                      <Ionicons name="timer-outline" size={18} color={colors.text} />
                    </Pressable>
                  </View>
                </Card>
              );
            })
          )}

          {/* Add Exercise + Session Actions */}
          <Button
            label="Add Exercise"
            icon="add"
            variant="secondary"
            onPress={() => setPickerVisible(true)}
          />

          {isInProgress ? (
            <Button
              label="Finish & Save Workout"
              icon="checkmark-circle-outline"
              onPress={handleFinish}
              style={{ minHeight: 52 }}
            />
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                label="Duplicate Session"
                icon="copy-outline"
                variant="secondary"
                onPress={handleDuplicateWorkout}
                style={{ flex: 1 }}
              />
              <Button
                label="Delete"
                icon="trash-outline"
                variant="danger"
                onPress={() => setDeleteConfirm(true)}
              />
            </View>
          )}

          {isInProgress ? (
            <Button
              label="Discard Workout"
              variant="danger"
              compact
              onPress={() => setDeleteConfirm(true)}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <ExercisePickerModal
        visible={pickerVisible}
        exercises={exercises}
        onSelect={handleAddExercise}
        onClose={() => setPickerVisible(false)}
        onCreateNew={() => router.push('/exercise/new')}
      />

      <ConfirmModal
        visible={deleteConfirm}
        title={isInProgress ? 'Discard Workout?' : 'Delete Workout?'}
        message="This permanently removes this workout and all its logged sets. Personal records will recalculate automatically."
        confirmLabel="Delete"
        destructive
        onConfirm={handleDeleteWorkout}
        onCancel={() => setDeleteConfirm(false)}
      />

      <ConfirmModal
        visible={Boolean(removeExTarget)}
        title="Remove Exercise?"
        message={`Remove "${removeExTarget?.name ?? ''}" and its sets from this workout?`}
        confirmLabel="Remove"
        destructive
        onConfirm={async () => {
          if (removeExTarget) {
            await removeExerciseFromWorkout(db, removeExTarget.id);
            setRemoveExTarget(null);
            notifyDataChanged();
            load();
          }
        }}
        onCancel={() => setRemoveExTarget(null)}
      />
    </SafeAreaView>
  );
}

function SetRowEditor({
  set,
  unit,
  isBodyweight,
  isTimeBased,
  showRpe,
  onChange,
  onToggleComplete,
  onDelete,
  onToggleWarmup,
}: {
  set: ExerciseSet;
  unit: WeightUnit;
  isBodyweight: boolean;
  isTimeBased: boolean;
  showRpe: boolean;
  onChange: (patch: Partial<Pick<ExerciseSet, 'weightKg' | 'reps' | 'rpe' | 'durationSeconds'>>) => void;
  onToggleComplete: () => void;
  onDelete: () => void;
  onToggleWarmup: () => void;
}) {
  const { colors } = useApp();
  const [weightText, setWeightText] = useState(
    set.weightKg !== null ? formatWeightNumber(set.weightKg, unit) : ''
  );
  const [repsText, setRepsText] = useState(set.reps !== null ? String(set.reps) : '');
  const [durText, setDurText] = useState(
    set.durationSeconds !== null ? String(set.durationSeconds) : ''
  );
  const [rpeText, setRpeText] = useState(set.rpe !== null ? String(set.rpe) : '');

  useEffect(() => {
    setWeightText(set.weightKg !== null ? formatWeightNumber(set.weightKg, unit) : '');
  }, [set.weightKg, unit]);

  return (
    <View
      style={[
        styles.setRow,
        {
          backgroundColor: set.completed ? colors.positiveBg : colors.surfaceElevated,
          borderColor: set.completed ? colors.positive : colors.border,
        },
      ]}
    >
      {/* Set # / Warmup toggle */}
      <Pressable onPress={onToggleWarmup} onLongPress={onDelete} style={styles.colSet}>
        <Text
          style={[
            styles.setNum,
            { color: set.isWarmup ? colors.warning : set.completed ? colors.positive : colors.text },
          ]}
        >
          {set.isWarmup ? 'W' : set.setNumber}
        </Text>
      </Pressable>

      {isTimeBased ? (
        <TextInput
          value={durText}
          onChangeText={(txt) => {
            setDurText(txt);
            const parsed = parseIntInput(txt);
            onChange({ durationSeconds: parsed });
          }}
          keyboardType="number-pad"
          placeholder="45"
          placeholderTextColor={colors.textMuted}
          style={[styles.cellInput, styles.colWide, { color: colors.text, borderColor: colors.border }]}
        />
      ) : (
        <>
          {!isBodyweight ? (
            <TextInput
              value={weightText}
              onChangeText={(txt) => {
                setWeightText(txt);
                const parsed = parseDecimalInput(txt);
                onChange({ weightKg: parsed !== null ? displayWeightToKg(parsed, unit) : null });
              }}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={colors.textMuted}
              style={[styles.cellInput, styles.colInput, { color: colors.text, borderColor: colors.border }]}
            />
          ) : (
            <View style={[styles.colInput, { alignItems: 'center' }]}>
              <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textMuted }]}>BW</Text>
            </View>
          )}
          <TextInput
            value={repsText}
            onChangeText={(txt) => {
              setRepsText(txt);
              const parsed = parseIntInput(txt);
              onChange({ reps: parsed });
            }}
            keyboardType="number-pad"
            placeholder="10"
            placeholderTextColor={colors.textMuted}
            style={[styles.cellInput, styles.colInput, { color: colors.text, borderColor: colors.border }]}
          />
        </>
      )}

      {showRpe ? (
        <TextInput
          value={rpeText}
          onChangeText={(txt) => {
            setRpeText(txt);
            if (txt.trim() === '') {
              onChange({ rpe: null });
              return;
            }
            const parsed = parseRpeInput(txt);
            if (parsed !== null) onChange({ rpe: parsed });
          }}
          keyboardType="decimal-pad"
          placeholder="8"
          placeholderTextColor={colors.textMuted}
          style={[styles.cellInput, styles.colRpe, { color: colors.text, borderColor: colors.border }]}
        />
      ) : null}

      <View style={styles.colDoneActions}>
        <Pressable
          onPress={onToggleComplete}
          style={[
            styles.checkBtn,
            {
              backgroundColor: set.completed ? colors.positive : colors.surface,
              borderColor: set.completed ? colors.positive : colors.borderStrong,
            },
          ]}
        >
          <Ionicons
            name="checkmark"
            size={18}
            color={set.completed ? '#09090B' : colors.textMuted}
          />
        </Pressable>
        <Pressable onPress={onDelete} hitSlop={8}>
          <Ionicons name="close" size={16} color={colors.textMuted} />
        </Pressable>
      </View>
    </View>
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
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  clockText: {
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  metaInput: {
    borderWidth: 1,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  exTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  exThumb: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
  },
  exThumbPlaceholder: {
    width: 38,
    height: 38,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    gap: 6,
  },
  headerLabel: {
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 6,
  },
  colSet: { width: 32, alignItems: 'center', justifyContent: 'center' },
  colInput: { flex: 1 },
  colWide: { flex: 2 },
  colRpe: { width: 48 },
  colDone: { width: 62 },
  colDoneActions: {
    width: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  setNum: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  cellInput: {
    height: 40,
    borderWidth: 1,
    borderRadius: RADII.sm,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    paddingHorizontal: 4,
  },
  checkBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteInput: {
    borderWidth: 1,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  setButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  timerShortcut: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
