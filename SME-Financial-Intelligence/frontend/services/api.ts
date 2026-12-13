import type {
  AgeingReportData,
  CopilotMessage,
  DashboardPayload,
  DatasetMeta,
  InvoiceDetailResponse,
  InvoicesPageResponse,
  ReminderItem,
} from '../types/api';
import { getCachedGmailToken, getFirebaseIdToken } from './firebase';

let demoWorkspaceActive = false;

export function setDemoWorkspaceMode(active: boolean) {
  demoWorkspaceActive = active;
}

async function buildAuthHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...extra };
  const idToken = await getFirebaseIdToken();
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  } else if (demoWorkspaceActive) {
    headers['X-Workspace-Mode'] = 'demo';
  }
  return headers;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const baseHeaders = await buildAuthHeaders(
    init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }
  );
  const res = await fetch(url, {
    ...init,
    headers: {
      ...baseHeaders,
      ...(init.headers as Record<string, string> | undefined),
    },
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // keep fallback message
    }
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

export const api = {
  getDashboard(): Promise<DashboardPayload> {
    return apiFetch<DashboardPayload>('/api/dashboard');
  },

  getDatasets(): Promise<{ activeDataset: DatasetMeta; datasets: DatasetMeta[] }> {
    return apiFetch('/api/datasets');
  },

  uploadDataset(file: File): Promise<{ activeDataset: DatasetMeta; datasets: DatasetMeta[] }> {
    const form = new FormData();
    form.append('file', file);
    return apiFetch('/api/datasets/upload', { method: 'POST', body: form });
  },

  retrainDefaultDataset(): Promise<{ activeDataset: DatasetMeta; datasets: DatasetMeta[] }> {
    return apiFetch('/api/datasets/retrain-default', { method: 'POST' });
  },

  activateDataset(datasetId: string): Promise<{ activeDataset: DatasetMeta; datasets: DatasetMeta[] }> {
    return apiFetch(`/api/datasets/${encodeURIComponent(datasetId)}/activate`, {
      method: 'POST',
    });
  },

  getInvoices(params: {
    currency?: string;
    riskCategory?: string;
    ageingBucket?: string;
    search?: string;
    sortBy?: string;
    sortDir?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }): Promise<InvoicesPageResponse> {
    const qs = new URLSearchParams();
    if (params.currency) qs.set('currency', params.currency);
    if (params.riskCategory) qs.set('riskCategory', params.riskCategory);
    if (params.ageingBucket) qs.set('ageingBucket', params.ageingBucket);
    if (params.search) qs.set('search', params.search);
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.sortDir) qs.set('sortDir', params.sortDir);
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    return apiFetch<InvoicesPageResponse>(`/api/invoices?${qs.toString()}`);
  },

  getInvoiceDetail(invoiceId: string): Promise<InvoiceDetailResponse> {
    return apiFetch<InvoiceDetailResponse>(`/api/invoices/${encodeURIComponent(invoiceId)}`);
  },

  getReminders(): Promise<{ reminders: ReminderItem[]; referenceDate: string }> {
    return apiFetch('/api/reminders');
  },

  autoScheduleReminders(defaultRecipientEmail?: string, limit = 15): Promise<{
    created: ReminderItem[];
    skippedDuplicates: number;
    monitoredLowRisk: number;
    reminders: ReminderItem[];
  }> {
    return apiFetch('/api/reminders/auto-schedule', {
      method: 'POST',
      body: JSON.stringify({ defaultRecipientEmail, limit }),
    });
  },

  draftReminder(invoiceId: string, recipientEmail?: string): Promise<{
    reminder: ReminderItem;
    tone: string;
  }> {
    return apiFetch('/api/reminders/draft', {
      method: 'POST',
      body: JSON.stringify({ invoiceId, recipientEmail }),
    });
  },

  updateReminder(
    reminderId: string,
    patch: Partial<Pick<ReminderItem, 'recipientEmail' | 'subject' | 'body' | 'status'>>
  ): Promise<{ reminder: ReminderItem }> {
    return apiFetch(`/api/reminders/${encodeURIComponent(reminderId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  async sendReminderViaGmail(
    reminderId: string,
    payload: { recipientEmail: string; subject: string; body: string }
  ): Promise<{ reminder: ReminderItem; gmailMessageId: string }> {
    const gmailToken = getCachedGmailToken();
    return apiFetch(`/api/reminders/${encodeURIComponent(reminderId)}/send`, {
      method: 'POST',
      headers: gmailToken ? { 'X-Gmail-Token': gmailToken } : {},
      body: JSON.stringify(payload),
    });
  },

  getCopilotHistory(): Promise<{ messages: CopilotMessage[]; datasetId: string }> {
    return apiFetch('/api/copilot/history');
  },

  askCopilot(question: string): Promise<{
    userMessage: CopilotMessage;
    assistantMessage: CopilotMessage;
  }> {
    return apiFetch('/api/copilot/ask', {
      method: 'POST',
      body: JSON.stringify({ question }),
    });
  },

  clearCopilotHistory(): Promise<{ ok: boolean }> {
    return apiFetch('/api/copilot/history', { method: 'DELETE' });
  },

  getAgeingReport(month?: string | null): Promise<{ ageing: AgeingReportData }> {
    const qs = month && month !== 'all' ? `?month=${encodeURIComponent(month)}` : '';
    return apiFetch<{ ageing: AgeingReportData }>(`/api/reports/ageing${qs}`);
  },

  async downloadAgeingReport(format: 'excel' | 'pdf', month?: string | null): Promise<void> {
    const headers = await buildAuthHeaders();
    const qs = month && month !== 'all' ? `?month=${encodeURIComponent(month)}` : '';
    const res = await fetch(`/api/reports/ageing/${format}${qs}`, { headers });
    if (!res.ok) {
      let msg = `Download failed (${res.status})`;
      try {
        const err = await res.json();
        if (err?.error) msg = err.error;
      } catch {
        // fallback
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const ext = format === 'excel' ? 'xlsx' : 'pdf';
    const periodTag = month && month !== 'all' ? month : 'All_Months';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LedgerPulse_Ageing_Report_${periodTag}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
