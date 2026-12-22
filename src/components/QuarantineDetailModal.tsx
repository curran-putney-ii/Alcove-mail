import { useEffect, useState } from 'react';
import {
  Ban,
  Loader2,
  Paperclip,
  Send,
  ShieldAlert,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import {
  deleteQuarantinedItem,
  fetchQuarantineCopies,
  releaseQuarantinedItem,
} from '../lib/alcoveService';
import { formatFullDateTime, formatRelativeTime } from '../lib/alcoveUtils';
import { extractFriendlyFirestoreMessage } from '../lib/firebase';
import type { QuarantineCopy, QuarantineItem, UserProfile } from '../types/alcove';

interface QuarantineDetailModalProps {
  item: QuarantineItem;
  admin: UserProfile;
  senderMember?: UserProfile;
  canDeleteSender: boolean;
  onClose: () => void;
  onSuspendSender: (member: UserProfile, reason: string) => void;
  onDeleteSender: (member: UserProfile) => void;
  onNotify: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

const REASON_LABEL: Record<QuarantineItem['reason'], string> = {
  PHISHING: 'Phishing',
  IMPERSONATION: 'Impersonation',
  SPAM: 'Spam',
  HARASSMENT: 'Harassment',
};

export function QuarantineDetailModal({
  item,
  admin,
  senderMember,
  canDeleteSender,
  onClose,
  onSuspendSender,
  onDeleteSender,
  onNotify,
}: QuarantineDetailModalProps) {
  const [copies, setCopies] = useState<QuarantineCopy[]>([]);
  const [loadingCopies, setLoadingCopies] = useState(true);
  const [releasing, setReleasing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingCopies(true);
    setError(null);
    void fetchQuarantineCopies(item.id)
      .then((list) => {
        if (!active) return;
        list.sort((a, b) => a.ownerEmail.localeCompare(b.ownerEmail));
        setCopies(list);
      })
      .catch((err) => {
        if (!active) return;
        setError(extractFriendlyFirestoreMessage(err));
      })
      .finally(() => {
        if (active) setLoadingCopies(false);
      });
    return () => {
      active = false;
    };
  }, [item.id]);

  const handleRelease = async () => {
    if (copies.length === 0) {
      onNotify('No mailbox copies found to re-send.', 'error');
      return;
    }
    setReleasing(true);
    setError(null);
    try {
      const count = await releaseQuarantinedItem({ item, copies, admin });
      onNotify(
        count === 1
          ? 'Released and sent back to 1 mailbox'
          : `Released and sent back to ${count} mailboxes`,
        'success'
      );
      onClose();
    } catch (err) {
      setError(extractFriendlyFirestoreMessage(err));
    } finally {
      setReleasing(false);
    }
  };

  const handleDeleteForever = async () => {
    setDeleting(true);
    setError(null);
    try {
      await deleteQuarantinedItem(item.id);
      onNotify('Quarantined email deleted permanently', 'success');
      onClose();
    } catch (err) {
      setError(extractFriendlyFirestoreMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const isReleased = item.status === 'RELEASED';

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fade-in"
      onClick={() => {
        if (!releasing && !deleting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quarantined email details"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[760px] max-h-[88dvh] rounded-[24px] bg-surface border border-hairline flex flex-col overflow-hidden animate-sheet-in"
      >
        {/* Header */}
        <header className="shrink-0 px-6 py-4 border-b border-hairline flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0 ${
                isReleased
                  ? 'bg-status-success/12 text-status-success'
                  : 'bg-status-warning/15 text-status-warning'
              }`}
            >
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[19px] font-semibold tracking-title text-ink truncate">
                  {item.subject || '(No subject)'}
                </h2>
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
                  {REASON_LABEL[item.reason]}
                </span>
              </div>
              <p className="mt-0.5 text-[12.5px] text-ink-secondary">
                Pulled {formatRelativeTime(item.quarantinedAt)} by {item.quarantinedByEmail} ·{' '}
                {item.pulledFromCount} {item.pulledFromCount === 1 ? 'copy' : 'copies'} pulled
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={releasing || deleting}
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-[10px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto alcove-scroll px-6 py-5 space-y-5">
          {error && (
            <div className="rounded-[12px] bg-status-destructive/10 border border-status-destructive/25 px-4 py-2.5 text-[13px] text-status-destructive">
              {error}
            </div>
          )}

          {isReleased && item.releasedAt && (
            <div className="rounded-[14px] bg-status-success/10 border border-status-success/25 px-4 py-2.5 text-[13px] text-ink">
              Released back to recipients on{' '}
              <span className="font-medium">{formatFullDateTime(item.releasedAt)}</span> by{' '}
              {item.releasedByEmail || 'admin'}.
            </div>
          )}

          {/* Message metadata */}
          <div className="rounded-[14px] bg-surface-subtle border border-hairline px-4 py-3 text-[13px] space-y-1.5">
            <div className="flex gap-2">
              <span className="w-20 shrink-0 font-medium text-ink-secondary">From</span>
              <span className="text-ink break-all">
                {item.senderName} &lt;{item.senderEmail}&gt;
              </span>
            </div>
            <div className="flex gap-2">
              <span className="w-20 shrink-0 font-medium text-ink-secondary">To</span>
              <span className="text-ink break-all">{item.recipientEmails || '—'}</span>
            </div>
            {item.ccEmails && (
              <div className="flex gap-2">
                <span className="w-20 shrink-0 font-medium text-ink-secondary">Cc</span>
                <span className="text-ink break-all">{item.ccEmails}</span>
              </div>
            )}
          </div>

          {/* Full quarantined message content */}
          <div className="rounded-[18px] bg-canvas border border-hairline p-5">
            <div className="text-[11.5px] font-medium text-ink-secondary uppercase tracking-wider mb-3">
              Message contents (read-only)
            </div>
            <div className="mail-body-prose whitespace-pre-wrap break-words max-w-[68ch]">
              {item.body || '(Empty message body)'}
            </div>
            {item.attachmentName && (
              <div className="mt-4 pt-3 border-t border-hairline">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[10px] bg-surface border border-hairline text-[12.5px] text-ink font-medium">
                  <Paperclip className="w-3.5 h-3.5 text-ink-secondary" />
                  <span>{item.attachmentName}</span>
                </div>
              </div>
            )}
          </div>

          {/* Pulled mailbox copies */}
          <div>
            <h3 className="text-[13px] font-semibold text-ink mb-2">
              Mailboxes pulled from ({loadingCopies ? '…' : copies.length})
            </h3>
            {loadingCopies ? (
              <div className="rounded-[14px] bg-surface-subtle border border-hairline px-4 py-4 flex items-center gap-2 text-[13px] text-ink-secondary">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading pulled mailbox copies…
              </div>
            ) : copies.length === 0 ? (
              <div className="rounded-[14px] bg-surface-subtle border border-hairline px-4 py-4 text-[13px] text-ink-secondary">
                No live mailbox copies were found when this message was quarantined (they may have already been deleted by users).
              </div>
            ) : (
              <div className="rounded-[14px] bg-surface-subtle border border-hairline divide-y divide-hairline overflow-hidden">
                {copies.map((copy) => (
                  <div
                    key={copy.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-[13px]"
                  >
                    <span className="text-ink font-medium truncate">{copy.ownerEmail}</span>
                    <span className="px-2 py-0.5 rounded-full bg-surface border border-hairline text-[11px] font-medium text-ink-secondary whitespace-nowrap shrink-0">
                      Was in {copy.originalFolder}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <footer className="shrink-0 px-6 py-4 bg-surface border-t border-hairline flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {senderMember && senderMember.userId !== admin.userId && senderMember.active && (
              <button
                type="button"
                disabled={releasing || deleting}
                onClick={() => {
                  onClose();
                  onSuspendSender(
                    senderMember,
                    `Quarantined ${REASON_LABEL[item.reason].toLowerCase()} email: ${item.subject}`
                  );
                }}
                className="h-9 px-3 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Ban className="w-3.5 h-3.5" />
                Suspend Sender
              </button>
            )}
            {senderMember && canDeleteSender && (
              <button
                type="button"
                disabled={releasing || deleting}
                onClick={() => {
                  onClose();
                  onDeleteSender(senderMember);
                }}
                className="h-9 px-3 rounded-[10px] bg-status-destructive/10 hover:bg-status-destructive/18 text-status-destructive text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <UserX className="w-3.5 h-3.5" />
                Delete Account
              </button>
            )}
            <button
              type="button"
              disabled={releasing || deleting}
              onClick={handleDeleteForever}
              className="h-9 px-3 rounded-[10px] text-status-destructive hover:bg-status-destructive/10 text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {deleting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              Delete Forever
            </button>
          </div>

          <button
            type="button"
            disabled={releasing || deleting || loadingCopies || copies.length === 0}
            onClick={handleRelease}
            className="h-9.5 px-4 rounded-[11px] bg-accent hover:bg-accent-hover text-white text-[13.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
          >
            {releasing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            {isReleased ? 'Re-send to All Again' : 'Release & Send Out'}
          </button>
        </footer>
      </div>
    </div>
  );
}
