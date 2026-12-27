import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, testConnection } from './db/firebase';
import { useAppStore } from './store/useAppStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { UndoToast } from './components/UndoToast';
import { TodayScreen } from './features/today/TodayScreen';
import { CoursesScreen } from './features/courses/CoursesScreen';
import { CourseDetailScreen } from './features/courses/CourseDetailScreen';
import { ProgressScreen } from './features/progress/ProgressScreen';
import { ProfileScreen } from './features/profile/ProfileScreen';
import { HabitSheet } from './features/habits/HabitSheet';
import { OnboardingModal } from './features/onboarding/OnboardingModal';
import { PlanCourseModal } from './features/courses/PlanCourseModal';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 60_000 },
  },
});

function CadenceApp() {
  const activeTab = useAppStore((s) => s.activeTab);
  const selectedCourseId = useAppStore((s) => s.selectedCourseId);
  const syncRouteFromLocation = useAppStore((s) => s.syncRouteFromLocation);
  const theme = useAppStore((s) => s.settings.theme);
  const textScale = useAppStore((s) => s.settings.textScale);
  const setAuthReady = useAppStore((s) => s.setAuthReady);
  const handleUserSignedIn = useAppStore((s) => s.handleUserSignedIn);
  const handleUserSignedOut = useAppStore((s) => s.handleUserSignedOut);
  const setOnline = useAppStore((s) => s.setOnline);

  // Browser & phone back/forward navigation support
  useEffect(() => {
    const onPopState = () => syncRouteFromLocation();
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [syncRouteFromLocation]);

  // Check Firestore reachability on startup
  useEffect(() => {
    void testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setAuthReady(true);
      if (firebaseUser) {
        void handleUserSignedIn({
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName,
          email: firebaseUser.email,
          photoURL: firebaseUser.photoURL,
        });
      } else {
        handleUserSignedOut();
      }
    });
    return unsubscribe;
  }, [setAuthReady, handleUserSignedIn, handleUserSignedOut]);

  // Network status listener for outbox retry
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [setOnline]);

  // Dual theme wiring on <html>
  useEffect(() => {
    const apply = () => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldDark = theme === 'dark' || (theme === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', shouldDark);
      document.documentElement.style.colorScheme = shouldDark ? 'dark' : 'light';
    };
    apply();
    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
    return undefined;
  }, [theme]);

  // Scalable text preference
  useEffect(() => {
    document.documentElement.setAttribute('data-text-scale', textScale);
  }, [textScale]);

  return (
    <AppShell>
      {activeTab === 'today' && <TodayScreen />}
      {activeTab === 'courses' &&
        (selectedCourseId ? (
          <CourseDetailScreen courseId={selectedCourseId} />
        ) : (
          <CoursesScreen />
        ))}
      {activeTab === 'progress' && <ProgressScreen />}
      {activeTab === 'profile' && <ProfileScreen />}

      <HabitSheet />
      <OnboardingModal />
      <PlanCourseModal />
      <UndoToast />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <CadenceApp />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
