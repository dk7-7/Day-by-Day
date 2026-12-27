import React from 'react';
import { requestWidgetUpdate } from 'react-native-android-widget';
import {
  getHabitsDueOnDate,
  logsArrayToMap,
  toLocalDateKeyInTimezone,
  type Habit,
  type HabitLog,
} from '@cadence/shared';
import { TodayHabitsWidget } from './TodayHabitsWidget';

export function refreshTodayHabitsWidget(
  habits: Habit[],
  logs: HabitLog[],
  timezone: string = 'UTC',
): void {
  const todayKey = toLocalDateKeyInTimezone(timezone);
  const due = getHabitsDueOnDate(habits, todayKey);
  const logsMap = logsArrayToMap(logs);

  void requestWidgetUpdate({
    widgetName: 'TodayHabits',
    renderWidget: () => React.createElement(TodayHabitsWidget, { dateKey: todayKey, habits: due, logsByKey: logsMap }),
  }).catch(() => {});
}
