import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Vibration } from 'react-native';

export const ANIMATION_DURATION = 200;

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((val) => {
        if (mounted) setReduced(val);
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (val) => {
      setReduced(val);
    });
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return reduced;
}

export function triggerLightHaptic(reducedMotion = false): void {
  if (reducedMotion || Platform.OS === 'web') return;
  try {
    Vibration.vibrate(8);
  } catch {
    // Ignore on devices without vibration support
  }
}
