import ExcelJS from 'exceljs';
import type { AgeingReportData } from '../../model/analytics';
import type { ScoredInvoice } from '../../model/types';

const NAVY = '0F172A';
const TEAL = '0D9488';
const LIGHT_SLATE = 'F1F5F9';
const WHITE = 'FFFFFF';

/**
 * Builds a multi-sheet, professionally formatted Excel (.xlsx) Ageing Report
 * with separate USD & CAD summaries, Customer-Wise Balances, Invoice Details,
 * AutoFilters, frozen panes, generation date, and native Excel conditional formatting.
 */
export async function generateAgeingExcelBuffer(params: {
  ageing: AgeingReportData;
  openInvoices: ScoredInvoice[];
  datasetName: string;
}): Promise<Buffer> {
  const { ageing, openInvoices, datasetName } = params;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'LedgerPulse SME Financial Intelligence';
  workbook.created = new Date();

  const generatedDate = new Date().toISOString().slice(0, 10);

  // =========================================================================
  // SHEET 1: Executive Summary (Separate USD & CAD Summaries)
  // =========================================================================
  const summarySheet = workbook.addWorksheet('Executive Summary', {
    views: [{ showGridLines: true }],
  });

  summarySheet.columns = [
    { width: 22 },
    { width: 16 },
    { width: 22 },
    { width: 16 },
    { width: 16 },
    { width: 22 },
    { width: 16 },
  ];

  // Title banner
  summarySheet.mergeCells('A1:G1');
  const titleCell = summarySheet.getCell('A1');
  titleCell.value = 'LEDGERPULSE — ACCOUNTS RECEIVABLE AGEING REPORT';
  titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: WHITE } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summarySheet.getRow(1).height = 32;

  summarySheet.mergeCells('A2:G2');
  const metaCell = summarySheet.getCell('A2');
  metaCell.value = `Report Period: ${ageing.selectedMonthLabel}   |   Generated: ${generatedDate}   |   As-Of Date: ${ageing.referenceDate}   |   Dataset: ${datasetName}`;
  metaCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: '334155' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT_SLATE } };
  metaCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summarySheet.getRow(2).height = 22;

  // Section header
  summarySheet.getCell('A4').value = 'Ageing Bucket Summary (USD & CAD Separated)';
  summarySheet.getCell('A4').font = { name: 'Calibri', size: 12, bold: true, color: { argb: NAVY } };

  const sumHeaders = [
    'Ageing Bucket',
    'USD Invoices',
    'USD Balance ($)',
    'USD Share %',
    'CAD Invoices',
    'CAD Balance (C$)',
    'CAD Share %',
  ];
  const headerRow = summarySheet.getRow(5);
  headerRow.values = sumHeaders;
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: WHITE } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: NAVY } },
    };
  });

  ageing.buckets.forEach((b, idx) => {
    const rowIdx = 6 + idx;
    const usdShare = ageing.usdTotals.totalAmount > 0 ? b.usdAmount / ageing.usdTotals.totalAmount : 0;
    const cadShare = ageing.cadTotals.totalAmount > 0 ? b.cadAmount / ageing.cadTotals.totalAmount : 0;
    const r = summarySheet.getRow(rowIdx);
    r.values = [
      b.bucket === 'Current' ? 'Current (Not Due)' : `${b.bucket} Days Overdue`,
      b.usdCount,
      b.usdAmount,
      usdShare,
      b.cadCount,
      b.cadAmount,
      cadShare,
    ];
    r.height = 21;
    r.getCell(2).numFmt = '#,##0';
    r.getCell(3).numFmt = '$#,##0.00';
    r.getCell(4).numFmt = '0.0%';
    r.getCell(5).numFmt = '#,##0';
    r.getCell(6).numFmt = '"C$"#,##0.00';
    r.getCell(7).numFmt = '0.0%';

    if (idx % 2 === 1) {
      r.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8FAFC' } };
      });
    }
    if (b.bucket === '90+' || b.bucket === '61-90') {
      r.getCell(1).font = { bold: true, color: { argb: 'B91C1C' } };
    }
  });

  const totalRow = summarySheet.getRow(11);
  totalRow.values = [
    'TOTAL OUTSTANDING',
    ageing.usdTotals.invoiceCount,
    ageing.usdTotals.totalAmount,
    1,
    ageing.cadTotals.invoiceCount,
    ageing.cadTotals.totalAmount,
    1,
  ];
  totalRow.height = 24;
  totalRow.eachCell((c) => {
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E2E8F0' } };
    c.border = { top: { style: 'medium', color: { argb: NAVY } } };
  });
  totalRow.getCell(2).numFmt = '#,##0';
  totalRow.getCell(3).numFmt = '$#,##0.00';
  totalRow.getCell(4).numFmt = '0.0%';
  totalRow.getCell(5).numFmt = '#,##0';
  totalRow.getCell(6).numFmt = '"C$"#,##0.00';
  totalRow.getCell(7).numFmt = '0.0%';

  // =========================================================================
  // SHEET 2: Customer-Wise Balances
  // =========================================================================
  const custSheet = workbook.addWorksheet('Customer Balances', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  custSheet.columns = [
    { width: 28 },
    { width: 16 },
    { width: 11 },
    { width: 12 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
  ];

  custSheet.mergeCells('A1:L1');
  const custTitle = custSheet.getCell('A1');
  custTitle.value = `Customer-Wise Ageing Balances — ${ageing.selectedMonthLabel} (Generated ${generatedDate} | As of ${ageing.referenceDate})`;
  custTitle.font = { name: 'Calibri', size: 12, bold: true, color: { argb: WHITE } };
  custTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  custSheet.getRow(1).height = 26;

  const custHeaderRow = custSheet.getRow(3);
  custHeaderRow.values = [
    'Customer Name',
    'Customer ID',
    'Currency',
    'Invoices',
    'Total Balance',
    'Avg Risk %',
    'Risk Tier',
    'Current',
    '1-30 Days',
    '31-60 Days',
    '61-90 Days',
    '90+ Days',
  ];
  custHeaderRow.height = 22;
  custHeaderRow.eachCell((c) => {
    c.font = { bold: true, color: { argb: WHITE } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL } };
  });

  ageing.customerBalances.forEach((cb, i) => {
    const r = custSheet.getRow(4 + i);
    const fmt = cb.currency === 'USD' ? '$#,##0.00' : '"C$"#,##0.00';
    r.values = [
      cb.customerName,
      cb.customerId,
      cb.currency,
      cb.invoiceCount,
      cb.totalBalance,
      cb.avgRiskScore / 100,
      cb.highestRiskCategory,
      cb.current,
      cb.days1to30,
      cb.days31to60,
      cb.days61to90,
      cb.days90Plus,
    ];
    r.getCell(5).numFmt = fmt;
    r.getCell(6).numFmt = '0.0%';
    r.getCell(8).numFmt = fmt;
    r.getCell(9).numFmt = fmt;
    r.getCell(10).numFmt = fmt;
    r.getCell(11).numFmt = fmt;
    r.getCell(12).numFmt = fmt;
  });

  const lastCustRow = Math.max(4, 3 + ageing.customerBalances.length);
  custSheet.autoFilter = `A3:L${lastCustRow}`;
  custSheet.addConditionalFormatting({
    ref: `G4:G${lastCustRow}`,
    rules: [
      {
        type: 'cellIs',
        operator: 'equal',
        priority: 1,
        formulae: ['"High"'],
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FEE2E2' } },
          font: { color: { argb: '991B1B' }, bold: true },
        },
      },
      {
        type: 'cellIs',
        operator: 'equal',
        priority: 2,
        formulae: ['"Medium"'],
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FEF3C7' } },
          font: { color: { argb: '92400E' }, bold: true },
        },
      },
      {
        type: 'cellIs',
        operator: 'equal',
        priority: 3,
        formulae: ['"Low"'],
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'CCFBF1' } },
          font: { color: { argb: '115E59' }, bold: true },
        },
      },
    ],
  });

  // =========================================================================
  // SHEET 3: Invoice Details (with AutoFilters & Conditional Formatting)
  // =========================================================================
  const invSheet = workbook.addWorksheet('Invoice Details', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  invSheet.columns = [
    { width: 16 },
    { width: 28 },
    { width: 16 },
    { width: 10 },
    { width: 16 },
    { width: 14 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
  ];

  invSheet.mergeCells('A1:K1');
  const invTitle = invSheet.getCell('A1');
  invTitle.value = `Pending Invoice Ageing Schedule — ${ageing.selectedMonthLabel} (${openInvoices.length.toLocaleString()} Open Invoices | Generated ${generatedDate})`;
  invTitle.font = { name: 'Calibri', size: 12, bold: true, color: { argb: WHITE } };
  invTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  invSheet.getRow(1).height = 26;

  const invHeaderRow = invSheet.getRow(3);
  invHeaderRow.values = [
    'Invoice ID',
    'Customer Name',
    'Customer ID',
    'Currency',
    'Amount',
    'Due Date',
    'Expected Pay Date',
    'Days Overdue',
    'Ageing Bucket',
    'Risk Score %',
    'Risk Category',
  ];
  invHeaderRow.height = 22;
  invHeaderRow.eachCell((c) => {
    c.font = { bold: true, color: { argb: WHITE } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL } };
  });

  // Sort by risk score descending then amount descending
  const sortedOpen = [...openInvoices].sort(
    (a, b) => b.daysOverdue - a.daysOverdue || b.riskScore - a.riskScore
  );

  sortedOpen.forEach((inv, i) => {
    const r = invSheet.getRow(4 + i);
    r.values = [
      inv.invoiceId,
      inv.customerName,
      inv.customerId,
      inv.currency,
      inv.totalOpenAmount,
      inv.dueDate,
      inv.expectedPaymentDate,
      Math.max(0, inv.daysOverdue),
      inv.ageingBucket,
      inv.riskScore / 100,
      inv.riskCategory,
    ];
    r.getCell(5).numFmt = inv.currency === 'USD' ? '$#,##0.00' : '"C$"#,##0.00';
    r.getCell(8).numFmt = '#,##0';
    r.getCell(10).numFmt = '0.0%';
  });

  const lastInvRow = Math.max(4, 3 + sortedOpen.length);
  invSheet.autoFilter = `A3:K${lastInvRow}`;
  invSheet.addConditionalFormatting({
    ref: `K4:K${lastInvRow}`,
    rules: [
      {
        type: 'cellIs',
        operator: 'equal',
        priority: 1,
        formulae: ['"High"'],
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FEE2E2' } },
          font: { color: { argb: '991B1B' }, bold: true },
        },
      },
      {
        type: 'cellIs',
        operator: 'equal',
        priority: 2,
        formulae: ['"Medium"'],
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FEF3C7' } },
          font: { color: { argb: '92400E' }, bold: true },
        },
      },
      {
        type: 'cellIs',
        operator: 'equal',
        priority: 3,
        formulae: ['"Low"'],
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'CCFBF1' } },
          font: { color: { argb: '115E59' }, bold: true },
        },
      },
    ],
  });

  const arrayBuf = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuf);
}
