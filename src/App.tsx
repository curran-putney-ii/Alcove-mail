import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { AlcoveLogo } from './components/AlcoveLogo';
import { AlcoveAppShell } from './components/AlcoveAppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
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

function activeAccountStorageKey(uid: string): string {
  return `alcove-active-account-${uid}`;
}

function AlcoveRoot() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  const [primaryLoaded, setPrimaryLoaded] = useState(false);
  const [primaryProfile, setPrimaryProfile] = useState<UserProfile | null>(null);
  const [linkedProfiles, setLinkedProfiles] = useState<UserProfile[]>([]);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setPrimaryProfile(null);
        setLinkedProfiles([]);
        setPrimaryLoaded(true);
        setProfileError(null);
        setActiveAccountId(null);
      } else {
        setPrimaryLoaded(false);
        setProfileError(null);
        try {
          setActiveAccountId(localStorage.getItem(activeAccountStorageKey(user.uid)));
        } catch {
          setActiveAccountId(null);
        }
      }
    });
    return unsub;
  }, []);

  // Primary account listener (/users/{uid})
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snapshot) => {
        if (snapshot.exists()) {
          setPrimaryProfile(snapshot.data() as UserProfile);
        } else {
          setPrimaryProfile(null);
        }
        setProfileError(null);
        setPrimaryLoaded(true);
      },
      (error) => {
        setProfileError(extractFriendlyFirestoreMessage(error));
        setPrimaryLoaded(true);
      }
    );
    return unsub;
  }, [authReady, firebaseUser]);

  // Linked additional accounts listener (/users where authUid == uid)
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const q = query(collection(db, 'users'), where('authUid', '==', uid), limit(25));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as UserProfile);
        setLinkedProfiles(list);
      },
      () => {
        // Silently ignore if live rules don't allow multi-account list query yet
        setLinkedProfiles([]);
      }
    );
    return unsub;
  }, [authReady, firebaseUser]);

  const accounts = useMemo(() => {
    const map = new Map<string, UserProfile>();
    if (primaryProfile) {
      map.set(primaryProfile.userId, primaryProfile);
    }
    for (const acct of linkedProfiles) {
      map.set(acct.userId, acct);
    }
    return Array.from(map.values()).sort((a, b) => {
      if (firebaseUser && a.userId === firebaseUser.uid) return -1;
      if (firebaseUser && b.userId === firebaseUser.uid) return 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [primaryProfile, linkedProfiles, firebaseUser]);

  const activeProfile = useMemo(() => {
    if (accounts.length === 0) return null;
    if (activeAccountId) {
      const matched = accounts.find((a) => a.userId === activeAccountId);
      if (matched) return matched;
    }
    return accounts[0];
  }, [accounts, activeAccountId]);

  const handleSwitchAccount = useCallback(
    (accountId: string) => {
      setActiveAccountId(accountId);
      if (firebaseUser) {
        try {
          localStorage.setItem(activeAccountStorageKey(firebaseUser.uid), accountId);
        } catch {
          // ignore storage errors
        }
      }
    },
    [firebaseUser]
  );

  const handleAccountCreated = useCallback(
    (created: UserProfile) => {
      setLinkedProfiles((prev) => {
        const next = prev.filter((a) => a.userId !== created.userId);
        return [...next, created];
      });
      handleSwitchAccount(created.userId);
    },
    [handleSwitchAccount]
  );

  if (!authReady || (firebaseUser && !primaryLoaded)) {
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

  if (!activeProfile) {
    return (
      <OnboardingScreen
        firebaseUser={firebaseUser}
        onComplete={(created) => {
          setPrimaryProfile(created);
          handleSwitchAccount(created.userId);
        }}
      />
    );
  }

  if (!activeProfile.active) {
    return (
      <SuspendedScreen
        profile={activeProfile}
        accounts={accounts}
        onSwitchAccount={handleSwitchAccount}
      />
    );
  }

  return (
    <AlcoveAppShell
      profile={activeProfile}
      accounts={accounts}
      authUid={firebaseUser.uid}
      authEmail={firebaseUser.email || activeProfile.authEmail}
      onSwitchAccount={handleSwitchAccount}
      onAccountCreated={handleAccountCreated}
    />
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <AlcoveRoot />
        <OfflineIndicator />
      </ErrorBoundary>
    </ThemeProvider>
  );
}
