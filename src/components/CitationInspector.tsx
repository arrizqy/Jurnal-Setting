import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Search, Trash2 } from 'lucide-react';
import {
  detectAllCitations,
  formatInTextCitation,
  formatReference,
  getOrderedReferences,
  parseRawReferenceLine,
} from '../utils/citationEngine';
import type { FormattingStyle, ManuscriptDocument } from '../types/manuscript';

interface CitationInspectorProps {
  document: ManuscriptDocument;
  style: FormattingStyle;
  highlightedRefIndex: number | null;
  onHighlightRef: (refIndex: number | null) => void;
  onChange: (next: ManuscriptDocument) => void;
}

export const CitationInspector: React.FC<CitationInspectorProps> = ({
  document,
  style,
  highlightedRefIndex,
  onHighlightRef,
  onChange,
}) => {
  const [viewMode, setViewMode] = useState<'detected' | 'bibliography'>('detected');
  const [searchQuery, setSearchQuery] = useState('');
  const [newRefText, setNewRefText] = useState('');

  const detection = useMemo(() => detectAllCitations(document), [document]);
  const orderedRefs = useMemo(
    () => getOrderedReferences(document.references, style),
    [document.references, style]
  );

  const filteredRefs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orderedRefs;
    return orderedRefs.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.journal.toLowerCase().includes(q) ||
        r.authors.some((a) => a.family.toLowerCase().includes(q)) ||
        r.year.includes(q)
    );
  }, [orderedRefs, searchQuery]);

  const handleAddReference = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRefText.trim()) return;
    const nextIdx = document.references.length > 0 ? Math.max(...document.references.map((r) => r.index)) + 1 : 1;
    const parsed = parseRawReferenceLine(newRefText, nextIdx);
    parsed.index = nextIdx;
    onChange({
      ...document,
      references: [...document.references, parsed],
    });
    setNewRefText('');
    setViewMode('bibliography');
  };

  const handleDeleteRef = (refId: string) => {
    onChange({
      ...document,
      references: document.references.filter((r) => r.id !== refId),
    });
  };

  return (
    <div className="flex flex-col h-full">
      {/* Sub-navigation */}
      <div className="px-4 py-2.5 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode('detected')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'detected'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            Sitasi Terdeteksi ({detection.occurrences.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('bibliography')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'bibliography'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            Daftar Pustaka ({document.references.length})
          </button>
        </div>

        <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
          {detection.missingIndices.length === 0 ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" /> Sinkron
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" /> {detection.missingIndices.length} hilang
            </span>
          )}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4">
        {/* Alert for missing or uncited */}
        {(detection.missingIndices.length > 0 || detection.uncitedReferences.length > 0) && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
            {detection.missingIndices.length > 0 && (
              <p>
                <span className="font-semibold">Sitasi tanpa referensi:</span> Nomor{' '}
                {detection.missingIndices.join(', ')} dikutip di teks tetapi tidak ditemukan di Daftar Pustaka.
              </p>
            )}
            {detection.uncitedReferences.length > 0 && (
              <p>
                <span className="font-semibold">Referensi belum dikutip:</span>{' '}
                {detection.uncitedReferences.length} entri pustaka belum muncul di tubuh naskah (#
                {detection.uncitedReferences.map((r) => r.index).join(', #')}).
              </p>
            )}
          </div>
        )}

        {viewMode === 'detected' && (
          <div className="space-y-2.5">
            {detection.occurrences.length === 0 ? (
              <div className="p-6 text-center rounded-lg border border-slate-200 bg-white">
                <p className="text-sm font-medium text-slate-700">Belum ada sitasi terdeteksi</p>
                <p className="text-xs text-slate-500 mt-1">
                  Tambahkan sitasi seperti [1], (Author, 2021), atau {'{{cite:1}}'} di dalam paragraf.
                </p>
              </div>
            ) : (
              detection.occurrences.map((occ) => {
                const jgiOut = occ.refIndices.join(',');
                const ieeeOut = formatInTextCitation(occ.refIndices, document.references, 'ieee');
                const apaOut = formatInTextCitation(occ.refIndices, document.references, 'apa7');
                const activeIdx = occ.refIndices[0] ?? null;
                const isSelected = activeIdx !== null && highlightedRefIndex === activeIdx;

                return (
                  <button
                    key={occ.id}
                    type="button"
                    onClick={() => onHighlightRef(isSelected ? null : activeIdx)}
                    className={`w-full text-left rounded-lg border p-3 transition-colors ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/40'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1">
                      <span className="font-semibold text-slate-800 truncate">{occ.sectionHeading}</span>
                      <span className="font-mono-tabular text-[11px] text-slate-500 shrink-0">
                        Ref #{occ.refIndices.join(', ') || '?'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2 mb-2">...{occ.contextSnippet}...</p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 font-mono-tabular">
                      <span>JGI: ^{jgiOut}^</span>
                      <span aria-hidden="true">·</span>
                      <span>IEEE: {ieeeOut}</span>
                      <span aria-hidden="true">·</span>
                      <span>APA: {apaOut}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}

        {viewMode === 'bibliography' && (
          <div className="space-y-3">
            {/* Search & Quick Add */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Cari daftar pustaka"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari penulis, judul, jurnal, atau tahun..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>

            <form onSubmit={handleAddReference} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
              <label htmlFor="add-ref-input" className="block text-xs font-semibold text-slate-700">
                Tambah Referensi Otomatis (Paste format Vancouver, APA, atau IEEE)
              </label>
              <textarea
                id="add-ref-input"
                rows={2}
                value={newRefText}
                onChange={(e) => setNewRefText(e.target.value)}
                placeholder="Contoh: Smith J, Doe A. Effect of Anthocyanins on Metabolic Syndrome. J Nutr. 2024;15(2):45-52. https://doi.org/10.1000/xyz"
                className="w-full rounded border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> Parse & Tambahkan ke Pustaka
              </button>
            </form>

            <div className="space-y-2">
              {filteredRefs.map((ref, idx) => {
                const formatted = formatReference(ref, style, idx + 1);
                const isSelected = highlightedRefIndex === ref.index;
                return (
                  <div
                    key={ref.id}
                    onClick={() => onHighlightRef(isSelected ? null : ref.index)}
                    className={`rounded-lg border p-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/40'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs text-slate-800 leading-relaxed">
                        <span className="font-mono-tabular font-semibold text-indigo-700 mr-1.5">
                          #{ref.index}
                        </span>
                        {formatted.prefix && <span className="font-medium">{formatted.prefix}</span>}
                        <span>{formatted.beforeItalic}</span>
                        {formatted.italicPart && <span className="italic">{formatted.italicPart}</span>}
                        <span>{formatted.afterItalic}</span>
                        {formatted.doiLink && (
                          <span className="text-slate-500 break-all"> {formatted.doiLink}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Hapus referensi ${ref.index}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteRef(ref.id);
                        }}
                        className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                      <span>{ref.isPrimarySource ? 'Sumber Primer' : 'Sekunder / Laporan'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Tahun {ref.year}</span>
                      {ref.doi && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>DOI Terverifikasi</span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
