import { Router } from 'express';
import { evaluateReminderPolicy } from '../../model/analytics';
import {
  ensureUserHasDataset,
  findActiveReminderForInvoice,
  getAnalyticsBundle,
  listReminders,
} from '../db/database';

const router = Router();

router.get('/dashboard', (req, res) => {
  try {
    const userId = req.user!.uid;
    const bundle = getAnalyticsBundle(userId);
    const reminders = listReminders(userId, bundle.meta.datasetId);

    res.json({
      dataset: bundle.meta,
      dashboard: bundle.dashboard,
      forecastUSD: bundle.forecastUSD,
      forecastCAD: bundle.forecastCAD,
      ageing: {
        ...bundle.ageing,
        customerBalances: bundle.ageing.customerBalances.slice(0, 100),
      },
      reminderCounts: {
        total: reminders.length,
        pendingApproval: reminders.filter((r) => r.status === 'pending_approval').length,
        scheduled: reminders.filter((r) => r.status === 'scheduled').length,
        sent: reminders.filter((r) => r.status === 'sent').length,
      },
    });
  } catch (err) {
    console.error('GET /api/dashboard error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to compute dashboard analytics.',
    });
  }
});

router.get('/invoices', (req, res) => {
  try {
    const userId = req.user!.uid;
    const { meta, invoices } = ensureUserHasDataset(userId);
    const reminders = listReminders(userId, meta.datasetId);
    const reminderByInvoice = new Map(reminders.map((r) => [r.invoiceId, r.status]));

    const currency = typeof req.query.currency === 'string' ? req.query.currency.toUpperCase() : '';
    const riskCategory = typeof req.query.riskCategory === 'string' ? req.query.riskCategory : '';
    const ageingBucket = typeof req.query.ageingBucket === 'string' ? req.query.ageingBucket : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'open';
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'riskScore';
    const sortDir = req.query.sortDir === 'asc' ? 1 : -1;
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize) || 15));

    let filtered =
      statusFilter === 'all'
        ? invoices
        : statusFilter === 'closed'
          ? invoices.filter((i) => !i.isOpen)
          : invoices.filter((i) => i.isOpen);

    if (currency === 'USD' || currency === 'CAD') {
      filtered = filtered.filter((i) => i.currency === currency);
    }
    if (riskCategory === 'High' || riskCategory === 'Medium' || riskCategory === 'Low') {
      filtered = filtered.filter((i) => i.riskCategory === riskCategory);
    }
    if (
      ageingBucket === 'Current' ||
      ageingBucket === '1-30' ||
      ageingBucket === '31-60' ||
      ageingBucket === '61-90' ||
      ageingBucket === '90+'
    ) {
      filtered = filtered.filter((i) => i.ageingBucket === ageingBucket);
    }
    if (search) {
      filtered = filtered.filter(
        (i) =>
          i.customerName.toLowerCase().includes(search) ||
          i.customerId.toLowerCase().includes(search) ||
          i.invoiceId.toLowerCase().includes(search)
      );
    }

    const sorted = [...filtered].sort((a, b) => {
      if (sortBy === 'amount') return (a.totalOpenAmount - b.totalOpenAmount) * sortDir;
      if (sortBy === 'dueDate') return a.dueDate.localeCompare(b.dueDate) * sortDir;
      if (sortBy === 'expectedPaymentDate') {
        return a.expectedPaymentDate.localeCompare(b.expectedPaymentDate) * sortDir;
      }
      if (sortBy === 'customerName') return a.customerName.localeCompare(b.customerName) * sortDir;
      if (sortBy === 'daysOverdue') return (a.daysOverdue - b.daysOverdue) * sortDir;
      return (a.riskScore - b.riskScore) * sortDir || b.totalOpenAmount - a.totalOpenAmount;
    });

    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;

    const items = sorted.slice(start, start + pageSize).map((inv) => ({
      ...inv,
      reminderStatus: reminderByInvoice.get(inv.invoiceId) ?? null,
      reminderPolicy: evaluateReminderPolicy(inv, meta.referenceDate),
    }));

    const totalAmount = Math.round(sorted.reduce((s, i) => s + i.totalOpenAmount, 0) * 100) / 100;

    res.json({
      items,
      total,
      totalAmount,
      page: safePage,
      pageSize,
      totalPages,
      referenceDate: meta.referenceDate,
    });
  } catch (err) {
    console.error('GET /api/invoices error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load invoices.' });
  }
});

router.get('/invoices/:invoiceId', (req, res) => {
  try {
    const userId = req.user!.uid;
    const { invoiceId } = req.params;
    const { meta, invoices } = ensureUserHasDataset(userId);
    const invoice = invoices.find((i) => i.invoiceId === invoiceId);
    if (!invoice) {
      res.status(404).json({ error: 'Invoice not found in active dataset.' });
      return;
    }

    const sameCustomer = invoices.filter((i) => i.customerId === invoice.customerId);
    const closedHist = sameCustomer.filter((i) => !i.isOpen);
    const delayedHist = closedHist.filter((i) => i.isDelayed === 1);
    const openSameCurr = sameCustomer.filter(
      (i) => i.isOpen && i.currency === invoice.currency
    );

    const existingReminder = findActiveReminderForInvoice(userId, meta.datasetId, invoice.invoiceId);
    const policy = evaluateReminderPolicy(invoice, meta.referenceDate);

    res.json({
      invoice,
      referenceDate: meta.referenceDate,
      policy,
      existingReminder,
      customerProfile: {
        customerId: invoice.customerId,
        customerName: invoice.customerName,
        totalHistoricalClosed: closedHist.length,
        historicalDelayedCount: delayedHist.length,
        historicalDelayRatePct:
          closedHist.length > 0
            ? Math.round((delayedHist.length / closedHist.length) * 1000) / 10
            : null,
        avgHistoricalDelayDays:
          closedHist.length > 0
            ? Math.round(
                (closedHist.reduce((s, x) => s + (x.actualDelayDays ?? 0), 0) / closedHist.length) *
                  10
              ) / 10
            : null,
        openInvoiceCountSameCurrency: openSameCurr.length,
        openBalanceSameCurrency:
          Math.round(openSameCurr.reduce((s, x) => s + x.totalOpenAmount, 0) * 100) / 100,
      },
    });
  } catch (err) {
    console.error('GET /api/invoices/:invoiceId error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load invoice details.' });
  }
});

export default router;
