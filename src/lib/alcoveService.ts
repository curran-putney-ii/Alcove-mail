import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  ALCOVE_DOMAIN,
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  computeAvatarColorIndex,
  createSnippet,
  extractHandleFromEmail,
  generateAccountId,
  generateMessageId,
  HANDLE_REGEX,
  normalizeHandle,
  parseRecipientList,
} from './alcoveUtils';
import type {
  DirectoryEntry,
  EmailTemplate,
  InviteRecord,
  MailboxPreferences,
  MailFolder,
  MailMessage,
  QuarantineCopy,
  QuarantineItem,
  SafetyReportReason,
  SafetyReportStatus,
  UserProfile,
} from '../types/alcove';

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

export async function checkHandleAvailability(handleInput: string): Promise<{
  available: boolean;
  normalized: string;
  reason?: string;
}> {
  const normalized = normalizeHandle(handleInput);
  if (!HANDLE_REGEX.test(normalized)) {
    return {
      available: false,
      normalized,
      reason: 'Use 2–32 lowercase letters, numbers, dots, underscores, or hyphens.',
    };
  }
  try {
    const snap = await getDoc(doc(db, 'directory', normalized));
    if (snap.exists()) {
      return {
        available: false,
        normalized,
        reason: `${normalized}@${ALCOVE_DOMAIN} is already taken.`,
      };
    }
    return { available: true, normalized };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `directory/${normalized}`);
  }
}

export async function validateInviteCode(codeInput: string): Promise<{
  valid: boolean;
  invite?: InviteRecord;
  reason?: string;
}> {
  const code = codeInput.trim().toUpperCase();
  if (!code) {
    return { valid: false, reason: 'Enter an invite code to continue.' };
  }
  try {
    const snap = await getDoc(doc(db, 'invites', code));
    if (!snap.exists()) {
      return { valid: false, reason: 'Invite code not found. Double-check the spelling.' };
    }
    const data = snap.data() as Omit<InviteRecord, 'code'>;
    const invite: InviteRecord = { code, ...data };
    if (invite.revoked) {
      return { valid: false, invite, reason: 'This invite code has been revoked.' };
    }
    const expiresMs = invite.expiresAt?.toMillis?.() ?? 0;
    if (expiresMs > 0 && expiresMs <= Date.now()) {
      return { valid: false, invite, reason: 'This invite code has expired.' };
    }
    if (invite.maxUses !== -1 && invite.usedCount >= invite.maxUses) {
      return { valid: false, invite, reason: 'This invite code has reached its redemption limit.' };
    }
    return { valid: true, invite };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `invites/${code}`);
  }
}

function buildWelcomeMessage(uid: string, email: string, displayName: string, isAdmin: boolean) {
  const welcomeId = generateMessageId();
  const threadId = generateMessageId();
  const body = isAdmin
    ? `Welcome to Alcove, ${displayName}.\n\nYour administrator mailbox (${email}) is live and synced across web and Android.\n\nFrom the Admin tab, you can generate invite codes, manage member access, and keep your private directory tidy.\n\nQuietly yours,\nAlcove`
    : `Welcome to Alcove, ${displayName}.\n\nYour private address ${email} is ready and synced in real time across web and Android.\n\nEverything here stays calm, fast, and strictly invite-only. Whenever you're ready, tap Compose to send your first message.\n\nQuietly yours,\nAlcove`;

  return {
    welcomeId,
    data: {
      threadId,
      ownerUid: uid,
      ownerEmail: email,
      senderUid: 'alcove-system',
      senderEmail: `welcome@${ALCOVE_DOMAIN}`,
      senderName: 'Alcove',
      recipientEmails: email,
      ccEmails: '',
      subject: isAdmin ? 'Your Alcove admin mailbox is ready' : 'Welcome to Alcove',
      body,
      snippet: createSnippet(body),
      folder: 'INBOX' as MailFolder,
      read: false,
      starred: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
  };
}

export async function claimAdminMailbox(params: {
  uid: string;
  authEmail: string;
  handle: string;
  displayName: string;
}): Promise<UserProfile> {
  if (params.authEmail.toLowerCase() !== ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) {
    throw new Error('Only the designated owner account can claim the admin mailbox.');
  }
  const normalized = normalizeHandle(params.handle);
  if (!HANDLE_REGEX.test(normalized)) {
    throw new Error('Handle must be 2–32 lowercase characters (a–z, 0–9, ., _, -).');
  }
  const cleanName = params.displayName.trim();
  if (cleanName.length < 2 || cleanName.length > 60) {
    throw new Error('Display name must be between 2 and 60 characters.');
  }

  const email = `${normalized}@${ALCOVE_DOMAIN}`;
  const avatarColorIndex = computeAvatarColorIndex(email);

  const avail = await checkHandleAvailability(normalized);
  if (!avail.available) {
    throw new Error(avail.reason || 'That handle is unavailable.');
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  const userPayload = {
    userId: params.uid,
    authUid: params.uid,
    email,
    handle: normalized,
    displayName: cleanName,
    authEmail: params.authEmail.toLowerCase(),
    role: 'ADMIN' as const,
    active: true,
    avatarColorIndex,
    createdAt: now,
    updatedAt: now,
  };

  batch.set(doc(db, 'users', params.uid), userPayload);
  batch.set(doc(db, 'directory', normalized), {
    ownerUid: params.uid,
    authUid: params.uid,
    handle: normalized,
    email,
    displayName: cleanName,
    avatarColorIndex,
    active: true,
    role: 'ADMIN',
    createdAt: now,
    updatedAt: now,
  });

  const welcome = buildWelcomeMessage(params.uid, email, cleanName, true);
  batch.set(doc(db, 'mailboxes', params.uid, 'messages', welcome.welcomeId), welcome.data);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }

  return {
    ...userPayload,
    createdAt: null,
    updatedAt: null,
  };
}

export async function redeemInviteAndCreateMailbox(params: {
  uid: string;
  authEmail: string;
  inviteCode: string;
  handle: string;
  displayName: string;
}): Promise<UserProfile> {
  const code = params.inviteCode.trim().toUpperCase();
  const normalized = normalizeHandle(params.handle);
  if (!HANDLE_REGEX.test(normalized)) {
    throw new Error('Handle must be 2–32 lowercase characters (a–z, 0–9, ., _, -).');
  }
  const cleanName = params.displayName.trim();
  if (cleanName.length < 2 || cleanName.length > 60) {
    throw new Error('Display name must be between 2 and 60 characters.');
  }

  const inviteCheck = await validateInviteCode(code);
  if (!inviteCheck.valid) {
    throw new Error(inviteCheck.reason || 'Invite code is not valid.');
  }

  const avail = await checkHandleAvailability(normalized);
  if (!avail.available) {
    throw new Error(avail.reason || 'That handle is already taken.');
  }

  const email = `${normalized}@${ALCOVE_DOMAIN}`;
  const avatarColorIndex = computeAvatarColorIndex(email);
  const now = serverTimestamp();

  const batch = writeBatch(db);
  const userPayload = {
    userId: params.uid,
    authUid: params.uid,
    email,
    handle: normalized,
    displayName: cleanName,
    authEmail: params.authEmail.toLowerCase(),
    role: 'MEMBER' as const,
    active: true,
    avatarColorIndex,
    invitedByCode: code,
    createdAt: now,
    updatedAt: now,
  };

  batch.set(doc(db, 'users', params.uid), userPayload);
  batch.set(doc(db, 'directory', normalized), {
    ownerUid: params.uid,
    authUid: params.uid,
    handle: normalized,
    email,
    displayName: cleanName,
    avatarColorIndex,
    active: true,
    createdAt: now,
    updatedAt: now,
  });

  const welcome = buildWelcomeMessage(params.uid, email, cleanName, false);
  batch.set(doc(db, 'mailboxes', params.uid, 'messages', welcome.welcomeId), welcome.data);

  batch.update(doc(db, 'invites', code), {
    usedCount: increment(1),
    lastUsedByEmail: email,
    lastUsedAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invites/${code}`);
  }

  return {
    ...userPayload,
    createdAt: null,
    updatedAt: null,
  };
}

export async function createLinkedAccountWithInvite(params: {
  authUid: string;
  authEmail: string;
  inviteCode: string;
  handle: string;
  displayName: string;
}): Promise<UserProfile> {
  const code = params.inviteCode.trim().toUpperCase();
  const normalized = normalizeHandle(params.handle);
  if (!HANDLE_REGEX.test(normalized)) {
    throw new Error('Handle must be 2–32 lowercase characters (a–z, 0–9, ., _, -).');
  }
  const cleanName = params.displayName.trim();
  if (cleanName.length < 2 || cleanName.length > 60) {
    throw new Error('Display name must be between 2 and 60 characters.');
  }

  const inviteCheck = await validateInviteCode(code);
  if (!inviteCheck.valid) {
    throw new Error(inviteCheck.reason || 'Invite code is not valid.');
  }

  const avail = await checkHandleAvailability(normalized);
  if (!avail.available) {
    throw new Error(avail.reason || 'That handle is already taken.');
  }

  const accountId = generateAccountId();
  const email = `${normalized}@${ALCOVE_DOMAIN}`;
  const avatarColorIndex = computeAvatarColorIndex(email);
  const now = serverTimestamp();

  const batch = writeBatch(db);
  const userPayload = {
    userId: accountId,
    authUid: params.authUid,
    email,
    handle: normalized,
    displayName: cleanName,
    authEmail: params.authEmail.toLowerCase(),
    role: 'MEMBER' as const,
    active: true,
    avatarColorIndex,
    invitedByCode: code,
    createdAt: now,
    updatedAt: now,
  };

  batch.set(doc(db, 'users', accountId), userPayload);
  batch.set(doc(db, 'directory', normalized), {
    ownerUid: accountId,
    authUid: params.authUid,
    handle: normalized,
    email,
    displayName: cleanName,
    avatarColorIndex,
    active: true,
    createdAt: now,
    updatedAt: now,
  });

  const welcome = buildWelcomeMessage(accountId, email, cleanName, false);
  batch.set(doc(db, 'mailboxes', accountId, 'messages', welcome.welcomeId), welcome.data);

  batch.update(doc(db, 'invites', code), {
    usedCount: increment(1),
    lastUsedByEmail: email,
    lastUsedAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${accountId}`);
  }

  return {
    ...userPayload,
    createdAt: null,
    updatedAt: null,
  };
}

export async function fetchDirectoryEntries(): Promise<DirectoryEntry[]> {
  try {
    const q = query(collection(db, 'directory'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DirectoryEntry)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'directory');
  }
}

export async function sendMailMessage(params: {
  sender: UserProfile;
  toInput: string;
  ccInput: string;
  subject: string;
  body: string;
  attachmentName?: string;
  threadId?: string;
  draftId?: string;
  isAutoReply?: boolean;
}): Promise<{ threadId: string; recipientCount: number }> {
  const toEmails = parseRecipientList(params.toInput);
  const ccEmails = parseRecipientList(params.ccInput).filter((e) => !toEmails.includes(e));

  if (toEmails.length === 0) {
    throw new Error('Add at least one @alcovemail.com recipient.');
  }

  const allEmails = Array.from(new Set([...toEmails, ...ccEmails]));
  const targets: DirectoryEntry[] = [];
  const missing: string[] = [];
  const suspended: string[] = [];

  for (const addr of allEmails) {
    const handle = extractHandleFromEmail(addr);
    if (!handle) {
      missing.push(addr);
      continue;
    }
    try {
      const snap = await getDoc(doc(db, 'directory', handle));
      if (!snap.exists()) {
        missing.push(addr);
      } else {
        const entry = snap.data() as DirectoryEntry;
        if (!entry.active) {
          suspended.push(addr);
        } else {
          targets.push(entry);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `directory/${handle}`);
    }
  }

  if (missing.length > 0) {
    throw new Error(`Mailbox not found: ${missing.join(', ')}`);
  }
  if (suspended.length > 0) {
    throw new Error(`Mailbox is currently suspended: ${suspended.join(', ')}`);
  }

  const cleanSubject = params.subject.trim() || '(No subject)';
  const cleanBody = params.body;
  const snippet = createSnippet(cleanBody);
  const cleanAttachment = (params.attachmentName || '').trim();
  const threadId = params.threadId || generateMessageId();
  const now = serverTimestamp();

  const recipientCsv = toEmails.join(', ');
  const ccCsv = ccEmails.join(', ');

  const batch = writeBatch(db);

  // Sender's SENT copy
  const sentId = generateMessageId();
  const sentPayload: Record<string, unknown> = {
    threadId,
    ownerUid: params.sender.userId,
    ownerEmail: params.sender.email,
    senderUid: params.sender.userId,
    senderEmail: params.sender.email,
    senderName: params.sender.displayName,
    recipientEmails: recipientCsv,
    ccEmails: ccCsv,
    subject: cleanSubject,
    body: cleanBody,
    snippet,
    folder: 'SENT',
    read: true,
    starred: false,
    createdAt: now,
    updatedAt: now,
  };
  if (cleanAttachment) {
    sentPayload.attachmentName = cleanAttachment;
  }
  if (params.isAutoReply) {
    sentPayload.isAutoReply = true;
  }
  batch.set(doc(db, 'mailboxes', params.sender.userId, 'messages', sentId), sentPayload);

  // Remove draft if sending from an existing draft
  if (params.draftId) {
    batch.delete(doc(db, 'mailboxes', params.sender.userId, 'messages', params.draftId));
  }

  // Unique recipient INBOX copies
  const seenUids = new Set<string>();
  for (const target of targets) {
    if (seenUids.has(target.ownerUid)) continue;
    seenUids.add(target.ownerUid);

    const inboxId = generateMessageId();
    const inboxPayload: Record<string, unknown> = {
      threadId,
      ownerUid: target.ownerUid,
      ownerEmail: target.email,
      senderUid: params.sender.userId,
      senderEmail: params.sender.email,
      senderName: params.sender.displayName,
      recipientEmails: recipientCsv,
      ccEmails: ccCsv,
      subject: cleanSubject,
      body: cleanBody,
      snippet,
      folder: 'INBOX',
      read: false,
      starred: false,
      createdAt: now,
      updatedAt: now,
    };
    if (cleanAttachment) {
      inboxPayload.attachmentName = cleanAttachment;
    }
    if (params.isAutoReply) {
      inboxPayload.isAutoReply = true;
    }
    batch.set(doc(db, 'mailboxes', target.ownerUid, 'messages', inboxId), inboxPayload);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `mailboxes/${params.sender.userId}/messages`);
  }

  return { threadId, recipientCount: targets.length };
}

export async function saveDraftMessage(params: {
  sender: UserProfile;
  draftId?: string;
  threadId?: string;
  toInput: string;
  ccInput: string;
  subject: string;
  body: string;
  attachmentName?: string;
}): Promise<string> {
  const draftId = params.draftId || generateMessageId();
  const threadId = params.threadId || generateMessageId();
  const cleanAttachment = (params.attachmentName || '').trim();
  const path = `mailboxes/${params.sender.userId}/messages/${draftId}`;

  const payload: Record<string, unknown> = {
    threadId,
    ownerUid: params.sender.userId,
    ownerEmail: params.sender.email,
    senderUid: params.sender.userId,
    senderEmail: params.sender.email,
    senderName: params.sender.displayName,
    recipientEmails: params.toInput.trim(),
    ccEmails: params.ccInput.trim(),
    subject: params.subject.trim(),
    body: params.body,
    snippet: createSnippet(params.body),
    folder: 'DRAFTS',
    read: true,
    starred: false,
    updatedAt: serverTimestamp(),
  };

  if (!params.draftId) {
    payload.createdAt = serverTimestamp();
  }
  if (cleanAttachment) {
    payload.attachmentName = cleanAttachment;
  }

  try {
    if (params.draftId) {
      await setDoc(doc(db, 'mailboxes', params.sender.userId, 'messages', draftId), payload, {
        merge: true,
      });
    } else {
      await setDoc(doc(db, 'mailboxes', params.sender.userId, 'messages', draftId), payload);
    }
    return draftId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateMessageFields(
  uid: string,
  messageId: string,
  updates: Partial<Pick<MailMessage, 'read' | 'starred' | 'folder'>>
): Promise<void> {
  const path = `mailboxes/${uid}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'mailboxes', uid, 'messages', messageId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchUpdateMessages(
  uid: string,
  messageIds: string[],
  updates: Partial<Pick<MailMessage, 'read' | 'starred' | 'folder'>>
): Promise<void> {
  if (messageIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of messageIds) {
    batch.update(doc(db, 'mailboxes', uid, 'messages', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `mailboxes/${uid}/messages`);
  }
}

export async function deleteMessagesForever(uid: string, messageIds: string[]): Promise<void> {
  if (messageIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of messageIds) {
    batch.delete(doc(db, 'mailboxes', uid, 'messages', id));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `mailboxes/${uid}/messages`);
  }
}

export async function updateMemberDisplayName(
  profile: UserProfile,
  newDisplayName: string
): Promise<void> {
  const cleanName = newDisplayName.trim();
  if (cleanName.length < 2 || cleanName.length > 60) {
    throw new Error('Display name must be between 2 and 60 characters.');
  }
  const batch = writeBatch(db);
  const now = serverTimestamp();
  batch.update(doc(db, 'users', profile.userId), {
    displayName: cleanName,
    updatedAt: now,
  });
  batch.update(doc(db, 'directory', profile.handle), {
    displayName: cleanName,
    updatedAt: now,
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${profile.userId}`);
  }
}

export async function toggleMemberActiveStatus(
  member: UserProfile,
  nextActive: boolean,
  reason?: string
): Promise<void> {
  const batch = writeBatch(db);
  const now = serverTimestamp();
  const cleanReason = (reason || '').trim().slice(0, 240);

  const userUpdates: Record<string, unknown> = {
    active: nextActive,
    updatedAt: now,
  };
  if (nextActive || !cleanReason) {
    userUpdates.suspensionReason = deleteField();
  } else {
    userUpdates.suspensionReason = cleanReason;
  }

  batch.update(doc(db, 'users', member.userId), userUpdates);
  batch.update(doc(db, 'directory', member.handle), {
    active: nextActive,
    updatedAt: now,
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${member.userId}`);
  }
}

export async function createInviteCode(params: {
  code: string;
  note: string;
  suggestedHandle: string;
  maxUses: number;
  expirationDays?: number | null;
  admin: UserProfile;
}): Promise<void> {
  const code = params.code.trim().toUpperCase();
  if (!/^ALV-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code) && code.length < 6) {
    throw new Error('Invite code must follow a valid format such as ALV-XXXX-YYYY.');
  }

  const note = params.note.trim().slice(0, 80);
  const suggestedHandle = normalizeHandle(params.suggestedHandle).slice(0, 32);
  const maxUses =
    params.maxUses === -1 ? -1 : Math.max(1, Math.min(500, Math.round(params.maxUses)));

  const now = serverTimestamp();
  const payload: Record<string, unknown> = {
    note,
    suggestedHandle,
    maxUses,
    usedCount: 0,
    revoked: false,
    createdByUid: auth.currentUser?.uid || params.admin.userId,
    createdByEmail: params.admin.email,
    createdAt: now,
    updatedAt: now,
  };

  if (params.expirationDays && params.expirationDays > 0) {
    payload.expiresAt = Timestamp.fromMillis(Date.now() + params.expirationDays * 86400000);
  }

  try {
    await setDoc(doc(db, 'invites', code), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invites/${code}`);
  }
}

export async function setInviteRevoked(code: string, revoked: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'invites', code), {
      revoked,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invites/${code}`);
  }
}

export async function deleteInviteCode(code: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'invites', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `invites/${code}`);
  }
}

// --- Mailbox Preferences (Signature & Auto-Reply) ---

export const DEFAULT_MAILBOX_PREFERENCES: MailboxPreferences = {
  signatureEnabled: false,
  signatureText: '',
  autoReplyEnabled: false,
  autoReplySubject: '',
  autoReplyBody: '',
};

export async function saveMailboxPreferences(
  mailboxId: string,
  prefs: {
    signatureEnabled: boolean;
    signatureText: string;
    autoReplyEnabled: boolean;
    autoReplySubject: string;
    autoReplyBody: string;
  },
  wasAutoReplyEnabled: boolean
): Promise<void> {
  const path = `mailboxes/${mailboxId}/settings/preferences`;
  const payload: Record<string, unknown> = {
    signatureEnabled: Boolean(prefs.signatureEnabled),
    signatureText: prefs.signatureText.slice(0, 1000),
    autoReplyEnabled: Boolean(prefs.autoReplyEnabled),
    autoReplySubject: prefs.autoReplySubject.trim().slice(0, 120),
    autoReplyBody: prefs.autoReplyBody.slice(0, 2000),
    updatedAt: serverTimestamp(),
  };
  if (prefs.autoReplyEnabled && !wasAutoReplyEnabled) {
    payload.autoReplyEnabledAt = serverTimestamp();
  }
  try {
    await setDoc(doc(db, 'mailboxes', mailboxId, 'settings', 'preferences'), payload, {
      merge: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Email Templates ---

export async function saveEmailTemplate(
  mailboxId: string,
  template: {
    id?: string;
    name: string;
    subject: string;
    body: string;
  }
): Promise<string> {
  const cleanName = template.name.trim().slice(0, 60);
  if (!cleanName) {
    throw new Error('Give your template a short name.');
  }
  const templateId = template.id || generateMessageId();
  const path = `mailboxes/${mailboxId}/templates/${templateId}`;
  const payload: Record<string, unknown> = {
    name: cleanName,
    subject: template.subject.trim().slice(0, 160),
    body: template.body.slice(0, 10000),
    updatedAt: serverTimestamp(),
  };
  if (!template.id) {
    payload.createdAt = serverTimestamp();
  }
  try {
    await setDoc(doc(db, 'mailboxes', mailboxId, 'templates', templateId), payload, {
      merge: true,
    });
    return templateId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteEmailTemplate(mailboxId: string, templateId: string): Promise<void> {
  const path = `mailboxes/${mailboxId}/templates/${templateId}`;
  try {
    await deleteDoc(doc(db, 'mailboxes', mailboxId, 'templates', templateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Auto-Reply 24h Cooldown Tracking ---

function senderEmailToKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_')
    .slice(0, 100);
}

export async function shouldSendAutoReply(
  mailboxId: string,
  senderEmail: string
): Promise<boolean> {
  const key = senderEmailToKey(senderEmail);
  if (!key) return false;
  try {
    const snap = await getDoc(doc(db, 'mailboxes', mailboxId, 'autoReplies', key));
    if (!snap.exists()) return true;
    const sentAt = snap.data()?.sentAt?.toMillis?.() ?? 0;
    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    return Date.now() - sentAt >= ONE_DAY_MS;
  } catch {
    return false;
  }
}

export async function recordAutoReplySent(
  mailboxId: string,
  senderEmail: string
): Promise<void> {
  const key = senderEmailToKey(senderEmail);
  if (!key) return;
  try {
    await setDoc(doc(db, 'mailboxes', mailboxId, 'autoReplies', key), {
      senderEmail: senderEmail.trim().toLowerCase(),
      sentAt: serverTimestamp(),
    });
  } catch {
    // non-fatal cooldown marker
  }
}

export function formatWithSignature(
  body: string,
  prefs: MailboxPreferences
): string {
  const sig = prefs.signatureText.trim();
  if (!prefs.signatureEnabled || !sig) return body;
  const sigBlock = `-- \n${sig}`;
  if (!body.trim()) return `\n\n${sigBlock}`;
  return `${body}\n\n${sigBlock}`;
}

// --- Admin Account Deletion ---

export async function deleteMemberAccount(member: UserProfile): Promise<void> {
  const mailboxId = member.userId;

  // Clean up subcollections in safe chunks (<= 400 per batch)
  const subcollections = ['messages', 'templates', 'autoReplies', 'blocked'];
  for (const sub of subcollections) {
    let safetyCounter = 0;
    while (safetyCounter < 20) {
      safetyCounter += 1;
      const snap = await getDocs(query(collection(db, 'mailboxes', mailboxId, sub), limit(400)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      for (const docSnap of snap.docs) {
        batch.delete(docSnap.ref);
      }
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `mailboxes/${mailboxId}/${sub}`);
      }
      if (snap.size < 400) break;
    }
  }

  // Delete settings doc, directory handle, and user profile in one final batch
  const finalBatch = writeBatch(db);
  finalBatch.delete(doc(db, 'mailboxes', mailboxId, 'settings', 'preferences'));
  if (member.handle) {
    finalBatch.delete(doc(db, 'directory', member.handle));
  }
  finalBatch.delete(doc(db, 'users', mailboxId));

  try {
    await finalBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${mailboxId}`);
  }
}

// --- Blocked Senders ---

export async function blockSender(params: {
  mailboxId: string;
  senderEmail: string;
  senderName?: string;
  reason?: string;
}): Promise<string> {
  const cleanEmail = params.senderEmail.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Enter a valid email address to block.');
  }
  const key = senderEmailToKey(cleanEmail);
  const path = `mailboxes/${params.mailboxId}/blocked/${key}`;
  const payload: Record<string, unknown> = {
    senderEmail: cleanEmail.slice(0, 120),
    senderName: (params.senderName || '').trim().slice(0, 80),
    reason: (params.reason || '').trim().slice(0, 160),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'mailboxes', params.mailboxId, 'blocked', key), payload);
    return key;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function unblockSender(mailboxId: string, blockIdOrEmail: string): Promise<void> {
  const key = blockIdOrEmail.includes('@') ? senderEmailToKey(blockIdOrEmail) : blockIdOrEmail;
  const path = `mailboxes/${mailboxId}/blocked/${key}`;
  try {
    await deleteDoc(doc(db, 'mailboxes', mailboxId, 'blocked', key));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Moderation Email Alerts & Auto-Quarantine on Report ---

export const MODERATION_SENDER_UID = 'alcove-moderation';
export const MODERATION_SENDER_EMAIL = `moderation@${ALCOVE_DOMAIN}`;

export async function syncAdminDirectoryRole(profile: UserProfile): Promise<void> {
  if (profile.role !== 'ADMIN' || !profile.handle) return;
  try {
    const dirRef = doc(db, 'directory', profile.handle);
    const snap = await getDoc(dirRef);
    if (!snap.exists()) return;
    if (snap.data()?.role === 'ADMIN') return;
    await updateDoc(dirRef, {
      role: 'ADMIN',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal sync
  }
}

async function sendModerationAlertsToAdmins(params: {
  reason: SafetyReportReason;
  reporterName: string;
  reporterEmail: string;
  reportedSenderEmail: string;
  reportedSenderName: string;
  subject: string;
  bodySnippet: string;
  details: string;
  autoQuarantined: boolean;
}): Promise<number> {
  let adminEntries: DirectoryEntry[] = [];
  try {
    const snap = await getDocs(query(collection(db, 'directory'), limit(200)));
    adminEntries = snap.docs
      .map((d) => d.data() as DirectoryEntry)
      .filter((e) => e.role === 'ADMIN' && e.active && e.ownerUid);
  } catch (err) {
    console.warn('Could not load admin directory entries for moderation alert:', err);
    return 0;
  }

  if (adminEntries.length === 0) return 0;

  const reasonLabel =
    params.reason === 'PHISHING'
      ? 'Phishing'
      : params.reason === 'SPAM'
      ? 'Spam'
      : params.reason === 'IMPERSONATION'
      ? 'Impersonation'
      : 'Harassment';

  const cleanSubject = (params.subject || '(No subject)').slice(0, 140);
  const alertSubject = params.autoQuarantined
    ? `[Quarantined] ${reasonLabel} report: ${cleanSubject}`
    : `[Safety Report] ${reasonLabel}: ${cleanSubject}`;

  const lines = [
    `A new ${reasonLabel.toLowerCase()} report needs admin review.`,
    '',
    `Status: ${params.autoQuarantined ? 'Automatically quarantined until reviewed' : 'Open safety report (awaiting review)'}`,
    `Reported by: ${params.reporterName} <${params.reporterEmail}>`,
    `Reported sender: ${params.reportedSenderName || params.reportedSenderEmail} <${params.reportedSenderEmail}>`,
    `Original subject: ${cleanSubject}`,
  ];
  if (params.details.trim()) {
    lines.push(`Reporter note: ${params.details.trim()}`);
  }
  if (params.bodySnippet.trim()) {
    lines.push('', `Preview:`, params.bodySnippet.trim().slice(0, 500));
  }
  lines.push(
    '',
    `Open Admin → Safety Reports or Admin → Quarantine to inspect the message, pull any remaining copies, release it back out, or suspend/delete the sender.`
  );
  const alertBody = lines.join('\n').slice(0, 3900);
  const snippet = createSnippet(alertBody);

  const uniqueAdmins = new Map<string, DirectoryEntry>();
  for (const entry of adminEntries) {
    uniqueAdmins.set(entry.ownerUid, entry);
  }

  let sentCount = 0;
  const now = serverTimestamp();
  const batch = writeBatch(db);
  for (const adminEntry of uniqueAdmins.values()) {
    const msgId = generateMessageId();
    const threadId = generateMessageId();
    batch.set(doc(db, 'mailboxes', adminEntry.ownerUid, 'messages', msgId), {
      threadId,
      ownerUid: adminEntry.ownerUid,
      ownerEmail: adminEntry.email,
      senderUid: MODERATION_SENDER_UID,
      senderEmail: MODERATION_SENDER_EMAIL,
      senderName: 'Alcove Moderation',
      recipientEmails: adminEntry.email,
      ccEmails: '',
      subject: alertSubject.slice(0, 200),
      body: alertBody,
      snippet,
      folder: 'INBOX',
      read: false,
      starred: false,
      createdAt: now,
      updatedAt: now,
    });
    sentCount += 1;
  }

  try {
    await batch.commit();
    return sentCount;
  } catch (err) {
    console.warn('Moderation alert email batch failed:', err);
    return 0;
  }
}

// --- Safety Reports (Phishing / Spam / Harassment / Impersonation) ---

export async function submitSafetyReport(params: {
  reporter: UserProfile;
  message: MailMessage;
  reason: SafetyReportReason;
  details: string;
  moveToSpam: boolean;
  blockThisSender: boolean;
}): Promise<{ reportId: string; quarantineId?: string; autoQuarantined: boolean }> {
  const reportId = generateMessageId();
  const path = `safetyReports/${reportId}`;
  const autoQuarantined = params.reason === 'PHISHING' || params.reason === 'SPAM';
  const bodySnippet = (params.message.body || '').replace(/\s+/g, ' ').trim().slice(0, 600);
  const cleanDetails = params.details.trim().slice(0, 500);
  const cleanSubject = (params.message.subject || '(No subject)').slice(0, 200);
  const cleanSenderEmail = params.message.senderEmail.trim().toLowerCase().slice(0, 120);

  let quarantineId: string | undefined;

  if (autoQuarantined) {
    quarantineId = generateMessageId();
    const copyId = generateMessageId();
    const now = serverTimestamp();

    const qPayload: Record<string, unknown> = {
      threadId: (params.message.threadId || params.message.id).slice(0, 128),
      senderUid: (params.message.senderUid || '').slice(0, 128),
      senderEmail: cleanSenderEmail,
      senderName: (params.message.senderName || cleanSenderEmail).slice(0, 80),
      recipientEmails: params.message.recipientEmails || params.reporter.email,
      ccEmails: params.message.ccEmails || '',
      subject: cleanSubject,
      body: (params.message.body || '').slice(0, 50000),
      snippet: createSnippet(params.message.body || ''),
      reason: params.reason,
      sourceReportId: reportId,
      reporterUid: params.reporter.userId,
      autoQuarantined: true,
      status: 'QUARANTINED',
      pulledFromCount: 1,
      quarantinedByEmail: params.reporter.email,
      quarantinedAt: now,
      updatedAt: now,
    };
    if (params.message.attachmentName) {
      qPayload.attachmentName = params.message.attachmentName;
    }

    const copyPayload: Record<string, unknown> = {
      ownerUid: params.reporter.userId,
      ownerEmail: params.reporter.email,
      originalMessageId: params.message.id,
      originalFolder: params.message.folder,
      originalRead: Boolean(params.message.read),
      originalStarred: Boolean(params.message.starred),
      threadId: params.message.threadId || params.message.id,
      senderUid: params.message.senderUid || '',
      senderEmail: cleanSenderEmail,
      senderName: params.message.senderName || cleanSenderEmail,
      recipientEmails: params.message.recipientEmails || '',
      ccEmails: params.message.ccEmails || '',
      subject: cleanSubject,
      body: (params.message.body || '').slice(0, 50000),
      snippet: params.message.snippet || createSnippet(params.message.body || ''),
    };
    if (params.message.attachmentName) {
      copyPayload.attachmentName = params.message.attachmentName;
    }
    if (params.message.isAutoReply) {
      copyPayload.isAutoReply = true;
    }
    if (params.message.createdAt) {
      copyPayload.originalCreatedAt = params.message.createdAt;
    }

    const qBatch = writeBatch(db);
    qBatch.set(doc(db, 'quarantine', quarantineId), qPayload);
    qBatch.set(doc(db, 'quarantine', quarantineId, 'copies', copyId), copyPayload);
    qBatch.delete(doc(db, 'mailboxes', params.reporter.userId, 'messages', params.message.id));

    try {
      await qBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `quarantine/${quarantineId}`);
    }
  }

  const reportPayload: Record<string, unknown> = {
    reporterUid: params.reporter.userId,
    reporterEmail: params.reporter.email.slice(0, 120),
    reporterName: params.reporter.displayName.slice(0, 80),
    reportedSenderUid: (params.message.senderUid || '').slice(0, 128),
    reportedSenderEmail: cleanSenderEmail,
    reportedSenderName: (params.message.senderName || '').slice(0, 80),
    messageId: params.message.id.slice(0, 128),
    threadId: (params.message.threadId || params.message.id).slice(0, 128),
    subject: cleanSubject,
    bodySnippet,
    reason: params.reason,
    details: cleanDetails,
    status: 'OPEN' as SafetyReportStatus,
    autoQuarantined,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (quarantineId) {
    reportPayload.quarantineId = quarantineId;
    reportPayload.autoPullPending = true;
  }

  try {
    await setDoc(doc(db, 'safetyReports', reportId), reportPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  if (params.blockThisSender && params.message.senderEmail) {
    await blockSender({
      mailboxId: params.reporter.userId,
      senderEmail: params.message.senderEmail,
      senderName: params.message.senderName,
      reason: `Reported as ${params.reason.toLowerCase()}`,
    });
  }

  if (!autoQuarantined && params.moveToSpam) {
    await updateMessageFields(params.reporter.userId, params.message.id, {
      folder: 'SPAM',
      read: true,
    });
  }

  // Send moderation email alert to every active admin mailbox
  await sendModerationAlertsToAdmins({
    reason: params.reason,
    reporterName: params.reporter.displayName,
    reporterEmail: params.reporter.email,
    reportedSenderEmail: cleanSenderEmail,
    reportedSenderName: params.message.senderName || cleanSenderEmail,
    subject: cleanSubject,
    bodySnippet,
    details: cleanDetails,
    autoQuarantined,
  });

  return { reportId, quarantineId, autoQuarantined };
}

export async function updateSafetyReportStatus(params: {
  reportId: string;
  status: SafetyReportStatus;
  adminEmail: string;
  adminNote?: string;
}): Promise<void> {
  const path = `safetyReports/${params.reportId}`;
  const payload: Record<string, unknown> = {
    status: params.status,
    updatedAt: serverTimestamp(),
  };
  if (params.adminNote !== undefined) {
    payload.adminNote = params.adminNote.trim().slice(0, 300);
  }
  if (params.status === 'OPEN') {
    payload.resolvedByEmail = deleteField();
    payload.resolvedAt = deleteField();
  } else {
    payload.resolvedByEmail = params.adminEmail.slice(0, 120);
    payload.resolvedAt = serverTimestamp();
  }
  try {
    await updateDoc(doc(db, 'safetyReports', params.reportId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSafetyReport(reportId: string): Promise<void> {
  const path = `safetyReports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'safetyReports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Domain-Wide Phishing Quarantine & Release ---

export async function quarantineMessageAcrossMailboxes(params: {
  admin: UserProfile;
  members: UserProfile[];
  threadId: string;
  messageId?: string;
  senderUid: string;
  senderEmail: string;
  senderName: string;
  subject: string;
  fallbackBody: string;
  reason: SafetyReportReason;
  sourceReportId?: string;
}): Promise<{ quarantineId: string; pulledCount: number }> {
  const targetSender = params.senderEmail.trim().toLowerCase();
  const targetSubject = (params.subject || '').trim();
  const matchedMap = new Map<string, { ownerUid: string; ownerEmail: string; id: string; data: Omit<MailMessage, 'id'> }>();

  // Scan every mailbox for copies matching this reported email (no composite index needed)
  for (const member of params.members) {
    const uid = member.userId;
    try {
      const bySenderSnap = await getDocs(
        query(
          collection(db, 'mailboxes', uid, 'messages'),
          where('senderEmail', '==', targetSender),
          limit(200)
        )
      );
      for (const docSnap of bySenderSnap.docs) {
        const data = docSnap.data() as Omit<MailMessage, 'id'>;
        if (data.folder === 'DRAFTS') continue;
        const msgSubject = (data.subject || '').trim();
        const isMatch =
          (params.messageId && docSnap.id === params.messageId) ||
          (params.threadId && data.threadId === params.threadId && msgSubject === targetSubject) ||
          (targetSubject !== '' && msgSubject === targetSubject);
        if (isMatch) {
          matchedMap.set(`${uid}/${docSnap.id}`, {
            ownerUid: uid,
            ownerEmail: data.ownerEmail || member.email,
            id: docSnap.id,
            data,
          });
        }
      }
    } catch (error) {
      console.warn(`Quarantine scan skipped for ${member.email}:`, error);
    }

    if (params.threadId) {
      try {
        const byThreadSnap = await getDocs(
          query(
            collection(db, 'mailboxes', uid, 'messages'),
            where('threadId', '==', params.threadId),
            limit(50)
          )
        );
        for (const docSnap of byThreadSnap.docs) {
          const key = `${uid}/${docSnap.id}`;
          if (matchedMap.has(key)) continue;
          const data = docSnap.data() as Omit<MailMessage, 'id'>;
          if (data.folder === 'DRAFTS') continue;
          const msgSender = (data.senderEmail || '').trim().toLowerCase();
          const msgSubject = (data.subject || '').trim();
          const isMatch =
            (params.messageId && docSnap.id === params.messageId) ||
            (msgSender === targetSender && msgSubject === targetSubject);
          if (isMatch) {
            matchedMap.set(key, {
              ownerUid: uid,
              ownerEmail: data.ownerEmail || member.email,
              id: docSnap.id,
              data,
            });
          }
        }
      } catch (error) {
        console.warn(`Quarantine thread scan skipped for ${member.email}:`, error);
      }
    }
  }

  const pulledList = Array.from(matchedMap.values());
  const sample = pulledList[0]?.data;
  const quarantineId = generateMessageId();
  const now = serverTimestamp();

  const recipientSet = new Set<string>();
  const ccSet = new Set<string>();
  for (const item of pulledList) {
    for (const addr of parseRecipientList(item.data.recipientEmails || '')) {
      recipientSet.add(addr);
    }
    for (const addr of parseRecipientList(item.data.ccEmails || '')) {
      ccSet.add(addr);
    }
  }

  const qPayload: Record<string, unknown> = {
    threadId: sample?.threadId || params.threadId || quarantineId,
    senderUid: sample?.senderUid || params.senderUid,
    senderEmail: sample?.senderEmail || targetSender,
    senderName: sample?.senderName || params.senderName || targetSender,
    recipientEmails: Array.from(recipientSet).join(', ') || sample?.recipientEmails || '',
    ccEmails: Array.from(ccSet).join(', ') || sample?.ccEmails || '',
    subject: sample?.subject || params.subject || '(No subject)',
    body: sample?.body || params.fallbackBody || '',
    snippet: createSnippet(sample?.body || params.fallbackBody || ''),
    reason: params.reason,
    status: 'QUARANTINED',
    pulledFromCount: pulledList.length,
    quarantinedByEmail: params.admin.email,
    quarantinedAt: now,
    updatedAt: now,
  };
  if (sample?.attachmentName) {
    qPayload.attachmentName = sample.attachmentName;
  }
  if (params.sourceReportId) {
    qPayload.sourceReportId = params.sourceReportId;
  }

  try {
    await setDoc(doc(db, 'quarantine', quarantineId), qPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `quarantine/${quarantineId}`);
  }

  // Write copy snapshots and delete live mailbox messages in chunks (<= 180 copies per batch = 360 ops)
  const chunkSize = 180;
  for (let i = 0; i < pulledList.length; i += chunkSize) {
    const chunk = pulledList.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const copyId = generateMessageId();
      const copyPayload: Record<string, unknown> = {
        ownerUid: item.ownerUid,
        ownerEmail: item.ownerEmail,
        originalMessageId: item.id,
        originalFolder: item.data.folder,
        originalRead: Boolean(item.data.read),
        originalStarred: Boolean(item.data.starred),
        threadId: item.data.threadId || params.threadId,
        senderUid: item.data.senderUid || params.senderUid,
        senderEmail: item.data.senderEmail || targetSender,
        senderName: item.data.senderName || params.senderName,
        recipientEmails: item.data.recipientEmails || '',
        ccEmails: item.data.ccEmails || '',
        subject: item.data.subject || params.subject || '(No subject)',
        body: item.data.body || '',
        snippet: item.data.snippet || createSnippet(item.data.body || ''),
      };
      if (item.data.attachmentName) {
        copyPayload.attachmentName = item.data.attachmentName;
      }
      if (item.data.isAutoReply) {
        copyPayload.isAutoReply = true;
      }
      if (item.data.createdAt) {
        copyPayload.originalCreatedAt = item.data.createdAt;
      }
      batch.set(doc(db, 'quarantine', quarantineId, 'copies', copyId), copyPayload);
      batch.delete(doc(db, 'mailboxes', item.ownerUid, 'messages', item.id));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `quarantine/${quarantineId}/copies`);
    }
  }

  if (params.sourceReportId) {
    try {
      await updateDoc(doc(db, 'safetyReports', params.sourceReportId), {
        quarantineId,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.warn('Could not link quarantineId to safety report:', error);
    }
  }

  return { quarantineId, pulledCount: pulledList.length };
}

export async function fetchQuarantineCopies(quarantineId: string): Promise<QuarantineCopy[]> {
  const path = `quarantine/${quarantineId}/copies`;
  try {
    const snap = await getDocs(query(collection(db, 'quarantine', quarantineId, 'copies'), limit(250)));
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<QuarantineCopy, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function releaseQuarantinedItem(params: {
  item: QuarantineItem;
  copies: QuarantineCopy[];
  admin: UserProfile;
}): Promise<number> {
  const { item, copies, admin } = params;
  const now = serverTimestamp();

  // Re-deliver every pulled copy back into its mailbox (original folder, or INBOX/SENT)
  const chunkSize = 350;
  for (let i = 0; i < copies.length; i += chunkSize) {
    const chunk = copies.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const copy of chunk) {
      const targetId = copy.originalMessageId || generateMessageId();
      const restoredPayload: Record<string, unknown> = {
        threadId: copy.threadId || item.threadId,
        ownerUid: copy.ownerUid,
        ownerEmail: copy.ownerEmail,
        senderUid: copy.senderUid || item.senderUid,
        senderEmail: copy.senderEmail || item.senderEmail,
        senderName: copy.senderName || item.senderName,
        recipientEmails: copy.recipientEmails || item.recipientEmails,
        ccEmails: copy.ccEmails || item.ccEmails,
        subject: copy.subject || item.subject,
        body: copy.body || item.body,
        snippet: copy.snippet || item.snippet,
        folder: copy.originalFolder === 'SPAM' ? 'INBOX' : copy.originalFolder || 'INBOX',
        read: copy.originalFolder === 'SENT' ? true : Boolean(copy.originalRead),
        starred: Boolean(copy.originalStarred),
        createdAt: copy.originalCreatedAt || now,
        updatedAt: now,
      };
      if (copy.attachmentName) {
        restoredPayload.attachmentName = copy.attachmentName;
      }
      if (copy.isAutoReply) {
        restoredPayload.isAutoReply = true;
      }
      batch.set(doc(db, 'mailboxes', copy.ownerUid, 'messages', targetId), restoredPayload);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `quarantine/${item.id}/release`);
    }
  }

  try {
    await updateDoc(doc(db, 'quarantine', item.id), {
      status: 'RELEASED',
      releasedByEmail: admin.email,
      releasedAt: now,
      updatedAt: now,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `quarantine/${item.id}`);
  }

  return copies.length;
}

export async function deleteQuarantinedItem(quarantineId: string): Promise<void> {
  let safetyCounter = 0;
  while (safetyCounter < 10) {
    safetyCounter += 1;
    const snap = await getDocs(query(collection(db, 'quarantine', quarantineId, 'copies'), limit(400)));
    if (snap.empty) break;
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `quarantine/${quarantineId}/copies`);
    }
    if (snap.size < 400) break;
  }

  try {
    await deleteDoc(doc(db, 'quarantine', quarantineId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `quarantine/${quarantineId}`);
  }
}

export async function completeDomainQuarantinePull(params: {
  report: {
    id: string;
    quarantineId: string;
    threadId: string;
    messageId: string;
    reportedSenderEmail: string;
    reportedSenderName: string;
    reportedSenderUid: string;
    subject: string;
  };
  members: UserProfile[];
}): Promise<number> {
  const { report, members } = params;
  const targetSender = report.reportedSenderEmail.trim().toLowerCase();
  const targetSubject = (report.subject || '').trim();
  const matchedMap = new Map<
    string,
    { ownerUid: string; ownerEmail: string; id: string; data: Omit<MailMessage, 'id'> }
  >();

  for (const member of members) {
    const uid = member.userId;
    try {
      const bySenderSnap = await getDocs(
        query(
          collection(db, 'mailboxes', uid, 'messages'),
          where('senderEmail', '==', targetSender),
          limit(200)
        )
      );
      for (const docSnap of bySenderSnap.docs) {
        const data = docSnap.data() as Omit<MailMessage, 'id'>;
        if (data.folder === 'DRAFTS') continue;
        const msgSubject = (data.subject || '').trim();
        const isMatch =
          docSnap.id === report.messageId ||
          (report.threadId && data.threadId === report.threadId && msgSubject === targetSubject) ||
          (targetSubject !== '' && msgSubject === targetSubject);
        if (isMatch) {
          matchedMap.set(`${uid}/${docSnap.id}`, {
            ownerUid: uid,
            ownerEmail: data.ownerEmail || member.email,
            id: docSnap.id,
            data,
          });
        }
      }
    } catch {
      // skip unreachable mailbox
    }
  }

  const extraCopies = Array.from(matchedMap.values());
  const chunkSize = 180;
  for (let i = 0; i < extraCopies.length; i += chunkSize) {
    const chunk = extraCopies.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const copyId = generateMessageId();
      const copyPayload: Record<string, unknown> = {
        ownerUid: item.ownerUid,
        ownerEmail: item.ownerEmail,
        originalMessageId: item.id,
        originalFolder: item.data.folder,
        originalRead: Boolean(item.data.read),
        originalStarred: Boolean(item.data.starred),
        threadId: item.data.threadId || report.threadId,
        senderUid: item.data.senderUid || report.reportedSenderUid,
        senderEmail: item.data.senderEmail || targetSender,
        senderName: item.data.senderName || report.reportedSenderName,
        recipientEmails: item.data.recipientEmails || '',
        ccEmails: item.data.ccEmails || '',
        subject: item.data.subject || report.subject || '(No subject)',
        body: item.data.body || '',
        snippet: item.data.snippet || createSnippet(item.data.body || ''),
      };
      if (item.data.attachmentName) copyPayload.attachmentName = item.data.attachmentName;
      if (item.data.isAutoReply) copyPayload.isAutoReply = true;
      if (item.data.createdAt) copyPayload.originalCreatedAt = item.data.createdAt;
      batch.set(doc(db, 'quarantine', report.quarantineId, 'copies', copyId), copyPayload);
      batch.delete(doc(db, 'mailboxes', item.ownerUid, 'messages', item.id));
    }
    await batch.commit();
  }

  const finalizeBatch = writeBatch(db);
  if (extraCopies.length > 0) {
    finalizeBatch.update(doc(db, 'quarantine', report.quarantineId), {
      pulledFromCount: increment(extraCopies.length),
      updatedAt: serverTimestamp(),
    });
  }
  finalizeBatch.update(doc(db, 'safetyReports', report.id), {
    autoPullPending: false,
    updatedAt: serverTimestamp(),
  });
  await finalizeBatch.commit();

  return extraCopies.length;
}

export type { EmailTemplate };
