import React, { useEffect } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import * as Sentry from '@sentry/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { makeLogId, toLocalDateKeyInTimezone } from '@cadence/shared';
import {
  ACTION_DONE,
  ACTION_SNOOZE,
  registerReminderActions,
  snoozeHabitReminder,
} from '../src/services/notifications';
import { fetchTodayStepsIfPermitted } from '../src/services/steps';
import { useAppStore } from '../src/store/useAppStore';
import { useAppTheme } from '../src/theme';

Sentry.init({
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.EXPO_PUBLIC_SENTRY_DSN),
  tracesSampleRate: 0.2,
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000 },
  },
});

async function refreshWalkingStepsInBackground() {
  const state = useAppStore.getState();
  if (!state.authenticated || !state.profile) return;
  const todayKey = toLocalDateKeyInTimezone(state.profile.timezone || 'UTC');
  const walkingHabit = state.habits.find((h) => !h.archived && h.type === 'walking');
  if (!walkingHabit) return;

  const res = await fetchTodayStepsIfPermitted();
  if (!res) return;
  const existingVal = state.logs.find((l) => l.id === makeLogId(walkingHabit.id, todayKey))?.value ?? 0;
  if (res.steps > existingVal) {
    await state.logHabitProgress(walkingHabit, todayKey, res.steps, res.source);
  }
}

function RootNavigator() {
  const { hydrated, authenticated, profile, hydrate, flushSync } = useAppStore();
  const theme = useAppTheme(profile?.theme);
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    void hydrate().then(() => refreshWalkingStepsInBackground());
    void registerReminderActions();
  }, [hydrate]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void flushSync();
        void refreshWalkingStepsInBackground();
      }
    });
    return () => sub.remove();
  }, [flushSync]);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const actionId = response.actionIdentifier;
      const data = response.notification.request.content.data as {
        habitId?: string;
        habitName?: string;
        target?: number;
        unit?: string;
      };
      if (!data?.habitId) return;

      const store = useAppStore.getState();
      const habit = store.habits.find((h) => h.id === data.habitId);
      const todayKey = toLocalDateKeyInTimezone(store.profile?.timezone || 'UTC');

      if (actionId === ACTION_DONE && habit) {
        const alreadyDone =
          store.logs.find((l) => l.id === makeLogId(habit.id, todayKey))?.status === 'completed';
        if (!alreadyDone) {
          void store.toggleHabitComplete(habit, todayKey);
        }
      } else if (actionId === ACTION_SNOOZE) {
        void snoozeHabitReminder(
          data.habitId,
          data.habitName || habit?.name || 'Habit',
          data.target || habit?.target || 1,
          data.unit || habit?.unit || '',
          15,
        );
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const inOnboarding = segments[0] === 'onboarding';
    const needsOnboarding = !authenticated || !profile?.onboardingCompleted;
    if (needsOnboarding && !inOnboarding) {
      router.replace('/onboarding');
    } else if (!needsOnboarding && inOnboarding) {
      router.replace('/(tabs)/today');
    }
  }, [hydrated, authenticated, profile?.onboardingCompleted, segments, router]);

  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.bg }}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="habit-modal" options={{ presentation: 'modal' }} />
        <Stack.Screen name="create-course" options={{ presentation: 'modal' }} />
        <Stack.Screen name="course/[id]" />
      </Stack>
    </>
  );
}

function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <RootNavigator />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

export default Sentry.wrap(RootLayout);
