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

export type { EmailTemplate };
