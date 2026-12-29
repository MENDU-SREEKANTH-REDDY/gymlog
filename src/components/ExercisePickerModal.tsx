import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { RADII, SPACING, TYPOGRAPHY } from '../theme/tokens';
import { Exercise, MUSCLE_GROUPS, MuscleGroup } from '../types/models';
import { Chip } from './ui';

export function ExercisePickerModal({
  visible,
  exercises,
  onSelect,
  onClose,
  title = 'Add Exercise',
  onCreateNew,
}: {
  visible: boolean;
  exercises: Exercise[];
  onSelect: (exercise: Exercise) => void;
  onClose: () => void;
  title?: string;
  onCreateNew?: () => void;
}) {
  const { colors } = useApp();
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | 'All'>('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises.filter((ex) => {
      if (muscle !== 'All' && ex.muscleGroup !== muscle && ex.secondaryMuscleGroup !== muscle) {
        return false;
      }
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.muscleGroup.toLowerCase().includes(q) ||
        ex.equipment.toLowerCase().includes(q)
      );
    });
  }, [exercises, muscle, query]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>{title}</Text>
          <View style={styles.headerActions}>
            {onCreateNew ? (
              <Pressable
                onPress={() => {
                  onClose();
                  onCreateNew();
                }}
                style={[styles.newBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
              >
                <Ionicons name="add" size={16} color={colors.text} />
                <Text style={[TYPOGRAPHY.captionMedium, { color: colors.text }]}>New</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </Pressable>
          </View>
        </View>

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
              placeholder="Search exercise, muscle, or equipment"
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

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            <Chip label="All" active={muscle === 'All'} onPress={() => setMuscle('All')} />
            {MUSCLE_GROUPS.map((m) => (
              <Chip key={m} label={m} active={muscle === m} onPress={() => setMuscle(m)} />
            ))}
          </ScrollView>
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: SPACING.lg, gap: 8 }}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                onSelect(item);
                onClose();
              }}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: pressed ? colors.surfacePressed : colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              {item.photoUri ? (
                <Image source={{ uri: item.photoUri }} style={styles.thumb} />
              ) : (
                <View style={[styles.thumbPlaceholder, { backgroundColor: colors.surfaceElevated }]}>
                  <Ionicons name="barbell-outline" size={18} color={colors.textMuted} />
                </View>
              )}
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.text }]}>{item.name}</Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                  {item.muscleGroup} · {item.equipment}
                  {item.isTimeBased ? ' · Timed' : item.isBodyweight ? ' · BW' : ''}
                </Text>
              </View>
              <Ionicons name="add-circle-outline" size={22} color={colors.textSecondary} />
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={{ paddingVertical: 40, alignItems: 'center', gap: 6 }}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.textSecondary }]}>
                No exercises match your search
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                Try another keyword or create a custom exercise.
              </Text>
            </View>
          }
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  searchWrap: {
    paddingTop: SPACING.md,
    gap: SPACING.sm,
  },
  searchBox: {
    marginHorizontal: SPACING.lg,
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
  chipsRow: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xs,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: SPACING.md,
    borderWidth: 1,
    borderRadius: RADII.md,
  },
  thumb: {
    width: 42,
    height: 42,
    borderRadius: RADII.sm,
  },
  thumbPlaceholder: {
    width: 42,
    height: 42,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
