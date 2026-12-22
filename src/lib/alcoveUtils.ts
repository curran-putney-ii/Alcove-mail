import type { Timestamp } from 'firebase/firestore';
import { ALCOVE_DOMAIN } from './firebase';
import type { InviteRecord, InviteStatus, MailMessage, MessageThread } from '../types/alcove';

export const AVATAR_COLORS_LIGHT = [
  '#1D1D1F', // Obsidian
  '#2B5B84', // Slate Blue
  '#3F6A58', // Alpine Sage
  '#5D5C8A', // Muted Indigo
  '#8C5A46', // Warm Umber
  '#4E5D6C', // Pewter
] as const;

export const AVATAR_COLORS_DARK = [
  '#3A3A3F',
  '#3A71A1',
  '#4C806A',
  '#706FA6',
  '#A66F58',
  '#637689',
] as const;

export const HANDLE_REGEX = /^[a-z0-9._-]{2,32}$/;

export function computeAvatarColorIndex(seed: string): number {
  const normalized = seed.trim().toLowerCase();
  if (!normalized) return 0;
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return hash % 6;
}

export function getAvatarColor(index: number | undefined, emailSeed: string, isDark: boolean): string {
  const palette = isDark ? AVATAR_COLORS_DARK : AVATAR_COLORS_LIGHT;
  const safeIndex =
    typeof index === 'number' && index >= 0 && index < palette.length
      ? index
      : computeAvatarColorIndex(emailSeed);
  return palette[safeIndex];
}

export function getInitials(name?: string, email?: string): string {
  const cleanName = (name || '').trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }
  const cleanEmail = (email || '').trim().split('@')[0];
  return (cleanEmail || 'A').slice(0, 2).toUpperCase();
}

export function normalizeHandle(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/@alcovemail\.com$/i, '')
    .replace(/[^a-z0-9._-]/g, '');
}

export function extractHandleFromEmail(input: string): string {
  const cleaned = input.trim().toLowerCase();
  if (!cleaned) return '';
  if (cleaned.includes('@')) {
    const [local, domain] = cleaned.split('@');
    if (domain && domain !== ALCOVE_DOMAIN) return '';
    return local.trim();
  }
  return cleaned;
}

export function parseRecipientList(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(/[,;\n]+/)
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean)
        .map((token) => (token.includes('@') ? token : `${token}@${ALCOVE_DOMAIN}`))
    )
  );
}

export function createSnippet(body: string): string {
  const collapsed = body.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= 140) return collapsed;
  return `${collapsed.slice(0, 137).trimEnd()}…`;
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomBytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(randomBytes);
  } else {
    for (let i = 0; i < randomBytes.length; i++) {
      randomBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let chars = '';
  for (let i = 0; i < 8; i++) {
    chars += alphabet[randomBytes[i] % alphabet.length];
  }
  return `ALV-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function timestampToMillis(ts?: Timestamp | null): number {
  if (!ts) return 0;
  try {
    return typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
  } catch {
    return 0;
  }
}

export function getInviteStatus(invite: InviteRecord): InviteStatus {
  if (invite.revoked) return 'Revoked';
  const expiresMs = timestampToMillis(invite.expiresAt);
  if (expiresMs > 0 && expiresMs <= Date.now()) return 'Expired';
  if (invite.maxUses !== -1 && invite.usedCount >= invite.maxUses) return 'Used';
  return 'Active';
}

export function formatRelativeTime(ts?: Timestamp | null): string {
  const ms = timestampToMillis(ts);
  if (!ms) return 'Now';
  const now = new Date();
  const date = new Date(ms);
  const diffSec = Math.floor((now.getTime() - ms) / 1000);

  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return `${mins}m ago`;
  }

  const sameDay =
    now.getFullYear() === date.getFullYear() &&
    now.getMonth() === date.getMonth() &&
    now.getDate() === date.getDate();

  if (sameDay) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    yesterday.getFullYear() === date.getFullYear() &&
    yesterday.getMonth() === date.getMonth() &&
    yesterday.getDate() === date.getDate();

  if (isYesterday) return 'Yesterday';

  const diffDays = Math.floor((now.getTime() - ms) / 86400000);
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  }

  if (now.getFullYear() === date.getFullYear()) {
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatFullDateTime(ts?: Timestamp | null): string {
  const ms = timestampToMillis(ts);
  if (!ms) return 'Sending…';
  return new Date(ms).toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatShortDate(ts?: Timestamp | null): string {
  const ms = timestampToMillis(ts);
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function groupMessagesIntoThreads(messages: MailMessage[]): MessageThread[] {
  const map = new Map<string, MailMessage[]>();
  for (const msg of messages) {
    const key = msg.threadId || msg.id;
    const list = map.get(key);
    if (list) {
      list.push(msg);
    } else {
      map.set(key, [msg]);
    }
  }

  const threads: MessageThread[] = [];
  for (const [threadId, list] of map.entries()) {
    const sorted = [...list].sort(
      (a, b) => timestampToMillis(a.createdAt) - timestampToMillis(b.createdAt)
    );
    const latestMessage = sorted[sorted.length - 1];
    threads.push({
      threadId,
      messages: sorted,
      latestMessage,
      hasUnread: sorted.some((m) => !m.read),
      hasStarred: sorted.some((m) => m.starred),
      count: sorted.length,
    });
  }

  threads.sort(
    (a, b) =>
      timestampToMillis(b.latestMessage.createdAt) -
      timestampToMillis(a.latestMessage.createdAt)
  );
  return threads;
}

export function generateMessageId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function generateAccountId(): string {
  const randomPart =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 20)
      : `${Date.now()}${Math.random().toString(36).slice(2, 12)}`;
  return `acct_${randomPart}`;
}

export function formatDisplayNameFromEmails(
  message: MailMessage,
  currentUserEmail: string,
  folder: string
): string {
  if (folder === 'SENT' || folder === 'DRAFTS') {
    const recipients = message.recipientEmails
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);
    if (recipients.length === 0) return folder === 'DRAFTS' ? '(No recipient)' : 'Unknown';
    if (recipients.length === 1) {
      return recipients[0] === currentUserEmail ? 'Me' : recipients[0].replace(/@alcovemail\.com$/, '');
    }
    return `${recipients[0].replace(/@alcovemail\.com$/, '')} +${recipients.length - 1}`;
  }
  return message.senderName || message.senderEmail.replace(/@alcovemail\.com$/, '');
}

export function normalizeSenderKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_')
    .slice(0, 100);
}

const PHISHING_PATTERNS: RegExp[] = [
  /\b(verify|confirm|suspend(ed)?|lock(ed)?|deactivat(e|ed))\b.{0,30}\b(account|password|login|identity|payment)\b/i,
  /\b(password|passcode|verification code|one[- ]time code|2fa|ssn|social security|credit card|bank account|wire transfer|gift card|crypto wallet|seed phrase)\b/i,
  /\b(urgent action required|act immediately|final notice|click (here|below) (immediately|now))\b/i,
];

export function detectPhishingSignals(subject: string, body: string): boolean {
  const sample = `${subject}\n${body}`.slice(0, 4000);
  let hits = 0;
  for (const pattern of PHISHING_PATTERNS) {
    if (pattern.test(sample)) {
      hits += 1;
      if (hits >= 1 && /\b(password|passcode|verification code|one[- ]time code|ssn|social security|credit card|bank account|wire transfer|gift card|seed phrase)\b/i.test(sample)) {
        return true;
      }
    }
  }
  return hits >= 2;
}

