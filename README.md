# FinRAG Studio

A Retrieval-Augmented Generation (RAG) agent that answers questions about Indian listed companies from their annual reports. Every answer is grounded in the retrieved report text and carries page-level citations. Ratios are computed by deterministic tools, not guessed by the LLM.


## What it does

Ask a question like "What was TCS's operating margin in FY25?" and FinRAG runs four stages:

1. **Retrieve**: embeds the query and fuses dense vector similarity with BM25 keyword search using Reciprocal Rank Fusion (RRF).
2. **Market data**: calls a live price tool for NSE tickers when a question needs valuation metrics such as P/E.
3. **Precision**: offloads arithmetic (P/E, ROE, operating margin, YoY growth) to a deterministic ratio calculator.
4. **Grounding**: synthesizes the answer with inline citations in the form [C1 · p.XX], tied to the retrieved chunks.

## Features

- **Q&A Agent**: pick a company and report, choose a retrieval mode (Hybrid RRF, Vector Cosine, or BM25 Lexical), set Top-K chunks, and ask.
- **Pipeline Lab**: watch each pipeline stage execute for a query.
- **Retrieval Eval**: compare retrieval strategies against each other.
- **Upload a report**: add your own annual report to query.
- Sample queries for TCS, Infosys, Reliance Jio, and HDFC Bank, including cross-company comparisons.

## Tech stack

- **Frontend**: React, TypeScript, Vite
- **Backend**: Node.js server (server.ts)
- **Retrieval**: custom chunking, dense embeddings (gemini-embedding-2), BM25, RRF fusion, cosine similarity (src/rag/)
- **LLM**: Gemini
- **Market data**: Twelve Data API (NSE quotes)

## Project structure

```
server.ts                  Backend server
src/
  App.tsx                  App shell and tabs
  components/
    QAAgentView.tsx        Q&A interface
    PipelineLabView.tsx    Stage-by-stage pipeline view
    RetrievalEvalView.tsx  Retrieval comparison
    UploadReportModal.tsx  Upload your own report
  data/annualReports.ts    Sample annual report data
  rag/
    chunking.ts            Document chunking
    vectorMath.ts          Cosine similarity and vector helpers
    financialTools.ts      Ratio calculator and live price tool
    rag.test.ts            Tests
    types.ts               Shared types
```

## Run locally

**Prerequisites:** Node.js

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and set your keys:
   ```
   GEMINI_API_KEY=your_gemini_key
   TWELVEDATA_API_KEY=your_twelve_data_key
   ```
3. Start the app:
   ```bash
   npm run dev
   ```

Never commit `.env.local`.

## Notes

- Answers are only as good as the retrieved chunks. Use the Retrieval Eval tab to compare modes before trusting a result.
- Not financial advice.
