import React, { useEffect, useState } from 'react';
import { signOut, type User } from 'firebase/auth';
import { ArrowLeft, ArrowRight, Check, Loader2, AlertCircle, LogOut } from 'lucide-react';
import { AlcoveLogo } from './AlcoveLogo';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  ALCOVE_DOMAIN,
  auth,
  extractFriendlyFirestoreMessage,
} from '../lib/firebase';
import {
  checkHandleAvailability,
  claimAdminMailbox,
  redeemInviteAndCreateMailbox,
  validateInviteCode,
} from '../lib/alcoveService';
import { HANDLE_REGEX, normalizeHandle } from '../lib/alcoveUtils';
import type { InviteRecord, UserProfile } from '../types/alcove';

interface OnboardingScreenProps {
  firebaseUser: User;
  onComplete: (profile: UserProfile) => void;
}

export function OnboardingScreen({ firebaseUser, onComplete }: OnboardingScreenProps) {
  const authEmail = (firebaseUser.email || '').toLowerCase();
  const isAdminOwner = authEmail === ADMIN_BOOTSTRAP_EMAIL.toLowerCase();

  // Member two-step state
  const [step, setStep] = useState<1 | 2>(isAdminOwner ? 2 : 1);
  const [inviteCode, setInviteCode] = useState('');
  const [verifiedInvite, setVerifiedInvite] = useState<InviteRecord | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  // Profile setup state
  const [displayName, setDisplayName] = useState(
    isAdminOwner ? 'Alcove Admin' : firebaseUser.displayName || ''
  );
  const [handle, setHandle] = useState(isAdminOwner ? 'admin' : '');
  const [handleStatus, setHandleStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [handleMessage, setHandleMessage] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Live debounced handle availability check
  useEffect(() => {
    if (step !== 2) return;
    const raw = handle.trim();
    if (!raw) {
      setHandleStatus('idle');
      setHandleMessage('');
      return;
    }
    const normalized = normalizeHandle(raw);
    if (!HANDLE_REGEX.test(normalized)) {
      setHandleStatus('invalid');
      setHandleMessage('2–32 chars: lowercase letters, numbers, dots, _ or -');
      return;
    }

    let cancelled = false;
    setHandleStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkHandleAvailability(normalized);
        if (cancelled) return;
        if (res.available) {
          setHandleStatus('available');
          setHandleMessage(`${res.normalized}@${ALCOVE_DOMAIN} is available`);
        } else {
          setHandleStatus('taken');
          setHandleMessage(res.reason || 'That handle is already taken.');
        }
      } catch (err) {
        if (cancelled) return;
        setHandleStatus('idle');
        setHandleMessage(extractFriendlyFirestoreMessage(err));
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [handle, step]);

  const handleVerifyInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = inviteCode.trim().toUpperCase();
    if (!code) {
      setCodeError('Enter your invite code.');
      return;
    }
    setCheckingCode(true);
    setCodeError(null);
    try {
      const res = await validateInviteCode(code);
      if (!res.valid || !res.invite) {
        setCodeError(res.reason || 'Invite code could not be verified.');
        return;
      }
      setVerifiedInvite(res.invite);
      if (res.invite.suggestedHandle && !handle) {
        setHandle(normalizeHandle(res.invite.suggestedHandle));
      }
      setStep(2);
    } catch (err) {
      setCodeError(extractFriendlyFirestoreMessage(err));
    } finally {
      setCheckingCode(false);
    }
  };

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const cleanName = displayName.trim();
    const normalized = normalizeHandle(handle);

    if (cleanName.length < 2 || cleanName.length > 60) {
      setSubmitError('Display name must be between 2 and 60 characters.');
      return;
    }
    if (!HANDLE_REGEX.test(normalized)) {
      setSubmitError('Choose a valid handle (2–32 lowercase characters).');
      return;
    }
    if (handleStatus === 'taken') {
      setSubmitError('Please pick a different handle — that one is already taken.');
      return;
    }

    setSubmitting(true);
    try {
      const profile = isAdminOwner
        ? await claimAdminMailbox({
            uid: firebaseUser.uid,
            authEmail,
            handle: normalized,
            displayName: cleanName,
          })
        : await redeemInviteAndCreateMailbox({
            uid: firebaseUser.uid,
            authEmail,
            inviteCode: verifiedInvite?.code || inviteCode.trim().toUpperCase(),
            handle: normalized,
            displayName: cleanName,
          });
      onComplete(profile);
    } catch (err) {
      setSubmitError(extractFriendlyFirestoreMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchAccount = async () => {
    await signOut(auth);
  };

  return (
    <div className="min-h-screen w-full relative overflow-hidden flex items-center justify-center p-6 bg-canvas">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_75%_60%_at_50%_0%,rgba(0,113,227,0.08),transparent_70%)] dark:bg-[radial-gradient(ellipse_75%_55%_at_50%_0%,rgba(10,132,255,0.14),transparent_70%)]"
      />

      <main className="relative z-10 w-full max-w-[440px] rounded-[28px] bg-surface border border-hairline p-8 sm:p-10 animate-sheet-in">
        <div className="flex items-center justify-between mb-6">
          <AlcoveLogo size="md" showWordmark />
          <button
            type="button"
            onClick={handleSwitchAccount}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-secondary hover:text-ink transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>

        <p className="text-[12.5px] text-ink-secondary mb-1 truncate">
          Signed in as <span className="text-ink font-medium">{authEmail}</span>
        </p>

        {isAdminOwner ? (
          <>
            <h1 className="text-[26px] font-bold tracking-headline text-ink leading-tight mt-2">
              Claim Admin Mailbox
            </h1>
            <p className="mt-2 text-[14px] text-ink-secondary leading-relaxed">
              Your owner Google account is verified. Set up the primary administrator mailbox for Alcove.
            </p>
          </>
        ) : step === 1 ? (
          <>
            <div className="flex items-center gap-2 mt-3 mb-2 text-[12px] font-medium text-ink-secondary">
              <span className="text-accent">Step 1 of 2</span>
              <span aria-hidden="true">·</span>
              <span>Invitation</span>
            </div>
            <h1 className="text-[26px] font-bold tracking-headline text-ink leading-tight">
              Enter your invite code
            </h1>
            <p className="mt-2 text-[14px] text-ink-secondary leading-relaxed">
              Alcove is invite-only. Enter the code shared with you to claim an @alcovemail.com address.
            </p>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 mt-3 mb-2 text-[12px] font-medium text-ink-secondary">
              <span className="text-accent">Step 2 of 2</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{verifiedInvite?.code}</span>
            </div>
            <h1 className="text-[26px] font-bold tracking-headline text-ink leading-tight">
              Choose your address
            </h1>
            <p className="mt-2 text-[14px] text-ink-secondary leading-relaxed">
              Pick your display name and the private handle others will use to reach you.
            </p>
          </>
        )}

        {!isAdminOwner && step === 1 ? (
          <form onSubmit={handleVerifyInvite} className="mt-7 space-y-4">
            <div>
              <label
                htmlFor="invite-code"
                className="block text-[13px] font-medium text-ink mb-2"
              >
                Invite code
              </label>
              <input
                id="invite-code"
                type="text"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                placeholder="ALV-XXXX-YYYY"
                value={inviteCode}
                onChange={(e) => {
                  setInviteCode(e.target.value.toUpperCase());
                  setCodeError(null);
                }}
                className="w-full h-12 px-4 rounded-[12px] bg-surface-subtle border border-outline-input text-ink font-mono text-[15px] tracking-wider placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent transition-colors"
              />
              {codeError && (
                <p className="mt-2 flex items-center gap-1.5 text-[13px] text-status-destructive">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{codeError}</span>
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={checkingCode || !inviteCode.trim()}
              className="w-full h-11 rounded-[12px] bg-accent hover:bg-accent-hover text-white text-[14.5px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {checkingCode ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Checking code…
                </>
              ) : (
                <>
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmitProfile} className="mt-7 space-y-4">
            <div>
              <label
                htmlFor="display-name"
                className="block text-[13px] font-medium text-ink mb-1.5"
              >
                Display name
              </label>
              <input
                id="display-name"
                type="text"
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Alex Morgan"
                className="w-full h-11 px-3.5 rounded-[12px] bg-surface-subtle border border-outline-input text-ink text-[15px] placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="mailbox-handle"
                className="block text-[13px] font-medium text-ink mb-1.5"
              >
                Alcove address
              </label>
              <div className="flex items-center h-11 rounded-[12px] bg-surface-subtle border border-outline-input focus-within:border-accent transition-colors overflow-hidden">
                <input
                  id="mailbox-handle"
                  type="text"
                  maxLength={32}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={handle}
                  onChange={(e) => setHandle(normalizeHandle(e.target.value))}
                  placeholder="alex"
                  className="flex-1 min-w-0 h-full px-3.5 bg-transparent text-ink text-[15px] placeholder:text-ink-secondary/60 focus:outline-none"
                />
                <span className="pr-3.5 text-[14px] text-ink-secondary select-none whitespace-nowrap">
                  @{ALCOVE_DOMAIN}
                </span>
              </div>

              {handleStatus !== 'idle' && (
                <div className="mt-2 flex items-center gap-1.5 text-[12.5px]">
                  {handleStatus === 'checking' && (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-ink-secondary" />
                      <span className="text-ink-secondary">Checking availability…</span>
                    </>
                  )}
                  {handleStatus === 'available' && (
                    <>
                      <Check className="w-3.5 h-3.5 text-status-success shrink-0" />
                      <span className="text-status-success">{handleMessage}</span>
                    </>
                  )}
                  {(handleStatus === 'taken' || handleStatus === 'invalid') && (
                    <>
                      <AlertCircle className="w-3.5 h-3.5 text-status-destructive shrink-0" />
                      <span className="text-status-destructive">{handleMessage}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            {submitError && (
              <div className="flex items-start gap-2 rounded-[12px] bg-status-destructive/8 border border-status-destructive/20 px-3.5 py-2.5 text-[13px] text-status-destructive">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="pt-2 flex items-center gap-2.5">
              {!isAdminOwner && (
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  disabled={submitting}
                  className="h-11 px-4 rounded-[12px] bg-surface-muted text-ink text-[14px] font-medium inline-flex items-center gap-1.5 hover:opacity-85 transition-opacity cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
              )}
              <button
                type="submit"
                disabled={submitting || handleStatus === 'taken' || handleStatus === 'invalid'}
                className="flex-1 h-11 rounded-[12px] bg-accent hover:bg-accent-hover text-white text-[14.5px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Creating mailbox…
                  </>
                ) : isAdminOwner ? (
                  'Claim Admin Mailbox'
                ) : (
                  'Create Mailbox'
                )}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
