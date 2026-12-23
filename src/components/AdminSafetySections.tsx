import { useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Eye,
  Flag,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserX,
} from 'lucide-react';
import { formatRelativeTime } from '../lib/alcoveUtils';
import type {
  QuarantineItem,
  SafetyReport,
  SafetyReportReason,
  SafetyReportStatus,
  UserProfile,
} from '../types/alcove';

const REASON_LABELS: Record<SafetyReportReason, string> = {
  PHISHING: 'Phishing',
  IMPERSONATION: 'Impersonation',
  SPAM: 'Spam',
  HARASSMENT: 'Harassment',
};

const REPORT_STATUS_STYLE: Record<SafetyReportStatus, string> = {
  OPEN: 'bg-status-destructive/12 text-status-destructive',
  RESOLVED: 'bg-status-success/12 text-status-success',
  DISMISSED: 'bg-surface-muted text-ink-secondary',
};

interface SafetyReportsSectionProps {
  reports: SafetyReport[];
  membersByEmail: Map<string, UserProfile>;
  currentAdminId: string;
  canDeleteMember: (member: UserProfile) => boolean;
  quarantiningId: string | null;
  busyReportId: string | null;
  onQuarantineReport: (report: SafetyReport) => void;
  onOpenQuarantineById: (quarantineId: string) => void;
  onViewSenderMail: (member: UserProfile) => void;
  onSuspendSender: (member: UserProfile, reason: string) => void;
  onDeleteSender: (member: UserProfile) => void;
  onUpdateStatus: (report: SafetyReport, status: SafetyReportStatus) => void;
  onDeleteReport: (report: SafetyReport) => void;
}

export function SafetyReportsSection({
  reports,
  membersByEmail,
  currentAdminId,
  canDeleteMember,
  quarantiningId,
  busyReportId,
  onQuarantineReport,
  onOpenQuarantineById,
  onViewSenderMail,
  onSuspendSender,
  onDeleteSender,
  onUpdateStatus,
  onDeleteReport,
}: SafetyReportsSectionProps) {
  const [filter, setFilter] = useState<'OPEN' | 'RESOLVED' | 'ALL'>('OPEN');

  const counts = useMemo(() => {
    const open = reports.filter((r) => r.status === 'OPEN').length;
    const resolved = reports.filter((r) => r.status !== 'OPEN').length;
    return { open, resolved, all: reports.length };
  }, [reports]);

  const filtered = useMemo(() => {
    return reports.filter((r) => {
      if (filter === 'OPEN') return r.status === 'OPEN';
      if (filter === 'RESOLVED') return r.status !== 'OPEN';
      return true;
    });
  }, [reports, filter]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="text-[18px] font-semibold tracking-title text-ink">
          Safety Reports
        </h2>
        <div className="inline-flex items-center p-0.5 rounded-[12px] bg-surface-muted">
          {(
            [
              { id: 'OPEN', label: 'Open', count: counts.open },
              { id: 'RESOLVED', label: 'Resolved', count: counts.resolved },
              { id: 'ALL', label: 'All', count: counts.all },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`h-7.5 px-3 rounded-[10px] text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <span>{tab.label}</span>
              <span className="text-[11.5px] text-ink-secondary tabular-nums">{tab.count}</span>
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[20px] bg-surface border border-hairline p-8 text-center">
          <ShieldCheck className="w-6 h-6 text-status-success mx-auto mb-2.5" />
          <p className="text-[14.5px] font-medium text-ink">
            {filter === 'OPEN' ? 'No open safety reports' : 'No reports in this view'}
          </p>
          <p className="mt-1 text-[13px] text-ink-secondary">
            When members report phishing or abuse, reports will appear here immediately.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((report) => {
            const senderMember = membersByEmail.get(report.reportedSenderEmail.toLowerCase());
            const isBusy = busyReportId === report.id || quarantiningId === report.id;
            const isQuarantining = quarantiningId === report.id;

            return (
              <div
                key={report.id}
                className="rounded-[20px] bg-surface border border-hairline p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-status-destructive/12 text-status-destructive text-[11.5px] font-medium inline-flex items-center gap-1 whitespace-nowrap">
                        <Flag className="w-3 h-3" />
                        {REASON_LABELS[report.reason]}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-medium whitespace-nowrap ${REPORT_STATUS_STYLE[report.status]}`}
                      >
                        {report.status === 'OPEN'
                          ? 'Open'
                          : report.status === 'RESOLVED'
                          ? 'Resolved'
                          : 'Dismissed'}
                      </span>
                      {report.quarantineId && (
                        <button
                          type="button"
                          onClick={() => onOpenQuarantineById(report.quarantineId!)}
                          className="px-2.5 py-0.5 rounded-full bg-status-warning/15 text-status-warning text-[11.5px] font-medium hover:opacity-85 cursor-pointer whitespace-nowrap"
                        >
                          {report.autoQuarantined ? 'Auto-quarantined · View' : 'Quarantined · View'}
                        </button>
                      )}
                      {report.autoPullPending && (
                        <span className="px-2.5 py-0.5 rounded-full bg-surface-muted text-ink-secondary text-[11.5px] font-medium inline-flex items-center gap-1 whitespace-nowrap">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Sweeping mailboxes…
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-[15.5px] font-semibold text-ink">
                      {report.subject || '(No subject)'}
                    </h3>
                    <p className="mt-0.5 text-[12.5px] text-ink-secondary">
                      Sender:{' '}
                      <span className="text-ink font-medium">{report.reportedSenderEmail}</span> ·
                      Reported by <span className="text-ink">{report.reporterEmail}</span> ·{' '}
                      {formatRelativeTime(report.createdAt)}
                    </p>
                  </div>
                </div>

                {(report.details || report.bodySnippet) && (
                  <div className="rounded-[12px] bg-surface-subtle border border-hairline px-3.5 py-2.5 space-y-1.5 text-[13px]">
                    {report.details && (
                      <p className="text-ink">
                        <span className="font-medium text-ink-secondary">Note:</span>{' '}
                        {report.details}
                      </p>
                    )}
                    {report.bodySnippet && (
                      <p className="text-ink-secondary line-clamp-2">{report.bodySnippet}</p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!report.quarantineId ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onQuarantineReport(report)}
                        className="h-8.5 px-3 rounded-[10px] bg-status-warning/15 hover:bg-status-warning/25 text-status-warning text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {isQuarantining ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        )}
                        Quarantine from All
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenQuarantineById(report.quarantineId!)}
                        className="h-8.5 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <ShieldAlert className="w-3.5 h-3.5 text-status-warning" />
                        Open Quarantine
                      </button>
                    )}

                    {senderMember && (
                      <button
                        type="button"
                        onClick={() => onViewSenderMail(senderMember)}
                        className="h-8.5 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Mail
                      </button>
                    )}

                    {senderMember && senderMember.userId !== currentAdminId && senderMember.active && (
                      <button
                        type="button"
                        onClick={() =>
                          onSuspendSender(
                            senderMember,
                            `Reported as ${REASON_LABELS[report.reason].toLowerCase()}: ${report.subject}`
                          )
                        }
                        className="h-8.5 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Suspend
                      </button>
                    )}

                    {senderMember && canDeleteMember(senderMember) && (
                      <button
                        type="button"
                        onClick={() => onDeleteSender(senderMember)}
                        className="h-8.5 px-3 rounded-[10px] bg-status-destructive/10 hover:bg-status-destructive/18 text-status-destructive text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        Delete Account
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {report.status === 'OPEN' ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onUpdateStatus(report, 'RESOLVED')}
                          className="h-8.5 px-3 rounded-[10px] bg-status-success/12 hover:bg-status-success/20 text-status-success text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Resolve
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onUpdateStatus(report, 'DISMISSED')}
                          className="h-8.5 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink-secondary text-[12.5px] font-medium cursor-pointer disabled:opacity-50"
                        >
                          Dismiss
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onUpdateStatus(report, 'OPEN')}
                        className="h-8.5 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reopen
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDeleteReport(report)}
                      aria-label="Delete report"
                      className="w-8.5 h-8.5 rounded-[10px] flex items-center justify-center text-ink-secondary hover:text-status-destructive hover:bg-status-destructive/10 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface QuarantineSectionProps {
  items: QuarantineItem[];
  onInspectItem: (item: QuarantineItem) => void;
}

export function QuarantineSection({ items, onInspectItem }: QuarantineSectionProps) {
  const [filter, setFilter] = useState<'QUARANTINED' | 'RELEASED' | 'ALL'>('QUARANTINED');

  const counts = useMemo(() => {
    const quarantined = items.filter((i) => i.status === 'QUARANTINED').length;
    const released = items.filter((i) => i.status === 'RELEASED').length;
    return { quarantined, released, all: items.length };
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((i) => {
      if (filter === 'QUARANTINED') return i.status === 'QUARANTINED';
      if (filter === 'RELEASED') return i.status === 'RELEASED';
      return true;
    });
  }, [items, filter]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h2 className="text-[18px] font-semibold tracking-title text-ink">
            Quarantine Vault
          </h2>
          <p className="text-[13px] text-ink-secondary mt-0.5">
            Emails pulled from every mailbox. Inspect their contents before deleting or releasing them back out.
          </p>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-[12px] bg-surface-muted self-start">
          {(
            [
              { id: 'QUARANTINED', label: 'Held', count: counts.quarantined },
              { id: 'RELEASED', label: 'Released', count: counts.released },
              { id: 'ALL', label: 'All', count: counts.all },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`h-7.5 px-3 rounded-[10px] text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <span>{tab.label}</span>
              <span className="text-[11.5px] text-ink-secondary tabular-nums">{tab.count}</span>
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[20px] bg-surface border border-hairline p-8 text-center">
          <ShieldAlert className="w-6 h-6 text-ink-secondary mx-auto mb-2.5" />
          <p className="text-[14.5px] font-medium text-ink">
            {filter === 'QUARANTINED' ? 'Quarantine vault is clear' : 'No items in this view'}
          </p>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Pull any reported phishing email from Safety Reports or from a member’s mailbox viewer.
          </p>
        </div>
      ) : (
        <div className="rounded-[20px] bg-surface border border-hairline divide-y divide-hairline overflow-hidden">
          {filtered.map((item) => {
            const isReleased = item.status === 'RELEASED';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onInspectItem(item)}
                className="w-full px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-semibold text-ink truncate">
                      {item.subject || '(No subject)'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${
                        isReleased
                          ? 'bg-status-success/12 text-status-success'
                          : 'bg-status-warning/15 text-status-warning'
                      }`}
                    >
                      {isReleased ? 'Released' : 'Quarantined'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-status-destructive/12 text-status-destructive whitespace-nowrap">
                      {REASON_LABELS[item.reason]}
                    </span>
                  </div>
                  <p className="mt-1 text-[12.5px] text-ink-secondary truncate">
                    From <span className="text-ink font-medium">{item.senderEmail}</span> ·{' '}
                    {item.pulledFromCount} {item.pulledFromCount === 1 ? 'copy' : 'copies'} pulled ·{' '}
                    {formatRelativeTime(item.quarantinedAt)}
                  </p>
                  {item.snippet && (
                    <p className="mt-0.5 text-[12.5px] text-ink-secondary truncate">
                      {item.snippet}
                    </p>
                  )}
                </div>

                <span className="h-8.5 px-3 rounded-[10px] bg-surface-muted text-ink text-[12.5px] font-medium inline-flex items-center gap-1.5 shrink-0 self-end sm:self-center whitespace-nowrap">
                  <Eye className="w-3.5 h-3.5" />
                  Inspect &amp; Release
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
