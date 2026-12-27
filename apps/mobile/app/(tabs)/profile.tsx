import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  formatLogsAsCsv,
  type TextScale,
  type ThemePreference,
} from '@cadence/shared';
import { api } from '../../src/api/client';
import { requestNotificationPermission } from '../../src/services/notifications';
import { useAppStore } from '../../src/store/useAppStore';
import { getTextScaleFactor, useAppTheme } from '../../src/theme';

export default function ProfileScreen() {
  const router = useRouter();
  const { profile, habits, logs, updateProfile, signOut } = useAppStore();
  const theme = useAppTheme(profile?.theme);
  const scaleFactor = getTextScaleFactor(profile?.textScale);

  const [leetcodeUsername, setLeetcodeUsername] = useState(profile?.leetcodeUsername ?? '');
  const [budgetInput, setBudgetInput] = useState(String(profile?.dailyStudyBudgetMinutes ?? 60));
  const [message, setMessage] = useState<string | null>(null);

  const saveUsername = async () => {
    await updateProfile({ leetcodeUsername: leetcodeUsername.trim() });
    setMessage('LeetCode username saved.');
  };

  const saveBudget = async () => {
    const mins = Math.max(10, Math.min(480, Math.round(Number(budgetInput) || 60)));
    setBudgetInput(String(mins));
    await updateProfile({ dailyStudyBudgetMinutes: mins });
    setMessage(`Daily study budget updated to ${mins} minutes.`);
  };

  const handleToggleReminders = async (enabled: boolean) => {
    if (enabled) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        setMessage('Notification permission denied in Android settings.');
        return;
      }
    }
    await updateProfile({ remindersEnabled: enabled });
  };

  const handleExportCsv = async () => {
    const csv = formatLogsAsCsv(habits, logs);
    await Share.share({ message: csv, title: 'Cadence habit export' });
  };

  const handleDeleteAccount = () => {
    const confirmDelete = async () => {
      await api.deleteAccount();
      await signOut();
      router.replace('/onboarding');
    };

    Alert.alert('Delete account', 'This permanently deletes all your habits, logs, and courses.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void confirmDelete() },
    ]);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: 24 * scaleFactor, fontWeight: '800', color: theme.text }}>
            Profile
          </Text>

          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={{ fontSize: 16 * scaleFactor, fontWeight: '700', color: theme.text }}>
              {profile?.displayName || 'Day by Day User'}
            </Text>
            <Text style={{ fontSize: 13 * scaleFactor, color: theme.textMuted }}>
              {profile?.email} · {profile?.timezone}
            </Text>
          </View>

          {message ? (
            <Text style={{ color: theme.primary, fontWeight: '600', fontSize: 13 }}>{message}</Text>
          ) : null}

          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Daily study budget (min)</Text>
            <View style={styles.row}>
              <TextInput
                value={budgetInput}
                onChangeText={setBudgetInput}
                keyboardType="number-pad"
                style={[styles.input, { color: theme.text, borderColor: theme.border }]}
              />
              <Pressable
                onPress={() => void saveBudget()}
                style={[styles.smallBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Save</Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>LeetCode username (public)</Text>
            <View style={styles.row}>
              <TextInput
                value={leetcodeUsername}
                onChangeText={setLeetcodeUsername}
                autoCapitalize="none"
                placeholder="username"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { color: theme.text, borderColor: theme.border }]}
              />
              <Pressable
                onPress={() => void saveUsername()}
                style={[styles.smallBtn, { backgroundColor: theme.primary }]}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Save</Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontWeight: '600', fontSize: 15 }}>Reminders</Text>
              <Switch
                value={profile?.remindersEnabled ?? true}
                onValueChange={(v) => void handleToggleReminders(v)}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontWeight: '600', fontSize: 15 }}>
                Quiet hours ({profile?.quietHoursStart ?? '22:00'}–{profile?.quietHoursEnd ?? '07:00'})
              </Text>
              <Switch
                value={profile?.quietHoursEnabled ?? true}
                onValueChange={(v) => void updateProfile({ quietHoursEnabled: v })}
              />
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Theme</Text>
            <View style={styles.row}>
              {(['system', 'light', 'dark'] as ThemePreference[]).map((opt) => {
                const active = (profile?.theme ?? 'system') === opt;
                return (
                  <Pressable
                    key={opt}
                    onPress={() => void updateProfile({ theme: opt })}
                    style={[
                      styles.choiceBtn,
                      {
                        backgroundColor: active ? theme.primary : theme.cardMuted,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : theme.text,
                        fontWeight: '600',
                        textTransform: 'capitalize',
                      }}
                    >
                      {opt}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 8 }]}>Text size</Text>
            <View style={styles.row}>
              {(['standard', 'large', 'xlarge'] as TextScale[]).map((opt) => {
                const active = (profile?.textScale ?? 'standard') === opt;
                return (
                  <Pressable
                    key={opt}
                    onPress={() => void updateProfile({ textScale: opt })}
                    style={[
                      styles.choiceBtn,
                      {
                        backgroundColor: active ? theme.primary : theme.cardMuted,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : theme.text,
                        fontWeight: '600',
                        textTransform: 'capitalize',
                      }}
                    >
                      {opt}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Pressable
            onPress={() => void handleExportCsv()}
            style={[styles.outlineBtn, { borderColor: theme.border, backgroundColor: theme.card }]}
          >
            <Text style={{ color: theme.text, fontWeight: '600' }}>Export habit logs (CSV)</Text>
          </Pressable>

          <Pressable
            onPress={() => void signOut()}
            style={[styles.outlineBtn, { borderColor: theme.border, backgroundColor: theme.card }]}
          >
            <Text style={{ color: theme.text, fontWeight: '600' }}>Sign out</Text>
          </Pressable>

          <Pressable
            onPress={handleDeleteAccount}
            style={[styles.outlineBtn, { borderColor: theme.danger, backgroundColor: theme.card }]}
          >
            <Text style={{ color: theme.danger, fontWeight: '700' }}>Delete account</Text>
          </Pressable>

          <View style={{ height: 96 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 16, gap: 12 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 10 },
  sectionTitle: { fontSize: 14, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 15 },
  smallBtn: { minHeight: 46, paddingHorizontal: 16, borderRadius: 10, justifyContent: 'center' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  choiceBtn: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  outlineBtn: { minHeight: 48, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
