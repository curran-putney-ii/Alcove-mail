import {
  Archive,
  ChevronRight,
  FileText,
  Inbox,
  Send,
  ShieldAlert,
  Star,
  Trash2,
} from 'lucide-react';
import { AvatarCircle } from './AvatarCircle';
import type { MailFolder, UserProfile } from '../types/alcove';

interface FoldersScreenProps {
  profile: UserProfile;
  counts: {
    inboxUnread: number;
    inboxTotal: number;
    starred: number;
    sent: number;
    drafts: number;
    spam: number;
    archive: number;
    trash: number;
  };
  onOpenFolder: (folder: MailFolder | 'STARRED') => void;
}

export function FoldersScreen({ profile, counts, onOpenFolder }: FoldersScreenProps) {
  const rows: {
    id: MailFolder | 'STARRED';
    label: string;
    icon: typeof Inbox;
    count: number;
    highlight?: boolean;
  }[] = [
    {
      id: 'INBOX',
      label: 'Inbox',
      icon: Inbox,
      count: counts.inboxUnread > 0 ? counts.inboxUnread : counts.inboxTotal,
      highlight: counts.inboxUnread > 0,
    },
    { id: 'STARRED', label: 'Starred', icon: Star, count: counts.starred },
    { id: 'SENT', label: 'Sent', icon: Send, count: counts.sent },
    { id: 'DRAFTS', label: 'Drafts', icon: FileText, count: counts.drafts },
    { id: 'SPAM', label: 'Spam', icon: ShieldAlert, count: counts.spam },
    { id: 'ARCHIVE', label: 'Archive', icon: Archive, count: counts.archive },
    { id: 'TRASH', label: 'Trash', icon: Trash2, count: counts.trash },
  ];

  return (
    <section className="h-full overflow-y-auto alcove-scroll bg-canvas px-5 py-6 min-[840px]:px-10 min-[840px]:py-9 pb-24 min-[840px]:pb-10">
      <div className="max-w-xl mx-auto">
        <h1 className="text-[30px] font-bold tracking-headline text-ink leading-tight">
          Folders
        </h1>

        {/* Profile summary card */}
        <div className="mt-5 rounded-[20px] bg-surface border border-hairline p-5 flex items-center gap-4">
          <AvatarCircle
            name={profile.displayName}
            email={profile.email}
            colorIndex={profile.avatarColorIndex}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold tracking-title text-ink truncate">
              {profile.displayName}
            </h2>
            <p className="text-[14px] text-ink-secondary truncate mt-0.5">
              {profile.email}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-surface-muted text-[12px] font-medium text-ink-secondary whitespace-nowrap shrink-0">
            {profile.role === 'ADMIN' ? 'Admin' : 'Member'}
          </span>
        </div>

        {/* iOS-grouped folders card */}
        <div className="mt-6 rounded-[20px] bg-surface border border-hairline overflow-hidden divide-y divide-hairline">
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <button
                key={row.id}
                type="button"
                onClick={() => onOpenFolder(row.id)}
                className="w-full px-5 py-3.5 flex items-center gap-3.5 text-left hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-[10px] bg-surface-muted flex items-center justify-center text-ink shrink-0">
                  <Icon className="w-[17px] h-[17px] stroke-[1.8]" />
                </div>
                <span className="flex-1 text-[15px] font-medium text-ink">
                  {row.label}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[12.5px] font-medium tabular-nums whitespace-nowrap ${
                    row.highlight
                      ? 'bg-accent text-white'
                      : 'bg-surface-muted text-ink-secondary'
                  }`}
                >
                  {row.count}
                </span>
                <ChevronRight className="w-4 h-4 text-ink-secondary/60 shrink-0" />
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
