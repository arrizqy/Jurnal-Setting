import React, { useMemo, useState } from 'react';
import {
  Download,
  FileUp,
  Loader2,
  Users,
  ZoomIn,
  ZoomOut,
  FileText,
  Eye,
  ImagePlus,
} from 'lucide-react';
import { useCollaboration } from './hooks/useCollaboration';
import { PaperPreview } from './components/PaperPreview';
import { ManuscriptEditor } from './components/ManuscriptEditor';
import { CitationInspector } from './components/CitationInspector';
import { ComplianceAudit } from './components/ComplianceAudit';
import { UploadModal } from './components/UploadModal';
import { CollabDrawer } from './components/CollabDrawer';
import { LogoSettingsModal } from './components/LogoSettingsModal';
import { detectAllCitations } from './utils/citationEngine';
import type { FormattingStyle } from './types/manuscript';

type StudioTab = 'editor' | 'citations' | 'compliance' | 'github';

const STYLE_OPTIONS: Array<{ id: FormattingStyle; label: string; spec: string }> = [
  { id: 'jgi-submission', label: 'JGI (Naskah Kirim)', spec: 'A4 · Margin 2cm · TNR 11pt · Spasi 1.5 · Baris Bernomor' },
  { id: 'jgi-published', label: 'JGI (Layout Terbit)', spec: 'Sesuai PDF Vol. 14 No. 2 · Masthead · CC BY-SA' },
  { id: 'apa7', label: 'APA 7th Edition', spec: 'Letter · Margin 1in · Spasi 2.0 · (Author, Year) · Hanging Indent' },
  { id: 'ieee', label: 'IEEE (2 Kolom)', spec: 'Letter · 2 Kolom · TNR 10pt · Heading Romawi · Sitasi [1]' },
];

export default function App() {
  const initialRoom = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('room') || 'jgi-studio-main';
  }, []);

  const initialName = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('user') || 'Tim Peneliti';
  }, []);

  const collab = useCollaboration({
    initialRoomId: initialRoom,
    initialUserName: initialName,
  });

  const [activeTab, setActiveTab] = useState<StudioTab>('editor');
  const [previewMode, setPreviewMode] = useState<'formatted' | 'reference-pdf'>('formatted');
  const [zoom, setZoom] = useState(90);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isLogoOpen, setIsLogoOpen] = useState(false);
  const [isCollabOpen, setIsCollabOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [highlightedRefIndex, setHighlightedRefIndex] = useState<number | null>(null);

  const citationStats = useMemo(() => detectAllCitations(collab.document), [collab.document]);
  const activeStyleMeta = STYLE_OPTIONS.find((s) => s.id === collab.style) || STYLE_OPTIONS[0];

  const handleExportDocx = async () => {
    setExportError(null);
    setIsExporting(true);
    try {
      const res = await fetch('/api/export-docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document: collab.document,
          style: collab.style,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Gagal mengekspor file DOCX.');
      }

      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const fileMatch = disposition.match(/filename="([^"]+)"/);
      const fileName = fileMatch?.[1] || `manuscript-${collab.style}.docx`;

      const url = URL.createObjectURL(blob);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      window.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Ekspor Word gagal.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleSelectCitationInPreview = (refIndices: number[]) => {
    if (refIndices.length === 0) return;
    setHighlightedRefIndex(refIndices[0]);
    setActiveTab('citations');
    const targetEl = window.document.getElementById(`preview-ref-${refIndices[0]}`);
    targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-hidden">
      {/* Top Bar Contract: Zone 1 (Wordmark) — Zone 2 (Single-line Nav Links) — Zone 3 (Primary CTA) */}
      <header className="h-14 px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-4 sm:gap-8 shrink-0">
        <a
          href="/"
          className="font-display text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
        >
          ScholarForm
        </a>

        <nav aria-label="Navigasi Studio" className="hidden md:flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('editor')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'editor'
                ? 'border-indigo-700 text-slate-950'
                : 'border-transparent text-slate-600 hover:text-slate-950'
            }`}
          >
            Editor Naskah
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('citations')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'citations'
                ? 'border-indigo-700 text-slate-950'
                : 'border-transparent text-slate-600 hover:text-slate-950'
            }`}
          >
            Sitasi & Pustaka
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('compliance')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'compliance'
                ? 'border-indigo-700 text-slate-950'
                : 'border-transparent text-slate-600 hover:text-slate-950'
            }`}
          >
            Kepatuhan JGI
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('github')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'github'
                ? 'border-indigo-700 text-slate-950'
                : 'border-transparent text-slate-600 hover:text-slate-950'
            }`}
          >
            Referensi GitHub
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            disabled={isExporting}
            onClick={handleExportDocx}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 text-white text-xs font-semibold hover:bg-indigo-800 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            {isExporting ? 'Membuat DOCX...' : 'Ekspor DOCX'}
          </button>
        </div>
      </header>

      {/* Workspace Toolbar */}
      <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 max-w-full overflow-x-auto">
          <div
            role="group"
            aria-label="Pilih Standar Format Jurnal"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0"
          >
            {STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => collab.changeStyle(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  collab.style === opt.id
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <span className="hidden xl:inline text-xs text-slate-500 whitespace-nowrap">
            {activeStyleMeta.spec}
          </span>
        </div>

        <div className="flex items-center gap-2.5 max-w-full overflow-x-auto">
          <button
            type="button"
            onClick={() => setIsLogoOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <ImagePlus className="w-3.5 h-3.5 text-indigo-700" />
            Atur Logo
          </button>

          <button
            type="button"
            onClick={() => setIsUploadOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileUp className="w-3.5 h-3.5 text-indigo-700" />
            Unggah PDF / Word
          </button>

          <button
            type="button"
            onClick={() => setIsCollabOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Users className="w-3.5 h-3.5 text-indigo-700" />
            <span>Tim ({collab.collaborators.length} aktif)</span>
          </button>
        </div>
      </div>

      {/* Mobile Tab Selector */}
      <div className="flex md:hidden border-b border-slate-200 bg-white px-4 py-2 gap-2 overflow-x-auto">
        {(['editor', 'citations', 'compliance', 'github'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeTab === tab ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {tab === 'editor'
              ? 'Editor Naskah'
              : tab === 'citations'
                ? 'Sitasi & Pustaka'
                : tab === 'compliance'
                  ? 'Kepatuhan JGI'
                  : 'Referensi GitHub'}
          </button>
        ))}
      </div>

      {exportError && (
        <div className="px-6 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 flex items-center justify-between">
          <span>{exportError}</span>
          <button type="button" onClick={() => setExportError(null)} className="font-semibold underline">
            Tutup
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 lg:h-[calc(100vh-112px)]">
        {/* Left Pane: Structured Editor / Citations / Compliance */}
        <section
          aria-label="Panel Penyuntingan dan Inspeksi"
          className="lg:col-span-5 border-r border-slate-200 bg-slate-50 flex flex-col min-h-[480px] lg:min-h-0"
        >
          <div className="px-4 py-2 border-b border-slate-200 bg-white flex items-center justify-between text-xs text-slate-500 shrink-0">
            <span className="truncate font-medium text-slate-700">
              Sumber: {collab.document.sourceFileName || 'Naskah Aktif'}
            </span>
            <span className="tabular-nums whitespace-nowrap">
              {citationStats.occurrences.length} sitasi · {collab.document.references.length} pustaka
            </span>
          </div>

          {activeTab === 'editor' && (
            <ManuscriptEditor
              document={collab.document}
              onChange={collab.updateDocument}
              onFocusSection={collab.focusSection}
              onOpenLogoSettings={() => setIsLogoOpen(true)}
            />
          )}
          {activeTab === 'citations' && (
            <CitationInspector
              document={collab.document}
              style={collab.style}
              highlightedRefIndex={highlightedRefIndex}
              onHighlightRef={setHighlightedRefIndex}
              onChange={collab.updateDocument}
            />
          )}
          {(activeTab === 'compliance' || activeTab === 'github') && (
            <ComplianceAudit document={collab.document} style={collab.style} mode={activeTab} />
          )}
        </section>

        {/* Right Pane: Real-Time Paper Preview */}
        <section
          aria-label="Pratinjau Kertas Real-Time"
          className="lg:col-span-7 bg-slate-200/70 flex flex-col min-h-[540px] lg:min-h-0"
        >
          <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewMode('formatted')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  previewMode === 'formatted'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Eye className="w-3.5 h-3.5" /> Pratinjau Real-Time
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('reference-pdf')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                  previewMode === 'reference-pdf'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <FileText className="w-3.5 h-3.5" /> PDF Acuan JGI Asli
              </button>
            </div>

            {previewMode === 'formatted' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Perkecil pratinjau"
                  onClick={() => setZoom((z) => Math.max(65, z - 10))}
                  className="p-1 rounded text-slate-600 hover:bg-slate-100"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono-tabular text-xs text-slate-700 w-10 text-center">{zoom}%</span>
                <button
                  type="button"
                  aria-label="Perbesar pratinjau"
                  onClick={() => setZoom((z) => Math.min(115, z + 10))}
                  className="p-1 rounded text-slate-600 hover:bg-slate-100"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-auto studio-scroll">
            {previewMode === 'formatted' ? (
              <PaperPreview
                document={collab.document}
                style={collab.style}
                zoom={zoom}
                highlightedRefIndex={highlightedRefIndex}
                onSelectCitation={handleSelectCitationInPreview}
              />
            ) : (
              <div className="h-full min-h-[600px] p-4">
                <iframe
                  title="PDF Acuan Jurnal Gizi Indonesia"
                  src="/assets/aistudio/76659-286918-1-PB_d1985bc0.pdf"
                  className="w-full h-full min-h-[680px] rounded-lg border border-slate-300 bg-white"
                />
              </div>
            )}
          </div>
        </section>
      </main>

      <UploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onDocumentLoaded={(doc) => {
          collab.updateDocument(doc);
          setActiveTab('citations');
        }}
      />

      <LogoSettingsModal
        isOpen={isLogoOpen}
        onClose={() => setIsLogoOpen(false)}
        document={collab.document}
        onChange={collab.updateDocument}
      />

      <CollabDrawer
        isOpen={isCollabOpen}
        onClose={() => setIsCollabOpen(false)}
        roomId={collab.roomId}
        userName={collab.userName}
        status={collab.status}
        collaborators={collab.collaborators}
        comments={collab.comments}
        sections={collab.document.sections}
        onChangeRoom={collab.setRoomId}
        onChangeUserName={collab.setUserName}
        onAddComment={collab.addComment}
        onToggleComment={collab.toggleComment}
      />
    </div>
  );
}
