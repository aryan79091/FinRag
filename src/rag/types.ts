export type RetrievalStrategy = 'vector' | 'bm25' | 'hybrid';

export interface DocumentPage {
  pageNumber: number;
  sectionTitle: string;
  content: string;
}

export interface DocumentKeyMetrics {
  revenue: string;
  operatingMetricLabel: string;
  operatingMetricValue: string;
  eps: string;
  roe: string;
}

export interface FinancialDocument {
  id: string;
  companyName: string;
  ticker: string;
  exchange: 'NSE' | 'BSE';
  fiscalYear: string;
  reportTitle: string;
  sector: string;
  isCustomUpload?: boolean;
  keyMetrics?: DocumentKeyMetrics;
  pages: DocumentPage[];
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  companyName: string;
  ticker: string;
  chunkIndex: number;
  pageNumber: number;
  sectionTitle: string;
  text: string;
  charCount: number;
  estimatedTokens: number;
  overlapPreview: string;
}

export interface RankedChunk {
  chunk: DocumentChunk;
  score: number;
  vectorScore?: number;
  bm25Score?: number;
  rank: number;
}

export interface ToolCallTrace {
  id: string;
  name: 'get_live_stock_price' | 'calculate_financial_ratio';
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  durationMs: number;
}

export interface PipelineTrace {
  strategy: RetrievalStrategy;
  embeddingModel: string;
  llmModel: string;
  totalChunksSearched: number;
  retrievalMs: number;
  toolCallMs: number;
  generationMs: number;
  totalMs: number;
}

export interface QAResponse {
  answer: string;
  citations: Array<{
    citationIndex: number;
    chunkId: string;
    pageNumber: number;
    sectionTitle: string;
    score: number;
    excerpt: string;
  }>;
  retrievedChunks: RankedChunk[];
  toolCalls: ToolCallTrace[];
  trace: PipelineTrace;
}

export interface EvalTestCase {
  id: string;
  documentId: string;
  ticker: string;
  query: string;
  expectedSectionTitle: string;
  expectedKeywords: string[];
  difficulty: 'Direct Fact' | 'Multi-Metric' | 'Financial Terminology';
}

export interface EvalCaseResult {
  testCase: EvalTestCase;
  hitAt1: boolean;
  hitAt3: boolean;
  reciprocalRank: number;
  precisionAt3: number;
  topRetrievedSection: string;
  topScore: number;
  retrievedSections: Array<{ sectionTitle: string; pageNumber: number; score: number }>;
  latencyMs: number;
}

export interface EvalSummary {
  strategy: RetrievalStrategy;
  topK: number;
  totalCases: number;
  hitRateAt1: number;
  hitRateAt3: number;
  mrr: number;
  meanPrecisionAt3: number;
  avgLatencyMs: number;
  results: EvalCaseResult[];
}

export interface QuoteSnapshot {
  symbol: string;
  exchange: string;
  companyName: string;
  currency: string;
  price: number;
  previousClose: number;
  changePercent: number;
  marketCapCr: number;
  sharesOutstandingCr: number;
  source: 'twelvedata_live' | 'nse_reference_snapshot';
  asOf: string;
}

export interface ConversationMessage {
  role: 'user' | 'model';
  text: string;
}

export interface ConversationTurn {
  id: string;
  question: string;
  documentId: string;
  response: QAResponse;
}

export interface EvalCompareResponse {
  topK: number;
  comparisons: EvalSummary[];
  /** Strategies that were not run (e.g. vector/hybrid when no Gemini key is configured). */
  skipped?: Array<{ strategy: RetrievalStrategy; reason: string }>;
}
