import React, { useRef, useState } from 'react';
import { CheckCircle2, Database, RefreshCw, Upload } from 'lucide-react';
import type { DatasetMeta } from '../types/api';

interface UploadDataPageProps {
  activeDataset: DatasetMeta | null;
  datasets: DatasetMeta[];
  uploading: boolean;
  onUploadFile: (file: File) => Promise<void>;
  onRetrainDefault: () => Promise<void>;
  onActivateDataset: (datasetId: string) => Promise<void>;
}

export const UploadDataPage: React.FC<UploadDataPageProps> = ({
  activeDataset,
  datasets,
  uploading,
  onUploadFile,
  onRetrainDefault,
  onActivateDataset,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const handleFile = async (file: File) => {
    setStatusMsg(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      setStatusMsg({
        type: 'error',
        text: 'Unsupported file format. Please upload a .csv, .xlsx, or .xls receivables ledger.',
      });
      return;
    }
    try {
      await onUploadFile(file);
      setStatusMsg({
        type: 'success',
        text: `Processed "${file.name}", trained & compared all 3 ML classifiers, and updated all dashboard forecasts.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Upload processing failed.',
      });
    }
  };

  const handleRetrain = async () => {
    setStatusMsg(null);
    try {
      await onRetrainDefault();
      setStatusMsg({
        type: 'success',
        text: 'Re-cleaned the uploaded 50,000-row dataset, retrained all 3 classifiers, and persisted the best model.',
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Retraining failed.',
      });
    }
  };

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Upload Data &amp; ML Pipeline</h1>
          <p className="text-sm text-slate-600 mt-1">
            Upload CSV or Excel receivables ledgers to automatically inspect columns, clean missing
            and duplicate rows, compare ML classifiers, and score pending invoices.
          </p>
        </div>
        <button
          type="button"
          disabled={uploading}
          onClick={() => void handleRetrain()}
          className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${uploading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{uploading ? 'Training Models...' : 'Retrain Uploaded 50k Dataset'}</span>
        </button>
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`p-4 text-xs rounded-xl border ${
            statusMsg.type === 'success'
              ? 'bg-teal-50 border-teal-200 text-teal-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFile(f);
        }}
        className={`bg-white border-2 border-dashed rounded-xl p-10 text-center transition-colors ${
          dragActive ? 'border-teal-600 bg-teal-50/40' : 'border-slate-300'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          aria-label="Upload CSV or Excel receivables file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = '';
          }}
          className="hidden"
        />
        <Upload className="w-8 h-8 text-teal-700 mx-auto mb-3" aria-hidden="true" />
        <p className="text-sm font-semibold text-slate-900">
          {uploading
            ? 'Cleaning dataset, engineering features, and training ML classifiers...'
            : 'Drag and drop a CSV or Excel (.xlsx, .xls) receivables dataset'}
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Supports up to 25 MB. Automatically separates USD and CAD, detects open vs settled rows,
          and persists isolated user records.
        </p>
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="mt-5 px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {uploading ? 'Processing...' : 'Choose CSV / Excel File'}
        </button>
      </div>

      {/* Active Dataset Summary & Column Inspector */}
      {activeDataset && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Raw Rows Loaded</p>
              <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900">
                {activeDataset.summary.rawRowCount.toLocaleString()}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Cleaned Valid Rows</p>
              <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-teal-700">
                {activeDataset.summary.cleanedRowCount.toLocaleString()}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Duplicates Removed</p>
              <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900">
                {activeDataset.summary.duplicatesRemoved.toLocaleString()}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Closed (ML Training)</p>
              <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900">
                {activeDataset.summary.closedInvoiceCount.toLocaleString()}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Open (Scored Pending)</p>
              <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900">
                {activeDataset.summary.openInvoiceCount.toLocaleString()}
              </p>
            </div>
          </div>

          {/* Column Inspection Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-5 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                Dataset Column Inspection — {activeDataset.fileName}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Schema audit of all {activeDataset.summary.columns.length} detected columns,
                missing-value profile, and automated cleaning actions.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-5">Column Name</th>
                    <th className="py-3 px-4 text-right">Non-Empty</th>
                    <th className="py-3 px-4 text-right">Missing</th>
                    <th className="py-3 px-4 text-right">Unique</th>
                    <th className="py-3 px-4">Cleaning Action</th>
                    <th className="py-3 px-5">Audit Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {activeDataset.summary.columns.map((col) => (
                    <tr key={col.name} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-5 font-mono font-medium text-slate-900">
                        {col.name}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {col.nonEmptyCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                        {col.missingCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {col.uniqueCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 font-semibold capitalize">
                        <span
                          className={
                            col.action === 'dropped'
                              ? 'text-red-700'
                              : col.action === 'cleaned'
                                ? 'text-teal-700'
                                : 'text-slate-700'
                          }
                        >
                          {col.action}
                        </span>
                      </td>
                      <td className="py-2.5 px-5 text-slate-600">{col.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Persisted User Dataset History */}
      {datasets.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center gap-2">
            <Database className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900">Your Workspace Datasets</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {datasets.map((ds) => {
              const isActive = activeDataset?.datasetId === ds.datasetId;
              const best = ds.evaluations.find((e) => e.isBest);
              return (
                <div
                  key={ds.datasetId}
                  className="p-4 px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900">{ds.fileName}</p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                      {ds.summary.cleanedRowCount.toLocaleString()} rows ·{' '}
                      {ds.summary.openInvoiceCount.toLocaleString()} open · Best: {ds.bestModelName}{' '}
                      {best ? `(ROC-AUC ${(best.rocAuc * 100).toFixed(1)}%)` : ''} · Uploaded{' '}
                      {ds.createdAt.slice(0, 10)}
                    </p>
                  </div>
                  {isActive ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      Active Dataset
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onActivateDataset(ds.datasetId)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
                    >
                      Switch Active
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
