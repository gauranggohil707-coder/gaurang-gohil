import { Router } from 'express';
import { evaluateReminderPolicy } from '../../model/analytics';
import {
  generatePersonalizedReminderEmail,
  sendEmailViaGmailApi,
} from '../agents/receivablesAgent';
import {
  autoScheduleRemindersForDataset,
  createReminder,
  ensureUserHasDataset,
  findActiveReminderForInvoice,
  getReminderById,
  listReminders,
  updateReminder,
} from '../db/database';

const router = Router();

router.get('/', (req, res) => {
  try {
    const userId = req.user!.uid;
    const { meta } = ensureUserHasDataset(userId);
    const reminders = listReminders(userId, meta.datasetId);
    res.json({ reminders, referenceDate: meta.referenceDate });
  } catch (err) {
    console.error('GET /api/reminders error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load reminders.' });
  }
});

router.post('/auto-schedule', (req, res) => {
  try {
    const userId = req.user!.uid;
    const defaultRecipient =
      typeof req.body?.defaultRecipientEmail === 'string' &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.defaultRecipientEmail.trim())
        ? req.body.defaultRecipientEmail.trim()
        : req.user!.email;

    const maxToSchedule = Math.min(50, Math.max(1, Number(req.body?.limit) || 15));
    const result = autoScheduleRemindersForDataset(userId, defaultRecipient, maxToSchedule);
    const { meta } = ensureUserHasDataset(userId);
    const reminders = listReminders(userId, meta.datasetId);

    res.json({
      ...result,
      reminders,
    });
  } catch (err) {
    console.error('POST /api/reminders/auto-schedule error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to auto-schedule reminders.',
    });
  }
});

router.post('/draft', async (req, res) => {
  try {
    const userId = req.user!.uid;
    const invoiceId = String(req.body?.invoiceId || '').trim();
    const recipientEmail = String(req.body?.recipientEmail || req.user!.email).trim();

    if (!invoiceId) {
      res.status(400).json({ error: 'invoiceId is required.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      res.status(400).json({ error: 'Please provide a valid recipient email address.' });
      return;
    }

    const { meta, invoices } = ensureUserHasDataset(userId);
    const invoice = invoices.find((i) => i.invoiceId === invoiceId);
    if (!invoice) {
      res.status(404).json({ error: 'Invoice not found in active dataset.' });
      return;
    }

    // Duplicate prevention check before calling AI
    const existing = findActiveReminderForInvoice(userId, meta.datasetId, invoice.invoiceId);
    if (existing) {
      res.status(409).json({
        error: `Duplicate prevented: A reminder for Invoice #${invoice.invoiceId} already exists with status "${existing.status}".`,
        existingReminder: existing,
      });
      return;
    }

    const sameCustomer = invoices.filter((i) => i.customerId === invoice.customerId);
    const openSameCurr = sameCustomer.filter((i) => i.isOpen && i.currency === invoice.currency);
    const closedHist = sameCustomer.filter((i) => !i.isOpen);
    const delayedHist = closedHist.filter((i) => i.isDelayed === 1);
    const histDelayPct =
      closedHist.length > 0 ? (delayedHist.length / closedHist.length) * 100 : null;

    const generated = await generatePersonalizedReminderEmail({
      invoice,
      customerOpenCount: openSameCurr.length,
      customerOpenTotal: openSameCurr.reduce((s, i) => s + i.totalOpenAmount, 0),
      customerHistoricalDelayPct: histDelayPct,
      referenceDate: meta.referenceDate,
      senderName: req.user!.name,
    });

    const policy = evaluateReminderPolicy(invoice, meta.referenceDate);
    const { reminder } = createReminder({
      userId,
      datasetId: meta.datasetId,
      invoiceId: invoice.invoiceId,
      customerId: invoice.customerId,
      customerName: invoice.customerName,
      recipientEmail,
      amount: invoice.totalOpenAmount,
      currency: invoice.currency,
      riskCategory: invoice.riskCategory,
      riskScore: invoice.riskScore,
      dueDate: invoice.dueDate,
      expectedPaymentDate: invoice.expectedPaymentDate,
      scheduledDate: policy.scheduledDate || meta.referenceDate,
      policyLabel: policy.policyLabel,
      status: 'pending_approval',
      subject: generated.subject,
      body: generated.body,
      sentVia: null,
      sentAt: null,
      gmailMessageId: null,
    });

    res.json({ reminder, tone: generated.tone });
  } catch (err) {
    console.error('POST /api/reminders/draft error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to generate AI reminder draft.',
    });
  }
});

router.patch('/:id', (req, res) => {
  try {
    const userId = req.user!.uid;
    const reminderId = req.params.id;
    const patch: Record<string, string> = {};

    if (typeof req.body?.recipientEmail === 'string') {
      const email = req.body.recipientEmail.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Invalid recipient email address.' });
        return;
      }
      patch.recipientEmail = email;
    }
    if (typeof req.body?.subject === 'string' && req.body.subject.trim()) {
      patch.subject = req.body.subject.trim().slice(0, 240);
    }
    if (typeof req.body?.body === 'string' && req.body.body.trim()) {
      patch.body = req.body.body.trim().slice(0, 4000);
    }
    if (req.body?.status === 'rejected' || req.body?.status === 'pending_approval' || req.body?.status === 'scheduled') {
      patch.status = req.body.status;
    }

    const updated = updateReminder(userId, reminderId, patch);
    if (!updated) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }
    res.json({ reminder: updated });
  } catch (err) {
    console.error('PATCH /api/reminders/:id error:', err);
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update reminder.' });
  }
});

router.post('/:id/send', async (req, res) => {
  try {
    const userId = req.user!.uid;
    const reminderId = req.params.id;
    const reminder = getReminderById(userId, reminderId);
    if (!reminder) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }

    if (reminder.status === 'sent') {
      res.status(409).json({
        error: `Duplicate prevented: Reminder for Invoice #${reminder.invoiceId} was already sent on ${reminder.sentAt}.`,
      });
      return;
    }

    const recipientEmail =
      typeof req.body?.recipientEmail === 'string' && req.body.recipientEmail.trim()
        ? req.body.recipientEmail.trim()
        : reminder.recipientEmail;
    const subject =
      typeof req.body?.subject === 'string' && req.body.subject.trim()
        ? req.body.subject.trim().slice(0, 240)
        : reminder.subject;
    const body =
      typeof req.body?.body === 'string' && req.body.body.trim()
        ? req.body.body.trim().slice(0, 4000)
        : reminder.body;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      res.status(400).json({ error: 'Please enter a valid recipient email before sending.' });
      return;
    }

    const gmailToken = String(req.headers['x-gmail-token'] || '').trim();
    if (!gmailToken) {
      res.status(401).json({
        error:
          'Gmail authorization token is required to send emails via Gmail API. Please sign in with Google and approve Gmail permission.',
        requiresGmailAuth: true,
      });
      return;
    }

    const gmailRes = await sendEmailViaGmailApi({
      gmailAccessToken: gmailToken,
      to: recipientEmail,
      subject,
      body,
    });

    const sentAt = new Date().toISOString();
    const updated = updateReminder(userId, reminderId, {
      recipientEmail,
      subject,
      body,
      status: 'sent',
      sentVia: 'Gmail API',
      sentAt,
      gmailMessageId: gmailRes.id,
    });

    res.json({ reminder: updated, gmailMessageId: gmailRes.id });
  } catch (err) {
    console.error('POST /api/reminders/:id/send error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to send email via Gmail API.',
    });
  }
});

export default router;
