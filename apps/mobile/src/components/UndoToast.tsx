import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppTheme } from '../theme';
import type { UndoState } from '../store/useAppStore';

interface UndoToastProps {
  undo: UndoState | null;
  theme: AppTheme;
  onUndo: () => void;
  onDismiss: () => void;
}

export function UndoToast({ undo, theme, onUndo, onDismiss }: UndoToastProps) {
  if (!undo) return null;

  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        { backgroundColor: theme.isDark ? '#1E293B' : '#0F172A' },
      ]}
    >
      <Text style={styles.label} numberOfLines={1}>
        {undo.label}
      </Text>
      <Pressable
        onPress={onUndo}
        accessibilityRole="button"
        accessibilityLabel="Undo last action"
        style={styles.undoBtn}
      >
        <Text style={styles.undoText}>UNDO</Text>
      </Pressable>
      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Dismiss undo banner"
        style={styles.closeBtn}
      >
        <Text style={styles.closeText}>×</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 84,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    elevation: 6,
  },
  label: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '500',
  },
  undoBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  undoText: {
    color: '#60A5FA',
    fontWeight: '700',
    fontSize: 14,
  },
  closeBtn: {
    minWidth: 36,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: '#94A3B8',
    fontSize: 20,
    fontWeight: '600',
  },
});
