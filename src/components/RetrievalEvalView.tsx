import React, { useState } from 'react';
import { BarChart3, ChevronDown, ChevronRight, GitCompare, Plus } from 'lucide-react';
import { GOLDEN_EVAL_CASES } from '../data/annualReports';
import type {
  EvalCompareResponse,
  EvalSummary,
  EvalTestCase,
  FinancialDocument,
  RetrievalStrategy,
} from '../rag/types';

interface RetrievalEvalViewProps {
  documents: Array<FinancialDocument & { chunkCount?: number }>;
}

const STRATEGY_LABEL: Record<RetrievalStrategy, string> = {
  vector: 'Vector Cosine',
  bm25: 'BM25 Lexical',
  hybrid: 'Hybrid RRF',
};

export function RetrievalEvalView({ documents }: RetrievalEvalViewProps) {
  const [strategy, setStrategy] = useState<RetrievalStrategy>('hybrid');
  const [topK, setTopK] = useState(3);
  const [customCases, setCustomCases] = useState<EvalTestCase[]>([]);
  const [summary, setSummary] = useState<EvalSummary | null>(null);
  const [comparisons, setComparisons] = useState<EvalSummary[] | null>(null);
  const [skippedNote, setSkippedNote] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [isComparing, setIsComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newDocId, setNewDocId] = useState(documents[0]?.id ?? 'tcs-fy25');
  const [newQuery, setNewQuery] = useState('');
  const [newExpectedSection, setNewExpectedSection] = useState(
    documents[0]?.pages[0]?.sectionTitle ?? ''
  );

  const activeSelectedDoc = documents.find((d) => d.id === newDocId) ?? documents[0];

  const runEval = async () => {
    setIsRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/eval/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategy,
          topK,
          customCases,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Evaluation run failed.');
      }
      setSummary(data as EvalSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setIsRunning(false);
    }
  };

  const runCompareAll = async () => {
    setIsComparing(true);
    setError(null);
    try {
      const res = await fetch('/api/eval/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topK,
          customCases,
        }),
      });
      const data = (await res.json()) as EvalCompareResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Strategy comparison failed.');
      }
      setComparisons(data.comparisons);
      setSkippedNote(
        data.skipped && data.skipped.length > 0
          ? `Skipped ${data.skipped.map((s) => s.strategy).join(' and ')}: ${data.skipped[0].reason}`
          : null
      );
      const activeMatch =
        data.comparisons.find((c) => c.strategy === strategy) ??
        data.comparisons[data.comparisons.length - 1];
      if (activeMatch) {
        setSummary(activeMatch);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Strategy comparison failed.');
    } finally {
      setIsComparing(false);
    }
  };

  const handleAddCase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuery.trim() || !newExpectedSection.trim()) {
      setError('Enter both a query and expected section title.');
      return;
    }
    const doc = documents.find((d) => d.id === newDocId) ?? documents[0];
    const nextCase: EvalTestCase = {
      id: `custom-${Date.now()}`,
      documentId: doc.id,
      ticker: doc.ticker,
      query: newQuery.trim(),
      expectedSectionTitle: newExpectedSection.trim(),
      expectedKeywords: [],
      difficulty: 'Direct Fact',
    };
    setCustomCases((prev) => [...prev, nextCase]);
    setNewQuery('');
    setShowAddForm(false);
    setError(null);
  };

  const totalCasesCount = GOLDEN_EVAL_CASES.length + customCases.length;
  const busy = isRunning || isComparing;

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Retrieval Quality Evaluation Suite ({totalCasesCount} Golden Queries)
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Benchmark Hit Rate@1, Hit Rate@K, Mean Reciprocal Rank (MRR), and Precision@K across Cosine, BM25, and Hybrid RRF.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1">
              {(['hybrid', 'vector', 'bm25'] as RetrievalStrategy[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setStrategy(mode);
                    if (comparisons) {
                      const found = comparisons.find((c) => c.strategy === mode);
                      if (found) setSummary(found);
                    }
                  }}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    strategy === mode
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode === 'hybrid' ? 'Hybrid RRF' : mode === 'vector' ? 'Vector' : 'BM25'}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <label htmlFor="eval-topk">K:</label>
              <select
                id="eval-topk"
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 tabular-nums"
              >
                <option value={1}>1</option>
                <option value={3}>3</option>
                <option value={5}>5</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowAddForm((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Test Case</span>
            </button>

            <button
              type="button"
              onClick={runCompareAll}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-700 bg-white px-3.5 py-2 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-50 disabled:opacity-50 whitespace-nowrap"
            >
              <GitCompare className="h-3.5 w-3.5" />
              <span>{isComparing ? 'Comparing Strategies...' : 'Compare All 3 Strategies'}</span>
            </button>

            <button
              type="button"
              onClick={runEval}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-md bg-emerald-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>{isRunning ? 'Running Benchmark...' : 'Run Evaluation'}</span>
            </button>
          </div>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddCase}
            className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-12"
          >
            <div className="sm:col-span-3">
              <label htmlFor="new-case-doc" className="block text-xs font-medium text-slate-700">
                Report
              </label>
              <select
                id="new-case-doc"
                value={newDocId}
                onChange={(e) => {
                  const id = e.target.value;
                  setNewDocId(id);
                  const found = documents.find((d) => d.id === id);
                  if (found && found.pages[0]) {
                    setNewExpectedSection(found.pages[0].sectionTitle);
                  }
                }}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.ticker}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-4">
              <label
                htmlFor="new-case-section"
                className="block text-xs font-medium text-slate-700"
              >
                Expected Ground-Truth Section
              </label>
              <select
                id="new-case-section"
                value={newExpectedSection}
                onChange={(e) => setNewExpectedSection(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                {activeSelectedDoc?.pages.map((p) => (
                  <option key={p.sectionTitle} value={p.sectionTitle}>
                    {p.sectionTitle}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="new-case-query" className="block text-xs font-medium text-slate-700">
                Test Query
              </label>
              <input
                id="new-case-query"
                type="text"
                value={newQuery}
                onChange={(e) => setNewQuery(e.target.value)}
                placeholder="e.g. What is Reliance Jamnagar throughput?"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div className="flex items-end sm:col-span-1">
              <button
                type="submit"
                className="w-full rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                Save
              </button>
            </div>
          </form>
        )}

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
          >
            {error}
          </p>
        )}
      </section>

      {/* Side-by-Side 3-Strategy Benchmark Comparison Panel */}
      {comparisons && (
        <section
          className="rounded-lg border border-slate-200 bg-white p-5"
          data-testid="eval-strategy-comparison"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Retriever Ablation Benchmark (Vector vs BM25 vs Hybrid RRF)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Click any strategy row to inspect its per-query hits and misses in the table below.
              </p>
              {skippedNote && (
                <p className="mt-1 text-xs text-amber-700" data-testid="eval-skipped-note">
                  {skippedNote}
                </p>
              )}
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {comparisons[0]?.totalCases ?? totalCasesCount} Queries · Top-{topK}
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            {comparisons.map((row) => {
              const isSelected = summary?.strategy === row.strategy;
              const hit1Pct = Math.round(row.hitRateAt1 * 100);
              const hitKPct = Math.round(row.hitRateAt3 * 100);
              return (
                <button
                  key={row.strategy}
                  type="button"
                  onClick={() => {
                    setStrategy(row.strategy);
                    setSummary(row);
                  }}
                  className={`grid w-full grid-cols-1 items-center gap-3 rounded-md border p-3.5 text-left transition-colors sm:grid-cols-12 ${
                    isSelected
                      ? 'border-emerald-700 bg-emerald-50/40'
                      : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                  }`}
                >
                  <div className="sm:col-span-3">
                    <div className="text-xs font-semibold text-slate-900">
                      {STRATEGY_LABEL[row.strategy]}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      Avg {row.avgLatencyMs} ms/query
                    </div>
                  </div>

                  <div className="sm:col-span-3">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500">Hit Rate@1</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {hit1Pct}%
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-emerald-800"
                        style={{ width: `${hit1Pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-3">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500">Hit Rate@{row.topK}</span>
                      <span className="font-mono font-semibold text-emerald-800 tabular-nums">
                        {hitKPct}%
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${hitKPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 font-mono text-xs tabular-nums sm:col-span-3 sm:justify-end">
                    <div>
                      <span className="text-slate-500">MRR </span>
                      <span className="font-semibold text-slate-900">{row.mrr.toFixed(3)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">P@{row.topK} </span>
                      <span className="font-semibold text-slate-900">
                        {row.meanPrecisionAt3.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Benchmark KPI Strip */}
      {summary && (
        <section
          className="grid grid-cols-2 gap-4 sm:grid-cols-5"
          data-testid="eval-summary-metrics"
        >
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Hit Rate@1</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {Math.round(summary.hitRateAt1 * 100)}%
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Hit Rate@{summary.topK}</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-emerald-800 tabular-nums">
              {Math.round(summary.hitRateAt3 * 100)}%
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Mean Reciprocal Rank</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {summary.mrr.toFixed(3)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Precision@{summary.topK}</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {summary.meanPrecisionAt3.toFixed(2)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Avg Latency</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {summary.avgLatencyMs} ms
            </div>
          </div>
        </section>
      )}

      {/* Results Table (Pending Preview or Populated Benchmark) */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {busy ? (
          <div className="p-8 text-center text-xs text-slate-600" aria-busy="true">
            {isComparing
              ? `Benchmarking Vector Cosine, BM25 Lexical, and Hybrid RRF across ${totalCasesCount} golden queries...`
              : `Running ${totalCasesCount} golden evaluation queries using ${strategy.toUpperCase()} retrieval...`}
          </div>
        ) : !summary ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-medium">Ticker</th>
                  <th className="px-4 py-3 font-medium">Query</th>
                  <th className="px-4 py-3 font-medium">Expected Section</th>
                  <th className="px-4 py-3 font-medium">Difficulty</th>
                  <th className="px-4 py-3 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...GOLDEN_EVAL_CASES, ...customCases].map((tc) => (
                  <tr key={tc.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {tc.ticker}
                    </td>
                    <td className="max-w-sm px-4 py-3 text-slate-800">{tc.query}</td>
                    <td className="px-4 py-3 text-slate-600">{tc.expectedSectionTitle}</td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{tc.difficulty}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-400 whitespace-nowrap">
                      Pending Run
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-medium">Ticker</th>
                  <th className="px-4 py-3 font-medium">Query</th>
                  <th className="px-4 py-3 font-medium">Expected Section</th>
                  <th className="px-4 py-3 font-medium">Rank #1 Retrieved</th>
                  <th className="px-4 py-3 text-right font-medium">MRR</th>
                  <th className="px-4 py-3 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.results.map((row) => {
                  const isExpanded = expandedRowId === row.testCase.id;
                  return (
                    <React.Fragment key={row.testCase.id}>
                      <tr className="transition-colors hover:bg-slate-50">
                        <td className="px-4 py-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedRowId(isExpanded ? null : row.testCase.id)
                            }
                            aria-expanded={isExpanded}
                            aria-label={`Inspect retrieval details for ${row.testCase.query}`}
                            className="inline-flex items-center gap-1.5 text-left hover:text-emerald-800"
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                            )}
                            <span>{row.testCase.ticker}</span>
                          </button>
                        </td>
                        <td className="max-w-xs px-4 py-3 text-slate-800">
                          {row.testCase.query}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.testCase.expectedSectionTitle}
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {row.topRetrievedSection}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-900 tabular-nums">
                          {row.reciprocalRank.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium whitespace-nowrap">
                          {row.hitAt3 ? (
                            <span className="text-emerald-700">
                              {row.hitAt1 ? 'Hit @1' : `Hit @${summary.topK}`}
                            </span>
                          ) : (
                            <span className="text-rose-700">Miss</span>
                          )}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={6} className="px-6 py-3">
                            <div className="text-[11px] font-medium text-slate-500">
                              Top-{summary.topK} Retrieved Sections ({row.latencyMs} ms)
                            </div>
                            <div className="mt-1.5 space-y-1">
                              {row.retrievedSections.map((sec, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between text-xs text-slate-700"
                                >
                                  <span>
                                    #{idx + 1} · {sec.sectionTitle} (p.{sec.pageNumber})
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-600">
                                    Score {sec.score.toFixed(4)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
