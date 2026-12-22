import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Inbox,
  Mail,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { AvatarCircle } from './AvatarCircle';
import {
  formatFullDateTime,
  formatRelativeTime,
  timestampToMillis,
} from '../lib/alcoveUtils';
import { db, extractFriendlyFirestoreMessage } from '../lib/firebase';
import type { MailMessage, UserProfile } from '../types/alcove';

interface AdminMailboxViewerModalProps {
  member: UserProfile;
  onClose: () => void;
  onQuarantineMessage?: (message: MailMessage) => void;
}

type AuditFilter = 'ALL' | 'INBOX' | 'SENT' | 'OTHER';

const FOLDER_LABEL: Record<string, string> = {
  INBOX: 'Received',
  SENT: 'Sent',
  DRAFTS: 'Draft',
  SPAM: 'Spam',
  ARCHIVE: 'Archived',
  TRASH: 'Trash',
};

export function AdminMailboxViewerModal({
  member,
  onClose,
  onQuarantineMessage,
}: AdminMailboxViewerModalProps) {
  const [messages, setMessages] = useState<MailMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<AuditFilter>('ALL');
  const [searchText, setSearchText] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = query(
        collection(db, 'mailboxes', member.userId, 'messages'),
        limit(250)
      );
      const snap = await getDocs(q);
      const list = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MailMessage, 'id'>),
        }))
        .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
      setMessages(list);
      setSelectedId((prev) =>
        prev && list.some((m) => m.id === prev) ? prev : null
      );
    } catch (err) {
      setError(extractFriendlyFirestoreMessage(err));
    } finally {
      setLoading(false);
    }
  }, [member.userId]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const counts = useMemo(() => {
    const inbox = messages.filter((m) => m.folder === 'INBOX').length;
    const sent = messages.filter((m) => m.folder === 'SENT').length;
    const other = messages.length - inbox - sent;
    return { all: messages.length, inbox, sent, other };
  }, [messages]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return messages.filter((m) => {
      if (filter === 'INBOX' && m.folder !== 'INBOX') return false;
      if (filter === 'SENT' && m.folder !== 'SENT') return false;
      if (filter === 'OTHER' && (m.folder === 'INBOX' || m.folder === 'SENT')) return false;
      if (!q) return true;
      return (
        m.subject.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        m.senderEmail.toLowerCase().includes(q) ||
        m.recipientEmails.toLowerCase().includes(q) ||
        m.ccEmails.toLowerCase().includes(q) ||
        m.body.toLowerCase().includes(q)
      );
    });
  }, [messages, filter, searchText]);

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedId) || null,
    [messages, selectedId]
  );

  const tabs: { id: AuditFilter; label: string; count: number }[] = [
    { id: 'ALL', label: 'All', count: counts.all },
    { id: 'INBOX', label: 'Received', count: counts.inbox },
    { id: 'SENT', label: 'Sent', count: counts.sent },
    { id: 'OTHER', label: 'Other', count: counts.other },
  ];

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/45 backdrop-blur-[2px] flex items-end min-[840px]:items-center justify-center p-0 min-[840px]:p-6 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Mail history for ${member.displayName}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full min-[840px]:max-w-[1040px] h-[94dvh] min-[840px]:h-[min(760px,88vh)] rounded-t-[26px] min-[840px]:rounded-[26px] bg-surface border border-hairline flex flex-col overflow-hidden animate-sheet-in"
      >
        {/* Header */}
        <header className="shrink-0 px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AvatarCircle
              name={member.displayName}
              email={member.email}
              colorIndex={member.avatarColorIndex}
              size="sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[16px] font-semibold tracking-title text-ink truncate">
                  {member.displayName}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-surface-muted text-[11px] font-medium text-ink-secondary whitespace-nowrap">
                  Read-only
                </span>
              </div>
              <p className="text-[12.5px] text-ink-secondary truncate">{member.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadMessages()}
              disabled={loading}
              aria-label="Refresh messages"
              title="Refresh messages"
              className="w-9 h-9 rounded-[12px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-9 h-9 rounded-[12px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Filter & Search Bar */}
        <div className="shrink-0 px-5 py-3 border-b border-hairline bg-surface-subtle/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center p-0.5 rounded-[12px] bg-surface-muted self-start overflow-x-auto max-w-full">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                  setSelectedId(null);
                }}
                className={`h-7.5 px-3 rounded-[10px] text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[11.5px] text-ink-secondary tabular-nums">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative sm:w-[260px]">
            <Search className="w-3.5 h-3.5 text-ink-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search mail…"
              className="w-full h-8.5 pl-9 pr-3 rounded-full bg-surface-muted text-[13.5px] text-ink placeholder:text-ink-secondary focus:outline-none focus:ring-2 focus:ring-accent/35"
            />
          </div>
        </div>

        {/* Body split-pane */}
        <div className="flex-1 min-h-0 grid grid-cols-1 min-[840px]:grid-cols-[minmax(300px,42%)_1fr] overflow-hidden">
          {/* Message List */}
          <div
            className={`min-h-0 overflow-y-auto alcove-scroll border-r border-hairline bg-surface ${
              selectedMessage ? 'hidden min-[840px]:block' : 'block'
            }`}
          >
            {loading ? (
              <div className="p-4 space-y-3">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="space-y-2 py-2 border-b border-hairline">
                    <div className="h-3 w-28 rounded bg-surface-muted animate-pulse" />
                    <div className="h-3.5 w-3/4 rounded bg-surface-muted animate-pulse" />
                    <div className="h-3 w-full rounded bg-surface-muted animate-pulse" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="p-8 text-center">
                <AlertCircle className="w-6 h-6 text-status-destructive mx-auto mb-2.5" />
                <p className="text-[14px] text-status-destructive">{error}</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center p-8 text-center">
                <div className="w-12 h-12 rounded-[16px] bg-surface-subtle border border-hairline flex items-center justify-center text-ink-secondary mb-3">
                  <Inbox className="w-5 h-5" />
                </div>
                <p className="text-[15px] font-medium text-ink">No messages found</p>
                <p className="mt-1 text-[13px] text-ink-secondary">
                  {searchText
                    ? 'Try a different keyword.'
                    : 'This mailbox has no emails in this view.'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {filtered.map((msg) => {
                  const isSent = msg.folder === 'SENT';
                  const isSelected = msg.id === selectedId;
                  return (
                    <li key={msg.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(msg.id)}
                        className={`w-full px-4 py-3.5 text-left transition-colors cursor-pointer ${
                          isSelected ? 'bg-accent-soft' : 'hover:bg-surface-subtle'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-ink-secondary">
                            {isSent ? (
                              <Send className="w-3 h-3 text-accent" />
                            ) : (
                              <Inbox className="w-3 h-3 text-status-success" />
                            )}
                            {FOLDER_LABEL[msg.folder] || msg.folder}
                          </span>
                          <span className="text-[12px] text-ink-secondary tabular-nums whitespace-nowrap">
                            {formatRelativeTime(msg.createdAt)}
                          </span>
                        </div>
                        <div className="mt-1 text-[13px] text-ink-secondary truncate">
                          {isSent
                            ? `To: ${msg.recipientEmails || '—'}`
                            : `From: ${msg.senderName || msg.senderEmail}`}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span className="text-[14px] font-semibold text-ink truncate">
                            {msg.subject || '(No subject)'}
                          </span>
                          {msg.attachmentName && (
                            <Paperclip className="w-3 h-3 text-ink-secondary shrink-0" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-ink-secondary truncate">
                          {msg.snippet || '(No content)'}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Message Detail */}
          <div
            className={`min-h-0 overflow-y-auto alcove-scroll bg-canvas p-5 min-[840px]:p-7 ${
              selectedMessage ? 'block' : 'hidden min-[840px]:flex min-[840px]:items-center min-[840px]:justify-center'
            }`}
          >
            {!selectedMessage ? (
              <div className="text-center px-6">
                <div className="w-12 h-12 rounded-[16px] bg-surface border border-hairline flex items-center justify-center text-ink-secondary mx-auto mb-3">
                  <Mail className="w-5 h-5" />
                </div>
                <p className="text-[15px] font-medium text-ink">Select a message</p>
                <p className="mt-1 text-[13.5px] text-ink-secondary">
                  Choose an email on the left to inspect its full contents.
                </p>
              </div>
            ) : (
              <div className="max-w-2xl mx-auto">
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="min-[840px]:hidden mb-4 h-8.5 px-2.5 -ml-1.5 rounded-[10px] inline-flex items-center gap-1 text-[13.5px] font-medium text-accent hover:bg-accent-soft cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>

                <article className="rounded-[20px] bg-surface border border-hairline overflow-hidden">
                  <div className="px-6 pt-5 pb-4">
                    <div className="flex items-center gap-2 text-[12px] font-medium text-ink-secondary mb-2">
                      <span>{FOLDER_LABEL[selectedMessage.folder] || selectedMessage.folder}</span>
                      {selectedMessage.isAutoReply && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Auto-reply</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {formatFullDateTime(selectedMessage.createdAt)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h3 className="text-[22px] font-bold tracking-headline text-ink leading-snug">
                        {selectedMessage.subject || '(No subject)'}
                      </h3>
                      {onQuarantineMessage &&
                        selectedMessage.folder !== 'DRAFTS' &&
                        selectedMessage.senderUid !== 'alcove-system' && (
                          <button
                            type="button"
                            onClick={() => onQuarantineMessage(selectedMessage)}
                            className="h-8.5 px-3 rounded-[10px] bg-status-destructive/12 hover:bg-status-destructive/20 text-status-destructive text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Quarantine from All
                          </button>
                        )}
                    </div>
                  </div>

                  <div className="mx-6 mb-5 px-4 py-3 rounded-[12px] bg-surface-subtle text-[13px] text-ink-secondary space-y-1">
                    <div className="flex gap-2">
                      <span className="w-10 shrink-0 font-medium">From</span>
                      <span className="text-ink break-all">
                        {selectedMessage.senderName} &lt;{selectedMessage.senderEmail}&gt;
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <span className="w-10 shrink-0 font-medium">To</span>
                      <span className="text-ink break-all">
                        {selectedMessage.recipientEmails || '—'}
                      </span>
                    </div>
                    {selectedMessage.ccEmails && (
                      <div className="flex gap-2">
                        <span className="w-10 shrink-0 font-medium">Cc</span>
                        <span className="text-ink break-all">{selectedMessage.ccEmails}</span>
                      </div>
                    )}
                  </div>

                  <div className="px-6 pb-6">
                    <div className="mail-body-prose whitespace-pre-wrap break-words">
                      {selectedMessage.body || '(Empty message)'}
                    </div>

                    {selectedMessage.attachmentName && (
                      <div className="mt-5 pt-4 border-t border-hairline">
                        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[12px] bg-surface-subtle border border-hairline text-[13px] text-ink font-medium">
                          <Paperclip className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
                          <span className="truncate">{selectedMessage.attachmentName}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
