import { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Forward,
  Mail,
  MailOpen,
  Paperclip,
  Reply,
  ReplyAll,
  Star,
  Trash2,
} from 'lucide-react';
import { AvatarCircle } from './AvatarCircle';
import { formatFullDateTime, formatRelativeTime } from '../lib/alcoveUtils';
import type { DirectoryEntry, MailFolder, MailMessage, MessageThread } from '../types/alcove';

interface MessageReaderPaneProps {
  thread: MessageThread | null;
  folderView: MailFolder | 'STARRED';
  directoryMap: Map<string, DirectoryEntry>;
  onBack: () => void;
  onToggleStar: (thread: MessageThread) => void;
  onToggleRead: (thread: MessageThread) => void;
  onArchiveOrRestore: (thread: MessageThread) => void;
  onTrashOrDelete: (thread: MessageThread) => void;
  onReply: (message: MailMessage) => void;
  onReplyAll: (message: MailMessage) => void;
  onForward: (message: MailMessage) => void;
}

export function MessageReaderPane({
  thread,
  folderView,
  directoryMap,
  onBack,
  onToggleStar,
  onToggleRead,
  onArchiveOrRestore,
  onTrashOrDelete,
  onReply,
  onReplyAll,
  onForward,
}: MessageReaderPaneProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!thread) {
      setExpandedIds(new Set());
      return;
    }
    const latest = thread.messages[thread.messages.length - 1];
    setExpandedIds(latest ? new Set([latest.id]) : new Set());
  }, [thread?.threadId, thread?.count]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  if (!thread) {
    return (
      <section className="hidden min-[840px]:flex h-full flex-col items-center justify-center bg-canvas px-10 text-center">
        <div className="w-14 h-14 rounded-[18px] bg-surface border border-hairline flex items-center justify-center text-ink-secondary mb-4">
          <Mail className="w-6 h-6 stroke-[1.5]" />
        </div>
        <h2 className="text-[17px] font-semibold tracking-title text-ink">No message selected</h2>
        <p className="mt-1.5 text-[14px] text-ink-secondary max-w-[260px] leading-relaxed">
          Select a conversation from the list to read it here.
        </p>
      </section>
    );
  }

  const latest = thread.latestMessage;
  const isTrashOrArchive = folderView === 'TRASH' || folderView === 'ARCHIVE' || latest.folder === 'TRASH' || latest.folder === 'ARCHIVE';
  const isTrash = folderView === 'TRASH' || latest.folder === 'TRASH';

  return (
    <section className="h-full flex flex-col bg-canvas min-w-0 animate-fade-in">
      {/* Minimal top toolbar */}
      <header className="shrink-0 h-14 px-4 min-[840px]:px-6 bg-canvas border-b border-hairline flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to list"
            className="min-[840px]:hidden h-9 px-2.5 -ml-1.5 rounded-[12px] inline-flex items-center gap-1 text-[14px] font-medium text-accent hover:bg-accent-soft transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            title={isTrashOrArchive ? 'Restore to Inbox' : 'Archive'}
            aria-label={isTrashOrArchive ? 'Restore to Inbox' : 'Archive'}
            onClick={() => onArchiveOrRestore(thread)}
            className="w-9 h-9 rounded-[12px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
          >
            {isTrashOrArchive ? (
              <ArchiveRestore className="w-[18px] h-[18px]" />
            ) : (
              <Archive className="w-[18px] h-[18px]" />
            )}
          </button>

          <button
            type="button"
            title={thread.hasUnread ? 'Mark as read' : 'Mark as unread'}
            aria-label={thread.hasUnread ? 'Mark as read' : 'Mark as unread'}
            onClick={() => onToggleRead(thread)}
            className="w-9 h-9 rounded-[12px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
          >
            {thread.hasUnread ? (
              <MailOpen className="w-[18px] h-[18px]" />
            ) : (
              <Mail className="w-[18px] h-[18px]" />
            )}
          </button>

          <button
            type="button"
            title={thread.hasStarred ? 'Remove star' : 'Star conversation'}
            aria-label={thread.hasStarred ? 'Remove star' : 'Star conversation'}
            onClick={() => onToggleStar(thread)}
            className={`w-9 h-9 rounded-[12px] flex items-center justify-center transition-colors cursor-pointer hover:bg-surface-muted ${
              thread.hasStarred ? 'text-status-star' : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <Star
              className="w-[18px] h-[18px]"
              fill={thread.hasStarred ? 'currentColor' : 'none'}
            />
          </button>

          <button
            type="button"
            title={isTrash ? 'Delete forever' : 'Move to Trash'}
            aria-label={isTrash ? 'Delete forever' : 'Move to Trash'}
            onClick={() => onTrashOrDelete(thread)}
            className="w-9 h-9 rounded-[12px] flex items-center justify-center text-ink-secondary hover:text-status-destructive hover:bg-status-destructive/10 transition-colors cursor-pointer"
          >
            <Trash2 className="w-[18px] h-[18px]" />
          </button>
        </div>
      </header>

      {/* Scrollable thread content */}
      <div className="flex-1 overflow-y-auto alcove-scroll px-5 py-6 min-[840px]:px-8 min-[840px]:py-7">
        <div className="max-w-3xl mx-auto">
          {/* Subject headline */}
          <div className="mb-6">
            <h1 className="text-[24px] min-[840px]:text-[28px] font-bold tracking-headline text-ink leading-[1.2] [text-wrap:balance]">
              {latest.subject || '(No subject)'}
            </h1>
            <p className="mt-2 text-[13px] text-ink-secondary tabular-nums">
              {thread.count === 1 ? '1 message' : `${thread.count} messages in thread`}
            </p>
          </div>

          {/* Stacked rounded message cards */}
          <div className="space-y-3.5">
            {thread.messages.map((msg, idx) => {
              const isExpanded = expandedIds.has(msg.id) || thread.messages.length === 1;
              const isLast = idx === thread.messages.length - 1;
              const senderHandle = msg.senderEmail.split('@')[0]?.toLowerCase() || '';
              const dirEntry = directoryMap.get(senderHandle);

              if (!isExpanded) {
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => toggleExpand(msg.id)}
                    className="w-full text-left rounded-[20px] bg-surface border border-hairline px-5 py-4 flex items-center gap-3.5 hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <AvatarCircle
                      name={msg.senderName}
                      email={msg.senderEmail}
                      colorIndex={dirEntry?.avatarColorIndex}
                      size="sm"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[14px] font-semibold text-ink truncate">
                          {msg.senderName}
                        </span>
                        <span className="text-[12.5px] text-ink-secondary tabular-nums whitespace-nowrap shrink-0">
                          {formatRelativeTime(msg.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[13px] text-ink-secondary truncate">
                        {msg.snippet || '(No content)'}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-ink-secondary shrink-0" />
                  </button>
                );
              }

              return (
                <article
                  key={msg.id}
                  className="rounded-[20px] bg-surface border border-hairline overflow-hidden"
                >
                  {/* Card header */}
                  <div
                    onClick={() => {
                      if (!isLast && thread.messages.length > 1) toggleExpand(msg.id);
                    }}
                    className={`px-6 pt-5 pb-4 flex items-start gap-3.5 ${
                      !isLast && thread.messages.length > 1 ? 'cursor-pointer hover:bg-surface-subtle/50 transition-colors' : ''
                    }`}
                  >
                    <AvatarCircle
                      name={msg.senderName}
                      email={msg.senderEmail}
                      colorIndex={dirEntry?.avatarColorIndex}
                      size="md"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between gap-3">
                        <h2 className="text-[15.5px] font-semibold tracking-title text-ink truncate">
                          {msg.senderName}
                        </h2>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[12.5px] text-ink-secondary tabular-nums whitespace-nowrap">
                            {formatRelativeTime(msg.createdAt)}
                          </span>
                          {!isLast && thread.messages.length > 1 && (
                            <ChevronDown className="w-4 h-4 text-ink-secondary" />
                          )}
                        </div>
                      </div>
                      <p className="text-[13px] text-ink-secondary truncate">
                        {msg.senderEmail}
                      </p>
                    </div>
                  </div>

                  {/* Soft rounded To / Cc / timestamp metadata strip */}
                  <div className="mx-6 mb-5 px-4 py-2.5 rounded-[12px] bg-surface-subtle text-[12.5px] text-ink-secondary space-y-1">
                    <div className="flex gap-2">
                      <span className="w-9 shrink-0 font-medium text-ink-secondary">To</span>
                      <span className="text-ink break-all">{msg.recipientEmails || '—'}</span>
                    </div>
                    {msg.ccEmails && (
                      <div className="flex gap-2">
                        <span className="w-9 shrink-0 font-medium text-ink-secondary">Cc</span>
                        <span className="text-ink break-all">{msg.ccEmails}</span>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <span className="w-9 shrink-0 font-medium text-ink-secondary">Date</span>
                      <span className="tabular-nums">{formatFullDateTime(msg.createdAt)}</span>
                    </div>
                  </div>

                  {/* Spacious readable email body */}
                  <div className="px-6 pb-6">
                    <div className="mail-body-prose whitespace-pre-wrap break-words max-w-[68ch]">
                      {msg.body || '(Empty message)'}
                    </div>

                    {msg.attachmentName && (
                      <div className="mt-5 pt-4 border-t border-hairline">
                        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[12px] bg-surface-subtle border border-hairline text-[13px] text-ink font-medium max-w-full">
                          <Paperclip className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
                          <span className="truncate">{msg.attachmentName}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sticky bottom action bar */}
      <footer className="shrink-0 px-5 min-[840px]:px-8 py-3 bg-surface border-t border-hairline">
        <div className="max-w-3xl mx-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => onReply(latest)}
            className="h-10 px-4 rounded-[12px] bg-accent hover:bg-accent-hover text-white text-[14px] font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Reply className="w-4 h-4" />
            Reply
          </button>
          <button
            type="button"
            onClick={() => onReplyAll(latest)}
            className="h-10 px-4 rounded-[12px] bg-surface-muted hover:opacity-85 text-ink text-[14px] font-medium inline-flex items-center gap-2 transition-opacity cursor-pointer whitespace-nowrap"
          >
            <ReplyAll className="w-4 h-4" />
            Reply All
          </button>
          <button
            type="button"
            onClick={() => onForward(latest)}
            className="h-10 px-4 rounded-[12px] bg-surface-muted hover:opacity-85 text-ink text-[14px] font-medium inline-flex items-center gap-2 transition-opacity cursor-pointer whitespace-nowrap"
          >
            <Forward className="w-4 h-4" />
            Forward
          </button>
        </div>
      </footer>
    </section>
  );
}
