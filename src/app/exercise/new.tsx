import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Button, Card, Chip, FieldInput } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { persistPhotoLocally, pickExercisePhoto } from '../../db/photoStorage';
import {
  createExercise,
  getExerciseById,
  setExercisePhoto,
  updateExercise,
} from '../../db/repository';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import {
  EQUIPMENT_TYPES,
  EquipmentType,
  EXERCISE_CATEGORIES,
  ExerciseCategory,
  MUSCLE_GROUPS,
  MuscleGroup,
} from '../../types/models';

export default function NewOrEditExerciseScreen() {
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const isEditing = Boolean(editId);
  const db = useSQLiteContext();
  const { colors, notifyDataChanged } = useApp();

  const [name, setName] = useState('');
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>('Chest');
  const [secondaryMuscle, setSecondaryMuscle] = useState<MuscleGroup | null>(null);
  const [category, setCategory] = useState<ExerciseCategory>('Compound');
  const [equipment, setEquipment] = useState<EquipmentType>('Barbell');
  const [description, setDescription] = useState('');
  const [isBodyweight, setIsBodyweight] = useState(false);
  const [isTimeBased, setIsTimeBased] = useState(false);
  const [pendingPhotoUri, setPendingPhotoUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editId) return;
    getExerciseById(db, editId).then((ex) => {
      if (!ex) return;
      setName(ex.name);
      setMuscleGroup(ex.muscleGroup);
      setSecondaryMuscle(ex.secondaryMuscleGroup);
      setCategory(ex.category);
      setEquipment(ex.equipment);
      setDescription(ex.description);
      setIsBodyweight(ex.isBodyweight);
      setIsTimeBased(ex.isTimeBased);
      setPendingPhotoUri(ex.photoUri ?? null);
    });
  }, [db, editId]);

  const handlePickPhoto = async (source: 'camera' | 'gallery') => {
    const res = await pickExercisePhoto(source);
    if (res.status === 'canceled') return;
    if (res.status === 'permission_denied' || res.status === 'error') {
      Alert.alert('Photo Unavailable', res.message);
      return;
    }
    setPendingPhotoUri(res.uri);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Name Required', 'Please enter an exercise name.');
      return;
    }
    setSaving(true);
    try {
      let exId = editId;
      if (isEditing && editId) {
        await updateExercise(db, editId, {
          name,
          muscleGroup,
          secondaryMuscleGroup: secondaryMuscle === muscleGroup ? null : secondaryMuscle,
          category,
          equipment,
          description,
          isBodyweight,
          isTimeBased,
        });
      } else {
        const created = await createExercise(db, {
          name,
          muscleGroup,
          secondaryMuscleGroup: secondaryMuscle === muscleGroup ? null : secondaryMuscle,
          category,
          equipment,
          description,
          isBodyweight,
          isTimeBased,
        });
        exId = created.id;
      }

      if (exId && pendingPhotoUri && !pendingPhotoUri.includes('/exercise-photos/')) {
        const saved = await persistPhotoLocally(pendingPhotoUri, exId);
        await setExercisePhoto(db, exId, saved.localUri, saved.fileName);
      }

      notifyDataChanged();
      if (isEditing) {
        router.back();
      } else {
        router.replace(`/exercise/${exId}`);
      }
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to save exercise.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Stack.Screen options={{ title: isEditing ? 'Edit Exercise' : 'New Exercise' }} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Card style={{ gap: SPACING.md }}>
          <FieldInput
            label="Exercise Name"
            value={name}
            onChangeText={setName}
            placeholder="e.g., Incline Machine Press"
          />

          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textSecondary }]}>
              Primary Muscle Group
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {MUSCLE_GROUPS.map((m) => (
                <Chip key={m} label={m} active={muscleGroup === m} onPress={() => setMuscleGroup(m)} />
              ))}
            </ScrollView>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textSecondary }]}>
              Secondary Muscle Group (optional)
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label="None" active={secondaryMuscle === null} onPress={() => setSecondaryMuscle(null)} />
              {MUSCLE_GROUPS.filter((m) => m !== muscleGroup).map((m) => (
                <Chip key={m} label={m} active={secondaryMuscle === m} onPress={() => setSecondaryMuscle(m)} />
              ))}
            </ScrollView>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textSecondary }]}>
              Equipment
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {EQUIPMENT_TYPES.map((eq) => (
                <Chip
                  key={eq}
                  label={eq}
                  active={equipment === eq}
                  onPress={() => {
                    setEquipment(eq);
                    if (eq === 'Bodyweight') setIsBodyweight(true);
                  }}
                />
              ))}
            </ScrollView>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textSecondary }]}>
              Category
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {EXERCISE_CATEGORIES.map((c) => (
                <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />
              ))}
            </ScrollView>
          </View>

          <FieldInput
            label="Description (optional)"
            value={description}
            onChangeText={setDescription}
            placeholder="Setup cues, range of motion, or personal notes"
            multiline
            style={{ minHeight: 80, textAlignVertical: 'top' }}
          />

          <View style={styles.switchRow}>
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.text }]}>
              Bodyweight exercise
            </Text>
            <Switch
              value={isBodyweight}
              onValueChange={setIsBodyweight}
              trackColor={{ false: colors.borderStrong, true: colors.positive }}
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.text }]}>
              Time-based exercise (seconds)
            </Text>
            <Switch
              value={isTimeBased}
              onValueChange={setIsTimeBased}
              trackColor={{ false: colors.borderStrong, true: colors.positive }}
            />
          </View>
        </Card>

        <Card style={{ gap: SPACING.sm }}>
          <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textSecondary }]}>
            Exercise Photo (stored offline locally)
          </Text>
          {pendingPhotoUri ? (
            <Image source={{ uri: pendingPhotoUri }} style={styles.preview} resizeMode="cover" />
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label="Camera"
              icon="camera-outline"
              variant="secondary"
              compact
              onPress={() => handlePickPhoto('camera')}
              style={{ flex: 1 }}
            />
            <Button
              label="Gallery"
              icon="image-outline"
              variant="secondary"
              compact
              onPress={() => handlePickPhoto('gallery')}
              style={{ flex: 1 }}
            />
          </View>
        </Card>

        <Button
          label={saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Exercise'}
          icon="checkmark"
          disabled={saving}
          onPress={handleSave}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  chips: {
    gap: 8,
    paddingVertical: 2,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  preview: {
    width: '100%',
    height: 180,
    borderRadius: RADII.md,
  },
});
