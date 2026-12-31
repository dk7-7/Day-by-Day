import React, { useEffect, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import type { TextScale, ThemePreference } from '@cadence/shared';
import { AppText, PressableScale } from '../../src/components/ui';
import { localDb } from '../../src/db/sqlite';
import { requestNotificationPermission } from '../../src/services/notifications';
import { getNativeStepBuildInfo } from '../../src/services/steps';
import { useAppStore } from '../../src/store/useAppStore';
import { getTextScaleFactor, RADIUS, SPACING, useAppTheme } from '../../src/theme';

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
        <ScrollView
          contentContainerStyle={[styles.container, { paddingBottom: 108 + insets.bottom }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <AppText weight="bold" style={{ fontSize: 27 * scaleFactor, color: theme.text }}>
            Profile
          </AppText>

          {/* Polished Profile Header with Circular Avatar */}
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
                  <AppText weight="bold" style={{ fontSize: 24, color: theme.primary }}>
                    {initial}
                  </AppText>
                </View>
              )}
              <View style={[styles.cameraBadge, { backgroundColor: theme.primary, borderColor: theme.card }]}>
                <Ionicons name="camera" size={12} color="#FFFFFF" />
              </View>
            </Pressable>

            <View style={{ flex: 1 }}>
              <AppText weight="semibold" style={{ fontSize: 18 * scaleFactor, color: theme.text }}>
                {displayName}
              </AppText>
              <AppText
                weight="regular"
                numberOfLines={1}
                style={{ fontSize: 13 * scaleFactor, color: theme.textMuted, marginTop: 2 }}
              >
                {profile?.email} · {profile?.timezone}
              </AppText>
              <View style={styles.photoActions}>
                <Pressable onPress={() => void handlePickPhoto()}>
                  <AppText weight="semibold" style={{ fontSize: 12 * scaleFactor, color: theme.primary }}>
                    {photoUri ? 'Change photo' : 'Add photo'}
                  </AppText>
                </Pressable>
                {photoUri ? (
                  <Pressable onPress={() => void handleRemovePhoto()}>
                    <AppText weight="medium" style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                      Remove
                    </AppText>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </View>

          {message ? (
            <Pressable
              onPress={() => setMessage(null)}
              style={[styles.toastCard, { backgroundColor: theme.primarySoft }]}
            >
              <Ionicons name="information-circle" size={16} color={theme.primary} />
              <AppText weight="medium" style={{ flex: 1, color: theme.primary, fontSize: 13 * scaleFactor }}>
                {message}
              </AppText>
            </Pressable>
          ) : null}

          {/* Grouped Preferences */}
          <AppText weight="semibold" style={[styles.groupLabel, { color: theme.textMuted, fontSize: 12 * scaleFactor }]}>
            PREFERENCES
          </AppText>
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={styles.switchRow}>
              <AppText weight="medium" style={{ color: theme.text, fontSize: 15 * scaleFactor }}>
                Reminders
              </AppText>
              <Switch
                value={profile?.remindersEnabled ?? true}
                onValueChange={(v) => void handleToggleReminders(v)}
                trackColor={{ false: theme.border, true: theme.primarySoft }}
                thumbColor={profile?.remindersEnabled ?? true ? theme.primary : theme.textMuted}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <AppText weight="medium" style={{ color: theme.text, fontSize: 15 * scaleFactor }}>
                  Quiet hours
                </AppText>
                <AppText weight="regular" tabular style={{ color: theme.textMuted, fontSize: 12 * scaleFactor }}>
                  {profile?.quietHoursStart ?? '22:00'} – {profile?.quietHoursEnd ?? '07:00'}
                </AppText>
              </View>
              <Switch
                value={profile?.quietHoursEnabled ?? true}
                onValueChange={(v) => void updateProfile({ quietHoursEnabled: v })}
                trackColor={{ false: theme.border, true: theme.primarySoft }}
                thumbColor={profile?.quietHoursEnabled ?? true ? theme.primary : theme.textMuted}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.segmentedSection}>
              <AppText weight="medium" style={{ color: theme.text, fontSize: 14 * scaleFactor }}>
                Theme
              </AppText>
              <View style={[styles.segmentedControl, { backgroundColor: theme.cardMuted }]}>
                {(['system', 'light', 'dark'] as ThemePreference[]).map((opt) => {
                  const active = (profile?.theme ?? 'system') === opt;
                  return (
                    <Pressable
                      key={opt}
                      onPress={() => void updateProfile({ theme: opt })}
                      style={[
                        styles.segmentBtn,
                        active && { backgroundColor: theme.card },
                      ]}
                    >
                      <AppText
                        weight={active ? 'semibold' : 'medium'}
                        style={{
                          color: active ? theme.text : theme.textMuted,
                          fontSize: 13 * scaleFactor,
                          textTransform: 'capitalize',
                        }}
                      >
                        {opt}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.segmentedSection}>
              <AppText weight="medium" style={{ color: theme.text, fontSize: 14 * scaleFactor }}>
                Text size
              </AppText>
              <View style={[styles.segmentedControl, { backgroundColor: theme.cardMuted }]}>
                {(['standard', 'large', 'xlarge'] as TextScale[]).map((opt) => {
                  const active = (profile?.textScale ?? 'standard') === opt;
                  return (
                    <Pressable
                      key={opt}
                      onPress={() => void updateProfile({ textScale: opt })}
                      style={[
                        styles.segmentBtn,
                        active && { backgroundColor: theme.card },
                      ]}
                    >
                      <AppText
                        weight={active ? 'semibold' : 'medium'}
                        style={{
                          color: active ? theme.text : theme.textMuted,
                          fontSize: 13 * scaleFactor,
                          textTransform: 'capitalize',
                        }}
                      >
                        {opt === 'xlarge' ? 'XL' : opt}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Secondary Diagnostics */}
          <AppText weight="semibold" style={[styles.groupLabel, { color: theme.textMuted, fontSize: 12 * scaleFactor }]}>
            DIAGNOSTICS
          </AppText>
          <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={styles.diagRow}>
              <View style={{ flex: 1 }}>
                <AppText weight="medium" style={{ fontSize: 14 * scaleFactor, color: theme.text }}>
                  Step log
                </AppText>
                <AppText weight="regular" tabular style={{ fontSize: 12 * scaleFactor, color: theme.textMuted }}>
                  v{Constants.expoConfig?.version ?? '1.0.0'} · {nativeBuildTag}
                </AppText>
              </View>
              <PressableScale
                haptic
                onPress={() => void handleExportStepLog()}
                style={[styles.diagBtn, { backgroundColor: theme.cardMuted }]}
              >
                <Ionicons name="share-outline" size={16} color={theme.textMuted} />
                <AppText weight="medium" style={{ color: theme.textMuted, fontSize: 13 * scaleFactor }}>
                  Export
                </AppText>
              </PressableScale>
            </View>
          </View>

          {/* Subtle Red Sign Out */}
          <PressableScale
            haptic
            onPress={() => void signOut()}
            style={[styles.signOutBtn, { backgroundColor: theme.dangerBg }]}
          >
            <Ionicons name="log-out-outline" size={18} color={theme.danger} />
            <AppText weight="semibold" style={{ color: theme.danger, fontSize: 15 * scaleFactor }}>
              Sign out
            </AppText>
          </PressableScale>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { paddingHorizontal: SPACING.md, paddingTop: SPACING.md, gap: 12 },
  heroCard: {
    borderRadius: RADIUS.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarWrap: { position: 'relative' },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 64,
    height: 64,
    borderRadius: 32,
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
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
    borderRadius: RADIUS.md,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  groupLabel: {
    marginTop: SPACING.xs,
    marginLeft: 4,
    letterSpacing: 0.6,
  },
  card: {
    borderRadius: RADIUS.lg + 2,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 52,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
  segmentedSection: {
    paddingVertical: 12,
    gap: 8,
  },
  segmentedControl: {
    flexDirection: 'row',
    borderRadius: RADIUS.md,
    padding: 3,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: RADIUS.sm + 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  diagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    gap: 12,
  },
  diagBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: RADIUS.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  signOutBtn: {
    minHeight: 50,
    borderRadius: RADIUS.lg,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: SPACING.xs,
  },
});
