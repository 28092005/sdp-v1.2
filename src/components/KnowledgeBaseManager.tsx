import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, RefreshCw, ShieldCheck, Trash2, UploadCloud, X } from 'lucide-react';
import { apiFetch } from '../apiFetch.ts';
import { UserProfile } from '../types.ts';

interface KnowledgeBaseManagerProps {
  currentUser: UserProfile;
}
type KnowledgeDocument = {
  documentId: string;
  filename: string;
  title: string;
  provenance: string;
  status: string;
  chunkCount?: number;
  createdAt?: string;
};
type ServiceStatus = {
  geminiConfigured: boolean;
  mongoConfigured: boolean;
  qdrantConfigured: boolean;
  adminSecretConfigured: boolean;
  langSmithEnabled?: boolean;
  uploadLimitBytes: number;
};

export const KnowledgeBaseManager: React.FC<KnowledgeBaseManagerProps> = () => {
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [token, setToken] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [provenance, setProvenance] = useState<'UPLOADED' | 'OFFICIAL_KLE' | 'SYNTHETIC_DEMO'>('UPLOADED');
  const [sourceUrl, setSourceUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingDeleteDoc, setPendingDeleteDoc] = useState<KnowledgeDocument | null>(null);
  const [removalReason, setRemovalReason] = useState('');

  const refresh = async () => {
    setRefreshing(true);
    setError('');
    try {
      const [statusResponse, documentsResponse] = await Promise.all([
        apiFetch('/api/knowledge/status?_=' + Date.now(), { cache: 'no-store' }),
        apiFetch('/api/knowledge/documents?_=' + Date.now(), { cache: 'no-store' })
      ]);
      const statusData = await statusResponse.json();
      const documentsData = await documentsResponse.json();
      if (!statusResponse.ok || !documentsResponse.ok) {
        throw new Error(statusData.error || documentsData.error || 'Could not load knowledge status.');
      }
      setStatus(statusData.services);
      setDocuments(documentsData.documents || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load knowledge status.');
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const authHeaders = () => ({ 'x-admin-secret-key': token });
  const syncBundled = async () => {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const response = await apiFetch('/api/knowledge/sync-bundled', { method: 'POST', headers: authHeaders() });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Bundled document sync failed.');
      const indexed = (data.outcomes || []).filter((item: { status: string }) => item.status === 'indexed').length;
      setNotice('Bundled knowledge sync finished. ' + indexed + ' documents were indexed or updated.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bundled document sync failed.');
    } finally { setBusy(false); }
  };

  const uploadDocument = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) {
      setError('Choose a Markdown or text file first.');
      return;
    }
    const form = new FormData();
    form.append('file', file);
    form.append('provenance', provenance);
    if (sourceUrl.trim()) form.append('sourceUrl', sourceUrl.trim());
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const response = await apiFetch('/api/knowledge/upload', {
        method: 'POST', headers: authHeaders(), body: form
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Upload failed.');
      setNotice(file.name + ' was split into ' + data.chunks + ' searchable chunks.');
      setFile(null);
      setSourceUrl('');
      const input = document.getElementById('knowledge-file') as HTMLInputElement | null;
      if (input) input.value = '';
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally { setBusy(false); }
  };

  const confirmRemoveDocument = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pendingDeleteDoc) return;
    if (removalReason.trim().length < 5) {
      setError('Enter a removal reason of at least 5 characters.');
      setNotice('');
      return;
    }
    if (!token.trim()) {
      setError('Enter the Admin Secret Key above before removing a document.');
      setNotice('');
      return;
    }
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const response = await apiFetch('/api/knowledge/documents/' + encodeURIComponent(pendingDeleteDoc.documentId), {
        method: 'DELETE',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: removalReason.trim() })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Delete failed.');
      setNotice(`Removed "${pendingDeleteDoc.filename}" and cleaned up all vectors from Qdrant and MongoDB.`);
      setPendingDeleteDoc(null);
      setRemovalReason('');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally { setBusy(false); }
  };

  const exportDocument = (document: KnowledgeDocument, format: 'json' | 'csv') => {
    const fields: (keyof KnowledgeDocument)[] = ['documentId', 'filename', 'title', 'provenance', 'status', 'chunkCount', 'createdAt'];
    const csvCell = (value: unknown) => {
      const text = String(value ?? '');
      return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const content = format === 'json'
      ? JSON.stringify(document, null, 2)
      : [fields.join(','), fields.map(field => csvCell(document[field])).join(',')].join('\r\n');
    const blob = new Blob([format === 'csv' ? '\uFEFF' + content : content], {
      type: format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url;
    link.download = `${document.filename.replace(/\.[^.]+$/, '')}.${format}`;
    link.style.display = 'none';
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const serviceItems = [
    ['Gemini', status?.geminiConfigured],
    ['MongoDB', status?.mongoConfigured],
    ['Qdrant', status?.qdrantConfigured],
    ['Admin Secret Key', status?.adminSecretConfigured],
    ['LangSmith Tracing', status?.langSmithEnabled]
  ] as const;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-white">Knowledge sources</h1>
          <p className="text-sm text-slate-400 mt-2">
            Upload approved UTF-8 Markdown or text files, or index the bundled campus documents. Maximum size: 5 MiB.
          </p>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {serviceItems.map(([label, ready]) => (
            <div key={label} className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs">
              <span className={ready ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                {ready ? 'Configured' : 'Not configured'}
              </span>
              <span className="text-slate-400"> · {label}</span>
            </div>
          ))}
        </div>
      </section>

      {(error || notice) && (
        <div className={error
          ? 'rounded-xl border border-rose-800 bg-rose-950 p-4 text-sm text-rose-200'
          : 'rounded-xl border border-emerald-800 bg-emerald-950 p-4 text-sm text-emerald-200'}>
          {error || notice}
        </div>
      )}

      <section className="grid lg:grid-cols-2 gap-5">
        <form onSubmit={uploadDocument} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h2 className="font-bold text-white flex items-center gap-2"><UploadCloud className="w-4 h-4 text-amber-400" /> Upload document</h2>
          <label className="block text-xs text-slate-400">
            Admin Secret Key
            <input
              type="password" autoComplete="new-password" value={token}
              onChange={event => setToken(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              placeholder="Enter ADMIN_SECRET_KEY"
            />
          </label>
          <input
            id="knowledge-file" type="file" accept=".md,.txt,text/markdown,text/plain"
            onChange={event => setFile(event.target.files?.[0] || null)}
            className="block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-amber-500 file:px-3 file:py-2 file:font-bold file:text-slate-950"
          />
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="text-xs text-slate-400">
              Source type
              <select value={provenance} onChange={event => setProvenance(event.target.value as typeof provenance)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white">
                <option value="UPLOADED">Uploaded / approved source</option>
                <option value="OFFICIAL_KLE">Official KLE</option>
                <option value="SYNTHETIC_DEMO">Synthetic demo SOP</option>
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Optional source URL
              <input type="url" value={sourceUrl} onChange={event => setSourceUrl(event.target.value)}
                placeholder="https://..."
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            </label>
          </div>
          <button disabled={busy || !token || !file}
            className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50 cursor-pointer">
            {busy ? 'Working…' : 'Upload and index'}
          </button>
        </form>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h2 className="font-bold text-white flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-400" /> Bundle and access</h2>
          <p className="text-sm text-slate-400">
            The bundled folders contain the existing official campus Markdown and clearly labeled synthetic demo SOPs. They are sent to Gemini for embeddings only when you run indexing.
          </p>
          <button onClick={syncBundled} disabled={busy || !token}
            className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer">
            {busy ? 'Working…' : 'Index bundled documents'}
          </button>
          <p className="text-xs text-slate-500">
            The server verifies ADMIN_SECRET_KEY independently of the logged-in admin role. Live crawling is disabled.
          </p>
        </div>
      </section>

      {pendingDeleteDoc && (
        <form onSubmit={confirmRemoveDocument} className="rounded-2xl border border-rose-500/60 bg-rose-950/30 p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-rose-200">Confirm Document Removal</h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Removing <strong>{pendingDeleteDoc.filename}</strong> ({pendingDeleteDoc.status}) deletes its vectors in Qdrant and metadata in MongoDB.
              </p>
            </div>
            <button type="button" onClick={() => { setPendingDeleteDoc(null); setRemovalReason(''); }} className="text-slate-400 hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={removalReason}
              onChange={e => setRemovalReason(e.target.value)}
              placeholder="Mandatory removal reason (min 5 characters, e.g. Outdated rules or duplicate file)"
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              required
            />
            <button
              type="submit"
              disabled={busy || removalReason.trim().length < 5 || !token.trim()}
              className="rounded-lg bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Removing…' : 'Confirm Removal'}
            </button>
          </div>
          {!token.trim() && (
            <p className="text-[11px] text-amber-300">Enter the Admin Secret Key in the Upload section above to authorize removal.</p>
          )}
        </form>
      )}

      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold text-white flex items-center gap-2"><FileText className="w-4 h-4 text-amber-400" /> Indexed documents ({documents.length})</h2>
          <button type="button" onClick={() => void refresh()} disabled={busy || refreshing} aria-label="Refresh document list" title={refreshing ? 'Refreshing documents…' : 'Refresh document list'}
            className="rounded-lg border border-slate-700 p-2 text-slate-300 disabled:opacity-50 cursor-pointer">{refreshing ? 'Refreshing…' : <RefreshCw className="w-4 h-4" />}</button>
        </div>
        {documents.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
            No document records are available. Configure MongoDB, Qdrant, and Gemini, then upload a source.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-800 text-slate-400">
                <th className="p-2">Document</th><th className="p-2">Provenance</th><th className="p-2">Chunks</th><th className="p-2">Status</th><th className="p-2">Action</th>
              </tr></thead>
              <tbody>
                {documents.map(document => (
                  <tr key={document.documentId} className="border-b border-slate-800/70 text-slate-300">
                    <td className="p-2"><div className="font-semibold">{document.title}</div><div className="text-slate-500">{document.filename}</div></td>
                    <td className="p-2">{document.provenance}</td>
                    <td className="p-2">{document.chunkCount ?? '—'}</td>
                    <td className="p-2">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        document.status === 'indexed'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                          : 'bg-rose-950 text-rose-300 border border-rose-800'
                      }`}>
                        {document.status}
                      </span>
                    </td>
                    <td className="p-2 flex items-center gap-3">
                      <button type="button" onClick={() => exportDocument(document, 'json')} className="inline-flex items-center gap-1 text-sky-300 cursor-pointer" title="Export JSON"><Download className="w-3 h-3" /> JSON</button>
                      <button type="button" onClick={() => exportDocument(document, 'csv')} className="inline-flex items-center gap-1 text-emerald-300 cursor-pointer" title="Export CSV"><Download className="w-3 h-3" /> CSV</button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => { setPendingDeleteDoc(document); setRemovalReason(''); setError(''); setNotice(''); }}
                        className="inline-flex items-center gap-1 text-rose-300 hover:text-rose-200 disabled:opacity-40 cursor-pointer"
                        title="Remove document and vectors from Qdrant and MongoDB"
                      >
                        <Trash2 className="w-3 h-3" /> Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="text-xs text-slate-500">
          Raw document text and vectors are indexed in Qdrant. MongoDB stores metadata and request records. Secrets stay on the server.
          <a href="https://qdrant.tech/documentation/" target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-sky-400">
            Qdrant docs <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </section>
    </div>
  );
};
