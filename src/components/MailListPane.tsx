import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { AvatarCircle } from './AvatarCircle';
import { formatDisplayNameFromEmails, formatRelativeTime } from '../lib/alcoveUtils';
import type { DirectoryEntry, MailFolder, MessageThread } from '../types/alcove';

interface MailListPaneProps {
  title: string;
  folderView: MailFolder | 'STARRED';
  threads: MessageThread[];
  selectedThreadId: string | null;
  currentUserEmail: string;
  directoryMap: Map<string, DirectoryEntry>;
  loading: boolean;
  onSelectThread: (thread: MessageThread) => void;
  onToggleStar: (thread: MessageThread) => void;
  onToggleRead: (thread: MessageThread) => void;
  onArchiveOrRestore: (thread: MessageThread) => void;
  onTrashOrDelete: (thread: MessageThread) => void;
}

const EMPTY_COPY: Record<MailFolder | 'STARRED', { title: string; subtitle: string }> = {
  INBOX: {
    title: 'All caught up',
    subtitle: 'Your inbox is clear. New messages will appear here in real time.',
  },
  STARRED: {
    title: 'No starred messages',
    subtitle: 'Star important conversations to keep them within easy reach.',
  },
  SENT: {
    title: 'No sent messages yet',
    subtitle: 'Messages you send to @alcovemail.com members will appear here.',
  },
  DRAFTS: {
    title: 'No drafts saved',
    subtitle: 'Unfinished messages you save will wait safely right here.',
  },
  SPAM: {
    title: 'No spam messages',
    subtitle: 'Suspicious or blocked mail will be tucked away safely here.',
  },
  ARCHIVE: {
    title: 'Archive is empty',
    subtitle: 'Archived conversations stay out of your inbox and remain searchable.',
  },
  TRASH: {
    title: 'Trash is empty',
    subtitle: 'Deleted messages live here until you remove them permanently.',
  },
};

export function MailListPane({
  title,
  folderView,
  threads,
  selectedThreadId,
  currentUserEmail,
  directoryMap,
  loading,
  onSelectThread,
  onToggleStar,
  onToggleRead,
  onArchiveOrRestore,
  onTrashOrDelete,
}: MailListPaneProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');

  const unreadCount = useMemo(
    () => threads.filter((t) => t.hasUnread).length,
    [threads]
  );

  const filteredThreads = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return threads.filter((t) => {
      if (filterMode === 'unread' && !t.hasUnread) return false;
      if (!q) return true;
      return t.messages.some(
        (m) =>
          m.subject.toLowerCase().includes(q) ||
          m.senderName.toLowerCase().includes(q) ||
          m.senderEmail.toLowerCase().includes(q) ||
          m.recipientEmails.toLowerCase().includes(q) ||
          m.body.toLowerCase().includes(q)
      );
    });
  }, [threads, filterMode, queryText]);

  const emptyState = EMPTY_COPY[folderView];
  const isTrashOrArchive =
    folderView === 'TRASH' || folderView === 'ARCHIVE' || folderView === 'SPAM';

  return (
    <section className="h-full flex flex-col bg-surface min-w-0">
      {/* Header */}
      <header className="shrink-0 px-5 pt-5 pb-3 border-b border-hairline">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-baseline gap-2.5">
            <h1 className="text-[28px] font-bold tracking-headline text-ink leading-none truncate">
              {title}
            </h1>
            {unreadCount > 0 && folderView !== 'SENT' && folderView !== 'DRAFTS' && (
              <span className="text-[13px] font-medium text-ink-secondary tabular-nums whitespace-nowrap">
                {unreadCount} unread
              </span>
            )}
          </div>

          <button
            type="button"
            aria-label={searchOpen ? 'Close search' : 'Search mail'}
            onClick={() => {
              if (searchOpen) {
                setQueryText('');
                setSearchOpen(false);
              } else {
                setSearchOpen(true);
              }
            }}
            className="w-9 h-9 rounded-[12px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer shrink-0"
          >
            {searchOpen ? <X className="w-[18px] h-[18px]" /> : <Search className="w-[18px] h-[18px]" />}
          </button>
        </div>

        {/* Collapsible rounded search pill */}
        {searchOpen && (
          <div className="mt-3 relative animate-fade-in">
            <Search className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              autoFocus
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={`Search ${title.toLowerCase()}…`}
              className="w-full h-9.5 pl-10 pr-8 rounded-full bg-surface-muted text-ink text-[14px] placeholder:text-ink-secondary focus:outline-none focus:ring-2 focus:ring-accent/35 transition-shadow"
            />
            {queryText && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQueryText('')}
                className="w-6 h-6 rounded-full flex items-center justify-center text-ink-secondary hover:text-ink absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Segmented All / Unread filter pills */}
        {folderView !== 'SENT' && folderView !== 'DRAFTS' && (
          <div className="mt-3 inline-flex items-center p-0.5 rounded-[12px] bg-surface-muted">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`h-7.5 px-3.5 rounded-[10px] text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === 'all'
                  ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('unread')}
              className={`h-7.5 px-3.5 rounded-[10px] text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === 'unread'
                  ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Unread
            </button>
          </div>
        )}
      </header>

      {/* Message List */}
      <div className="flex-1 overflow-y-auto alcove-scroll pb-24 min-[840px]:pb-6">
        {loading ? (
          <div className="px-5 py-2 space-y-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-start gap-3.5 py-4 border-b border-hairline">
                <div className="w-10 h-10 rounded-full bg-surface-muted animate-pulse shrink-0" />
                <div className="flex-1 space-y-2 pt-0.5">
                  <div className="flex justify-between gap-4">
                    <div className="h-3.5 w-32 rounded bg-surface-muted animate-pulse" />
                    <div className="h-3 w-12 rounded bg-surface-muted animate-pulse" />
                  </div>
                  <div className="h-3.5 w-3/4 rounded bg-surface-muted animate-pulse" />
                  <div className="h-3 w-full rounded bg-surface-muted animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredThreads.length === 0 ? (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center px-8 text-center">
            <div className="w-14 h-14 rounded-[18px] bg-surface-subtle border border-hairline flex items-center justify-center text-ink-secondary mb-4">
              <Inbox className="w-6 h-6 stroke-[1.6]" />
            </div>
            <h2 className="text-[17px] font-semibold tracking-title text-ink">
              {queryText ? 'No matching messages' : filterMode === 'unread' ? 'No unread messages' : emptyState.title}
            </h2>
            <p className="mt-1.5 text-[14px] text-ink-secondary max-w-[260px] leading-relaxed">
              {queryText
                ? 'Try a different sender, subject, or keyword.'
                : filterMode === 'unread'
                ? 'Switch back to All to view read conversations.'
                : emptyState.subtitle}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-hairline/0">
            {filteredThreads.map((thread) => {
              const latest = thread.latestMessage;
              const isSelected = selectedThreadId === thread.threadId;
              const displayName = formatDisplayNameFromEmails(
                latest,
                currentUserEmail,
                folderView === 'STARRED' ? latest.folder : folderView
              );
              const lookupEmail =
                folderView === 'SENT'
                  ? latest.recipientEmails.split(',')[0]?.trim() || latest.senderEmail
                  : latest.senderEmail;
              const dirEntry = directoryMap.get(lookupEmail.split('@')[0]?.toLowerCase() || '');

              return (
                <li key={thread.threadId} className="group relative">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectThread(thread)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectThread(thread);
                      }
                    }}
                    className={`w-full text-left flex items-start gap-3.5 px-5 py-3.5 transition-colors cursor-pointer relative focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${
                      isSelected
                        ? 'bg-accent-soft'
                        : 'hover:bg-surface-subtle'
                    }`}
                  >
                    {/* Subtle inset hairline */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0 right-5 left-[72px] h-[0.75px] bg-hairline group-last:hidden"
                    />

                    {/* Unread dot indicator on left edge */}
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 absolute left-2 top-[26px] transition-opacity ${
                        thread.hasUnread ? 'bg-accent opacity-100' : 'opacity-0'
                      }`}
                    />

                    <AvatarCircle
                      name={displayName}
                      email={lookupEmail}
                      colorIndex={dirEntry?.avatarColorIndex}
                      size="md"
                      className="mt-0.5"
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-[14.5px] truncate ${
                              thread.hasUnread
                                ? 'font-semibold text-ink'
                                : 'font-medium text-ink'
                            }`}
                          >
                            {displayName}
                          </span>
                          {thread.count > 1 && (
                            <span className="text-[12px] text-ink-secondary tabular-nums shrink-0">
                              {thread.count}
                            </span>
                          )}
                          {folderView === 'DRAFTS' && (
                            <span className="text-[12px] font-medium text-status-warning shrink-0">
                              Draft
                            </span>
                          )}
                        </div>
                        <span className="text-[12.5px] text-ink-secondary tabular-nums whitespace-nowrap shrink-0 group-hover:opacity-0 min-[840px]:transition-opacity">
                          {formatRelativeTime(latest.createdAt)}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-[14px] truncate ${
                            thread.hasUnread
                              ? 'font-semibold text-ink'
                              : 'font-normal text-ink'
                          }`}
                        >
                          {latest.subject || '(No subject)'}
                        </span>
                        {latest.attachmentName && (
                          <Paperclip
                            className="w-3.5 h-3.5 text-ink-secondary shrink-0"
                            aria-label="Has attachment"
                          />
                        )}
                      </div>

                      <div className="mt-0.5 flex items-end justify-between gap-2">
                        <p className="text-[13px] text-ink-secondary leading-[1.4] line-clamp-2 min-w-0">
                          {latest.snippet || (folderView === 'DRAFTS' ? 'Empty draft' : ' ')}
                        </p>
                        {folderView !== 'DRAFTS' && (
                          <button
                            type="button"
                            aria-label={thread.hasStarred ? 'Remove star' : 'Star message'}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleStar(thread);
                            }}
                            className={`p-1 -mr-1 rounded-lg transition-colors cursor-pointer shrink-0 ${
                              thread.hasStarred
                                ? 'text-status-star'
                                : 'text-ink-secondary/45 hover:text-ink-secondary'
                            }`}
                          >
                            <Star
                              className="w-4 h-4"
                              fill={thread.hasStarred ? 'currentColor' : 'none'}
                            />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Desktop hover quick actions */}
                  <div className="hidden min-[840px]:flex items-center gap-0.5 absolute right-4 top-2.5 px-1 py-0.5 rounded-[10px] bg-surface border border-hairline opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity">
                    {folderView !== 'DRAFTS' && (
                      <button
                        type="button"
                        title={isTrashOrArchive ? 'Restore to Inbox' : 'Archive'}
                        aria-label={isTrashOrArchive ? 'Restore to Inbox' : 'Archive'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onArchiveOrRestore(thread);
                        }}
                        className="w-7 h-7 rounded-[8px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
                      >
                        {isTrashOrArchive ? (
                          <ArchiveRestore className="w-3.5 h-3.5" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    {folderView !== 'DRAFTS' && (
                      <button
                        type="button"
                        title={!thread.hasUnread ? 'Mark as unread' : 'Mark as read'}
                        aria-label={thread.hasUnread ? 'Mark as read' : 'Mark as unread'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleRead(thread);
                        }}
                        className="w-7 h-7 rounded-[8px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
                      >
                        {thread.hasUnread ? (
                          <MailOpen className="w-3.5 h-3.5" />
                        ) : (
                          <Mail className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      title={folderView === 'TRASH' ? 'Delete forever' : 'Move to Trash'}
                      aria-label={folderView === 'TRASH' ? 'Delete forever' : 'Move to Trash'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onTrashOrDelete(thread);
                      }}
                      className="w-7 h-7 rounded-[8px] flex items-center justify-center text-ink-secondary hover:text-status-destructive hover:bg-status-destructive/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
