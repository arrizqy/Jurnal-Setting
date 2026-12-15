import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { GoogleGenAI, Type } from '@google/genai';
import zlib from 'zlib';
import {
  extractFromHtmlWord,
  extractFromWordXmlMap,
  extractTextFromLegacyBinaryDoc,
  extractTextFromRtf,
  parseHtmlTables,
  parseZipEntries,
  structureManuscriptDeterministically,
} from '../src/utils/manuscriptParser.ts';
import type { ManuscriptDocument, ManuscriptTable } from '../src/types/manuscript.ts';

export { structureManuscriptDeterministically };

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

function extractDocxViaZipXml(buffer: Buffer): { text: string; tables: ManuscriptTable[] } {
  const bytes = new Uint8Array(buffer);
  const entries = parseZipEntries(bytes);
  const xmlMap: Record<string, string> = {};

  for (const entry of entries) {
    const norm = entry.name.replace(/\\/g, '/').toLowerCase();
    if (/^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(norm)) {
      const rawBuf = Buffer.from(
        entry.compressedData.buffer,
        entry.compressedData.byteOffset,
        entry.compressedData.byteLength
      );
      if (entry.compressionMethod === 0) {
        xmlMap[norm] = rawBuf.toString('utf8');
      } else if (entry.compressionMethod === 8) {
        xmlMap[norm] = zlib.inflateRawSync(rawBuf).toString('utf8');
      }
    }
  }

  return extractFromWordXmlMap(xmlMap);
}

/**
 * Extracts raw text and tables from an uploaded Word buffer (.docx, .doc, or .rtf)
 * with resilient fallbacks so malformed HTML/images/Strict-OOXML never fail an upload.
 */
export async function extractFromDocxBuffer(
  buffer: Buffer,
  ext = '.docx'
): Promise<{ text: string; tables: ManuscriptTable[] }> {
  const headStr = buffer.subarray(0, Math.min(256, buffer.length)).toString('latin1');
  const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  const isRtf = headStr.trimStart().startsWith('{\\rtf') || ext === '.rtf';
  const isHtmlWord = /<html|<!doctype|<body|MIME-Version:/i.test(headStr);
  const isOle2Doc = buffer.length >= 4 && buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;

  if (isRtf) {
    return { text: extractTextFromRtf(buffer.toString('latin1')), tables: [] };
  }

  if (isHtmlWord) {
    return extractFromHtmlWord(buffer.toString('utf8'));
  }

  if (isZip || ext === '.docx') {
    let text = '';
    let tables: ManuscriptTable[] = [];

    try {
      const rawResult = await mammoth.extractRawText({ buffer });
      text = rawResult.value || '';
    } catch (err) {
      console.warn('mammoth.extractRawText fallback to ZIP/XML:', err instanceof Error ? err.message : err);
    }

    try {
      const htmlResult = await mammoth.convertToHtml({ buffer });
      tables = parseHtmlTables(htmlResult.value || '');
    } catch (err) {
      console.warn('mammoth.convertToHtml skipped:', err instanceof Error ? err.message : err);
    }

    if (!text.trim() || tables.length === 0) {
      try {
        const xmlFallback = extractDocxViaZipXml(buffer);
        if (!text.trim()) text = xmlFallback.text;
        if (tables.length === 0) tables = xmlFallback.tables;
      } catch (xmlErr) {
        if (!text.trim()) {
          throw xmlErr;
        }
      }
    }

    return { text, tables };
  }

  if (isOle2Doc || ext === '.doc') {
    return { text: extractTextFromLegacyBinaryDoc(new Uint8Array(buffer)), tables: [] };
  }

  throw new Error('Format file Word tidak dikenali. Pastikan file berformat .docx, .doc, atau .rtf yang valid.');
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
