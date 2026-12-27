import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  DAY_LABELS,
  validateHabitInput,
  type HabitType,
} from '@cadence/shared';
import { requestNotificationPermission } from '../src/services/notifications';
import { useAppStore } from '../src/store/useAppStore';
import { useAppTheme } from '../src/theme';

const TYPES: Array<{ type: HabitType; label: string; defaultUnit: string; defaultTarget: string }> = [
  { type: 'walking', label: 'Walking', defaultUnit: 'steps', defaultTarget: '6000' },
  { type: 'workout', label: 'Workout', defaultUnit: 'minutes', defaultTarget: '30' },
  { type: 'aptitude', label: 'Aptitude', defaultUnit: 'questions', defaultTarget: '20' },
  { type: 'leetcode', label: 'LeetCode', defaultUnit: 'problems', defaultTarget: '2' },
  { type: 'custom', label: 'Custom', defaultUnit: 'minutes', defaultTarget: '15' },
];

export default function HabitModalScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { habits, profile, upsertHabit } = useAppStore();
  const theme = useAppTheme(profile?.theme);

  const existing = id ? habits.find((h) => h.id === id) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [type, setType] = useState<HabitType>(existing?.type ?? 'custom');
  const [target, setTarget] = useState(String(existing?.target ?? 15));
  const [unit, setUnit] = useState(existing?.unit ?? 'minutes');
  const [repeatDays, setRepeatDays] = useState<number[]>(
    existing?.repeatDays ?? [0, 1, 2, 3, 4, 5, 6],
  );
  const [reminderTime, setReminderTime] = useState(existing?.reminderTime ?? '08:00');
  const [reminderEnabled, setReminderEnabled] = useState(existing?.reminderEnabled ?? false);
  const [error, setError] = useState<string | null>(null);

  const selectType = (t: (typeof TYPES)[number]) => {
    setType(t.type);
    if (!existing) {
      if (!name.trim()) setName(t.label === 'Custom' ? '' : t.label);
      setUnit(t.defaultUnit);
      setTarget(t.defaultTarget);
    }
  };

  const toggleDay = (d: number) => {
    setRepeatDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b),
    );
  };

  const handleToggleReminder = async (enabled: boolean) => {
    if (enabled) {
      await requestNotificationPermission();
    }
    setReminderEnabled(enabled);
  };

  const handleSave = async () => {
    const numTarget = Number(target);
    const err = validateHabitInput({
      name,
      target: numTarget,
      unit,
      repeatDays,
      reminderTime,
    });
    if (err) {
      setError(err);
      return;
    }

    if (reminderEnabled) {
      await requestNotificationPermission();
    }

    const now = new Date().toISOString();
    await upsertHabit({
      id: existing?.id ?? `hab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim(),
      type,
      target: Math.round(numTarget),
      unit: unit.trim(),
      repeatDays,
      reminderTime,
      reminderEnabled,
      archived: existing?.archived ?? false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
    router.back();
  };

  const handleArchive = async () => {
    if (!existing) return;
    await upsertHabit({
      ...existing,
      archived: true,
      updatedAt: new Date().toISOString(),
    });
    router.back();
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]}>
              {existing ? 'Edit habit' : 'New habit'}
            </Text>
            <Pressable onPress={() => router.back()} style={styles.closeBtn}>
              <Text style={{ color: theme.textMuted, fontSize: 16, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
          </View>

          <Text style={[styles.label, { color: theme.textMuted }]}>Type</Text>
          <View style={styles.chipWrap}>
            {TYPES.map((t) => {
              const active = type === t.type;
              return (
                <Pressable
                  key={t.type}
                  onPress={() => selectType(t)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.primary : theme.card,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '600' }}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, { color: theme.textMuted }]}>Name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Habit name"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.card }]}
          />

          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: theme.textMuted }]}>Daily target</Text>
              <TextInput
                value={target}
                onChangeText={setTarget}
                keyboardType="number-pad"
                style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.card }]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: theme.textMuted }]}>Unit</Text>
              <TextInput
                value={unit}
                onChangeText={setUnit}
                placeholder="steps, min, problems"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.card }]}
              />
            </View>
          </View>

          <Text style={[styles.label, { color: theme.textMuted }]}>Repeat days</Text>
          <View style={styles.daysRow}>
            {DAY_LABELS.map((lbl, idx) => {
              const active = repeatDays.includes(idx);
              return (
                <Pressable
                  key={lbl}
                  onPress={() => toggleDay(idx)}
                  style={[
                    styles.dayBtn,
                    {
                      backgroundColor: active ? theme.primary : theme.card,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFFFFF' : theme.text, fontWeight: '600', fontSize: 12 }}>
                    {lbl}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.switchRow, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: '600', fontSize: 15 }}>Daily reminder</Text>
              <TextInput
                value={reminderTime}
                onChangeText={setReminderTime}
                placeholder="08:00"
                placeholderTextColor={theme.textMuted}
                style={{ color: theme.textMuted, fontSize: 14, marginTop: 4 }}
              />
            </View>
            <Switch value={reminderEnabled} onValueChange={(v) => void handleToggleReminder(v)} />
          </View>

          {error ? <Text style={{ color: theme.danger, fontWeight: '600' }}>{error}</Text> : null}

          <Pressable
            onPress={() => void handleSave()}
            style={[styles.saveBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>Save habit</Text>
          </Pressable>

          {existing ? (
            <Pressable
              onPress={() => void handleArchive()}
              style={[styles.archiveBtn, { borderColor: theme.danger }]}
            >
              <Text style={{ color: theme.danger, fontSize: 15, fontWeight: '600' }}>Archive habit</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 20, gap: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  title: { fontSize: 22, fontWeight: '800' },
  closeBtn: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 },
  label: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 15 },
  row: { flexDirection: 'row', gap: 12 },
  daysRow: { flexDirection: 'row', gap: 6, justifyContent: 'space-between' },
  dayBtn: { flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 4,
  },
  saveBtn: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  archiveBtn: { minHeight: 48, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
