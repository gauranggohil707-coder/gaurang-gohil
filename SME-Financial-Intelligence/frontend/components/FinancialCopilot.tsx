import React, { useEffect, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronUp, HelpCircle, MessageSquare, Send, Trash2, X } from 'lucide-react';
import type { CopilotChart, CopilotMessage } from '../types/api';

interface FinancialCopilotProps {
  messages: CopilotMessage[];
  loading: boolean;
  onAsk: (question: string) => Promise<void>;
  onClear: () => Promise<void>;
}

const ALL_COPILOT_QUESTIONS = [
  'Show top high-risk customers',
  'Show medium-risk customers',
  'Show low-risk customers',
  'Which invoices are overdue?',
  'Show ageing bucket breakdown',
  'What are pending USD and CAD amounts?',
  'What are the largest pending invoices?',
  'Highest and lowest demand months',
  'Next-month collections forecast',
  'Who needs payment reminders?',
  'Which payment terms have the highest delay rates?',
];

const FALLBACK_FOLLOW_UPS = [
  'Show top high-risk customers',
  'Which invoices are overdue?',
  'Next-month collections forecast',
  'Who needs payment reminders?',
];

const PIE_COLORS = ['#DC2626', '#D97706', '#0D9488', '#0F172A'];

function renderFormattedText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const InlineCopilotChart: React.FC<{ chart: CopilotChart }> = ({ chart }) => {
  return (
    <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
      <p className="text-[11px] font-semibold text-slate-800 mb-2">{chart.title}</p>
      <div className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chart.type === 'pie' ? (
            <PieChart>
              <Pie
                data={chart.data}
                dataKey={chart.yKeys[0]?.key || 'amount'}
                nameKey={chart.xKey}
                cx="50%"
                cy="45%"
                innerRadius={28}
                outerRadius={54}
                isAnimationActive={false}
              >
                {chart.data.map((_, idx) => (
                  <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ fontSize: '11px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              />
            </PieChart>
          ) : chart.type === 'line' ? (
            <LineChart data={chart.data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey={chart.xKey} tick={{ fontSize: 10, fill: '#475569' }} />
              <YAxis tick={{ fontSize: 10, fill: '#475569' }} width={52} />
              <Tooltip
                contentStyle={{ fontSize: '11px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              />
              {chart.yKeys.map((yk) => (
                <Line
                  key={yk.key}
                  type="monotone"
                  dataKey={yk.key}
                  name={yk.label}
                  stroke={yk.color}
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          ) : (
            <BarChart data={chart.data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey={chart.xKey} tick={{ fontSize: 10, fill: '#475569' }} />
              <YAxis tick={{ fontSize: 10, fill: '#475569' }} width={52} />
              <Tooltip
                contentStyle={{ fontSize: '11px', borderRadius: '6px', border: '1px solid #CBD5E1' }}
              />
              {chart.yKeys.map((yk) => (
                <Bar
                  key={yk.key}
                  dataKey={yk.key}
                  name={yk.label}
                  fill={yk.color}
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {chart.type === 'pie' && (
        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-3 text-[10px] text-slate-600">
          {chart.data.map((d, idx) => (
            <span key={idx} className="inline-flex items-center gap-1">
              <span
                className="w-2 h-2 rounded-xs inline-block"
                style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
              />
              <span>{String(d[chart.xKey])}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

export const FinancialCopilot: React.FC<FinancialCopilotProps> = ({
  messages,
  loading,
  onAsk,
  onClear,
}) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [showQuestionMenu, setShowQuestionMenu] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open, loading]);

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setInput('');
    setShowQuestionMenu(false);
    setError(null);
    try {
      await onAsk(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Copilot request failed.');
    }
  };

  // Find index of the latest assistant message to attach next-step choices right below it
  let lastAssistantIndex = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') {
      lastAssistantIndex = i;
      break;
    }
  }

  return (
    <>
      {/* Floating Launcher Button (visible on every page) */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open SME Financial Copilot"
          className="fixed bottom-5 right-5 z-40 h-12 px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl shadow-lg border border-slate-700 transition-transform active:scale-95 cursor-pointer"
        >
          <MessageSquare className="w-4 h-4 text-teal-400" aria-hidden="true" />
          <span>SME Financial Copilot</span>
        </button>
      )}

      {/* Slide-Over Copilot Panel */}
      {open && (
        <aside
          aria-label="SME Financial Copilot"
          className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[460px] h-[min(700px,calc(100vh-2rem))] bg-white border border-slate-300 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold leading-tight">SME Financial Copilot</h2>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Verified database records &amp; ML predictions only
              </p>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => void onClear()}
                  aria-label="Clear copilot conversation"
                  className="p-1.5 text-slate-300 hover:text-white rounded-md hover:bg-slate-800 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close SME Financial Copilot"
                className="p-1.5 text-slate-300 hover:text-white rounded-md hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/70">
            {messages.length === 0 && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Choose a question below or type your own to inspect customer risk tiers, overdue
                  receivables, USD &amp; CAD balances, payment terms, demand trends, forecasts, or
                  reminder priorities.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_COPILOT_QUESTIONS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={loading}
                      onClick={() => void submitQuestion(prompt)}
                      className="text-left px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-teal-600 hover:text-teal-800 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, msgIdx) => {
              const followUps =
                msg.payload?.suggestedFollowUps && msg.payload.suggestedFollowUps.length > 0
                  ? msg.payload.suggestedFollowUps
                  : FALLBACK_FOLLOW_UPS;
              const isLatestAssistant = msg.role === 'assistant' && msgIdx === lastAssistantIndex;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[95%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-800 w-full'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">
                      {msg.role === 'assistant' ? renderFormattedText(msg.content) : msg.content}
                    </p>

                    {/* Embedded Grounded Table */}
                    {msg.payload?.table && msg.payload.table.rows.length > 0 && (
                      <div className="mt-3 border border-slate-200 rounded-lg overflow-hidden">
                        <div className="px-2.5 py-1.5 bg-slate-100 text-[11px] font-semibold text-slate-800 border-b border-slate-200">
                          {msg.payload.table.title}
                        </div>
                        <div className="overflow-x-auto max-h-48">
                          <table className="w-full text-left border-collapse text-[11px]">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                {msg.payload.table.columns.map((c) => (
                                  <th key={c} className="py-1.5 px-2 font-semibold whitespace-nowrap">
                                    {c}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                              {msg.payload.table.rows.map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className={`py-1.5 px-2 whitespace-nowrap ${
                                        cIdx === 0 ? 'font-sans text-slate-900 font-medium' : 'text-slate-700'
                                      }`}
                                    >
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Embedded Grounded Recharts Visualization */}
                    {msg.payload?.chart && msg.payload.chart.data.length > 0 && (
                      <InlineCopilotChart chart={msg.payload.chart} />
                    )}

                    {msg.payload?.dataScopeNote && (
                      <p className="mt-2 text-[10px] text-slate-400">{msg.payload.dataScopeNote}</p>
                    )}

                    {/* Next-Step Guided Question Choices right after the latest assistant reply */}
                    {isLatestAssistant && !loading && (
                      <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                        <p className="text-[11px] font-semibold text-slate-600">
                          Ask a follow-up question:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {followUps.map((prompt) => (
                            <button
                              key={prompt}
                              type="button"
                              onClick={() => void submitQuestion(prompt)}
                              className="text-left px-2.5 py-1.5 text-[11px] font-medium text-teal-800 bg-teal-50/70 border border-teal-200 rounded-md hover:bg-teal-100/70 hover:border-teal-500 transition-colors cursor-pointer"
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-500">
                Querying database &amp; ML predictions...
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg"
              >
                {error}
              </div>
            )}
          </div>

          {/* Persistent "All Questions" Drawer Toggle so users can pick any question at any step */}
          {messages.length > 0 && (
            <div className="bg-slate-50 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowQuestionMenu((v) => !v)}
                className="w-full px-3.5 py-2 flex items-center justify-between text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  <span>Choose from {ALL_COPILOT_QUESTIONS.length} guided questions</span>
                </span>
                {showQuestionMenu ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                )}
              </button>

              {showQuestionMenu && (
                <div className="px-3 pb-2.5 max-h-40 overflow-y-auto flex flex-wrap gap-1.5">
                  {ALL_COPILOT_QUESTIONS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={loading}
                      onClick={() => void submitQuestion(prompt)}
                      className="text-left px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-teal-600 hover:text-teal-800 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitQuestion(input);
            }}
            className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about risk, overdue invoices, USD/CAD, forecast..."
              aria-label="Ask SME Financial Copilot"
              className="flex-1 h-9 px-3 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-teal-600"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send copilot question"
              className="h-9 w-9 inline-flex items-center justify-center text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-40 rounded-lg cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </aside>
      )}
    </>
  );
};
