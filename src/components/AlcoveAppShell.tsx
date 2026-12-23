import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import {
  Check,
  ChevronsUpDown,
  Folder,
  Inbox,
  Pencil,
  Plus,
  Settings,
  Shield,
  Star,
} from 'lucide-react';
import { AddAccountModal } from './AddAccountModal';
import { AlcoveLogo } from './AlcoveLogo';
import { AvatarCircle } from './AvatarCircle';
import { MailListPane } from './MailListPane';
import { MessageReaderPane } from './MessageReaderPane';
import { ComposeModal } from './ComposeModal';
import { FoldersScreen } from './FoldersScreen';
import { AdminConsoleScreen } from './AdminConsoleScreen';
import { ReportPhishingModal } from './ReportPhishingModal';
import { SettingsScreen } from './SettingsScreen';
import { PWAInstallButton } from './PWAInstallButton';
import { ConfirmDialog } from './ConfirmDialog';
import { Toast, type ToastMessage } from './Toast';
import {
  batchUpdateMessages,
  blockSender,
  completeDomainQuarantinePull,
  DEFAULT_MAILBOX_PREFERENCES,
  deleteMessagesForever,
  formatWithSignature,
  MODERATION_SENDER_UID,
  recordAutoReplySent,
  sendMailMessage,
  shouldSendAutoReply,
  syncAdminDirectoryRole,
  unblockSender,
} from '../lib/alcoveService';
import {
  db,
  extractFriendlyFirestoreMessage,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  formatFullDateTime,
  groupMessagesIntoThreads,
  timestampToMillis,
} from '../lib/alcoveUtils';
import type {
  BlockedSender,
  ComposeInitialState,
  DirectoryEntry,
  EmailTemplate,
  InviteRecord,
  MailboxPreferences,
  MailFolder,
  MailMessage,
  MessageThread,
  NavSection,
  QuarantineItem,
  SafetyReport,
  UserProfile,
} from '../types/alcove';

interface AlcoveAppShellProps {
  profile: UserProfile;
  accounts: UserProfile[];
  authUid: string;
  authEmail: string;
  onSwitchAccount: (accountId: string) => void;
  onAccountCreated: (account: UserProfile) => void;
}

const FOLDER_TITLES: Record<MailFolder | 'STARRED', string> = {
  INBOX: 'Inbox',
  STARRED: 'Starred',
  SENT: 'Sent',
  DRAFTS: 'Drafts',
  SPAM: 'Spam',
  ARCHIVE: 'Archive',
  TRASH: 'Trash',
};

export function AlcoveAppShell({
  profile,
  accounts,
  authUid,
  authEmail,
  onSwitchAccount,
  onAccountCreated,
}: AlcoveAppShellProps) {
  const uid = profile.userId;
  const isAdmin = profile.role === 'ADMIN';

  const [navSection, setNavSection] = useState<NavSection>('MAIL');
  const [activeFolder, setActiveFolder] = useState<MailFolder>('INBOX');
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [addAccountOpen, setAddAccountOpen] = useState(false);

  // Reset transient view state when switching between linked mailboxes
  useEffect(() => {
    setSelectedThreadId(null);
    setComposeState(null);
    setDeleteConfirmThread(null);
    setSwitcherOpen(false);
    setNavSection((prev) => (prev === 'ADMIN' && !isAdmin ? 'MAIL' : prev));
  }, [uid, isAdmin]);

  const [messages, setMessages] = useState<MailMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [directory, setDirectory] = useState<DirectoryEntry[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<InviteRecord[]>([]);
  const [safetyReports, setSafetyReports] = useState<SafetyReport[]>([]);
  const [quarantineItems, setQuarantineItems] = useState<QuarantineItem[]>([]);
  const [preferences, setPreferences] = useState<MailboxPreferences>(DEFAULT_MAILBOX_PREFERENCES);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [blockedSenders, setBlockedSenders] = useState<BlockedSender[]>([]);
  const autoReplyAttemptedRef = useRef<Set<string>>(new Set());
  const spamFilteredRef = useRef<Set<string>>(new Set());
  const autoPullAttemptedRef = useRef<Set<string>>(new Set());

  const [composeState, setComposeState] = useState<ComposeInitialState | null>(null);
  const [reportTargetMsg, setReportTargetMsg] = useState<MailMessage | null>(null);
  const [deleteConfirmThread, setDeleteConfirmThread] = useState<MessageThread | null>(null);
  const [deletingThread, setDeletingThread] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'default') => {
    setToast({ id: Date.now(), text, tone });
  }, []);

  // Real-time mailbox listener
  useEffect(() => {
    setMessagesLoading(true);
    const path = `mailboxes/${uid}/messages`;
    const q = query(collection(db, 'mailboxes', uid, 'messages'), limit(250));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<MailMessage, 'id'>),
        }));
        setMessages(docs);
        setMessagesLoading(false);
      },
      (error) => {
        setMessagesLoading(false);
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsubscribe;
  }, [uid]);

  // Real-time mailbox preferences (signature & auto-reply) and templates
  useEffect(() => {
    autoReplyAttemptedRef.current = new Set();

    const unsubPrefs = onSnapshot(
      doc(db, 'mailboxes', uid, 'settings', 'preferences'),
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data() as Partial<MailboxPreferences>;
          setPreferences({
            signatureEnabled: Boolean(data.signatureEnabled),
            signatureText: data.signatureText || '',
            autoReplyEnabled: Boolean(data.autoReplyEnabled),
            autoReplySubject: data.autoReplySubject || '',
            autoReplyBody: data.autoReplyBody || '',
            autoReplyEnabledAt: data.autoReplyEnabledAt || null,
            updatedAt: data.updatedAt || null,
          });
        } else {
          setPreferences(DEFAULT_MAILBOX_PREFERENCES);
        }
      },
      (error) => {
        console.warn('Preferences listener warning:', extractFriendlyFirestoreMessage(error));
      }
    );

    const unsubTemplates = onSnapshot(
      query(collection(db, 'mailboxes', uid, 'templates'), limit(100)),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<EmailTemplate, 'id'>),
          }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setTemplates(list);
      },
      (error) => {
        console.warn('Templates listener warning:', extractFriendlyFirestoreMessage(error));
      }
    );

    const unsubBlocked = onSnapshot(
      query(collection(db, 'mailboxes', uid, 'blocked'), limit(200)),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<BlockedSender, 'id'>),
          }))
          .sort((a, b) => a.senderEmail.localeCompare(b.senderEmail));
        setBlockedSenders(list);
      },
      (error) => {
        console.warn('Blocked senders listener warning:', extractFriendlyFirestoreMessage(error));
      }
    );

    return () => {
      unsubPrefs();
      unsubTemplates();
      unsubBlocked();
    };
  }, [uid]);

  const blockedEmails = useMemo(() => {
    const set = new Set<string>();
    for (const entry of blockedSenders) {
      set.add(entry.senderEmail.trim().toLowerCase());
    }
    return set;
  }, [blockedSenders]);

  // Auto-filter incoming INBOX messages from blocked senders straight to SPAM
  useEffect(() => {
    if (messagesLoading || blockedEmails.size === 0) return;
    const toSpamIds = messages
      .filter((msg) => {
        if (msg.folder !== 'INBOX') return false;
        if (spamFilteredRef.current.has(msg.id)) return false;
        return blockedEmails.has((msg.senderEmail || '').trim().toLowerCase());
      })
      .map((m) => m.id);

    if (toSpamIds.length === 0) return;
    for (const id of toSpamIds) spamFilteredRef.current.add(id);
    void batchUpdateMessages(uid, toSpamIds, { folder: 'SPAM' }).catch((err) => {
      console.warn('Blocked sender auto-filter warning:', extractFriendlyFirestoreMessage(err));
    });
  }, [messages, messagesLoading, blockedEmails, uid]);

  // Automatic reply responder (fires once per sender per 24h while Alcove is open)
  useEffect(() => {
    if (!preferences.autoReplyEnabled || !preferences.autoReplyBody.trim()) return;
    if (messagesLoading) return;

    const enabledAtMs = timestampToMillis(preferences.autoReplyEnabledAt);
    const eligible = messages.filter((msg) => {
      if (autoReplyAttemptedRef.current.has(msg.id)) return false;
      if (msg.folder !== 'INBOX' || msg.read || msg.isAutoReply) return false;
      if (msg.senderUid === 'alcove-system' || msg.senderUid === MODERATION_SENDER_UID) return false;
      if (msg.senderEmail.toLowerCase() === profile.email.toLowerCase()) return false;
      if (blockedEmails.has(msg.senderEmail.trim().toLowerCase())) return false;
      const msgMs = timestampToMillis(msg.createdAt);
      if (!msgMs) return false;
      if (enabledAtMs > 0 && msgMs < enabledAtMs) return false;
      return true;
    });

    if (eligible.length === 0) return;

    let cancelled = false;
    void (async () => {
      for (const msg of eligible) {
        if (cancelled) return;
        autoReplyAttemptedRef.current.add(msg.id);
        const allowed = await shouldSendAutoReply(uid, msg.senderEmail);
        if (!allowed || cancelled) continue;

        await recordAutoReplySent(uid, msg.senderEmail);
        const replySubject =
          preferences.autoReplySubject.trim() ||
          (msg.subject.toLowerCase().startsWith('re:') ? msg.subject : `Re: ${msg.subject}`);
        const replyBody = formatWithSignature(preferences.autoReplyBody, preferences);

        try {
          await sendMailMessage({
            sender: profile,
            toInput: msg.senderEmail,
            ccInput: '',
            subject: replySubject,
            body: replyBody,
            threadId: msg.threadId,
            isAutoReply: true,
          });
          notify(`Auto-replied to ${msg.senderName || msg.senderEmail}`);
        } catch (err) {
          console.warn('Auto-reply failed:', extractFriendlyFirestoreMessage(err));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [messages, messagesLoading, preferences, profile, uid, blockedEmails, notify]);

  // Real-time directory listener for autocomplete and avatar colors
  useEffect(() => {
    const q = query(collection(db, 'directory'), limit(200));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const entries = snapshot.docs
          .map((d) => d.data() as DirectoryEntry)
          .sort((a, b) => a.displayName.localeCompare(b.displayName));
        setDirectory(entries);
      },
      (error) => {
        console.warn('Directory listener warning:', extractFriendlyFirestoreMessage(error));
      }
    );
    return unsubscribe;
  }, [uid]);

  // Admin-only listeners for /users, /invites, /safetyReports, and /quarantine
  useEffect(() => {
    if (!isAdmin) {
      setMembers([]);
      setInvites([]);
      setSafetyReports([]);
      setQuarantineItems([]);
      return;
    }

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(200)),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => d.data() as UserProfile)
          .sort((a, b) => a.displayName.localeCompare(b.displayName));
        setMembers(list);
      },
      (error) => {
        console.warn('Admin users listener warning:', extractFriendlyFirestoreMessage(error));
      }
    );

    const unsubInvites = onSnapshot(
      query(collection(db, 'invites'), limit(200)),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({
            code: d.id,
            ...(d.data() as Omit<InviteRecord, 'code'>),
          }))
          .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
        setInvites(list);
      },
      (error) => {
        console.warn('Admin invites listener warning:', extractFriendlyFirestoreMessage(error));
      }
    );

    const unsubReports = onSnapshot(
      query(collection(db, 'safetyReports'), limit(200)),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SafetyReport, 'id'>),
          }))
          .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
        setSafetyReports(list);
      },
      (error) => {
        console.warn('Admin safety reports listener warning:', extractFriendlyFirestoreMessage(error));
      }
    );

    const unsubQuarantine = onSnapshot(
      query(collection(db, 'quarantine'), limit(200)),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<QuarantineItem, 'id'>),
          }))
          .sort((a, b) => timestampToMillis(b.quarantinedAt) - timestampToMillis(a.quarantinedAt));
        setQuarantineItems(list);
      },
      (error) => {
        console.warn('Admin quarantine listener warning:', extractFriendlyFirestoreMessage(error));
      }
    );

    return () => {
      unsubUsers();
      unsubInvites();
      unsubReports();
      unsubQuarantine();
    };
  }, [isAdmin, uid]);

  // Ensure active admin accounts have role: 'ADMIN' on their /directory entry so moderation alerts reach them
  useEffect(() => {
    if (!isAdmin || !profile.active) return;
    void syncAdminDirectoryRole(profile);
  }, [isAdmin, profile]);

  // Complete domain-wide quarantine sweep for any report flagged autoPullPending
  useEffect(() => {
    if (!isAdmin || members.length === 0 || safetyReports.length === 0) return;

    const pending = safetyReports.filter(
      (r) =>
        r.autoPullPending &&
        Boolean(r.quarantineId) &&
        !autoPullAttemptedRef.current.has(r.id)
    );
    if (pending.length === 0) return;

    let cancelled = false;
    void (async () => {
      for (const r of pending) {
        if (cancelled || !r.quarantineId) return;
        autoPullAttemptedRef.current.add(r.id);
        try {
          const extraCount = await completeDomainQuarantinePull({
            report: {
              id: r.id,
              quarantineId: r.quarantineId,
              threadId: r.threadId,
              messageId: r.messageId,
              reportedSenderEmail: r.reportedSenderEmail,
              reportedSenderName: r.reportedSenderName,
              reportedSenderUid: r.reportedSenderUid,
              subject: r.subject,
            },
            members,
          });
          if (!cancelled && extraCount > 0) {
            notify(
              `Quarantined ${extraCount} additional ${extraCount === 1 ? 'copy' : 'copies'} of "${r.subject || '(No subject)'}"`
            );
          }
        } catch (err) {
          console.warn('Auto-quarantine sweep warning:', extractFriendlyFirestoreMessage(err));
          autoPullAttemptedRef.current.delete(r.id);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAdmin, members, safetyReports, notify]);

  const directoryMap = useMemo(() => {
    const map = new Map<string, DirectoryEntry>();
    for (const entry of directory) {
      map.set(entry.handle.toLowerCase(), entry);
    }
    return map;
  }, [directory]);

  const recentContacts = useMemo(() => {
    const selfEmail = profile.email.trim().toLowerCase();
    const byEmail = new Map<string, DirectoryEntry>();
    for (const entry of directory) {
      if (entry.active) {
        byEmail.set(entry.email.trim().toLowerCase(), entry);
      }
    }

    const sortedMsgs = [...messages].sort(
      (a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt)
    );

    const seen = new Set<string>();
    const results: DirectoryEntry[] = [];

    for (const msg of sortedMsgs) {
      if (msg.folder === 'DRAFTS' || msg.folder === 'SPAM' || msg.folder === 'TRASH') continue;
      if (msg.senderUid === 'alcove-system' || msg.senderUid === MODERATION_SENDER_UID) continue;

      const candidateEmails: string[] =
        msg.folder === 'SENT'
          ? `${msg.recipientEmails || ''},${msg.ccEmails || ''}`.split(/[,;]/)
          : [msg.senderEmail || ''];

      for (const raw of candidateEmails) {
        const email = raw.trim().toLowerCase();
        if (!email || email === selfEmail || seen.has(email)) continue;
        const entry = byEmail.get(email);
        if (!entry) continue;
        seen.add(email);
        results.push(entry);
        if (results.length >= 2) return results;
      }
    }

    return results;
  }, [messages, directory, profile.email]);

  const folderView: MailFolder | 'STARRED' = navSection === 'STARRED' ? 'STARRED' : activeFolder;

  const counts = useMemo(() => {
    const inboxMsgs = messages.filter((m) => m.folder === 'INBOX');
    const inboxThreads = groupMessagesIntoThreads(inboxMsgs);
    const inboxUnread = inboxThreads.filter((t) => t.hasUnread).length;
    const starred = groupMessagesIntoThreads(
      messages.filter((m) => m.starred && m.folder !== 'TRASH')
    ).length;
    const sent = groupMessagesIntoThreads(messages.filter((m) => m.folder === 'SENT')).length;
    const drafts = messages.filter((m) => m.folder === 'DRAFTS').length;
    const spam = groupMessagesIntoThreads(messages.filter((m) => m.folder === 'SPAM')).length;
    const archive = groupMessagesIntoThreads(messages.filter((m) => m.folder === 'ARCHIVE')).length;
    const trash = groupMessagesIntoThreads(messages.filter((m) => m.folder === 'TRASH')).length;
    return {
      inboxUnread,
      inboxTotal: inboxThreads.length,
      starred,
      sent,
      drafts,
      spam,
      archive,
      trash,
    };
  }, [messages]);

  const visibleThreads = useMemo(() => {
    if (folderView === 'STARRED') {
      return groupMessagesIntoThreads(
        messages.filter((m) => m.starred && m.folder !== 'TRASH' && m.folder !== 'SPAM')
      );
    }
    return groupMessagesIntoThreads(messages.filter((m) => m.folder === folderView));
  }, [messages, folderView]);

  const selectedThread = useMemo(() => {
    if (!selectedThreadId) return null;
    const found = visibleThreads.find((t) => t.threadId === selectedThreadId);
    if (found) return found;
    // Allow viewing full thread context across non-trash folders when opened
    return null;
  }, [visibleThreads, selectedThreadId]);

  // Clear selection when switching nav/folder if thread not in view
  const switchToMailFolder = (folder: MailFolder | 'STARRED') => {
    if (folder === 'STARRED') {
      setNavSection('STARRED');
    } else {
      setActiveFolder(folder);
      setNavSection('MAIL');
    }
    setSelectedThreadId(null);
  };

  const handleSelectThread = async (thread: MessageThread) => {
    if (folderView === 'DRAFTS') {
      const draft = thread.latestMessage;
      setComposeState({
        mode: 'draft',
        draftId: draft.id,
        threadId: draft.threadId,
        to: draft.recipientEmails,
        cc: draft.ccEmails,
        subject: draft.subject,
        body: draft.body,
        attachmentName: draft.attachmentName,
      });
      return;
    }

    setSelectedThreadId(thread.threadId);
    const unreadIds = thread.messages.filter((m) => !m.read).map((m) => m.id);
    if (unreadIds.length > 0) {
      try {
        await batchUpdateMessages(uid, unreadIds, { read: true });
      } catch (err) {
        notify(extractFriendlyFirestoreMessage(err), 'error');
      }
    }
  };

  const handleToggleStar = async (thread: MessageThread) => {
    const nextStarred = !thread.hasStarred;
    try {
      await batchUpdateMessages(
        uid,
        thread.messages.map((m) => m.id),
        { starred: nextStarred }
      );
    } catch (err) {
      notify(extractFriendlyFirestoreMessage(err), 'error');
    }
  };

  const handleToggleRead = async (thread: MessageThread) => {
    const nextRead = thread.hasUnread;
    try {
      await batchUpdateMessages(
        uid,
        thread.messages.map((m) => m.id),
        { read: nextRead }
      );
      notify(nextRead ? 'Marked as read' : 'Marked as unread');
    } catch (err) {
      notify(extractFriendlyFirestoreMessage(err), 'error');
    }
  };

  const handleArchiveOrRestore = async (thread: MessageThread) => {
    const isRestore =
      folderView === 'ARCHIVE' ||
      folderView === 'TRASH' ||
      folderView === 'SPAM' ||
      thread.latestMessage.folder === 'ARCHIVE' ||
      thread.latestMessage.folder === 'TRASH' ||
      thread.latestMessage.folder === 'SPAM';
    const nextFolder: MailFolder = isRestore ? 'INBOX' : 'ARCHIVE';
    try {
      await batchUpdateMessages(
        uid,
        thread.messages.map((m) => m.id),
        { folder: nextFolder }
      );
      if (selectedThreadId === thread.threadId) setSelectedThreadId(null);
      notify(isRestore ? 'Moved to Inbox' : 'Archived');
    } catch (err) {
      notify(extractFriendlyFirestoreMessage(err), 'error');
    }
  };

  const handleMarkSpamOrNotSpam = async (thread: MessageThread) => {
    const isSpam = folderView === 'SPAM' || thread.latestMessage.folder === 'SPAM';
    const nextFolder: MailFolder = isSpam ? 'INBOX' : 'SPAM';
    try {
      await batchUpdateMessages(
        uid,
        thread.messages.map((m) => m.id),
        { folder: nextFolder, read: isSpam ? false : true }
      );
      if (selectedThreadId === thread.threadId) setSelectedThreadId(null);
      notify(isSpam ? 'Moved back to Inbox' : 'Moved to Spam');
    } catch (err) {
      notify(extractFriendlyFirestoreMessage(err), 'error');
    }
  };

  const handleBlockSender = async (msg: MailMessage) => {
    try {
      await blockSender({
        mailboxId: uid,
        senderEmail: msg.senderEmail,
        senderName: msg.senderName,
        reason: 'Blocked from message',
      });
      if (msg.folder === 'INBOX') {
        await batchUpdateMessages(uid, [msg.id], { folder: 'SPAM', read: true });
        setSelectedThreadId(null);
      }
      notify(`Blocked ${msg.senderEmail}`, 'success');
    } catch (err) {
      notify(extractFriendlyFirestoreMessage(err), 'error');
    }
  };

  const handleUnblockSender = async (email: string) => {
    try {
      await unblockSender(uid, email);
      notify(`Unblocked ${email}`, 'success');
    } catch (err) {
      notify(extractFriendlyFirestoreMessage(err), 'error');
    }
  };

  const handleTrashOrDelete = async (thread: MessageThread) => {
    const isPermanent = folderView === 'TRASH' || folderView === 'DRAFTS';
    if (isPermanent) {
      setDeleteConfirmThread(thread);
      return;
    }
    try {
      await batchUpdateMessages(
        uid,
        thread.messages.map((m) => m.id),
        { folder: 'TRASH' }
      );
      if (selectedThreadId === thread.threadId) setSelectedThreadId(null);
      notify('Moved to Trash');
    } catch (err) {
      notify(extractFriendlyFirestoreMessage(err), 'error');
    }
  };

  const handleConfirmDeleteForever = async () => {
    if (!deleteConfirmThread) return;
    setDeletingThread(true);
    try {
      await deleteMessagesForever(
        uid,
        deleteConfirmThread.messages.map((m) => m.id)
      );
      if (selectedThreadId === deleteConfirmThread.threadId) setSelectedThreadId(null);
      setDeleteConfirmThread(null);
      notify('Deleted forever', 'success');
    } catch (err) {
      notify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setDeletingThread(false);
    }
  };

  const openNewCompose = (to?: string) => {
    setComposeState({
      mode: 'new',
      to,
      body: formatWithSignature('', preferences),
    });
  };

  const buildQuotedBody = (msg: MailMessage) =>
    `${formatWithSignature('', preferences)}\n\n—\nOn ${formatFullDateTime(msg.createdAt)}, ${msg.senderName} <${msg.senderEmail}> wrote:\n${msg.body}`;

  const handleReply = (msg: MailMessage) => {
    const subject = msg.subject.toLowerCase().startsWith('re:')
      ? msg.subject
      : `Re: ${msg.subject}`;
    const target = msg.senderEmail === profile.email ? msg.recipientEmails : msg.senderEmail;
    setComposeState({
      mode: 'reply',
      threadId: msg.threadId,
      to: target,
      subject,
      body: buildQuotedBody(msg),
    });
  };

  const handleReplyAll = (msg: MailMessage) => {
    const subject = msg.subject.toLowerCase().startsWith('re:')
      ? msg.subject
      : `Re: ${msg.subject}`;
    const allTo = Array.from(
      new Set(
        [msg.senderEmail, ...msg.recipientEmails.split(',')]
          .map((e) => e.trim())
          .filter((e) => e && e.toLowerCase() !== profile.email.toLowerCase())
      )
    );
    const allCc = Array.from(
      new Set(
        msg.ccEmails
          .split(',')
          .map((e) => e.trim())
          .filter(
            (e) =>
              e &&
              e.toLowerCase() !== profile.email.toLowerCase() &&
              !allTo.some((t) => t.toLowerCase() === e.toLowerCase())
          )
      )
    );
    setComposeState({
      mode: 'replyAll',
      threadId: msg.threadId,
      to: allTo.join(', ') || msg.senderEmail,
      cc: allCc.join(', '),
      subject,
      body: buildQuotedBody(msg),
    });
  };

  const handleForward = (msg: MailMessage) => {
    const subject = msg.subject.toLowerCase().startsWith('fwd:')
      ? msg.subject
      : `Fwd: ${msg.subject}`;
    setComposeState({
      mode: 'forward',
      subject,
      attachmentName: msg.attachmentName,
      body: `${formatWithSignature('', preferences)}\n\n— Forwarded message —\nFrom: ${msg.senderName} <${msg.senderEmail}>\nDate: ${formatFullDateTime(msg.createdAt)}\nTo: ${msg.recipientEmails}\nSubject: ${msg.subject}\n\n${msg.body}`,
    });
  };

  const openSafetyReportsCount = useMemo(
    () => safetyReports.filter((r) => r.status === 'OPEN').length,
    [safetyReports]
  );

  const navItems: {
    id: NavSection;
    label: string;
    icon: typeof Inbox;
    badge?: number;
  }[] = [
    {
      id: 'MAIL',
      label: 'Mail',
      icon: Inbox,
      badge: counts.inboxUnread > 0 ? counts.inboxUnread : undefined,
    },
    { id: 'STARRED', label: 'Starred', icon: Star },
    { id: 'FOLDERS', label: 'Folders', icon: Folder },
    ...(isAdmin
      ? [
          {
            id: 'ADMIN' as const,
            label: 'Admin',
            icon: Shield,
            badge: openSafetyReportsCount > 0 ? openSafetyReportsCount : undefined,
          },
        ]
      : []),
    { id: 'SETTINGS', label: 'Settings', icon: Settings },
  ];

  const isMailView = navSection === 'MAIL' || navSection === 'STARRED';
  const showMobileReader = isMailView && Boolean(selectedThread);

  return (
    <div className="h-[100dvh] w-full flex overflow-hidden bg-canvas text-ink">
      {/* Desktop Left Navigation Rail (>= 840px) */}
      <aside className="hidden min-[840px]:flex w-[224px] shrink-0 flex-col bg-surface border-r border-hairline px-3.5 py-5">
        <div className="px-2 mb-5">
          <AlcoveLogo size="md" showWordmark />
        </div>

        <button
          type="button"
          onClick={() => openNewCompose()}
          className="mb-5 h-11 px-4 rounded-[18px] bg-accent hover:bg-accent-hover text-white text-[14.5px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Pencil className="w-4 h-4" />
          Compose
        </button>

        <nav className="flex-1 space-y-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = navSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'MAIL') {
                    setNavSection('MAIL');
                    setSelectedThreadId(null);
                  } else if (item.id === 'STARRED') {
                    setNavSection('STARRED');
                    setSelectedThreadId(null);
                  } else {
                    setNavSection(item.id);
                    setSelectedThreadId(null);
                  }
                }}
                className={`w-full h-10 px-3 rounded-[12px] flex items-center gap-3 text-[14.5px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-accent-soft text-accent'
                    : 'text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0 stroke-[1.85]" />
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11.5px] font-semibold tabular-nums ${
                      active ? 'bg-accent text-white' : 'bg-surface-muted text-ink-secondary'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Account Switcher */}
        <div className="mt-4">
          <PWAInstallButton variant="rail" />
        </div>
        <div className="pt-4 border-t border-hairline relative">
          {switcherOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setSwitcherOpen(false)}
              />
              <div className="absolute left-0 bottom-[62px] w-[240px] z-50 rounded-[16px] bg-surface border border-hairline shadow-[0_12px_32px_rgba(0,0,0,0.1)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.5)] overflow-hidden py-1.5 animate-sheet-in">
                <div className="px-3.5 py-1.5 text-[11.5px] font-medium text-ink-secondary truncate">
                  {authEmail}
                </div>
                <div className="my-1 border-t border-hairline" />
                {accounts.map((acct) => {
                  const isActive = acct.userId === profile.userId;
                  return (
                    <button
                      key={acct.userId}
                      type="button"
                      onClick={() => {
                        setSwitcherOpen(false);
                        onSwitchAccount(acct.userId);
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <AvatarCircle
                        name={acct.displayName}
                        email={acct.email}
                        colorIndex={acct.avatarColorIndex}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-medium text-ink truncate">
                          {acct.displayName}
                        </div>
                        <div className="text-[11.5px] text-ink-secondary truncate">
                          {acct.email}
                        </div>
                      </div>
                      {isActive && <Check className="w-3.5 h-3.5 text-accent shrink-0" />}
                    </button>
                  );
                })}
                <div className="my-1 border-t border-hairline" />
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setAddAccountOpen(true);
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-[13px] font-medium text-accent hover:bg-accent-soft/50 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Add account</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setNavSection('SETTINGS');
                  }}
                  className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-[13px] text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <Settings className="w-4 h-4 shrink-0" />
                  <span>Settings</span>
                </button>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={() => setSwitcherOpen((v) => !v)}
            className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-[12px] text-left hover:bg-surface-subtle transition-colors cursor-pointer"
            aria-expanded={switcherOpen}
            aria-label="Switch Alcove account"
          >
            <AvatarCircle
              name={profile.displayName}
              email={profile.email}
              colorIndex={profile.avatarColorIndex}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-ink truncate">
                {profile.displayName}
              </div>
              <div className="text-[11.5px] text-ink-secondary truncate">{profile.email}</div>
            </div>
            <ChevronsUpDown className="w-3.5 h-3.5 text-ink-secondary shrink-0" />
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <main className="flex-1 min-w-0 h-full overflow-hidden relative">
        {isMailView && (
          <div className="h-full w-full grid grid-cols-1 min-[840px]:grid-cols-[minmax(320px,45%)_1fr]">
            {/* List Pane */}
            <div
              className={`h-full min-w-0 border-r border-hairline overflow-hidden ${
                showMobileReader ? 'hidden min-[840px]:block' : 'block'
              }`}
            >
              <MailListPane
                title={FOLDER_TITLES[folderView]}
                folderView={folderView}
                threads={visibleThreads}
                selectedThreadId={selectedThread?.threadId || null}
                currentUserEmail={profile.email}
                directoryMap={directoryMap}
                loading={messagesLoading}
                onSelectThread={handleSelectThread}
                onToggleStar={handleToggleStar}
                onToggleRead={handleToggleRead}
                onArchiveOrRestore={handleArchiveOrRestore}
                onTrashOrDelete={handleTrashOrDelete}
              />
            </div>

            {/* Reader Pane */}
            <div
              className={`h-full min-w-0 overflow-hidden ${
                showMobileReader ? 'block' : 'hidden min-[840px]:block'
              }`}
            >
              <MessageReaderPane
                thread={selectedThread}
                folderView={folderView}
                currentUserEmail={profile.email}
                directoryMap={directoryMap}
                blockedEmails={blockedEmails}
                onBack={() => setSelectedThreadId(null)}
                onToggleStar={handleToggleStar}
                onToggleRead={handleToggleRead}
                onArchiveOrRestore={handleArchiveOrRestore}
                onTrashOrDelete={handleTrashOrDelete}
                onMarkSpamOrNotSpam={handleMarkSpamOrNotSpam}
                onReportPhishing={(msg) => setReportTargetMsg(msg)}
                onBlockSender={(msg) => void handleBlockSender(msg)}
                onUnblockSender={(email) => void handleUnblockSender(email)}
                onReply={handleReply}
                onReplyAll={handleReplyAll}
                onForward={handleForward}
              />
            </div>
          </div>
        )}

        {navSection === 'FOLDERS' && (
          <FoldersScreen
            profile={profile}
            counts={counts}
            onOpenFolder={switchToMailFolder}
          />
        )}

        {navSection === 'ADMIN' && isAdmin && (
          <AdminConsoleScreen
            currentAdmin={profile}
            authUid={authUid}
            authEmail={authEmail}
            members={members}
            invites={invites}
            safetyReports={safetyReports}
            quarantineItems={quarantineItems}
            onMessageMember={(email) => openNewCompose(email)}
            onNotify={notify}
          />
        )}

        {navSection === 'SETTINGS' && (
          <SettingsScreen
            profile={profile}
            accounts={accounts}
            preferences={preferences}
            templates={templates}
            blockedSenders={blockedSenders}
            onSwitchAccount={onSwitchAccount}
            onOpenAddAccount={() => setAddAccountOpen(true)}
            onNotify={notify}
          />
        )}

        {/* Mobile Floating Compose Pill */}
        {isMailView && !showMobileReader && (
          <button
            type="button"
            onClick={() => openNewCompose()}
            className="min-[840px]:hidden fixed right-5 bottom-[76px] z-30 h-12 px-5 rounded-[18px] bg-accent hover:bg-accent-hover text-white text-[14.5px] font-medium inline-flex items-center gap-2 shadow-[0_8px_24px_rgba(0,113,227,0.3)] transition-transform active:scale-95 cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
            Compose
          </button>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (< 840px) */}
      {!showMobileReader && (
        <nav
          aria-label="Mobile navigation"
          className="min-[840px]:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-surface/95 backdrop-blur-md border-t border-hairline flex items-center justify-around px-2 pb-[env(safe-area-inset-bottom)]"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = navSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setNavSection(item.id);
                  setSelectedThreadId(null);
                }}
                className={`relative flex-1 h-12 rounded-[12px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-accent' : 'text-ink-secondary'
                }`}
              >
                <div className="relative">
                  <Icon className="w-[20px] h-[20px] stroke-[1.8]" />
                  {item.badge !== undefined && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-accent text-white text-[10px] font-semibold tabular-nums flex items-center justify-center">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </div>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Compose Sheet */}
      {composeState && (
        <ComposeModal
          sender={profile}
          directory={directory}
          recentContacts={recentContacts}
          preferences={preferences}
          templates={templates}
          initial={composeState}
          onClose={() => setComposeState(null)}
          onSent={(count) => {
            setComposeState(null);
            notify(count === 1 ? 'Message sent' : `Sent to ${count} recipients`, 'success');
          }}
          onDraftSaved={() => {
            setComposeState(null);
            notify('Draft saved');
          }}
          onDraftDiscarded={() => {
            setComposeState(null);
            notify('Draft discarded');
          }}
          onNotify={notify}
        />
      )}

      {/* Delete Forever Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteConfirmThread)}
        title={folderView === 'DRAFTS' ? 'Discard draft?' : 'Delete forever?'}
        description={
          folderView === 'DRAFTS'
            ? 'This draft will be permanently removed.'
            : 'Messages deleted permanently cannot be recovered.'
        }
        confirmLabel={folderView === 'DRAFTS' ? 'Discard' : 'Delete Forever'}
        destructive
        busy={deletingThread}
        onConfirm={handleConfirmDeleteForever}
        onCancel={() => setDeleteConfirmThread(null)}
      />

      {addAccountOpen && (
        <AddAccountModal
          authUid={authUid}
          authEmail={authEmail}
          onClose={() => setAddAccountOpen(false)}
          onCreated={(created) => {
            setAddAccountOpen(false);
            onAccountCreated(created);
            notify(`Added ${created.email}`, 'success');
          }}
        />
      )}

      {reportTargetMsg && (
        <ReportPhishingModal
          reporter={profile}
          message={reportTargetMsg}
          alreadyBlocked={blockedEmails.has(reportTargetMsg.senderEmail.trim().toLowerCase())}
          onClose={() => setReportTargetMsg(null)}
          onSubmitted={({ movedToSpam, blocked, autoQuarantined }) => {
            setReportTargetMsg(null);
            if (autoQuarantined || movedToSpam) setSelectedThreadId(null);
            const extras = [
              !autoQuarantined && movedToSpam ? 'moved to Spam' : '',
              blocked ? 'sender blocked' : '',
            ].filter(Boolean);
            if (autoQuarantined) {
              notify(
                extras.length > 0
                  ? `Quarantined for review — admins alerted (${extras.join(', ')})`
                  : 'Quarantined for review — admins alerted',
                'success'
              );
            } else {
              notify(
                extras.length > 0
                  ? `Report sent — admins alerted (${extras.join(', ')})`
                  : 'Report sent — admins alerted',
                'success'
              );
            }
          }}
        />
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
