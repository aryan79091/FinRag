import type { DocumentChunk, FinancialDocument } from './types';

export interface ChunkingOptions {
  chunkSize: number;
  chunkOverlap: number;
}

export function estimateTokenCount(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words * 1.33));
}

function splitIntoSentences(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  // Split at sentence boundaries or double newlines while keeping financial decimals (e.g. 24.3%) intact
  const parts = normalized.split(/(?<=[.!?])\s+(?=[A-Z0-9₹(])|\n{2,}/g);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/**
 * Sentence-aware recursive sliding window chunker for financial documents.
 * Preserves page numbers, section titles, and explicit overlap previews so users
 * can inspect how context carries across chunk boundaries.
 */
export function chunkDocument(
  doc: FinancialDocument,
  options: ChunkingOptions = { chunkSize: 550, chunkOverlap: 100 }
): DocumentChunk[] {
  const chunkSize = Math.max(150, Math.min(2000, options.chunkSize));
  const chunkOverlap = Math.max(0, Math.min(Math.floor(chunkSize * 0.6), options.chunkOverlap));

  const chunks: DocumentChunk[] = [];
  let globalIndex = 0;

  for (const page of doc.pages) {
    const sentences = splitIntoSentences(page.content);
    if (sentences.length === 0) continue;

    let currentSentences: string[] = [];
    let currentLen = 0;
    let previousTail = '';

    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];

      // Handle rare single sentences longer than chunkSize by hard-slicing cleanly on word boundaries
      if (sentence.length > chunkSize && currentSentences.length === 0) {
        let start = 0;
        while (start < sentence.length) {
          const end = Math.min(sentence.length, start + chunkSize);
          const slice = sentence.slice(start, end).trim();
          if (slice) {
            chunks.push({
              id: `${doc.id}-c${globalIndex + 1}`,
              documentId: doc.id,
              companyName: doc.companyName,
              ticker: doc.ticker,
              chunkIndex: globalIndex,
              pageNumber: page.pageNumber,
              sectionTitle: page.sectionTitle,
              text: slice,
              charCount: slice.length,
              estimatedTokens: estimateTokenCount(slice),
              overlapPreview: start > 0 ? slice.slice(0, Math.min(chunkOverlap, slice.length)) : '',
            });
            globalIndex++;
          }
          if (end >= sentence.length) break;
          start = Math.max(start + 1, end - chunkOverlap);
        }
        previousTail = '';
        continue;
      }

      const projectedLen = currentLen + (currentSentences.length > 0 ? 1 : 0) + sentence.length;

      if (projectedLen > chunkSize && currentSentences.length > 0) {
        const chunkText = currentSentences.join(' ').trim();
        chunks.push({
          id: `${doc.id}-c${globalIndex + 1}`,
          documentId: doc.id,
          companyName: doc.companyName,
          ticker: doc.ticker,
          chunkIndex: globalIndex,
          pageNumber: page.pageNumber,
          sectionTitle: page.sectionTitle,
          text: chunkText,
          charCount: chunkText.length,
          estimatedTokens: estimateTokenCount(chunkText),
          overlapPreview: previousTail,
        });
        globalIndex++;

        // Build overlap buffer from the end of currentSentences
        const overlapSentences: string[] = [];
        let overlapLen = 0;
        if (chunkOverlap > 0) {
          for (let j = currentSentences.length - 1; j >= 0; j--) {
            const candidate = currentSentences[j];
            if (overlapLen + candidate.length <= chunkOverlap || overlapSentences.length === 0) {
              if (candidate.length <= chunkOverlap * 1.4) {
                overlapSentences.unshift(candidate);
                overlapLen += candidate.length + 1;
              } else {
                const tailSlice = candidate.slice(-chunkOverlap).trim();
                overlapSentences.unshift(tailSlice);
                overlapLen = tailSlice.length;
                break;
              }
            } else {
              break;
            }
          }
        }

        previousTail = overlapSentences.join(' ').trim();
        currentSentences = [...overlapSentences, sentence];
        currentLen = currentSentences.join(' ').length;
      } else {
        currentSentences.push(sentence);
        currentLen = projectedLen;
      }
    }

    if (currentSentences.length > 0) {
      const chunkText = currentSentences.join(' ').trim();
      chunks.push({
        id: `${doc.id}-c${globalIndex + 1}`,
        documentId: doc.id,
        companyName: doc.companyName,
        ticker: doc.ticker,
        chunkIndex: globalIndex,
        pageNumber: page.pageNumber,
        sectionTitle: page.sectionTitle,
        text: chunkText,
        charCount: chunkText.length,
        estimatedTokens: estimateTokenCount(chunkText),
        overlapPreview: previousTail,
      });
      globalIndex++;
    }
  }

  return chunks;
}
