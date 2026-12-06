import React, { useMemo, useState } from 'react';
import { Layers, Play } from 'lucide-react';
import { chunkDocument } from '../rag/chunking';
import type { FinancialDocument, RankedChunk, RetrievalStrategy } from '../rag/types';

interface PipelineLabViewProps {
  documents: Array<FinancialDocument & { chunkCount?: number }>;
  selectedDocId: string;
  onSelectDocId: (id: string) => void;
}

const PRESET_QUERIES: Array<{ label: string; docId: string; query: string }> = [
  {
    label: 'TCS Operating Margin',
    docId: 'tcs-fy25',
    query: 'operating margin EBIT and utilization rate',
  },
  {
    label: 'INFY Topaz AI',
    docId: 'infy-fy25',
    query: 'Topaz generative AI certified employees and Cobalt cloud',
  },
  {
    label: 'HDFC GNPA & PCR',
    docId: 'hdfcbank-fy25',
    query: 'GNPA NNPA and Provision Coverage Ratio',
  },
  {
    label: 'Jio ARPU & 5G',
    docId: 'reliance-fy25',
    query: 'Jio Platforms ARPU and True5G subscriber base',
  },
];

export function PipelineLabView({
  documents,
  selectedDocId,
  onSelectDocId,
}: PipelineLabViewProps) {
  const activeDoc = useMemo(() => {
    if (selectedDocId === 'all') return documents[0];
    return documents.find((d) => d.id === selectedDocId) ?? documents[0];
  }, [documents, selectedDocId]);

  const [chunkSize, setChunkSize] = useState(420);
  const [chunkOverlap, setChunkOverlap] = useState(80);
  const [strategy, setStrategy] = useState<RetrievalStrategy>('hybrid');
  const [testQuery, setTestQuery] = useState('operating margin EBIT and utilization rate');
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rankedResults, setRankedResults] = useState<RankedChunk[]>([]);
  const [embeddingModelUsed, setEmbeddingModelUsed] = useState<string>('Ready');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  const liveChunks = useMemo(() => {
    if (!activeDoc) return [];
    return chunkDocument(activeDoc, { chunkSize, chunkOverlap });
  }, [activeDoc, chunkSize, chunkOverlap]);

  const avgTokens = useMemo(() => {
    if (liveChunks.length === 0) return 0;
    return Math.round(
      liveChunks.reduce((sum, c) => sum + c.estimatedTokens, 0) / liveChunks.length
    );
  }, [liveChunks]);

  const maxRankedBm25 = useMemo(
    () => Math.max(...rankedResults.map((r) => r.bm25Score ?? 0), 0.0001),
    [rankedResults]
  );

  const runRetrievalTest = async (
    e?: React.FormEvent,
    overrideDocId?: string,
    overrideQuery?: string
  ) => {
    if (e) e.preventDefault();
    const targetDocId = overrideDocId ?? activeDoc?.id;
    const queryStr = (overrideQuery ?? testQuery).trim();
    if (!targetDocId) return;
    if (!queryStr) {
      setError('Enter a search query to test retrieval ranking.');
      return;
    }

    if (overrideDocId !== undefined) onSelectDocId(overrideDocId);
    if (overrideQuery !== undefined) setTestQuery(overrideQuery);

    setIsSearching(true);
    setError(null);
    try {
      const res = await fetch('/api/pipeline/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId: targetDocId,
          chunkSize,
          chunkOverlap,
          strategy,
          query: queryStr,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to run retrieval inspection.');
      }
      setRankedResults(data.ranked || []);
      setEmbeddingModelUsed(data.embeddingModelUsed || strategy);
      setLatencyMs(data.latencyMs ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inspection error.');
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Configuration Controls */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Chunking &amp; Vector Search Inspector
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Tune chunk size and sliding-window overlap to see how sentence boundaries and retrieval scores respond in real time.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="lab-doc-select" className="text-xs font-medium text-slate-600">
              Document
            </label>
            <select
              id="lab-doc-select"
              value={activeDoc?.id ?? ''}
              onChange={(e) => {
                onSelectDocId(e.target.value);
                setRankedResults([]);
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-700 focus:outline-none"
            >
              {documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.ticker} — {doc.fiscalYear}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div>
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="chunk-size-slider" className="font-medium text-slate-700">
                Max Chunk Size (chars)
              </label>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {chunkSize} chars
              </span>
            </div>
            <input
              id="chunk-size-slider"
              type="range"
              min={180}
              max={900}
              step={30}
              value={chunkSize}
              onChange={(e) => {
                const next = Number(e.target.value);
                setChunkSize(next);
                if (chunkOverlap > Math.floor(next * 0.5)) {
                  setChunkOverlap(Math.floor(next * 0.3));
                }
              }}
              className="mt-2 w-full accent-emerald-800"
            />
            <div className="mt-1 flex justify-between text-[11px] text-slate-400">
              <span>180 (High Precision)</span>
              <span>900 (Broad Context)</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="chunk-overlap-slider" className="font-medium text-slate-700">
                Sliding Overlap (chars)
              </label>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {chunkOverlap} chars
              </span>
            </div>
            <input
              id="chunk-overlap-slider"
              type="range"
              min={0}
              max={240}
              step={20}
              value={chunkOverlap}
              onChange={(e) => setChunkOverlap(Number(e.target.value))}
              className="mt-2 w-full accent-emerald-800"
            />
            <div className="mt-1 flex justify-between text-[11px] text-slate-400">
              <span>0 (No Overlap)</span>
              <span>240 (Heavy Carry)</span>
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700">
              Retrieval Algorithm
            </span>
            <div className="mt-2 flex items-center gap-1 rounded-md bg-slate-100 p-1">
              {(['hybrid', 'vector', 'bm25'] as RetrievalStrategy[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setStrategy(mode)}
                  className={`flex-1 rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    strategy === mode
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode === 'hybrid' ? 'Hybrid RRF' : mode === 'vector' ? 'Vector' : 'BM25'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Summary Metrics Strip */}
        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-4">
          <div>
            <div className="text-xs text-slate-500">Generated Chunks</div>
            <div
              className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums"
              data-testid="lab-chunk-count"
            >
              {liveChunks.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Avg Tokens / Chunk</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              ~{avgTokens}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Source Pages</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {activeDoc?.pages.length ?? 0}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Last Query Latency</div>
            <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {latencyMs !== null ? `${latencyMs} ms` : '—'}
            </div>
          </div>
        </div>

        {/* Query Test Bar */}
        <form
          onSubmit={(e) => runRetrievalTest(e)}
          className="mt-4 flex flex-col gap-2.5 border-t border-slate-100 pt-4 sm:flex-row"
        >
          <label htmlFor="lab-query-input" className="sr-only">
            Test Retrieval Query
          </label>
          <input
            id="lab-query-input"
            type="text"
            value={testQuery}
            onChange={(e) => setTestQuery(e.target.value)}
            placeholder="Enter keywords or semantic query to test ranking..."
            className="flex-1 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSearching}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isSearching ? 'Scoring Chunks...' : 'Run Retrieval Test'}</span>
          </button>
        </form>

        {/* Quick Preset Queries */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Presets:</span>
          {PRESET_QUERIES.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={isSearching}
              onClick={() => runRetrievalTest(undefined, preset.docId, preset.query)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-700 hover:bg-white hover:text-emerald-900 disabled:opacity-50 whitespace-nowrap"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
          >
            {error}
          </p>
        )}
      </section>

      {/* Split Results: Left Ranked Matches, Right Full Chunk Boundary Inspector */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">Ranked Retrieval Output</h3>
            <span className="font-mono text-[11px] text-slate-500">{embeddingModelUsed}</span>
          </div>

          {rankedResults.length === 0 ? (
            <div className="py-8 text-center">
              <Layers className="mx-auto h-6 w-6 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-800">
                No retrieval test executed yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Click &quot;Run Retrieval Test&quot; above to inspect Vector Cosine, BM25, and Hybrid RRF scores side by side.
              </p>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {rankedResults.map((item) => {
                const finalPct = Math.max(0, Math.min(100, Math.round(item.score * 100)));
                const vecPct =
                  item.vectorScore !== undefined
                    ? Math.max(0, Math.min(100, Math.round(item.vectorScore * 100)))
                    : 0;
                const bm25Pct =
                  item.bm25Score !== undefined
                    ? Math.max(
                        0,
                        Math.min(100, Math.round((item.bm25Score / maxRankedBm25) * 100))
                      )
                    : 0;

                return (
                  <div
                    key={item.chunk.id}
                    className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        Rank #{item.rank} · p.{item.chunk.pageNumber}
                      </span>
                      <span className="font-mono text-xs font-semibold text-emerald-800 tabular-nums">
                        Score {item.score.toFixed(4)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-700">
                      {item.chunk.sectionTitle}
                    </div>

                    {/* Score Decomposition Bars */}
                    <div className="mt-2.5 space-y-1.5">
                      <div>
                        <div className="flex justify-between font-mono text-[10px] text-slate-500 tabular-nums">
                          <span>Final Rank Score</span>
                          <span>{item.score.toFixed(4)}</span>
                        </div>
                        <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-emerald-800"
                            style={{ width: `${finalPct}%` }}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {item.vectorScore !== undefined && (
                          <div>
                            <div className="flex justify-between font-mono text-[10px] text-slate-500 tabular-nums">
                              <span>Vector</span>
                              <span>{item.vectorScore.toFixed(4)}</span>
                            </div>
                            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full rounded-full bg-emerald-600"
                                style={{ width: `${vecPct}%` }}
                              />
                            </div>
                          </div>
                        )}
                        {item.bm25Score !== undefined && (
                          <div>
                            <div className="flex justify-between font-mono text-[10px] text-slate-500 tabular-nums">
                              <span>BM25</span>
                              <span>{item.bm25Score.toFixed(2)}</span>
                            </div>
                            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full rounded-full bg-slate-600"
                                style={{ width: `${bm25Pct}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-slate-600">
                      {item.chunk.text}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Document Chunks &amp; Overlap Boundaries ({liveChunks.length})
            </h3>
            <span className="text-xs text-slate-500">
              Highlighted prefix shows text carried from prior chunk
            </span>
          </div>

          <div className="mt-3 max-h-[560px] space-y-3 overflow-y-auto pr-1">
            {liveChunks.map((chunk) => {
              const overlap = chunk.overlapPreview;
              const remainder =
                overlap && chunk.text.startsWith(overlap)
                  ? chunk.text.slice(overlap.length)
                  : chunk.text;

              return (
                <div
                  key={chunk.id}
                  className="rounded-md border border-slate-200 bg-white p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="font-medium text-slate-900">
                      Chunk #{chunk.chunkIndex + 1} · {chunk.sectionTitle}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      p.{chunk.pageNumber} · {chunk.charCount} chars · ~{chunk.estimatedTokens} tok
                    </div>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-700">
                    {overlap && chunk.text.startsWith(overlap) ? (
                      <>
                        <mark
                          className="rounded bg-amber-100 px-1 py-0.5 text-amber-950"
                          title="Overlap carried from previous chunk"
                        >
                          {overlap}
                        </mark>
                        <span>{remainder}</span>
                      </>
                    ) : (
                      chunk.text
                    )}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
