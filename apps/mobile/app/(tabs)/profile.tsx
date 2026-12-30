import React, { useEffect, useState } from 'react';
import {
  Image,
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
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import type { TextScale, ThemePreference } from '@cadence/shared';
import { localDb } from '../../src/db/sqlite';
import { requestNotificationPermission } from '../../src/services/notifications';
import { getNativeStepBuildInfo } from '../../src/services/steps';
import { useAppStore } from '../../src/store/useAppStore';
import { getTextScaleFactor, useAppTheme } from '../../src/theme';

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { profile, updateProfile, signOut, exportStepDiagnostics } = useAppStore();
  const theme = useAppTheme(profile?.theme);
  const scaleFactor = getTextScaleFactor(profile?.textScale);

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [nativeBuildTag, setNativeBuildTag] = useState<string>('checking...');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void localDb.loadProfilePhotoUri().then(setPhotoUri);
    void getNativeStepBuildInfo().then((info) => setNativeBuildTag(info.nativeBuildTag));
  }, []);

  const handleExportStepLog = async () => {
    const version = Constants.expoConfig?.version ?? '1.0.0';
    const body = await exportStepDiagnostics();
    await Share.share({
      title: 'Day by Day Step Log',
      message: `appVersion=${version}\n${body}`,
    });
  };

  const displayName = profile?.displayName || 'Day by Day User';
  const initial = displayName.trim().charAt(0).toUpperCase() || 'D';

  const handlePickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setMessage('Photo library permission denied in Android settings.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      const uri = result.assets[0].uri;
      setPhotoUri(uri);
      await localDb.saveProfilePhotoUri(uri);
      setMessage('Profile picture updated.');
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoUri(null);
    await localDb.saveProfilePhotoUri(null);
    setMessage('Profile picture removed.');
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

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: 26 * scaleFactor, fontWeight: '800', color: theme.text }}>
            Profile
          </Text>

          <View style={[styles.heroCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Pressable
              onPress={() => void handlePickPhoto()}
              accessibilityRole="button"
              accessibilityLabel="Choose profile picture from device"
              style={styles.avatarWrap}
            >
              {photoUri ? (
                <Image source={{ uri: photoUri }} style={styles.avatarImage} />
              ) : (
                <View style={[styles.avatar, { backgroundColor: theme.primarySoft }]}>
                  <Text style={{ fontSize: 22, fontWeight: '800', color: theme.primary }}>{initial}</Text>
                </View>
              )}
              <View style={[styles.cameraBadge, { backgroundColor: theme.primary, borderColor: theme.card }]}>
                <Ionicons name="camera" size={12} color="#FFFFFF" />
              </View>
            </Pressable>

            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17 * scaleFactor, fontWeight: '800', color: theme.text }}>
                {displayName}
              </Text>
              <Text style={{ fontSize: 13 * scaleFactor, color: theme.textMuted, marginTop: 2 }}>
                {profile?.email} · {profile?.timezone}
              </Text>
              <View style={styles.photoActions}>
                <Pressable onPress={() => void handlePickPhoto()}>
                  <Text style={{ fontSize: 12 * scaleFactor, fontWeight: '700', color: theme.primary }}>
                    {photoUri ? 'Change photo' : 'Add photo'}
                  </Text>
                </Pressable>
                {photoUri ? (
                  <Pressable onPress={() => void handleRemovePhoto()}>
                    <Text style={{ fontSize: 12 * scaleFactor, fontWeight: '600', color: theme.textMuted }}>
                      Remove
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>

          {message ? (
            <View style={[styles.toastCard, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="information-circle" size={16} color={theme.primary} />
              <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 13 }}>{message}</Text>
            </View>
          ) : null}

          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 15 }}>Reminders</Text>
              <Switch
                value={profile?.remindersEnabled ?? true}
                onValueChange={(v) => void handleToggleReminders(v)}
              />
            </View>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            <View style={styles.switchRow}>
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 15 }}>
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
                        fontWeight: '700',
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
                        fontWeight: '700',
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

          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Step Diagnostics</Text>
            <Text style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
              App v{Constants.expoConfig?.version ?? '1.0.0'} · Build: {nativeBuildTag}
            </Text>
            <Pressable
              onPress={() => void handleExportStepLog()}
              style={[styles.outlineBtn, { borderColor: theme.border, backgroundColor: theme.cardMuted }]}
            >
              <Ionicons name="document-text-outline" size={18} color={theme.text} />
              <Text style={{ color: theme.text, fontWeight: '700' }}>Export step log</Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() => void signOut()}
            style={[styles.outlineBtn, { borderColor: theme.border, backgroundColor: theme.card }]}
          >
            <Ionicons name="log-out-outline" size={18} color={theme.text} />
            <Text style={{ color: theme.text, fontWeight: '700' }}>Sign out</Text>
          </Pressable>

          <View style={{ height: 120 + insets.bottom }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 16, gap: 12 },
  heroCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 60,
    height: 60,
    borderRadius: 20,
  },
  cameraBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoActions: {
    flexDirection: 'row',
    gap: 14,
    marginTop: 6,
  },
  toastCard: {
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  card: { borderRadius: 20, borderWidth: 1, padding: 16, gap: 10 },
  sectionTitle: { fontSize: 14, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 },
  smallBtn: { minHeight: 46, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  divider: { height: 1, width: '100%' },
  choiceBtn: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  outlineBtn: {
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
