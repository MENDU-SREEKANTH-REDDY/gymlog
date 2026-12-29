import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, Card, ConfirmModal, EmptyState, SectionHeader } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import {
  createWorkout,
  deleteTemplate,
  duplicateWorkout,
  getActiveWorkout,
  getAllTemplates,
  getWorkoutSummaries,
} from '../../db/repository';
import { formatDuration, formatReadableDate } from '../../domain/calculations';
import { formatVolume } from '../../domain/units';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { Workout, WorkoutSummary, WorkoutTemplate } from '../../types/models';

export default function WorkoutsScreen() {
  const db = useSQLiteContext();
  const { colors, settings, refreshToken, notifyDataChanged } = useApp();
  const [active, setActive] = useState<Workout | null>(null);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [recentHistory, setRecentHistory] = useState<WorkoutSummary[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<WorkoutTemplate | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [act, tpls, hist] = await Promise.all([
        getActiveWorkout(db),
        getAllTemplates(db),
        getWorkoutSummaries(db, { status: 'completed', limit: 5 }),
      ]);
      setActive(act);
      setTemplates(tpls);
      setRecentHistory(hist);
    } catch {
      // ignore cleanly
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, refreshToken])
  );

  const handleStartTemplate = async (tpl: WorkoutTemplate) => {
    if (busy) return;
    setBusy(true);
    try {
      const id = await createWorkout(db, {
        name: tpl.name,
        templateId: tpl.id,
        defaultRestSeconds: settings.defaultRestSeconds,
      });
      notifyDataChanged();
      router.push(`/workout/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (workoutId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const id = await duplicateWorkout(db, workoutId);
      notifyDataChanged();
      router.push(`/workout/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteTemplate = async () => {
    if (!deleteTarget) return;
    await deleteTemplate(db, deleteTarget.id);
    setDeleteTarget(null);
    notifyDataChanged();
    load();
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[TYPOGRAPHY.display, { color: colors.text }]}>Workouts</Text>
          <Button
            label="New Workout"
            icon="add"
            compact
            onPress={() => router.push('/workout/new')}
          />
        </View>

        {active ? (
          <Card
            style={{
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.positive,
              gap: SPACING.sm,
            }}
          >
            <View style={styles.rowBetween}>
              <Badge label="ACTIVE SESSION" tone="positive" />
              <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                {formatReadableDate(active.date)}
              </Text>
            </View>
            <Text style={[TYPOGRAPHY.title, { color: colors.text }]}>{active.name}</Text>
            <Button
              label="Resume Logging"
              icon="play"
              compact
              onPress={() => router.push(`/workout/${active.id}`)}
            />
          </Card>
        ) : null}

        {/* Templates */}
        <View>
          <SectionHeader
            title="Templates"
            actionLabel="+ Create Template"
            onAction={() => router.push('/template/new')}
          />
          <View style={styles.templateList}>
            {templates.map((tpl) => {
              const exCount = tpl.exercises?.length ?? 0;
              const preview = (tpl.exercises ?? [])
                .slice(0, 3)
                .map((e) => e.exercise?.name)
                .filter(Boolean)
                .join(' · ');

              return (
                <Card key={tpl.id} style={{ gap: SPACING.sm }}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.titleLine}>
                        <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>
                          {tpl.name}
                        </Text>
                        <Badge label={tpl.isDefault ? 'DEFAULT' : 'CUSTOM'} />
                      </View>
                      {tpl.description ? (
                        <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                          {tpl.description}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textMuted }]}>
                      {exCount} ex
                    </Text>
                  </View>

                  {preview ? (
                    <Text
                      style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}
                      numberOfLines={1}
                    >
                      {preview}
                      {exCount > 3 ? ` +${exCount - 3} more` : ''}
                    </Text>
                  ) : null}

                  <View style={styles.tplActions}>
                    <Button
                      label="Start"
                      icon="play"
                      compact
                      disabled={busy}
                      onPress={() => handleStartTemplate(tpl)}
                      style={{ flex: 1 }}
                    />
                    <Pressable
                      onPress={() => router.push(`/template/${tpl.id}`)}
                      style={[
                        styles.iconAction,
                        { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                      ]}
                    >
                      <Ionicons name="create-outline" size={18} color={colors.text} />
                    </Pressable>
                    <Pressable
                      onPress={() => setDeleteTarget(tpl)}
                      style={[
                        styles.iconAction,
                        { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                      ]}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </Pressable>
                  </View>
                </Card>
              );
            })}
          </View>
        </View>

        {/* Recent History */}
        <View>
          <SectionHeader
            title="Recent History"
            actionLabel={recentHistory.length > 0 ? 'View All' : undefined}
            onAction={() => router.push('/history')}
          />
          {recentHistory.length === 0 ? (
            <EmptyState
              icon="calendar-outline"
              title="Your workout log is empty"
              subtitle="Completed sessions appear here with sets, duration, volume, and one-tap duplication."
            />
          ) : (
            <View style={{ gap: SPACING.sm }}>
              {recentHistory.map((w) => (
                <Card
                  key={w.id}
                  onPress={() => router.push(`/workout/${w.id}`)}
                  style={{ gap: 6 }}
                >
                  <View style={styles.rowBetween}>
                    <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text }]}>{w.name}</Text>
                    <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                      {formatReadableDate(w.date)}
                    </Text>
                  </View>
                  <Text
                    style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}
                    numberOfLines={1}
                  >
                    {w.completedSets} sets · {formatDuration(w.durationSeconds)} ·{' '}
                    {w.hasOnlyBodyweight
                      ? 'Bodyweight'
                      : formatVolume(w.totalVolumeKg, settings.weightUnit)}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    <Button
                      label="Duplicate"
                      variant="secondary"
                      icon="copy-outline"
                      compact
                      onPress={() => handleDuplicate(w.id)}
                    />
                  </View>
                </Card>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <ConfirmModal
        visible={Boolean(deleteTarget)}
        title="Delete Template"
        message={`Delete "${deleteTarget?.name ?? ''}"? Past completed workouts will not be affected.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleConfirmDeleteTemplate}
        onCancel={() => setDeleteTarget(null)}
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
    gap: SPACING.md,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  templateList: {
    gap: SPACING.sm,
  },
  tplActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  iconAction: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
