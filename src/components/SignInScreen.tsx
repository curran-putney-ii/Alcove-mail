import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { AlertCircle, Loader2 } from 'lucide-react';
import { AlcoveLogo } from './AlcoveLogo';
import { auth, googleProvider } from '../lib/firebase';

export function SignInScreen() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError(null);
      } else if (code === 'auth/popup-blocked') {
        setError('Your browser blocked the sign-in window. Please allow popups and try again.');
      } else {
        setError('Unable to sign in with Google right now. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-full relative overflow-hidden flex items-center justify-center p-6 bg-canvas">
      {/* Soft architectural background gradient */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_75%_60%_at_50%_0%,rgba(0,113,227,0.08),transparent_70%),radial-gradient(ellipse_60%_50%_at_100%_100%,rgba(29,29,31,0.05),transparent_65%)] dark:bg-[radial-gradient(ellipse_75%_55%_at_50%_0%,rgba(10,132,255,0.14),transparent_70%),radial-gradient(ellipse_55%_45%_at_100%_100%,rgba(255,255,255,0.04),transparent_65%)]"
      />

      <main className="relative z-10 w-full max-w-[420px] rounded-[28px] bg-surface border border-hairline px-8 py-11 sm:px-10 sm:py-12 text-center animate-sheet-in">
        <div className="flex justify-center mb-6">
          <AlcoveLogo size="lg" />
        </div>

        <h1 className="text-[32px] font-bold tracking-display text-ink leading-tight">
          Alcove
        </h1>
        <p className="mt-2.5 text-[15px] text-ink-secondary leading-relaxed max-w-[290px] mx-auto">
          Private, invite-only mail at <span className="text-ink font-medium">@alcovemail.com</span>
        </p>

        {error && (
          <div className="mt-6 flex items-start gap-2.5 rounded-[14px] bg-status-destructive/8 border border-status-destructive/20 px-3.5 py-3 text-left text-[13px] text-status-destructive">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={busy}
          className="mt-8 w-full h-12 rounded-[12px] bg-surface hover:bg-surface-subtle border border-outline-input text-ink text-[15px] font-medium inline-flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="w-4 h-4 animate-spin text-ink-secondary" />
          ) : (
            <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
          )}
          <span>{busy ? 'Signing in…' : 'Continue with Google'}</span>
        </button>

        <p className="mt-7 text-[12.5px] text-ink-secondary leading-relaxed">
          Membership is by invitation only. New accounts require a valid invite code after signing in.
        </p>
      </main>
    </div>
  );
}
