import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  Copy,
  Eye,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { AdminMailboxViewerModal } from './AdminMailboxViewerModal';
import { AvatarCircle } from './AvatarCircle';
import { ConfirmDialog } from './ConfirmDialog';
import {
  createInviteCode,
  deleteInviteCode,
  setInviteRevoked,
  toggleMemberActiveStatus,
} from '../lib/alcoveService';
import {
  formatShortDate,
  generateInviteCode,
  getInviteStatus,
  normalizeHandle,
} from '../lib/alcoveUtils';
import { extractFriendlyFirestoreMessage } from '../lib/firebase';
import type { InviteRecord, InviteStatus, UserProfile } from '../types/alcove';

interface AdminConsoleScreenProps {
  currentAdmin: UserProfile;
  members: UserProfile[];
  invites: InviteRecord[];
  onMessageMember: (email: string) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

const STATUS_STYLES: Record<InviteStatus, string> = {
  Active: 'bg-status-success/12 text-status-success',
  Used: 'bg-surface-muted text-ink-secondary',
  Revoked: 'bg-status-destructive/12 text-status-destructive',
  Expired: 'bg-status-warning/12 text-status-warning',
};

export function AdminConsoleScreen({
  currentAdmin,
  members,
  invites,
  onMessageMember,
  onNotify,
}: AdminConsoleScreenProps) {
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [busyInviteCode, setBusyInviteCode] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InviteRecord | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<UserProfile | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [viewingMember, setViewingMember] = useState<UserProfile | null>(null);

  // New invite form state
  const [code, setCode] = useState(() => generateInviteCode());
  const [note, setNote] = useState('');
  const [suggestedHandle, setSuggestedHandle] = useState('');
  const [unlimited, setUnlimited] = useState(false);
  const [maxUses, setMaxUses] = useState('1');
  const [expirationDays, setExpirationDays] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const activeInvites = invites.filter((inv) => getInviteStatus(inv) === 'Active').length;
    const totalRedemptions = invites.reduce((sum, inv) => sum + (inv.usedCount || 0), 0);
    return {
      members: members.length,
      activeInvites,
      totalRedemptions,
    };
  }, [members, invites]);

  const handleCopy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCode(value);
      onNotify(`Copied ${value}`, 'success');
      window.setTimeout(() => setCopiedCode((prev) => (prev === value ? null : prev)), 1800);
    } catch {
      onNotify('Could not copy to clipboard', 'error');
    }
  };

  const openNewInviteModal = () => {
    setCode(generateInviteCode());
    setNote('');
    setSuggestedHandle('');
    setUnlimited(false);
    setMaxUses('1');
    setExpirationDays('');
    setCreateError(null);
    setNewModalOpen(true);
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const parsedMax = unlimited ? -1 : parseInt(maxUses, 10);
    if (!unlimited && (Number.isNaN(parsedMax) || parsedMax < 1 || parsedMax > 500)) {
      setCreateError('Max uses must be between 1 and 500, or switch to Unlimited.');
      return;
    }
    const parsedExpiry = expirationDays.trim() ? parseInt(expirationDays, 10) : null;
    if (parsedExpiry !== null && (Number.isNaN(parsedExpiry) || parsedExpiry < 1)) {
      setCreateError('Expiration days must be a positive number.');
      return;
    }

    setCreating(true);
    try {
      await createInviteCode({
        code,
        note,
        suggestedHandle,
        maxUses: parsedMax,
        expirationDays: parsedExpiry,
        admin: currentAdmin,
      });
      setNewModalOpen(false);
      onNotify(`Created invite ${code.trim().toUpperCase()}`, 'success');
    } catch (err) {
      setCreateError(extractFriendlyFirestoreMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleRevoke = async (inv: InviteRecord) => {
    setBusyInviteCode(inv.code);
    try {
      await setInviteRevoked(inv.code, !inv.revoked);
      onNotify(inv.revoked ? `Restored ${inv.code}` : `Revoked ${inv.code}`, 'success');
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setBusyInviteCode(null);
    }
  };

  const handleConfirmDeleteInvite = async () => {
    if (!deleteTarget) return;
    setBusyInviteCode(deleteTarget.code);
    try {
      await deleteInviteCode(deleteTarget.code);
      onNotify(`Deleted ${deleteTarget.code}`, 'success');
      setDeleteTarget(null);
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setBusyInviteCode(null);
    }
  };

  const handleToggleMemberActive = async (member: UserProfile) => {
    if (member.userId === currentAdmin.userId) return;
    if (member.active) {
      setSuspendReason('');
      setSuspendTarget(member);
      return;
    }
    setBusyMemberId(member.userId);
    try {
      await toggleMemberActiveStatus(member, true);
      onNotify(`Reactivated ${member.displayName}`, 'success');
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleConfirmSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendTarget) return;
    setBusyMemberId(suspendTarget.userId);
    try {
      await toggleMemberActiveStatus(suspendTarget, false, suspendReason);
      onNotify(`Suspended ${suspendTarget.displayName}`, 'success');
      setSuspendTarget(null);
      setSuspendReason('');
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setBusyMemberId(null);
    }
  };

  return (
    <section className="h-full overflow-y-auto alcove-scroll bg-canvas px-5 py-6 min-[840px]:px-10 min-[840px]:py-9 pb-24 min-[840px]:pb-10">
      <div className="max-w-4xl mx-auto space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[30px] font-bold tracking-headline text-ink leading-tight">
              Admin
            </h1>
            <p className="mt-1 text-[14px] text-ink-secondary">
              Manage invitations and directory members across Alcove.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewInviteModal}
            className="h-10 px-4 rounded-[12px] bg-accent hover:bg-accent-hover text-white text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New Invite
          </button>
        </header>

        {/* KPI summary strip */}
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <div className="rounded-[20px] bg-surface border border-hairline p-4 sm:p-5">
            <div className="text-[12.5px] font-medium text-ink-secondary">Members</div>
            <div className="mt-1.5 text-[28px] sm:text-[32px] font-bold tracking-display text-ink tabular-nums leading-none">
              {stats.members}
            </div>
          </div>
          <div className="rounded-[20px] bg-surface border border-hairline p-4 sm:p-5">
            <div className="text-[12.5px] font-medium text-ink-secondary">Active Invites</div>
            <div className="mt-1.5 text-[28px] sm:text-[32px] font-bold tracking-display text-ink tabular-nums leading-none">
              {stats.activeInvites}
            </div>
          </div>
          <div className="rounded-[20px] bg-surface border border-hairline p-4 sm:p-5">
            <div className="text-[12.5px] font-medium text-ink-secondary">Redemptions</div>
            <div className="mt-1.5 text-[28px] sm:text-[32px] font-bold tracking-display text-ink tabular-nums leading-none">
              {stats.totalRedemptions}
            </div>
          </div>
        </div>

        {/* Invite Codes section */}
        <div>
          <h2 className="text-[18px] font-semibold tracking-title text-ink mb-3">
            Invite Codes
          </h2>

          {invites.length === 0 ? (
            <div className="rounded-[20px] bg-surface border border-hairline p-8 text-center">
              <p className="text-[14.5px] text-ink-secondary">
                No invite codes yet. Create one to invite a new member to @alcovemail.com.
              </p>
            </div>
          ) : (
            <div className="rounded-[20px] bg-surface border border-hairline divide-y divide-hairline overflow-hidden">
              {invites.map((inv) => {
                const status = getInviteStatus(inv);
                const isBusy = busyInviteCode === inv.code;
                const usageLabel =
                  inv.maxUses === -1
                    ? `${inv.usedCount} used · Unlimited`
                    : `${inv.usedCount} / ${inv.maxUses} used`;

                return (
                  <div
                    key={inv.code}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[14.5px] font-semibold text-ink tracking-wide">
                          {inv.code}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-medium whitespace-nowrap ${STATUS_STYLES[status]}`}
                        >
                          {status}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12.5px] text-ink-secondary tabular-nums">
                        <span>{usageLabel}</span>
                        {inv.note && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-ink/80">{inv.note}</span>
                          </>
                        )}
                        {inv.suggestedHandle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>@{inv.suggestedHandle}</span>
                          </>
                        )}
                        {inv.expiresAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Exp {formatShortDate(inv.expiresAt)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(inv.code)}
                        className="h-8.5 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap"
                      >
                        {copiedCode === inv.code ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-status-success" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleRevoke(inv)}
                        title={inv.revoked ? 'Restore invite' : 'Revoke invite'}
                        className="h-8.5 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        {inv.revoked ? 'Restore' : 'Revoke'}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(inv)}
                        aria-label={`Delete invite ${inv.code}`}
                        className="w-8.5 h-8.5 rounded-[10px] flex items-center justify-center text-ink-secondary hover:text-status-destructive hover:bg-status-destructive/10 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Members Directory section */}
        <div>
          <h2 className="text-[18px] font-semibold tracking-title text-ink mb-3">
            Members Directory
          </h2>

          <div className="rounded-[20px] bg-surface border border-hairline divide-y divide-hairline overflow-hidden">
            {members.map((member) => {
              const isSelf = member.userId === currentAdmin.userId;
              const isBusy = busyMemberId === member.userId;

              return (
                <div
                  key={member.userId}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <AvatarCircle
                      name={member.displayName}
                      email={member.email}
                      colorIndex={member.avatarColorIndex}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[15px] font-semibold text-ink truncate">
                          {member.displayName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${
                            member.role === 'ADMIN'
                              ? 'bg-accent-soft text-accent'
                              : 'bg-surface-muted text-ink-secondary'
                          }`}
                        >
                          {member.role === 'ADMIN' ? 'Admin' : 'Member'}
                        </span>
                        {member.authUid && member.authUid !== member.userId && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-muted text-ink-secondary whitespace-nowrap">
                            Linked
                          </span>
                        )}
                        {!member.active && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-status-destructive/12 text-status-destructive whitespace-nowrap">
                            Suspended
                          </span>
                        )}
                      </div>
                      <p className="text-[13px] text-ink-secondary truncate">{member.email}</p>
                      {!member.active && member.suspensionReason && (
                        <p className="mt-1 text-[12.5px] text-status-destructive/90 leading-snug">
                          Reason: {member.suspensionReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => setViewingMember(member)}
                      className="h-8.5 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Mail
                    </button>

                    <button
                      type="button"
                      onClick={() => onMessageMember(member.email)}
                      className="h-8.5 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Message
                    </button>

                    <div
                      className={`inline-flex items-center gap-2 select-none ${
                        isSelf ? 'opacity-50 cursor-not-allowed' : ''
                      }`}
                      title={
                        isSelf
                          ? 'You cannot suspend your own admin account'
                          : member.active
                          ? 'Active — click to suspend'
                          : 'Suspended — click to reactivate'
                      }
                    >
                      <button
                        type="button"
                        role="switch"
                        aria-checked={member.active}
                        aria-label={`Toggle active status for ${member.displayName}`}
                        disabled={isSelf || isBusy}
                        onClick={() => handleToggleMemberActive(member)}
                        className={`relative w-11 h-6.5 rounded-full transition-colors cursor-pointer disabled:cursor-not-allowed ${
                          member.active ? 'bg-status-success' : 'bg-outline-input'
                        }`}
                      >
                        <span
                          className={`block w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform absolute top-[3px] ${
                            member.active ? 'translate-x-[21px]' : 'translate-x-[3px]'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* New Invite Modal */}
      {newModalOpen && (
        <div
          className="fixed inset-0 z-[75] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setNewModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="New Invite Code"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] rounded-[24px] bg-surface border border-hairline p-6 animate-sheet-in"
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-[20px] font-semibold tracking-title text-ink">
                New Invite
              </h2>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-[10px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateInvite} className="space-y-4">
              <div>
                <label className="block text-[13px] font-medium text-ink mb-1.5">
                  Invite code
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    className="flex-1 h-11 px-3.5 rounded-[12px] bg-surface-subtle border border-outline-input font-mono text-[14.5px] tracking-wider text-ink focus:outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={() => setCode(generateInviteCode())}
                    aria-label="Generate new code"
                    title="Generate new code"
                    className="w-11 h-11 rounded-[12px] bg-surface-muted hover:opacity-85 flex items-center justify-center text-ink shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-medium text-ink mb-1.5">
                  Note <span className="text-ink-secondary font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="For Jordan"
                  className="w-full h-11 px-3.5 rounded-[12px] bg-surface-subtle border border-outline-input text-[14.5px] text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium text-ink mb-1.5">
                  Suggested handle <span className="text-ink-secondary font-normal">(optional)</span>
                </label>
                <div className="flex items-center h-11 rounded-[12px] bg-surface-subtle border border-outline-input focus-within:border-accent overflow-hidden">
                  <input
                    type="text"
                    maxLength={32}
                    value={suggestedHandle}
                    onChange={(e) => setSuggestedHandle(normalizeHandle(e.target.value))}
                    placeholder="jordan"
                    className="flex-1 min-w-0 h-full px-3.5 bg-transparent text-[14.5px] text-ink placeholder:text-ink-secondary/60 focus:outline-none"
                  />
                  <span className="pr-3.5 text-[13.5px] text-ink-secondary">@alcovemail.com</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-ink mb-1.5">
                    Max uses
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    disabled={unlimited}
                    value={unlimited ? '' : maxUses}
                    placeholder={unlimited ? 'Unlimited' : '1'}
                    onChange={(e) => setMaxUses(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-[12px] bg-surface-subtle border border-outline-input text-[14.5px] text-ink tabular-nums disabled:opacity-50 focus:outline-none focus:border-accent"
                  />
                  <label className="mt-2 inline-flex items-center gap-2 text-[12.5px] text-ink-secondary cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={unlimited}
                      onChange={(e) => setUnlimited(e.target.checked)}
                      className="rounded accent-accent"
                    />
                    Unlimited uses
                  </label>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-ink mb-1.5">
                    Expires in days
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={expirationDays}
                    placeholder="Never"
                    onChange={(e) => setExpirationDays(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-[12px] bg-surface-subtle border border-outline-input text-[14.5px] text-ink tabular-nums placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              {createError && (
                <p className="flex items-start gap-2 text-[13px] text-status-destructive">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{createError}</span>
                </p>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setNewModalOpen(false)}
                  className="h-10 px-4 rounded-[12px] bg-surface-muted text-ink text-[14px] font-medium hover:opacity-85 transition-opacity cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="h-10 px-4 rounded-[12px] bg-accent hover:bg-accent-hover text-white text-[14px] font-medium inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                  Create Invite
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {suspendTarget && (
        <div
          className="fixed inset-0 z-[75] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            if (!busyMemberId) setSuspendTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Suspend mailbox"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] rounded-[24px] bg-surface border border-hairline p-6 animate-sheet-in"
          >
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="min-w-0">
                <h2 className="text-[20px] font-semibold tracking-title text-ink">
                  Suspend mailbox?
                </h2>
                <p className="mt-1 text-[13.5px] text-ink-secondary truncate">
                  {suspendTarget.displayName} · {suspendTarget.email}
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(busyMemberId)}
                onClick={() => setSuspendTarget(null)}
                aria-label="Close"
                className="w-8 h-8 rounded-[10px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmSuspend} className="mt-4 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="suspend-reason"
                    className="text-[13px] font-medium text-ink"
                  >
                    Reason <span className="text-ink-secondary font-normal">(shown to user)</span>
                  </label>
                  <span className="text-[11.5px] text-ink-secondary tabular-nums">
                    {suspendReason.length}/240
                  </span>
                </div>
                <textarea
                  id="suspend-reason"
                  rows={3}
                  autoFocus
                  maxLength={240}
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder="Optional reason for suspending this mailbox…"
                  className="w-full px-3.5 py-2.5 rounded-[12px] bg-surface-subtle border border-outline-input text-[14px] text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent resize-none leading-relaxed"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={Boolean(busyMemberId)}
                  onClick={() => setSuspendTarget(null)}
                  className="h-10 px-4 rounded-[12px] bg-surface-muted text-ink text-[14px] font-medium hover:opacity-85 transition-opacity cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busyMemberId)}
                  className="h-10 px-4 rounded-[12px] bg-status-destructive hover:opacity-90 text-white text-[14px] font-medium inline-flex items-center gap-2 transition-opacity cursor-pointer disabled:opacity-50"
                >
                  {busyMemberId && <Loader2 className="w-4 h-4 animate-spin" />}
                  Suspend
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete invite code?"
        description={
          deleteTarget
            ? `Code ${deleteTarget.code} will be permanently removed and can no longer be redeemed.`
            : ''
        }
        confirmLabel="Delete"
        destructive
        busy={Boolean(busyInviteCode)}
        onConfirm={handleConfirmDeleteInvite}
        onCancel={() => setDeleteTarget(null)}
      />

      {viewingMember && (
        <AdminMailboxViewerModal
          member={viewingMember}
          onClose={() => setViewingMember(null)}
        />
      )}
    </section>
  );
}
