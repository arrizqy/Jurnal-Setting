import React from 'react';
import {
  formatReference,
  getOrderedReferences,
  parseParagraphSegments,
} from '../utils/citationEngine';
import type {
  FormattingStyle,
  ManuscriptDocument,
  ManuscriptFigure,
  ManuscriptTable,
} from '../types/manuscript';

interface PaperPreviewProps {
  document: ManuscriptDocument;
  style: FormattingStyle;
  zoom: number;
  highlightedRefIndex: number | null;
  onSelectCitation: (refIndices: number[]) => void;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w === 'and' || w === 'of' || w === 'in' ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

function LeptinBarChart({ figure }: { figure: ManuscriptFigure }) {
  const ds = figure.dataSeries;
  if (!ds) return null;
  const maxVal = 12;
  const chartW = 460;
  const chartH = 190;
  const padL = 42;
  const padB = 28;
  const padT = 16;
  const plotH = chartH - padT - padB;
  const groupW = (chartW - padL - 16) / ds.labels.length;

  return (
    <figure className="my-4 flex flex-col items-center break-inside-avoid">
      <svg
        viewBox={`0 0 ${chartW} ${chartH}`}
        className="w-full max-w-[440px] border border-slate-200 bg-white"
        role="img"
        aria-label={figure.title}
      >
        {[0, 2, 4, 6, 8, 10, 12].map((tick) => {
          const y = padT + plotH - (tick / maxVal) * plotH;
          return (
            <g key={tick}>
              <line x1={padL} y1={y} x2={chartW - 10} y2={y} stroke="#E2E8F0" strokeWidth="1" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#475569" fontFamily="Times New Roman, serif">
                {tick.toFixed(2)}
              </text>
            </g>
          );
        })}
        <text
          x={12}
          y={padT + plotH / 2}
          textAnchor="middle"
          fontSize="9"
          fill="#1E293B"
          transform={`rotate(-90 12 ${padT + plotH / 2})`}
          fontFamily="Times New Roman, serif"
        >
          {ds.yAxisLabel}
        </text>
        {ds.labels.map((lbl, idx) => {
          const gx = padL + idx * groupW + groupW * 0.18;
          const barW = groupW * 0.28;
          const h1Val = ds.baseline[idx] || 0;
          const h14Val = ds.post[idx] || 0;
          const h1H = (h1Val / maxVal) * plotH;
          const h14H = (h14Val / maxVal) * plotH;
          return (
            <g key={lbl}>
              <rect x={gx} y={padT + plotH - h1H} width={barW} height={h1H} fill="#84A93C" />
              <rect x={gx + barW + 3} y={padT + plotH - h14H} width={barW} height={h14H} fill="#D9531E" />
              <text
                x={gx + barW + 1.5}
                y={chartH - 10}
                textAnchor="middle"
                fontSize="10"
                fill="#0F172A"
                fontFamily="Times New Roman, serif"
              >
                {lbl}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1.5 text-[10.5px] leading-snug text-slate-800 text-justify max-w-[460px]">
        <span className="font-bold">Figure {figure.number}.</span> {figure.caption}
      </figcaption>
    </figure>
  );
}

function AcademicTable({ table, compact }: { table: ManuscriptTable; compact: boolean }) {
  return (
    <div className="my-4 break-inside-avoid">
      <p className={`text-center font-bold mb-1 ${compact ? 'text-[10px]' : 'text-[11.5px]'}`}>
        Table {table.number}. {table.title}
      </p>
      <table className={`w-full border-collapse ${compact ? 'text-[9.5px]' : 'text-[11px]'}`}>
        <thead>
          <tr className="border-t-[1.5px] border-b-[1.5px] border-slate-900">
            {table.headers.map((h, i) => (
              <th key={i} className="py-1 px-2 text-left font-bold text-slate-950">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rIdx) => (
            <tr
              key={rIdx}
              className={rIdx === table.rows.length - 1 ? 'border-b-[1.5px] border-slate-900' : ''}
            >
              {row.map((cell, cIdx) => (
                <td key={cIdx} className="py-0.5 px-2 text-slate-900 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {(table.source || table.footnote) && (
        <p className="mt-1 text-[9.5px] leading-snug text-slate-700 italic">
          {table.footnote || `Source: ${table.source}`}
        </p>
      )}
    </div>
  );
}

export const PaperPreview: React.FC<PaperPreviewProps> = ({
  document,
  style,
  zoom,
  highlightedRefIndex,
  onSelectCitation,
}) => {
  const isJgiSub = style === 'jgi-submission';
  const isJgiPub = style === 'jgi-published';
  const isApa = style === 'apa7';
  const isIeee = style === 'ieee';

  const orderedRefs = getOrderedReferences(document.references, style);
  const corresponding = document.authors.find((a) => a.isCorresponding) || document.authors[0];
  let level1Idx = 0;

  // Compute realistic line numbers aligned to 1.5 line-height (~22px per line)
  const lineNumbers = isJgiSub ? Array.from({ length: 42 }, (_, i) => i + 1) : [];

  const renderParagraph = (text: string, key: string) => {
    const segs = parseParagraphSegments(text, document.references, style);
    return (
      <p
        key={key}
        className={`text-justify text-slate-950 ${
          isApa
            ? 'text-[12pt] leading-[2.0] indent-8 mb-0'
            : isIeee
              ? 'text-[9.8pt] leading-[1.35] indent-4 mb-1.5'
              : 'text-[11pt] leading-[1.5] mb-2.5'
        }`}
      >
        {segs.map((seg, i) => {
          if (seg.type === 'citation') {
            const isHighlighted =
              highlightedRefIndex !== null && seg.refIndices?.includes(highlightedRefIndex);
            const cls = `cursor-pointer transition-colors rounded-xs px-0.5 ${
              seg.unresolved
                ? 'bg-rose-100 text-rose-800 underline decoration-wavy'
                : isHighlighted
                  ? 'bg-amber-200 text-slate-950'
                  : 'text-indigo-800 hover:bg-indigo-50'
            }`;
            if (isJgiSub || isJgiPub) {
              return (
                <sup
                  key={i}
                  onClick={() => seg.refIndices && onSelectCitation(seg.refIndices)}
                  title="Klik untuk inspeksi sitasi"
                  className={`${cls} font-medium`}
                >
                  {seg.content}
                </sup>
              );
            }
            return (
              <span
                key={i}
                onClick={() => seg.refIndices && onSelectCitation(seg.refIndices)}
                title="Klik untuk inspeksi sitasi"
                className={`${cls} font-medium`}
              >
                {seg.content}
              </span>
            );
          }
          return <React.Fragment key={i}>{seg.content}</React.Fragment>;
        })}
      </p>
    );
  };

  return (
    <div
      data-testid="paper-preview-canvas"
      className="flex flex-col items-center py-6 px-4 min-h-full"
    >
      {/* Scaled Academic Sheet */}
      <div
        style={{
          transform: `scale(${zoom / 100})`,
          transformOrigin: 'top center',
        }}
        className="transition-transform duration-150 ease-out max-w-full"
      >
        <article
          className={`paper-sheet font-paper relative text-slate-950 border border-slate-200 ${
            isApa || isIeee ? 'w-[816px]' : 'w-[794px]'
          } ${isApa ? 'px-[96px] py-[88px]' : isIeee ? 'px-[58px] py-[62px]' : 'px-[76px] py-[72px]'}`}
        >
          {/* Left Margin Line Numbers (JGI Author Guidelines requirement) */}
          {isJgiSub && (
            <div
              aria-hidden="true"
              className="absolute left-4 top-[72px] w-6 flex flex-col items-end text-[9px] leading-[22px] text-slate-400 font-mono-tabular select-none pointer-events-none"
            >
              {lineNumbers.map((num) => (
                <span key={num}>{num}</span>
              ))}
            </div>
          )}

          {/* Custom Logo Header (when active for non-JGI-published or explicit placement) */}
          {document.journalMeta.logoDataUrl &&
            !isJgiPub &&
            (document.journalMeta.logoPlacement || 'all') === 'all' && (
              <div
                className={`mb-4 flex ${
                  document.journalMeta.logoPosition === 'right'
                    ? 'justify-end'
                    : document.journalMeta.logoPosition === 'center'
                      ? 'justify-center'
                      : 'justify-start'
                }`}
              >
                <img
                  src={document.journalMeta.logoDataUrl}
                  alt={document.journalMeta.journalName || 'Logo Jurnal'}
                  referrerPolicy="no-referrer"
                  style={{
                    height:
                      document.journalMeta.logoSize === 'lg'
                        ? '68px'
                        : document.journalMeta.logoSize === 'sm'
                          ? '36px'
                          : '52px',
                  }}
                  className="w-auto object-contain"
                />
              </div>
            )}

          {/* JGI Published Journal Masthead Header (matches attached PDF page 1) */}
          {isJgiPub && (
            <header className="mb-5 pb-3 border-b-2 border-slate-900 flex items-start justify-between gap-6">
              <div className="flex items-center gap-3">
                {document.journalMeta.logoDataUrl ? (
                  <img
                    src={document.journalMeta.logoDataUrl}
                    alt={document.journalMeta.journalName || 'Logo JGI'}
                    referrerPolicy="no-referrer"
                    style={{
                      height:
                        document.journalMeta.logoSize === 'lg'
                          ? '68px'
                          : document.journalMeta.logoSize === 'sm'
                            ? '36px'
                            : '52px',
                    }}
                    className="w-auto object-contain shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full border-2 border-slate-900 flex items-center justify-center font-bold text-sm tracking-tight shrink-0">
                    JGI
                  </div>
                )}
                <div>
                  <p className="text-[13px] font-bold leading-tight">{document.journalMeta.journalName}</p>
                  <p className="text-[10px] italic text-slate-600">Published by Department of Nutrition Science, Universitas Diponegoro</p>
                </div>
              </div>
              <div className="text-right text-[9.5px] leading-snug text-slate-800">
                <p className="font-bold">
                  Vol. {document.journalMeta.volume}, No. {document.journalMeta.issue}, {document.journalMeta.monthYear} ({document.journalMeta.pages})
                </p>
                <p className="italic">
                  Received: {document.journalMeta.receivedDate}, Accepted: {document.journalMeta.acceptedDate}
                </p>
                <p className="font-mono-tabular text-[9px]">
                  DOI: {document.journalMeta.doi}
                </p>
              </div>
            </header>
          )}

          {/* APA 7th Running Head Bar */}
          {isApa && (
            <div className="flex items-center justify-between text-[11pt] text-slate-800 mb-10 pb-2 border-b border-dashed border-slate-200">
              <span className="tracking-wide uppercase">{document.runningHead}</span>
              <span className="tabular-nums">1</span>
            </div>
          )}

          {/* Manuscript Title Block */}
          <div className={`text-center ${isApa ? 'mt-8 mb-8' : 'mb-4'}`}>
            <h1
              className={`font-bold text-slate-950 leading-snug ${
                isIeee
                  ? 'text-[22pt] leading-[1.15] mb-3'
                  : isApa
                    ? 'text-[12pt] mb-6'
                    : 'text-[16pt] mb-3'
              }`}
            >
              {document.title}
            </h1>

            <p className={`text-slate-900 ${isJgiSub || isJgiPub ? 'font-bold text-[11pt]' : 'text-[11pt]'} mb-1`}>
              {document.authors
                .map((a) => `${a.name}${a.isCorresponding && (isJgiSub || isJgiPub) ? '*' : ''}`)
                .join(', ')}
            </p>
            <p className={`text-slate-700 ${isIeee ? 'italic text-[9.5pt]' : 'text-[10pt]'}`}>
              {document.authors[0]?.affiliation}
            </p>
            {corresponding?.email && (
              <p className="text-[9.5pt] text-slate-600 mt-0.5">
                Correspondence: {corresponding.email}
              </p>
            )}
          </div>

          {/* APA Page Break Indicator */}
          {isApa && (
            <div className="my-6 flex items-center gap-3 text-[10px] font-sans text-slate-400">
              <div className="flex-1 h-px bg-slate-200" />
              <span>Halaman 2 — Abstract</span>
              <div className="flex-1 h-px bg-slate-200" />
            </div>
          )}

          {/* Abstract Block (Single-column for JGI & APA; inside 2-col or top for IEEE) */}
          {!isIeee && (
            <section className={isApa ? 'mb-6' : 'mb-5 pt-2'}>
              <h2
                className={`text-center font-bold mb-2 ${
                  isApa ? 'text-[12pt]' : 'text-[11pt] tracking-wide'
                }`}
              >
                {isApa ? 'Abstract' : 'ABSTRACT'}
              </h2>

              {isApa ? (
                <>
                  <p className="text-[12pt] leading-[2.0] text-left">
                    {document.abstract.background} {document.abstract.objective} {document.abstract.method}{' '}
                    {document.abstract.results} {document.abstract.conclusion}
                  </p>
                  <p className="text-[12pt] leading-[2.0] indent-8 mt-1">
                    <span className="italic">Keywords:</span> {document.abstract.keywords.join(', ')}
                  </p>
                </>
              ) : (
                <div className="space-y-1 text-[10pt] leading-[1.35] text-justify">
                  {document.abstract.background && (
                    <p>
                      <span className="font-bold">Background:</span> {document.abstract.background}
                    </p>
                  )}
                  {document.abstract.objective && (
                    <p>
                      <span className="font-bold">Objective:</span> {document.abstract.objective}
                    </p>
                  )}
                  {document.abstract.method && (
                    <p>
                      <span className="font-bold">Method:</span> {document.abstract.method}
                    </p>
                  )}
                  {document.abstract.results && (
                    <p>
                      <span className="font-bold">Results:</span> {document.abstract.results}
                    </p>
                  )}
                  {document.abstract.conclusion && (
                    <p>
                      <span className="font-bold">Conclusion:</span> {document.abstract.conclusion}
                    </p>
                  )}
                  <p className="pt-1 italic">
                    <span className="font-bold">Keywords:</span> {document.abstract.keywords.join('; ')}
                  </p>
                </div>
              )}
            </section>
          )}

          {/* APA Page Break before Body */}
          {isApa && (
            <>
              <div className="my-6 flex items-center gap-3 text-[10px] font-sans text-slate-400">
                <div className="flex-1 h-px bg-slate-200" />
                <span>Halaman 3 — Main Body</span>
                <div className="flex-1 h-px bg-slate-200" />
              </div>
              <h2 className="text-center font-bold text-[12pt] mb-3">{document.title}</h2>
            </>
          )}

          {/* Body Content (2-Column for IEEE, 1-Column for JGI & APA) */}
          <div className={isIeee ? 'columns-2 gap-6 [column-fill:balance]' : ''}>
            {isIeee && (
              <div className="mb-3 text-[9pt] leading-[1.3] text-justify">
                <p className="mb-1.5">
                  <span className="font-bold italic">Abstract—</span>
                  <span className="font-bold">
                    {document.abstract.background} {document.abstract.objective} {document.abstract.method}{' '}
                    {document.abstract.results} {document.abstract.conclusion}
                  </span>
                </p>
                <p>
                  <span className="font-bold italic">Index Terms—</span>
                  {document.abstract.keywords.join(', ')}
                </p>
              </div>
            )}

            {document.sections.map((sec) => {
              let headingEl: React.ReactNode = null;
              if (sec.level === 1) {
                level1Idx++;
                const roman = ROMAN[level1Idx - 1] || String(level1Idx);
                const text = isIeee
                  ? `${roman}. ${sec.heading.toUpperCase()}`
                  : isApa
                    ? toTitleCase(sec.heading)
                    : sec.heading.toUpperCase();
                headingEl = (
                  <h2
                    className={`${
                      isIeee
                        ? 'text-center text-[10pt] tracking-wide mt-3.5 mb-1.5'
                        : isApa
                          ? 'text-center font-bold text-[12pt] mt-4 mb-1'
                          : 'text-left font-bold text-[11pt] mt-4 mb-1.5'
                    }`}
                  >
                    {text}
                  </h2>
                );
              } else {
                headingEl = (
                  <h3
                    className={`${
                      isIeee
                        ? 'italic text-[10pt] mt-2.5 mb-1'
                        : isApa
                          ? 'font-bold text-[12pt] mt-3 mb-1'
                          : 'font-bold text-[11pt] mt-3 mb-1'
                    }`}
                  >
                    {sec.heading}
                  </h3>
                );
              }

              const sectionTables = document.tables.filter((t) => t.afterSectionId === sec.id);
              const sectionFigures = document.figures.filter((f) => f.afterSectionId === sec.id);

              return (
                <div key={sec.id}>
                  {headingEl}
                  {sec.paragraphs.map((p, pIdx) => renderParagraph(p, `${sec.id}-p-${pIdx}`))}
                  {sectionTables.map((tbl) => (
                    <AcademicTable key={tbl.id} table={tbl} compact={isIeee} />
                  ))}
                  {sectionFigures.map((fig) => (
                    <LeptinBarChart key={fig.id} figure={fig} />
                  ))}
                </div>
              );
            })}

            {/* Unattached Tables */}
            {document.tables
              .filter((t) => !document.sections.some((s) => s.id === t.afterSectionId))
              .map((tbl) => (
                <AcademicTable key={tbl.id} table={tbl} compact={isIeee} />
              ))}

            {/* References Section */}
            <div className={isApa ? 'mt-8 pt-4 border-t border-dashed border-slate-200' : 'mt-5'}>
              <h2
                className={`${
                  isIeee
                    ? 'text-center text-[10pt] mt-4 mb-2'
                    : isApa
                      ? 'text-center font-bold text-[12pt] mb-3'
                      : 'text-left font-bold text-[11pt] mb-2'
                }`}
              >
                {isApa ? 'References' : 'REFERENCES'}
              </h2>
              <ol className="space-y-1.5 list-none pl-0">
                {orderedRefs.map((ref, idx) => {
                  const formatted = formatReference(ref, style, idx + 1);
                  const isHighlighted = highlightedRefIndex === ref.index;
                  return (
                    <li
                      key={ref.id}
                      id={`preview-ref-${ref.index}`}
                      className={`transition-colors rounded-xs ${
                        isHighlighted ? 'bg-amber-100/80 ring-1 ring-amber-300' : ''
                      } ${
                        isApa
                          ? 'text-[11.5pt] leading-[2.0] pl-8 -indent-8 text-left'
                          : isIeee
                            ? 'text-[8.5pt] leading-[1.28] pl-5 -indent-5 text-justify'
                            : 'text-[9.5pt] leading-[1.35] pl-6 -indent-6 text-justify'
                      }`}
                    >
                      {formatted.prefix && <span className="tabular-nums">{formatted.prefix}</span>}
                      <span>{formatted.beforeItalic}</span>
                      {formatted.italicPart && <span className="italic">{formatted.italicPart}</span>}
                      <span>{formatted.afterItalic}</span>
                      {formatted.doiLink && (
                        <span className="text-slate-700 break-all"> {formatted.doiLink}</span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>

          {/* JGI Published Footer */}
          {isJgiPub && (
            <footer className="mt-8 pt-2 border-t border-slate-300 text-[8.5px] italic text-slate-600 flex items-center justify-between gap-4">
              <span>
                Copyright © 2026 by the Authors · CC BY-SA 4.0 · e-ISSN: {document.journalMeta.issnOnline}, p-ISSN: {document.journalMeta.issnPrint}
              </span>
              <span className="font-normal not-italic tabular-nums">{document.journalMeta.pages}</span>
            </footer>
          )}
        </article>
      </div>
    </div>
  );
};
