import { useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import type { AppSection, RecognitionHistoryItem } from '../types/recognition';

interface HistoryViewProps {
  history: RecognitionHistoryItem[];
  onClearHistory: () => void;
  onNavigate: (section: AppSection) => void;
}

type FilterMode = 'all' | 'canvas' | 'image' | 'passbook';

export function HistoryView({
  history,
  onClearHistory,
  onNavigate,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [query, setQuery] = useState<string>('');

  const filtered = history.filter((item) => {
    const matchesMode =
      filter === 'all'
        ? true
        : filter === 'image'
          ? item.mode === 'image' || item.mode === 'document'
          : item.mode === filter;

    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      item.summary.toLowerCase().includes(q) ||
      item.detailsPreview.toLowerCase().includes(q);

    return matchesMode && matchesQuery;
  });

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Recognition History
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Session-only log of extracted outputs. Raw financial document images are never retained.
            </p>
          </div>

          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Session History</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'all', label: 'All Entries' },
                { id: 'canvas', label: 'Canvas' },
                { id: 'image', label: 'Images & Docs' },
                { id: 'passbook', label: 'Passbooks' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter extracted values..."
              aria-label="Filter recognition history"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">
              {history.length === 0
                ? 'No recognition runs recorded yet'
                : 'No matching entries for your current filter'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {history.length === 0
                ? 'Try drawing digits, scanning an image, or extracting a bank passbook.'
                : 'Clear your search query or switch category tabs to view all entries.'}
            </p>
            {history.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigate('draw')}
                className="mt-4 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition-colors"
              >
                Start Recognizing
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Timestamp</th>
                  <th className="py-3 px-4">Module</th>
                  <th className="py-3 px-4">Extracted Output</th>
                  <th className="py-3 px-4 text-right">Tokens</th>
                  <th className="py-3 px-6 text-right">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-6 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(item.timestamp).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {item.mode === 'canvas'
                        ? 'Draw & Recognize'
                        : item.mode === 'passbook'
                          ? 'Bank Passbook'
                          : item.mode === 'document'
                            ? 'Document OCR'
                            : 'Image Upload'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-900">
                      {item.summary}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-right text-slate-700">
                      {item.digitsExtractedCount}
                    </td>
                    <td className="py-3 px-6 font-mono text-xs tabular-nums text-right text-slate-900">
                      {item.confidence}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
