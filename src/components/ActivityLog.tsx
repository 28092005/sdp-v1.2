import React, { useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../apiFetch.ts';

type Entry = {
  logId: string;
  action: string;
  entityType: string;
  entityId: string;
  performedBy: string;
  details: string;
  timestamp: string;
  traceId?: string;
};

export const ActivityLog: React.FC = () => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [langSmithEnabled, setLangSmithEnabled] = useState<boolean>(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const r = await apiFetch('/api/audit-log', { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Could not load activity.');
      setEntries(d.entries || []);
      setLangSmithEnabled(Boolean(d.langSmithEnabled));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load activity.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const renderTraceCell = (e: Entry) => {
    if (e.traceId) {
      return <span className="text-emerald-400">{e.traceId}</span>;
    }
    if (e.action === 'AGENT_GRAPH_RUN') {
      return <span className="text-amber-400">Tracing disabled</span>;
    }
    return <span className="text-slate-500">—</span>;
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">Campus activity log</h1>
          <p className="text-sm text-slate-400">Recent recorded actions across campus accounts and AI agent workflows.</p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              langSmithEnabled
                ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {langSmithEnabled ? 'LangSmith Tracing Active' : 'LangSmith Tracing Off'}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-sm disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && <p className="rounded-xl border border-rose-800 bg-rose-950/60 p-3 text-sm text-rose-300">{error}</p>}

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400 text-xs uppercase">
              <th className="p-3">When</th>
              <th className="p-3">Who</th>
              <th className="p-3">Action</th>
              <th className="p-3">Record</th>
              <th className="p-3">Details</th>
              <th className="p-3">LangSmith Trace</th>
            </tr>
          </thead>
          <tbody>
            {entries.map(e => (
              <tr key={e.logId} className="border-b border-slate-800/70 text-xs">
                <td className="p-3 whitespace-nowrap text-slate-300">{new Date(e.timestamp).toLocaleString()}</td>
                <td className="p-3 text-slate-200 font-medium">{e.performedBy}</td>
                <td className="p-3 font-mono text-amber-300">{e.action}</td>
                <td className="p-3 text-slate-300">{e.entityType} · {e.entityId}</td>
                <td className="p-3 text-slate-300">{e.details}</td>
                <td className="p-3 font-mono text-xs">{renderTraceCell(e)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {entries.length === 0 && !loading && (
          <p className="p-5 text-center text-slate-500">No activity has been recorded yet.</p>
        )}
      </div>
    </section>
  );
};
