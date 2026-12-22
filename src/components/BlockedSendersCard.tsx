import React, { useState } from 'react';
import { Ban, Loader2, Plus } from 'lucide-react';
import { blockSender, unblockSender } from '../lib/alcoveService';
import { extractFriendlyFirestoreMessage, ALCOVE_DOMAIN } from '../lib/firebase';
import { formatShortDate } from '../lib/alcoveUtils';
import type { BlockedSender } from '../types/alcove';

interface BlockedSendersCardProps {
  mailboxId: string;
  currentEmail: string;
  blockedSenders: BlockedSender[];
  onNotify: (text: string, tone?: 'default' | 'success' | 'error') => void;
}

export function BlockedSendersCard({
  mailboxId,
  currentEmail,
  blockedSenders,
  onNotify,
}: BlockedSendersCardProps) {
  const [addressInput, setAddressInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = addressInput.trim().toLowerCase();
    if (!raw) return;
    const fullEmail = raw.includes('@') ? raw : `${raw}@${ALCOVE_DOMAIN}`;
    if (fullEmail === currentEmail.toLowerCase()) {
      onNotify('You cannot block your own address.', 'error');
      return;
    }
    setBusy(true);
    try {
      await blockSender({
        mailboxId,
        senderEmail: fullEmail,
        reason: 'Blocked from Settings',
      });
      setAddressInput('');
      onNotify(`Blocked ${fullEmail}`, 'success');
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUnblock = async (entry: BlockedSender) => {
    setUnblockingId(entry.id);
    try {
      await unblockSender(mailboxId, entry.id);
      onNotify(`Unblocked ${entry.senderEmail}`, 'success');
    } catch (err) {
      onNotify(extractFriendlyFirestoreMessage(err), 'error');
    } finally {
      setUnblockingId(null);
    }
  };

  return (
    <div>
      <h2 className="text-[12.5px] font-medium text-ink-secondary px-1 mb-2">
        Safety &amp; Blocked Senders
      </h2>
      <div className="rounded-[20px] bg-surface border border-hairline overflow-hidden divide-y divide-hairline">
        <form onSubmit={handleAddBlock} className="p-4 flex items-center gap-2.5">
          <input
            type="text"
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            placeholder={`Block address (e.g. spammer@${ALCOVE_DOMAIN})`}
            className="flex-1 min-w-0 h-9.5 px-3.5 rounded-[10px] bg-surface-subtle border border-hairline text-[13.5px] text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={busy || !addressInput.trim()}
            className="h-9.5 px-3.5 rounded-[10px] bg-surface-muted hover:opacity-85 text-ink text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-45"
          >
            {busy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            Block
          </button>
        </form>

        {blockedSenders.length === 0 ? (
          <div className="px-5 py-5 text-center">
            <p className="text-[13.5px] text-ink-secondary">
              No blocked senders. Mail from blocked addresses is moved to Spam automatically.
            </p>
          </div>
        ) : (
          blockedSenders.map((entry) => (
            <div key={entry.id} className="px-5 py-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-[10px] bg-status-destructive/10 text-status-destructive flex items-center justify-center shrink-0">
                <Ban className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium text-ink truncate">
                  {entry.senderEmail}
                </div>
                <div className="text-[12px] text-ink-secondary truncate">
                  {entry.reason ? `${entry.reason} · ` : ''}
                  Blocked {formatShortDate(entry.createdAt)}
                </div>
              </div>
              <button
                type="button"
                disabled={unblockingId === entry.id}
                onClick={() => handleUnblock(entry)}
                className="h-8 px-3 rounded-[9px] bg-surface-muted hover:opacity-85 text-ink text-[12.5px] font-medium cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {unblockingId === entry.id ? 'Removing…' : 'Unblock'}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
