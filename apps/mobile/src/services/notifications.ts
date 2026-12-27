import * as Notifications from 'expo-notifications';
import { isTimeInQuietHours, type Habit, type UserProfile } from '@cadence/shared';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestNotificationPermission(): Promise<boolean> {
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export async function syncHabitReminders(habits: Habit[], profile: UserProfile | null): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!profile?.remindersEnabled) return;

  const perms = await Notifications.getPermissionsAsync();
  if (!perms.granted) return;

  for (const habit of habits) {
    if (habit.archived || !habit.reminderEnabled) continue;
    if (
      profile.quietHoursEnabled &&
      isTimeInQuietHours(habit.reminderTime, profile.quietHoursStart, profile.quietHoursEnd)
    ) {
      continue;
    }

    const [hourStr, minStr] = habit.reminderTime.split(':');
    const hour = Number(hourStr);
    const minute = Number(minStr);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) continue;

    for (const weekday of habit.repeatDays) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: habit.name,
          body: `Daily goal: ${habit.target.toLocaleString('en-US')} ${habit.unit}`,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
          weekday: weekday + 1,
          hour,
          minute,
          repeats: true,
        },
      });
    }
  }
}
