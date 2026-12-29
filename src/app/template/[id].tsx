import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ExercisePickerModal } from '../../components/ExercisePickerModal';
import { Button, Card, EmptyState, FieldInput } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import {
  getAllExercises,
  getTemplateById,
  saveTemplate,
} from '../../db/repository';
import { parseIntInput } from '../../domain/units';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { Exercise } from '../../types/models';

interface DraftTemplateExercise {
  key: string;
  exercise: Exercise;
  targetSets: string;
  targetRepMin: string;
  targetRepMax: string;
  restSeconds: string;
}

export default function TemplateEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const db = useSQLiteContext();
  const { colors, settings, notifyDataChanged } = useApp();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [items, setItems] = useState<DraftTemplateExercise[]>([]);
  const [allExercises, setAllExercises] = useState<Exercise[]>([]);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [saving, setSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      const load = async () => {
        const exList = await getAllExercises(db);
        setAllExercises(exList);
        if (!isNew && id) {
          const tpl = await getTemplateById(db, id);
          if (tpl) {
            setName(tpl.name);
            setDescription(tpl.description);
            setItems(
              (tpl.exercises ?? [])
                .filter((te) => te.exercise)
                .map((te, idx) => ({
                  key: `${te.id}_${idx}`,
                  exercise: te.exercise!,
                  targetSets: String(te.targetSets),
                  targetRepMin: String(te.targetRepMin),
                  targetRepMax: String(te.targetRepMax),
                  restSeconds: String(te.restSeconds),
                }))
            );
          }
        }
      };
      load();
    }, [db, id, isNew])
  );

  const handleAdd = (ex: Exercise) => {
    setItems((prev) => [
      ...prev,
      {
        key: `${ex.id}_${Date.now()}`,
        exercise: ex,
        targetSets: '3',
        targetRepMin: String(settings.coachRepMin),
        targetRepMax: String(settings.coachRepMax),
        restSeconds: String(settings.defaultRestSeconds),
      },
    ]);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Name Required', 'Please enter a template name.');
      return;
    }
    if (items.length === 0) {
      Alert.alert('Add Exercises', 'Add at least one exercise to save this template.');
      return;
    }
    setSaving(true);
    try {
      await saveTemplate(db, {
        id: isNew ? undefined : id,
        name: name.trim(),
        description: description.trim(),
        exercises: items.map((it) => ({
          exerciseId: it.exercise.id,
          targetSets: Math.max(1, parseIntInput(it.targetSets) ?? 3),
          targetRepMin: Math.max(1, parseIntInput(it.targetRepMin) ?? 8),
          targetRepMax: Math.max(
            parseIntInput(it.targetRepMin) ?? 8,
            parseIntInput(it.targetRepMax) ?? 12
          ),
          restSeconds: Math.max(15, parseIntInput(it.restSeconds) ?? 90),
        })),
      });
      notifyDataChanged();
      router.back();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to save template.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: isNew ? 'New Template' : 'Edit Template' }} />

      <Card style={{ gap: SPACING.md }}>
        <FieldInput
          label="Template Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g., Arms & Shoulders, Push A"
        />
        <FieldInput
          label="Description (optional)"
          value={description}
          onChangeText={setDescription}
          placeholder="Brief focus or split description"
        />
      </Card>

      {items.length === 0 ? (
        <EmptyState
          icon="list-outline"
          title="No exercises yet"
          subtitle="Add exercises and customize target sets, reps, and rest times."
          actionLabel="Add Exercise"
          onAction={() => setPickerVisible(true)}
        />
      ) : (
        <View style={{ gap: SPACING.sm }}>
          {items.map((it, idx) => (
            <Card key={it.key} style={{ gap: SPACING.sm }}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text }]}>
                    {idx + 1}. {it.exercise.name}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                    {it.exercise.muscleGroup} · {it.exercise.equipment}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setItems((prev) => prev.filter((x) => x.key !== it.key))}
                  hitSlop={8}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </Pressable>
              </View>

              <View style={styles.grid}>
                <MiniField
                  label="Sets"
                  value={it.targetSets}
                  onChangeText={(v) =>
                    setItems((prev) =>
                      prev.map((x) => (x.key === it.key ? { ...x, targetSets: v } : x))
                    )
                  }
                />
                <MiniField
                  label="Min Reps"
                  value={it.targetRepMin}
                  onChangeText={(v) =>
                    setItems((prev) =>
                      prev.map((x) => (x.key === it.key ? { ...x, targetRepMin: v } : x))
                    )
                  }
                />
                <MiniField
                  label="Max Reps"
                  value={it.targetRepMax}
                  onChangeText={(v) =>
                    setItems((prev) =>
                      prev.map((x) => (x.key === it.key ? { ...x, targetRepMax: v } : x))
                    )
                  }
                />
                <MiniField
                  label="Rest (s)"
                  value={it.restSeconds}
                  onChangeText={(v) =>
                    setItems((prev) =>
                      prev.map((x) => (x.key === it.key ? { ...x, restSeconds: v } : x))
                    )
                  }
                />
              </View>
            </Card>
          ))}
        </View>
      )}

      <Button
        label="Add Exercise"
        icon="add"
        variant="secondary"
        onPress={() => setPickerVisible(true)}
      />
      <Button
        label={saving ? 'Saving...' : 'Save Template'}
        icon="checkmark"
        disabled={saving}
        onPress={handleSave}
      />

      <ExercisePickerModal
        visible={pickerVisible}
        exercises={allExercises}
        onSelect={handleAdd}
        onClose={() => setPickerVisible(false)}
      />
    </ScrollView>
  );
}

function MiniField({
  label,
  value,
  onChangeText,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
}) {
  const { colors } = useApp();
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={[TYPOGRAPHY.micro, { color: colors.textMuted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType="number-pad"
        style={[
          styles.miniInput,
          { backgroundColor: colors.surfaceElevated, borderColor: colors.border, color: colors.text },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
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
  grid: {
    flexDirection: 'row',
    gap: 8,
  },
  miniInput: {
    borderWidth: 1,
    borderRadius: RADII.sm,
    height: 40,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '600',
  },
});
