import React, { useMemo } from 'react';
import { CheckCircle2, AlertCircle, XCircle, ExternalLink } from 'lucide-react';
import { auditCompliance } from '../utils/citationEngine';
import type { FormattingStyle, ManuscriptDocument } from '../types/manuscript';

interface ComplianceAuditProps {
  document: ManuscriptDocument;
  style: FormattingStyle;
  mode: 'compliance' | 'github';
}

const GITHUB_STACK = [
  {
    repo: 'dolanmiu/docx',
    role: 'Generator File Word (.docx)',
    detail:
      'Menghasilkan dokumen Word terstruktur dengan section A4/Letter, margin presisi 2 cm / 1 in, penomoran baris margin kiri, layout 2 kolom IEEE, tabel akademik 3-garis, serta indentasi menggantung APA.',
    url: 'https://github.com/dolanmiu/docx',
  },
  {
    repo: 'mwilliamson/mammoth.js',
    role: 'Ekstraktor Dokumen Word (.docx)',
    detail:
      'Membaca unggahan naskah Word peneliti menjadi teks bersih dan struktur HTML tabel sehingga hierarki bagian dan tabel terimpor otomatis.',
    url: 'https://github.com/mwilliamson/mammoth.js',
  },
  {
    repo: 'mozilla/pdf.js (pdfjs-dist)',
    role: 'Ekstraktor Naskah PDF',
    detail:
      'Mengekstrak lapisan teks baris-demi-baris dari file PDF ilmiah (termasuk PDF acuan Jurnal Gizi Indonesia UNDIP) secara deterministik di sisi server.',
    url: 'https://github.com/mozilla/pdf.js',
  },
  {
    repo: 'citation-js / CSL Engine',
    role: 'Standarisasi Sitasi APA, IEEE & Vancouver',
    detail:
      'Pola konversi CSL-JSON yang menginspirasi detektor sitasi otomatis untuk menyinkronkan sitasi teks (^1^, [1], (Author, Year)) dengan daftar pustaka.',
    url: 'https://github.com/citation-js/citation-js',
  },
  {
    repo: 'websockets/ws',
    role: 'Sinkronisasi Kolaborasi Tim Real-Time',
    detail:
      'Menjalankan ruang kolaborasi multi-pengguna di server Express untuk menyinkronkan suntingan naskah, perubahan gaya template, kehadiran rekan tim, dan komentar tinjauan.',
    url: 'https://github.com/websockets/ws',
  },
];

export const ComplianceAudit: React.FC<ComplianceAuditProps> = ({ document, style, mode }) => {
  const checks = useMemo(() => auditCompliance(document, style), [document, style]);
  const passCount = checks.filter((c) => c.severity === 'pass').length;

  if (mode === 'github') {
    return (
      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Referensi Pustaka Open-Source GitHub yang Digunakan
          </h2>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Arsitektur aplikasi ini memadukan pustaka TypeScript/Node.js teruji dari GitHub untuk mengurai PDF/DOCX,
            mengonversi sitasi APA/IEEE/Vancouver, menghasilkan file Word siap kirim, dan menyinkronkan kolaborasi tim.
          </p>
        </div>

        <div className="space-y-2.5">
          {GITHUB_STACK.map((item) => (
            <div key={item.repo} className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tabular text-xs font-semibold text-indigo-700">{item.repo}</span>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap"
                >
                  GitHub <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <p className="text-xs font-semibold text-slate-800">{item.role}</p>
              <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Audit Pedoman Penulisan Jurnal</h2>
          <span className="font-mono-tabular text-xs font-semibold text-indigo-700">
            {passCount}/{checks.length} Terpenuhi
          </span>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          Pemeriksaan otomatis berdasarkan{' '}
          <a
            href="https://ejournal.undip.ac.id/index.php/jgi/about/submissions#authorGuidelines"
            target="_blank"
            rel="noreferrer"
            className="text-indigo-700 underline hover:text-indigo-900"
          >
            Author Guidelines Jurnal Gizi Indonesia (UNDIP)
          </a>{' '}
          serta standar APA 7th dan IEEE.
        </p>
      </div>

      <div className="space-y-2.5">
        {checks.map((chk) => (
          <div key={chk.id} className="rounded-lg border border-slate-200 bg-white p-3.5 flex items-start gap-3">
            {chk.severity === 'pass' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : chk.severity === 'warning' ? (
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-900">{chk.rule}</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-slate-500">{chk.standard}</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{chk.detail}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 space-y-1.5">
        <p className="font-semibold text-slate-800">Ringkasan Spesifikasi Template JGI UNDIP:</p>
        <p>Kertas A4 · Margin 2 cm semua sisi · Times New Roman 11 pt · Spasi 1.5 · 1 Kolom · Nomor baris di margin kiri · Tanpa nomor halaman saat pengiriman · Gaya sitasi Vancouver (angka superskrip).</p>
      </div>
    </div>
  );
};
