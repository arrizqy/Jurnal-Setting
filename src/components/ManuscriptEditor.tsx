import React, { useState } from 'react';
import { Plus, Trash2, BookMarked } from 'lucide-react';
import type { ManuscriptDocument } from '../types/manuscript';

interface ManuscriptEditorProps {
  document: ManuscriptDocument;
  onChange: (next: ManuscriptDocument) => void;
  onFocusSection: (sectionId: string) => void;
  onOpenLogoSettings: () => void;
}

export const ManuscriptEditor: React.FC<ManuscriptEditorProps> = ({
  document,
  onChange,
  onFocusSection,
  onOpenLogoSettings,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'metadata' | 'sections' | 'tables'>('sections');

  const updateTitle = (title: string) => {
    onChange({
      ...document,
      title,
      runningHead: title.toUpperCase().slice(0, 48),
    });
  };

  const updateParagraph = (secId: string, pIdx: number, value: string) => {
    onChange({
      ...document,
      sections: document.sections.map((sec) =>
        sec.id === secId
          ? { ...sec, paragraphs: sec.paragraphs.map((p, i) => (i === pIdx ? value : p)) }
          : sec
      ),
    });
  };

  const insertCitationToken = (secId: string, pIdx: number, refIndex: number) => {
    const sec = document.sections.find((s) => s.id === secId);
    if (!sec) return;
    const current = sec.paragraphs[pIdx] || '';
    const updated = current.endsWith('.')
      ? `${current}{{cite:${refIndex}}}`
      : `${current} {{cite:${refIndex}}}`;
    updateParagraph(secId, pIdx, updated);
  };

  const addSection = () => {
    const newId = `sec-${Date.now()}`;
    onChange({
      ...document,
      sections: [
        ...document.sections,
        {
          id: newId,
          heading: 'NEW SECTION',
          level: 1,
          paragraphs: ['Tulis isi bagian baru di sini...'],
        },
      ],
    });
  };

  const removeSection = (secId: string) => {
    onChange({
      ...document,
      sections: document.sections.filter((s) => s.id !== secId),
    });
  };

  return (
    <div className="flex flex-col h-full">
      {/* Sub-navigation tabs */}
      <div className="px-4 py-2.5 border-b border-slate-200 bg-white flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setActiveSubTab('sections')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubTab === 'sections'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          Isi Naskah ({document.sections.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('metadata')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubTab === 'metadata'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          Judul, Penulis & Abstrak
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('tables')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
            activeSubTab === 'tables'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          Tabel ({document.tables.length})
        </button>
      </div>

      {/* Scrollable Editor Body */}
      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-5">
        {activeSubTab === 'metadata' && (
          <div className="space-y-5">
            <div className="rounded-lg border border-slate-200 bg-white p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {document.journalMeta.logoDataUrl ? (
                  <img
                    src={document.journalMeta.logoDataUrl}
                    alt="Logo jurnal"
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 object-contain rounded border border-slate-200 p-0.5 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded border border-dashed border-slate-300 flex items-center justify-center text-[11px] font-semibold text-slate-400 shrink-0">
                    Logo
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {document.journalMeta.journalName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {document.journalMeta.logoDataUrl
                      ? 'Logo aktif pada pratinjau & DOCX'
                      : 'Tambahkan logo jurnal atau institusi'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenLogoSettings}
                className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
              >
                Atur Logo
              </button>
            </div>

            <div>
              <label htmlFor="manuscript-title" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Judul Naskah (JGI maksimal 16 kata, Sentence case)
              </label>
              <textarea
                id="manuscript-title"
                rows={2}
                value={document.title}
                onChange={(e) => updateTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {document.title.trim().split(/\s+/).filter(Boolean).length} kata
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700">Daftar Penulis (Tanpa Gelar Akademik)</span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...document,
                      authors: [
                        ...document.authors,
                        {
                          id: `auth-${Date.now()}`,
                          name: 'Penulis Baru',
                          affiliation: document.authors[0]?.affiliation || 'Department of Nutrition',
                          isCorresponding: false,
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah Penulis
                </button>
              </div>
              <div className="space-y-2">
                {document.authors.map((auth, idx) => (
                  <div key={auth.id} className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Nama Penulis ${idx + 1}`}
                        value={auth.name}
                        onChange={(e) =>
                          onChange({
                            ...document,
                            authors: document.authors.map((a) =>
                              a.id === auth.id ? { ...a, name: e.target.value } : a
                            ),
                          })
                        }
                        className="flex-1 rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                      />
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 whitespace-nowrap shrink-0">
                        <input
                          type="checkbox"
                          checked={auth.isCorresponding}
                          onChange={(e) =>
                            onChange({
                              ...document,
                              authors: document.authors.map((a) => ({
                                ...a,
                                isCorresponding: a.id === auth.id ? e.target.checked : false,
                              })),
                            })
                          }
                        />
                        Korespondensi
                      </label>
                    </div>
                    <input
                      type="text"
                      aria-label={`Afiliasi Penulis ${idx + 1}`}
                      value={auth.affiliation}
                      onChange={(e) =>
                        onChange({
                          ...document,
                          authors: document.authors.map((a) =>
                            a.id === auth.id ? { ...a, affiliation: e.target.value } : a
                          ),
                        })
                      }
                      placeholder="Program Studi, Fakultas, Universitas, Kota, Negara"
                      className="w-full rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-700 focus:border-indigo-600 focus:outline-none"
                    />
                    {auth.isCorresponding && (
                      <input
                        type="email"
                        aria-label="Email Korespondensi"
                        value={auth.email || ''}
                        onChange={(e) =>
                          onChange({
                            ...document,
                            authors: document.authors.map((a) =>
                              a.id === auth.id ? { ...a, email: e.target.value } : a
                            ),
                          })
                        }
                        placeholder="email@universitas.ac.id"
                        className="w-full rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-700 focus:border-indigo-600 focus:outline-none"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-200">
              <span className="block text-xs font-semibold text-slate-700">Abstrak Terstruktur (IMRAD)</span>
              {(['background', 'objective', 'method', 'results', 'conclusion'] as const).map((field) => (
                <div key={field}>
                  <label htmlFor={`abs-${field}`} className="block text-xs font-medium text-slate-600 capitalize mb-1">
                    {field}
                  </label>
                  <textarea
                    id={`abs-${field}`}
                    rows={2}
                    value={document.abstract[field]}
                    onChange={(e) =>
                      onChange({
                        ...document,
                        abstract: { ...document.abstract, [field]: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                </div>
              ))}
              <div>
                <label htmlFor="abs-keywords" className="block text-xs font-medium text-slate-600 mb-1">
                  Kata Kunci (pisahkan dengan titik koma ;)
                </label>
                <input
                  id="abs-keywords"
                  type="text"
                  value={document.abstract.keywords.join('; ')}
                  onChange={(e) =>
                    onChange({
                      ...document,
                      abstract: {
                        ...document.abstract,
                        keywords: e.target.value
                          .split(';')
                          .map((k) => k.trim())
                          .filter(Boolean),
                      },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {activeSubTab === 'sections' && (
          <div className="space-y-4">
            <p className="text-xs text-slate-500">
              Gunakan token <code className="font-mono-tabular bg-slate-100 px-1 py-0.5 rounded">{'{{cite:1}}'}</code> atau
              sitasi <code className="font-mono-tabular bg-slate-100 px-1 py-0.5 rounded">[1]</code> untuk konversi otomatis
              antara JGI, APA 7th, dan IEEE.
            </p>

            {document.sections.map((sec) => (
              <div
                key={sec.id}
                className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5"
                onFocus={() => onFocusSection(sec.id)}
              >
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Level heading ${sec.heading}`}
                    value={sec.level}
                    onChange={(e) =>
                      onChange({
                        ...document,
                        sections: document.sections.map((s) =>
                          s.id === sec.id ? { ...s, level: Number(e.target.value) as 1 | 2 } : s
                        ),
                      })
                    }
                    className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 bg-slate-50"
                  >
                    <option value={1}>H1 Utama</option>
                    <option value={2}>H2 Sub-bab</option>
                  </select>
                  <input
                    type="text"
                    aria-label={`Judul Bagian ${sec.heading}`}
                    value={sec.heading}
                    onChange={(e) =>
                      onChange({
                        ...document,
                        sections: document.sections.map((s) =>
                          s.id === sec.id ? { ...s, heading: e.target.value } : s
                        ),
                      })
                    }
                    className="flex-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-900 focus:border-indigo-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={`Hapus bagian ${sec.heading}`}
                    onClick={() => removeSection(sec.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {sec.paragraphs.map((p, pIdx) => (
                  <div key={pIdx} className="space-y-1">
                    <textarea
                      aria-label={`${sec.heading} paragraf ${pIdx + 1}`}
                      rows={Math.min(7, Math.max(3, Math.ceil(p.length / 85)))}
                      value={p}
                      onChange={(e) => updateParagraph(sec.id, pIdx, e.target.value)}
                      className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-800 focus:border-indigo-600 focus:outline-none"
                    />
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="tabular-nums">{p.split(/\s+/).filter(Boolean).length} kata</span>
                      {document.references.length > 0 && (
                        <button
                          type="button"
                          onClick={() => insertCitationToken(sec.id, pIdx, 1)}
                          className="inline-flex items-center gap-1 text-indigo-700 hover:text-indigo-900 font-medium"
                        >
                          <BookMarked className="w-3 h-3" /> Sisipkan Sitasi [1]
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...document,
                      sections: document.sections.map((s) =>
                        s.id === sec.id ? { ...s, paragraphs: [...s.paragraphs, ''] } : s
                      ),
                    })
                  }
                  className="text-xs font-medium text-slate-600 hover:text-indigo-700"
                >
                  + Tambah Paragraf
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={addSection}
              className="w-full py-2.5 rounded-lg border border-dashed border-slate-300 text-xs font-medium text-slate-700 hover:border-indigo-500 hover:text-indigo-700 transition-colors flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Bagian Baru
            </button>
          </div>
        )}

        {activeSubTab === 'tables' && (
          <div className="space-y-4">
            {document.tables.length === 0 ? (
              <div className="p-6 text-center rounded-lg border border-slate-200 bg-white">
                <p className="text-sm font-medium text-slate-700">Belum ada tabel terdeteksi</p>
                <p className="text-xs text-slate-500 mt-1">
                  Unggah file Word (.docx) yang berisi tabel atau gunakan naskah acuan JGI.
                </p>
              </div>
            ) : (
              document.tables.map((tbl) => (
                <div key={tbl.id} className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      Table {tbl.number}. {tbl.title}
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {tbl.rows.length} baris · {tbl.headers.length} kolom
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-y border-slate-300 bg-slate-50">
                          {tbl.headers.map((h, i) => (
                            <th key={i} className="py-1.5 px-2 text-left font-semibold text-slate-700">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {tbl.rows.map((r, rIdx) => (
                          <tr key={rIdx} className="border-b border-slate-100">
                            {r.map((cell, cIdx) => (
                              <td key={cIdx} className="py-1 px-2 text-slate-700">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
