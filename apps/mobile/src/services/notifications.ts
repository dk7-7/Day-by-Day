import * as Notifications from 'expo-notifications';
import { isTimeInQuietHours, type Habit, type UserProfile } from '@cadence/shared';

export const HABIT_REMINDER_CATEGORY = 'habit_reminder';
export const ACTION_DONE = 'DONE';
export const ACTION_SNOOZE = 'SNOOZE';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerReminderActions(): Promise<void> {
  await Notifications.setNotificationCategoryAsync(HABIT_REMINDER_CATEGORY, [
    {
      identifier: ACTION_DONE,
      buttonTitle: 'Done',
      options: { opensAppToForeground: false },
    },
    {
      identifier: ACTION_SNOOZE,
      buttonTitle: 'Snooze 15m',
      options: { opensAppToForeground: false },
    },
  ]);
}

export async function requestNotificationPermission(): Promise<boolean> {
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export async function snoozeHabitReminder(
  habitId: string,
  habitName: string,
  target: number,
  unit: string,
  minutes: number = 15,
): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `${habitName} (Snoozed)`,
      body: `Daily goal: ${target.toLocaleString('en-US')} ${unit}`,
      categoryIdentifier: HABIT_REMINDER_CATEGORY,
      data: { habitId, habitName, target, unit },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: minutes * 60,
    },
  });
}

export async function syncHabitReminders(habits: Habit[], profile: UserProfile | null): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!profile?.remindersEnabled) return;

  const perms = await Notifications.getPermissionsAsync();
  if (!perms.granted) return;

  await registerReminderActions();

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
          categoryIdentifier: HABIT_REMINDER_CATEGORY,
          data: {
            habitId: habit.id,
            habitName: habit.name,
            target: habit.target,
            unit: habit.unit,
          },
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
