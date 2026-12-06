import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  FileText,
  RotateCcw,
  Search,
  TrendingUp,
} from 'lucide-react';
import type {
  ConversationMessage,
  ConversationTurn,
  FinancialDocument,
  QAResponse,
  QuoteSnapshot,
  RetrievalStrategy,
} from '../rag/types';

interface QAAgentViewProps {
  documents: Array<FinancialDocument & { chunkCount?: number }>;
  selectedDocId: string;
  onSelectDocId: (id: string) => void;
}

const STARTER_QUERIES: Array<{ label: string; docId: string; question: string }> = [
  {
    label: 'TCS P/E & Operating Margin',
    docId: 'tcs-fy25',
    question:
      'What was TCS operating margin and diluted EPS in FY25, and what is its current P/E ratio using live share price?',
  },
  {
    label: 'Infosys FCF & Topaz AI',
    docId: 'infy-fy25',
    question:
      'Summarize Infosys FY25 revenue, operating margin, Free Cash Flow conversion, and Topaz AI employee certifications.',
  },
  {
    label: 'Reliance Jio EBITDA & ARPU',
    docId: 'reliance-fy25',
    question:
      'What was Jio Platforms revenue, EBITDA, and ARPU in FY25, and verify Jio EBITDA margin with the ratio tool.',
  },
  {
    label: 'HDFC Bank Asset Quality & LDR',
    docId: 'hdfcbank-fy25',
    question:
      'Summarize HDFC Bank FY25 GNPA, NNPA, Provision Coverage Ratio, and how its Credit-to-Deposit LDR ratio changed.',
  },
  {
    label: 'Cross-Company ROE & Leverage',
    docId: 'all',
    question:
      'Compare Return on Equity and Debt-to-Equity across TCS, Infosys, Reliance Industries, and HDFC Bank in FY25.',
  },
];

const FOLLOWUP_PROMPTS = [
  'What is its P/E ratio using live share price?',
  'Verify its net profit margin or YoY growth with the ratio tool.',
  'What does the filing disclose about capital allocation or cash flow?',
];

export function QAAgentView({ documents, selectedDocId, onSelectDocId }: QAAgentViewProps) {
  const [question, setQuestion] = useState('');
  const [strategy, setStrategy] = useState<RetrievalStrategy>('hybrid');
  const [topK, setTopK] = useState(4);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [selectedTurnId, setSelectedTurnId] = useState<string | null>(null);
  const [activeChunkId, setActiveChunkId] = useState<string | null>(null);
  const [showPipelineBreakdown, setShowPipelineBreakdown] = useState(false);
  const [quote, setQuote] = useState<QuoteSnapshot | null>(null);

  const selectedDoc = useMemo(
    () => (selectedDocId === 'all' ? null : documents.find((d) => d.id === selectedDocId) ?? null),
    [documents, selectedDocId]
  );

  const corpusTotals = useMemo(() => {
    const totalPages = documents.reduce((sum, d) => sum + d.pages.length, 0);
    const totalChunks = documents.reduce(
      (sum, d) => sum + (d.chunkCount ?? d.pages.length),
      0
    );
    return { totalPages, totalChunks };
  }, [documents]);

  useEffect(() => {
    if (!selectedDoc) {
      setQuote(null);
      return;
    }
    let active = true;
    fetch(`/api/quotes/${encodeURIComponent(selectedDoc.ticker)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.quote) {
          setQuote(data.quote as QuoteSnapshot);
        }
      })
      .catch(() => {
        if (active) setQuote(null);
      });
    return () => {
      active = false;
    };
  }, [selectedDoc]);

  const activeTurn = useMemo(
    () => turns.find((t) => t.id === selectedTurnId) ?? turns[turns.length - 1] ?? null,
    [turns, selectedTurnId]
  );

  const runQuery = async (overrideQuestion?: string, overrideDocId?: string) => {
    const q = (overrideQuestion ?? question).trim();
    const docTarget = overrideDocId ?? selectedDocId;
    if (!q) {
      setError('Enter a question about an Indian company annual report.');
      return;
    }
    if (overrideDocId !== undefined && overrideDocId !== selectedDocId) {
      onSelectDocId(overrideDocId);
    }

    setIsLoading(true);
    setError(null);
    setActiveChunkId(null);

    const historyMessages: ConversationMessage[] = turns
      .slice(-2)
      .flatMap((t) => [
        { role: 'user' as const, text: t.question },
        { role: 'model' as const, text: t.response.answer },
      ]);

    try {
      const res = await fetch('/api/qa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          documentId: docTarget,
          strategy,
          topK,
          conversationHistory: historyMessages,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate grounded response.');
      }
      const nextTurn: ConversationTurn = {
        id: `turn-${Date.now()}`,
        question: q,
        documentId: docTarget,
        response: data as QAResponse,
      };
      setTurns((prev) => [...prev, nextTurn]);
      setSelectedTurnId(nextTurn.id);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Query failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runQuery();
  };

  const handleClearSession = () => {
    setTurns([]);
    setSelectedTurnId(null);
    setActiveChunkId(null);
    setError(null);
  };

  const handleCitationClick = (turnId: string, chunkId: string) => {
    setSelectedTurnId(turnId);
    setActiveChunkId(chunkId);
    requestAnimationFrame(() => {
      const el = document.getElementById(`trace-chunk-${chunkId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  };

  const renderInlineMarkdownAndCitations = (
    text: string,
    citations: QAResponse['citations'],
    turnId: string
  ) => {
    const tokens = text.split(/(\[C\d+\]|\*\*[^*]+\*\*)/g);
    return tokens.map((token, idx) => {
      const citMatch = token.match(/^\[C(\d+)\]$/);
      if (citMatch) {
        const citNum = Number(citMatch[1]);
        const target = citations.find((c) => c.citationIndex === citNum);
        if (target) {
          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleCitationClick(turnId, target.chunkId)}
              title={`Page ${target.pageNumber} · ${target.sectionTitle}`}
              className="mx-0.5 inline-flex items-center rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
            >
              C{citNum} · p.{target.pageNumber}
            </button>
          );
        }
      }
      const boldMatch = token.match(/^\*\*([^*]+)\*\*$/);
      if (boldMatch) {
        return (
          <strong key={idx} className="font-semibold text-slate-900">
            {boldMatch[1]}
          </strong>
        );
      }
      return <span key={idx}>{token}</span>;
    });
  };

  const renderAnswerWithCitations = (
    text: string,
    citations: QAResponse['citations'],
    turnId: string
  ) => {
    const lines = text.split('\n');
    return (
      <div className="space-y-2.5 text-[15px] leading-relaxed text-slate-800">
        {lines.map((line, lineIdx) => {
          const trimmed = line.trim();
          if (!trimmed) return null;
          if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
            return (
              <div key={lineIdx} className="flex items-start gap-2.5 pl-1">
                <span
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-700"
                  aria-hidden="true"
                />
                <div className="flex-1">
                  {renderInlineMarkdownAndCitations(trimmed.slice(2), citations, turnId)}
                </div>
              </div>
            );
          }
          return (
            <p key={lineIdx}>
              {renderInlineMarkdownAndCitations(trimmed, citations, turnId)}
            </p>
          );
        })}
      </div>
    );
  };

  const maxTraceBm25 = useMemo(() => {
    if (!activeTurn) return 1;
    return Math.max(
      ...activeTurn.response.retrievedChunks.map((rc) => rc.bm25Score ?? 0),
      0.0001
    );
  }, [activeTurn]);

  return (
    <div className="space-y-5">
      {/* Query Composer */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label htmlFor="qa-doc-select" className="sr-only">
                  Target Annual Report
                </label>
                <select
                  id="qa-doc-select"
                  value={selectedDocId}
                  onChange={(e) => onSelectDocId(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-emerald-700 focus:outline-none"
                >
                  <option value="all">All Indexed Reports ({documents.length})</option>
                  {documents.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.ticker} — {doc.fiscalYear}
                    </option>
                  ))}
                </select>
              </div>

              <div
                className="flex items-center gap-1 rounded-md bg-slate-100 p-1"
                role="group"
                aria-label="Retrieval Strategy"
              >
                {(['hybrid', 'vector', 'bm25'] as RetrievalStrategy[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setStrategy(mode)}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      strategy === mode
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode === 'hybrid'
                      ? 'Hybrid RRF'
                      : mode === 'vector'
                        ? 'Vector Cosine'
                        : 'BM25 Lexical'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <label htmlFor="qa-topk" className="whitespace-nowrap">
                  Top-K Chunks
                </label>
                <select
                  id="qa-topk"
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-800 tabular-nums focus:border-emerald-700 focus:outline-none"
                >
                  <option value={3}>3</option>
                  <option value={4}>4</option>
                  <option value={6}>6</option>
                </select>
              </div>

              {turns.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearSession}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Clear Session</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <label htmlFor="qa-question-input" className="sr-only">
              Financial Question
            </label>
            <input
              id="qa-question-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                turns.length > 0
                  ? 'Ask a follow-up question (e.g. "What is its P/E ratio using live share price?")...'
                  : 'Ask about FY25 margins, debt, ARPU, GNPA, or live valuation ratios (e.g. P/E)...'
              }
              className="flex-1 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-800 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Search className="h-4 w-4" />
              <span>{isLoading ? 'Running Pipeline...' : 'Ask FinRAG'}</span>
            </button>
          </div>
        </form>

        {/* Starter Question Prompts */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <span className="text-xs font-medium text-slate-500">
            {turns.length > 0 ? 'Quick queries:' : 'Try a query:'}
          </span>
          {STARTER_QUERIES.map((sq) => (
            <button
              key={sq.label}
              type="button"
              onClick={() => runQuery(sq.question, sq.docId)}
              disabled={isLoading}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-700 hover:bg-white hover:text-emerald-900 disabled:opacity-50 whitespace-nowrap"
            >
              {sq.label}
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

      {/* Company Filing KPI Strip */}
      <section
        aria-label="Filing & Market Context"
        data-testid="company-kpi-strip"
        className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-4"
      >
        {selectedDoc ? (
          <>
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                {selectedDoc.keyMetrics ? `${selectedDoc.ticker} FY25 Revenue` : 'Selected Filing'}
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {selectedDoc.keyMetrics?.revenue ?? selectedDoc.companyName}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                {selectedDoc.keyMetrics?.operatingMetricLabel ?? 'Indexed Pages'}
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {selectedDoc.keyMetrics?.operatingMetricValue ?? `${selectedDoc.pages.length} pages`}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                {selectedDoc.keyMetrics ? 'Diluted EPS · ROE' : 'Fiscal Period'}
              </div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {selectedDoc.keyMetrics
                  ? `${selectedDoc.keyMetrics.eps} · ${selectedDoc.keyMetrics.roe}`
                  : selectedDoc.fiscalYear}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                NSE Quote ({quote?.source === 'twelvedata_live' ? 'Live' : 'Reference'})
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5 font-mono text-sm font-semibold tabular-nums">
                <span className="text-slate-900">
                  {quote ? `₹${quote.price.toLocaleString('en-IN')}` : '—'}
                </span>
                {quote && (
                  <span
                    className={`text-xs ${
                      quote.changePercent >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {quote.changePercent >= 0 ? '+' : ''}
                    {quote.changePercent.toFixed(2)}%
                  </span>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Indexed Filings</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {documents.length} Companies
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Corpus Coverage</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {corpusTotals.totalPages} Pages · {corpusTotals.totalChunks} Chunks
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Embedding Model</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-slate-900">
                gemini-embedding-2
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-slate-500">Agent Function Tools</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-emerald-800">
                Stock Quote · Ratio Engine
              </div>
            </div>
          </>
        )}
      </section>

      {/* Empty / Onboarding Pipeline Diagram before first query */}
      {turns.length === 0 && !isLoading && (
        <section className="rounded-lg border border-slate-200 bg-white p-6">
          <h2 className="text-base font-semibold text-slate-900">
            End-to-End Agent Pipeline Overview
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Run any financial question above to watch every stage of FinRAG execute live with semantic + BM25 hybrid embeddings, deterministic ratio tool calls, and verifiable page citations.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-4">
            {[
              {
                step: '01. Retrieve',
                title: 'Vector + BM25 RRF',
                desc: 'Embeds query with gemini-embedding-2 and fuses dense cosine similarity with Okapi BM25 lexical matching.',
              },
              {
                step: '02. Market Data',
                title: 'Live Price Tool',
                desc: 'Calls get_live_stock_price for NSE tickers when live valuation metrics like P/E or market cap are requested.',
              },
              {
                step: '03. Precision',
                title: 'Ratio Calculator Tool',
                desc: 'Offloads P/E, ROE, Operating Margin, and YoY growth arithmetic to deterministic server-side formulas.',
              },
              {
                step: '04. Grounding',
                title: 'Page-Cited Synthesis',
                desc: 'Enforces [C1 · p.XX] inline citations tied directly to retrieved annual report excerpts.',
              },
            ].map((stage) => (
              <div
                key={stage.step}
                className="rounded-md border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="font-mono text-xs font-medium text-emerald-800">{stage.step}</div>
                <div className="mt-1 text-sm font-semibold text-slate-900">{stage.title}</div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{stage.desc}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Split Results: Left Multi-Turn Conversation Thread, Right Active Execution Trace */}
      {(turns.length > 0 || isLoading) && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left Column: Multi-Turn Q&A Session */}
          <div className="space-y-4 lg:col-span-7">
            {turns.map((turn, idx) => {
              const isSelected = activeTurn?.id === turn.id;
              return (
                <article
                  key={turn.id}
                  onClick={() => setSelectedTurnId(turn.id)}
                  className={`cursor-pointer rounded-lg border bg-white p-6 transition-colors ${
                    isSelected
                      ? 'border-emerald-700'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-[11px] font-medium text-emerald-800">
                        Turn {idx + 1} · {turn.documentId === 'all' ? 'ALL FILINGS' : turn.documentId.toUpperCase()}
                      </div>
                      <h2 className="mt-0.5 text-sm font-semibold text-slate-900 sm:text-base">
                        {turn.question}
                      </h2>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-xs text-slate-500 tabular-nums shrink-0">
                      <span>{turn.response.trace.strategy.toUpperCase()}</span>
                      <span aria-hidden="true">·</span>
                      <span>{turn.response.trace.totalMs} ms</span>
                    </div>
                  </div>

                  <div className="mt-4">
                    {renderAnswerWithCitations(
                      turn.response.answer,
                      turn.response.citations,
                      turn.id
                    )}
                  </div>

                  {/* Execution Latency Breakdown Strip */}
                  <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
                    <div>
                      <div className="text-[11px] text-slate-500">Chunks Scanned</div>
                      <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {turn.response.trace.totalChunksSearched}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Retrieval</div>
                      <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {turn.response.trace.retrievalMs} ms
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">
                        Tool Calls ({turn.response.toolCalls.length})
                      </div>
                      <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {turn.response.trace.toolCallMs} ms
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Synthesis</div>
                      <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {turn.response.trace.generationMs} ms
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}

            {isLoading && (
              <div
                className="space-y-3 rounded-lg border border-slate-200 bg-white p-6"
                aria-busy="true"
              >
                <div className="h-4 w-48 animate-pulse rounded bg-slate-200" />
                <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
                <div className="h-4 w-11/12 animate-pulse rounded bg-slate-100" />
                <div className="h-4 w-4/5 animate-pulse rounded bg-slate-100" />
              </div>
            )}

            {/* Follow-Up Prompt Suggestions after an answer */}
            {turns.length > 0 && !isLoading && (
              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <div className="text-xs font-medium text-slate-500">
                  Suggested follow-up (preserves conversation context):
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {FOLLOWUP_PROMPTS.map((fp) => (
                    <button
                      key={fp}
                      type="button"
                      onClick={() => runQuery(fp)}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-700 hover:bg-white hover:text-emerald-900"
                    >
                      {fp}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Collapsible Pipeline Execution Breakdown */}
            {activeTurn && (
              <div className="rounded-lg border border-slate-200 bg-white">
                <button
                  type="button"
                  aria-expanded={showPipelineBreakdown}
                  onClick={() => setShowPipelineBreakdown((prev) => !prev)}
                  className="flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50"
                >
                  <span>Pipeline Execution Breakdown</span>
                  {showPipelineBreakdown ? (
                    <ChevronUp className="h-4 w-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-500" />
                  )}
                </button>
                {showPipelineBreakdown && (
                  <div className="space-y-2.5 border-t border-slate-200 px-5 py-4 text-xs leading-relaxed text-slate-700">
                    <p>
                      <strong className="font-semibold text-slate-900">1. Retrieval:</strong> The
                      active turn scanned{' '}
                      <span className="font-mono">
                        {activeTurn.response.trace.totalChunksSearched}
                      </span>{' '}
                      chunks using{' '}
                      <span className="font-mono">{activeTurn.response.trace.embeddingModel}</span>{' '}
                      and selected the top{' '}
                      <span className="font-mono">
                        {activeTurn.response.retrievedChunks.length}
                      </span>{' '}
                      sections via{' '}
                      <span className="font-mono">{activeTurn.response.trace.strategy}</span>{' '}
                      ranking.
                    </p>
                    <p>
                      <strong className="font-semibold text-slate-900">2. Tool Delegation:</strong>{' '}
                      {activeTurn.response.toolCalls.length > 0
                        ? `Instead of guessing market prices or performing mental arithmetic, the agent invoked ${activeTurn.response.toolCalls
                            .map((t) => t.name)
                            .join(' and ')} deterministically.`
                        : 'The answer was fully verifiable from the retrieved annual report chunks without needing live market price or ratio tools.'}
                    </p>
                    <p>
                      <strong className="font-semibold text-slate-900">
                        3. Citation Provenance:
                      </strong>{' '}
                      Every figure maps to a clickable{' '}
                      <span className="font-mono">[C# · p.XX]</span> chunk reference linked to the
                      exact source excerpt on the right.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Live Execution Trace for Active Turn */}
          {activeTurn && (
            <div className="space-y-4 lg:col-span-5">
              {/* Tool Calls Panel */}
              {activeTurn.response.toolCalls.length > 0 && (
                <section className="rounded-lg border border-slate-200 bg-white p-5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Agent Tool Executions ({activeTurn.response.toolCalls.length})
                  </h3>
                  <div className="mt-3 space-y-3">
                    {activeTurn.response.toolCalls.map((tc, i) => (
                      <div
                        key={`${tc.id}-${i}`}
                        className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900">
                            {tc.name === 'get_live_stock_price' ? (
                              <TrendingUp className="h-3.5 w-3.5 text-emerald-700" />
                            ) : (
                              <Calculator className="h-3.5 w-3.5 text-emerald-700" />
                            )}
                            {tc.name}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {tc.durationMs} ms
                          </span>
                        </div>
                        <div className="mt-2 break-all font-mono text-[11px] text-slate-600">
                          Args: {JSON.stringify(tc.args)}
                        </div>
                        <div className="mt-1.5 rounded border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-800">
                          {tc.name === 'calculate_financial_ratio' && 'formatted' in tc.result ? (
                            <div>
                              <span className="font-semibold text-emerald-800">
                                Result: {String(tc.result.formatted)}
                              </span>{' '}
                              <span className="text-slate-500">({String(tc.result.formula)})</span>
                            </div>
                          ) : tc.name === 'get_live_stock_price' && 'price' in tc.result ? (
                            <div>
                              <span className="font-semibold text-emerald-800">
                                ₹{String(tc.result.price)}
                              </span>{' '}
                              <span>
                                ({String(tc.result.symbol)} · {String(tc.result.source)})
                              </span>
                            </div>
                          ) : (
                            JSON.stringify(tc.result)
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Retrieved Source Chunks with Score Decomposition Bars */}
              <section className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Retrieved Context Chunks ({activeTurn.response.retrievedChunks.length})
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500">
                    {activeTurn.response.trace.embeddingModel}
                  </span>
                </div>

                <div className="mt-3 space-y-3">
                  {activeTurn.response.retrievedChunks.map((rc, idx) => {
                    const isHighlighted = activeChunkId === rc.chunk.id;
                    const vecPct =
                      rc.vectorScore !== undefined
                        ? Math.max(0, Math.min(100, Math.round(rc.vectorScore * 100)))
                        : 0;
                    const bm25Pct =
                      rc.bm25Score !== undefined
                        ? Math.max(
                            0,
                            Math.min(100, Math.round((rc.bm25Score / maxTraceBm25) * 100))
                          )
                        : 0;

                    return (
                      <div
                        key={rc.chunk.id}
                        id={`trace-chunk-${rc.chunk.id}`}
                        className={`rounded-md border p-3.5 transition-colors ${
                          isHighlighted
                            ? 'border-emerald-700 bg-emerald-50/50'
                            : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                            <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                            <span>
                              [C{idx + 1}] {rc.chunk.ticker} · p.{rc.chunk.pageNumber}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] font-medium text-emerald-800 tabular-nums">
                            Score {rc.score.toFixed(3)}
                          </span>
                        </div>

                        <div className="mt-1 text-[11px] font-medium text-slate-600">
                          {rc.chunk.sectionTitle}
                        </div>

                        {/* Visual Score Decomposition Bars */}
                        <div className="mt-2 grid grid-cols-2 gap-2.5">
                          {rc.vectorScore !== undefined && (
                            <div>
                              <div className="flex justify-between font-mono text-[10px] text-slate-500 tabular-nums">
                                <span>Vector</span>
                                <span>{rc.vectorScore.toFixed(3)}</span>
                              </div>
                              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                                <div
                                  className="h-full rounded-full bg-emerald-700"
                                  style={{ width: `${vecPct}%` }}
                                />
                              </div>
                            </div>
                          )}
                          {rc.bm25Score !== undefined && (
                            <div>
                              <div className="flex justify-between font-mono text-[10px] text-slate-500 tabular-nums">
                                <span>BM25</span>
                                <span>{rc.bm25Score.toFixed(2)}</span>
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

                        <p className="mt-2.5 text-xs leading-relaxed text-slate-700">
                          {rc.chunk.text}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
