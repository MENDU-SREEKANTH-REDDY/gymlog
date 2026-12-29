import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '../context/AppContext';
import { DATABASE_NAME, initializeDatabase } from '../db/schema';
import { DARK_PALETTE, TYPOGRAPHY } from '../theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

function NavigationShell() {
  const { colors, settingsLoaded } = useApp();

  useEffect(() => {
    if (settingsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [settingsLoaded]);

  // Deep-link straight back to active workout/rest screen when user taps a timer notification.
  useEffect(() => {
    const navigateFromNotification = (notification: Notifications.Notification) => {
      const url = notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) {
        router.push(url as never);
        Notifications.clearLastNotificationResponseAsync().catch(() => {});
      }
    };

    const last = Notifications.getLastNotificationResponse();
    if (last?.notification) {
      navigateFromNotification(last.notification);
    }

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      navigateFromNotification(response.notification);
    });
    return () => sub.remove();
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={colors.mode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="workout/new" options={{ title: 'Start Workout' }} />
        <Stack.Screen name="workout/[id]" options={{ title: 'Workout' }} />
        <Stack.Screen name="template/[id]" options={{ title: 'Template' }} />
        <Stack.Screen name="exercise/[id]" options={{ title: 'Exercise' }} />
        <Stack.Screen name="exercise/new" options={{ title: 'Exercise Details' }} />
        <Stack.Screen name="history/index" options={{ title: 'Workout History' }} />
        <Stack.Screen name="coach/index" options={{ title: 'Strength Coach' }} />
      </Stack>
    </View>
  );
}

export default function RootLayout() {
  const [dbError, setDbError] = useState<string | null>(null);

  if (dbError) {
    return (
      <SafeAreaProvider>
        <View style={styles.errorContainer}>
          <Text style={[TYPOGRAPHY.title, { color: DARK_PALETTE.text }]}>Database Error</Text>
          <Text style={[TYPOGRAPHY.body, { color: DARK_PALETTE.textSecondary, textAlign: 'center' }]}>
            {dbError}
          </Text>
          <Text style={[TYPOGRAPHY.caption, { color: DARK_PALETTE.textMuted, textAlign: 'center' }]}>
            Please restart GymLog. If this persists, check device storage space.
          </Text>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SQLiteProvider
        databaseName={DATABASE_NAME}
        onInit={initializeDatabase}
        onError={(err) => setDbError(err.message)}
      >
        <AppProvider>
          <NavigationShell />
        </AppProvider>
      </SQLiteProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    backgroundColor: DARK_PALETTE.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
});

export function LoadingFallback() {
  return (
    <View style={styles.errorContainer}>
      <ActivityIndicator color={DARK_PALETTE.primary} />
    </View>
  );
}
