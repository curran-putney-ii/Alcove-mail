import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { AlcoveLogo } from './components/AlcoveLogo';
import { AlcoveAppShell } from './components/AlcoveAppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingScreen } from './components/OnboardingScreen';
import { SignInScreen } from './components/SignInScreen';
import { SuspendedScreen } from './components/SuspendedScreen';
import { ThemeProvider } from './context/ThemeContext';
import {
  auth,
  db,
  extractFriendlyFirestoreMessage,
  testConnection,
} from './lib/firebase';
import type { UserProfile } from './types/alcove';

function AlcoveRoot() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setProfileReady(true);
        setProfileError(null);
      } else {
        setProfileReady(false);
        setProfileError(null);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snapshot) => {
        if (snapshot.exists()) {
          setProfile(snapshot.data() as UserProfile);
        } else {
          setProfile(null);
        }
        setProfileError(null);
        setProfileReady(true);
      },
      (error) => {
        setProfileError(extractFriendlyFirestoreMessage(error));
        setProfileReady(true);
      }
    );
    return unsub;
  }, [authReady, firebaseUser]);

  if (!authReady || (firebaseUser && !profileReady)) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-4">
        <AlcoveLogo size="lg" />
        <div className="w-5 h-5 rounded-full border-2 border-hairline border-t-accent animate-spin" />
      </div>
    );
  }

  if (!firebaseUser) {
    return <SignInScreen />;
  }

  if (profileError) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-[24px] bg-surface border border-hairline p-8 text-center">
          <div className="flex justify-center mb-5">
            <AlcoveLogo size="md" />
          </div>
          <h1 className="text-[20px] font-semibold tracking-title text-ink">
            Unable to load mailbox
          </h1>
          <p className="mt-2 text-[14px] text-ink-secondary leading-relaxed">{profileError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 h-10 px-5 rounded-[12px] bg-accent hover:bg-accent-hover text-white text-[14px] font-medium cursor-pointer"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <OnboardingScreen
        firebaseUser={firebaseUser}
        onComplete={(created) => setProfile(created)}
      />
    );
  }

  if (!profile.active) {
    return <SuspendedScreen profile={profile} />;
  }

  return <AlcoveAppShell profile={profile} />;
}

export default function App() {
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <AlcoveRoot />
      </ErrorBoundary>
    </ThemeProvider>
  );
}
