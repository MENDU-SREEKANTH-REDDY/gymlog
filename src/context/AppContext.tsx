import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, AppStateStatus, useColorScheme } from 'react-native';
import { getActiveWorkout, loadUserSettings, saveUserSetting } from '../db/repository';
import {
  cancelRestTimerNotifications,
  dismissRestActiveStatusOnly,
  dismissWorkoutActiveNotifications,
  ensureNotificationChannels,
  syncRestTimerRunningNotification,
  syncWorkoutActiveNotification,
} from '../services/timerNotifications';
import { ColorPalette, DARK_PALETTE, LIGHT_PALETTE } from '../theme/tokens';
import { DEFAULT_USER_SETTINGS, UserSettings } from '../types/models';

const REST_STATE_KEY = 'activeRestTimerState';

interface PersistedRestTimerState {
  targetEndMs: number | null;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
  visible: boolean;
  workoutId: string | null;
  workoutName: string | null;
}

interface StartRestOptions {
  workoutId?: string | null;
  workoutName?: string | null;
}

interface AppContextValue {
  settings: UserSettings;
  settingsLoaded: boolean;
  updateSetting: <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => Promise<void>;
  reloadSettings: () => Promise<void>;
  colors: ColorPalette;
  refreshToken: number;
  notifyDataChanged: () => void;
  // Global Rest Timer (persisted across background / screen off / app restart)
  restVisible: boolean;
  restTotalSeconds: number;
  restRemainingSeconds: number;
  restRunning: boolean;
  restCompletedFlash: boolean;
  startRestTimer: (seconds?: number, options?: StartRestOptions) => void;
  pauseRestTimer: () => void;
  resumeRestTimer: () => void;
  resetRestTimer: () => void;
  skipRestTimer: () => void;
  adjustRestTimer: (deltaSeconds: number) => void;
  // Active Workout Notification Sync
  syncActiveWorkoutStatus: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const db = useSQLiteContext();
  const systemScheme = useColorScheme();
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  // Rest timer state backed by wall-clock target + persisted in SQLite
  const [restVisible, setRestVisible] = useState(false);
  const [restTotalSeconds, setRestTotalSeconds] = useState(90);
  const [restRemainingSeconds, setRestRemainingSeconds] = useState(0);
  const [restRunning, setRestRunning] = useState(false);
  const [restCompletedFlash, setRestCompletedFlash] = useState(false);
  const targetEndRef = useRef<number | null>(null);
  const restContextRef = useRef<StartRestOptions>({ workoutId: null, workoutName: null });

  const persistRestState = useCallback(
    async (state: PersistedRestTimerState) => {
      try {
        await db.runAsync(
          `INSERT INTO user_settings (key, value, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          REST_STATE_KEY,
          JSON.stringify(state),
          new Date().toISOString()
        );
      } catch {
        // ignore persistence error cleanly
      }
    },
    [db]
  );

  const syncActiveWorkoutStatus = useCallback(async () => {
    try {
      const active = await getActiveWorkout(db);
      if (active) {
        await syncWorkoutActiveNotification({
          workoutId: active.id,
          workoutName: active.name,
          startedAtIso: active.startedAt,
        });
      } else {
        await dismissWorkoutActiveNotifications();
      }
    } catch {
      // ignore cleanly
    }
  }, [db]);

  const reloadSettings = useCallback(async () => {
    try {
      const loaded = await loadUserSettings(db);
      setSettings(loaded);
    } finally {
      setSettingsLoaded(true);
    }
  }, [db]);

  // Hydrate settings, notification channels, active workout status, and persisted rest timer on boot
  useEffect(() => {
    let mounted = true;
    const bootstrap = async () => {
      await ensureNotificationChannels();
      await reloadSettings();
      await syncActiveWorkoutStatus();

      try {
        const row = await db.getFirstAsync<{ value: string }>(
          'SELECT value FROM user_settings WHERE key = ?',
          REST_STATE_KEY
        );
        if (!row || !mounted) return;
        const saved = JSON.parse(row.value) as PersistedRestTimerState;
        if (!saved.visible) return;

        restContextRef.current = {
          workoutId: saved.workoutId ?? null,
          workoutName: saved.workoutName ?? null,
        };
        setRestTotalSeconds(Math.max(10, saved.totalSeconds || 90));

        if (saved.running && saved.targetEndMs) {
          const left = Math.ceil((saved.targetEndMs - Date.now()) / 1000);
          if (left > 0) {
            targetEndRef.current = saved.targetEndMs;
            setRestRemainingSeconds(left);
            setRestRunning(true);
            setRestVisible(true);
            setRestCompletedFlash(false);
          } else {
            // Timer finished while screen was off / app closed!
            targetEndRef.current = null;
            setRestRemainingSeconds(0);
            setRestRunning(false);
            setRestVisible(true);
            setRestCompletedFlash(true);
            dismissRestActiveStatusOnly();
          }
        } else {
          targetEndRef.current = null;
          setRestRemainingSeconds(Math.max(0, saved.remainingSeconds || 0));
          setRestRunning(false);
          setRestVisible(true);
          setRestCompletedFlash(saved.remainingSeconds === 0);
        }
      } catch {
        // ignore malformed saved timer cleanly
      }
    };
    bootstrap();
    return () => {
      mounted = false;
    };
  }, [db, reloadSettings, syncActiveWorkoutStatus]);

  const updateSetting = useCallback(
    async <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
      await saveUserSetting(db, key, value);
    },
    [db]
  );

  const notifyDataChanged = useCallback(() => {
    setRefreshToken((t) => t + 1);
    syncActiveWorkoutStatus();
  }, [syncActiveWorkoutStatus]);

  // Immediately re-sync rest timer whenever the phone screen wakes up or app returns from background
  useEffect(() => {
    const handleAppState = (next: AppStateStatus) => {
      if (next !== 'active') return;
      const end = targetEndRef.current;
      if (end !== null) {
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        setRestRemainingSeconds(left);
        if (left <= 0) {
          setRestRunning(false);
          targetEndRef.current = null;
          setRestCompletedFlash(true);
          dismissRestActiveStatusOnly();
          persistRestState({
            targetEndMs: null,
            totalSeconds: restTotalSeconds,
            remainingSeconds: 0,
            running: false,
            visible: true,
            workoutId: restContextRef.current.workoutId ?? null,
            workoutName: restContextRef.current.workoutName ?? null,
          });
        }
      }
      syncActiveWorkoutStatus();
    };
    const sub = AppState.addEventListener('change', handleAppState);
    return () => sub.remove();
  }, [persistRestState, restTotalSeconds, syncActiveWorkoutStatus]);

  // Foreground rest timer tick (exact wall-clock math)
  useEffect(() => {
    if (!restRunning) return;
    const interval = setInterval(() => {
      const end = targetEndRef.current;
      if (!end) return;
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setRestRemainingSeconds(left);
      if (left <= 0) {
        setRestRunning(false);
        targetEndRef.current = null;
        setRestCompletedFlash(true);
        dismissRestActiveStatusOnly();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        persistRestState({
          targetEndMs: null,
          totalSeconds: restTotalSeconds,
          remainingSeconds: 0,
          running: false,
          visible: true,
          workoutId: restContextRef.current.workoutId ?? null,
          workoutName: restContextRef.current.workoutName ?? null,
        });
      }
    }, 250);
    return () => clearInterval(interval);
  }, [persistRestState, restRunning, restTotalSeconds]);

  const startRestTimer = useCallback(
    (seconds?: number, options?: StartRestOptions) => {
      const dur = Math.max(10, Math.round(seconds ?? settings.defaultRestSeconds));
      const endMs = Date.now() + dur * 1000;
      if (options) {
        restContextRef.current = {
          workoutId: options.workoutId ?? restContextRef.current.workoutId ?? null,
          workoutName: options.workoutName ?? restContextRef.current.workoutName ?? null,
        };
      }
      setRestTotalSeconds(dur);
      setRestRemainingSeconds(dur);
      setRestCompletedFlash(false);
      targetEndRef.current = endMs;
      setRestRunning(true);
      setRestVisible(true);

      persistRestState({
        targetEndMs: endMs,
        totalSeconds: dur,
        remainingSeconds: dur,
        running: true,
        visible: true,
        workoutId: restContextRef.current.workoutId ?? null,
        workoutName: restContextRef.current.workoutName ?? null,
      });

      syncRestTimerRunningNotification({
        targetEndMs: endMs,
        totalSeconds: dur,
        workoutId: restContextRef.current.workoutId,
        workoutName: restContextRef.current.workoutName,
      });
    },
    [persistRestState, settings.defaultRestSeconds]
  );

  const pauseRestTimer = useCallback(() => {
    if (!restRunning) return;
    const end = targetEndRef.current;
    const left = end ? Math.max(0, Math.ceil((end - Date.now()) / 1000)) : restRemainingSeconds;
    setRestRemainingSeconds(left);
    targetEndRef.current = null;
    setRestRunning(false);
    cancelRestTimerNotifications();
    persistRestState({
      targetEndMs: null,
      totalSeconds: restTotalSeconds,
      remainingSeconds: left,
      running: false,
      visible: true,
      workoutId: restContextRef.current.workoutId ?? null,
      workoutName: restContextRef.current.workoutName ?? null,
    });
  }, [persistRestState, restRemainingSeconds, restRunning, restTotalSeconds]);

  const resumeRestTimer = useCallback(() => {
    if (restRemainingSeconds <= 0) {
      startRestTimer(restTotalSeconds);
      return;
    }
    const endMs = Date.now() + restRemainingSeconds * 1000;
    setRestCompletedFlash(false);
    targetEndRef.current = endMs;
    setRestRunning(true);
    persistRestState({
      targetEndMs: endMs,
      totalSeconds: restTotalSeconds,
      remainingSeconds: restRemainingSeconds,
      running: true,
      visible: true,
      workoutId: restContextRef.current.workoutId ?? null,
      workoutName: restContextRef.current.workoutName ?? null,
    });
    syncRestTimerRunningNotification({
      targetEndMs: endMs,
      totalSeconds: restTotalSeconds,
      workoutId: restContextRef.current.workoutId,
      workoutName: restContextRef.current.workoutName,
    });
  }, [persistRestState, restRemainingSeconds, restTotalSeconds, startRestTimer]);

  const resetRestTimer = useCallback(() => {
    setRestCompletedFlash(false);
    setRestRemainingSeconds(restTotalSeconds);
    if (restRunning) {
      const endMs = Date.now() + restTotalSeconds * 1000;
      targetEndRef.current = endMs;
      persistRestState({
        targetEndMs: endMs,
        totalSeconds: restTotalSeconds,
        remainingSeconds: restTotalSeconds,
        running: true,
        visible: true,
        workoutId: restContextRef.current.workoutId ?? null,
        workoutName: restContextRef.current.workoutName ?? null,
      });
      syncRestTimerRunningNotification({
        targetEndMs: endMs,
        totalSeconds: restTotalSeconds,
        workoutId: restContextRef.current.workoutId,
        workoutName: restContextRef.current.workoutName,
      });
    } else {
      targetEndRef.current = null;
      cancelRestTimerNotifications();
      persistRestState({
        targetEndMs: null,
        totalSeconds: restTotalSeconds,
        remainingSeconds: restTotalSeconds,
        running: false,
        visible: true,
        workoutId: restContextRef.current.workoutId ?? null,
        workoutName: restContextRef.current.workoutName ?? null,
      });
    }
  }, [persistRestState, restRunning, restTotalSeconds]);

  const skipRestTimer = useCallback(() => {
    setRestRunning(false);
    setRestVisible(false);
    setRestCompletedFlash(false);
    setRestRemainingSeconds(0);
    targetEndRef.current = null;
    cancelRestTimerNotifications();
    persistRestState({
      targetEndMs: null,
      totalSeconds: restTotalSeconds,
      remainingSeconds: 0,
      running: false,
      visible: false,
      workoutId: null,
      workoutName: null,
    });
  }, [persistRestState, restTotalSeconds]);

  const adjustRestTimer = useCallback(
    (deltaSeconds: number) => {
      const base = targetEndRef.current
        ? Math.max(0, Math.ceil((targetEndRef.current - Date.now()) / 1000))
        : restRemainingSeconds;
      const next = Math.max(0, base + deltaSeconds);
      const nextTotal = Math.max(restTotalSeconds, next);
      setRestRemainingSeconds(next);
      setRestTotalSeconds(nextTotal);

      if (next === 0) {
        setRestRunning(false);
        targetEndRef.current = null;
        cancelRestTimerNotifications();
        persistRestState({
          targetEndMs: null,
          totalSeconds: nextTotal,
          remainingSeconds: 0,
          running: false,
          visible: true,
          workoutId: restContextRef.current.workoutId ?? null,
          workoutName: restContextRef.current.workoutName ?? null,
        });
        return;
      }

      if (restRunning) {
        const endMs = Date.now() + next * 1000;
        targetEndRef.current = endMs;
        persistRestState({
          targetEndMs: endMs,
          totalSeconds: nextTotal,
          remainingSeconds: next,
          running: true,
          visible: true,
          workoutId: restContextRef.current.workoutId ?? null,
          workoutName: restContextRef.current.workoutName ?? null,
        });
        syncRestTimerRunningNotification({
          targetEndMs: endMs,
          totalSeconds: nextTotal,
          workoutId: restContextRef.current.workoutId,
          workoutName: restContextRef.current.workoutName,
        });
      } else {
        persistRestState({
          targetEndMs: null,
          totalSeconds: nextTotal,
          remainingSeconds: next,
          running: false,
          visible: true,
          workoutId: restContextRef.current.workoutId ?? null,
          workoutName: restContextRef.current.workoutName ?? null,
        });
      }
    },
    [persistRestState, restRemainingSeconds, restRunning, restTotalSeconds]
  );

  const colors = useMemo<ColorPalette>(() => {
    if (settings.theme === 'light') return LIGHT_PALETTE;
    if (settings.theme === 'dark') return DARK_PALETTE;
    return systemScheme === 'light' ? LIGHT_PALETTE : DARK_PALETTE;
  }, [settings.theme, systemScheme]);

  const value = useMemo<AppContextValue>(
    () => ({
      settings,
      settingsLoaded,
      updateSetting,
      reloadSettings,
      colors,
      refreshToken,
      notifyDataChanged,
      restVisible,
      restTotalSeconds,
      restRemainingSeconds,
      restRunning,
      restCompletedFlash,
      startRestTimer,
      pauseRestTimer,
      resumeRestTimer,
      resetRestTimer,
      skipRestTimer,
      adjustRestTimer,
      syncActiveWorkoutStatus,
    }),
    [
      settings,
      settingsLoaded,
      updateSetting,
      reloadSettings,
      colors,
      refreshToken,
      notifyDataChanged,
      restVisible,
      restTotalSeconds,
      restRemainingSeconds,
      restRunning,
      restCompletedFlash,
      startRestTimer,
      pauseRestTimer,
      resumeRestTimer,
      resetRestTimer,
      skipRestTimer,
      adjustRestTimer,
      syncActiveWorkoutStatus,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used within AppProvider');
  }
  return ctx;
}
