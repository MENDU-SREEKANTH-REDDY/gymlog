import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Badge,
  Button,
  Card,
  Chip,
  ConfirmModal,
  FieldInput,
  SectionHeader,
} from '../../components/ui';
import { useApp } from '../../context/AppContext';
import {
  clearAllAppData,
  exportBackupPayload,
  importBackupPayload,
} from '../../db/repository';
import { validateBackupJson } from '../../domain/backup';
import { formatReadableDate } from '../../domain/calculations';
import { parseDecimalInput, parseIntInput } from '../../domain/units';
import { SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { useFocusEffect } from 'expo-router';
import {
  getTimerNotificationPermissionStatus,
  requestTimerNotificationPermissions,
} from '../../services/timerNotifications';
import { BackupPayload, ThemeMode, WeightUnit } from '../../types/models';

export default function ProfileScreen() {
  const db = useSQLiteContext();
  const { colors, settings, updateSetting, reloadSettings, notifyDataChanged } = useApp();

  const [nameInput, setNameInput] = useState(settings.displayName);
  const [restInput, setRestInput] = useState(String(settings.defaultRestSeconds));
  const [repMinInput, setRepMinInput] = useState(String(settings.coachRepMin));
  const [repMaxInput, setRepMaxInput] = useState(String(settings.coachRepMax));
  const [incUpperInput, setIncUpperInput] = useState(String(settings.coachIncrementKgUpper));
  const [incLowerInput, setIncLowerInput] = useState(String(settings.coachIncrementKgLower));
  const [rpeCeilingInput, setRpeCeilingInput] = useState(String(settings.coachTargetRpeCeiling));
  const [includePhotosInBackup, setIncludePhotosInBackup] = useState(true);
  const [notifStatus, setNotifStatus] = useState({ granted: false, exactAlarmGranted: true });
  const [busy, setBusy] = useState(false);

  const checkNotifStatus = useCallback(async () => {
    const s = await getTimerNotificationPermissionStatus();
    setNotifStatus(s);
  }, []);

  useFocusEffect(
    useCallback(() => {
      checkNotifStatus();
    }, [checkNotifStatus])
  );

  const handleEnableTimerNotifications = async () => {
    const next = await requestTimerNotificationPermissions({ promptExactAlarm: true });
    setNotifStatus(next);
    if (next.granted && next.exactAlarmGranted) {
      Alert.alert(
        'Timers Enabled',
        'Workout and rest timer notifications are active and will alert you even when the screen is off.'
      );
    } else if (!next.granted) {
      Alert.alert(
        'Permission Needed',
        'Enable notifications for GymLog in Android Settings → Apps → GymLog → Notifications.'
      );
    } else {
      Alert.alert(
        'Exact Alarms Recommended',
        'For exact rest timer alerts on Samsung Galaxy A35 when the screen is off, allow "Alarms & reminders" for GymLog in Android Settings.'
      );
    }
  };

  const [clearModalVisible, setClearModalVisible] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    payload: BackupPayload;
    summary: string;
  } | null>(null);

  const saveDisplayName = async () => {
    const clean = nameInput.trim() || 'Athlete';
    setNameInput(clean);
    await updateSetting('displayName', clean);
  };

  const saveRestSeconds = async () => {
    const parsed = parseIntInput(restInput);
    const safe = parsed !== null ? Math.min(600, Math.max(15, parsed)) : 90;
    setRestInput(String(safe));
    await updateSetting('defaultRestSeconds', safe);
  };

  const saveCoachConfig = async () => {
    const rMin = Math.max(1, Math.min(30, parseIntInput(repMinInput) ?? settings.coachRepMin));
    const rMax = Math.max(rMin, Math.min(40, parseIntInput(repMaxInput) ?? settings.coachRepMax));
    const incU = Math.max(0.5, Math.min(20, parseDecimalInput(incUpperInput) ?? settings.coachIncrementKgUpper));
    const incL = Math.max(0.5, Math.min(20, parseDecimalInput(incLowerInput) ?? settings.coachIncrementKgLower));
    const ceil = Math.max(5, Math.min(10, parseDecimalInput(rpeCeilingInput) ?? settings.coachTargetRpeCeiling));

    setRepMinInput(String(rMin));
    setRepMaxInput(String(rMax));
    setIncUpperInput(String(incU));
    setIncLowerInput(String(incL));
    setRpeCeilingInput(String(ceil));

    await Promise.all([
      updateSetting('coachRepMin', rMin),
      updateSetting('coachRepMax', rMax),
      updateSetting('coachIncrementKgUpper', incU),
      updateSetting('coachIncrementKgLower', incL),
      updateSetting('coachTargetRpeCeiling', ceil),
    ]);
    notifyDataChanged();
    Alert.alert('Saved', 'Strength Coach progression settings updated.');
  };

  const handleExport = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const payload = await exportBackupPayload(db, includePhotosInBackup);
      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `gymlog-backup-${stamp}.json`;
      const outFile = new File(Paths.cache, fileName);
      outFile.create({ overwrite: true });
      outFile.write(JSON.stringify(payload, null, 2));

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(outFile.uri, {
          mimeType: 'application/json',
          dialogTitle: 'Export GymLog Backup',
          UTI: 'public.json',
        });
      } else {
        Alert.alert('Backup Created', `Saved locally to:\n${outFile.uri}`);
      }
    } catch (err) {
      Alert.alert(
        'Export Failed',
        err instanceof Error ? err.message : 'Unable to export backup file.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePickImport = async () => {
    if (busy) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;

      const asset = result.assets[0];
      const file = new File(asset.uri);
      const raw = await file.text();
      const validation = validateBackupJson(raw);

      if (!validation.valid || !validation.payload || !validation.summary) {
        Alert.alert('Invalid Backup', validation.error ?? 'Unable to validate backup file.');
        return;
      }

      const s = validation.summary;
      setPendingImport({
        payload: validation.payload,
        summary:
          `Exported: ${formatReadableDate(s.exportedAt.slice(0, 10))}\n` +
          `Exercises: ${s.exercises} · Workouts: ${s.workouts} · Sets: ${s.sets}\n` +
          `Templates: ${s.templates} · Photos: ${s.photos}\n\n` +
          'Choose "Merge" to keep existing data and skip duplicate IDs, or "Replace" to restore exactly from this file.',
      });
    } catch (err) {
      Alert.alert(
        'Import Failed',
        err instanceof Error ? err.message : 'Unable to read selected backup file.'
      );
    }
  };

  const runImport = async (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    const payload = pendingImport.payload;
    setPendingImport(null);
    setBusy(true);
    try {
      const res = await importBackupPayload(db, payload, mode);
      await reloadSettings();
      notifyDataChanged();
      Alert.alert(
        'Import Complete',
        `Backup ${mode === 'merge' ? 'merged' : 'restored'} successfully.\n` +
          `Restored photos: ${res.restoredPhotos}\n` +
          (mode === 'merge' ? `Skipped duplicates: ${res.skippedRecords}` : '')
      );
    } catch (err) {
      Alert.alert(
        'Import Error',
        err instanceof Error ? err.message : 'Failed to import backup records.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleClearAll = async () => {
    setClearModalVisible(false);
    setBusy(true);
    try {
      await clearAllAppData(db);
      await reloadSettings();
      setNameInput('Athlete');
      setRestInput('90');
      setRepMinInput('8');
      setRepMaxInput('12');
      setIncUpperInput('2.5');
      setIncLowerInput('5');
      setRpeCeilingInput('8.5');
      notifyDataChanged();
      Alert.alert('Data Cleared', 'All workouts, custom exercises, and photos were removed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[TYPOGRAPHY.display, { color: colors.text }]}>Profile</Text>

        {/* Identity & Preferences */}
        <Card style={{ gap: SPACING.md }}>
          <FieldInput
            label="Display Name"
            value={nameInput}
            onChangeText={setNameInput}
            onBlur={saveDisplayName}
            returnKeyType="done"
            onSubmitEditing={saveDisplayName}
          />

          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textSecondary }]}>
              Weight Unit
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['kg', 'lb'] as WeightUnit[]).map((u) => (
                <Chip
                  key={u}
                  label={u === 'kg' ? 'Kilograms (kg)' : 'Pounds (lb)'}
                  active={settings.weightUnit === u}
                  onPress={() => updateSetting('weightUnit', u)}
                />
              ))}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.textSecondary }]}>
              Theme
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['dark', 'light', 'system'] as ThemeMode[]).map((t) => (
                <Chip
                  key={t}
                  label={t.charAt(0).toUpperCase() + t.slice(1)}
                  active={settings.theme === t}
                  onPress={() => updateSetting('theme', t)}
                />
              ))}
            </View>
          </View>

          <FieldInput
            label="Default Rest Duration (seconds)"
            value={restInput}
            onChangeText={setRestInput}
            onBlur={saveRestSeconds}
            keyboardType="number-pad"
            returnKeyType="done"
          />

          <View style={styles.switchRow}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.text }]}>
                Show RPE Column
              </Text>
              <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                Track Rate of Perceived Exertion (1–10) during logging
              </Text>
            </View>
            <Switch
              value={settings.defaultRpeEnabled}
              onValueChange={(v) => updateSetting('defaultRpeEnabled', v)}
              trackColor={{ false: colors.borderStrong, true: colors.positive }}
            />
          </View>
        </Card>

        {/* Background Timer Notifications */}
        <View>
          <SectionHeader title="Background Timers" />
          <Card style={{ gap: SPACING.sm }}>
            <View style={styles.rowBetween}>
              <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text, flex: 1 }]}>
                Lock-Screen & Screen-Off Alerts
              </Text>
              <Badge
                label={
                  notifStatus.granted && notifStatus.exactAlarmGranted
                    ? 'ACTIVE'
                    : notifStatus.granted
                    ? 'EXACT OFF'
                    : 'OFF'
                }
                tone={
                  notifStatus.granted && notifStatus.exactAlarmGranted
                    ? 'positive'
                    : 'warning'
                }
              />
            </View>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 19 }]}>
              Keeps your workout timer visible in the notification shade and rings an exact alarm when your rest timer finishes — even when the screen is off or GymLog is in the background.
            </Text>
            <Button
              label={
                notifStatus.granted && notifStatus.exactAlarmGranted
                  ? 'Notifications Active'
                  : notifStatus.granted
                  ? 'Allow Exact Alarms'
                  : 'Enable Timer Notifications'
              }
              icon="notifications-outline"
              variant="secondary"
              compact
              onPress={handleEnableTimerNotifications}
            />
          </Card>
        </View>

        {/* Strength Coach Configuration */}
        <View>
          <SectionHeader title="Strength Coach Rules" />
          <Card style={{ gap: SPACING.md }}>
            <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 19 }]}>
              100% offline rule-based progression engine. Tune your rep range, increments, and RPE ceiling.
            </Text>
            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <FieldInput
                  label="Min Reps"
                  value={repMinInput}
                  onChangeText={setRepMinInput}
                  keyboardType="number-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <FieldInput
                  label="Max Reps"
                  value={repMaxInput}
                  onChangeText={setRepMaxInput}
                  keyboardType="number-pad"
                />
              </View>
            </View>
            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <FieldInput
                  label="Upper Increment (kg)"
                  value={incUpperInput}
                  onChangeText={setIncUpperInput}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <FieldInput
                  label="Lower Increment (kg)"
                  value={incLowerInput}
                  onChangeText={setIncLowerInput}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>
            <FieldInput
              label="Target RPE Ceiling (5–10)"
              value={rpeCeilingInput}
              onChangeText={setRpeCeilingInput}
              keyboardType="decimal-pad"
            />
            <Button label="Save Coach Settings" variant="secondary" compact onPress={saveCoachConfig} />
          </Card>
        </View>

        {/* Offline Backup & Restore */}
        <View>
          <SectionHeader title="Backup & Data" />
          <Card style={{ gap: SPACING.md }}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[TYPOGRAPHY.bodyMedium, { color: colors.text }]}>
                  Include Photos in Backup
                </Text>
                <Text style={[TYPOGRAPHY.caption, { color: colors.textMuted }]}>
                  Embeds exercise photos up to 1.5 MB each inside the JSON backup
                </Text>
              </View>
              <Switch
                value={includePhotosInBackup}
                onValueChange={setIncludePhotosInBackup}
                trackColor={{ false: colors.borderStrong, true: colors.positive }}
              />
            </View>

            <View style={styles.twoCol}>
              <Button
                label="Export JSON"
                icon="download-outline"
                compact
                disabled={busy}
                onPress={handleExport}
                style={{ flex: 1 }}
              />
              <Button
                label="Import JSON"
                icon="push-outline"
                variant="secondary"
                compact
                disabled={busy}
                onPress={handlePickImport}
                style={{ flex: 1 }}
              />
            </View>

            <Button
              label="Clear All App Data"
              icon="trash-outline"
              variant="danger"
              compact
              disabled={busy}
              onPress={() => setClearModalVisible(true)}
            />
          </Card>
        </View>

        {/* App Info */}
        <Card style={{ gap: 8 }}>
          <View style={styles.rowBetween}>
            <Text style={[TYPOGRAPHY.bodySemi, { color: colors.text }]}>GymLog</Text>
            <Badge label="OFFLINE-FIRST · v1.0.0" tone="positive" />
          </View>
          <Text style={[TYPOGRAPHY.caption, { color: colors.textSecondary, lineHeight: 19 }]}>
            All workouts, exercise photos, analytics, and strength coach recommendations are stored locally on your device using SQLite and app-managed storage. No account, cloud sync, or internet connection is required.
          </Text>
        </Card>
      </ScrollView>

      <ConfirmModal
        visible={clearModalVisible}
        title="Clear All Data?"
        message="This permanently deletes all workouts, logged sets, personal records, custom exercises, and locally stored photos. Default exercises and templates will be restored."
        confirmLabel="Clear Everything"
        destructive
        onConfirm={handleClearAll}
        onCancel={() => setClearModalVisible(false)}
      />

      <Modal
        visible={Boolean(pendingImport)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingImport(null)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalBox,
              { backgroundColor: colors.surface, borderColor: colors.borderStrong },
            ]}
          >
            <Text style={[TYPOGRAPHY.heading, { color: colors.text }]}>Restore Backup</Text>
            <Text style={[TYPOGRAPHY.body, { color: colors.textSecondary, lineHeight: 22 }]}>
              {pendingImport?.summary ?? ''}
            </Text>
            <View style={{ gap: 8, marginTop: 4 }}>
              <Button label="Merge (Keep Existing)" onPress={() => runImport('merge')} compact />
              <Button
                label="Replace All Local Data"
                variant="danger"
                onPress={() => runImport('replace')}
                compact
              />
              <Button
                label="Cancel"
                variant="secondary"
                onPress={() => setPendingImport(null)}
                compact
              />
            </View>
          </View>
        </View>
      </Modal>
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  twoCol: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  modalBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  modalBox: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    borderRadius: 20,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
});
