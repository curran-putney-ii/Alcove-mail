import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'ADMIN' | 'MEMBER';
export type MailFolder = 'INBOX' | 'SENT' | 'DRAFTS' | 'ARCHIVE' | 'TRASH';
export type NavSection = 'MAIL' | 'STARRED' | 'FOLDERS' | 'ADMIN' | 'SETTINGS';
export type ThemePreference = 'light' | 'dark' | 'system';

export interface UserProfile {
  userId: string;
  authUid?: string; // Firebase Auth uid that owns this mailbox (equals userId for primary account)
  email: string;
  handle: string;
  displayName: string;
  authEmail: string;
  role: UserRole;
  active: boolean;
  suspensionReason?: string;
  avatarColorIndex: number;
  invitedByCode?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface DirectoryEntry {
  ownerUid: string; // Mailbox ID (equals users/{id}.userId)
  authUid?: string; // Firebase Auth uid owning this mailbox
  handle: string;
  email: string;
  displayName: string;
  avatarColorIndex: number;
  active: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface InviteRecord {
  code: string;
  note: string;
  suggestedHandle: string;
  maxUses: number; // -1 for unlimited, or 1..500
  usedCount: number;
  revoked: boolean;
  expiresAt?: Timestamp | null;
  createdByUid: string;
  createdByEmail: string;
  lastUsedByEmail?: string;
  lastUsedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MailMessage {
  id: string;
  threadId: string;
  ownerUid: string;
  ownerEmail: string;
  senderUid: string;
  senderEmail: string;
  senderName: string;
  recipientEmails: string;
  ccEmails: string;
  subject: string;
  body: string;
  snippet: string;
  folder: MailFolder;
  read: boolean;
  starred: boolean;
  isAutoReply?: boolean;
  attachmentName?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MailboxPreferences {
  signatureEnabled: boolean;
  signatureText: string;
  autoReplyEnabled: boolean;
  autoReplySubject: string;
  autoReplyBody: string;
  autoReplyEnabledAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  body: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MessageThread {
  threadId: string;
  messages: MailMessage[]; // sorted oldest -> newest
  latestMessage: MailMessage;
  hasUnread: boolean;
  hasStarred: boolean;
  count: number;
}

export type ComposeMode = 'new' | 'reply' | 'replyAll' | 'forward' | 'draft';

export interface ComposeInitialState {
  mode: ComposeMode;
  draftId?: string;
  threadId?: string;
  to?: string;
  cc?: string;
  subject?: string;
  body?: string;
  attachmentName?: string;
}

export type InviteStatus = 'Active' | 'Used' | 'Revoked' | 'Expired';
