import React from 'react';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import {
  getHabitsDueOnDate,
  logsArrayToMap,
  makeLogId,
  toLocalDateKeyInTimezone,
} from '@cadence/shared';
import { localDb } from '../db/sqlite';
import { TodayHabitsWidget } from './TodayHabitsWidget';

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const snapshot = await localDb.loadSnapshot();
  const todayKey = toLocalDateKeyInTimezone(snapshot.profile?.timezone || 'UTC');

  if (props.widgetAction === 'WIDGET_CLICK' && props.clickAction === 'COMPLETE_HABIT') {
    const habitId = props.clickActionData?.habitId as string | undefined;
    const habit = snapshot.habits.find((h) => h.id === habitId);
    if (habit) {
      const logId = makeLogId(habit.id, todayKey);
      const existing = snapshot.logs.find((l) => l.id === logId);
      const now = new Date().toISOString();
      if (existing?.status === 'completed') {
        await localDb.deleteHabitLog(logId);
        await localDb.enqueueOutbox({
          mutationId: `mut_w_${Date.now()}`,
          entity: 'habit_log',
          action: 'delete',
          clientUpdatedAt: now,
          payload: { id: logId, habitId: habit.id, localDate: todayKey },
        });
      } else {
        const nextLog = {
          id: logId,
          userId: snapshot.profile?.id || 'local',
          habitId: habit.id,
          localDate: todayKey,
          value: habit.target,
          status: 'completed' as const,
          source: 'manual' as const,
          updatedAt: now,
        };
        await localDb.upsertHabitLog(nextLog);
        await localDb.enqueueOutbox({
          mutationId: `mut_w_${Date.now()}`,
          entity: 'habit_log',
          action: 'upsert',
          clientUpdatedAt: now,
          payload: nextLog,
        });
      }
    }
  }

  const fresh = await localDb.loadSnapshot();
  const due = getHabitsDueOnDate(fresh.habits, todayKey);
  const logsMap = logsArrayToMap(fresh.logs);

  props.renderWidget(<TodayHabitsWidget dateKey={todayKey} habits={due} logsByKey={logsMap} />);
}
