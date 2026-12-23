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
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AdminMailboxViewerModal } from './AdminMailboxViewerModal';
import { QuarantineSection, SafetyReportsSection } from './AdminSafetySections';
import { AvatarCircle } from './AvatarCircle';
import { ConfirmDialog } from './ConfirmDialog';
import { QuarantineDetailModal } from './QuarantineDetailModal';
import {
  createInviteCode,
  deleteInviteCode,
  deleteMemberAccount,
  deleteSafetyReport,
  quarantineMessageAcrossMailboxes,
  setInviteRevoked,
  toggleMemberActiveStatus,
  updateSafetyReportStatus,
} from '../lib/alcoveService';
import {
  formatShortDate,
  generateInviteCode,
  getInviteStatus,
  normalizeHandle,
} from '../lib/alcoveUtils';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  extractFriendlyFirestoreMessage,
} from '../lib/firebase';
import type {
  InviteRecord,
  InviteStatus,
  MailMessage,
  QuarantineItem,
  SafetyReport,
  SafetyReportStatus,
  UserProfile,
} from '../types/alcove';

interface AdminConsoleScreenProps {
  currentAdmin: UserProfile;
  authUid: string;
  authEmail: string;
  members: UserProfile[];
  invites: InviteRecord[];
  safetyReports: SafetyReport[];
  quarantineItems: QuarantineItem[];
  onMessageMember: (email: string) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

type AdminTab = 'MEMBERS' | 'INVITES' | 'SAFETY' | 'QUARANTINE';

const STATUS_STYLES: Record<InviteStatus, string> = {
  Active: 'bg-status-success/12 text-status-success',
  Used: 'bg-surface-muted text-ink-secondary',
  Revoked: 'bg-status-destructive/12 text-status-destructive',
  Expired: 'bg-status-warning/12 text-status-warning',
};

export function AdminConsoleScreen({
  currentAdmin,
  authUid,
  authEmail,
  members,
  invites,
  safetyReports,
  quarantineItems,
  onMessageMember,
  onNotify,
}: AdminConsoleScreenProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('MEMBERS');
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [busyInviteCode, setBusyInviteCode] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InviteRecord | null>(null);
  const [deleteMemberTarget, setDeleteMemberTarget] = useState<UserProfile | null>(null);
  const [deletingMember, setDeletingMember] = useState(false);
  const [suspendTarget, setSuspendTarget] = useState<UserProfile | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendForPhishing, setSuspendForPhishing] = useState(false);
  const [selectedLinkedIds, setSelectedLinkedIds] = useState<Set<string>>(new Set());
  const [viewingMember, setViewingMember] = useState<UserProfile | null>(null);
  const [selectedQuarantineId, setSelectedQuarantineId] = useState<string | null>(null);
  const [quarantiningId, setQuarantiningId] = useState<string | null>(null);
  const [busyReportId, setBusyReportId] = useState<string | null>(null);
  const [deleteReportTarget, setDeleteReportTarget] = useState<SafetyReport | null>(null);
  const [quarantineConfirmMsg, setQuarantineConfirmMsg] = useState<MailMessage | null>(null);
  const [quarantineConfirmReport, setQuarantineConfirmReport] = useState<SafetyReport | null>(null);

  // Member search & filter
  const [memberSearch, setMemberSearch] = useState('');
  const [memberStatusFilter, setMemberStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED' | 'DELETED'>('ALL');

  // New invite form state
  const [code, setCode] = useState(() => generateInviteCode());
  const [note, setNote] = useState('');
  const [suggestedHandle, setSuggestedHandle] = useState('');
  const [unlimited, setUnlimited] = useState(false);
  const [maxUses, setMaxUses] = useState('1');
  const [expirationDays, setExpirationDays] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const isBootstrap = authEmail.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase();

  const canDeleteMember = (member: UserProfile) => {
    if (member.deleted) return false;
    if (member.userId === authUid || member.userId === currentAdmin.userId) return false;
    if (member.role === 'ADMIN' && !isBootstrap) return false;
    return true;
  };

  const membersByEmail = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const m of members) {
      map.set(m.email.toLowerCase(), m);
    }
    return map;
  }, [members]);

  const stats = useMemo(() => {
    const activeInvites = invites.filter((inv) => getInviteStatus(inv) === 'Active').length;
    const openReports = safetyReports.filter((r) => r.status === 'OPEN').length;
    const heldQuarantine = quarantineItems.filter((q) => q.status === 'QUARANTINED').length;
    return {
      members: members.length,
      activeInvites,
      openReports,
      heldQuarantine,
    };
  }, [members, invites, safetyReports, quarantineItems]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (memberStatusFilter === 'ACTIVE' && (!m.active || m.deleted)) return false;
      if (memberStatusFilter === 'SUSPENDED' && (m.active || m.deleted)) return false;
      if (memberStatusFilter === 'DELETED' && !m.deleted) return false;
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.authEmail || '').toLowerCase().includes(q)
      );
    });
  }, [members, memberSearch, memberStatusFilter]);

  const selectedQuarantineItem = useMemo(
    () => quarantineItems.find((q) => q.id === selectedQuarantineId) || null,
    [quarantineItems, selectedQuarantineId]
  );

  const linkedAccounts = useMemo(() => {
    if (!suspendTarget) return [];
    const targetOwnerUid = suspendTarget.authUid || suspendTarget.userId;
    const targetAuthEmail = (suspendTarget.authEmail || '').trim().toLowerCase();
    return members
      .filter((m) => {
        if (m.userId === suspendTarget.userId) return false;
        const mOwnerUid = m.authUid || m.userId;
        const mAuthEmail = (m.authEmail || '').trim().toLowerCase();
        return (
          (Boolean(targetOwnerUid) && mOwnerUid === targetOwnerUid) ||
          (Boolean(targetAuthEmail) && mAuthEmail === targetAuthEmail)
        );
      })
      .sort((a, b) => Number(b.active) - Number(a.active) || a.displayName.localeCompare(b.displayName));
  }, [suspendTarget, members]);

  const selectableLinkedAccounts = useMemo(
    () =>
      linkedAccounts.filter(
        (m) => m.active && m.userId !== currentAdmin.userId && m.userId !== authUid
      ),
    [linkedAccounts, currentAdmin.userId, authUid]
  );

  const showLinkedForPhishing = suspendForPhishing;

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

  const openSuspendModal = (member: UserProfile, initialReason = '') => {
    const trimmed = initialReason.slice(0, 240);
    setSuspendReason(trimmed);
    setSuspendForPhishing(trimmed.toLowerCase().includes('phish'));
    setSelectedLinkedIds(new Set());
    setSuspendTarget(member);
  };

  const toggleLinkedSelection = (userId: string) => {
    setSelectedLinkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) {
        next.delete(userId);
      } else {
        next.add(userId);
      }
      return next;
    });
  };

  const handleToggleMemberActive = async (member: UserProfile) => {
    if (member.userId === currentAdmin.userId) return;
    if (member.active) {
      openSuspendModal(member, '');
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
    const effectiveReason = suspendReason.trim() || (showLinkedForPhishing ? 'Phishing' : '');
    const linkedToSuspend = showLinkedForPhishing
      ? selectableLinkedAccounts.filter((m) => selectedLinkedIds.has(m.userId))
      : [];

    setBusyMemberId(suspendTarget.userId);
    try {
      await toggleMemberActiveStatus(suspendTarget, false, effectiveReason);
      if (linkedToSuspend.length > 0) {
        const linkedReason =
          suspendReason.trim() ||
          `Linked to ${suspendTarget.email}, suspended for phishing`;
        await Promise.all(
          linkedToSuspend.map((m) => toggleMemberActiveStatus(m, false, linkedReason))
        );
        onNotify(
          `Suspended ${suspendTarget.displayName} and ${linkedToSuspend.length} linked ${
            linkedToSuspend.length === 1 ? 'account' : 'accounts'
          }`,
          'success'
        );
      } else {
        onNotify(`Suspended ${suspendTarget.displayName}`, 'success');
      }
      setSuspendTarget(null);
      setSuspendReason('');
      setSuspendForPhishing(false);
      setSelectedLinkedIds(new Set());
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleConfirmDeleteMember = async () => {
    if (!deleteMemberTarget) return;
    setDeletingMember(true);
    try {
      await deleteMemberAccount(deleteMemberTarget);
      onNotify(`Deleted ${deleteMemberTarget.email} — inbox preserved`, 'success');
      setDeleteMemberTarget(null);
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setDeletingMember(false);
    }
  };

  const handleUpdateReportStatus = async (report: SafetyReport, status: SafetyReportStatus) => {
    setBusyReportId(report.id);
    try {
      await updateSafetyReportStatus({
        reportId: report.id,
        status,
        adminEmail: currentAdmin.email,
      });
      onNotify(
        status === 'RESOLVED'
          ? 'Report marked resolved'
          : status === 'DISMISSED'
          ? 'Report dismissed'
          : 'Report reopened',
        'success'
      );
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setBusyReportId(null);
    }
  };

  const handleConfirmDeleteReport = async () => {
    if (!deleteReportTarget) return;
    setBusyReportId(deleteReportTarget.id);
    try {
      await deleteSafetyReport(deleteReportTarget.id);
      onNotify('Report deleted', 'success');
      setDeleteReportTarget(null);
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setBusyReportId(null);
    }
  };

  const executeQuarantineFromReport = async () => {
    const report = quarantineConfirmReport;
    if (!report) return;
    setQuarantiningId(report.id);
    try {
      const { quarantineId, pulledCount } = await quarantineMessageAcrossMailboxes({
        admin: currentAdmin,
        members,
        threadId: report.threadId,
        messageId: report.messageId,
        senderUid: report.reportedSenderUid,
        senderEmail: report.reportedSenderEmail,
        senderName: report.reportedSenderName,
        subject: report.subject,
        fallbackBody: report.bodySnippet,
        reason: report.reason,
        sourceReportId: report.id,
      });
      setQuarantineConfirmReport(null);
      setActiveTab('QUARANTINE');
      setSelectedQuarantineId(quarantineId);
      onNotify(
        pulledCount === 0
          ? 'Saved to Quarantine (no live copies found)'
          : `Pulled ${pulledCount} ${pulledCount === 1 ? 'copy' : 'copies'} into Quarantine`,
        'success'
      );
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setQuarantiningId(null);
    }
  };

  const executeQuarantineFromMessage = async () => {
    const msg = quarantineConfirmMsg;
    if (!msg) return;
    setQuarantiningId(msg.id);
    try {
      const { quarantineId, pulledCount } = await quarantineMessageAcrossMailboxes({
        admin: currentAdmin,
        members,
        threadId: msg.threadId,
        messageId: msg.id,
        senderUid: msg.senderUid,
        senderEmail: msg.senderEmail,
        senderName: msg.senderName,
        subject: msg.subject,
        fallbackBody: msg.body,
        reason: 'PHISHING',
      });
      setQuarantineConfirmMsg(null);
      setViewingMember(null);
      setActiveTab('QUARANTINE');
      setSelectedQuarantineId(quarantineId);
      onNotify(
        `Pulled ${pulledCount} ${pulledCount === 1 ? 'copy' : 'copies'} into Quarantine`,
        'success'
      );
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setQuarantiningId(null);
    }
  };

  const tabs: { id: AdminTab; label: string; badge?: number; alert?: boolean }[] = [
    { id: 'MEMBERS', label: 'Members', badge: stats.members },
    { id: 'INVITES', label: 'Invites', badge: stats.activeInvites },
    { id: 'SAFETY', label: 'Safety Reports', badge: stats.openReports || undefined, alert: stats.openReports > 0 },
    { id: 'QUARANTINE', label: 'Quarantine', badge: stats.heldQuarantine || undefined },
  ];

  return (
    <section className="h-full overflow-y-auto alcove-scroll bg-canvas px-5 py-6 min-[840px]:px-10 min-[840px]:py-9 pb-24 min-[840px]:pb-10">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[30px] font-bold tracking-headline text-ink leading-tight">
              Admin
            </h1>
            <p className="mt-1 text-[14px] text-ink-secondary">
              Manage members, invitations, phishing reports, and quarantined mail.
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

        {/* Clickable KPI summary strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('MEMBERS')}
            className="rounded-[20px] bg-surface border border-hairline hover:border-accent/40 p-4 text-left transition-colors cursor-pointer"
          >
            <div className="text-[12.5px] font-medium text-ink-secondary">Members</div>
            <div className="mt-1.5 text-[28px] font-bold tracking-display text-ink tabular-nums leading-none">
              {stats.members}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('INVITES')}
            className="rounded-[20px] bg-surface border border-hairline hover:border-accent/40 p-4 text-left transition-colors cursor-pointer"
          >
            <div className="text-[12.5px] font-medium text-ink-secondary">Active Invites</div>
            <div className="mt-1.5 text-[28px] font-bold tracking-display text-ink tabular-nums leading-none">
              {stats.activeInvites}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('SAFETY')}
            className="rounded-[20px] bg-surface border border-hairline hover:border-status-destructive/40 p-4 text-left transition-colors cursor-pointer"
          >
            <div className="text-[12.5px] font-medium text-ink-secondary">Open Reports</div>
            <div
              className={`mt-1.5 text-[28px] font-bold tracking-display tabular-nums leading-none ${
                stats.openReports > 0 ? 'text-status-destructive' : 'text-ink'
              }`}
            >
              {stats.openReports}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('QUARANTINE')}
            className="rounded-[20px] bg-surface border border-hairline hover:border-status-warning/40 p-4 text-left transition-colors cursor-pointer"
          >
            <div className="text-[12.5px] font-medium text-ink-secondary">Quarantined</div>
            <div
              className={`mt-1.5 text-[28px] font-bold tracking-display tabular-nums leading-none ${
                stats.heldQuarantine > 0 ? 'text-status-warning' : 'text-ink'
              }`}
            >
              {stats.heldQuarantine}
            </div>
          </button>
        </div>

        {/* Section Tabs */}
        <div className="inline-flex items-center p-1 rounded-[14px] bg-surface-muted overflow-x-auto max-w-full">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-9 px-3.5 rounded-[10px] text-[13.5px] font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 min-w-[20px] rounded-full text-[11px] font-semibold tabular-nums text-center ${
                      tab.alert
                        ? 'bg-status-destructive text-white'
                        : active
                        ? 'bg-surface-muted text-ink'
                        : 'bg-surface/70 text-ink-secondary'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* MEMBERS TAB */}
        {activeTab === 'MEMBERS' && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search members…"
                  className="w-full h-9.5 pl-10 pr-3 rounded-full bg-surface border border-hairline text-[13.5px] text-ink placeholder:text-ink-secondary focus:outline-none focus:border-accent"
                />
              </div>

              <div className="inline-flex items-center p-0.5 rounded-[12px] bg-surface-muted self-start">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'ACTIVE', label: 'Active' },
                    { id: 'SUSPENDED', label: 'Suspended' },
                    { id: 'DELETED', label: 'Deleted' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMemberStatusFilter(f.id)}
                    className={`h-7.5 px-3 rounded-[10px] text-[12.5px] font-medium transition-colors cursor-pointer ${
                      memberStatusFilter === f.id
                        ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredMembers.length === 0 ? (
              <div className="rounded-[20px] bg-surface border border-hairline p-8 text-center">
                <p className="text-[14px] text-ink-secondary">
                  No members match your search or filter.
                </p>
              </div>
            ) : (
              <div className="rounded-[20px] bg-surface border border-hairline divide-y divide-hairline overflow-hidden">
                {filteredMembers.map((member) => {
                  const isSelf = member.userId === currentAdmin.userId || member.userId === authUid;
                  const isBusy = busyMemberId === member.userId;
                  const isDeleted = Boolean(member.deleted);
                  const deletable = canDeleteMember(member);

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
                            {isDeleted ? (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-status-destructive/12 text-status-destructive whitespace-nowrap">
                                Deleted
                              </span>
                            ) : !member.active ? (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-status-destructive/12 text-status-destructive whitespace-nowrap">
                                Suspended
                              </span>
                            ) : null}
                          </div>
                          <p className="text-[13px] text-ink-secondary truncate">{member.email}</p>
                          {isDeleted && (
                            <p className="mt-1 text-[12.5px] text-ink-secondary leading-snug">
                              Mail preserved · cannot send or receive
                            </p>
                          )}
                          {!isDeleted && !member.active && member.suspensionReason && (
                            <p className="mt-1 text-[12.5px] text-status-destructive/90 leading-snug">
                              Reason: {member.suspensionReason}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => setViewingMember(member)}
                          className="h-8.5 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Mail
                        </button>

                        {!isDeleted && (
                          <>
                            <button
                              type="button"
                              onClick={() => onMessageMember(member.email)}
                              className="h-8.5 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              Message
                            </button>

                            <div
                              className={`inline-flex items-center gap-2 select-none px-1 ${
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

                            <button
                              type="button"
                              disabled={!deletable || isBusy}
                              onClick={() => setDeleteMemberTarget(member)}
                              title={
                                deletable
                                  ? `Delete ${member.displayName}'s account (preserves mail)`
                                  : isSelf
                                  ? 'You cannot delete your own account'
                                  : 'Only the owner can delete another admin account'
                              }
                              aria-label={`Delete account ${member.displayName}`}
                              className="w-8.5 h-8.5 rounded-[10px] flex items-center justify-center text-ink-secondary hover:text-status-destructive hover:bg-status-destructive/10 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* INVITES TAB */}
        {activeTab === 'INVITES' && (
          <div>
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
        )}

        {/* SAFETY REPORTS TAB */}
        {activeTab === 'SAFETY' && (
          <SafetyReportsSection
            reports={safetyReports}
            membersByEmail={membersByEmail}
            currentAdminId={currentAdmin.userId}
            canDeleteMember={canDeleteMember}
            quarantiningId={quarantiningId}
            busyReportId={busyReportId}
            onQuarantineReport={(report) => setQuarantineConfirmReport(report)}
            onOpenQuarantineById={(qId) => {
              setActiveTab('QUARANTINE');
              setSelectedQuarantineId(qId);
            }}
            onViewSenderMail={(member) => setViewingMember(member)}
            onSuspendSender={(member, reason) => openSuspendModal(member, reason)}
            onDeleteSender={(member) => setDeleteMemberTarget(member)}
            onUpdateStatus={(report, status) => void handleUpdateReportStatus(report, status)}
            onDeleteReport={(report) => setDeleteReportTarget(report)}
          />
        )}

        {/* QUARANTINE TAB */}
        {activeTab === 'QUARANTINE' && (
          <QuarantineSection
            items={quarantineItems}
            onInspectItem={(item) => setSelectedQuarantineId(item.id)}
          />
        )}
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

      {/* Suspend Reason Modal */}
      {suspendTarget && (
        <div
          className="fixed inset-0 z-[85] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            if (!busyMemberId) setSuspendTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Suspend mailbox"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] max-h-[90vh] overflow-y-auto alcove-scroll rounded-[24px] bg-surface border border-hairline p-6 animate-sheet-in"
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
              <label className="flex items-center gap-2.5 rounded-[12px] bg-surface-subtle border border-hairline px-3.5 py-2.5 text-[13.5px] font-medium text-ink cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showLinkedForPhishing}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSuspendForPhishing(checked);
                    if (!checked) {
                      setSelectedLinkedIds(new Set());
                      if (suspendReason.trim().toLowerCase() === 'phishing') {
                        setSuspendReason('');
                      }
                    } else if (!suspendReason.trim()) {
                      setSuspendReason('Phishing');
                    }
                  }}
                  className="rounded accent-status-destructive"
                />
                <span>Suspending for phishing (show linked accounts)</span>
              </label>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="suspend-reason" className="text-[13px] font-medium text-ink">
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
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setSuspendReason(nextVal);
                    if (nextVal.toLowerCase().includes('phish')) {
                      setSuspendForPhishing(true);
                    }
                  }}
                  placeholder="Optional reason for suspending this mailbox…"
                  className="w-full px-3.5 py-2.5 rounded-[12px] bg-surface-subtle border border-outline-input text-[14px] text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent resize-none leading-relaxed"
                />
              </div>

              {showLinkedForPhishing && (
                <div className="rounded-[16px] bg-surface-subtle border border-hairline p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[13px] font-semibold text-ink">
                      Linked accounts ({linkedAccounts.length})
                    </div>
                    {selectableLinkedAccounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const allSelected = selectableLinkedAccounts.every((m) =>
                            selectedLinkedIds.has(m.userId)
                          );
                          setSelectedLinkedIds(
                            allSelected
                              ? new Set()
                              : new Set(selectableLinkedAccounts.map((m) => m.userId))
                          );
                        }}
                        className="text-[12px] font-medium text-accent hover:underline cursor-pointer"
                      >
                        {selectableLinkedAccounts.every((m) => selectedLinkedIds.has(m.userId))
                          ? 'Clear selection'
                          : 'Select all active'}
                      </button>
                    )}
                  </div>

                  {linkedAccounts.length === 0 ? (
                    <p className="text-[12.5px] text-ink-secondary">
                      No other accounts are linked to this Google login.
                    </p>
                  ) : (
                    <>
                      <p className="text-[12px] text-ink-secondary leading-snug">
                        Optional: check any linked accounts you also want to suspend. Leave unchecked to keep them active.
                      </p>
                      <div className="space-y-1.5 max-h-[220px] overflow-y-auto alcove-scroll pr-0.5">
                        {linkedAccounts.map((acct) => {
                          const isSelfAcct =
                            acct.userId === currentAdmin.userId || acct.userId === authUid;
                          const canSelect = acct.active && !isSelfAcct;
                          const checked = selectedLinkedIds.has(acct.userId);
                          return (
                            <label
                              key={acct.userId}
                              className={`flex items-center gap-3 rounded-[12px] border px-3 py-2 transition-colors ${
                                !canSelect
                                  ? 'bg-surface border-hairline opacity-60 cursor-default'
                                  : checked
                                  ? 'bg-status-destructive/8 border-status-destructive/35 cursor-pointer'
                                  : 'bg-surface border-hairline hover:bg-surface-muted/50 cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={!canSelect}
                                checked={canSelect && checked}
                                onChange={() => toggleLinkedSelection(acct.userId)}
                                className="rounded accent-status-destructive shrink-0"
                              />
                              <AvatarCircle
                                name={acct.displayName}
                                email={acct.email}
                                colorIndex={acct.avatarColorIndex}
                                size="xs"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[13px] font-medium text-ink truncate">
                                    {acct.displayName}
                                  </span>
                                  {acct.role === 'ADMIN' && (
                                    <span className="text-[11px] font-medium text-accent">
                                      Admin
                                    </span>
                                  )}
                                  {acct.deleted ? (
                                    <span className="text-[11px] font-medium text-status-destructive">
                                      Deleted
                                    </span>
                                  ) : !acct.active ? (
                                    <span className="text-[11px] font-medium text-status-destructive">
                                      Already suspended
                                    </span>
                                  ) : null}
                                  {acct.active && isSelfAcct && (
                                    <span className="text-[11px] font-medium text-ink-secondary">
                                      Your account
                                    </span>
                                  )}
                                </div>
                                <div className="text-[12px] text-ink-secondary truncate">
                                  {acct.email}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}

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
                  {showLinkedForPhishing && selectedLinkedIds.size > 0
                    ? `Suspend (${1 + selectedLinkedIds.size})`
                    : 'Suspend'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Invite Confirm */}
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

      {/* Delete Member Account Confirm */}
      <ConfirmDialog
        open={Boolean(deleteMemberTarget)}
        title="Delete account?"
        description={
          deleteMemberTarget
            ? `This disables ${deleteMemberTarget.displayName} (${deleteMemberTarget.email}) so it can no longer send or receive emails. Its inbox and full message history stay preserved for admins, and its address remains reserved.`
            : ''
        }
        confirmLabel="Delete Account"
        destructive
        busy={deletingMember}
        onConfirm={handleConfirmDeleteMember}
        onCancel={() => setDeleteMemberTarget(null)}
      />

      {/* Delete Report Confirm */}
      <ConfirmDialog
        open={Boolean(deleteReportTarget)}
        title="Delete safety report?"
        description="This removes the report record permanently. Any quarantined email copies stay in Quarantine."
        confirmLabel="Delete Report"
        destructive
        busy={Boolean(busyReportId)}
        onConfirm={handleConfirmDeleteReport}
        onCancel={() => setDeleteReportTarget(null)}
      />

      {/* Quarantine Confirm (from Safety Report) */}
      <ConfirmDialog
        open={Boolean(quarantineConfirmReport)}
        title="Pull email into Quarantine?"
        description={
          quarantineConfirmReport
            ? `Every copy of "${quarantineConfirmReport.subject || '(No subject)'}" from ${quarantineConfirmReport.reportedSenderEmail} will be removed from all mailboxes immediately and held in Quarantine.`
            : ''
        }
        confirmLabel="Pull into Quarantine"
        destructive
        busy={Boolean(quarantiningId)}
        onConfirm={executeQuarantineFromReport}
        onCancel={() => setQuarantineConfirmReport(null)}
      />

      {/* Quarantine Confirm (from Mailbox Viewer) */}
      <ConfirmDialog
        open={Boolean(quarantineConfirmMsg)}
        title="Pull email into Quarantine?"
        description={
          quarantineConfirmMsg
            ? `Every copy of "${quarantineConfirmMsg.subject || '(No subject)'}" from ${quarantineConfirmMsg.senderEmail} will be removed from all mailboxes immediately and held in Quarantine.`
            : ''
        }
        confirmLabel="Pull into Quarantine"
        destructive
        busy={Boolean(quarantiningId)}
        onConfirm={executeQuarantineFromMessage}
        onCancel={() => setQuarantineConfirmMsg(null)}
      />

      {/* Admin Mailbox Viewer */}
      {viewingMember && (
        <AdminMailboxViewerModal
          member={viewingMember}
          onClose={() => setViewingMember(null)}
          onQuarantineMessage={(msg) => setQuarantineConfirmMsg(msg)}
        />
      )}

      {/* Quarantine Detail Modal */}
      {selectedQuarantineItem && (
        <QuarantineDetailModal
          item={selectedQuarantineItem}
          admin={currentAdmin}
          senderMember={membersByEmail.get(selectedQuarantineItem.senderEmail.toLowerCase())}
          canDeleteSender={Boolean(
            membersByEmail.get(selectedQuarantineItem.senderEmail.toLowerCase()) &&
              canDeleteMember(membersByEmail.get(selectedQuarantineItem.senderEmail.toLowerCase())!)
          )}
          onClose={() => setSelectedQuarantineId(null)}
          onSuspendSender={(member, reason) => openSuspendModal(member, reason)}
          onDeleteSender={(member) => setDeleteMemberTarget(member)}
          onNotify={onNotify}
        />
      )}
    </section>
  );
}

