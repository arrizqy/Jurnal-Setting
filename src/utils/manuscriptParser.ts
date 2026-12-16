import { parseReferenceBlock } from './citationEngine.ts';
import type { ManuscriptDocument, ManuscriptSection, ManuscriptTable } from '../types/manuscript.ts';

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

export function parseHtmlTables(html: string): ManuscriptTable[] {
  const tables: ManuscriptTable[] = [];
  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) || [];

  tableMatches.forEach((tblHtml, idx) => {
    const rowMatches = tblHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    const matrix: string[][] = [];
    for (const rowHtml of rowMatches) {
      const cellMatches = rowHtml.match(/<t[hd][\s\S]*?<\/t[hd]>/gi) || [];
      const row = cellMatches.map((cell) =>
        decodeXmlEntities(
          cell
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
        )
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

function extractParagraphsFromWordXml(xml: string): string[] {
  const cleanedXml = xml.replace(/<w:p\b[^>]*\/>/gi, '');
  const lines: string[] = [];
  const paraRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/gi;
  let pMatch: RegExpExecArray | null;

  while ((pMatch = paraRegex.exec(cleanedXml)) !== null) {
    const pContent = pMatch[1]
      .replace(/<w:tab\b[^>]*\/>/gi, '\t')
      .replace(/<w:br\b[^>]*\/>/gi, '\n');

    const textTokens: string[] = [];
    const tRegex = /<(?:w:t|w:delText|a:t)\b[^>]*>([\s\S]*?)<\/(?:w:t|w:delText|a:t)>/gi;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(pContent)) !== null) {
      textTokens.push(decodeXmlEntities(tMatch[1]));
    }
    const line = textTokens.join('').replace(/[ \t]+/g, ' ').trim();
    if (line) lines.push(line);
  }

  // Fallback if document has non-standard <t> tags without <w:p>
  if (lines.length === 0) {
    const tRegex = /<(?:w:t|a:t|t)\b[^>]*>([\s\S]*?)<\/(?:w:t|a:t|t)>/gi;
    const rawTokens: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = tRegex.exec(xml)) !== null) {
      const val = decodeXmlEntities(m[1]).trim();
      if (val) rawTokens.push(val);
    }
    if (rawTokens.length > 0) {
      lines.push(rawTokens.join(' '));
    }
  }

  return lines;
}

export function extractTablesFromWordXml(xml: string): ManuscriptTable[] {
  const tables: ManuscriptTable[] = [];
  const tblRegex = /<w:tbl\b[^>]*>([\s\S]*?)<\/w:tbl>/gi;
  let tblMatch: RegExpExecArray | null;
  let tblIdx = 0;

  while ((tblMatch = tblRegex.exec(xml)) !== null) {
    const trRegex = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/gi;
    const matrix: string[][] = [];
    let trMatch: RegExpExecArray | null;
    while ((trMatch = trRegex.exec(tblMatch[1])) !== null) {
      const tcRegex = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/gi;
      const row: string[] = [];
      let tcMatch: RegExpExecArray | null;
      while ((tcMatch = tcRegex.exec(trMatch[1])) !== null) {
        const cellLines = extractParagraphsFromWordXml(tcMatch[1]);
        row.push(cellLines.join(' ').trim());
      }
      if (row.some(Boolean)) matrix.push(row);
    }
    if (matrix.length >= 2) {
      tblIdx++;
      tables.push({
        id: `tbl-import-${tblIdx}`,
        number: tblIdx,
        title: `Imported Table ${tblIdx}`,
        headers: matrix[0],
        rows: matrix.slice(1),
      });
    }
  }

  return tables;
}

export function extractFromWordXmlMap(xmlFiles: Record<string, string>): {
  text: string;
  tables: ManuscriptTable[];
} {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(xmlFiles)) {
    normalized[k.replace(/\\/g, '/').toLowerCase()] = v;
  }

  const docXml =
    normalized['word/document.xml'] ||
    Object.entries(normalized).find(([k]) => k.endsWith('/document.xml'))?.[1] ||
    '';

  const allParagraphs: string[] = [];
  if (docXml) {
    allParagraphs.push(...extractParagraphsFromWordXml(docXml));
  }

  for (const [key, xml] of Object.entries(normalized)) {
    if (
      key !== 'word/document.xml' &&
      (/^word\/(header|footer|footnotes|endnotes)\d*\.xml$/.test(key))
    ) {
      allParagraphs.push(...extractParagraphsFromWordXml(xml));
    }
  }

  return {
    text: allParagraphs.join('\n'),
    tables: docXml ? extractTablesFromWordXml(docXml) : [],
  };
}

export function extractTextFromRtf(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\line/g, '\n')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u(-?\d+)\??/g, (_m, dec) => {
      const code = Number(dec);
      return String.fromCharCode(code < 0 ? code + 65536 : code);
    })
    .replace(/\{\\\*\\[^}]*\}/g, '')
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\r?\n\s*\r?\n+/g, '\n')
    .trim();
}

export function extractFromHtmlWord(html: string): { text: string; tables: ManuscriptTable[] } {
  const tables = parseHtmlTables(html);
  const cleaned = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(p|div|h[1-6]|li|tr|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const text = decodeXmlEntities(cleaned)
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
  return { text, tables };
}

export function extractTextFromLegacyBinaryDoc(rawBytes: Uint8Array): string {
  const bytes = rawBytes.length > 4 * 1024 * 1024 ? rawBytes.subarray(0, 4 * 1024 * 1024) : rawBytes;
  // Scan UTF-16LE and ASCII printable sequences from legacy .doc OLE2 compound binary
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    if (
      (code >= 32 && code <= 126) ||
      (code >= 160 && code <= 591) ||
      code === 0x2013 ||
      code === 0x2014 ||
      code === 0x201c ||
      code === 0x201d
    ) {
      current += String.fromCharCode(code);
    } else if (code === 13 || code === 10) {
      if (current.trim().length >= 8) lines.push(current.trim());
      current = '';
    } else {
      if (current.trim().length >= 16) lines.push(current.trim());
      current = '';
    }
  }
  if (current.trim().length >= 16) lines.push(current.trim());

  if (lines.length < 3) {
    // ASCII fallback scan
    let ascii = '';
    const asciiLines: string[] = [];
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if ((b >= 32 && b <= 126) || b === 9) {
        ascii += String.fromCharCode(b);
      } else {
        if (ascii.trim().length >= 16 && /[a-zA-Z]{3,}/.test(ascii)) {
          asciiLines.push(ascii.trim());
        }
        ascii = '';
      }
    }
    if (ascii.trim().length >= 16) asciiLines.push(ascii.trim());
    return asciiLines
      .filter((l) => !/^(Root Entry|WordDocument|1Table|0Table|SummaryInformation|Microsoft)/i.test(l))
      .join('\n');
  }

  return lines
    .filter((l) => !/^(Root Entry|WordDocument|1Table|0Table|SummaryInformation|Microsoft|Times New Roman|Calibri|Cambria)/i.test(l))
    .join('\n');
}

export interface ZipEntryRaw {
  name: string;
  compressionMethod: number;
  compressedData: Uint8Array;
}

/**
 * Minimal ZIP reader using Central Directory (handles data descriptors properly).
 */
export function parseZipEntries(bytes: Uint8Array): ZipEntryRaw[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('File Word (.docx) tidak valid atau korup (header ZIP tidak ditemukan).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries: ZipEntryRaw[] = [];

  let ptr = cdOffset;
  for (let idx = 0; idx < totalEntries && ptr + 46 <= bytes.length; idx++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (localHeaderOffset + 30 <= bytes.length && view.getUint32(localHeaderOffset, true) === 0x04034b50) {
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const dataEnd = Math.min(bytes.length, dataStart + compressedSize);
      entries.push({
        name,
        compressionMethod,
        compressedData: bytes.subarray(dataStart, dataEnd),
      });
    }
  }

  return entries;
}

async function inflateRawInBrowser(compressed: Uint8Array): Promise<string> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser tidak mendukung DecompressionStream untuk membaca DOCX secara lokal.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);

  // Consume readable stream concurrently with writing to avoid Web Streams backpressure deadlock on >64KB XML
  const readPromise = new Response(ds.readable).arrayBuffer();
  const writePromise = writer.write(copy).then(() => writer.close());
  const [buf] = await Promise.all([readPromise, writePromise]);
  return new TextDecoder('utf-8').decode(buf);
}

export async function extractWordInBrowser(
  arrayBuffer: ArrayBuffer,
  fileName: string
): Promise<{ text: string; tables: ManuscriptTable[] }> {
  const bytes = new Uint8Array(arrayBuffer);
  const headStr = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(256, bytes.length)));
  const lowerName = fileName.toLowerCase();

  // ZIP / OOXML (.docx or renamed .doc)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const entries = parseZipEntries(bytes);
    const xmlMap: Record<string, string> = {};
    const decoder = new TextDecoder('utf-8');
    for (const entry of entries) {
      const norm = entry.name.replace(/\\/g, '/').toLowerCase();
      if (/^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(norm)) {
        if (entry.compressionMethod === 0) {
          xmlMap[norm] = decoder.decode(entry.compressedData);
        } else if (entry.compressionMethod === 8) {
          xmlMap[norm] = await inflateRawInBrowser(entry.compressedData);
        }
      }
    }
    return extractFromWordXmlMap(xmlMap);
  }

  if (headStr.trimStart().startsWith('{\\rtf') || lowerName.endsWith('.rtf')) {
    return { text: extractTextFromRtf(new TextDecoder('latin1').decode(bytes)), tables: [] };
  }

  if (/<html|<!doctype|<body|MIME-Version:/i.test(headStr)) {
    return extractFromHtmlWord(new TextDecoder('utf-8').decode(bytes));
  }

  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    return { text: extractTextFromLegacyBinaryDoc(bytes), tables: [] };
  }

  throw new Error('Format file Word tidak dikenali. Simpan ulang sebagai .docx standar.');
}

/**
 * Converts raw trailing superscript digits like ".1" or ".2,3" into canonical "{{cite:1}}" tokens
 * while preserving numeric decimals like "9.41" or "p < 0.05".
 */
function canonicalizeInlineCitations(text: string): string {
  return text.replace(/(^|[^\d]|(?:19|20)\d{2}|[A-Za-z]+-?\d+)([.!?%\)])(\d{1,2}(?:,\d{1,2})*)(?=\s|$|[A-Z])/g, (_m, prev, punct, nums) => {
    return `${prev}${punct}{{cite:${nums}}}`;
  });
}

function makeShortId(): string {
  const rand = globalThis.crypto?.randomUUID?.();
  if (rand) return rand.slice(0, 8);
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Deterministic parser that segments raw manuscript text into structured Title, Authors, Abstract, Sections, and References.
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
    .filter(
      (l) =>
        !/^Copyright\s*©/i.test(l) &&
        !/^This is an open access article under the CC BY-SA/i.test(l) &&
        !/^Jurnal Gizi Indonesia.*e-ISSN/i.test(l) &&
        !/^\d{1,3}$/.test(l)
    );

  const abstractIdx = lines.findIndex((l) => /^(ABSTRACT|ABSTRAK)$/i.test(l));
  const refsIdx = lines.findIndex((l) => /^(REFERENCES|DAFTAR PUSTAKA)$/i.test(l));

  const headerLines = abstractIdx > 0 ? lines.slice(0, abstractIdx) : lines.slice(0, Math.min(8, lines.length));
  const filteredHeader = headerLines.filter(
    (l) => !/^(Vol\.|Received:|Accepted:|Published:|https?:\/\/ejournal\.undip|Jurnal Gizi Indonesia)/i.test(l)
  );

  const emailLine = lines.find((l) => /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(l)) || '';
  const emailMatch = emailLine.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const corrEmail = emailMatch ? emailMatch[0] : 'author@institution.ac.id';

  let title = filteredHeader[0] || fileName.replace(/\.(pdf|docx?|rtf)$/i, '');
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

  const bodyStartSectionKeywords = /^(BACKGROUND|INTRODUCTION|PENDAHULUAN|MATERIALS AND METHODS|METHODS|METODE)$/i;
  let bodyStartIdx = lines.findIndex((l, idx) => idx > Math.max(abstractIdx, 0) && bodyStartSectionKeywords.test(l));
  if (bodyStartIdx === -1) bodyStartIdx = Math.min(lines.length, Math.max(abstractIdx + 12, 8));

  const abstractLines = abstractIdx !== -1 ? lines.slice(abstractIdx + 1, bodyStartIdx) : [];
  const abstractText = abstractLines.join(' ');
  const kwMatch = abstractText.match(/(?:Keywords?|Kata Kunci):\s*(.+)$/i);
  const keywords = kwMatch
    ? kwMatch[1]
        .split(/[;,]/)
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 6)
    : ['scientific manuscript', 'journal formatting', 'academic study'];

  const cleanAbs = abstractText.replace(/(?:Keywords?|Kata Kunci):\s*.+$/i, '').trim();
  const bgMatch = cleanAbs.match(/Background:\s*([\s\S]*?)(?=Objective:|Method:|Results:|Conclusion:|$)/i);
  const objMatch = cleanAbs.match(/Objective:\s*([\s\S]*?)(?=Method:|Results:|Conclusion:|$)/i);
  const metMatch = cleanAbs.match(/Methods?:\s*([\s\S]*?)(?=Results:|Conclusion:|$)/i);
  const resMatch = cleanAbs.match(/Results?:\s*([\s\S]*?)(?=Conclusion:|$)/i);
  const conMatch = cleanAbs.match(/Conclusions?:\s*([\s\S]*?)$/i);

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

  const refBlock = refsIdx !== -1 ? lines.slice(refsIdx + 1).join('\n') : '';
  const references = refBlock ? parseReferenceBlock(refBlock) : [];

  return {
    id: `doc-${makeShortId()}`,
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
