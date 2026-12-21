import { useMemo, useState } from 'react';
import { AlertCircle, Loader2, Paperclip, Send, Trash2, X } from 'lucide-react';
import { AvatarCircle } from './AvatarCircle';
import { saveDraftMessage, sendMailMessage, deleteMessagesForever } from '../lib/alcoveService';
import { extractFriendlyFirestoreMessage } from '../lib/firebase';
import type { ComposeInitialState, DirectoryEntry, UserProfile } from '../types/alcove';

interface ComposeModalProps {
  sender: UserProfile;
  directory: DirectoryEntry[];
  initial: ComposeInitialState;
  onClose: () => void;
  onSent: (recipientCount: number) => void;
  onDraftSaved: () => void;
  onDraftDiscarded: () => void;
}

export function ComposeModal({
  sender,
  directory,
  initial,
  onClose,
  onSent,
  onDraftSaved,
  onDraftDiscarded,
}: ComposeModalProps) {
  const [toInput, setToInput] = useState(initial.to || '');
  const [ccInput, setCcInput] = useState(initial.cc || '');
  const [showCc, setShowCc] = useState(Boolean(initial.cc));
  const [subject, setSubject] = useState(initial.subject || '');
  const [body, setBody] = useState(initial.body || '');
  const [attachmentName, setAttachmentName] = useState(initial.attachmentName || '');
  const [showAttachmentInput, setShowAttachmentInput] = useState(Boolean(initial.attachmentName));

  const [focusedField, setFocusedField] = useState<'to' | 'cc' | null>(null);
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeQuery = useMemo(() => {
    if (!focusedField) return '';
    const raw = focusedField === 'to' ? toInput : ccInput;
    const parts = raw.split(/[,;]/);
    return (parts[parts.length - 1] || '').trim().toLowerCase();
  }, [focusedField, toInput, ccInput]);

  const suggestions = useMemo(() => {
    if (!focusedField) return [];
    const activeList = directory.filter((entry) => entry.active);
    if (!activeQuery) return activeList.slice(0, 6);
    return activeList
      .filter(
        (entry) =>
          entry.email.toLowerCase().includes(activeQuery) ||
          entry.handle.toLowerCase().includes(activeQuery) ||
          entry.displayName.toLowerCase().includes(activeQuery)
      )
      .slice(0, 6);
  }, [focusedField, activeQuery, directory]);

  const insertSuggestion = (entry: DirectoryEntry) => {
    if (!focusedField) return;
    const current = focusedField === 'to' ? toInput : ccInput;
    const parts = current.split(/[,;]/).map((p) => p.trim());
    parts.pop();
    const existing = parts.filter(Boolean);
    if (!existing.some((e) => e.toLowerCase() === entry.email.toLowerCase())) {
      existing.push(entry.email);
    }
    const nextValue = `${existing.join(', ')}, `;
    if (focusedField === 'to') {
      setToInput(nextValue);
    } else {
      setCcInput(nextValue);
    }
    setError(null);
  };

  const hasContent = Boolean(
    toInput.trim() || ccInput.trim() || subject.trim() || body.trim() || attachmentName.trim()
  );

  const handleCloseOrSaveDraft = async () => {
    if (!hasContent) {
      onClose();
      return;
    }
    setSavingDraft(true);
    setError(null);
    try {
      await saveDraftMessage({
        sender,
        draftId: initial.draftId,
        threadId: initial.threadId,
        toInput,
        ccInput,
        subject,
        body,
        attachmentName,
      });
      onDraftSaved();
    } catch (err) {
      setError(extractFriendlyFirestoreMessage(err));
      setSavingDraft(false);
    }
  };

  const handleDiscard = async () => {
    if (initial.draftId) {
      setSavingDraft(true);
      try {
        await deleteMessagesForever(sender.userId, [initial.draftId]);
        onDraftDiscarded();
      } catch (err) {
        setError(extractFriendlyFirestoreMessage(err));
        setSavingDraft(false);
      }
      return;
    }
    onClose();
  };

  const handleSend = async () => {
    setError(null);
    if (!toInput.trim()) {
      setError('Add at least one @alcovemail.com recipient.');
      return;
    }
    setSending(true);
    try {
      const res = await sendMailMessage({
        sender,
        toInput,
        ccInput,
        subject,
        body,
        attachmentName,
        threadId: initial.threadId,
        draftId: initial.draftId,
      });
      onSent(res.recipientCount);
    } catch (err) {
      setError(extractFriendlyFirestoreMessage(err));
      setSending(false);
    }
  };

  const modalTitle =
    initial.mode === 'reply'
      ? 'Reply'
      : initial.mode === 'replyAll'
      ? 'Reply All'
      : initial.mode === 'forward'
      ? 'Forward'
      : initial.mode === 'draft'
      ? 'Draft'
      : 'New Message';

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/35 backdrop-blur-[2px] flex items-end min-[840px]:items-center justify-center p-0 min-[840px]:p-6 animate-fade-in"
      onClick={handleCloseOrSaveDraft}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={modalTitle}
        onClick={(e) => e.stopPropagation()}
        className="w-full min-[840px]:max-w-[660px] h-[94dvh] min-[840px]:h-[min(680px,88vh)] rounded-t-[26px] min-[840px]:rounded-[26px] bg-surface border border-hairline flex flex-col overflow-hidden animate-sheet-in"
      >
        {/* Minimal sheet header */}
        <header className="shrink-0 h-14 px-4 sm:px-5 border-b border-hairline flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={sending || savingDraft}
            onClick={handleCloseOrSaveDraft}
            className="h-9 px-3 rounded-[12px] inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            {savingDraft ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <X className="w-4 h-4" />
            )}
            <span>{hasContent ? 'Save draft' : 'Close'}</span>
          </button>

          <h2 className="text-[15px] font-semibold tracking-title text-ink truncate">
            {modalTitle}
          </h2>

          <button
            type="button"
            disabled={sending || savingDraft}
            onClick={handleSend}
            className="h-9 px-4 rounded-[12px] bg-accent hover:bg-accent-hover text-white text-[14px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            {sending ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Sending
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                Send
              </>
            )}
          </button>
        </header>

        {error && (
          <div className="shrink-0 mx-5 mt-3 flex items-start gap-2 rounded-[12px] bg-status-destructive/8 border border-status-destructive/20 px-3.5 py-2.5 text-[13px] text-status-destructive">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Recipient & Subject fields */}
        <div className="shrink-0 px-5 divide-y divide-hairline border-b border-hairline relative">
          {/* To */}
          <div className="flex items-center gap-3 py-2.5 relative">
            <label htmlFor="compose-to" className="w-14 shrink-0 text-[13.5px] text-ink-secondary">
              To
            </label>
            <input
              id="compose-to"
              type="text"
              autoFocus={initial.mode === 'new' && !initial.to}
              value={toInput}
              onChange={(e) => {
                setToInput(e.target.value);
                setError(null);
              }}
              onFocus={() => setFocusedField('to')}
              onBlur={() => window.setTimeout(() => setFocusedField((f) => (f === 'to' ? null : f)), 160)}
              placeholder="name@alcovemail.com"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="flex-1 min-w-0 bg-transparent text-[14.5px] text-ink placeholder:text-ink-secondary/60 focus:outline-none py-1"
            />
            {!showCc && (
              <button
                type="button"
                onClick={() => setShowCc(true)}
                className="text-[13px] font-medium text-ink-secondary hover:text-ink cursor-pointer px-1.5"
              >
                Cc
              </button>
            )}
          </div>

          {/* Cc */}
          {showCc && (
            <div className="flex items-center gap-3 py-2.5">
              <label htmlFor="compose-cc" className="w-14 shrink-0 text-[13.5px] text-ink-secondary">
                Cc
              </label>
              <input
                id="compose-cc"
                type="text"
                value={ccInput}
                onChange={(e) => {
                  setCcInput(e.target.value);
                  setError(null);
                }}
                onFocus={() => setFocusedField('cc')}
                onBlur={() => window.setTimeout(() => setFocusedField((f) => (f === 'cc' ? null : f)), 160)}
                placeholder="Add recipients"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="flex-1 min-w-0 bg-transparent text-[14.5px] text-ink placeholder:text-ink-secondary/60 focus:outline-none py-1"
              />
            </div>
          )}

          {/* Subject */}
          <div className="flex items-center gap-3 py-2.5">
            <label htmlFor="compose-subject" className="w-14 shrink-0 text-[13.5px] text-ink-secondary">
              Subject
            </label>
            <input
              id="compose-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="flex-1 min-w-0 bg-transparent text-[14.5px] text-ink font-medium placeholder:font-normal placeholder:text-ink-secondary/60 focus:outline-none py-1"
            />
          </div>

          {/* Live autocomplete dropdown from /directory */}
          {focusedField && suggestions.length > 0 && (
            <div className="absolute left-5 right-5 top-[48px] z-20 rounded-[16px] bg-surface border border-hairline shadow-[0_12px_32px_rgba(0,0,0,0.08)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.5)] py-1.5 max-h-60 overflow-y-auto">
              {suggestions.map((entry) => (
                <button
                  key={entry.handle}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insertSuggestion(entry);
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-3 text-left hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <AvatarCircle
                    name={entry.displayName}
                    email={entry.email}
                    colorIndex={entry.avatarColorIndex}
                    size="xs"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-medium text-ink truncate">
                      {entry.displayName}
                    </div>
                    <div className="text-[12px] text-ink-secondary truncate">{entry.email}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Body canvas */}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write your message…"
          className="flex-1 w-full resize-none px-5 py-4 bg-transparent mail-body-prose placeholder:text-ink-secondary/55 focus:outline-none alcove-scroll"
        />

        {/* Attachment filename input */}
        {showAttachmentInput && (
          <div className="shrink-0 mx-5 mb-3 flex items-center gap-2.5 px-3.5 py-2 rounded-[12px] bg-surface-subtle border border-hairline">
            <Paperclip className="w-4 h-4 text-ink-secondary shrink-0" />
            <input
              type="text"
              value={attachmentName}
              onChange={(e) => setAttachmentName(e.target.value)}
              placeholder="Attachment filename (e.g. proposal.pdf)"
              className="flex-1 min-w-0 bg-transparent text-[13.5px] text-ink placeholder:text-ink-secondary/60 focus:outline-none"
            />
            <button
              type="button"
              aria-label="Remove attachment"
              onClick={() => {
                setAttachmentName('');
                setShowAttachmentInput(false);
              }}
              className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Footer toolbar */}
        <footer className="shrink-0 px-5 py-3 border-t border-hairline bg-surface-subtle/60 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowAttachmentInput((v) => !v)}
            className="h-9 px-3 rounded-[12px] text-[13px] font-medium text-ink-secondary hover:text-ink hover:bg-surface-muted inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Paperclip className="w-4 h-4" />
            {showAttachmentInput ? 'Hide attachment' : 'Attach filename'}
          </button>

          <button
            type="button"
            disabled={sending || savingDraft}
            onClick={handleDiscard}
            className="h-9 px-3 rounded-[12px] text-[13px] font-medium text-ink-secondary hover:text-status-destructive hover:bg-status-destructive/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            Discard
          </button>
        </footer>
      </div>
    </div>
  );
}
