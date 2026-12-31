import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressableScale } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { FONTS, RADIUS, useAppTheme } from '../../src/theme';

function TabIcon({
  focused,
  color,
  size,
  activeName,
  inactiveName,
  pillColor,
}: {
  focused: boolean;
  color: string;
  size: number;
  activeName: keyof typeof Ionicons.glyphMap;
  inactiveName: keyof typeof Ionicons.glyphMap;
  pillColor: string;
}) {
  return (
    <View style={[styles.tabPill, focused && { backgroundColor: pillColor }]}>
      <Ionicons name={focused ? activeName : inactiveName} size={size - 2} color={color} />
    </View>
  );
}

export default function TabsLayout() {
  const profile = useAppStore((s) => s.profile);
  const theme = useAppTheme(profile?.theme);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          animation: 'fade',
          tabBarStyle: {
            backgroundColor: theme.card,
            borderTopColor: theme.border,
            borderTopWidth: StyleSheet.hairlineWidth,
            height: 64 + insets.bottom,
            paddingBottom: Math.max(8, insets.bottom),
            paddingTop: 6,
            elevation: 0,
            shadowOpacity: 0,
          },
          tabBarLabelStyle: {
            fontFamily: FONTS.semibold,
            fontSize: 11,
            marginTop: 2,
          },
          tabBarActiveTintColor: theme.primary,
          tabBarInactiveTintColor: theme.textMuted,
        }}
      >
        <Tabs.Screen
          name="today"
          options={{
            title: 'Today',
            tabBarIcon: ({ color, size, focused }) => (
              <TabIcon
                focused={focused}
                color={typeof color === 'string' ? color : theme.textMuted}
                size={size}
                activeName="checkmark-circle"
                inactiveName="checkmark-circle-outline"
                pillColor={theme.primarySoft}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="courses"
          options={{
            title: 'Courses',
            tabBarIcon: ({ color, size, focused }) => (
              <TabIcon
                focused={focused}
                color={typeof color === 'string' ? color : theme.textMuted}
                size={size}
                activeName="book"
                inactiveName="book-outline"
                pillColor={theme.primarySoft}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="progress"
          options={{
            title: 'Dashboard',
            tabBarIcon: ({ color, size, focused }) => (
              <TabIcon
                focused={focused}
                color={typeof color === 'string' ? color : theme.textMuted}
                size={size}
                activeName="stats-chart"
                inactiveName="stats-chart-outline"
                pillColor={theme.primarySoft}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ color, size, focused }) => (
              <TabIcon
                focused={focused}
                color={typeof color === 'string' ? color : theme.textMuted}
                size={size}
                activeName="person"
                inactiveName="person-outline"
                pillColor={theme.primarySoft}
              />
            ),
          }}
        />
      </Tabs>

      <View
        pointerEvents="box-none"
        style={[styles.fabAnchor, { bottom: 78 + insets.bottom }]}
      >
        <PressableScale
          haptic
          onPress={() => router.push('/habit-modal')}
          accessibilityRole="button"
          accessibilityLabel="Add new habit"
          style={[
            styles.fab,
            {
              backgroundColor: theme.primary,
              shadowColor: theme.isDark ? '#000000' : theme.primary,
            },
          ]}
        >
          <Ionicons name="add" size={26} color="#FFFFFF" />
        </PressableScale>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabAnchor: {
    position: 'absolute',
    right: 16,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowOpacity: 0.24,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
});
