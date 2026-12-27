import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { Habit, HabitLog } from '@cadence/shared';
import { makeLogId } from '@cadence/shared';

interface TodayHabitsWidgetProps {
  dateKey: string;
  habits: Habit[];
  logsByKey: Map<string, HabitLog>;
}

export function TodayHabitsWidget({ dateKey, habits, logsByKey }: TodayHabitsWidgetProps) {
  const doneCount = habits.filter(
    (h) => logsByKey.get(makeLogId(h.id, dateKey))?.status === 'completed',
  ).length;

  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: '#0F172A',
        borderRadius: 16,
        padding: 14,
        flexDirection: 'column',
      }}
      clickAction="OPEN_APP"
    >
      <FlexWidget
        style={{
          width: 'match_parent',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 8,
        }}
      >
        <TextWidget
          text="Day by Day"
          style={{ fontSize: 15, fontWeight: '700', color: '#F8FAFC' }}
        />
        <TextWidget
          text={`${doneCount}/${habits.length} done`}
          style={{ fontSize: 12, fontWeight: '600', color: '#60A5FA' }}
        />
      </FlexWidget>

      {habits.length === 0 ? (
        <TextWidget
          text="No habits due today. Tap to open."
          style={{ fontSize: 13, color: '#94A3B8' }}
        />
      ) : (
        habits.slice(0, 4).map((habit) => {
          const done = logsByKey.get(makeLogId(habit.id, dateKey))?.status === 'completed';
          return (
            <FlexWidget
              key={habit.id}
              clickAction="COMPLETE_HABIT"
              clickActionData={{ habitId: habit.id, dateKey }}
              style={{
                width: 'match_parent',
                flexDirection: 'row',
                alignItems: 'center',
                paddingVertical: 4,
              }}
            >
              <TextWidget
                text={done ? '✓' : '○'}
                style={{
                  fontSize: 14,
                  fontWeight: '700',
                  color: done ? '#22C55E' : '#94A3B8',
                  marginRight: 8,
                }}
              />
              <TextWidget
                text={habit.name}
                style={{
                  fontSize: 13,
                  color: done ? '#94A3B8' : '#F8FAFC',
                }}
              />
            </FlexWidget>
          );
        })
      )}
    </FlexWidget>
  );
}
