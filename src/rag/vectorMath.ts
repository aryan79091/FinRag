import type { DocumentChunk, RankedChunk } from './types';

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'have',
  'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'to', 'was', 'were',
  'what', 'which', 'with', 'how', 'much', 'many', 'did', 'does', 'do', 'about',
]);

export function tokenizeFinancialText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9.%₹-]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

/**
 * Okapi BM25 lexical scoring over financial chunks.
 * Essential for exact financial acronyms (EBITDA, GNPA, ARPU, FY25, CAGR)
 * that dense embeddings sometimes blur.
 */
export function scoreBM25(
  query: string,
  chunks: DocumentChunk[],
  k1 = 1.5,
  b = 0.75
): number[] {
  if (chunks.length === 0) return [];
  const queryTerms = tokenizeFinancialText(query);
  if (queryTerms.length === 0) return chunks.map(() => 0);

  const docTokens = chunks.map((c) => tokenizeFinancialText(`${c.sectionTitle} ${c.text}`));
  const avgDocLen =
    docTokens.reduce((sum, tokens) => sum + tokens.length, 0) / Math.max(1, docTokens.length);

  // Document frequency per unique query term
  const uniqueQueryTerms = Array.from(new Set(queryTerms));
  const dfMap = new Map<string, number>();
  for (const term of uniqueQueryTerms) {
    let df = 0;
    for (const tokens of docTokens) {
      if (tokens.includes(term)) df++;
    }
    dfMap.set(term, df);
  }

  const N = chunks.length;
  return docTokens.map((tokens) => {
    const docLen = tokens.length || 1;
    const tfMap = new Map<string, number>();
    for (const tok of tokens) {
      tfMap.set(tok, (tfMap.get(tok) || 0) + 1);
    }

    let score = 0;
    for (const term of uniqueQueryTerms) {
      const tf = tfMap.get(term) || 0;
      if (tf === 0) continue;
      const df = dfMap.get(term) || 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const numerator = tf * (k1 + 1);
      const denominator = tf + k1 * (1 - b + b * (docLen / Math.max(1, avgDocLen)));
      score += idf * (numerator / denominator);
    }
    return score;
  });
}

/**
 * Reciprocal Rank Fusion (RRF) combining dense vector rankings and BM25 lexical rankings.
 * RRF(d) = sum(1 / (k + rank_i(d)))
 */
export function reciprocalRankFusion(
  chunks: DocumentChunk[],
  vectorScores: number[] | null,
  bm25Scores: number[],
  rrfK = 60,
  topK = 4
): RankedChunk[] {
  if (chunks.length === 0) return [];

  const bm25Order = chunks
    .map((_, idx) => ({ idx, score: bm25Scores[idx] ?? 0 }))
    .sort((a, b) => b.score - a.score);
  const bm25RankMap = new Map<number, number>();
  bm25Order.forEach((item, rankIdx) => bm25RankMap.set(item.idx, rankIdx + 1));

  const vectorRankMap = new Map<number, number>();
  if (vectorScores && vectorScores.length === chunks.length) {
    const vectorOrder = chunks
      .map((_, idx) => ({ idx, score: vectorScores[idx] ?? 0 }))
      .sort((a, b) => b.score - a.score);
    vectorOrder.forEach((item, rankIdx) => vectorRankMap.set(item.idx, rankIdx + 1));
  }

  const maxBm25 = Math.max(...bm25Scores, 0.0001);

  const combined = chunks.map((chunk, idx) => {
    const bm25Rank = bm25RankMap.get(idx) ?? chunks.length;
    const bm25Raw = bm25Scores[idx] ?? 0;
    const vecRaw = vectorScores?.[idx];

    let fusedScore: number;
    if (vectorScores && vecRaw !== undefined) {
      const vecRank = vectorRankMap.get(idx) ?? chunks.length;
      // Normalized RRF scaled to 0..1 range for clear inspection
      const maxPossibleRrf = 2 / (rrfK + 1);
      const rrf = 1 / (rrfK + vecRank) + 1 / (rrfK + bm25Rank);
      fusedScore = Math.min(1, rrf / maxPossibleRrf);
    } else {
      fusedScore = bm25Raw / maxBm25;
    }

    return {
      chunk,
      score: Number(fusedScore.toFixed(4)),
      vectorScore: vecRaw !== undefined ? Number(vecRaw.toFixed(4)) : undefined,
      bm25Score: Number(bm25Raw.toFixed(4)),
      rank: 0,
    };
  });

  combined.sort((a, b) => b.score - a.score);
  return combined.slice(0, topK).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

export function computeRetrievalMetrics(
  retrievedSectionTitles: string[],
  expectedSectionTitle: string,
  k = 3
): { hitAt1: boolean; hitAtK: boolean; reciprocalRank: number; precisionAtK: number } {
  const target = expectedSectionTitle.trim().toLowerCase();
  const topK = retrievedSectionTitles.slice(0, k).map((s) => s.trim().toLowerCase());

  const hitAt1 = topK.length > 0 && topK[0] === target;
  const firstMatchIdx = topK.findIndex((s) => s === target);
  const hitAtK = firstMatchIdx !== -1;
  const reciprocalRank = firstMatchIdx !== -1 ? Number((1 / (firstMatchIdx + 1)).toFixed(4)) : 0;
  const matchCount = topK.filter((s) => s === target).length;
  const precisionAtK = topK.length > 0 ? Number((matchCount / topK.length).toFixed(4)) : 0;

  return { hitAt1, hitAtK, reciprocalRank, precisionAtK };
}
