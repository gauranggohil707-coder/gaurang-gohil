import { Type } from '@google/genai';
import type { ScoredInvoice } from '../../model/types';
import { GEMINI_MODEL, getGeminiClient } from './geminiClient';

export interface GeneratedReminderEmail {
  subject: string;
  body: string;
  tone: string;
}

/**
 * Generates a personalized, risk-calibrated payment reminder email grounded
 * strictly in the invoice's real attributes and customer payment history.
 */
export async function generatePersonalizedReminderEmail(params: {
  invoice: ScoredInvoice;
  customerOpenCount: number;
  customerOpenTotal: number;
  customerHistoricalDelayPct: number | null;
  referenceDate: string;
  senderName: string;
}): Promise<GeneratedReminderEmail> {
  const {
    invoice,
    customerOpenCount,
    customerOpenTotal,
    customerHistoricalDelayPct,
    referenceDate,
    senderName,
  } = params;

  const tone =
    invoice.riskCategory === 'High'
      ? 'firm, proactive, and executive-urgent (10-day early intervention)'
      : invoice.riskCategory === 'Medium'
        ? 'professional, courteous, and structured (5-day pre-due check-in)'
        : 'warm and light-touch monitoring confirmation';

  const amountFormatted = `${invoice.currency} ${invoice.totalOpenAmount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

  const prompt = `Draft a concise, real-world B2B accounts receivable payment reminder email strictly from the verified facts below. Never invent invoice numbers, amounts, dates, or policies not listed.

Verified Invoice Facts:
- Customer Name: ${invoice.customerName}
- Customer ID: ${invoice.customerId}
- Invoice ID: ${invoice.invoiceId}
- Amount Due: ${amountFormatted}
- Payment Terms: ${invoice.paymentTerms}
- Due Date: ${invoice.dueDate}
- As-Of Reference Date: ${referenceDate}
- Days Overdue: ${invoice.daysOverdue > 0 ? `${invoice.daysOverdue} days overdue` : `Not yet overdue (due in ${Math.abs(invoice.daysOverdue)} days)`}
- ML Delay Risk: ${invoice.riskCategory} (${invoice.riskScore.toFixed(1)}% probability of late payment)
- ML Expected Payment Date: ${invoice.expectedPaymentDate}
- Customer Total Pending Invoices in ${invoice.currency}: ${customerOpenCount} totaling ${invoice.currency} ${customerOpenTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
- Historical Late Payment Rate: ${customerHistoricalDelayPct !== null ? `${customerHistoricalDelayPct.toFixed(1)}%` : 'New customer'}
- Sender Name: ${senderName}
- Required Tone: ${tone}

Rules:
- Keep the email body under 180 words, clear and business-professional.
- Do NOT mention internal ML percentages or "risk score" to the customer — keep wording tactful and client-facing.
- Request payment confirmation or remittance date and offer invoice copy support.
- Sign off with the sender name and "Accounts Receivable Team".`;

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      systemInstruction:
        'You are a senior B2B Receivables Agent drafting professional, tactful, and accurate payment reminder emails.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          subject: {
            type: Type.STRING,
            description: 'Clear, professional email subject line referencing the exact Invoice ID.',
          },
          body: {
            type: Type.STRING,
            description: 'Plain-text email body with clean paragraph breaks.',
          },
        },
        required: ['subject', 'body'],
      },
    },
  });

  const text = (response.text ?? '').trim();
  const parsed = JSON.parse(text) as { subject: string; body: string };
  if (!parsed.subject || !parsed.body) {
    throw new Error('AI response did not include subject and body.');
  }

  return {
    subject: parsed.subject.slice(0, 240),
    body: parsed.body.slice(0, 4000),
    tone,
  };
}

/**
 * Encodes an RFC-2822 email message into base64url format and sends it via the Gmail API
 * using the authenticated user's OAuth Bearer access token (`gmail.send` scope).
 */
export async function sendEmailViaGmailApi(params: {
  gmailAccessToken: string;
  to: string;
  subject: string;
  body: string;
}): Promise<{ id: string; threadId?: string }> {
  const { gmailAccessToken, to, subject, body } = params;

  // Strip CR/LF from header fields to prevent header injection
  const safeTo = to.replace(/[\r\n]+/g, '').trim();
  const safeSubject = subject.replace(/[\r\n]+/g, ' ').trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeTo)) {
    throw new Error('Invalid recipient email address.');
  }

  const rawMime = [
    `To: ${safeTo}`,
    `Subject: =?UTF-8?B?${Buffer.from(safeSubject, 'utf-8').toString('base64')}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 7bit',
    '',
    body,
  ].join('\r\n');

  const encodedMessage = Buffer.from(rawMime, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${gmailAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: encodedMessage }),
  });

  if (!res.ok) {
    const errText = await res.text();
    let msg = `Gmail API error (${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.error?.message) msg = `Gmail API: ${parsed.error.message}`;
    } catch {
      if (errText) msg = `Gmail API (${res.status}): ${errText.slice(0, 200)}`;
    }
    throw new Error(msg);
  }

  const data = (await res.json()) as { id: string; threadId?: string };
  return { id: data.id, threadId: data.threadId };
}
