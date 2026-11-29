import React, { useEffect, useState } from 'react';
import { apiFetch } from '../apiFetch.ts';

type Entry = { logId: string; action: string; entityType: string; entityId: string; performedBy: string; details: string; timestamp: string; traceId?: string };
export const ActivityLog: React.FC = () => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    try { const r = await apiFetch('/api/audit-log', { cache: 'no-store' }); const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not load activity.'); setEntries(d.entries || []); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load activity.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  return <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4"><div className="flex justify-between items-center"><div><h1 className="text-2xl font-black">Campus activity log</h1><p className="text-sm text-slate-500">Recent recorded actions across campus accounts.</p></div><button type="button" disabled={loading} onClick={() => void load()} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50">{loading ? "Refreshing…" : "Refresh"}</button></div>{error && <p className="text-rose-500">{error}</p>}<div className="overflow-x-auto rounded-xl border"><table className="w-full text-sm text-left"><thead><tr className="border-b"><th className="p-3">When</th><th className="p-3">Who</th><th className="p-3">Action</th><th className="p-3">Record</th><th className="p-3">Details</th><th className="p-3">LangSmith Trace</th></tr></thead><tbody>{entries.map(e => <tr key={e.logId} className="border-b"><td className="p-3 whitespace-nowrap">{new Date(e.timestamp).toLocaleString()}</td><td className="p-3">{e.performedBy}</td><td className="p-3">{e.action}</td><td className="p-3">{e.entityType} · {e.entityId}</td><td className="p-3">{e.details}</td><td className="p-3 font-mono text-xs">{e.traceId || "Not configured"}</td></tr>)}</tbody></table>{entries.length===0 && <p className="p-5 text-center text-slate-500">No activity has been recorded yet.</p>}</div></section>;
};
