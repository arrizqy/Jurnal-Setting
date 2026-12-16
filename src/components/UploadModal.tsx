import React, { useRef, useState } from 'react';
import { FileText, FileUp, Loader2, Sparkles, X } from 'lucide-react';
import {
  extractWordInBrowser,
  structureManuscriptDeterministically,
} from '../utils/manuscriptParser.ts';
import type { ManuscriptDocument } from '../types/manuscript.ts';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDocumentLoaded: (doc: ManuscriptDocument) => void;
}

async function parseJsonSafely(res: Response): Promise<Record<string, any>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, any>;
  } catch {
    throw new Error(
      res.ok
        ? 'Respons server tidak valid.'
        : `Server mengembalikan status ${res.status}.`
    );
  }
}

function isWordFileName(lowerName: string): boolean {
  return (
    lowerName.endsWith('.docx') ||
    lowerName.endsWith('.doc') ||
    lowerName.endsWith('.docm') ||
    lowerName.endsWith('.rtf')
  );
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Waktu tunggu server habis. Silakan coba lagi.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export const UploadModal: React.FC<UploadModalProps> = ({ isOpen, onClose, onDocumentLoaded }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [useSmartAi, setUseSmartAi] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const processFile = async (file: File) => {
    setErrorMsg(null);
    const lowerName = file.name.toLowerCase();
    const isPdf = lowerName.endsWith('.pdf');
    const isWord = isWordFileName(lowerName);

    if (!isPdf && !isWord) {
      setErrorMsg('Format file tidak didukung. Pilih file .pdf, .docx, .doc, atau .rtf.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setErrorMsg('Ukuran file melebihi batas maksimal 20 MB.');
      return;
    }

    setIsLoading(true);
    try {
      let loadedDoc: ManuscriptDocument | null = null;
      let serverErrorMsg: string | null = null;

      // Fast path: parse Word files directly in browser when Smart AI is off (avoids slow multi-MB upload wait)
      if (isWord && !useSmartAi) {
        try {
          const buf = await file.arrayBuffer();
          const extracted = await extractWordInBrowser(buf, file.name);
          if (extracted.text.trim()) {
            loadedDoc = structureManuscriptDeterministically(
              extracted.text,
              file.name,
              extracted.tables
            );
          }
        } catch {
          // Fall back to server extraction below
        }
      }

      if (!loadedDoc) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('useSmartAi', String(useSmartAi));

        try {
          const res = await fetchWithTimeout(
            '/api/upload',
            { method: 'POST', body: formData },
            useSmartAi ? 28000 : 18000
          );
          const data = await parseJsonSafely(res);
          if (res.ok && data.document) {
            loadedDoc = data.document as ManuscriptDocument;
          } else {
            serverErrorMsg = data.error || `Gagal membaca file (HTTP ${res.status}).`;
          }
        } catch (fetchErr) {
          serverErrorMsg = fetchErr instanceof Error ? fetchErr.message : 'Gagal menghubungi server.';
        }
      }

      // Second chance browser extraction for Word if server upload failed while Smart AI was enabled
      if (!loadedDoc && isWord && useSmartAi) {
        try {
          const buf = await file.arrayBuffer();
          const extracted = await extractWordInBrowser(buf, file.name);
          if (extracted.text.trim()) {
            loadedDoc = structureManuscriptDeterministically(
              extracted.text,
              file.name,
              extracted.tables
            );
          }
        } catch (localErr) {
          if (!serverErrorMsg) {
            serverErrorMsg = localErr instanceof Error ? localErr.message : 'Gagal membaca file Word.';
          }
        }
      }

      if (!loadedDoc) {
        throw new Error(serverErrorMsg || 'Gagal membaca file.');
      }

      onDocumentLoaded(loadedDoc);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat mengunggah.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleParseReferencePdf = async () => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const res = await fetchWithTimeout('/api/parse-sample-pdf', { method: 'POST' }, 20000);
      const data = await parseJsonSafely(res);
      if (!res.ok) throw new Error(data.error || `Gagal mengurai PDF acuan (HTTP ${res.status}).`);
      onDocumentLoaded(data.document);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses PDF acuan.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 id="upload-modal-title" className="text-base font-semibold text-slate-900">
            Unggah Naskah Ilmiah (PDF atau Word)
          </h2>
          <button
            type="button"
            aria-label="Tutup dialog unggah"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) processFile(f);
            }}
            className={`rounded-lg border-2 border-dashed p-7 text-center transition-colors ${
              isDragging ? 'border-indigo-600 bg-indigo-50/40' : 'border-slate-300 bg-slate-50/70'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.doc,.docm,.rtf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) processFile(f);
                e.target.value = '';
              }}
            />

            {isLoading ? (
              <div className="flex flex-col items-center gap-2 py-2">
                <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
                <p className="text-sm font-medium text-slate-800">Mengekstrak struktur, tabel & sitasi...</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2.5">
                <FileUp className="w-8 h-8 text-indigo-600" />
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Seret & lepas file <span className="font-semibold">.pdf</span> atau{' '}
                    <span className="font-semibold">.docx</span> di sini
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Sistem akan mendeteksi judul, abstrak, bab, tabel, dan daftar pustaka secara otomatis.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-1 px-4 py-2 rounded-lg bg-indigo-700 text-white text-xs font-medium hover:bg-indigo-800 transition-colors"
                >
                  Pilih File dari Komputer
                </button>
              </div>
            )}
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-white cursor-pointer">
            <input
              type="checkbox"
              checked={useSmartAi}
              onChange={(e) => setUseSmartAi(e.target.checked)}
              className="mt-0.5"
            />
            <div className="text-xs">
              <span className="font-semibold text-slate-800 inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> Gunakan Ekstraksi Cerdas (Opsional)
              </span>
              <p className="text-slate-500 mt-0.5">
                Merapikan metadata penulis dan abstrak otomatis bila format PDF sumber tidak beraturan.
              </p>
            </div>
          </label>

          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {errorMsg}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">Atau uji ekstraksi PDF langsung:</span>
            <button
              type="button"
              disabled={isLoading}
              onClick={handleParseReferencePdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-700" /> Ekstrak Ulang PDF Acuan JGI
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
