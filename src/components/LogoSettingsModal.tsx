import React, { useRef, useState } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import type { ManuscriptDocument } from '../types/manuscript';

interface LogoSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: ManuscriptDocument;
  onChange: (next: ManuscriptDocument) => void;
}

async function fileToRasterDataUrl(file: File): Promise<string> {
  const needsPngConversion =
    file.type === 'image/svg+xml' ||
    file.type === 'image/webp' ||
    file.name.toLowerCase().endsWith('.svg') ||
    file.name.toLowerCase().endsWith('.webp');

  if (needsPngConversion) {
    const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
    let svgBlob: Blob | null = null;
    if (isSvg) {
      let svgText = await file.text();
      if (!/xmlns=/.test(svgText)) {
        svgText = svgText.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      }
      svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    }
    const url = svgBlob ? URL.createObjectURL(svgBlob) : URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        el.src = url;
      });
      const maxDim = 256;
      const w = img.naturalWidth || maxDim;
      const h = img.naturalHeight || maxDim;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.max(64, Math.round(w * scale));
      canvas.height = Math.max(64, Math.round(h * scale));
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

export const LogoSettingsModal: React.FC<LogoSettingsModalProps> = ({
  isOpen,
  onClose,
  document,
  onChange,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const meta = document.journalMeta;
  const logoPosition = meta.logoPosition || 'left';
  const logoSize = meta.logoSize || 'md';
  const logoPlacement = meta.logoPlacement || 'all';

  const updateMeta = (patch: Partial<ManuscriptDocument['journalMeta']>) => {
    onChange({
      ...document,
      journalMeta: {
        ...document.journalMeta,
        ...patch,
      },
    });
  };

  const handleFileChange = async (file: File) => {
    setErrorMsg(null);
    const hasImageExt = /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);
    if (!file.type.startsWith('image/') && !hasImageExt) {
      setErrorMsg('Pilih file gambar (.png, .jpg, .webp, atau .svg).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('Ukuran logo maksimal 2 MB.');
      return;
    }
    try {
      const dataUrl = await fileToRasterDataUrl(file);
      updateMeta({ logoDataUrl: dataUrl });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses logo.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="logo-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h2 id="logo-modal-title" className="text-base font-semibold text-slate-900">
            Pengaturan Logo Jurnal & Institusi
          </h2>
          <button
            type="button"
            aria-label="Tutup pengaturan logo"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileChange(f);
              e.target.value = '';
            }}
          />

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {meta.logoDataUrl ? (
                <img
                  src={meta.logoDataUrl}
                  alt="Logo jurnal terunggah"
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 object-contain rounded border border-slate-200 bg-white p-1 shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded border border-dashed border-slate-300 bg-white flex items-center justify-center text-xs font-semibold text-slate-400 shrink-0">
                  JGI
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900">
                  {meta.logoDataUrl ? 'Logo Kustom Aktif' : 'Belum Ada Logo Kustom'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tampil di pratinjau & disematkan otomatis ke file Word (.docx).
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-700 text-white text-xs font-medium hover:bg-indigo-800 transition-colors"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {meta.logoDataUrl ? 'Ganti' : 'Unggah'}
              </button>
              {meta.logoDataUrl && (
                <button
                  type="button"
                  aria-label="Hapus logo"
                  onClick={() => updateMeta({ logoDataUrl: undefined })}
                  className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-500 hover:text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {errorMsg}
            </div>
          )}

          <div>
            <label htmlFor="logo-journal-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Jurnal / Header Institusi
            </label>
            <input
              id="logo-journal-name"
              type="text"
              value={meta.journalName}
              onChange={(e) => updateMeta({ journalName: e.target.value })}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="logo-position" className="block text-xs font-semibold text-slate-700 mb-1">
                Posisi Logo
              </label>
              <select
                id="logo-position"
                value={logoPosition}
                onChange={(e) => updateMeta({ logoPosition: e.target.value as 'left' | 'center' | 'right' })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="left">Rata Kiri</option>
                <option value="center">Tengah</option>
                <option value="right">Rata Kanan</option>
              </select>
            </div>

            <div>
              <label htmlFor="logo-size" className="block text-xs font-semibold text-slate-700 mb-1">
                Ukuran Logo
              </label>
              <select
                id="logo-size"
                value={logoSize}
                onChange={(e) => updateMeta({ logoSize: e.target.value as 'sm' | 'md' | 'lg' })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="sm">Kecil (36 px)</option>
                <option value="md">Sedang (52 px)</option>
                <option value="lg">Besar (68 px)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="logo-placement" className="block text-xs font-semibold text-slate-700 mb-1">
              Terapkan ke Template
            </label>
            <select
              id="logo-placement"
              value={logoPlacement}
              onChange={(e) => updateMeta({ logoPlacement: e.target.value as 'all' | 'jgi-only' })}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            >
              <option value="all">Semua Template (JGI, APA 7th, IEEE)</option>
              <option value="jgi-only">Khusus Template JGI UNDIP</option>
            </select>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
