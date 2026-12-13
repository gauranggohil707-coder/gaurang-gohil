import { Router } from 'express';
import { answerFinancialCopilotQuestion } from '../agents/financialCopilot';
import {
  clearChatHistory,
  ensureUserHasDataset,
  listChatHistory,
  listReminders,
  saveChatMessage,
} from '../db/database';

const router = Router();

router.get('/history', (req, res) => {
  try {
    const userId = req.user!.uid;
    const { meta } = ensureUserHasDataset(userId);
    const messages = listChatHistory(userId, meta.datasetId).map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      payload: m.payloadJson ? JSON.parse(m.payloadJson) : null,
      createdAt: m.createdAt,
    }));
    res.json({ messages, datasetId: meta.datasetId });
  } catch (err) {
    console.error('GET /api/copilot/history error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load chat history.' });
  }
});

router.post('/ask', async (req, res) => {
  try {
    const userId = req.user!.uid;
    const question = String(req.body?.question || '').trim();
    if (!question || question.length > 1000) {
      res.status(400).json({ error: 'Please enter a financial question (1–1000 characters).' });
      return;
    }

    const { meta, invoices } = ensureUserHasDataset(userId);
    const reminders = listReminders(userId, meta.datasetId);

    const userMsg = saveChatMessage(userId, meta.datasetId, 'user', question, null);
    const copilotRes = await answerFinancialCopilotQuestion({
      question,
      meta,
      invoices,
      reminders,
    });

    const assistantMsg = saveChatMessage(
      userId,
      meta.datasetId,
      'assistant',
      copilotRes.answer,
      {
        table: copilotRes.table,
        chart: copilotRes.chart,
        dataScopeNote: copilotRes.dataScopeNote,
        suggestedFollowUps: copilotRes.suggestedFollowUps,
      }
    );

    res.json({
      userMessage: {
        id: userMsg.id,
        role: userMsg.role,
        content: userMsg.content,
        payload: null,
        createdAt: userMsg.createdAt,
      },
      assistantMessage: {
        id: assistantMsg.id,
        role: assistantMsg.role,
        content: assistantMsg.content,
        payload: {
          table: copilotRes.table,
          chart: copilotRes.chart,
          dataScopeNote: copilotRes.dataScopeNote,
          suggestedFollowUps: copilotRes.suggestedFollowUps,
        },
        createdAt: assistantMsg.createdAt,
      },
    });
  } catch (err) {
    console.error('POST /api/copilot/ask error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Financial Copilot encountered an error.',
    });
  }
});

router.delete('/history', (req, res) => {
  try {
    const userId = req.user!.uid;
    const { meta } = ensureUserHasDataset(userId);
    clearChatHistory(userId, meta.datasetId);
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/copilot/history error:', err);
    res.status(500).json({ error: 'Failed to clear chat history.' });
  }
});

export default router;
