import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  findDuplicateActiveHabit,
  normalizeHabitName,
  type HabitType,
} from '@cadence/shared';
import { api } from '../src/api/client';
import { useAppStore } from '../src/store/useAppStore';
import { useAppTheme } from '../src/theme';

interface PresetHabit {
  type: HabitType;
  name: string;
  target: number;
  unit: string;
  reminderTime: string;
}

const PRESETS: PresetHabit[] = [
  { type: 'walking', name: 'Walking', target: 6000, unit: 'steps', reminderTime: '18:00' },
  { type: 'workout', name: 'Workout', target: 30, unit: 'minutes', reminderTime: '07:30' },
  { type: 'aptitude', name: 'Aptitude', target: 20, unit: 'questions', reminderTime: '19:00' },
  { type: 'leetcode', name: 'LeetCode', target: 2, unit: 'problems', reminderTime: '20:00' },
];

export default function OnboardingScreen() {
  const theme = useAppTheme('system');
  const router = useRouter();
  const { authenticated, habits, setSessionUser, upsertHabit, updateProfile } = useAppStore();

  const [selected, setSelected] = useState<PresetHabit[]>(() =>
    [PRESETS[0], PRESETS[3]].filter((p) => !findDuplicateActiveHabit(habits, p.name)),
  );
  const [customName, setCustomName] = useState('');
  const [customTarget, setCustomTarget] = useState('15');
  const [customUnit, setCustomUnit] = useState('minutes');
  const [devEmail, setDevEmail] = useState('demo@cadence.app');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const togglePreset = (preset: PresetHabit) => {
    setSelected((prev) =>
      prev.some((p) => p.type === preset.type)
        ? prev.filter((p) => p.type !== preset.type)
        : [...prev, preset],
    );
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
      GoogleSignin.configure({
        webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
      });
      await GoogleSignin.hasPlayServices();
      const res = await GoogleSignin.signIn();
      const idToken = res.data?.idToken ?? '';
      if (!idToken) {
        throw new Error('Google Sign-In requires EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID, or use Dev Sign-In below.');
      }
      const user = await api.signInWithGoogle(idToken, tz);
      await setSessionUser(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDevSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const user = await api.signInWithGoogle(`dev:${devEmail.trim()}`, tz);
      await setSessionUser(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dev sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleFinish = async () => {
    if (loading) return;
    setError(null);

    const trimmedCustom = customName.trim();
    if (trimmedCustom) {
      const dupExisting = findDuplicateActiveHabit(habits, trimmedCustom);
      const dupSelected = selected.some(
        (s) => normalizeHabitName(s.name) === normalizeHabitName(trimmedCustom),
      );
      if (dupExisting || dupSelected) {
        setError('You already have this habit');
        return;
      }
    }

    setLoading(true);
    try {
      const now = new Date().toISOString();
      const toCreate = [...selected];
      if (trimmedCustom) {
        toCreate.push({
          type: 'custom',
          name: trimmedCustom,
          target: Math.max(1, Number(customTarget) || 15),
          unit: customUnit.trim() || 'minutes',
          reminderTime: '09:00',
        });
      }

      for (const item of toCreate) {
        if (findDuplicateActiveHabit(useAppStore.getState().habits, item.name)) continue;
        await upsertHabit({
          id: `hab_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: item.name,
          type: item.type,
          target: item.target,
          unit: item.unit,
          repeatDays: [0, 1, 2, 3, 4, 5, 6],
          reminderTime: item.reminderTime,
          reminderEnabled: false,
          archived: false,
          createdAt: now,
          updatedAt: now,
        });
      }

      await updateProfile({ onboardingCompleted: true });
      router.replace('/(tabs)/today');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save habits');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={[styles.brandBadge, { backgroundColor: theme.primarySoft }]}>
            <Ionicons name="sunny" size={28} color={theme.primary} />
          </View>
          <Text style={[styles.title, { color: theme.text }]}>Welcome to Day by Day</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Track your daily habits and turn self-made courses into calm, dated to-dos.
          </Text>

          {!authenticated ? (
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>1. Sign in with Google</Text>
              <Pressable
                onPress={handleGoogleSignIn}
                disabled={loading}
                accessibilityRole="button"
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Continue with Google</Text>
                )}
              </Pressable>

              <Text style={[styles.devLabel, { color: theme.textMuted }]}>
                Local dev sign-in (when ALLOW_DEV_AUTH_BYPASS=true):
              </Text>
              <View style={styles.row}>
                <TextInput
                  value={devEmail}
                  onChangeText={setDevEmail}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  placeholder="email@example.com"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                />
                <Pressable
                  onPress={handleDevSignIn}
                  disabled={loading}
                  style={[styles.secondaryBtn, { backgroundColor: theme.cardMuted }]}
                >
                  <Text style={{ color: theme.text, fontWeight: '600' }}>Dev Sign In</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Pick your daily habits
              </Text>
              <View style={styles.chipWrap}>
                {PRESETS.map((p) => {
                  const alreadyAdded = Boolean(findDuplicateActiveHabit(habits, p.name));
                  const active = alreadyAdded || selected.some((s) => s.type === p.type);
                  return (
                    <Pressable
                      key={p.type}
                      disabled={alreadyAdded}
                      onPress={() => togglePreset(p)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active, disabled: alreadyAdded }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: alreadyAdded
                            ? theme.cardMuted
                            : active
                              ? theme.primary
                              : theme.cardMuted,
                          borderColor: active && !alreadyAdded ? theme.primary : theme.border,
                          opacity: alreadyAdded ? 0.65 : 1,
                        },
                      ]}
                    >
                      <Text style={{ color: active && !alreadyAdded ? '#FFFFFF' : theme.text, fontWeight: '600' }}>
                        {alreadyAdded ? `✓ ${p.name}` : `${p.name} (${p.target} ${p.unit})`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.devLabel, { color: theme.textMuted, marginTop: 14 }]}>
                Optional custom habit:
              </Text>
              <TextInput
                value={customName}
                onChangeText={setCustomName}
                placeholder="e.g. Reading"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { color: theme.text, borderColor: theme.border, marginBottom: 8 }]}
              />
              <View style={styles.row}>
                <TextInput
                  value={customTarget}
                  onChangeText={setCustomTarget}
                  keyboardType="number-pad"
                  placeholder="15"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                />
                <TextInput
                  value={customUnit}
                  onChangeText={setCustomUnit}
                  placeholder="minutes"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                />
              </View>

              <Pressable
                onPress={handleFinish}
                disabled={loading}
                accessibilityRole="button"
                style={[styles.primaryBtn, { backgroundColor: theme.primary, marginTop: 16 }]}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Start Today</Text>
                )}
              </Pressable>
            </View>
          )}

          {error ? (
            <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 20, gap: 16 },
  brandBadge: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  title: { fontSize: 28, fontWeight: '800' },
  subtitle: { fontSize: 15, lineHeight: 22 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '700' },
  primaryBtn: {
    minHeight: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  secondaryBtn: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  devLabel: { fontSize: 12, marginTop: 6 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
  },
  errorText: { fontSize: 14, fontWeight: '600' },
});
