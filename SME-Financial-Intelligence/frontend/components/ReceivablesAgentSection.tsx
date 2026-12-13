import React, { useState } from 'react';
import { CalendarClock, CheckCircle2, Mail, Send, ShieldAlert, XCircle } from 'lucide-react';
import type { ReminderItem } from '../types/api';
import { formatMoney, getRiskTextColor } from '../utils/format';

interface ReceivablesAgentSectionProps {
  reminders: ReminderItem[];
  loading: boolean;
  scheduling: boolean;
  hasGmailToken: boolean;
  isDemo: boolean;
  defaultEmail: string;
  selectedReminderId: string | null;
  onSelectReminder: (id: string | null) => void;
  onAutoSchedule: (recipientEmail: string) => Promise<void>;
  onUpdateReminder: (
    id: string,
    patch: Partial<Pick<ReminderItem, 'recipientEmail' | 'subject' | 'body' | 'status'>>
  ) => Promise<void>;
  onSendViaGmail: (
    id: string,
    payload: { recipientEmail: string; subject: string; body: string }
  ) => Promise<void>;
  onReconnectGoogle: () => Promise<void>;
}

export const ReceivablesAgentSection: React.FC<ReceivablesAgentSectionProps> = ({
  reminders,
  loading,
  scheduling,
  hasGmailToken,
  isDemo,
  defaultEmail,
  selectedReminderId,
  onSelectReminder,
  onAutoSchedule,
  onUpdateReminder,
  onSendViaGmail,
  onReconnectGoogle,
}) => {
  const [statusTab, setStatusTab] = useState<'pending_approval' | 'sent' | 'rejected'>(
    'pending_approval'
  );
  const [defaultRecipient, setDefaultRecipient] = useState(defaultEmail);
  const [editingSubject, setEditingSubject] = useState('');
  const [editingBody, setEditingBody] = useState('');
  const [editingRecipient, setEditingRecipient] = useState('');
  const [confirmingSend, setConfirmingSend] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const filtered = reminders.filter((r) =>
    statusTab === 'pending_approval'
      ? r.status === 'pending_approval' || r.status === 'scheduled'
      : r.status === statusTab
  );

  const activeReminder =
    reminders.find((r) => r.id === selectedReminderId) || filtered[0] || null;

  React.useEffect(() => {
    if (activeReminder) {
      setEditingSubject(activeReminder.subject);
      setEditingBody(activeReminder.body);
      setEditingRecipient(activeReminder.recipientEmail);
      setConfirmingSend(false);
    }
  }, [activeReminder?.id]);

  const pendingCount = reminders.filter(
    (r) => r.status === 'pending_approval' || r.status === 'scheduled'
  ).length;
  const sentCount = reminders.filter((r) => r.status === 'sent').length;
  const rejectedCount = reminders.filter((r) => r.status === 'rejected').length;

  const handleAutoSchedule = async () => {
    setFeedback(null);
    try {
      await onAutoSchedule(defaultRecipient);
      setStatusTab('pending_approval');
      setFeedback({
        type: 'success',
        text: 'Auto-scheduled priority High & Medium risk reminders with duplicate prevention active. Review and approve before sending.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Auto-scheduling failed.',
      });
    }
  };

  const handleSaveEdits = async () => {
    if (!activeReminder) return;
    setFeedback(null);
    try {
      await onUpdateReminder(activeReminder.id, {
        recipientEmail: editingRecipient,
        subject: editingSubject,
        body: editingBody,
      });
      setFeedback({ type: 'success', text: 'Draft edits saved.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save draft.',
      });
    }
  };

  const handleReject = async () => {
    if (!activeReminder) return;
    setFeedback(null);
    try {
      await onUpdateReminder(activeReminder.id, { status: 'rejected' });
      setFeedback({ type: 'success', text: `Reminder for Invoice #${activeReminder.invoiceId} rejected.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to reject draft.',
      });
    }
  };

  const handleConfirmSend = async () => {
    if (!activeReminder) return;
    setSending(true);
    setFeedback(null);
    try {
      await onSendViaGmail(activeReminder.id, {
        recipientEmail: editingRecipient,
        subject: editingSubject,
        body: editingBody,
      });
      setConfirmingSend(false);
      setStatusTab('sent');
      setFeedback({
        type: 'success',
        text: `Reminder for Invoice #${activeReminder.invoiceId} sent via Gmail API to ${editingRecipient}.`,
      });
    } catch (err) {
      setConfirmingSend(false);
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gmail API send failed.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <section aria-label="Receivables Automation Agent" className="space-y-6">
      {/* Policy Bar & Auto-Schedule Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Receivables Collection Agent</h2>
            <p className="text-xs text-slate-500 mt-1">
              High Risk (≥70%): 10 days before due · Medium Risk (30–69%): 5 days before due · Low
              Risk (&lt;30%): Monitored only · Duplicate sends blocked automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="email"
              value={defaultRecipient}
              onChange={(e) => setDefaultRecipient(e.target.value)}
              aria-label="Default test recipient email for auto-scheduled reminders"
              placeholder="Recipient email..."
              className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 w-56 focus:outline-none focus:border-teal-600"
            />
            <button
              type="button"
              disabled={scheduling}
              onClick={handleAutoSchedule}
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{scheduling ? 'Scheduling...' : 'Auto-Schedule Priority Reminders'}</span>
            </button>
          </div>
        </div>

        {/* Gmail Connection Banner */}
        {(!hasGmailToken || isDemo) && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
            <div className="flex items-start gap-2.5 text-slate-700">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                {isDemo
                  ? 'You are in Demo Workspace. Sign in with Google to authorize live Gmail API email delivery.'
                  : 'Gmail session token is not active in memory (re-authentication required after refresh to send live emails).'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onReconnectGoogle()}
              className="px-3 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Connect Gmail Account
            </button>
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`p-3.5 text-xs rounded-lg border ${
              feedback.type === 'success'
                ? 'bg-teal-50 border-teal-200 text-teal-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Queue + Approval Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left List */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="p-3 border-b border-slate-200 flex items-center gap-1 bg-slate-50">
            <button
              type="button"
              onClick={() => setStatusTab('pending_approval')}
              className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                statusTab === 'pending_approval'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pending ({pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusTab('sent')}
              className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                statusTab === 'sent'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sent ({sentCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusTab('rejected')}
              className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                statusTab === 'rejected'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rejected ({rejectedCount})
            </button>
          </div>

          <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto flex-1">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">Loading queue...</div>
            ) : filtered.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                <p>No reminders in this queue yet.</p>
                {statusTab === 'pending_approval' && (
                  <p>
                    Click &ldquo;Auto-Schedule Priority Reminders&rdquo; above or &ldquo;Send
                    Reminder&rdquo; on any invoice in the table.
                  </p>
                )}
              </div>
            ) : (
              filtered.map((item) => {
                const isSelected = activeReminder?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectReminder(item.id)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      isSelected ? 'bg-slate-50' : 'hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {item.customerName}
                      </span>
                      <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                        {formatMoney(item.amount, item.currency)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                      <span>Inv #{item.invoiceId} · Due {item.dueDate}</span>
                      <span className={`font-semibold ${getRiskTextColor(item.riskCategory)}`}>
                        {item.riskScore.toFixed(0)}% {item.riskCategory}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500 truncate">{item.subject}</p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Preview & Approval Editor */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          {!activeReminder ? (
            <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center text-xs text-slate-500">
              <Mail className="w-8 h-8 text-slate-300 mb-3" aria-hidden="true" />
              <p className="font-medium text-slate-700">Select a reminder to review and approve</p>
              <p className="mt-1 max-w-sm">
                Every reminder requires explicit approval before delivery via Gmail API.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {activeReminder.customerName} · Invoice #{activeReminder.invoiceId}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    {formatMoney(activeReminder.amount, activeReminder.currency)} · Due{' '}
                    {activeReminder.dueDate} · Scheduled {activeReminder.scheduledDate}
                  </p>
                </div>
                <span className={`text-xs font-semibold ${getRiskTextColor(activeReminder.riskCategory)}`}>
                  {activeReminder.riskCategory} Risk ({activeReminder.riskScore.toFixed(1)}%)
                </span>
              </div>

              <div className="text-xs text-slate-600">{activeReminder.policyLabel}</div>

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="reminder-recipient"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Recipient Email
                  </label>
                  <input
                    id="reminder-recipient"
                    type="email"
                    disabled={activeReminder.status === 'sent'}
                    value={editingRecipient}
                    onChange={(e) => setEditingRecipient(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-50 focus:outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reminder-subject"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Subject Line
                  </label>
                  <input
                    id="reminder-subject"
                    type="text"
                    disabled={activeReminder.status === 'sent'}
                    value={editingSubject}
                    onChange={(e) => setEditingSubject(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-50 focus:outline-none focus:border-teal-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reminder-body"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Personalized Email Body
                  </label>
                  <textarea
                    id="reminder-body"
                    rows={9}
                    disabled={activeReminder.status === 'sent'}
                    value={editingBody}
                    onChange={(e) => setEditingBody(e.target.value)}
                    className="w-full p-3 text-xs leading-relaxed bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-50 focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              {activeReminder.status === 'sent' ? (
                <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-lg flex items-center gap-2.5 text-xs text-teal-900">
                  <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                  <span>
                    Sent via {activeReminder.sentVia || 'Gmail API'} on{' '}
                    {activeReminder.sentAt?.slice(0, 19).replace('T', ' ')} UTC
                    {activeReminder.gmailMessageId
                      ? ` (Message ID: ${activeReminder.gmailMessageId})`
                      : ''}
                    . Duplicate resend locked.
                  </span>
                </div>
              ) : (
                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSaveEdits()}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Save Edits
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReject()}
                      className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reject</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setConfirmingSend(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Approve &amp; Send via Gmail</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Dialog before Gmail API Send (Mandatory per Workspace Policy) */}
      {confirmingSend && activeReminder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-gmail-title"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 id="confirm-gmail-title" className="text-base font-bold text-slate-900">
              Confirm Gmail Reminder Delivery
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              You are about to send a live email from your Gmail account to{' '}
              <strong className="text-slate-900">{editingRecipient}</strong> regarding{' '}
              <strong className="text-slate-900">
                Invoice #{activeReminder.invoiceId} (
                {formatMoney(activeReminder.amount, activeReminder.currency)})
              </strong>
              .
            </p>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
              <p className="font-semibold text-slate-900">Subject: {editingSubject}</p>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={sending}
                onClick={() => setConfirmingSend(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => void handleConfirmSend()}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                {sending ? 'Sending via Gmail...' : 'Confirm & Send Email'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
