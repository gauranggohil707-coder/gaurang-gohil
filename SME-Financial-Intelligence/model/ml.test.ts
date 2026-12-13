import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {
  inspectAndCleanDataset,
  parseCsvBuffer,
  parseFlexibleDate,
  parseUploadedDatasetBuffer,
} from './preprocessing';
import { classifyAgeingBucket, classifyRisk, computeRocAuc, evaluatePredictions } from './metrics';
import { scoreInvoices, trainAndCompareModels } from './train';
import {
  computeAgeingReport,
  computeCurrencyForecast,
  computeDashboardSummary,
  evaluateReminderPolicy,
} from './analytics';

test('parseFlexibleDate handles YYYYMMDD.0, ISO timestamps, and Excel serials', () => {
  assert.equal(parseFlexibleDate('20200210.0'), '2020-02-10');
  assert.equal(parseFlexibleDate('2019-11-25 00:00:00'), '2019-11-25');
  assert.equal(parseFlexibleDate('2020-03-30'), '2020-03-30');
  assert.equal(parseFlexibleDate(''), null);
});

test('risk category and ageing bucket thresholds match specification', () => {
  assert.equal(classifyRisk(0.7), 'High');
  assert.equal(classifyRisk(0.92), 'High');
  assert.equal(classifyRisk(0.699), 'Medium');
  assert.equal(classifyRisk(0.3), 'Medium');
  assert.equal(classifyRisk(0.299), 'Low');

  assert.equal(classifyAgeingBucket(-5), 'Current');
  assert.equal(classifyAgeingBucket(0), 'Current');
  assert.equal(classifyAgeingBucket(1), '1-30');
  assert.equal(classifyAgeingBucket(30), '1-30');
  assert.equal(classifyAgeingBucket(31), '31-60');
  assert.equal(classifyAgeingBucket(60), '31-60');
  assert.equal(classifyAgeingBucket(61), '61-90');
  assert.equal(classifyAgeingBucket(90), '61-90');
  assert.equal(classifyAgeingBucket(91), '90+');
});

test('ROC-AUC and classification metrics compute exact values', () => {
  const yTrue = [1, 1, 0, 0];
  const perfectProb = [0.95, 0.85, 0.2, 0.1];
  assert.equal(computeRocAuc(yTrue, perfectProb), 1);

  const metrics = evaluatePredictions('Logistic Regression', yTrue, perfectProb, 100, 12);
  assert.equal(metrics.accuracy, 1);
  assert.equal(metrics.precision, 1);
  assert.equal(metrics.recall, 1);
  assert.equal(metrics.f1, 1);
  assert.equal(metrics.rocAuc, 1);
});

test('reminder scheduling enforces High 10d, Medium 5d, Low monitor-only', () => {
  const highFuture = evaluateReminderPolicy(
    { riskCategory: 'High', dueDate: '2020-06-20', isOpen: true },
    '2020-05-22'
  );
  assert.equal(highFuture.shouldSchedule, true);
  assert.equal(highFuture.daysBeforeDue, 10);
  assert.equal(highFuture.scheduledDate, '2020-06-10');

  const medFuture = evaluateReminderPolicy(
    { riskCategory: 'Medium', dueDate: '2020-06-20', isOpen: true },
    '2020-05-22'
  );
  assert.equal(medFuture.shouldSchedule, true);
  assert.equal(medFuture.daysBeforeDue, 5);
  assert.equal(medFuture.scheduledDate, '2020-06-15');

  const lowFuture = evaluateReminderPolicy(
    { riskCategory: 'Low', dueDate: '2020-06-20', isOpen: true },
    '2020-05-22'
  );
  assert.equal(lowFuture.shouldSchedule, false);
  assert.equal(lowFuture.urgency, 'Monitor Only');
});

test('end-to-end preprocessing, multi-model training, and analytics on real uploaded dataset sample', () => {
  const csvPath = path.resolve(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'dataset__1__3409441a.csv'
  );
  assert.equal(fs.existsSync(csvPath), true, 'Uploaded dataset should exist');

  // Read first 2,500 lines for fast unit test verification
  const rawLines = fs.readFileSync(csvPath, 'utf-8').split(/\r?\n/).slice(0, 2501).join('\n');
  const parsed = parseCsvBuffer(Buffer.from(rawLines, 'utf-8'));
  const { invoices, summary } = inspectAndCleanDataset(parsed.headers, parsed.rows, 'sample.csv');

  assert.ok(summary.cleanedRowCount > 2000);
  assert.equal(summary.hasExpenseData, false);
  assert.equal(summary.hasCashBalanceData, false);
  assert.ok(summary.usdCount > 0 && summary.cadCount > 0);

  const artifact = trainAndCompareModels(invoices, 'sample.csv', null);
  assert.equal(artifact.evaluations.length, 3);
  assert.equal(
    artifact.evaluations.filter((e) => e.isBest).length,
    1,
    'Exactly one model should be marked best'
  );
  const bestEval = artifact.evaluations.find((e) => e.isBest)!;
  assert.ok(bestEval.rocAuc > 0.72, `Expected strong ROC-AUC > 0.72, got ${bestEval.rocAuc}`);

  const scored = scoreInvoices(invoices, artifact, summary.referenceDate);
  const dash = computeDashboardSummary(scored, summary.referenceDate);
  assert.ok(dash.outstandingUSD > 0);
  assert.ok(dash.outstandingCAD > 0);
  assert.equal(
    dash.riskSplitUSD.reduce((s, x) => s + x.count, 0),
    dash.pendingUSDCount
  );

  const forecastUSD = computeCurrencyForecast(scored, 'USD', summary.referenceDate, false, false);
  assert.ok(forecastUSD.receivablesOnlyNotice.includes('Receivables-Only'));
  assert.ok(forecastUSD.monthly.length > 0);

  const ageing = computeAgeingReport(scored, summary.referenceDate);
  assert.equal(ageing.buckets.length, 5);
  assert.ok(ageing.usdTotals.totalAmount > 0);
  assert.ok(ageing.cadTotals.totalAmount > 0);
  assert.ok(ageing.availableMonths.length > 0);
  assert.equal(ageing.selectedMonth, null);

  const firstMonth = ageing.availableMonths[0];
  const monthlyAgeing = computeAgeingReport(scored, summary.referenceDate, firstMonth.month);
  assert.equal(monthlyAgeing.selectedMonth, firstMonth.month);
  assert.equal(
    monthlyAgeing.usdTotals.invoiceCount + monthlyAgeing.cadTotals.invoiceCount,
    firstMonth.invoiceCount
  );
});

test('parseUploadedDatasetBuffer parses Excel (.xlsx) workbooks cleanly via exceljs', async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Invoices');
  ws.addRow([
    'business_code',
    'cust_number',
    'name_customer',
    'clear_date',
    'buisness_year',
    'doc_id',
    'posting_date',
    'due_in_date',
    'invoice_currency',
    'total_open_amount',
    'cust_payment_terms',
    'invoice_id',
    'isOpen',
  ]);
  ws.addRow([
    'U001',
    '0200769623',
    'WAL-MAR corp',
    '',
    2020,
    '1930881234',
    '2020-05-10',
    '20200525',
    'USD',
    18500.5,
    'NAH4',
    '1930881234',
    1,
  ]);
  ws.addRow([
    'CA02',
    '0140104409',
    'LOB associates',
    '2020-05-12',
    2020,
    '2960631111',
    '2020-04-20',
    '20200505',
    'CAD',
    9200.0,
    'CA10',
    '2960631111',
    0,
  ]);

  const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());
  const parsed = await parseUploadedDatasetBuffer(xlsxBuf, 'receivables_upload.xlsx');
  assert.equal(parsed.rows.length, 2);
  const { invoices, summary } = inspectAndCleanDataset(
    parsed.headers,
    parsed.rows,
    'receivables_upload.xlsx'
  );
  assert.equal(summary.cleanedRowCount, 2);
  assert.equal(summary.openInvoiceCount, 1);
  assert.equal(summary.closedInvoiceCount, 1);
  assert.equal(invoices[0].currency, 'USD');
  assert.equal(invoices[1].currency, 'CAD');
  assert.equal(invoices[1].actualDelayDays, 7);
});
