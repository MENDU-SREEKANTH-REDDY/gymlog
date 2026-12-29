import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export const REST_CHANNEL_ID = 'gymlog-rest-timer';
export const WORKOUT_CHANNEL_ID = 'gymlog-workout-active';

const REST_ACTIVE_NOTIF_ID = 'gymlog_rest_active';
const REST_DONE_NOTIF_ID = 'gymlog_rest_done';
const WORKOUT_ACTIVE_NOTIF_ID = 'gymlog_workout_active';
const WORKOUT_MILESTONE_NOTIF_ID = 'gymlog_workout_milestone';

// Configure foreground presentation so alerts appear smoothly even while app is open.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const id = notification.request.identifier;
    const isSilentStatus = id === REST_ACTIVE_NOTIF_ID || id === WORKOUT_ACTIVE_NOTIF_ID;
    return {
      shouldShowBanner: !isSilentStatus,
      shouldShowList: true,
      shouldPlaySound: !isSilentStatus,
      shouldSetBadge: false,
    };
  },
});

let channelsReady = false;

export async function ensureNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android' || channelsReady) return;
  try {
    await Notifications.setNotificationChannelAsync(REST_CHANNEL_ID, {
      name: 'Rest Timer Alerts',
      description: 'High-priority alert when your rest timer finishes, even when the screen is off.',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
      vibrationPattern: [0, 350, 200, 350],
      enableVibrate: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: false,
    });

    await Notifications.setNotificationChannelAsync(WORKOUT_CHANNEL_ID, {
      name: 'Active Workout Timer',
      description: 'Ongoing status notification showing your active workout session.',
      importance: Notifications.AndroidImportance.LOW,
      sound: null,
      enableVibrate: false,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      showBadge: false,
    });

    channelsReady = true;
  } catch {
    // Gracefully skip if unavailable in current runtime.
  }
}

export async function getTimerNotificationPermissionStatus(): Promise<{
  granted: boolean;
  exactAlarmGranted: boolean;
}> {
  try {
    const perm = await Notifications.getPermissionsAsync();
    let exactAlarmGranted = true;
    if (Platform.OS === 'android') {
      const maybeFn = (
        Notifications as unknown as {
          getExactAlarmPermissionsAsync?: () => Promise<{ status?: string; granted?: boolean }>;
        }
      ).getExactAlarmPermissionsAsync;
      if (typeof maybeFn === 'function') {
        const res = await maybeFn();
        exactAlarmGranted = res.granted ?? res.status === 'granted';
      }
    }
    return {
      granted: perm.granted || perm.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED,
      exactAlarmGranted,
    };
  } catch {
    return { granted: false, exactAlarmGranted: false };
  }
}

export async function requestTimerNotificationPermissions(options?: {
  promptExactAlarm?: boolean;
}): Promise<{
  granted: boolean;
  exactAlarmGranted: boolean;
}> {
  try {
    await ensureNotificationChannels();
    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted;
    if (!granted) {
      const requested = await Notifications.requestPermissionsAsync();
      granted = requested.granted;
    }

    let exactAlarmGranted = true;
    if (Platform.OS === 'android') {
      const getFn = (
        Notifications as unknown as {
          getExactAlarmPermissionsAsync?: () => Promise<{ status?: string; granted?: boolean }>;
          requestExactAlarmPermissionsAsync?: () => Promise<{ status?: string; granted?: boolean }>;
        }
      ).getExactAlarmPermissionsAsync;
      const reqFn = (
        Notifications as unknown as {
          requestExactAlarmPermissionsAsync?: () => Promise<{ status?: string; granted?: boolean }>;
        }
      ).requestExactAlarmPermissionsAsync;

      if (typeof getFn === 'function') {
        const cur = await getFn();
        exactAlarmGranted = cur.granted ?? cur.status === 'granted';
        if (!exactAlarmGranted && options?.promptExactAlarm && typeof reqFn === 'function') {
          const next = await reqFn();
          exactAlarmGranted = next.granted ?? next.status === 'granted';
        }
      }
    }

    return { granted, exactAlarmGranted };
  } catch {
    return { granted: false, exactAlarmGranted: false };
  }
}

function formatFinishClock(timestampMs: number): string {
  const d = new Date(timestampMs);
  return d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatStartClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'now';
  return d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Schedules the exact screen-off alarm notification for when rest ends AND posts
 * an ongoing status notification showing the exact finish time on the lock screen.
 */
export async function syncRestTimerRunningNotification(params: {
  targetEndMs: number;
  totalSeconds: number;
  workoutId?: string | null;
  workoutName?: string | null;
}): Promise<void> {
  try {
    const perms = await requestTimerNotificationPermissions();
    if (!perms.granted) return;

    await cancelRestTimerNotifications();

    const msLeft = params.targetEndMs - Date.now();
    if (msLeft <= 500) return;

    const targetUrl = params.workoutId ? `/workout/${params.workoutId}` : '/(tabs)';
    const finishText = formatFinishClock(params.targetEndMs);

    // 1. Ongoing lock-screen status notification
    await Notifications.scheduleNotificationAsync({
      identifier: REST_ACTIVE_NOTIF_ID,
      content: {
        title: `Rest timer running · ${params.workoutName || 'GymLog'}`,
        body: `Ends at ${finishText} (${Math.ceil(msLeft / 1000)}s left)`,
        sticky: true,
        autoDismiss: false,
        sound: false,
        priority: Notifications.AndroidNotificationPriority.LOW,
        data: { url: targetUrl, type: 'rest_active' },
      },
      trigger: Platform.OS === 'android' ? { channelId: WORKOUT_CHANNEL_ID } : null,
    });

    // 2. Exact wake-up alarm when rest timer hits 0 (fires even when screen is off)
    await Notifications.scheduleNotificationAsync({
      identifier: REST_DONE_NOTIF_ID,
      content: {
        title: 'Rest Complete — Next Set',
        body: params.workoutName
          ? `Your rest period in ${params.workoutName} is finished.`
          : 'Time for your next set!',
        sound: 'default',
        vibrate: [0, 350, 200, 350],
        priority: Notifications.AndroidNotificationPriority.MAX,
        data: { url: targetUrl, type: 'rest_done' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(params.targetEndMs),
        channelId: REST_CHANNEL_ID,
        ...(Platform.OS === 'android' ? { delivery: 'alarmClock' as const } : {}),
      },
    });
  } catch {
    // Do not interrupt workout logging if OS blocks scheduling.
  }
}

export async function dismissRestActiveStatusOnly(): Promise<void> {
  try {
    await Notifications.dismissNotificationAsync(REST_ACTIVE_NOTIF_ID);
    await Notifications.cancelScheduledNotificationAsync(REST_ACTIVE_NOTIF_ID);
  } catch {
    // ignore cleanly
  }
}

export async function cancelRestTimerNotifications(): Promise<void> {
  try {
    await Promise.all([
      Notifications.cancelScheduledNotificationAsync(REST_DONE_NOTIF_ID).catch(() => {}),
      Notifications.cancelScheduledNotificationAsync(REST_ACTIVE_NOTIF_ID).catch(() => {}),
      Notifications.dismissNotificationAsync(REST_ACTIVE_NOTIF_ID).catch(() => {}),
      Notifications.dismissNotificationAsync(REST_DONE_NOTIF_ID).catch(() => {}),
    ]);
  } catch {
    // ignore cleanly
  }
}

/**
 * Keeps an ongoing lock-screen / shade notification visible for the active workout
 * so the user can always see their session start time and tap back in instantly,
 * plus schedules a gentle 60-minute reminder in case the phone stays locked.
 */
export async function syncWorkoutActiveNotification(params: {
  workoutId: string;
  workoutName: string;
  startedAtIso: string;
}): Promise<void> {
  try {
    const perms = await requestTimerNotificationPermissions();
    if (!perms.granted) return;

    const targetUrl = `/workout/${params.workoutId}`;
    const startClock = formatStartClock(params.startedAtIso);

    await Notifications.dismissNotificationAsync(WORKOUT_ACTIVE_NOTIF_ID).catch(() => {});
    await Notifications.scheduleNotificationAsync({
      identifier: WORKOUT_ACTIVE_NOTIF_ID,
      content: {
        title: `Workout in progress: ${params.workoutName}`,
        body: `Started at ${startClock} · Tap to resume logging`,
        sticky: true,
        autoDismiss: false,
        sound: false,
        priority: Notifications.AndroidNotificationPriority.LOW,
        data: { url: targetUrl, type: 'workout_active' },
      },
      trigger: Platform.OS === 'android' ? { channelId: WORKOUT_CHANNEL_ID } : null,
    });

    // Schedule 60-min milestone reminder if workout hasn't ended yet.
    const startedMs = new Date(params.startedAtIso).getTime();
    const milestoneMs = startedMs + 60 * 60 * 1000;
    await Notifications.cancelScheduledNotificationAsync(WORKOUT_MILESTONE_NOTIF_ID).catch(() => {});
    if (Number.isFinite(milestoneMs) && milestoneMs > Date.now() + 30_000) {
      await Notifications.scheduleNotificationAsync({
        identifier: WORKOUT_MILESTONE_NOTIF_ID,
        content: {
          title: `1 hour into ${params.workoutName}`,
          body: 'Your workout timer is still running in the background. Tap to log or finish.',
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.HIGH,
          data: { url: targetUrl, type: 'workout_milestone' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(milestoneMs),
          channelId: REST_CHANNEL_ID,
        },
      });
    }
  } catch {
    // ignore cleanly
  }
}

export async function dismissWorkoutActiveNotifications(): Promise<void> {
  try {
    await Promise.all([
      Notifications.cancelScheduledNotificationAsync(WORKOUT_MILESTONE_NOTIF_ID).catch(() => {}),
      Notifications.cancelScheduledNotificationAsync(WORKOUT_ACTIVE_NOTIF_ID).catch(() => {}),
      Notifications.dismissNotificationAsync(WORKOUT_ACTIVE_NOTIF_ID).catch(() => {}),
      Notifications.dismissNotificationAsync(WORKOUT_MILESTONE_NOTIF_ID).catch(() => {}),
    ]);
  } catch {
    // ignore cleanly
  }
}
