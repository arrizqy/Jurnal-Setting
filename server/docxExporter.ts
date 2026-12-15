import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  LineNumberRestartFormat,
  Packer,
  PageNumber,
  Paragraph,
  SectionType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  formatReference,
  getOrderedReferences,
  parseParagraphSegments,
} from '../src/utils/citationEngine.ts';
import type { FormattingStyle, ManuscriptDocument, ManuscriptTable } from '../src/types/manuscript.ts';

// 1 cm = 567 dxa; 1 inch = 1440 dxa
const CM = 567;
const INCH = 1440;
const A4_WIDTH = 11906;
const A4_HEIGHT = 16838;
const LETTER_WIDTH = 12240;
const LETTER_HEIGHT = 15840;

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

function buildParagraphRuns(text: string, doc: ManuscriptDocument, style: FormattingStyle, fontSizeHalfPt: number): TextRun[] {
  const segments = parseParagraphSegments(text, doc.references, style);
  const font = 'Times New Roman';

  return segments.map((seg) => {
    if (seg.type === 'citation' && (style === 'jgi-submission' || style === 'jgi-published')) {
      return new TextRun({
        text: seg.content,
        font,
        size: fontSizeHalfPt,
        superScript: true,
      });
    }
    return new TextRun({
      text: seg.content,
      font,
      size: fontSizeHalfPt,
    });
  });
}

function buildLogoParagraph(doc: ManuscriptDocument, style: FormattingStyle): Paragraph | null {
  const { logoDataUrl, logoPosition, logoSize, logoPlacement } = doc.journalMeta;
  if (!logoDataUrl) return null;

  const isJgiStyle = style === 'jgi-submission' || style === 'jgi-published';
  if (logoPlacement === 'jgi-only' && !isJgiStyle) return null;

  const match = logoDataUrl.match(/^data:image\/(png|jpeg|jpg|gif|bmp);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;

  const rawExt = match[1].toLowerCase();
  const imgType: 'png' | 'jpg' | 'gif' | 'bmp' =
    rawExt === 'jpeg' || rawExt === 'jpg'
      ? 'jpg'
      : rawExt === 'gif'
        ? 'gif'
        : rawExt === 'bmp'
          ? 'bmp'
          : 'png';

  const buffer = Buffer.from(match[2], 'base64');
  const pxSize = logoSize === 'sm' ? 42 : logoSize === 'lg' ? 84 : 62;
  const alignment =
    logoPosition === 'center'
      ? AlignmentType.CENTER
      : logoPosition === 'right'
        ? AlignmentType.RIGHT
        : AlignmentType.LEFT;

  return new Paragraph({
    alignment,
    spacing: { before: 0, after: 120 },
    children: [
      new ImageRun({
        type: imgType,
        data: buffer,
        transformation: {
          width: pxSize,
          height: pxSize,
        },
        altText: {
          title: doc.journalMeta.journalName || 'Logo Jurnal',
          description: 'Logo jurnal atau institusi',
          name: 'journal-logo',
        },
      }),
    ],
  });
}

function buildAcademicThreeLineTable(tbl: ManuscriptTable, fontSizeHalfPt: number): (Paragraph | Table)[] {
  const font = 'Times New Roman';
  const captionPara = new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 180, after: 80 },
    children: [
      new TextRun({
        text: `Table ${tbl.number}. ${tbl.title}`,
        bold: true,
        font,
        size: fontSizeHalfPt,
      }),
    ],
  });

  const noneBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const solidBorder = { style: BorderStyle.SINGLE, size: 8, color: '111827' };

  const headerRow = new TableRow({
    tableHeader: true,
    children: tbl.headers.map(
      (h) =>
        new TableCell({
          borders: {
            top: solidBorder,
            bottom: solidBorder,
            left: noneBorder,
            right: noneBorder,
          },
          margins: { top: 60, bottom: 60, left: 80, right: 80 },
          children: [
            new Paragraph({
              spacing: { line: 240, before: 0, after: 0 },
              children: [new TextRun({ text: h, bold: true, font, size: Math.max(16, fontSizeHalfPt - 2) })],
            }),
          ],
        })
    ),
  });

  const bodyRows = tbl.rows.map((row, rIdx) => {
    const isLast = rIdx === tbl.rows.length - 1;
    return new TableRow({
      children: row.map(
        (cell) =>
          new TableCell({
            borders: {
              top: noneBorder,
              bottom: isLast ? solidBorder : noneBorder,
              left: noneBorder,
              right: noneBorder,
            },
            margins: { top: 40, bottom: 40, left: 80, right: 80 },
            children: [
              new Paragraph({
                spacing: { line: 240, before: 0, after: 0 },
                children: [new TextRun({ text: cell, font, size: Math.max(16, fontSizeHalfPt - 2) })],
              }),
            ],
          })
      ),
    });
  });

  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...bodyRows],
  });

  const elements: (Paragraph | Table)[] = [captionPara, table];
  if (tbl.source || tbl.footnote) {
    elements.push(
      new Paragraph({
        spacing: { before: 60, after: 160, line: 240 },
        children: [
          new TextRun({
            text: tbl.footnote || `Source: ${tbl.source}`,
            italics: true,
            font,
            size: Math.max(16, fontSizeHalfPt - 4),
          }),
        ],
      })
    );
  }
  return elements;
}

export async function generateManuscriptDocx(doc: ManuscriptDocument, style: FormattingStyle): Promise<Buffer> {
  const font = 'Times New Roman';
  const isJgiSub = style === 'jgi-submission';
  const isJgiPub = style === 'jgi-published';
  const isApa = style === 'apa7';
  const isIeee = style === 'ieee';

  const fontSizeHalfPt = isIeee ? 20 : isApa ? 24 : 22; // 10pt IEEE, 12pt APA, 11pt JGI
  const lineSpacing = isApa ? 480 : isIeee ? 240 : 360; // 2.0 APA, 1.0 IEEE, 1.5 JGI

  const authorNamesStr = doc.authors
    .map((a) => `${a.name}${a.isCorresponding && (isJgiSub || isJgiPub) ? '*' : ''}`)
    .join(', ');
  const primaryAffiliation = doc.authors[0]?.affiliation || '';
  const correspondingAuthor = doc.authors.find((a) => a.isCorresponding) || doc.authors[0];

  const headerBlocks: (Paragraph | Table)[] = [];
  const logoParagraph = buildLogoParagraph(doc, style);
  if (logoParagraph) {
    headerBlocks.push(logoParagraph);
  }

  if (isJgiPub) {
    headerBlocks.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: `${doc.journalMeta.journalName}`,
            bold: true,
            font,
            size: 18,
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { after: 140 },
        children: [
          new TextRun({
            text: `Vol. ${doc.journalMeta.volume}, No. ${doc.journalMeta.issue}, ${doc.journalMeta.monthYear} (${doc.journalMeta.pages}) · DOI: ${doc.journalMeta.doi}`,
            italics: true,
            font,
            size: 16,
          }),
        ],
      })
    );
  }

  // Title
  headerBlocks.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: isApa ? 720 : 120, after: 160, line: lineSpacing },
      children: [
        new TextRun({
          text: doc.title,
          bold: true,
          font,
          size: isIeee ? 44 : isJgiSub || isJgiPub ? 32 : 24, // 22pt IEEE, 16pt JGI, 12pt APA
        }),
      ],
    })
  );

  // Authors & Affiliations
  headerBlocks.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 80, line: lineSpacing },
      children: [
        new TextRun({
          text: authorNamesStr,
          bold: isJgiSub || isJgiPub,
          font,
          size: fontSizeHalfPt,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60, line: isIeee ? 240 : 300 },
      children: [
        new TextRun({
          text: primaryAffiliation,
          italics: isIeee,
          font,
          size: isIeee ? 18 : 20,
        }),
      ],
    })
  );

  if (correspondingAuthor?.email) {
    headerBlocks.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: isApa ? 480 : 180 },
        children: [
          new TextRun({
            text: `Correspondence: ${correspondingAuthor.email}`,
            font,
            size: isIeee ? 18 : 20,
          }),
        ],
      })
    );
  }

  // Abstract
  const abstractBlocks: Paragraph[] = [];
  if (isApa) {
    abstractBlocks.push(
      new Paragraph({
        pageBreakBefore: true,
        alignment: AlignmentType.CENTER,
        spacing: { after: 120, line: lineSpacing },
        children: [new TextRun({ text: 'Abstract', bold: true, font, size: fontSizeHalfPt })],
      }),
      new Paragraph({
        spacing: { after: 120, line: lineSpacing },
        children: [
          new TextRun({
            text: `${doc.abstract.background} ${doc.abstract.objective} ${doc.abstract.method} ${doc.abstract.results} ${doc.abstract.conclusion}`,
            font,
            size: fontSizeHalfPt,
          }),
        ],
      }),
      new Paragraph({
        indent: { firstLine: 720 },
        spacing: { after: 240, line: lineSpacing },
        children: [
          new TextRun({ text: 'Keywords: ', italics: true, font, size: fontSizeHalfPt }),
          new TextRun({ text: doc.abstract.keywords.join(', '), font, size: fontSizeHalfPt }),
        ],
      })
    );
  } else if (isIeee) {
    const absText = `${doc.abstract.background} ${doc.abstract.objective} ${doc.abstract.method} ${doc.abstract.results} ${doc.abstract.conclusion}`;
    abstractBlocks.push(
      new Paragraph({
        spacing: { before: 120, after: 100, line: 240 },
        children: [
          new TextRun({ text: 'Abstract—', bold: true, italics: true, font, size: 18 }),
          new TextRun({ text: absText, bold: true, font, size: 18 }),
        ],
      }),
      new Paragraph({
        spacing: { after: 180, line: 240 },
        children: [
          new TextRun({ text: 'Index Terms—', bold: true, italics: true, font, size: 18 }),
          new TextRun({ text: doc.abstract.keywords.join(', '), font, size: 18 }),
        ],
      })
    );
  } else {
    // JGI Structured Abstract
    abstractBlocks.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 100 },
        children: [new TextRun({ text: 'ABSTRACT', bold: true, font, size: fontSizeHalfPt })],
      })
    );
    const structuredFields: Array<[string, string]> = [
      ['Background: ', doc.abstract.background],
      ['Objective: ', doc.abstract.objective],
      ['Method: ', doc.abstract.method],
      ['Results: ', doc.abstract.results],
      ['Conclusion: ', doc.abstract.conclusion],
    ];
    for (const [label, val] of structuredFields) {
      if (!val.trim()) continue;
      abstractBlocks.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: 60, line: 260 },
          children: [
            new TextRun({ text: label, bold: true, font, size: 20 }),
            new TextRun({ text: val, font, size: 20 }),
          ],
        })
      );
    }
    abstractBlocks.push(
      new Paragraph({
        spacing: { before: 80, after: 200 },
        children: [
          new TextRun({ text: 'Keywords: ', bold: true, italics: true, font, size: 20 }),
          new TextRun({ text: doc.abstract.keywords.join('; '), italics: true, font, size: 20 }),
        ],
      })
    );
  }

  // Body Sections + Tables + Figures
  const bodyBlocks: (Paragraph | Table)[] = [];
  let level1Counter = 0;

  if (isApa) {
    bodyBlocks.push(
      new Paragraph({
        pageBreakBefore: true,
        alignment: AlignmentType.CENTER,
        spacing: { after: 160, line: lineSpacing },
        children: [new TextRun({ text: doc.title, bold: true, font, size: fontSizeHalfPt })],
      })
    );
  }

  for (const sec of doc.sections) {
    if (sec.level === 1) {
      level1Counter++;
      const roman = ROMAN_NUMERALS[level1Counter - 1] || String(level1Counter);
      const headingText = isIeee
        ? `${roman}. ${sec.heading.toUpperCase()}`
        : isApa
          ? toTitleCase(sec.heading)
          : sec.heading.toUpperCase();

      bodyBlocks.push(
        new Paragraph({
          alignment: isIeee || isApa ? AlignmentType.CENTER : AlignmentType.LEFT,
          spacing: { before: 200, after: 80, line: lineSpacing },
          children: [
            new TextRun({
              text: headingText,
              bold: !isIeee,
              font,
              size: fontSizeHalfPt,
            }),
          ],
        })
      );
    } else {
      bodyBlocks.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { before: 140, after: 60, line: lineSpacing },
          children: [
            new TextRun({
              text: sec.heading,
              bold: true,
              italics: isIeee,
              font,
              size: fontSizeHalfPt,
            }),
          ],
        })
      );
    }

    for (const para of sec.paragraphs) {
      bodyBlocks.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          indent: isApa || isIeee ? { firstLine: isIeee ? 280 : 720 } : undefined,
          spacing: { after: isIeee ? 80 : 120, line: lineSpacing },
          children: buildParagraphRuns(para, doc, style, fontSizeHalfPt),
        })
      );
    }

    // Embedded tables attached to this section
    const attachedTables = doc.tables.filter((t) => t.afterSectionId === sec.id);
    for (const tbl of attachedTables) {
      bodyBlocks.push(...buildAcademicThreeLineTable(tbl, fontSizeHalfPt));
    }

    const attachedFigures = doc.figures.filter((f) => f.afterSectionId === sec.id);
    for (const fig of attachedFigures) {
      bodyBlocks.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 140, after: 140, line: 260 },
          children: [
            new TextRun({
              text: `Figure ${fig.number}. ${fig.title} — ${fig.caption}`,
              italics: true,
              font,
              size: Math.max(16, fontSizeHalfPt - 2),
            }),
          ],
        })
      );
    }
  }

  // Unattached tables
  const unattachedTables = doc.tables.filter((t) => !doc.sections.some((s) => s.id === t.afterSectionId));
  for (const tbl of unattachedTables) {
    bodyBlocks.push(...buildAcademicThreeLineTable(tbl, fontSizeHalfPt));
  }

  // References section
  const orderedRefs = getOrderedReferences(doc.references, style);
  bodyBlocks.push(
    new Paragraph({
      pageBreakBefore: isApa,
      alignment: isIeee || isApa ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { before: 220, after: 100, line: lineSpacing },
      children: [
        new TextRun({
          text: isApa ? 'References' : 'REFERENCES',
          bold: !isIeee,
          font,
          size: fontSizeHalfPt,
        }),
      ],
    })
  );

  orderedRefs.forEach((ref, idx) => {
    const parts = formatReference(ref, style, idx + 1);
    const runs: TextRun[] = [];
    if (parts.prefix) {
      runs.push(new TextRun({ text: parts.prefix, font, size: isIeee ? 16 : fontSizeHalfPt }));
    }
    if (parts.beforeItalic) {
      runs.push(new TextRun({ text: parts.beforeItalic, font, size: isIeee ? 16 : fontSizeHalfPt }));
    }
    if (parts.italicPart) {
      runs.push(new TextRun({ text: parts.italicPart, italics: true, font, size: isIeee ? 16 : fontSizeHalfPt }));
    }
    if (parts.afterItalic) {
      runs.push(new TextRun({ text: parts.afterItalic, font, size: isIeee ? 16 : fontSizeHalfPt }));
    }
    if (parts.doiLink) {
      runs.push(new TextRun({ text: ` ${parts.doiLink}`, font, size: isIeee ? 16 : fontSizeHalfPt }));
    }

    bodyBlocks.push(
      new Paragraph({
        alignment: isApa ? AlignmentType.LEFT : AlignmentType.JUSTIFIED,
        indent: { left: isApa ? 720 : 360, hanging: isApa ? 720 : 360 },
        spacing: { after: isIeee ? 60 : 80, line: isIeee ? 220 : lineSpacing },
        children: runs,
      })
    );
  });

  // Assemble Document Sections
  if (isIeee) {
    // IEEE uses 1-column header block followed by 2-column continuous body
    const wordDoc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: { width: LETTER_WIDTH, height: LETTER_HEIGHT },
              margin: { top: Math.round(0.75 * INCH), bottom: Math.round(0.75 * INCH), left: Math.round(0.625 * INCH), right: Math.round(0.625 * INCH) },
            },
          },
          children: [...headerBlocks],
        },
        {
          properties: {
            type: SectionType.CONTINUOUS,
            page: {
              size: { width: LETTER_WIDTH, height: LETTER_HEIGHT },
              margin: { top: Math.round(0.75 * INCH), bottom: Math.round(0.75 * INCH), left: Math.round(0.625 * INCH), right: Math.round(0.625 * INCH) },
            },
            column: {
              count: 2,
              space: 360,
            },
          },
          children: [...abstractBlocks, ...bodyBlocks],
        },
      ],
    });
    return Buffer.from(await Packer.toBuffer(wordDoc));
  }

  const pageWidth = isApa ? LETTER_WIDTH : A4_WIDTH;
  const pageHeight = isApa ? LETTER_HEIGHT : A4_HEIGHT;
  const marginSize = isApa ? INCH : Math.round(2 * CM); // 1in APA, 2cm JGI

  const wordDoc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: pageWidth, height: pageHeight },
            margin: { top: marginSize, bottom: marginSize, left: marginSize, right: marginSize },
          },
          ...(isJgiSub
            ? {
                lineNumbers: {
                  countBy: 1,
                  restart: LineNumberRestartFormat.NEW_PAGE,
                },
              }
            : {}),
        },
        headers: isApa
          ? {
              default: new Header({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    children: [
                      new TextRun({ text: `${doc.runningHead}    `, font, size: 22 }),
                      new TextRun({ children: [PageNumber.CURRENT], font, size: 22 }),
                    ],
                  }),
                ],
              }),
            }
          : isJgiPub
            ? {
                default: new Header({
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      children: [
                        new TextRun({
                          text: doc.title,
                          italics: true,
                          font,
                          size: 18,
                        }),
                      ],
                    }),
                  ],
                }),
              }
            : undefined,
        footers: isJgiPub
          ? {
              default: new Footer({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: `${doc.journalMeta.journalName}, Vol. ${doc.journalMeta.volume} (${doc.journalMeta.issue}) · e-ISSN: ${doc.journalMeta.issnOnline}, p-ISSN: ${doc.journalMeta.issnPrint} · Page `,
                        italics: true,
                        font,
                        size: 16,
                      }),
                      new TextRun({ children: [PageNumber.CURRENT], font, size: 16 }),
                    ],
                  }),
                ],
              }),
            }
          : undefined,
        children: [...headerBlocks, ...abstractBlocks, ...bodyBlocks],
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(wordDoc));
}

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w === 'and' || w === 'of' ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}
