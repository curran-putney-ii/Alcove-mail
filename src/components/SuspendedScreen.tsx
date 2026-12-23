import { signOut } from 'firebase/auth';
import { ChevronRight, LogOut, ShieldAlert } from 'lucide-react';
import { AlcoveLogo } from './AlcoveLogo';
import { AvatarCircle } from './AvatarCircle';
import { auth } from '../lib/firebase';
import type { UserProfile } from '../types/alcove';

interface SuspendedScreenProps {
  profile: UserProfile;
  accounts: UserProfile[];
  onSwitchAccount: (accountId: string) => void;
}

export function SuspendedScreen({
  profile,
  accounts,
  onSwitchAccount,
}: SuspendedScreenProps) {
  const otherAccounts = accounts.filter((a) => a.userId !== profile.userId);

  const isDeleted = Boolean(profile.deleted);

  return (
    <div className="min-h-screen w-full bg-canvas flex items-center justify-center p-6">
      <main className="w-full max-w-[420px] rounded-[28px] bg-surface border border-hairline p-8 sm:p-10 text-center animate-sheet-in">
        <div className="flex justify-center mb-6">
          <AlcoveLogo size="md" />
        </div>
        <div className="w-12 h-12 rounded-full bg-status-destructive/10 text-status-destructive flex items-center justify-center mx-auto mb-4">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-[24px] font-bold tracking-headline text-ink">
          {isDeleted ? 'Account deleted' : 'Mailbox suspended'}
        </h1>
        <p className="mt-2.5 text-[14px] text-ink-secondary leading-relaxed">
          {isDeleted ? (
            <>
              <span className="text-ink font-medium">{profile.email}</span> has been deleted and can no longer send or receive emails. Existing messages are preserved for administrators.
            </>
          ) : (
            <>
              Access to <span className="text-ink font-medium">{profile.email}</span> has been temporarily paused by an administrator.
            </>
          )}
        </p>

        {!isDeleted && profile.suspensionReason && (
          <div className="mt-5 rounded-[14px] bg-surface-subtle border border-hairline px-4 py-3 text-left">
            <div className="text-[11.5px] font-medium text-ink-secondary mb-1">
              Reason
            </div>
            <p className="text-[13.5px] text-ink leading-relaxed whitespace-pre-wrap break-words">
              {profile.suspensionReason}
            </p>
          </div>
        )}

        {otherAccounts.length > 0 && (
          <div className="mt-6 text-left">
            <div className="text-[12px] font-medium text-ink-secondary px-1 mb-2">
              Switch to another linked mailbox
            </div>
            <div className="rounded-[16px] bg-surface-subtle border border-hairline overflow-hidden divide-y divide-hairline">
              {otherAccounts.map((acct) => (
                <button
                  key={acct.userId}
                  type="button"
                  onClick={() => onSwitchAccount(acct.userId)}
                  className="w-full px-3.5 py-3 flex items-center gap-3 text-left hover:bg-surface-muted/70 transition-colors cursor-pointer"
                >
                  <AvatarCircle
                    name={acct.displayName}
                    email={acct.email}
                    colorIndex={acct.avatarColorIndex}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[14px] font-medium text-ink truncate">
                        {acct.displayName}
                      </span>
                      {acct.deleted ? (
                        <span className="text-[11px] font-medium text-status-destructive shrink-0">
                          Deleted
                        </span>
                      ) : !acct.active ? (
                        <span className="text-[11px] font-medium text-status-destructive shrink-0">
                          Suspended
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[12.5px] text-ink-secondary truncate">
                      {acct.email}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-ink-secondary shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => signOut(auth)}
          className="mt-6 w-full h-11 rounded-[12px] bg-surface-muted text-ink text-[14.5px] font-medium inline-flex items-center justify-center gap-2 hover:opacity-85 transition-opacity cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </main>
    </div>
  );
}
