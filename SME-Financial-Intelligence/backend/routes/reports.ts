import { Router } from 'express';
import { computeAgeingReport, filterOpenInvoicesByMonth } from '../../model/analytics';
import { getAnalyticsBundle } from '../db/database';
import { generateAgeingExcelBuffer } from '../reports/excelReport';
import { generateAgeingPdfBuffer } from '../reports/pdfReport';

const router = Router();

function parseMonthQuery(raw: unknown): { month: string | null; valid: boolean } {
  if (raw === undefined || raw === null || raw === '' || raw === 'all') {
    return { month: null, valid: true };
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}$/.test(str)) {
    return { month: str, valid: true };
  }
  return { month: null, valid: false };
}

router.get('/ageing', (req, res) => {
  try {
    const parsed = parseMonthQuery(req.query.month);
    if (!parsed.valid) {
      res.status(400).json({ error: 'Invalid month format. Expected YYYY-MM or all.' });
      return;
    }
    const userId = req.user!.uid;
    const bundle = getAnalyticsBundle(userId);
    const ageing = computeAgeingReport(bundle.invoices, bundle.meta.referenceDate, parsed.month);
    res.json({ ageing });
  } catch (err) {
    console.error('GET /api/reports/ageing error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load ageing report.',
    });
  }
});

router.get('/ageing/excel', async (req, res) => {
  try {
    const parsed = parseMonthQuery(req.query.month);
    if (!parsed.valid) {
      res.status(400).json({ error: 'Invalid month format. Expected YYYY-MM or all.' });
      return;
    }
    const userId = req.user!.uid;
    const bundle = getAnalyticsBundle(userId);
    const ageing = computeAgeingReport(bundle.invoices, bundle.meta.referenceDate, parsed.month);
    const openInvoices = filterOpenInvoicesByMonth(bundle.invoices, parsed.month);

    const buffer = await generateAgeingExcelBuffer({
      ageing,
      openInvoices,
      datasetName: bundle.meta.fileName,
    });

    const periodTag = parsed.month ?? 'All_Months';
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="LedgerPulse_Ageing_Report_${periodTag}.xlsx"`
    );
    res.send(buffer);
  } catch (err) {
    console.error('GET /api/reports/ageing/excel error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to generate Excel ageing report.',
    });
  }
});

router.get('/ageing/pdf', async (req, res) => {
  try {
    const parsed = parseMonthQuery(req.query.month);
    if (!parsed.valid) {
      res.status(400).json({ error: 'Invalid month format. Expected YYYY-MM or all.' });
      return;
    }
    const userId = req.user!.uid;
    const bundle = getAnalyticsBundle(userId);
    const ageing = computeAgeingReport(bundle.invoices, bundle.meta.referenceDate, parsed.month);
    const openInvoices = filterOpenInvoicesByMonth(bundle.invoices, parsed.month);

    const buffer = await generateAgeingPdfBuffer({
      ageing,
      openInvoices,
      datasetName: bundle.meta.fileName,
    });

    const periodTag = parsed.month ?? 'All_Months';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="LedgerPulse_Ageing_Report_${periodTag}.pdf"`
    );
    res.send(buffer);
  } catch (err) {
    console.error('GET /api/reports/ageing/pdf error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to generate PDF ageing report.',
    });
  }
});

export default router;
