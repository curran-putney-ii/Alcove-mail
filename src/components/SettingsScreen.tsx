import React, { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { Check, Cloud, Loader2, LogOut, Monitor, Moon, Plus, Sun } from 'lucide-react';
import { AvatarCircle } from './AvatarCircle';
import { BlockedSendersCard } from './BlockedSendersCard';
import { MailPreferencesSections } from './MailPreferencesSections';
import { PWAInstallButton } from './PWAInstallButton';
import { useTheme } from '../context/ThemeContext';
import { updateMemberDisplayName } from '../lib/alcoveService';
import { auth, extractFriendlyFirestoreMessage } from '../lib/firebase';
import type {
  BlockedSender,
  EmailTemplate,
  MailboxPreferences,
  ThemePreference,
  UserProfile,
} from '../types/alcove';

interface SettingsScreenProps {
  profile: UserProfile;
  accounts: UserProfile[];
  preferences: MailboxPreferences;
  templates: EmailTemplate[];
  blockedSenders: BlockedSender[];
  onSwitchAccount: (accountId: string) => void;
  onOpenAddAccount: () => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

export function SettingsScreen({
  profile,
  accounts,
  preferences,
  templates,
  blockedSenders,
  onSwitchAccount,
  onOpenAddAccount,
  onNotify,
}: SettingsScreenProps) {
  const { preference, setPreference } = useTheme();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDisplayName(profile.displayName);
  }, [profile.displayName]);

  const isDirty = displayName.trim() !== profile.displayName && displayName.trim().length >= 2;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty) return;
    setSaving(true);
    try {
      await updateMemberDisplayName(profile, displayName);
      onNotify('Display name updated', 'success');
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const themeOptions: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'system', label: 'System', icon: Monitor },
  ];

  return (
    <section className="h-full overflow-y-auto alcove-scroll bg-canvas px-5 py-6 min-[840px]:px-10 min-[840px]:py-9 pb-24 min-[840px]:pb-10">
      <div className="max-w-xl mx-auto space-y-6">
        <h1 className="text-[30px] font-bold tracking-headline text-ink leading-tight">
          Settings
        </h1>

        {/* Profile Card */}
        <div>
          <h2 className="text-[12.5px] font-medium text-ink-secondary px-1 mb-2">
            Profile
          </h2>
          <div className="rounded-[20px] bg-surface border border-hairline overflow-hidden divide-y divide-hairline">
            <div className="p-5 flex items-center gap-4">
              <AvatarCircle
                name={profile.displayName}
                email={profile.email}
                colorIndex={profile.avatarColorIndex}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[17px] font-semibold tracking-title text-ink truncate">
                  {profile.displayName}
                </div>
                <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-status-success/12 text-status-success text-[12px] font-medium">
                  <Cloud className="w-3 h-3" />
                  Cloud Synced
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveName} className="px-5 py-4 flex items-center gap-3">
              <label
                htmlFor="settings-display-name"
                className="w-28 shrink-0 text-[14px] text-ink-secondary"
              >
                Display name
              </label>
              <input
                id="settings-display-name"
                type="text"
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="flex-1 min-w-0 h-9 px-3 rounded-[10px] bg-surface-subtle border border-hairline text-[14px] text-ink focus:outline-none focus:border-accent"
              />
              {isDirty && (
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-3.5 rounded-[10px] bg-accent hover:bg-accent-hover text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  Save
                </button>
              )}
            </form>

            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <span className="text-[14px] text-ink-secondary shrink-0">Alcove address</span>
              <span className="text-[14px] font-medium text-ink truncate">{profile.email}</span>
            </div>

            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <span className="text-[14px] text-ink-secondary shrink-0">Google account</span>
              <span className="text-[14px] text-ink truncate">{profile.authEmail}</span>
            </div>
          </div>
        </div>

        {/* Linked Mailboxes Card */}
        <div>
          <h2 className="text-[12.5px] font-medium text-ink-secondary px-1 mb-2">
            Linked Mailboxes
          </h2>
          <div className="rounded-[20px] bg-surface border border-hairline overflow-hidden divide-y divide-hairline">
            {accounts.map((acct) => {
              const isActive = acct.userId === profile.userId;
              return (
                <button
                  key={acct.userId}
                  type="button"
                  onClick={() => onSwitchAccount(acct.userId)}
                  className="w-full px-5 py-3.5 flex items-center gap-3 text-left hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <AvatarCircle
                    name={acct.displayName}
                    email={acct.email}
                    colorIndex={acct.avatarColorIndex}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-medium text-ink truncate">
                      {acct.displayName}
                    </div>
                    <div className="text-[12.5px] text-ink-secondary truncate">
                      {acct.email}
                    </div>
                  </div>
                  {isActive && <Check className="w-4 h-4 text-accent shrink-0" />}
                </button>
              );
            })}

            <button
              type="button"
              onClick={onOpenAddAccount}
              className="w-full px-5 py-3.5 flex items-center gap-3 text-left text-[14.5px] font-medium text-accent hover:bg-accent-soft/50 transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 rounded-full bg-accent-soft flex items-center justify-center shrink-0">
                <Plus className="w-4 h-4" />
              </div>
              <span>Add account with invite code</span>
            </button>
          </div>
        </div>

        <MailPreferencesSections
          mailboxId={profile.userId}
          preferences={preferences}
          templates={templates}
          onNotify={onNotify}
        />

        <BlockedSendersCard
          mailboxId={profile.userId}
          currentEmail={profile.email}
          blockedSenders={blockedSenders}
          onNotify={onNotify}
        />

        {/* Appearance Card */}
        <div>
          <h2 className="text-[12.5px] font-medium text-ink-secondary px-1 mb-2">
            Appearance
          </h2>
          <div className="rounded-[20px] bg-surface border border-hairline p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-[14.5px] font-medium text-ink px-1">Theme</span>
            <div className="grid grid-cols-3 p-1 rounded-[12px] bg-surface-muted gap-1">
              {themeOptions.map((opt) => {
                const Icon = opt.icon;
                const active = preference === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPreference(opt.value)}
                    className={`h-8.5 px-3 rounded-[9px] text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)] dark:shadow-none'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <PWAInstallButton variant="settings" />

        {/* Sign Out */}
        <div className="rounded-[20px] bg-surface border border-hairline overflow-hidden">
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full px-5 py-3.5 flex items-center justify-center gap-2 text-[15px] font-medium text-status-destructive hover:bg-status-destructive/6 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>
    </section>
  );
}
