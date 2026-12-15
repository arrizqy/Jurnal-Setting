import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import { parseReferenceBlock } from '../src/utils/citationEngine';
import type { ManuscriptDocument, ManuscriptSection, ManuscriptTable } from '../src/types/manuscript';

/**
 * Extracts plain text from an uploaded PDF buffer using Mozilla pdfjs-dist.
 */
export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<string> {
  const uint8 = new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({ data: uint8, useSystemFonts: true });
  const pdf = await loadingTask.promise;
  const pageTexts: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    let line = '';
    const lines: string[] = [];

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = Array.isArray(item.transform) ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (line.trim()) lines.push(line.trim());
        line = item.str;
      } else {
        line += (line && !line.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
      }
      if (y !== null) lastY = y;
    }
    if (line.trim()) lines.push(line.trim());
    pageTexts.push(lines.join('\n'));
  }

  return pageTexts.join('\n\n');
}

/**
 * Extracts raw text and HTML tables from an uploaded DOCX buffer using mammoth.
 */
export async function extractFromDocxBuffer(buffer: Buffer): Promise<{ text: string; tables: ManuscriptTable[] }> {
  const [rawResult, htmlResult] = await Promise.all([
    mammoth.extractRawText({ buffer }),
    mammoth.convertToHtml({ buffer }),
  ]);

  const tables = parseHtmlTables(htmlResult.value);
  return {
    text: rawResult.value,
    tables,
  };
}

function parseHtmlTables(html: string): ManuscriptTable[] {
  const tables: ManuscriptTable[] = [];
  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) || [];

  tableMatches.forEach((tblHtml, idx) => {
    const rowMatches = tblHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    const matrix: string[][] = [];
    for (const rowHtml of rowMatches) {
      const cellMatches = rowHtml.match(/<t[hd][\s\S]*?<\/t[hd]>/gi) || [];
      const row = cellMatches.map((cell) =>
        cell
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      );
      if (row.some(Boolean)) matrix.push(row);
    }
    if (matrix.length >= 2) {
      tables.push({
        id: `tbl-import-${idx + 1}`,
        number: idx + 1,
        title: `Imported Table ${idx + 1}`,
        headers: matrix[0],
        rows: matrix.slice(1),
      });
    }
  });

  return tables;
}

/**
 * Deterministic parser that segments raw manuscript text into structured Title, Authors, Abstract, Sections, and References.
 * Automatically normalizes in-text citation markers so they convert smoothly between APA, IEEE, and JGI.
 */
export function structureManuscriptDeterministically(
  rawText: string,
  fileName: string,
  importedTables: ManuscriptTable[] = []
): ManuscriptDocument {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    // Strip common running copyright footers
    .filter(
      (l) =>
        !/^Copyright\s*©/i.test(l) &&
        !/^This is an open access article under the CC BY-SA/i.test(l) &&
        !/^Jurnal Gizi Indonesia.*e-ISSN/i.test(l) &&
        !/^\d{1,3}$/.test(l)
    );

  // Locate ABSTRACT and REFERENCES boundaries
  const abstractIdx = lines.findIndex((l) => /^ABSTRACT$/i.test(l));
  const refsIdx = lines.findIndex((l) => /^(REFERENCES|DAFTAR PUSTAKA)$/i.test(l));

  // Header block before abstract
  const headerLines = abstractIdx > 0 ? lines.slice(0, abstractIdx) : lines.slice(0, Math.min(8, lines.length));
  const filteredHeader = headerLines.filter(
    (l) =>
      !/^(Vol\.|Received:|Accepted:|Published:|https?:\/\/ejournal\.undip|Jurnal Gizi Indonesia)/i.test(l)
  );

  // Extract email if present
  const emailLine = lines.find((l) => /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(l)) || '';
  const emailMatch = emailLine.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const corrEmail = emailMatch ? emailMatch[0] : 'author@institution.ac.id';

  // Guess title (longest non-email line in header) & authors
  let title = filteredHeader[0] || fileName.replace(/\.(pdf|docx?)$/i, '');
  let authorLine = filteredHeader[1] || 'First Author, Second Author';
  const deptLine = filteredHeader.find((l) => /department|faculty|university|universitas|program/i.test(l)) || 'University Affiliation';

  if (filteredHeader.length >= 2) {
    const cleanCandidates = filteredHeader.filter((l) => !/correspondence:|department|universitas/i.test(l));
    if (cleanCandidates.length >= 2) {
      title = cleanCandidates[0];
      if (cleanCandidates[1].length > title.length && !cleanCandidates[1].includes(',')) {
        title = `${cleanCandidates[0]} ${cleanCandidates[1]}`;
        authorLine = cleanCandidates[2] || authorLine;
      } else {
        authorLine = cleanCandidates[1];
      }
    }
  }

  const authors = authorLine
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
    .slice(0, 10)
    .map((name, idx) => ({
      id: `auth-${idx + 1}`,
      name: name.replace(/\*/g, '').trim(),
      affiliation: deptLine.replace(/^Correspondence:.*$/i, '').trim() || 'Academic Institution',
      isCorresponding: name.includes('*') || idx === 0,
      email: name.includes('*') || idx === 0 ? corrEmail : undefined,
    }));

  // Extract Abstract & Keywords
  const bodyStartSectionKeywords = /^(BACKGROUND|INTRODUCTION|PENDAHULUAN|MATERIALS AND METHODS|METHODS|METODE)$/i;
  let bodyStartIdx = lines.findIndex((l, idx) => idx > Math.max(abstractIdx, 0) && bodyStartSectionKeywords.test(l));
  if (bodyStartIdx === -1) bodyStartIdx = Math.min(lines.length, Math.max(abstractIdx + 12, 8));

  const abstractLines = abstractIdx !== -1 ? lines.slice(abstractIdx + 1, bodyStartIdx) : [];
  const abstractText = abstractLines.join(' ');
  const kwMatch = abstractText.match(/Keywords?:\s*(.+)$/i);
  const keywords = kwMatch
    ? kwMatch[1]
        .split(/[;,]/)
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 6)
    : ['scientific manuscript', 'journal formatting', 'academic study'];

  const cleanAbs = abstractText.replace(/Keywords?:\s*.+$/i, '').trim();
  const bgMatch = cleanAbs.match(/Background:\s*([\s\S]*?)(?=Objective:|Method:|Results:|Conclusion:|$)/i);
  const objMatch = cleanAbs.match(/Objective:\s*([\s\S]*?)(?=Method:|Results:|Conclusion:|$)/i);
  const metMatch = cleanAbs.match(/Methods?:\s*([\s\S]*?)(?=Results:|Conclusion:|$)/i);
  const resMatch = cleanAbs.match(/Results?:\s*([\s\S]*?)(?=Conclusion:|$)/i);
  const conMatch = cleanAbs.match(/Conclusions?:\s*([\s\S]*?)$/i);

  // Extract body sections
  const bodyEndIdx = refsIdx !== -1 ? refsIdx : lines.length;
  const bodyLines = lines.slice(bodyStartIdx, bodyEndIdx);
  const sections: ManuscriptSection[] = [];
  let currentSection: ManuscriptSection = {
    id: 'sec-1',
    heading: 'INTRODUCTION',
    level: 1,
    paragraphs: [],
  };

  const level1Headings =
    /^(BACKGROUND|INTRODUCTION|MATERIALS AND METHODS|METHODS|RESULTS|DISCUSSION|CONCLUSION|CONCLUSIONS|ACKNOWLEDGMENT|ACKNOWLEDGMENTS|CONFLICT OF INTEREST|DECLARATION USE AI|PENDAHULUAN|METODE|HASIL|PEMBAHASAN|KESIMPULAN)$/i;

  let paraBuffer = '';
  const flushBuffer = () => {
    const trimmed = paraBuffer.trim();
    if (trimmed) {
      currentSection.paragraphs.push(canonicalizeInlineCitations(trimmed));
      paraBuffer = '';
    }
  };

  for (const line of bodyLines) {
    if (level1Headings.test(line)) {
      flushBuffer();
      if (currentSection.paragraphs.length > 0 || sections.length > 0) {
        sections.push(currentSection);
      }
      currentSection = {
        id: `sec-${sections.length + 1}`,
        heading: line.toUpperCase() === 'BACKGROUND' ? 'INTRODUCTION' : line.toUpperCase(),
        level: 1,
        paragraphs: [],
      };
    } else if (
      line.length < 75 &&
      /^[A-Z][A-Za-z0-9,\s&()-]+$/.test(line) &&
      !/[.!?]$/.test(line) &&
      !/^(Table|Figure)\s+\d+/i.test(line)
    ) {
      flushBuffer();
      if (currentSection.paragraphs.length > 0 || currentSection.heading !== 'INTRODUCTION') {
        sections.push(currentSection);
      }
      currentSection = {
        id: `sec-${sections.length + 1}`,
        heading: line,
        level: 2,
        paragraphs: [],
      };
    } else {
      paraBuffer += (paraBuffer ? ' ' : '') + line;
      if (/[.!?](\d{1,2}(?:,\d{1,2})*)?$/.test(line) && paraBuffer.length > 260) {
        flushBuffer();
      }
    }
  }
  flushBuffer();
  if (currentSection.paragraphs.length > 0) {
    sections.push(currentSection);
  }

  // Extract References
  const refBlock = refsIdx !== -1 ? lines.slice(refsIdx + 1).join('\n') : '';
  const references = refBlock ? parseReferenceBlock(refBlock) : [];

  return {
    id: `doc-${crypto.randomUUID().slice(0, 8)}`,
    title: title.slice(0, 220),
    runningHead: title.toUpperCase().slice(0, 48),
    journalMeta: {
      journalName: 'Jurnal Gizi Indonesia (The Indonesian Journal of Nutrition)',
      volume: '14',
      issue: '2',
      monthYear: 'June 2026',
      pages: '1-10',
      receivedDate: '12 December 2026',
      revisedDate: '15 December 2026',
      acceptedDate: '20 December 2026',
      publishedDate: '30 December 2026',
      doi: '10.14710/jgi.draft',
      issnOnline: '2338-3119',
      issnPrint: '1858-4942',
    },
    authors:
      authors.length > 0
        ? authors
        : [{ id: 'auth-1', name: 'Corresponding Author', affiliation: 'Academic Institution', isCorresponding: true, email: corrEmail }],
    abstract: {
      background: bgMatch?.[1]?.trim() || cleanAbs || 'Background summary extracted from uploaded manuscript.',
      objective: objMatch?.[1]?.trim() || 'To evaluate the primary outcomes of the research manuscript.',
      method: metMatch?.[1]?.trim() || 'Experimental or observational study methodology.',
      results: resMatch?.[1]?.trim() || 'Key empirical findings reported in the study.',
      conclusion: conMatch?.[1]?.trim() || 'Primary conclusion derived from the analysis.',
      keywords,
    },
    sections: sections.length > 0 ? sections : [{ id: 'sec-1', heading: 'INTRODUCTION', level: 1, paragraphs: [rawText.slice(0, 1200)] }],
    tables: importedTables,
    figures: [],
    references,
    sourceFileName: fileName,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Converts raw trailing superscript digits like ".1" or ".2,3" into canonical "{{cite:1}}" tokens
 * while preserving numeric decimals like "9.41" or "p < 0.05".
 */
function canonicalizeInlineCitations(text: string): string {
  return text.replace(/((?<!\d)[.!?%\)])(\d{1,2}(?:,\d{1,2})*)(?=\s|$|[A-Z])/g, (_m, punct, nums) => {
    return `${punct}{{cite:${nums}}}`;
  });
}

/**
 * Optional Gemini enhancement (server-side only) when GEMINI_API_KEY is present and user enables smart AI structuring.
 */
export async function enhanceWithGeminiIfAvailable(
  rawText: string,
  baseDoc: ManuscriptDocument
): Promise<ManuscriptDocument> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return baseDoc;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const excerpt = rawText.slice(0, 14000);
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Extract structured manuscript metadata and clean section structure from this academic text. Keep all {{cite:N}} or numeric citation markers intact.\n\nTEXT:\n${excerpt}`,
      config: {
        systemInstruction:
          'You are a precise academic manuscript parser. Return valid JSON matching the schema without inventing fake data.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            authors: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  affiliation: { type: Type.STRING },
                  email: { type: Type.STRING },
                },
              },
            },
            keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
            abstractBackground: { type: Type.STRING },
            abstractObjective: { type: Type.STRING },
            abstractMethod: { type: Type.STRING },
            abstractResults: { type: Type.STRING },
            abstractConclusion: { type: Type.STRING },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return {
      ...baseDoc,
      title: parsed.title?.trim() || baseDoc.title,
      runningHead: (parsed.title?.trim() || baseDoc.title).toUpperCase().slice(0, 48),
      authors:
        Array.isArray(parsed.authors) && parsed.authors.length > 0
          ? parsed.authors.map((a: { name?: string; affiliation?: string; email?: string }, idx: number) => ({
              id: `auth-${idx + 1}`,
              name: a.name || `Author ${idx + 1}`,
              affiliation: a.affiliation || baseDoc.authors[0]?.affiliation || 'Academic Institution',
              isCorresponding: Boolean(a.email) || idx === 0,
              email: a.email || (idx === 0 ? baseDoc.authors[0]?.email : undefined),
            }))
          : baseDoc.authors,
      abstract: {
        background: parsed.abstractBackground || baseDoc.abstract.background,
        objective: parsed.abstractObjective || baseDoc.abstract.objective,
        method: parsed.abstractMethod || baseDoc.abstract.method,
        results: parsed.abstractResults || baseDoc.abstract.results,
        conclusion: parsed.abstractConclusion || baseDoc.abstract.conclusion,
        keywords: Array.isArray(parsed.keywords) && parsed.keywords.length > 0 ? parsed.keywords : baseDoc.abstract.keywords,
      },
    };
  } catch (err) {
    console.warn('Gemini structuring skipped, using deterministic parser:', err instanceof Error ? err.message : err);
    return baseDoc;
  }
}
