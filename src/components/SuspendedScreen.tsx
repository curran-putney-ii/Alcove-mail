import { signOut } from 'firebase/auth';
import { ShieldAlert, LogOut } from 'lucide-react';
import { AlcoveLogo } from './AlcoveLogo';
import { auth } from '../lib/firebase';
import type { UserProfile } from '../types/alcove';

export function SuspendedScreen({ profile }: { profile: UserProfile }) {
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
          Mailbox suspended
        </h1>
        <p className="mt-2.5 text-[14px] text-ink-secondary leading-relaxed">
          Access to <span className="text-ink font-medium">{profile.email}</span> has been temporarily paused by an administrator.
        </p>
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="mt-7 w-full h-11 rounded-[12px] bg-surface-muted text-ink text-[14.5px] font-medium inline-flex items-center justify-center gap-2 hover:opacity-85 transition-opacity cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </main>
    </div>
  );
}
