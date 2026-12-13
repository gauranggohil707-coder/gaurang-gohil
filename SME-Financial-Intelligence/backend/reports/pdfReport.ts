import PDFDocument from 'pdfkit';
import type { AgeingReportData } from '../../model/analytics';
import type { Currency, ScoredInvoice } from '../../model/types';

function fmt(amount: number, currency: Currency): string {
  const sym = currency === 'USD' ? '$' : 'C$';
  return `${sym}${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Generates an executive-grade downloadable PDF Ageing Report with generation date,
 * separate USD and CAD bucket tables, customer-wise balances, and top high-risk invoice schedule.
 */
export function generateAgeingPdfBuffer(params: {
  ageing: AgeingReportData;
  openInvoices: ScoredInvoice[];
  datasetName: string;
}): Promise<Buffer> {
  const { ageing, openInvoices, datasetName } = params;
  const generatedDate = new Date().toISOString().slice(0, 10);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 80;

    // Header Banner
    doc.rect(0, 0, doc.page.width, 82).fill('#0F172A');
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(17)
      .text('LedgerPulse — Accounts Receivable Ageing Report', 40, 22);
    doc
      .fillColor('#94A3B8')
      .font('Helvetica')
      .fontSize(9.5)
      .text(
        `Report Period: ${ageing.selectedMonthLabel}   |   Generated: ${generatedDate}   |   As-Of Date: ${ageing.referenceDate}`,
        40,
        48
      );
    doc
      .fillColor('#5EEAD4')
      .fontSize(8.5)
      .text(
        `Dataset: ${datasetName}  |  Scope: Pending Accounts Receivable Only (USD & CAD Reported Separately)`,
        40,
        62
      );

    // Section 1: Bucket Summary Table
    let y = 104;
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(12).text('1. Ageing Bucket Summary (USD & CAD)', 40, y);
    y += 20;

    const drawTableHeader = (cols: Array<{ label: string; x: number; w: number; align?: 'left' | 'right' }>) => {
      doc.rect(40, y, pageWidth, 20).fill('#0D9488');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5);
      for (const c of cols) {
        doc.text(c.label, c.x, y + 6, { width: c.w, align: c.align ?? 'left', lineBreak: false });
      }
      y += 20;
    };

    const sumCols: Array<{ label: string; x: number; w: number; align?: 'left' | 'right' }> = [
      { label: 'Ageing Bucket', x: 46, w: 110 },
      { label: 'USD Count', x: 160, w: 65, align: 'right' },
      { label: 'USD Balance', x: 230, w: 105, align: 'right' },
      { label: 'CAD Count', x: 345, w: 65, align: 'right' },
      { label: 'CAD Balance', x: 415, w: 130, align: 'right' },
    ];
    drawTableHeader(sumCols);

    ageing.buckets.forEach((b, idx) => {
      if (idx % 2 === 1) doc.rect(40, y, pageWidth, 18).fill('#F8FAFC');
      doc
        .fillColor(b.bucket === '90+' || b.bucket === '61-90' ? '#B91C1C' : '#0F172A')
        .font(b.bucket === '90+' ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(8.5);
      doc.text(b.bucket === 'Current' ? 'Current' : `${b.bucket} Days`, 46, y + 5, { width: 110 });
      doc.fillColor('#0F172A').font('Helvetica');
      doc.text(b.usdCount.toLocaleString(), 160, y + 5, { width: 65, align: 'right' });
      doc.text(fmt(b.usdAmount, 'USD'), 230, y + 5, { width: 105, align: 'right' });
      doc.text(b.cadCount.toLocaleString(), 345, y + 5, { width: 65, align: 'right' });
      doc.text(fmt(b.cadAmount, 'CAD'), 415, y + 5, { width: 130, align: 'right' });
      y += 18;
    });

    // Totals row
    doc.rect(40, y, pageWidth, 20).fill('#E2E8F0');
    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5);
    doc.text('TOTAL OUTSTANDING', 46, y + 6, { width: 110 });
    doc.text(ageing.usdTotals.invoiceCount.toLocaleString(), 160, y + 6, { width: 65, align: 'right' });
    doc.text(fmt(ageing.usdTotals.totalAmount, 'USD'), 230, y + 6, { width: 105, align: 'right' });
    doc.text(ageing.cadTotals.invoiceCount.toLocaleString(), 345, y + 6, { width: 65, align: 'right' });
    doc.text(fmt(ageing.cadTotals.totalAmount, 'CAD'), 415, y + 6, { width: 130, align: 'right' });
    y += 34;

    // Section 2: Top Customer-Wise Balances
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('2. Top Customer-Wise Balances (Top 15 by Exposure)', 40, y);
    y += 18;

    const custCols: Array<{ label: string; x: number; w: number; align?: 'left' | 'right' }> = [
      { label: 'Customer', x: 46, w: 120 },
      { label: 'Curr', x: 168, w: 32 },
      { label: 'Total Bal', x: 202, w: 80, align: 'right' },
      { label: 'Current', x: 286, w: 68, align: 'right' },
      { label: '1-30d', x: 358, w: 62, align: 'right' },
      { label: '31-90d+', x: 424, w: 64, align: 'right' },
      { label: 'Risk', x: 492, w: 58, align: 'right' },
    ];
    drawTableHeader(custCols);

    ageing.customerBalances.slice(0, 15).forEach((c, idx) => {
      if (y > 750) {
        doc.addPage();
        y = 40;
        drawTableHeader(custCols);
      }
      if (idx % 2 === 1) doc.rect(40, y, pageWidth, 17).fill('#F8FAFC');
      doc.fillColor('#0F172A').font('Helvetica').fontSize(8);
      doc.text(c.customerName.slice(0, 24), 46, y + 4, { width: 120, lineBreak: false });
      doc.text(c.currency, 168, y + 4, { width: 32 });
      doc.text(fmt(c.totalBalance, c.currency), 202, y + 4, { width: 80, align: 'right' });
      doc.text(fmt(c.current, c.currency), 286, y + 4, { width: 68, align: 'right' });
      doc.text(fmt(c.days1to30, c.currency), 358, y + 4, { width: 62, align: 'right' });
      doc.text(fmt(c.days31to60 + c.days61to90 + c.days90Plus, c.currency), 424, y + 4, {
        width: 64,
        align: 'right',
      });
      doc
        .fillColor(
          c.highestRiskCategory === 'High'
            ? '#B91C1C'
            : c.highestRiskCategory === 'Medium'
              ? '#B45309'
              : '#0F766E'
        )
        .font('Helvetica-Bold')
        .text(`${c.avgRiskScore.toFixed(0)}% ${c.highestRiskCategory}`, 492, y + 4, {
          width: 58,
          align: 'right',
        });
      y += 17;
    });

    // Section 3: Highest-Risk & Most Overdue Pending Invoices
    doc.addPage();
    y = 40;
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('3. Priority High-Risk & Overdue Invoice Details (Top 30)', 40, y);
    y += 18;

    const invCols: Array<{ label: string; x: number; w: number; align?: 'left' | 'right' }> = [
      { label: 'Invoice ID', x: 46, w: 72 },
      { label: 'Customer', x: 120, w: 112 },
      { label: 'Amount', x: 235, w: 80, align: 'right' },
      { label: 'Due Date', x: 322, w: 62 },
      { label: 'Overdue', x: 388, w: 50, align: 'right' },
      { label: 'Bucket', x: 444, w: 46 },
      { label: 'Risk', x: 494, w: 56, align: 'right' },
    ];
    drawTableHeader(invCols);

    const priorityInvoices = [...openInvoices]
      .sort((a, b) => b.riskScore - a.riskScore || b.daysOverdue - a.daysOverdue || b.totalOpenAmount - a.totalOpenAmount)
      .slice(0, 30);

    priorityInvoices.forEach((inv, idx) => {
      if (y > 760) {
        doc.addPage();
        y = 40;
        drawTableHeader(invCols);
      }
      if (idx % 2 === 1) doc.rect(40, y, pageWidth, 17).fill('#F8FAFC');
      doc.fillColor('#0F172A').font('Helvetica').fontSize(8);
      doc.text(inv.invoiceId, 46, y + 4, { width: 72, lineBreak: false });
      doc.text(inv.customerName.slice(0, 22), 120, y + 4, { width: 112, lineBreak: false });
      doc.text(fmt(inv.totalOpenAmount, inv.currency), 235, y + 4, { width: 80, align: 'right' });
      doc.text(inv.dueDate, 322, y + 4, { width: 62 });
      doc.text(inv.daysOverdue > 0 ? `${inv.daysOverdue}d` : 'Current', 388, y + 4, {
        width: 50,
        align: 'right',
      });
      doc.text(inv.ageingBucket, 444, y + 4, { width: 46 });
      doc
        .fillColor(
          inv.riskCategory === 'High'
            ? '#B91C1C'
            : inv.riskCategory === 'Medium'
              ? '#B45309'
              : '#0F766E'
        )
        .font('Helvetica-Bold')
        .text(`${inv.riskScore.toFixed(0)}% ${inv.riskCategory}`, 494, y + 4, {
          width: 56,
          align: 'right',
        });
      y += 17;
    });

    // Footer on all pages
    const pageCount = doc.bufferedPageRange().count;
    for (let i = 0; i < pageCount; i++) {
      doc.switchToPage(i);
      doc
        .fillColor('#64748B')
        .font('Helvetica')
        .fontSize(8)
        .text(
          `LedgerPulse SME Financial Intelligence  •  Generated ${generatedDate}  •  Page ${i + 1} of ${pageCount}`,
          40,
          doc.page.height - 28,
          { align: 'center', width: pageWidth }
        );
    }

    doc.end();
  });
}
