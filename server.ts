import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
  type Part,
} from '@google/genai';
import { extractText } from 'unpdf';
import { GOLDEN_EVAL_CASES, SEED_DOCUMENTS } from './src/data/annualReports';
import { chunkDocument } from './src/rag/chunking';
import {
  QuoteNotFoundError,
  calculateFinancialRatio,
  getLiveStockPrice,
  type RatioType,
} from './src/rag/financialTools';
import {
  computeRetrievalMetrics,
  cosineSimilarity,
  reciprocalRankFusion,
  scoreBM25,
} from './src/rag/vectorMath';
import type {
  DocumentChunk,
  EvalCaseResult,
  EvalCompareResponse,
  EvalSummary,
  EvalTestCase,
  FinancialDocument,
  RankedChunk,
  RetrievalStrategy,
  ToolCallTrace,
} from './src/rag/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
// Max pages indexed per uploaded PDF. Annual reports run to several hundred pages.
const MAX_UPLOAD_PAGES = 400;
const CHAT_MODEL = 'gemini-4-hydrogen';
const EMBEDDING_MODEL = 'gemini-embedding-2';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check the Settings > Secrets panel.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractReadableErrorMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // Not raw JSON, check for embedded JSON
    const jsonStart = raw.indexOf('{');
    if (jsonStart !== -1) {
      try {
        const parsed = JSON.parse(raw.slice(jsonStart)) as { error?: { message?: string } };
        if (parsed?.error?.message) return parsed.error.message;
      } catch {
        // Ignore parse error
      }
    }
  }
  return raw;
}

function isTransientError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('high demand')
  );
}

const CHAT_FALLBACK_MODELS = [CHAT_MODEL, 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientError(err) || attempt === maxAttempts) {
        throw err;
      }
      const raw = err instanceof Error ? err.message : String(err);
      const isRateLimit = raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED');
      const baseMs = isRateLimit ? 1500 : 600;
      const delayMs = baseMs * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  const modelsToTry =
    params.model === CHAT_MODEL
      ? CHAT_FALLBACK_MODELS
      : [params.model, ...CHAT_FALLBACK_MODELS.filter((m) => m !== params.model)];

  let lastError: unknown;
  for (const model of modelsToTry) {
    try {
      const response = await withRetry(
        () => ai.models.generateContent({ ...params, model }),
        2
      );
      return { response, modelUsed: model };
    } catch (err) {
      lastError = err;
      if (!isTransientError(err)) {
        throw err;
      }
    }
  }
  throw lastError;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const readable = extractReadableErrorMessage(raw);
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 400, message: readable };
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message:
        'Gemini API key was rejected or lacks permission. Please verify your key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Gemini API rate limit reached on your API key. Wait ~30 seconds and retry, or switch Retrieval Strategy to BM25 Lexical to reduce API calls.',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message: 'Gemini model is temporarily experiencing high demand. Please retry in a few seconds.',
    };
  }
  return { status: 500, message: readable || 'Unexpected server error.' };
}

// In-memory document registry + embedding vector cache
const documentStore: FinancialDocument[] = [...SEED_DOCUMENTS];
const embeddingCache = new Map<string, number[]>();

async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const missingTexts = Array.from(new Set(texts.filter((t) => !embeddingCache.has(t))));

  if (missingTexts.length > 0) {
    const ai = getGeminiClient();
    const batchSize = 25;
    for (let start = 0; start < missingTexts.length; start += batchSize) {
      const batch = missingTexts.slice(start, start + batchSize);
      const batchRes = await withRetry(
        () =>
          ai.models.embedContent({
            model: EMBEDDING_MODEL,
            contents: batch.map((txt) => ({ role: 'user', parts: [{ text: txt }] })),
          }),
        3
      );

      if (batchRes.embeddings && batchRes.embeddings.length === batch.length) {
        batch.forEach((txt, idx) => {
          const values = batchRes.embeddings?.[idx]?.values;
          if (values && values.length > 0) {
            embeddingCache.set(txt, values);
          }
        });
      } else {
        // Fallback to low-concurrency individual embedding calls if batch length mismatches
        const concurrency = 2;
        for (let i = 0; i < batch.length; i += concurrency) {
          const sub = batch.slice(i, i + concurrency);
          await Promise.all(
            sub.map(async (txt) => {
              const res = await withRetry(
                () =>
                  ai.models.embedContent({
                    model: EMBEDDING_MODEL,
                    contents: txt,
                  }),
                3
              );
              const values = res.embeddings?.[0]?.values;
              if (values && values.length > 0) {
                embeddingCache.set(txt, values);
              }
            })
          );
        }
      }
    }
  }

  return texts.map((t) => embeddingCache.get(t) ?? []);
}

async function retrieveChunks(params: {
  query: string;
  chunks: DocumentChunk[];
  strategy: RetrievalStrategy;
  topK: number;
}): Promise<{ ranked: RankedChunk[]; embeddingModelUsed: string }> {
  const { query, chunks, strategy, topK } = params;
  if (chunks.length === 0) {
    return { ranked: [], embeddingModelUsed: 'none' };
  }

  const bm25Scores = scoreBM25(query, chunks);

  if (strategy === 'bm25') {
    const ranked = reciprocalRankFusion(chunks, null, bm25Scores, 60, topK);
    return { ranked, embeddingModelUsed: 'bm25-lexical' };
  }

  const chunkTexts = chunks.map((c) => `${c.companyName} | ${c.sectionTitle}: ${c.text}`);
  let vectors: number[][];
  try {
    vectors = await embedTexts([query, ...chunkTexts]);
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    const isRateLimit = raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED');
    if (strategy === 'hybrid' && isRateLimit) {
      const ranked = reciprocalRankFusion(chunks, null, bm25Scores, 60, topK);
      return { ranked, embeddingModelUsed: 'bm25-fallback (rate-limited)' };
    }
    throw err;
  }

  const [queryVec, ...chunkVecs] = vectors;
  const vectorScores = chunkVecs.map((vec) => cosineSimilarity(queryVec, vec));

  if (strategy === 'vector') {
    const combined: RankedChunk[] = chunks
      .map((chunk, idx) => ({
        chunk,
        score: Number((vectorScores[idx] ?? 0).toFixed(4)),
        vectorScore: Number((vectorScores[idx] ?? 0).toFixed(4)),
        bm25Score: Number((bm25Scores[idx] ?? 0).toFixed(4)),
        rank: 0,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map((item, idx) => ({ ...item, rank: idx + 1 }));
    return { ranked: combined, embeddingModelUsed: EMBEDDING_MODEL };
  }

  const ranked = reciprocalRankFusion(chunks, vectorScores, bm25Scores, 60, topK);
  return { ranked, embeddingModelUsed: EMBEDDING_MODEL };
}

const getLiveStockPriceDeclaration: FunctionDeclaration = {
  name: 'get_live_stock_price',
  description:
    'Fetch the latest NSE share price, previous close, market cap (in ₹ Cr), and shares outstanding for an Indian listed company ticker such as TCS, RELIANCE, HDFCBANK, or INFY.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      symbol: {
        type: Type.STRING,
        description: 'NSE stock ticker symbol, e.g. TCS, RELIANCE, HDFCBANK, INFY.',
      },
    },
    required: ['symbol'],
  },
};

const calculateFinancialRatioDeclaration: FunctionDeclaration = {
  name: 'calculate_financial_ratio',
  description:
    'Deterministically compute a financial ratio without mental math errors. Supports pe_ratio, pb_ratio, roe, operating_margin, ebitda_margin, net_margin, debt_to_equity, and yoy_growth.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      ratioType: {
        type: Type.STRING,
        description:
          'One of: pe_ratio, pb_ratio, roe, operating_margin, ebitda_margin, net_margin, debt_to_equity, yoy_growth.',
      },
      numerator: {
        type: Type.NUMBER,
        description:
          'Numerator value (e.g., Share Price for P/E, Net Profit for ROE, Current Period for YoY Growth). Ensure consistent units (e.g. both in ₹ Cr or both in ₹ per share).',
      },
      denominator: {
        type: Type.NUMBER,
        description:
          'Denominator value (e.g., Diluted EPS for P/E, Equity for ROE, Prior Period for YoY Growth). Must be non-zero.',
      },
    },
    required: ['ratioType', 'numerator', 'denominator'],
  },
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // 0. Health check for live deployment / readiness probes
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      indexedReports: documentStore.length,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      liveQuotesConfigured: Boolean(process.env.TWELVEDATA_API_KEY),
    });
  });

  // 1. List indexed documents
  app.get('/api/documents', (_req: Request, res: Response) => {
    const summary = documentStore.map((doc) => ({
      ...doc,
      chunkCount: chunkDocument(doc, { chunkSize: 550, chunkOverlap: 100 }).length,
    }));
    res.json({ documents: summary });
  });

  // 1b. Fetch NSE live / reference stock quote snapshot
  app.get('/api/quotes/:ticker', async (req: Request, res: Response) => {
    try {
      const ticker = String(req.params.ticker || '').trim();
      if (!ticker) {
        res.status(400).json({ error: 'Ticker parameter is required.' });
        return;
      }
      const quote = await getLiveStockPrice(ticker);
      res.json({ quote });
    } catch (err) {
      if (err instanceof QuoteNotFoundError) {
        res.status(404).json({ error: err.message });
        return;
      }
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Upload & parse a real Annual Report PDF (via unpdf) or raw text
  app.post('/api/documents/upload', async (req: Request, res: Response) => {
    try {
      const { companyName, ticker, fiscalYear, reportTitle, sector, pdfBase64, rawText } =
        req.body as {
          companyName?: string;
          ticker?: string;
          fiscalYear?: string;
          reportTitle?: string;
          sector?: string;
          pdfBase64?: string;
          rawText?: string;
        };

      if (!companyName?.trim() || !ticker?.trim()) {
        res.status(400).json({ error: 'Company name and NSE/BSE ticker are required.' });
        return;
      }

      const pages: FinancialDocument['pages'] = [];
      let totalPdfPages = 0;

      if (pdfBase64) {
        const cleanBase64 = pdfBase64.includes(',') ? pdfBase64.split(',')[1] : pdfBase64;
        const buffer = Buffer.from(cleanBase64, 'base64');
        if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
          res.status(400).json({ error: 'The uploaded file is not a valid PDF.' });
          return;
        }
        let extracted: Awaited<ReturnType<typeof extractText>>;
        try {
          extracted = await extractText(new Uint8Array(buffer), { mergePages: false });
        } catch {
          res.status(400).json({
            error: 'The PDF could not be read (it may be corrupted or password-protected).',
          });
          return;
        }
        const pageTexts = Array.isArray(extracted.text) ? extracted.text : [extracted.text];
        totalPdfPages = pageTexts.length;
        pageTexts.forEach((pageContent, idx) => {
          const trimmed = String(pageContent || '').replace(/\s+/g, ' ').trim();
          if (trimmed.length > 30) {
            pages.push({
              pageNumber: idx + 1,
              sectionTitle: `Extracted Page ${idx + 1}`,
              content: trimmed,
            });
          }
        });
      } else if (rawText?.trim()) {
        const paragraphs = rawText
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter((p) => p.length > 20);
        if (paragraphs.length === 0) {
          pages.push({
            pageNumber: 1,
            sectionTitle: 'Uploaded Report Excerpt',
            content: rawText.trim(),
          });
        } else {
          paragraphs.forEach((para, idx) => {
            pages.push({
              pageNumber: idx + 1,
              sectionTitle: `Uploaded Section ${idx + 1}`,
              content: para,
            });
          });
        }
      } else {
        res.status(400).json({ error: 'Provide either a PDF file or report text.' });
        return;
      }

      if (pages.length === 0) {
        res.status(400).json({
          error:
            'No readable text could be extracted from the uploaded PDF (it may be scanned images without OCR).',
        });
        return;
      }

      const cleanTicker = ticker.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const newDoc: FinancialDocument = {
        id: `${cleanTicker.toLowerCase()}-${Date.now()}`,
        companyName: companyName.trim(),
        ticker: cleanTicker,
        exchange: 'NSE',
        fiscalYear: fiscalYear?.trim() || 'FY 2024-25',
        reportTitle: reportTitle?.trim() || `${companyName.trim()} Annual Report`,
        sector: sector?.trim() || 'Custom Financial Filing',
        isCustomUpload: true,
        pages: pages.slice(0, MAX_UPLOAD_PAGES),
      };

      documentStore.unshift(newDoc);
      const chunks = chunkDocument(newDoc, { chunkSize: 550, chunkOverlap: 100 });
      res.json({
        document: {
          ...newDoc,
          chunkCount: chunks.length,
          totalPages: totalPdfPages || newDoc.pages.length,
          truncated: pages.length > MAX_UPLOAD_PAGES,
        },
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Pipeline Lab: Inspect Chunking + Embeddings/BM25/Hybrid Retrieval
  app.post('/api/pipeline/inspect', async (req: Request, res: Response) => {
    try {
      const {
        documentId,
        chunkSize = 420,
        chunkOverlap = 80,
        strategy = 'hybrid',
        query = '',
      } = req.body as {
        documentId?: string;
        chunkSize?: number;
        chunkOverlap?: number;
        strategy?: RetrievalStrategy;
        query?: string;
      };

      const targetDoc =
        documentStore.find((d) => d.id === documentId) ?? documentStore[0];
      const chunks = chunkDocument(targetDoc, { chunkSize, chunkOverlap });

      let ranked: RankedChunk[] = [];
      let embeddingModelUsed = 'none';
      const t0 = performance.now();

      if (query.trim()) {
        const retrieval = await retrieveChunks({
          query: query.trim(),
          chunks,
          strategy,
          topK: Math.min(6, chunks.length),
        });
        ranked = retrieval.ranked;
        embeddingModelUsed = retrieval.embeddingModelUsed;
      }

      const latencyMs = Number((performance.now() - t0).toFixed(1));

      res.json({
        document: {
          id: targetDoc.id,
          companyName: targetDoc.companyName,
          ticker: targetDoc.ticker,
          pageCount: targetDoc.pages.length,
        },
        chunkCount: chunks.length,
        avgTokensPerChunk: Math.round(
          chunks.reduce((acc, c) => acc + c.estimatedTokens, 0) / Math.max(1, chunks.length)
        ),
        chunks,
        ranked,
        embeddingModelUsed,
        latencyMs,
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. End-to-End FinRAG Q&A Agent with Function Calling, Multi-Turn History & Grounded Citations
  app.post('/api/qa', async (req: Request, res: Response) => {
    const startTotal = performance.now();
    try {
      const {
        question,
        documentId = 'all',
        strategy = 'hybrid',
        topK = 4,
        chunkSize = 550,
        chunkOverlap = 100,
        conversationHistory = [],
      } = req.body as {
        question?: string;
        documentId?: string;
        strategy?: RetrievalStrategy;
        topK?: number;
        chunkSize?: number;
        chunkOverlap?: number;
        conversationHistory?: Array<{ role: 'user' | 'model'; text: string }>;
      };

      if (!question?.trim()) {
        res.status(400).json({ error: 'Please enter a financial question to ask FinRAG.' });
        return;
      }

      const targetDocs =
        documentId === 'all'
          ? documentStore
          : documentStore.filter((d) => d.id === documentId);

      if (targetDocs.length === 0) {
        res.status(404).json({ error: 'Selected annual report document was not found.' });
        return;
      }

      const allChunks = targetDocs.flatMap((doc) =>
        chunkDocument(doc, { chunkSize, chunkOverlap })
      );

      const safeHistory = Array.isArray(conversationHistory)
        ? conversationHistory
            .filter(
              (m) =>
                m &&
                (m.role === 'user' || m.role === 'model') &&
                typeof m.text === 'string' &&
                m.text.trim().length > 0
            )
            .slice(-4)
        : [];

      // If the user asks a short follow-up question referencing a previous turn (e.g. "What is its P/E ratio?"),
      // blend the prior user query into retrieval so the right filing chunk is still recalled.
      const cleanQuestion = question.trim();
      const wordCount = cleanQuestion.split(/\s+/).length;
      const lastUserMsg = [...safeHistory].reverse().find((m) => m.role === 'user');
      const retrievalQuery =
        wordCount <= 9 && lastUserMsg
          ? `${cleanQuestion} (${lastUserMsg.text.slice(0, 140)})`
          : cleanQuestion;

      const tRetrievalStart = performance.now();
      const { ranked, embeddingModelUsed } = await retrieveChunks({
        query: retrievalQuery,
        chunks: allChunks,
        strategy,
        topK: Math.max(1, Math.min(8, topK)),
      });
      const retrievalMs = Number((performance.now() - tRetrievalStart).toFixed(1));

      const contextBlock = ranked
        .map(
          (item, idx) =>
            `[C${idx + 1}] (${item.chunk.companyName} | Ticker: ${item.chunk.ticker} | Page ${item.chunk.pageNumber} | Section: ${item.chunk.sectionTitle})\n${item.chunk.text}`
        )
        .join('\n\n');

      const systemInstruction = `You are FinRAG, a rigorous financial research analyst assistant specializing in Indian listed companies' annual reports.

STRICT GROUNDING RULES:
1. Answer ONLY using the retrieved Annual Report context chunks ([C1], [C2], ...) and outputs returned by your function tools. You may also resolve pronouns (e.g. "its", "that company") using Prior Conversation Context.
2. Every factual number or claim from a filing MUST include an inline citation matching the chunk label, e.g. [C1] or [C2].
3. If the user asks for current stock price, market valuation, P/E, P/B, or asks you to compute a financial ratio (P/E, ROE, Operating Margin, YoY Growth, Debt-to-Equity, Net Margin), ALWAYS call the provided tools ('get_live_stock_price' and/or 'calculate_financial_ratio'). Never do floating-point division or percentage math in your head when 'calculate_financial_ratio' can compute it deterministically.
4. Keep currency formatting in Indian Rupees (₹, Crore) as reported in the filings.
5. If a requested figure is not present in the retrieved chunks and cannot be fetched via tools, state clearly: "Not disclosed in the retrieved annual report excerpts." Do not fabricate numbers.
6. Format the final answer cleanly with short paragraphs or bullet points so an analyst or interviewer can verify each citation immediately.
7. Do NOT use LaTeX math delimiters or commands (no $$, \\frac, \\text, or \\mathbf). Express any calculation in crisp plain text, e.g. ₹3,892.50 / ₹134.19 = 29.01x.
8. If a tool result contains an "error" field (for example no price available for a ticker), tell the user that figure is unavailable. Never estimate or invent a price.`;

      const historyBlock =
        safeHistory.length > 0
          ? `Prior Conversation Context:\n${safeHistory
              .map((m) => `${m.role === 'user' ? 'Analyst' : 'FinRAG'}: ${m.text.slice(0, 600)}`)
              .join('\n')}\n\n`
          : '';

      const userPrompt = `${historyBlock}Retrieved Annual Report Chunks:\n${contextBlock}\n\nUser Question: ${cleanQuestion}`;

      const ai = getGeminiClient();
      const contents: Content[] = [{ role: 'user', parts: [{ text: userPrompt }] }];
      const tools = [
        { functionDeclarations: [getLiveStockPriceDeclaration, calculateFinancialRatioDeclaration] },
      ];

      const toolCalls: ToolCallTrace[] = [];
      let toolCallMsTotal = 0;
      const tGenStart = performance.now();

      let { response, modelUsed } = await generateWithFallback(ai, {
        model: CHAT_MODEL,
        contents,
        config: {
          systemInstruction,
          tools,
        },
      });

      // Multi-step function calling loop (max 4 tool turns)
      for (let step = 0; step < 4; step++) {
        const calls = response.functionCalls;
        if (!calls || calls.length === 0) break;

        const modelContent = response.candidates?.[0]?.content;
        if (modelContent) {
          contents.push(modelContent);
        }

        const responseParts: Part[] = [];
        for (const call of calls) {
          const tToolStart = performance.now();
          let toolResult: Record<string, unknown>;

          if (call.name === 'get_live_stock_price') {
            const symbol = String((call.args as Record<string, unknown>)?.symbol ?? '');
            try {
              const quote = await getLiveStockPrice(symbol);
              toolResult = quote as unknown as Record<string, unknown>;
            } catch (toolErr) {
              toolResult = {
                error: toolErr instanceof Error ? toolErr.message : 'Price lookup failed',
              };
            }
          } else if (call.name === 'calculate_financial_ratio') {
            const args = (call.args || {}) as {
              ratioType?: RatioType;
              numerator?: number;
              denominator?: number;
            };
            try {
              const computed = calculateFinancialRatio({
                ratioType: args.ratioType ?? 'pe_ratio',
                numerator: Number(args.numerator),
                denominator: Number(args.denominator),
              });
              toolResult = computed as unknown as Record<string, unknown>;
            } catch (toolErr) {
              toolResult = {
                error: toolErr instanceof Error ? toolErr.message : 'Ratio calculation failed',
              };
            }
          } else {
            toolResult = { error: `Unknown tool: ${call.name}` };
          }

          const durationMs = Number((performance.now() - tToolStart).toFixed(1));
          toolCallMsTotal += durationMs;

          toolCalls.push({
            id: call.id || `${call.name}-${step}`,
            name: call.name as ToolCallTrace['name'],
            args: (call.args as Record<string, unknown>) || {},
            result: toolResult,
            durationMs,
          });

          responseParts.push({
            functionResponse: {
              id: call.id,
              name: call.name,
              response: { result: toolResult },
            },
          });
        }

        contents.push({ role: 'user', parts: responseParts });
        const nextGen = await generateWithFallback(ai, {
          model: modelUsed,
          contents,
          config: {
            systemInstruction,
            tools,
          },
        });
        response = nextGen.response;
        modelUsed = nextGen.modelUsed;
      }

      const generationMs = Number(
        Math.max(0, performance.now() - tGenStart - toolCallMsTotal).toFixed(1)
      );
      const totalMs = Number((performance.now() - startTotal).toFixed(1));

      const citations = ranked.map((item, idx) => ({
        citationIndex: idx + 1,
        chunkId: item.chunk.id,
        pageNumber: item.chunk.pageNumber,
        sectionTitle: item.chunk.sectionTitle,
        score: item.score,
        excerpt: item.chunk.text,
      }));

      res.json({
        answer: response.text || 'No response generated.',
        citations,
        retrievedChunks: ranked,
        toolCalls,
        trace: {
          strategy,
          embeddingModel: embeddingModelUsed,
          llmModel: modelUsed,
          totalChunksSearched: allChunks.length,
          retrievalMs,
          toolCallMs: Number(toolCallMsTotal.toFixed(1)),
          generationMs,
          totalMs,
        },
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  async function evaluateStrategy(params: {
    strategy: RetrievalStrategy;
    topK: number;
    chunkSize: number;
    chunkOverlap: number;
    customCases: EvalTestCase[];
  }): Promise<EvalSummary> {
    const { strategy, topK, chunkSize, chunkOverlap, customCases } = params;
    const allCases = [...GOLDEN_EVAL_CASES, ...customCases];

    if (strategy !== 'bm25') {
      const textsToWarm = new Set<string>();
      for (const tc of allCases) {
        textsToWarm.add(tc.query);
        const doc = documentStore.find((d) => d.id === tc.documentId) ?? documentStore[0];
        for (const c of chunkDocument(doc, { chunkSize, chunkOverlap })) {
          textsToWarm.add(`${c.companyName} | ${c.sectionTitle}: ${c.text}`);
        }
      }
      try {
        await embedTexts(Array.from(textsToWarm));
      } catch (err) {
        if (strategy === 'vector') {
          throw err;
        }
        // For hybrid, retrieveChunks will fall back gracefully to BM25 if rate-limited
      }
    }

    const results: EvalCaseResult[] = [];

    for (const tc of allCases) {
      const doc = documentStore.find((d) => d.id === tc.documentId) ?? documentStore[0];
      const chunks = chunkDocument(doc, { chunkSize, chunkOverlap });
      const t0 = performance.now();
      const { ranked } = await retrieveChunks({
        query: tc.query,
        chunks,
        strategy,
        topK,
      });
      const latencyMs = Number((performance.now() - t0).toFixed(1));

      const retrievedSections = ranked.map((r) => ({
        sectionTitle: r.chunk.sectionTitle,
        pageNumber: r.chunk.pageNumber,
        score: r.score,
      }));

      const metrics = computeRetrievalMetrics(
        ranked.map((r) => r.chunk.sectionTitle),
        tc.expectedSectionTitle,
        topK
      );

      results.push({
        testCase: tc,
        hitAt1: metrics.hitAt1,
        hitAt3: metrics.hitAtK,
        reciprocalRank: metrics.reciprocalRank,
        precisionAt3: metrics.precisionAtK,
        topRetrievedSection: ranked[0]?.chunk.sectionTitle ?? 'None',
        topScore: ranked[0]?.score ?? 0,
        retrievedSections,
        latencyMs,
      });
    }

    const n = Math.max(1, results.length);
    return {
      strategy,
      topK,
      totalCases: results.length,
      hitRateAt1: Number((results.filter((r) => r.hitAt1).length / n).toFixed(4)),
      hitRateAt3: Number((results.filter((r) => r.hitAt3).length / n).toFixed(4)),
      mrr: Number((results.reduce((s, r) => s + r.reciprocalRank, 0) / n).toFixed(4)),
      meanPrecisionAt3: Number(
        (results.reduce((s, r) => s + r.precisionAt3, 0) / n).toFixed(4)
      ),
      avgLatencyMs: Number((results.reduce((s, r) => s + r.latencyMs, 0) / n).toFixed(1)),
      results,
    };
  }

  // 5. Golden Retrieval Quality Evaluation Suite
  app.post('/api/eval/run', async (req: Request, res: Response) => {
    try {
      const {
        strategy = 'hybrid',
        topK = 3,
        chunkSize = 420,
        chunkOverlap = 80,
        customCases = [],
      } = req.body as {
        strategy?: RetrievalStrategy;
        topK?: number;
        chunkSize?: number;
        chunkOverlap?: number;
        customCases?: EvalTestCase[];
      };

      const summary = await evaluateStrategy({
        strategy,
        topK,
        chunkSize,
        chunkOverlap,
        customCases,
      });

      res.json(summary);
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 5b. Compare Vector Cosine vs BM25 Lexical vs Hybrid RRF side by side
  app.post('/api/eval/compare', async (req: Request, res: Response) => {
    try {
      const {
        topK = 3,
        chunkSize = 420,
        chunkOverlap = 80,
        customCases = [],
      } = req.body as {
        topK?: number;
        chunkSize?: number;
        chunkOverlap?: number;
        customCases?: EvalTestCase[];
      };

      const geminiAvailable = Boolean(process.env.GEMINI_API_KEY);
      const strategies: RetrievalStrategy[] = geminiAvailable
        ? ['vector', 'bm25', 'hybrid']
        : ['bm25'];
      const skipped: NonNullable<EvalCompareResponse['skipped']> = geminiAvailable
        ? []
        : (['vector', 'hybrid'] as RetrievalStrategy[]).map((strategy) => ({
            strategy,
            reason: 'GEMINI_API_KEY is not configured (embeddings required).',
          }));
      const comparisons: EvalSummary[] = [];
      for (const s of strategies) {
        comparisons.push(
          await evaluateStrategy({
            strategy: s,
            topK,
            chunkSize,
            chunkOverlap,
            customCases,
          })
        );
      }

      res.json({ topK, comparisons, ...(skipped.length > 0 ? { skipped } : {}) });
    } catch (err) {
      const { status, message } = formatApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FinRAG Studio listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
