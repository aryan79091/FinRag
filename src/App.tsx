import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  FileText,
  FileUp,
  Layers,
  MessageSquareText,
} from 'lucide-react';
import { SEED_DOCUMENTS } from './data/annualReports';
import { PipelineLabView } from './components/PipelineLabView';
import { QAAgentView } from './components/QAAgentView';
import { RetrievalEvalView } from './components/RetrievalEvalView';
import { UploadReportModal } from './components/UploadReportModal';
import type { FinancialDocument } from './rag/types';

type WorkspaceTab = 'qa' | 'pipeline' | 'eval';

const TAB_CONFIG: Array<{
  id: WorkspaceTab;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'qa', label: 'Q&A Agent', breadcrumb: 'Financial Q&A Agent', icon: MessageSquareText },
  { id: 'pipeline', label: 'Pipeline Lab', breadcrumb: 'Chunking & Vector Lab', icon: Layers },
  { id: 'eval', label: 'Retrieval Eval', breadcrumb: 'Retrieval Quality Suite', icon: BarChart3 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('qa');
  const [documents, setDocuments] = useState<Array<FinancialDocument & { chunkCount?: number }>>(
    SEED_DOCUMENTS
  );
  const [selectedDocId, setSelectedDocId] = useState<string>('tcs-fy25');
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/documents')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.documents) {
          setDocuments(data.documents);
        }
      })
      .catch(() => {
        // Keep seeded documents if initial fetch fails
      });
    return () => {
      active = false;
    };
  }, []);

  const currentTabMeta = TAB_CONFIG.find((t) => t.id === activeTab) ?? TAB_CONFIG[0];

  const handleUploaded = (newDoc: FinancialDocument & { chunkCount: number }) => {
    setDocuments((prev) => [newDoc, ...prev]);
    setSelectedDocId(newDoc.id);
    setActiveTab('qa');
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 lg:flex-row">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden w-[264px] shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-200 px-5 py-4">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            FinRAG Studio
          </span>
        </div>

        <nav aria-label="Primary Workspace" className="space-y-1 p-3">
          {TAB_CONFIG.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-emerald-800' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Indexed Annual Reports List */}
        <div className="mt-2 flex-1 overflow-y-auto border-t border-slate-100 p-3">
          <div className="px-2 py-1.5 text-xs font-semibold text-slate-500">
            Indexed Reports ({documents.length})
          </div>
          <div className="mt-1 space-y-1">
            {documents.map((doc) => {
              const isSelected = selectedDocId === doc.id;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => {
                    setSelectedDocId(doc.id);
                    if (activeTab === 'eval') {
                      setActiveTab('qa');
                    }
                  }}
                  className={`w-full rounded-md px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-900">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      {doc.ticker}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {doc.pages.length}p
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-500">
                    {doc.companyName}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Context Bar */}
        <header className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="font-display font-bold text-slate-900 lg:hidden whitespace-nowrap">
              FinRAG Studio
            </span>
            <span className="text-slate-300 lg:hidden" aria-hidden="true">
              /
            </span>
            <h1 className="truncate font-display text-sm font-semibold text-slate-900 sm:text-base">
              {currentTabMeta.breadcrumb}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setIsUploadOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 sm:gap-2 sm:px-3.5 sm:py-2"
          >
            <FileUp className="h-3.5 w-3.5 text-emerald-800" />
            <span className="hidden sm:inline">Upload Report PDF</span>
            <span className="sm:hidden">Upload PDF</span>
          </button>
        </header>

        {/* Mobile Navigation Strip */}
        <nav
          aria-label="Mobile Workspace Navigation"
          className="flex items-center justify-between gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 lg:hidden"
        >
          {TAB_CONFIG.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Workspace Viewport */}
        <main className="mx-auto w-full max-w-[1180px] flex-1 p-4 sm:p-6">
          {activeTab === 'qa' && (
            <QAAgentView
              documents={documents}
              selectedDocId={selectedDocId}
              onSelectDocId={setSelectedDocId}
            />
          )}
          {activeTab === 'pipeline' && (
            <PipelineLabView
              documents={documents}
              selectedDocId={selectedDocId}
              onSelectDocId={setSelectedDocId}
            />
          )}
          {activeTab === 'eval' && <RetrievalEvalView documents={documents} />}
        </main>
      </div>

      <UploadReportModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onUploaded={handleUploaded}
      />
    </div>
  );
}
