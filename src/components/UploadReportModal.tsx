import React, { useState } from 'react';
import { FileUp, X } from 'lucide-react';
import type { FinancialDocument } from '../rag/types';

interface UploadReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUploaded: (doc: FinancialDocument & { chunkCount: number }) => void;
}

export function UploadReportModal({ isOpen, onClose, onUploaded }: UploadReportModalProps) {
  const [companyName, setCompanyName] = useState('');
  const [ticker, setTicker] = useState('');
  const [fiscalYear, setFiscalYear] = useState('FY 2024-25');
  const [sector, setSector] = useState('');
  const [inputMode, setInputMode] = useState<'pdf' | 'text'>('pdf');
  const [rawText, setRawText] = useState('');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [pdfBase64, setPdfBase64] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setError(null);
    if (!file) {
      setSelectedFileName('');
      setPdfBase64('');
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please select a valid PDF file.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('PDF must be under 10 MB.');
      return;
    }
    setSelectedFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPdfBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!companyName.trim() || !ticker.trim()) {
      setError('Company name and NSE/BSE ticker are required.');
      return;
    }
    if (inputMode === 'pdf' && !pdfBase64) {
      setError('Please choose a PDF file to extract and index.');
      return;
    }
    if (inputMode === 'text' && rawText.trim().length < 40) {
      setError('Please paste at least 40 characters of report text.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/documents/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: companyName.trim(),
          ticker: ticker.trim().toUpperCase(),
          fiscalYear: fiscalYear.trim(),
          sector: sector.trim() || 'Indian Listed Equity',
          pdfBase64: inputMode === 'pdf' ? pdfBase64 : undefined,
          rawText: inputMode === 'text' ? rawText.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to index report.');
      }
      onUploaded(data.document);
      setCompanyName('');
      setTicker('');
      setSector('');
      setRawText('');
      setSelectedFileName('');
      setPdfBase64('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-dialog-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="upload-dialog-title" className="text-base font-semibold text-slate-900">
            Index Annual Report or Filing
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload modal"
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="upload-company" className="block text-xs font-medium text-slate-700">
                Company Name
              </label>
              <input
                id="upload-company"
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Infosys Ltd."
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="upload-ticker" className="block text-xs font-medium text-slate-700">
                NSE Ticker
              </label>
              <input
                id="upload-ticker"
                type="text"
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
                placeholder="e.g. INFY"
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="upload-fy" className="block text-xs font-medium text-slate-700">
                Fiscal Year
              </label>
              <input
                id="upload-fy"
                type="text"
                value={fiscalYear}
                onChange={(e) => setFiscalYear(e.target.value)}
                placeholder="FY 2024-25"
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="upload-sector" className="block text-xs font-medium text-slate-700">
                Sector (Optional)
              </label>
              <input
                id="upload-sector"
                type="text"
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                placeholder="e.g. IT Services"
                className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center gap-1 rounded-md bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setInputMode('pdf')}
                className={`flex-1 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  inputMode === 'pdf'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Upload PDF File
              </button>
              <button
                type="button"
                onClick={() => setInputMode('text')}
                className={`flex-1 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  inputMode === 'text'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Paste Report Excerpt
              </button>
            </div>

            {inputMode === 'pdf' ? (
              <label
                htmlFor="pdf-file-input"
                className="flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition-colors hover:border-emerald-700 hover:bg-slate-100/70"
              >
                <FileUp className="mb-2 h-5 w-5 text-slate-500" />
                <span className="text-sm font-medium text-slate-800">
                  {selectedFileName || 'Choose an annual report PDF'}
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  Server extracts text page-by-page using unpdf (up to 10 MB)
                </span>
                <input
                  id="pdf-file-input"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            ) : (
              <div>
                <label htmlFor="raw-report-text" className="sr-only">
                  Report Excerpt Text
                </label>
                <textarea
                  id="raw-report-text"
                  rows={5}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste paragraphs from MD&A, Balance Sheet notes, or earnings transcripts..."
                  className="w-full rounded-md border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-md bg-emerald-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap"
            >
              {isSubmitting ? 'Extracting & Indexing...' : 'Index Document'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
