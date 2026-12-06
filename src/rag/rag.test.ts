import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkDocument, estimateTokenCount } from './chunking';
import {
  cosineSimilarity,
  scoreBM25,
  reciprocalRankFusion,
  computeRetrievalMetrics,
} from './vectorMath';
import { calculateFinancialRatio, getLiveStockPrice, QuoteNotFoundError } from './financialTools';
import { GOLDEN_EVAL_CASES, SEED_DOCUMENTS } from '../data/annualReports';

test('chunkDocument preserves metadata and creates overlapping chunks when content exceeds chunkSize', () => {
  const tcs = SEED_DOCUMENTS[0];
  const chunks = chunkDocument(tcs, { chunkSize: 280, chunkOverlap: 70 });

  assert.ok(chunks.length > tcs.pages.length, 'Expected multiple chunks per long page');
  for (const chunk of chunks) {
    assert.equal(chunk.documentId, 'tcs-fy25');
    assert.equal(chunk.ticker, 'TCS');
    assert.ok(chunk.pageNumber > 0);
    assert.ok(chunk.text.length > 0);
    assert.ok(chunk.estimatedTokens >= 1);
  }

  // At least one subsequent chunk on the same page should have an overlap preview
  const chunksWithOverlap = chunks.filter((c) => c.overlapPreview.length > 0);
  assert.ok(chunksWithOverlap.length > 0, 'Expected overlap preview between adjacent chunks');
});

test('estimateTokenCount returns positive integer proportional to word count', () => {
  assert.equal(estimateTokenCount('Revenue grew strongly'), 4);
  assert.ok(estimateTokenCount('a '.repeat(100)) > 100);
});

test('cosineSimilarity returns 1 for identical vectors, 0 for orthogonal vectors', () => {
  assert.equal(Number(cosineSimilarity([1, 0, 0], [1, 0, 0]).toFixed(6)), 1);
  assert.equal(Number(cosineSimilarity([1, 0], [0, 1]).toFixed(6)), 0);
  assert.equal(cosineSimilarity([], []), 0);
});

test('scoreBM25 ranks exact financial term matches highest', () => {
  const tcsChunks = chunkDocument(SEED_DOCUMENTS[0], { chunkSize: 700, chunkOverlap: 100 });
  const scores = scoreBM25('LTM attrition rate employees', tcsChunks);
  const maxIdx = scores.indexOf(Math.max(...scores));
  assert.equal(tcsChunks[maxIdx].sectionTitle, 'Human Capital & Attrition Metrics');
});

test('reciprocalRankFusion combines vector and BM25 rankings cleanly', () => {
  const tcsChunks = chunkDocument(SEED_DOCUMENTS[0], { chunkSize: 700, chunkOverlap: 100 });
  const bm25Scores = scoreBM25('operating margin EBIT', tcsChunks);
  const fakeVectorScores = tcsChunks.map((c) =>
    c.sectionTitle.includes('Operating Margin') ? 0.92 : 0.25
  );

  const ranked = reciprocalRankFusion(tcsChunks, fakeVectorScores, bm25Scores, 60, 3);
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[0].chunk.sectionTitle, 'Operating Margin & Cost Structure');
  assert.ok(ranked[0].score > ranked[1].score);
});

test('computeRetrievalMetrics calculates Hit@1, Hit@K, MRR, and Precision@K accurately', () => {
  const m1 = computeRetrievalMetrics(
    ['Revenue', 'Operating Margin', 'Operating Margin'],
    'Operating Margin',
    3
  );
  assert.equal(m1.hitAt1, false);
  assert.equal(m1.hitAtK, true);
  assert.equal(m1.reciprocalRank, 0.5);
  assert.equal(m1.precisionAtK, Number((2 / 3).toFixed(4)));

  const m2 = computeRetrievalMetrics(['Revenue', 'Attritions'], 'Balance Sheet', 3);
  assert.equal(m2.hitAt1, false);
  assert.equal(m2.hitAtK, false);
  assert.equal(m2.reciprocalRank, 0);
  assert.equal(m2.precisionAtK, 0);
});

test('calculateFinancialRatio computes P/E, ROE, Operating Margin, and YoY growth accurately', () => {
  const pe = calculateFinancialRatio({
    ratioType: 'pe_ratio',
    numerator: 3892.5,
    denominator: 134.19,
  });
  assert.equal(pe.value, 29.01);
  assert.equal(pe.formatted, '29.01x');

  const margin = calculateFinancialRatio({
    ratioType: 'operating_margin',
    numerator: 62043,
    denominator: 255324,
  });
  assert.equal(margin.value, 24.3);
  assert.equal(margin.formatted, '24.3%');

  const growth = calculateFinancialRatio({
    ratioType: 'yoy_growth',
    numerator: 255324,
    denominator: 240893,
  });
  assert.equal(growth.value, 5.99);
  assert.equal(growth.formatted, '+5.99%');

  assert.throws(() =>
    calculateFinancialRatio({ ratioType: 'pe_ratio', numerator: 100, denominator: 0 })
  );
});

test('SEED_DOCUMENTS and GOLDEN_EVAL_CASES cover all 4 Indian companies with valid metadata', () => {
  assert.equal(SEED_DOCUMENTS.length, 4);
  const tickers = new Set(SEED_DOCUMENTS.map((d) => d.ticker));
  assert.deepEqual(Array.from(tickers).sort(), ['HDFCBANK', 'INFY', 'RELIANCE', 'TCS']);

  for (const doc of SEED_DOCUMENTS) {
    assert.ok(doc.keyMetrics, `Missing keyMetrics on ${doc.ticker}`);
    assert.ok(doc.pages.length >= 3, `Expected >=3 pages on ${doc.ticker}`);
  }

  assert.equal(GOLDEN_EVAL_CASES.length, 12);
  for (const tc of GOLDEN_EVAL_CASES) {
    const doc = SEED_DOCUMENTS.find((d) => d.id === tc.documentId);
    assert.ok(doc, `Unknown documentId ${tc.documentId} in ${tc.id}`);
    assert.ok(
      doc.pages.some((p) => p.sectionTitle === tc.expectedSectionTitle),
      `Expected section ${tc.expectedSectionTitle} not found in ${doc.id}`
    );
  }
});

test('getLiveStockPrice returns a labelled snapshot for known tickers and throws for unknown ones (no invented prices)', async () => {
  const saved = process.env.TWELVEDATA_API_KEY;
  delete process.env.TWELVEDATA_API_KEY;
  try {
    const infy = await getLiveStockPrice('infy.ns');
    assert.equal(infy.symbol, 'INFY');
    assert.equal(infy.source, 'nse_reference_snapshot');

    await assert.rejects(() => getLiveStockPrice('FOOBAR'), QuoteNotFoundError);
  } finally {
    if (saved !== undefined) process.env.TWELVEDATA_API_KEY = saved;
  }
});
