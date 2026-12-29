import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Chip, FieldInput } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { createWorkout, getAllTemplates } from '../../db/repository';
import { parseLocalDate, toLocalDateString } from '../../domain/calculations';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { WorkoutTemplate } from '../../types/models';

export default function NewWorkoutScreen() {
  const db = useSQLiteContext();
  const { colors, settings, notifyDataChanged } = useApp();
  const [name, setName] = useState('');
  const [date, setDate] = useState(toLocalDateString());
  const [notes, setNotes] = useState('');
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      getAllTemplates(db).then(setTemplates).catch(() => {});
    }, [db])
  );

  const shiftDate = (deltaDays: number) => {
    const d = parseLocalDate(date);
    d.setDate(d.getDate() + deltaDays);
    setDate(toLocalDateString(d));
  };

  const handleStart = async () => {
    if (busy) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      Alert.alert('Invalid Date', 'Please use YYYY-MM-DD format (e.g. 2026-12-28).');
      return;
    }
    const tpl = templates.find((t) => t.id === selectedTemplateId);
    const finalName = name.trim() || tpl?.name || 'Custom Workout';

    setBusy(true);
    try {
      const id = await createWorkout(db, {
        name: finalName,
        date: date.trim(),
        templateId: selectedTemplateId,
        notes: notes.trim(),
        defaultRestSeconds: settings.defaultRestSeconds,
      });
      notifyDataChanged();
      router.replace(`/workout/${id}`);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to create workout.');
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Card style={{ gap: SPACING.md }}>
          <FieldInput
            label="Workout Name"
            value={name}
            onChangeText={setName}
            placeholder="e.g., Push Day, Morning Full Body"
          />

          <View style={{ gap: 6 }}>
            <FieldInput
              label="Workout Date (YYYY-MM-DD)"
              value={date}
              onChangeText={setDate}
              placeholder="YYYY-MM-DD"
            />
            <View style={styles.dateRow}>
              <Chip label="Yesterday" active={false} onPress={() => shiftDate(-1)} />
              <Chip
                label="Today"
                active={date === toLocalDateString()}
                onPress={() => setDate(toLocalDateString())}
              />
              <Chip label="+1 Day" active={false} onPress={() => shiftDate(1)} />
            </View>
          </View>

          <FieldInput
            label="Notes (optional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Energy level, focus, or warm-up notes"
            multiline
            style={{ minHeight: 72, textAlignVertical: 'top' }}
          />
        </Card>

        <View style={{ gap: SPACING.sm }}>
          <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>
            Choose a Template
          </Text>

          <Pressable
            onPress={() => {
              setSelectedTemplateId(null);
            }}
            style={[
              styles.tplCard,
              {
                backgroundColor:
                  selectedTemplateId === null ? colors.surfaceElevated : colors.surface,
                borderColor:
                  selectedTemplateId === null ? colors.primary : colors.border,
              },
            ]}
          >
            <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text }]}>
              Empty Workout
            </Text>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
              Start blank and add exercises as you go.
            </Text>
          </Pressable>

          {templates.map((tpl) => {
            const active = selectedTemplateId === tpl.id;
            return (
              <Pressable
                key={tpl.id}
                onPress={() => {
                  setSelectedTemplateId(tpl.id);
                  if (!name.trim()) setName(tpl.name);
                }}
                style={[
                  styles.tplCard,
                  {
                    backgroundColor: active ? colors.surfaceElevated : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <View style={styles.tplHeader}>
                  <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text }]}>
                    {tpl.name}
                  </Text>
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                    {tpl.exercises?.length ?? 0} exercises
                  </Text>
                </View>
                {tpl.description ? (
                  <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary }]}>
                    {tpl.description}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <Button
          label={busy ? 'Starting...' : 'Begin Workout'}
          icon="play"
          disabled={busy}
          onPress={handleStart}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.lg,
  },
  dateRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  tplCard: {
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 4,
  },
  tplHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
