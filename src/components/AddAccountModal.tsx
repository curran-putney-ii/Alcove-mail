import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Loader2, X } from 'lucide-react';
import {
  checkHandleAvailability,
  createLinkedAccountWithInvite,
  validateInviteCode,
} from '../lib/alcoveService';
import { HANDLE_REGEX, normalizeHandle } from '../lib/alcoveUtils';
import { ALCOVE_DOMAIN, extractFriendlyFirestoreMessage } from '../lib/firebase';
import type { InviteRecord, UserProfile } from '../types/alcove';

interface AddAccountModalProps {
  authUid: string;
  authEmail: string;
  onClose: () => void;
  onCreated: (profile: UserProfile) => void;
}

export function AddAccountModal({
  authUid,
  authEmail,
  onClose,
  onCreated,
}: AddAccountModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [inviteCode, setInviteCode] = useState('');
  const [verifiedInvite, setVerifiedInvite] = useState<InviteRecord | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [handleStatus, setHandleStatus] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  >('idle');
  const [handleMessage, setHandleMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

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
      setCodeError('Enter a new invite code to link another mailbox.');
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

  const handleCreateAccount = async (e: React.FormEvent) => {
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
      const profile = await createLinkedAccountWithInvite({
        authUid,
        authEmail,
        inviteCode: verifiedInvite?.code || inviteCode.trim().toUpperCase(),
        handle: normalized,
        displayName: cleanName,
      });
      onCreated(profile);
    } catch (err) {
      setSubmitError(extractFriendlyFirestoreMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add linked Alcove account"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] rounded-[26px] bg-surface border border-hairline p-6 sm:p-7 animate-sheet-in"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2 text-[12px] font-medium text-ink-secondary mb-1">
              <span className="text-accent">Step {step} of 2</span>
              <span aria-hidden="true">·</span>
              <span>{step === 1 ? 'New Invite Code' : verifiedInvite?.code}</span>
            </div>
            <h2 className="text-[22px] font-bold tracking-headline text-ink leading-tight">
              {step === 1 ? 'Link a new mailbox' : 'Choose your address'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-[10px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-[13.5px] text-ink-secondary leading-relaxed">
          {step === 1
            ? `Every additional @${ALCOVE_DOMAIN} mailbox linked to ${authEmail} requires a new, valid invite code.`
            : 'Pick the display name and address for your new linked mailbox.'}
        </p>

        {step === 1 ? (
          <form onSubmit={handleVerifyInvite} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="linked-invite-code"
                className="block text-[13px] font-medium text-ink mb-1.5"
              >
                Invite code
              </label>
              <input
                id="linked-invite-code"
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
                <p className="mt-2 flex items-start gap-1.5 text-[13px] text-status-destructive">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{codeError}</span>
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 rounded-[12px] bg-surface-muted text-ink text-[14px] font-medium hover:opacity-85 transition-opacity cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={checkingCode || !inviteCode.trim()}
                className="h-10 px-5 rounded-[12px] bg-accent hover:bg-accent-hover text-white text-[14px] font-medium inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                {checkingCode ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Checking…
                  </>
                ) : (
                  <>
                    Continue
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCreateAccount} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="linked-display-name"
                className="block text-[13px] font-medium text-ink mb-1.5"
              >
                Display name
              </label>
              <input
                id="linked-display-name"
                type="text"
                autoFocus
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Work, Projects, Personal…"
                className="w-full h-11 px-3.5 rounded-[12px] bg-surface-subtle border border-outline-input text-ink text-[14.5px] placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label
                htmlFor="linked-handle"
                className="block text-[13px] font-medium text-ink mb-1.5"
              >
                Alcove address
              </label>
              <div className="flex items-center h-11 rounded-[12px] bg-surface-subtle border border-outline-input focus-within:border-accent overflow-hidden">
                <input
                  id="linked-handle"
                  type="text"
                  maxLength={32}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={handle}
                  onChange={(e) => setHandle(normalizeHandle(e.target.value))}
                  placeholder="handle"
                  className="flex-1 min-w-0 h-full px-3.5 bg-transparent text-ink text-[14.5px] placeholder:text-ink-secondary/60 focus:outline-none"
                />
                <span className="pr-3.5 text-[13.5px] text-ink-secondary select-none whitespace-nowrap">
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
              <button
                type="button"
                onClick={() => setStep(1)}
                disabled={submitting}
                className="h-10 px-4 rounded-[12px] bg-surface-muted text-ink text-[14px] font-medium inline-flex items-center gap-1.5 hover:opacity-85 transition-opacity cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="submit"
                disabled={submitting || handleStatus === 'taken' || handleStatus === 'invalid'}
                className="flex-1 h-10 rounded-[12px] bg-accent hover:bg-accent-hover text-white text-[14px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Creating…
                  </>
                ) : (
                  'Create Linked Mailbox'
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
