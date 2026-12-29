import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, ConfirmModal, EmptyState } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import {
  deleteWorkout,
  duplicateWorkout,
  getWorkoutSummaries,
} from '../../db/repository';
import { formatDuration, formatReadableDate } from '../../domain/calculations';
import { formatVolume } from '../../domain/units';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { WorkoutSummary } from '../../types/models';

export default function HistoryScreen() {
  const db = useSQLiteContext();
  const { colors, settings, refreshToken, notifyDataChanged } = useApp();
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([]);
  const [query, setQuery] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<WorkoutSummary | null>(null);

  const load = useCallback(async () => {
    const list = await getWorkoutSummaries(db, { status: 'completed' });
    setWorkouts(list);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, refreshToken])
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return workouts;
    return workouts.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        w.date.includes(q) ||
        w.exerciseNames.some((n) => n.toLowerCase().includes(q))
    );
  }, [query, workouts]);

  const handleDuplicate = async (id: string) => {
    const newId = await duplicateWorkout(db, id);
    notifyDataChanged();
    router.push(`/workout/${newId}`);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteWorkout(db, deleteTarget.id);
    setDeleteTarget(null);
    notifyDataChanged();
    load();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['bottom']}>
      <View style={styles.searchWrap}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search workout, date, or exercise..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
          />
        </View>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <Card onPress={() => router.push(`/workout/${item.id}`)} style={{ gap: 8 }}>
            <View style={styles.rowBetween}>
              <Text style={[TYPOGRAPHY.heading, { color: colors.text, flex: 1 }]}>
                {item.name}
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                {formatReadableDate(item.date)}
              </Text>
            </View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]} numberOfLines={2}>
              {item.exerciseNames.join(' · ') || 'No exercises'}
            </Text>
            <View style={[styles.statsRow, { borderTopColor: colors.border }]}>
              <Text style={[TYPOGRAPHY.captionMedium, { color: colors.text }]}>
                {item.completedSets}/{item.totalSets} sets
              </Text>
              <Text style={[TYPOGRAPHY.captionMedium, { color: colors.text }]}>
                {formatDuration(item.durationSeconds)}
              </Text>
              <Text style={[TYPOGRAPHY.captionMedium, { color: colors.text }]}>
                {item.hasOnlyBodyweight
                  ? 'Bodyweight'
                  : formatVolume(item.totalVolumeKg, settings.weightUnit)}
              </Text>
            </View>
            {item.notes ? (
              <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]} numberOfLines={1}>
                Note: {item.notes}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button
                label="Duplicate"
                icon="copy-outline"
                variant="secondary"
                compact
                onPress={() => handleDuplicate(item.id)}
                style={{ flex: 1 }}
              />
              <Pressable
                onPress={() => setDeleteTarget(item)}
                style={[
                  styles.delBtn,
                  { backgroundColor: colors.dangerBg, borderColor: colors.danger },
                ]}
              >
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
              </Pressable>
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="time-outline"
            title="No workout history yet"
            subtitle="Completed workouts persist offline here and can be inspected, edited, duplicated, or deleted anytime."
            actionLabel="Start Workout"
            onAction={() => router.push('/workout/new')}
          />
        }
      />

      <ConfirmModal
        visible={Boolean(deleteTarget)}
        title="Delete Workout?"
        message={`Delete "${deleteTarget?.name ?? ''}" from ${deleteTarget?.date ?? ''}? Personal records will recalculate automatically.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  searchWrap: {
    padding: SPACING.lg,
    paddingBottom: SPACING.sm,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  list: {
    padding: SPACING.lg,
    paddingTop: SPACING.xs,
    gap: SPACING.sm,
    paddingBottom: SPACING.xxxl,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 8,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  delBtn: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
