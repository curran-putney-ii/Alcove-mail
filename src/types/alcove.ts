import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'ADMIN' | 'MEMBER';
export type MailFolder = 'INBOX' | 'SENT' | 'DRAFTS' | 'SPAM' | 'ARCHIVE' | 'TRASH';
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
  deleted?: boolean;
  deletedAt?: Timestamp | null;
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
  deleted?: boolean;
  role?: UserRole;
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

export interface BlockedSender {
  id: string;
  senderEmail: string;
  senderName?: string;
  reason?: string;
  createdAt?: Timestamp | null;
}

export type SafetyReportReason = 'PHISHING' | 'SPAM' | 'HARASSMENT' | 'IMPERSONATION';
export type SafetyReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

export interface SafetyReport {
  id: string;
  reporterUid: string;
  reporterEmail: string;
  reporterName: string;
  reportedSenderUid: string;
  reportedSenderEmail: string;
  reportedSenderName: string;
  messageId: string;
  threadId: string;
  subject: string;
  bodySnippet: string;
  reason: SafetyReportReason;
  details: string;
  status: SafetyReportStatus;
  adminNote?: string;
  quarantineId?: string;
  autoQuarantined?: boolean;
  autoPullPending?: boolean;
  resolvedByEmail?: string;
  resolvedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type QuarantineStatus = 'QUARANTINED' | 'RELEASED';

export interface QuarantineItem {
  id: string;
  threadId: string;
  senderUid: string;
  senderEmail: string;
  senderName: string;
  recipientEmails: string;
  ccEmails: string;
  subject: string;
  body: string;
  snippet: string;
  attachmentName?: string;
  reason: SafetyReportReason;
  sourceReportId?: string;
  reporterUid?: string;
  autoQuarantined?: boolean;
  status: QuarantineStatus;
  pulledFromCount: number;
  quarantinedByEmail: string;
  quarantinedAt?: Timestamp | null;
  releasedByEmail?: string;
  releasedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface QuarantineCopy {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  originalMessageId: string;
  originalFolder: MailFolder;
  originalRead: boolean;
  originalStarred: boolean;
  threadId: string;
  senderUid: string;
  senderEmail: string;
  senderName: string;
  recipientEmails: string;
  ccEmails: string;
  subject: string;
  body: string;
  snippet: string;
  attachmentName?: string;
  isAutoReply?: boolean;
  originalCreatedAt?: Timestamp | null;
}

