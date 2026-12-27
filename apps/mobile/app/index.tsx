import { Redirect } from 'expo-router';
import { useAppStore } from '../src/store/useAppStore';

export default function Index() {
  const { authenticated, profile } = useAppStore();
  if (!authenticated || !profile?.onboardingCompleted) {
    return <Redirect href="/onboarding" />;
  }
  return <Redirect href="/(tabs)/today" />;
}
