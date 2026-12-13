import React from 'react';
import { LogOut } from 'lucide-react';

export type ActivePage = 'dashboard' | 'upload';

interface TopNavProps {
  activePage: ActivePage;
  onNavigate: (page: ActivePage) => void;
  userName: string;
  userEmail: string;
  isDemo: boolean;
  onSignOut: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  activePage,
  onNavigate,
  userName,
  userEmail,
  isDemo,
  onSignOut,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Wordmark (single line, no attached descriptor/badges) */}
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-teal-600 rounded"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="2" y="2" width="20" height="20" rx="5" fill="#0F172A" />
            <path d="M7 15.5V9.5L10.5 12.5L14 8.5L17 11.5V15.5H7Z" fill="#14B8A6" />
          </svg>
          <span>LedgerPulse</span>
        </button>

        {/* Zone 2: Navigation — Strictly Dashboard and Upload Data */}
        <nav aria-label="Primary Navigation" className="flex items-center gap-6 sm:gap-8">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            aria-current={activePage === 'dashboard' ? 'page' : undefined}
            className={`relative py-5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activePage === 'dashboard'
                ? 'text-slate-900'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Dashboard
            {activePage === 'dashboard' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-teal-600" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('upload')}
            aria-current={activePage === 'upload' ? 'page' : undefined}
            className={`relative py-5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activePage === 'upload'
                ? 'text-slate-900'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Upload Data
            {activePage === 'upload' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-teal-600" />
            )}
          </button>
        </nav>

        {/* Zone 3: User Account & Sign Out */}
        <div className="flex items-center gap-4 shrink-0">
          <div className="hidden md:flex flex-col items-end leading-tight">
            <span className="text-xs font-semibold text-slate-900 max-w-[160px] truncate">
              {userName}
            </span>
            <span className="text-[11px] text-slate-500 max-w-[180px] truncate">
              {isDemo ? 'Demo Workspace' : userEmail}
            </span>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
};
