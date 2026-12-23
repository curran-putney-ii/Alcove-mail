import React, { useState } from 'react';
import { AlertCircle, Flag, Loader2, ShieldAlert, X } from 'lucide-react';
import { submitSafetyReport } from '../lib/alcoveService';
import { extractFriendlyFirestoreMessage } from '../lib/firebase';
import type { MailMessage, SafetyReportReason, UserProfile } from '../types/alcove';

interface ReportPhishingModalProps {
  reporter: UserProfile;
  message: MailMessage;
  alreadyBlocked: boolean;
  onClose: () => void;
  onSubmitted: (params: { movedToSpam: boolean; blocked: boolean; autoQuarantined: boolean }) => void;
}

const REASONS: {
  value: SafetyReportReason;
  label: string;
  description: string;
}[] = [
  {
    value: 'PHISHING',
    label: 'Phishing or scam',
    description: 'Asking for passwords, codes, money, or misleading links.',
  },
  {
    value: 'IMPERSONATION',
    label: 'Impersonation',
    description: 'Pretending to be an admin, coworker, or someone else.',
  },
  {
    value: 'SPAM',
    label: 'Spam or unwanted',
    description: 'Repeated unsolicited or promotional messages.',
  },
  {
    value: 'HARASSMENT',
    label: 'Harassment or abuse',
    description: 'Threatening, abusive, or unsafe content.',
  },
];

export function ReportPhishingModal({
  reporter,
  message,
  alreadyBlocked,
  onClose,
  onSubmitted,
}: ReportPhishingModalProps) {
  const [reason, setReason] = useState<SafetyReportReason>('PHISHING');
  const [details, setDetails] = useState('');
  const [moveToSpam, setMoveToSpam] = useState(message.folder !== 'SPAM');
  const [blockThisSender, setBlockThisSender] = useState(!alreadyBlocked);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAutoQuarantine = reason === 'PHISHING' || reason === 'SPAM';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await submitSafetyReport({
        reporter,
        message,
        reason,
        details,
        moveToSpam: isAutoQuarantine ? false : moveToSpam,
        blockThisSender: blockThisSender && !alreadyBlocked,
      });
      onSubmitted({
        movedToSpam: !result.autoQuarantined && moveToSpam,
        blocked: blockThisSender && !alreadyBlocked,
        autoQuarantined: result.autoQuarantined,
      });
    } catch (err) {
      setError(extractFriendlyFirestoreMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fade-in"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Report phishing or unsafe email"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] rounded-[24px] bg-surface border border-hairline p-6 animate-sheet-in"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-[12px] bg-status-destructive/12 text-status-destructive flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[19px] font-semibold tracking-title text-ink leading-snug">
                Report message
              </h2>
              <p className="text-[13px] text-ink-secondary truncate mt-0.5">
                From {message.senderName} ({message.senderEmail})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-[10px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <div className="text-[13px] font-medium text-ink">What’s wrong with this email?</div>
            <div className="space-y-1.5">
              {REASONS.map((opt) => {
                const selected = reason === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setReason(opt.value)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-[12px] border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-status-destructive/8 border-status-destructive/40'
                        : 'bg-surface-subtle border-hairline hover:bg-surface-muted/70'
                    }`}
                  >
                    <div className="text-[13.5px] font-medium text-ink">{opt.label}</div>
                    <div className="text-[12px] text-ink-secondary mt-0.5">{opt.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="report-details" className="text-[13px] font-medium text-ink">
                Details <span className="text-ink-secondary font-normal">(optional)</span>
              </label>
              <span className="text-[11.5px] text-ink-secondary tabular-nums">
                {details.length}/500
              </span>
            </div>
            <textarea
              id="report-details"
              rows={2}
              maxLength={500}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Share anything that helps admins review this quickly…"
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-surface-subtle border border-outline-input text-[13.5px] text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent resize-none leading-relaxed"
            />
          </div>

          {isAutoQuarantine ? (
            <div className="rounded-[14px] bg-status-warning/10 border border-status-warning/25 px-3.5 py-3 flex items-start gap-2.5 text-[12.5px] leading-snug text-ink">
              <ShieldAlert className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <span>
                This message will be quarantined immediately until an admin reviews it, and all admins will be emailed by Alcove Moderation.
              </span>
            </div>
          ) : (
            <p className="text-[12.5px] text-ink-secondary px-1">
              All admins will be emailed by Alcove Moderation to review this report.
            </p>
          )}

          {(!isAutoQuarantine || !alreadyBlocked) && (
            <div className="space-y-2 rounded-[14px] bg-surface-subtle border border-hairline px-3.5 py-3">
              {!isAutoQuarantine && (
                <label className="flex items-center gap-2.5 text-[13px] text-ink cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={moveToSpam}
                    onChange={(e) => setMoveToSpam(e.target.checked)}
                    className="rounded accent-accent"
                  />
                  <span>Move this message to Spam</span>
                </label>
              )}
              {!alreadyBlocked && (
                <label className="flex items-center gap-2.5 text-[13px] text-ink cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={blockThisSender}
                    onChange={(e) => setBlockThisSender(e.target.checked)}
                    className="rounded accent-accent"
                  />
                  <span>Block future mail from {message.senderEmail}</span>
                </label>
              )}
            </div>
          )}

          {error && (
            <p className="flex items-start gap-2 text-[13px] text-status-destructive">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-10 px-4 rounded-[12px] bg-surface-muted text-ink text-[14px] font-medium hover:opacity-85 transition-opacity cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-4 rounded-[12px] bg-status-destructive hover:opacity-90 text-white text-[14px] font-medium inline-flex items-center gap-2 transition-opacity cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Flag className="w-4 h-4" />
              )}
              Submit Report
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
