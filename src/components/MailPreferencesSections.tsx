import React, { useEffect, useState } from 'react';
import { Check, FileText, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';
import {
  deleteEmailTemplate,
  saveEmailTemplate,
  saveMailboxPreferences,
} from '../lib/alcoveService';
import { extractFriendlyFirestoreMessage } from '../lib/firebase';
import type { EmailTemplate, MailboxPreferences } from '../types/alcove';

interface MailPreferencesSectionsProps {
  mailboxId: string;
  preferences: MailboxPreferences;
  templates: EmailTemplate[];
  onNotify: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

export function MailPreferencesSections({
  mailboxId,
  preferences,
  templates,
  onNotify,
}: MailPreferencesSectionsProps) {
  const [sigEnabled, setSigEnabled] = useState(preferences.signatureEnabled);
  const [sigText, setSigText] = useState(preferences.signatureText);
  const [autoEnabled, setAutoEnabled] = useState(preferences.autoReplyEnabled);
  const [autoSubject, setAutoSubject] = useState(preferences.autoReplySubject);
  const [autoBody, setAutoBody] = useState(preferences.autoReplyBody);

  const [savingSig, setSavingSig] = useState(false);
  const [savingAuto, setSavingAuto] = useState(false);

  // Template modal state
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | undefined>(undefined);
  const [tplName, setTplName] = useState('');
  const [tplSubject, setTplSubject] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [savingTpl, setSavingTpl] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<EmailTemplate | null>(null);
  const [deletingTpl, setDeletingTpl] = useState(false);

  useEffect(() => {
    setSigEnabled(preferences.signatureEnabled);
    setSigText(preferences.signatureText);
    setAutoEnabled(preferences.autoReplyEnabled);
    setAutoSubject(preferences.autoReplySubject);
    setAutoBody(preferences.autoReplyBody);
  }, [
    mailboxId,
    preferences.signatureEnabled,
    preferences.signatureText,
    preferences.autoReplyEnabled,
    preferences.autoReplySubject,
    preferences.autoReplyBody,
  ]);

  const sigDirty =
    sigEnabled !== preferences.signatureEnabled || sigText !== preferences.signatureText;

  const autoDirty =
    autoEnabled !== preferences.autoReplyEnabled ||
    autoSubject !== preferences.autoReplySubject ||
    autoBody !== preferences.autoReplyBody;

  const handleSaveSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSig(true);
    try {
      await saveMailboxPreferences(
        mailboxId,
        {
          signatureEnabled: sigEnabled,
          signatureText: sigText,
          autoReplyEnabled: preferences.autoReplyEnabled,
          autoReplySubject: preferences.autoReplySubject,
          autoReplyBody: preferences.autoReplyBody,
        },
        preferences.autoReplyEnabled
      );
      onNotify('Signature saved', 'success');
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setSavingSig(false);
    }
  };

  const handleSaveAutoReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (autoEnabled && !autoBody.trim()) {
      onNotify('Add an automatic reply message before turning it on.', 'error');
      return;
    }
    setSavingAuto(true);
    try {
      await saveMailboxPreferences(
        mailboxId,
        {
          signatureEnabled: preferences.signatureEnabled,
          signatureText: preferences.signatureText,
          autoReplyEnabled: autoEnabled,
          autoReplySubject: autoSubject,
          autoReplyBody: autoBody,
        },
        preferences.autoReplyEnabled
      );
      onNotify(autoEnabled ? 'Automatic reply enabled' : 'Automatic reply saved', 'success');
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setSavingAuto(false);
    }
  };

  const openNewTemplate = () => {
    setEditingTemplateId(undefined);
    setTplName('');
    setTplSubject('');
    setTplBody('');
    setTemplateModalOpen(true);
  };

  const openEditTemplate = (tpl: EmailTemplate) => {
    setEditingTemplateId(tpl.id);
    setTplName(tpl.name);
    setTplSubject(tpl.subject);
    setTplBody(tpl.body);
    setTemplateModalOpen(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim()) {
      onNotify('Give your template a name.', 'error');
      return;
    }
    setSavingTpl(true);
    try {
      await saveEmailTemplate(mailboxId, {
        id: editingTemplateId,
        name: tplName,
        subject: tplSubject,
        body: tplBody,
      });
      setTemplateModalOpen(false);
      onNotify(editingTemplateId ? 'Template updated' : 'Template saved', 'success');
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setSavingTpl(false);
    }
  };

  const handleConfirmDeleteTemplate = async () => {
    if (!deleteTarget) return;
    setDeletingTpl(true);
    try {
      await deleteEmailTemplate(mailboxId, deleteTarget.id);
      setDeleteTarget(null);
      onNotify('Template deleted', 'success');
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setDeletingTpl(false);
    }
  };

  return (
    <>
      {/* Email Signature */}
      <div>
        <h2 className="text-[12.5px] font-medium text-ink-secondary px-1 mb-2">
          Email Signature
        </h2>
        <form
          onSubmit={handleSaveSignature}
          className="rounded-[20px] bg-surface border border-hairline overflow-hidden divide-y divide-hairline"
        >
          <div className="px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[14.5px] font-medium text-ink">
                Autofill signature
              </div>
              <div className="text-[12.5px] text-ink-secondary">
                Automatically appended to new messages and replies
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={sigEnabled}
              aria-label="Toggle email signature"
              onClick={() => setSigEnabled((v) => !v)}
              className={`relative w-11 h-6.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                sigEnabled ? 'bg-status-success' : 'bg-outline-input'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform absolute top-[3px] ${
                  sigEnabled ? 'translate-x-[21px]' : 'translate-x-[3px]'
                }`}
              />
            </button>
          </div>

          <div className="p-5 space-y-3">
            <textarea
              rows={3}
              maxLength={1000}
              value={sigText}
              onChange={(e) => setSigText(e.target.value)}
              placeholder={`Best,\nYour Name`}
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-surface-subtle border border-hairline text-[14px] text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent resize-none leading-relaxed"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] text-ink-secondary tabular-nums">
                {sigText.length}/1000
              </span>
              <button
                type="submit"
                disabled={savingSig || !sigDirty}
                className="h-9 px-4 rounded-[10px] bg-accent hover:bg-accent-hover text-white text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45"
              >
                {savingSig ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                Save Signature
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Automatic Reply */}
      <div>
        <h2 className="text-[12.5px] font-medium text-ink-secondary px-1 mb-2">
          Automatic Reply
        </h2>
        <form
          onSubmit={handleSaveAutoReply}
          className="rounded-[20px] bg-surface border border-hairline overflow-hidden divide-y divide-hairline"
        >
          <div className="px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[14.5px] font-medium text-ink">
                Vacation / Out-of-office reply
              </div>
              <div className="text-[12.5px] text-ink-secondary">
                Replies once per sender every 24 hours while Alcove is open
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoEnabled}
              aria-label="Toggle automatic reply"
              onClick={() => setAutoEnabled((v) => !v)}
              className={`relative w-11 h-6.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                autoEnabled ? 'bg-status-success' : 'bg-outline-input'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform absolute top-[3px] ${
                  autoEnabled ? 'translate-x-[21px]' : 'translate-x-[3px]'
                }`}
              />
            </button>
          </div>

          <div className="p-5 space-y-3">
            <div>
              <label
                htmlFor="autoreply-subject"
                className="block text-[12.5px] font-medium text-ink-secondary mb-1.5"
              >
                Subject <span className="font-normal">(optional)</span>
              </label>
              <input
                id="autoreply-subject"
                type="text"
                maxLength={120}
                value={autoSubject}
                onChange={(e) => setAutoSubject(e.target.value)}
                placeholder="Defaults to Re: original subject"
                className="w-full h-10 px-3.5 rounded-[12px] bg-surface-subtle border border-hairline text-[14px] text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label
                htmlFor="autoreply-body"
                className="block text-[12.5px] font-medium text-ink-secondary mb-1.5"
              >
                Reply message
              </label>
              <textarea
                id="autoreply-body"
                rows={4}
                maxLength={2000}
                value={autoBody}
                onChange={(e) => setAutoBody(e.target.value)}
                placeholder="Thanks for reaching out. I'm away right now and will get back to you soon."
                className="w-full px-3.5 py-2.5 rounded-[12px] bg-surface-subtle border border-hairline text-[14px] text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent resize-none leading-relaxed"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] text-ink-secondary tabular-nums">
                {autoBody.length}/2000
              </span>
              <button
                type="submit"
                disabled={savingAuto || !autoDirty}
                className="h-9 px-4 rounded-[10px] bg-accent hover:bg-accent-hover text-white text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45"
              >
                {savingAuto ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                Save Auto-Reply
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Email Templates */}
      <div>
        <div className="flex items-center justify-between px-1 mb-2">
          <h2 className="text-[12.5px] font-medium text-ink-secondary">
            Email Templates
          </h2>
          <button
            type="button"
            onClick={openNewTemplate}
            className="text-[12.5px] font-medium text-accent hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Template
          </button>
        </div>

        <div className="rounded-[20px] bg-surface border border-hairline overflow-hidden divide-y divide-hairline">
          {templates.length === 0 ? (
            <div className="px-5 py-6 text-center">
              <p className="text-[13.5px] text-ink-secondary">
                No saved templates yet. Create one here or directly from Compose.
              </p>
            </div>
          ) : (
            templates.map((tpl) => (
              <div
                key={tpl.id}
                className="px-5 py-3.5 flex items-center gap-3"
              >
                <div className="w-8 h-8 rounded-[10px] bg-surface-muted flex items-center justify-center text-ink-secondary shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[14.5px] font-medium text-ink truncate">
                    {tpl.name}
                  </div>
                  <div className="text-[12.5px] text-ink-secondary truncate">
                    {tpl.subject || tpl.body.slice(0, 80) || '(Empty template)'}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditTemplate(tpl)}
                    aria-label={`Edit ${tpl.name}`}
                    className="w-8 h-8 rounded-[9px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(tpl)}
                    aria-label={`Delete ${tpl.name}`}
                    className="w-8 h-8 rounded-[9px] flex items-center justify-center text-ink-secondary hover:text-status-destructive hover:bg-status-destructive/10 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Template Editor Modal */}
      {templateModalOpen && (
        <div
          className="fixed inset-0 z-[75] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => {
            if (!savingTpl) setTemplateModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingTemplateId ? 'Edit template' : 'New template'}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[480px] rounded-[24px] bg-surface border border-hairline p-6 animate-sheet-in"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[20px] font-semibold tracking-title text-ink">
                {editingTemplateId ? 'Edit Template' : 'New Template'}
              </h2>
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-[10px] flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTemplate} className="space-y-4">
              <div>
                <label className="block text-[13px] font-medium text-ink mb-1.5">
                  Template name
                </label>
                <input
                  type="text"
                  autoFocus
                  maxLength={60}
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="Meeting follow-up"
                  className="w-full h-11 px-3.5 rounded-[12px] bg-surface-subtle border border-outline-input text-[14.5px] text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium text-ink mb-1.5">
                  Subject <span className="text-ink-secondary font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={tplSubject}
                  onChange={(e) => setTplSubject(e.target.value)}
                  placeholder="Following up on our chat"
                  className="w-full h-11 px-3.5 rounded-[12px] bg-surface-subtle border border-outline-input text-[14.5px] text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium text-ink mb-1.5">
                  Body
                </label>
                <textarea
                  rows={5}
                  maxLength={10000}
                  value={tplBody}
                  onChange={(e) => setTplBody(e.target.value)}
                  placeholder="Write the reusable message text…"
                  className="w-full px-3.5 py-2.5 rounded-[12px] bg-surface-subtle border border-outline-input text-[14px] text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent resize-none leading-relaxed"
                />
              </div>

              <div className="pt-1 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setTemplateModalOpen(false)}
                  className="h-10 px-4 rounded-[12px] bg-surface-muted text-ink text-[14px] font-medium hover:opacity-85 transition-opacity cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTpl}
                  className="h-10 px-4 rounded-[12px] bg-accent hover:bg-accent-hover text-white text-[14px] font-medium inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {savingTpl && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingTemplateId ? 'Save Changes' : 'Save Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete template?"
        description={
          deleteTarget
            ? `Template "${deleteTarget.name}" will be permanently removed.`
            : ''
        }
        confirmLabel="Delete"
        destructive
        busy={deletingTpl}
        onConfirm={handleConfirmDeleteTemplate}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
