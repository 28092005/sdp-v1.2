import React, { useState, useEffect } from 'react';
import { apiFetch } from '../apiFetch.ts';
import { EvaluationReport } from '../types.ts';
import { 
  FlaskConical, 
  Play, 
  CheckCircle2, 
  XCircle, 
  RefreshCw, 
  BarChart3, 
  ShieldCheck, 
  Clock, 
  FileCheck2,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

export const EvaluationSuite: React.FC = () => {
  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [running, setRunning] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchLatest = async () => {
    try {
      const res = await apiFetch('/api/evaluate/latest');
      const data = await res.json();
      if (data.run) setReport(data.run);
    } catch (err) {
      console.error('Error fetching latest evaluation:', err);
    }
  };

  useEffect(() => {
    fetchLatest();
  }, []);

  const handleRunEvaluation = async () => {
    setRunning(true);
    try {
      const res = await apiFetch('/api/evaluate/run', { method: 'POST' });
      const data = await res.json();
      setReport(data);
    } catch (err) {
      console.error('Error running evaluation:', err);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl sm:text-2xl font-black text-white">
              Automated Evaluation Benchmark Suite
            </h1>
            <span className="px-2.5 py-0.5 text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-full">
              14 Acceptance Criteria
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
            Verifies location resolution, alias matching, room ambiguity detection, venue-device verification blocking, RAG source citations, specialist agent routing, emergency safety warnings, and RBAC authorization against <span className="font-mono text-amber-300">04_EVALUATION/evaluation_questions.csv</span>.
          </p>
        </div>

        <button
          onClick={handleRunEvaluation}
          disabled={running}
          className="px-5 py-3 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl flex items-center space-x-2 shadow-lg transition-all self-start md:self-auto shrink-0"
        >
          <Play className={`w-4 h-4 ${running ? 'animate-spin' : ''}`} />
          <span>{running ? 'Running 14 Test Cases...' : 'Execute Full Evaluation Run'}</span>
        </button>
      </div>

      {/* Metrics Banner */}
      {report && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
            <div className="text-3xl font-black text-white">{report.totalTests}</div>
            <div className="text-xs text-slate-400 font-medium mt-1">Total Test Cases</div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
            <div className="text-3xl font-black text-emerald-400">{report.passedCount}</div>
            <div className="text-xs text-slate-400 font-medium mt-1">Tests Passed</div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
            <div className="text-3xl font-black text-rose-400">{report.failedCount}</div>
            <div className="text-xs text-slate-400 font-medium mt-1">Tests Failed</div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
            <div className="text-3xl font-black text-amber-400">{report.accuracyPercent}%</div>
            <div className="text-xs text-slate-400 font-medium mt-1">Pass Rate</div>
          </div>
        </div>
      )}

      {/* Test Cases Results List */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-white flex items-center space-x-2">
          <FileCheck2 className="w-4 h-4 text-amber-400" />
          <span>Benchmark Execution Results</span>
        </h2>

        {report && report.results.length > 0 ? (
          <div className="space-y-2.5">
            {report.results.map((t) => {
              const isExpanded = expandedId === t.testId;
              const isPassed = t.status === 'PASSED';

              return (
                <div
                  key={t.testId}
                  className={`rounded-xl border transition-all text-xs ${
                    isPassed
                      ? 'bg-slate-900 border-slate-800 hover:border-slate-700'
                      : 'bg-rose-950/40 border-rose-800'
                  }`}
                >
                  <div
                    onClick={() => setExpandedId(isExpanded ? null : t.testId)}
                    className="p-3.5 flex items-center justify-between cursor-pointer select-none"
                  >
                    <div className="flex items-center space-x-3">
                      {isPassed ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
                      )}
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-mono font-bold text-amber-300">{t.testId}</span>
                          <span className="font-semibold text-slate-200">{t.name}</span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">{t.criteria}</p>
                      </div>
                    </div>

                    <div className="flex items-center space-x-3">
                      <span className="text-[10px] text-slate-500 font-mono">
                        {t.durationMs}ms
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        isPassed ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-rose-950 text-rose-400 border border-rose-800'
                      }`}>
                        {t.status}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </div>

                  {/* Expanded Diagnostics Drawer */}
                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 border-t border-slate-800/80 bg-slate-950/70 rounded-b-xl space-y-2 text-[11px]">
                      <div>
                        <span className="text-slate-400 font-bold uppercase">Test Input:</span>
                        <div className="font-mono text-slate-200 mt-0.5">"{t.input}"</div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <div className="p-2 rounded bg-slate-900 border border-slate-800">
                          <span className="text-slate-400 font-bold uppercase text-[10px]">Expected:</span>
                          <div className="text-amber-300 font-mono mt-0.5">{t.expected}</div>
                        </div>
                        <div className="p-2 rounded bg-slate-900 border border-slate-800">
                          <span className="text-slate-400 font-bold uppercase text-[10px]">Actual Result:</span>
                          <div className="text-emerald-300 font-mono mt-0.5">{t.actual}</div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-slate-400">
            <FlaskConical className="w-8 h-8 text-amber-400 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-200">No Evaluation Executed Yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Click the "Execute Full Evaluation Run" button above to run the automated benchmark.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
