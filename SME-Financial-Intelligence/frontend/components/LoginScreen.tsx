import React from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';

interface LoginScreenProps {
  isLoggingIn: boolean;
  error: string | null;
  onGoogleLogin: () => void;
  onEnterDemo: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  isLoggingIn,
  error,
  onGoogleLogin,
  onEnterDemo,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="20" height="20" rx="5" fill="#0F172A" />
              <path d="M7 15.5V9.5L10.5 12.5L14 8.5L17 11.5V15.5H7Z" fill="#14B8A6" />
            </svg>
            <span>LedgerPulse</span>
          </div>
          <span className="text-xs text-slate-500">SME Cash Flow & Receivables Intelligence</span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Editorial Product Value Column */}
          <div className="lg:col-span-7 space-y-6">
            <p className="text-xs font-semibold tracking-wide text-teal-700">
              Accounts Receivable Intelligence · USD &amp; CAD
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight">
              Predict delayed invoices before they disrupt your cash flow.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Upload your receivables ledger, compare machine learning risk classifiers across
              historical settlements, forecast monthly collections separately for USD and CAD, and
              automate approved Gmail collection reminders.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 border-t border-slate-200">
              <div>
                <p className="text-sm font-semibold text-slate-900">ML Delay Scoring</p>
                <p className="text-xs text-slate-600 mt-1">
                  Automated High, Medium, and Low payment risk calibration for every open invoice.
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Receivables Agent</p>
                <p className="text-xs text-slate-600 mt-1">
                  10-day High Risk and 5-day Medium Risk reminders with approval before Gmail send.
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">CFO Copilot &amp; Reports</p>
                <p className="text-xs text-slate-600 mt-1">
                  Grounded Q&amp;A with charts, plus formatted Excel and PDF ageing schedules.
                </p>
              </div>
            </div>
          </div>

          {/* Sign-In Card */}
          <div className="lg:col-span-5">
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Sign in to your workspace</h2>
                <p className="text-sm text-slate-600 mt-1.5">
                  Authenticate with Google to isolate your financial records and enable Gmail
                  reminder delivery.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg"
                >
                  {error}
                </div>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={onGoogleLogin}
                  disabled={isLoggingIn}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                        aria-hidden="true"
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isLoggingIn ? 'Connecting Google Account...' : 'Sign in with Google'}
                    </span>
                  </div>
                </button>

                <div className="relative py-2 flex items-center">
                  <div className="flex-grow border-t border-slate-200" />
                  <span className="px-3 text-xs text-slate-400">or preview with uploaded dataset</span>
                  <div className="flex-grow border-t border-slate-200" />
                </div>

                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="w-full h-11 px-4 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <span>Open Demo Workspace</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-start gap-2.5 pt-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  User-level data isolation enforced on every query. Gmail access is requested only
                  for sending reminders you explicitly approve.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
