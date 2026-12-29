import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { formatClock } from '../domain/calculations';
import { RADII, SPACING, TYPOGRAPHY } from '../theme/tokens';

export function RestTimerBar() {
  const {
    colors,
    restVisible,
    restTotalSeconds,
    restRemainingSeconds,
    restRunning,
    restCompletedFlash,
    pauseRestTimer,
    resumeRestTimer,
    resetRestTimer,
    skipRestTimer,
    adjustRestTimer,
  } = useApp();

  if (!restVisible) return null;

  const progress =
    restTotalSeconds > 0 ? Math.min(1, Math.max(0, restRemainingSeconds / restTotalSeconds)) : 0;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: restCompletedFlash ? colors.positiveBg : colors.surfaceElevated,
          borderColor: restCompletedFlash ? colors.positive : colors.borderStrong,
        },
      ]}
    >
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${Math.round(progress * 100)}%`,
              backgroundColor: restCompletedFlash ? colors.positive : colors.primary,
            },
          ]}
        />
      </View>

      <View style={styles.row}>
        <View style={styles.timeBlock}>
          <Text style={[TYPOGRAPHY.micro, { color: restCompletedFlash ? colors.positive : colors.textMuted }]}>
            {restCompletedFlash ? 'REST DONE' : 'REST TIMER'}
          </Text>
          <Text
            style={[
              styles.clock,
              { color: restCompletedFlash ? colors.positive : colors.text },
            ]}
          >
            {formatClock(restRemainingSeconds)}
          </Text>
        </View>

        <View style={styles.controls}>
          <Pressable
            onPress={() => adjustRestTimer(-15)}
            style={[styles.pillBtn, { borderColor: colors.borderStrong }]}
          >
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.text }]}>-15s</Text>
          </Pressable>
          <Pressable
            onPress={() => adjustRestTimer(15)}
            style={[styles.pillBtn, { borderColor: colors.borderStrong }]}
          >
            <Text style={[TYPOGRAPHY.captionMedium, { color: colors.text }]}>+15s</Text>
          </Pressable>
          <Pressable
            onPress={restRunning ? pauseRestTimer : resumeRestTimer}
            style={[styles.iconBtn, { backgroundColor: colors.primary }]}
          >
            <Ionicons
              name={restRunning ? 'pause' : 'play'}
              size={18}
              color={colors.primaryText}
            />
          </Pressable>
          <Pressable
            onPress={resetRestTimer}
            style={[styles.iconBtn, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong }]}
          >
            <Ionicons name="refresh" size={16} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={skipRestTimer}
            style={[styles.iconBtn, { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong }]}
          >
            <Ionicons name="close" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderRadius: RADII.lg,
    overflow: 'hidden',
  },
  progressTrack: {
    height: 3,
    width: '100%',
    backgroundColor: 'rgba(128,128,128,0.2)',
  },
  progressFill: {
    height: '100%',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
  },
  timeBlock: {
    gap: 1,
  },
  clock: {
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillBtn: {
    paddingHorizontal: 9,
    height: 36,
    borderRadius: RADII.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
