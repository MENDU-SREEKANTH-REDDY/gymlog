import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, Button, Chip, EmptyState } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { getAllExercises } from '../../db/repository';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import {
  EQUIPMENT_TYPES,
  EquipmentType,
  Exercise,
  MUSCLE_GROUPS,
  MuscleGroup,
} from '../../types/models';

export default function ExercisesScreen() {
  const db = useSQLiteContext();
  const { colors, refreshToken } = useApp();
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | 'All'>('All');
  const [equipmentFilter, setEquipmentFilter] = useState<EquipmentType | 'All'>('All');
  const [showFilters, setShowFilters] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await getAllExercises(db);
      setExercises(list);
    } catch {
      // ignore cleanly
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, refreshToken])
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises.filter((ex) => {
      if (
        muscleFilter !== 'All' &&
        ex.muscleGroup !== muscleFilter &&
        ex.secondaryMuscleGroup !== muscleFilter
      ) {
        return false;
      }
      if (equipmentFilter !== 'All' && ex.equipment !== equipmentFilter) {
        return false;
      }
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.muscleGroup.toLowerCase().includes(q) ||
        ex.equipment.toLowerCase().includes(q) ||
        (ex.secondaryMuscleGroup?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [equipmentFilter, exercises, muscleFilter, query]);

  const activeFilterCount =
    (muscleFilter !== 'All' ? 1 : 0) + (equipmentFilter !== 'All' ? 1 : 0);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      <View style={styles.header}>
        <Text style={[TYPOGRAPHY.display, { color: colors.text }]}>Exercises</Text>
        <Button
          label="Add"
          icon="add"
          compact
          onPress={() => router.push('/exercise/new')}
        />
      </View>

      {/* Search + filter toggle */}
      <View style={styles.searchRow}>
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
            placeholder="Search exercises..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
            autoCorrect={false}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          onPress={() => setShowFilters((v) => !v)}
          style={[
            styles.filterToggle,
            {
              backgroundColor:
                activeFilterCount > 0 || showFilters ? colors.primary : colors.surface,
              borderColor:
                activeFilterCount > 0 || showFilters ? colors.primary : colors.border,
            },
          ]}
        >
          <Ionicons
            name="options-outline"
            size={20}
            color={
              activeFilterCount > 0 || showFilters ? colors.primaryText : colors.text
            }
          />
        </Pressable>
      </View>

      {/* Muscle group horizontal chips */}
      <View style={{ paddingBottom: SPACING.sm }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScroll}
        >
          <Chip
            label="All Muscles"
            active={muscleFilter === 'All'}
            onPress={() => setMuscleFilter('All')}
          />
          {MUSCLE_GROUPS.map((mg) => (
            <Chip
              key={mg}
              label={mg}
              active={muscleFilter === mg}
              onPress={() => setMuscleFilter(mg)}
            />
          ))}
        </ScrollView>
      </View>

      {/* Equipment expandable chips */}
      {showFilters ? (
        <View style={{ paddingBottom: SPACING.sm }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsScroll}
          >
            <Chip
              label="All Equipment"
              active={equipmentFilter === 'All'}
              onPress={() => setEquipmentFilter('All')}
            />
            {EQUIPMENT_TYPES.map((eq) => (
              <Chip
                key={eq}
                label={eq}
                active={equipmentFilter === eq}
                onPress={() => setEquipmentFilter(eq)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.countBar}>
        <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
          {filtered.length} {filtered.length === 1 ? 'exercise' : 'exercises'}
        </Text>
        {activeFilterCount > 0 ? (
          <Pressable
            onPress={() => {
              setMuscleFilter('All');
              setEquipmentFilter('All');
            }}
          >
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textSecondary }]}>
              Clear filters
            </Text>
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/exercise/${item.id}`)}
            style={({ pressed }) => [
              styles.card,
              {
                backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            {item.photoUri ? (
              <Image source={{ uri: item.photoUri }} style={styles.thumb} />
            ) : (
              <View style={[styles.thumbBox, { backgroundColor: colors.surfaceElevated }]}>
                <Ionicons name="barbell-outline" size={20} color={colors.textMuted} />
              </View>
            )}
            <View style={{ flex: 1, gap: 4 }}>
              <View style={styles.titleRow}>
                <Text
                  style={[TYPOGRAPHY.bodySemi, { color: colors.text, flexShrink: 1 }]}
                  numberOfLines={1}
                >
                  {item.name}
                </Text>
                {item.isCustom ? <Badge label="CUSTOM" /> : null}
              </View>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                {item.muscleGroup}
                {item.secondaryMuscleGroup ? ` / ${item.secondaryMuscleGroup}` : ''} ·{' '}
                {item.equipment}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="search-outline"
            title="No exercises found"
            subtitle="Adjust your filters or add your own custom exercise with photos."
            actionLabel="Create Exercise"
            onAction={() => router.push('/exercise/new')}
          />
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.md,
  },
  searchRow: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.lg,
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: RADII.md,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  filterToggle: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsScroll: {
    paddingHorizontal: SPACING.lg,
    gap: 8,
  },
  countBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xs,
  },
  list: {
    padding: SPACING.lg,
    paddingTop: SPACING.xs,
    gap: SPACING.sm,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: SPACING.md,
    borderWidth: 1,
    borderRadius: RADII.lg,
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: RADII.md,
  },
  thumbBox: {
    width: 48,
    height: 48,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
