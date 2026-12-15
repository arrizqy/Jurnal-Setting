import type {
  CitationOccurrence,
  ComplianceCheckItem,
  FormattingStyle,
  ManuscriptDocument,
  ParsedAuthorName,
  ReferenceEntry,
  SourceType,
} from '../types/manuscript.ts';

/**
 * Splits a Vancouver/JGI author token like "Solehah NZ" or "Imamura F" or "Besten G Den"
 * or an APA token like "Solehah, N. Z." into structured author parts.
 */
export function parseAuthorToken(raw: string): ParsedAuthorName {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { family: 'Unknown', given: '', initials: '', raw: cleaned };
  }

  // APA style: "Family, G. M."
  if (cleaned.includes(',')) {
    const [familyPart, givenPart = ''] = cleaned.split(',', 2);
    const family = familyPart.trim();
    const letters = givenPart.replace(/[^A-Za-z]/g, '').toUpperCase();
    const initials = letters
      .split('')
      .map((ch) => `${ch}.`)
      .join(' ');
    return {
      family,
      given: givenPart.trim(),
      initials,
      raw: cleaned,
    };
  }

  // Vancouver style: "Family AB" or "Besten G Den" or "Kemenkes RI"
  const parts = cleaned.split(' ');
  if (parts.length === 1) {
    return { family: parts[0], given: '', initials: '', raw: cleaned };
  }

  const lastToken = parts[parts.length - 1];
  // Check if last token looks like initials (1-3 uppercase letters)
  if (/^[A-Z]{1,3}$/.test(lastToken)) {
    const family = parts.slice(0, -1).join(' ');
    const initials = lastToken
      .split('')
      .map((ch) => `${ch}.`)
      .join(' ');
    return {
      family,
      given: lastToken,
      initials,
      raw: cleaned,
    };
  }

  // Check if second token is single initial e.g. "Besten G Den"
  if (parts.length >= 3 && /^[A-Z]{1,2}$/.test(parts[1])) {
    const family = `${parts[0]} ${parts.slice(2).join(' ')}`;
    const initials = parts[1]
      .split('')
      .map((ch) => `${ch}.`)
      .join(' ');
    return {
      family,
      given: parts[1],
      initials,
      raw: cleaned,
    };
  }

  // IEEE style: "N. Z. Solehah"
  if (/^[A-Z]\./.test(parts[0])) {
    const initialTokens: string[] = [];
    let idx = 0;
    while (idx < parts.length - 1 && /^[A-Z]\.?$/.test(parts[idx])) {
      initialTokens.push(parts[idx].replace(/\.$/, '') + '.');
      idx++;
    }
    const family = parts.slice(idx).join(' ');
    return {
      family: family || parts[parts.length - 1],
      given: initialTokens.join(' '),
      initials: initialTokens.join(' '),
      raw: cleaned,
    };
  }

  // Default fallback: last word is family
  const family = parts[parts.length - 1];
  const givenParts = parts.slice(0, -1);
  const initials = givenParts
    .map((p) => `${p.charAt(0).toUpperCase()}.`)
    .join(' ');
  return {
    family,
    given: givenParts.join(' '),
    initials,
    raw: cleaned,
  };
}

export function inferSourceType(raw: string, journal: string): { sourceType: SourceType; isPrimarySource: boolean } {
  const lower = `${raw} ${journal}`.toLowerCase();
  if (/\b(proc|conference|symposium|ieee|acm|pekan|prosiding)\b/.test(lower)) {
    return { sourceType: 'conference', isPrimarySource: true };
  }
  if (/\b(laporan|report|kemenkes|who|riskesdas|guidelines|manual)\b/.test(lower)) {
    return { sourceType: 'report', isPrimarySource: false };
  }
  if (/\b(edition|press|publisher|book|b978)\b/.test(lower)) {
    return { sourceType: 'book', isPrimarySource: false };
  }
  if (journal.trim().length > 0 || /;\s*\d{4}/.test(raw) || /doi\.org/i.test(raw)) {
    return { sourceType: 'journal', isPrimarySource: true };
  }
  return { sourceType: 'web', isPrimarySource: false };
}

/**
 * Parses raw reference text lines (Vancouver, APA, or IEEE) into structured ReferenceEntry objects.
 */
export function parseRawReferenceLine(line: string, fallbackIndex: number): ReferenceEntry {
  const trimmed = line.trim();
  const id = `ref-${fallbackIndex}-${Math.abs(hashString(trimmed))}`;

  // Strip leading number: "1. ", "[1] ", "1) "
  let index = fallbackIndex;
  let body = trimmed;
  const leadingNum = trimmed.match(/^(?:\[(\d+)\]|(\d+)[.)])\s+(.*)$/);
  if (leadingNum) {
    index = parseInt(leadingNum[1] || leadingNum[2], 10) || fallbackIndex;
    body = leadingNum[3].trim();
  }

  // Extract DOI or URL
  let doi: string | undefined;
  let url: string | undefined;
  const doiMatch = body.match(/https?:\/\/(?:dx\.)?doi\.org\/([^\s,;]+)/i) || body.match(/\bdoi:\s*([^\s,;]+)/i);
  if (doiMatch) {
    doi = doiMatch[1].replace(/[.)]+$/, '');
    body = body.replace(doiMatch[0], '').trim();
  } else {
    const urlMatch = body.match(/https?:\/\/[^\s,;]+/i);
    if (urlMatch) {
      url = urlMatch[0].replace(/[.)]+$/, '');
      body = body.replace(urlMatch[0], '').trim();
    }
  }

  // Try APA style first: "Authors (2021). Title. Journal, 12(3), 45-60."
  const apaMatch = body.match(/^(.+?)\s*\((\d{4}[a-z]?)\)\.\s*(.+)$/);
  if (apaMatch) {
    const authorsRaw = apaMatch[1].trim();
    const year = apaMatch[2].replace(/[a-z]/g, '');
    const rest = apaMatch[3].trim();
    const parts = rest.split(/\.\s+/);
    const title = (parts[0] || rest).replace(/\.$/, '').trim();
    const tail = parts.slice(1).join('. ').trim();
    const volMatch = tail.match(/^([^,]+),\s*(\d+)(?:\((\d+)\))?(?:,\s*([\d–-]+))?/);
    const journal = volMatch ? volMatch[1].trim() : tail.replace(/\.$/, '');
    const authors = splitApaAuthors(authorsRaw);
    const { sourceType, isPrimarySource } = inferSourceType(trimmed, journal);

    return {
      id,
      index,
      authors,
      year,
      title,
      journal,
      volume: volMatch?.[2],
      issue: volMatch?.[3],
      pages: volMatch?.[4],
      doi,
      url,
      sourceType,
      isPrimarySource,
      raw: trimmed,
    };
  }

  // Try IEEE style: 'A. B. Author, "Title," Journal, vol. 10, no. 2, pp. 1-5, 2021.'
  const ieeeMatch = body.match(/^(.+?),\s*"([^"]+?),?"\s*(.+)$/);
  if (ieeeMatch) {
    const authorsRaw = ieeeMatch[1].trim();
    const title = ieeeMatch[2].trim();
    const tail = ieeeMatch[3].trim();
    const yearMatch = tail.match(/\b(19\d{2}|20\d{2})\b/);
    const year = yearMatch ? yearMatch[1] : '2024';
    const volMatch = tail.match(/vol\.\s*(\d+)/i);
    const noMatch = tail.match(/no\.\s*(\d+)/i);
    const ppMatch = tail.match(/pp\.\s*([\d–-]+)/i);
    const journal = tail.split(',')[0]?.trim() || '';
    const authors = authorsRaw
      .split(/,\s*and\s+|\s+and\s+|,\s*/i)
      .map((a) => a.trim())
      .filter(Boolean)
      .map(parseAuthorToken);
    const { sourceType, isPrimarySource } = inferSourceType(trimmed, journal);

    return {
      id,
      index,
      authors,
      year,
      title,
      journal,
      volume: volMatch?.[1],
      issue: noMatch?.[1],
      pages: ppMatch?.[1],
      doi,
      url,
      sourceType,
      isPrimarySource,
      raw: trimmed,
    };
  }

  // Vancouver / JGI style: "Author AB, Author CD, et al. Title here. Journal Abbrev. 2021;10(2):12-20."
  const vanParts = body
    .replace(/([.?])\s+/g, '$1\n')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const authorsRaw = (vanParts[0] || '').replace(/\.$/, '');
  const hasEtAl = /\bet\s+al\b/i.test(authorsRaw);
  const authorTokens = authorsRaw
    .replace(/,?\s*\bet\s+al\.?/gi, '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const authors = authorTokens.map(parseAuthorToken);

  let title = '';
  let journal = '';
  let year = '';
  let volume: string | undefined;
  let issue: string | undefined;
  let pages: string | undefined;

  // Find segment containing "YEAR;..."
  const metaIndex = vanParts.findIndex((seg, idx) => idx >= 1 && /\b(19\d{2}|20\d{2})\s*;/.test(seg));
  if (metaIndex !== -1) {
    if (metaIndex === 2) {
      title = (vanParts[1] || '').replace(/\.$/, '').trim();
      journal = '';
    } else if (metaIndex >= 3) {
      title = vanParts
        .slice(1, metaIndex - 1)
        .join(' ')
        .replace(/\.$/, '')
        .trim();
      journal = vanParts[metaIndex - 1].replace(/\.$/, '').trim();
    } else {
      title = (vanParts[1] || '').replace(/\.$/, '').trim();
    }

    const metaSeg = vanParts[metaIndex];
    // Handle both "2022;17(2):144-150" and "2022;1-20" (page-only range)
    const fullMeta = metaSeg.match(
      /(19\d{2}|20\d{2})\s*;\s*(?:(\d+)(?:\(([^)]+)\))?\s*:\s*([\dA-Za-z–-]+)|(\d+[–-]\d+)|(\d+))?/
    );
    if (fullMeta) {
      year = fullMeta[1];
      if (fullMeta[5]) {
        // Page-only range like "2022;1–20." or "2020;151–207."
        pages = fullMeta[5];
      } else if (fullMeta[2]) {
        volume = fullMeta[2];
        issue = fullMeta[3];
        pages = fullMeta[4];
      } else if (fullMeta[6]) {
        volume = fullMeta[6];
      }
    }
  } else {
    title = (vanParts[1] || body).replace(/\.$/, '').trim();
    journal = (vanParts[2] || '').replace(/\.$/, '').trim();
    const ym = body.match(/\b(19\d{2}|20\d{2})\b/);
    year = ym ? ym[1] : '2024';
  }

  const { sourceType, isPrimarySource } = inferSourceType(trimmed, journal);

  return {
    id,
    index,
    authors: authors.length > 0 ? authors : [{ family: 'Unknown', given: '', initials: '', raw: authorsRaw }],
    hasEtAl,
    year: year || '2024',
    title: title.replace(/\.$/, '').trim(),
    journal: journal.replace(/\.$/, '').trim(),
    volume,
    issue,
    pages,
    doi,
    url,
    sourceType,
    isPrimarySource,
    raw: trimmed,
  };
}

function splitApaAuthors(authorsRaw: string): ParsedAuthorName[] {
  // Match pairs like "Solehah, N. Z." separated by ", &" or "&" or ","
  const cleaned = authorsRaw.replace(/\s*&\s*/g, ', ');
  const tokens: string[] = [];
  const regex = /([^,]+,\s*(?:[A-Z]\.\s*)+)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(cleaned)) !== null) {
    tokens.push(m[1].trim().replace(/,$/, ''));
  }
  if (tokens.length > 0) {
    return tokens.map(parseAuthorToken);
  }
  return [parseAuthorToken(authorsRaw)];
}

export function parseReferenceBlock(rawBlock: string): ReferenceEntry[] {
  const lines = rawBlock
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Merge wrapped lines that don't start with a new reference number/author if numbered
  const merged: string[] = [];
  for (const line of lines) {
    const startsNew = /^(?:\[\d+\]|\d+[.)])\s+/.test(line);
    if (startsNew || merged.length === 0) {
      merged.push(line);
    } else if (/^https?:\/\//i.test(line) || merged[merged.length - 1].length < 40) {
      merged[merged.length - 1] += ' ' + line;
    } else {
      merged.push(line);
    }
  }

  return merged.map((line, i) => parseRawReferenceLine(line, i + 1));
}

/**
 * Formats a ReferenceEntry according to JGI/Vancouver, APA 7th, or IEEE.
 * Returns structured parts so both React preview and docx exporter can render italics cleanly.
 */
export interface FormattedReferenceParts {
  prefix: string;
  beforeItalic: string;
  italicPart: string;
  afterItalic: string;
  doiLink?: string;
  plainText: string;
}

export function formatReference(ref: ReferenceEntry, style: FormattingStyle, displayIndex?: number): FormattedReferenceParts {
  const idx = displayIndex ?? ref.index;
  const doiStr = ref.doi ? `https://doi.org/${ref.doi}` : ref.url || '';

  if (style === 'apa7') {
    const formattedAuthors = ref.authors
      .slice(0, 20)
      .map((a) => (a.initials ? `${a.family}, ${a.initials}` : a.family));
    let authorStr = '';
    if (formattedAuthors.length === 1) {
      authorStr = formattedAuthors[0];
    } else if (formattedAuthors.length === 2) {
      authorStr = `${formattedAuthors[0]}, & ${formattedAuthors[1]}`;
    } else if (formattedAuthors.length > 2) {
      authorStr = `${formattedAuthors.slice(0, -1).join(', ')}, & ${formattedAuthors[formattedAuthors.length - 1]}`;
    }
    if (ref.hasEtAl && formattedAuthors.length >= 1) {
      authorStr = `${formattedAuthors.join(', ')}, et al.`;
    }

    const beforeItalic = `${authorStr} (${ref.year || 'n.d.'}). ${ref.title}. `;
    const journalItalic = ref.journal ? `${ref.journal}` : '';
    const volPart = ref.volume ? `, ${ref.volume}` : '';
    const issuePart = ref.issue ? `(${ref.issue})` : '';
    const pagesPart = ref.pages ? `, ${ref.pages}` : '';
    const afterItalic = `${issuePart}${pagesPart}.`;
    const italicCombined = journalItalic ? `${journalItalic}${volPart}` : '';
    const plainText = `${beforeItalic}${italicCombined}${afterItalic}${doiStr ? ` ${doiStr}` : ''}`.replace(/\s+/g, ' ').trim();

    return {
      prefix: '',
      beforeItalic,
      italicPart: italicCombined,
      afterItalic,
      doiLink: doiStr || undefined,
      plainText,
    };
  }

  if (style === 'ieee') {
    const formattedAuthors = ref.authors.map((a) => (a.initials ? `${a.initials} ${a.family}` : a.family));
    let authorStr = '';
    if (formattedAuthors.length === 1) {
      authorStr = formattedAuthors[0];
    } else if (formattedAuthors.length === 2) {
      authorStr = `${formattedAuthors[0]} and ${formattedAuthors[1]}`;
    } else if (formattedAuthors.length >= 3 && formattedAuthors.length <= 6) {
      authorStr = `${formattedAuthors.slice(0, -1).join(', ')}, and ${formattedAuthors[formattedAuthors.length - 1]}`;
    } else if (formattedAuthors.length > 6) {
      authorStr = `${formattedAuthors[0]} et al.`;
    }
    if (ref.hasEtAl && formattedAuthors.length <= 6) {
      authorStr = `${formattedAuthors.join(', ')} et al.`;
    }

    const prefix = `[${idx}] `;
    const beforeItalic = `${authorStr}, "${ref.title}," `;
    const italicPart = ref.journal || '';
    const details: string[] = [];
    if (ref.volume) details.push(`vol. ${ref.volume}`);
    if (ref.issue) details.push(`no. ${ref.issue}`);
    if (ref.pages) details.push(`pp. ${ref.pages}`);
    if (ref.year) details.push(ref.year);
    const afterItalic = details.length > 0 ? `, ${details.join(', ')}.` : '.';
    const doiPart = ref.doi ? ` doi: ${ref.doi}.` : ref.url ? ` Available: ${ref.url}` : '';
    const plainText = `${prefix}${beforeItalic}${italicPart}${afterItalic}${doiPart}`.replace(/\s+/g, ' ').trim();

    return {
      prefix,
      beforeItalic,
      italicPart,
      afterItalic,
      doiLink: doiPart ? doiPart.trim() : undefined,
      plainText,
    };
  }

  // JGI / Vancouver style (default)
  const formattedAuthors = ref.authors
    .slice(0, 6)
    .map((a) => (a.given ? `${a.family} ${a.given.replace(/[^A-Za-z]/g, '')}` : a.family));
  const authorStr = ref.hasEtAl || ref.authors.length > 6 ? `${formattedAuthors.join(', ')}, et al.` : `${formattedAuthors.join(', ')}.`;
  const prefix = `${idx}. `;
  const volIssue = ref.volume ? `${ref.volume}${ref.issue ? `(${ref.issue})` : ''}` : '';
  const pages = ref.pages ? `:${ref.pages}` : '';
  const meta = `${ref.year};${volIssue}${pages}.`;
  const beforeItalic = `${authorStr} ${ref.title}. ${ref.journal ? `${ref.journal}. ` : ''}${meta}`;
  const plainText = `${prefix}${beforeItalic}${doiStr ? ` ${doiStr}` : ''}`.replace(/\s+/g, ' ').trim();

  return {
    prefix,
    beforeItalic,
    italicPart: '',
    afterItalic: '',
    doiLink: doiStr || undefined,
    plainText,
  };
}

/**
 * Returns references sorted per the active standard:
 * - APA 7th: sorted alphabetically by first author surname, then year
 * - JGI & IEEE: ordered by appearance/index
 */
export function getOrderedReferences(references: ReferenceEntry[], style: FormattingStyle): ReferenceEntry[] {
  if (style === 'apa7') {
    return [...references].sort((a, b) => {
      const famA = (a.authors[0]?.family || '').toLowerCase();
      const famB = (b.authors[0]?.family || '').toLowerCase();
      if (famA !== famB) return famA.localeCompare(famB);
      return (a.year || '').localeCompare(b.year || '');
    });
  }
  return [...references].sort((a, b) => a.index - b.index);
}

/**
 * Formats an inline citation token for a list of 1-based reference indices in the target style.
 */
export function formatInTextCitation(refIndices: number[], references: ReferenceEntry[], style: FormattingStyle): string {
  if (refIndices.length === 0) return '';

  if (style === 'ieee') {
    return `[${refIndices.join('], [')}]`;
  }

  if (style === 'apa7') {
    const parts = refIndices.map((idx) => {
      const ref = references.find((r) => r.index === idx);
      if (!ref) return `Ref ${idx}`;
      const firstFamily = ref.authors[0]?.family || 'Unknown';
      if (ref.hasEtAl || ref.authors.length >= 3) {
        return `${firstFamily} et al., ${ref.year || 'n.d.'}`;
      }
      if (ref.authors.length === 2) {
        return `${firstFamily} & ${ref.authors[1].family}, ${ref.year || 'n.d.'}`;
      }
      return `${firstFamily}, ${ref.year || 'n.d.'}`;
    });
    return `(${parts.join('; ')})`;
  }

  // JGI superscript token marker
  return `^${refIndices.join(',')}^`;
}

export interface RenderedSegment {
  type: 'text' | 'citation';
  content: string;
  refIndices?: number[];
  unresolved?: boolean;
}

/**
 * Detects citations in paragraph text:
 * - Canonical token: {{cite:1,2}}
 * - Superscript token: ^1,2^
 * - IEEE brackets: [1] or [1, 2] or [1-3]
 * - Trailing numeric superscript after punctuation in raw text: .1 or .2,3 or .19,20,21
 * - Author-year parenthetical: (Sistilli et al., 2021) or (Budianto, 2015)
 */
export function parseParagraphSegments(
  paragraph: string,
  references: ReferenceEntry[],
  targetStyle: FormattingStyle
): RenderedSegment[] {
  // Combined pattern in priority order (lookbehind-free for universal WebKit/Safari compatibility)
  const pattern =
    /(\{\{cite:([\d,\s-]+)\}\}|\^([\d,\s-]+)\^|\[(\d+(?:\s*[-–,]\s*\d+)*)\]|(^|[^\d]|(?:19|20)\d{2}|[A-Za-z]+-?\d+)([.!?%\)\]])(\d{1,2}(?:,\d{1,2})*)(?=\s|$|[A-Z])|\(([A-Z][A-Za-z-]+(?:\s+(?:&|and)\s+[A-Z][A-Za-z-]+|\s+et\s+al\.)?,\s*\d{4}[a-z]?(?:;\s*[A-Z][A-Za-z-]+(?:\s+et\s+al\.)?,\s*\d{4}[a-z]?)*)\))/g;

  const segments: RenderedSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(paragraph)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: paragraph.slice(lastIndex, match.index),
      });
    }

    const trailingPrefix = match[5] !== undefined || match[6] !== undefined ? `${match[5] || ''}${match[6] || ''}` : '';
    let indices: number[] = [];
    if (match[2] || match[3] || match[4] || match[7]) {
      const numStr = match[2] || match[3] || match[4] || match[7];
      indices = expandCitationRange(numStr);
    } else if (match[8]) {
      // Author-Year lookup
      indices = matchAuthorYearToRefs(match[8], references);
    }

    // Avoid false positive on plain numbers
    const isLikelyFalsePositive = indices.some((n) => n <= 0 || n > Math.max(references.length + 5, 100));

    if (indices.length === 0 && !match[8]) {
      segments.push({ type: 'text', content: match[0] });
    } else if (isLikelyFalsePositive && match[7]) {
      segments.push({ type: 'text', content: match[0] });
    } else {
      if (trailingPrefix) {
        segments.push({ type: 'text', content: trailingPrefix });
      }
      const unresolved = indices.length === 0 || indices.some((idx) => !references.some((r) => r.index === idx));
      let formatted = match[7] || match[0];

      if (indices.length > 0) {
        if (targetStyle === 'ieee') {
          formatted = `[${indices.join('], [')}]`;
        } else if (targetStyle === 'apa7') {
          formatted = formatInTextCitation(indices, references, 'apa7');
        } else {
          formatted = indices.join(',');
        }
      }

      segments.push({
        type: 'citation',
        content: formatted,
        refIndices: indices,
        unresolved,
      });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < paragraph.length) {
    segments.push({
      type: 'text',
      content: paragraph.slice(lastIndex),
    });
  }

  return segments;
}

function expandCitationRange(numStr: string): number[] {
  const result: number[] = [];
  const parts = numStr.split(',').map((s) => s.trim());
  for (const part of parts) {
    const rangeMatch = part.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (end >= start && end - start <= 20) {
        for (let i = start; i <= end; i++) result.push(i);
      }
    } else {
      const n = parseInt(part, 10);
      if (!Number.isNaN(n)) result.push(n);
    }
  }
  return result;
}

function matchAuthorYearToRefs(authorYearExpr: string, references: ReferenceEntry[]): number[] {
  const items = authorYearExpr.split(';').map((s) => s.trim());
  const matched: number[] = [];
  for (const item of items) {
    const m = item.match(/^([A-Za-z-]+).*?(\d{4})/);
    if (!m) continue;
    const surname = m[1].toLowerCase();
    const year = m[2];
    const found = references.find(
      (r) =>
        r.year === year &&
        r.authors.some((a) => a.family.toLowerCase() === surname || a.family.toLowerCase().includes(surname))
    );
    if (found) matched.push(found.index);
  }
  return matched;
}

/**
 * Scans entire manuscript to detect every citation occurrence and link against bibliography.
 */
export function detectAllCitations(doc: ManuscriptDocument): {
  occurrences: CitationOccurrence[];
  citedIndices: Set<number>;
  uncitedReferences: ReferenceEntry[];
  missingIndices: number[];
} {
  const occurrences: CitationOccurrence[] = [];
  const citedIndices = new Set<number>();
  const missingSet = new Set<number>();

  doc.sections.forEach((sec) => {
    sec.paragraphs.forEach((p, pIdx) => {
      const segs = parseParagraphSegments(p, doc.references, 'jgi-submission');
      let charOffset = 0;
      segs.forEach((seg, sIdx) => {
        if (seg.type === 'citation') {
          const refIndices = seg.refIndices || [];
          refIndices.forEach((idx) => {
            citedIndices.add(idx);
            if (!doc.references.some((r) => r.index === idx)) {
              missingSet.add(idx);
            }
          });
          const snippetStart = Math.max(0, charOffset - 28);
          const snippetEnd = Math.min(p.length, charOffset + seg.content.length + 28);
          let detectedStyle: CitationOccurrence['detectedStyle'] = 'superscript';
          if (seg.content.startsWith('[')) detectedStyle = 'ieee-bracket';
          else if (seg.content.startsWith('(')) detectedStyle = 'apa-author-year';
          else if (p.includes(`{{cite:${refIndices.join(',')}}}`)) detectedStyle = 'token';

          occurrences.push({
            id: `occ-${sec.id}-${pIdx}-${sIdx}`,
            sectionId: sec.id,
            sectionHeading: sec.heading,
            paragraphIndex: pIdx,
            rawMatch: seg.content,
            detectedStyle,
            refIndices,
            unresolved: Boolean(seg.unresolved),
            contextSnippet: p.slice(snippetStart, snippetEnd).replace(/\{\{cite:([^}]+)\}\}/g, '[$1]'),
          });
        }
        charOffset += seg.content.length;
      });
    });
  });

  const uncitedReferences = doc.references.filter((r) => !citedIndices.has(r.index));
  const missingIndices = Array.from(missingSet).sort((a, b) => a - b);

  return {
    occurrences,
    citedIndices,
    uncitedReferences,
    missingIndices,
  };
}

/**
 * Evaluates manuscript compliance against JGI UNDIP, APA 7th, and IEEE rules.
 */
export function auditCompliance(doc: ManuscriptDocument, style: FormattingStyle): ComplianceCheckItem[] {
  const checks: ComplianceCheckItem[] = [];
  const titleWords = doc.title.trim().split(/\s+/).filter(Boolean).length;
  const { occurrences, uncitedReferences, missingIndices } = detectAllCitations(doc);

  // 1. Title word count (JGI rule: max 16 words)
  checks.push({
    id: 'jgi-title-length',
    standard: 'JGI',
    rule: 'Panjang Judul Maksimal 16 Kata',
    detail: `${titleWords} kata terdeteksi (batas JGI UNDIP: ≤ 16 kata, Sentence case, tanpa singkatan).`,
    severity: titleWords <= 16 ? 'pass' : 'warning',
  });

  // 2. Authors without academic titles
  const academicTitleRegex = /\b(Dr|Prof|Ir|S\.Gz|S\.Kep|M\.Kes|M\.Si|M\.Sc|Ph\.D|Sp\.GK|SKM)\b\.?/i;
  const hasTitles = doc.authors.some((a) => academicTitleRegex.test(a.name));
  const correspondingCount = doc.authors.filter((a) => a.isCorresponding && a.email?.trim()).length;
  checks.push({
    id: 'jgi-author-format',
    standard: 'JGI',
    rule: 'Nama Penulis Tanpa Gelar & 1 Email Korespondensi',
    detail: hasTitles
      ? 'Terdeteksi gelar akademik pada nama penulis — pedoman JGI melarang penulisan gelar.'
      : `${doc.authors.length} penulis tanpa gelar, ${correspondingCount} penulis korespondensi aktif.`,
    severity: !hasTitles && correspondingCount === 1 ? 'pass' : 'warning',
  });

  // 3. Structured Abstract & 3-5 Keywords
  const absComplete = Boolean(
    doc.abstract.background.trim() &&
      doc.abstract.objective.trim() &&
      doc.abstract.method.trim() &&
      doc.abstract.results.trim() &&
      doc.abstract.conclusion.trim()
  );
  const kwCount = doc.abstract.keywords.length;
  checks.push({
    id: 'jgi-abstract',
    standard: 'JGI',
    rule: 'Abstrak Terstruktur & 3–5 Kata Kunci',
    detail: `Struktur IMRAD ${absComplete ? 'lengkap' : 'belum lengkap'} · ${kwCount} kata kunci terdeteksi.`,
    severity: absComplete && kwCount >= 3 && kwCount <= 6 ? 'pass' : 'warning',
  });

  // 4. Primary source ratio (>= 80%)
  const totalRefs = doc.references.length;
  const primaryCount = doc.references.filter((r) => r.isPrimarySource).length;
  const primaryPct = totalRefs > 0 ? Math.round((primaryCount / totalRefs) * 100) : 0;
  checks.push({
    id: 'jgi-primary-refs',
    standard: 'JGI',
    rule: 'Minimal 80% Sumber Pustaka Primer',
    detail: `${primaryCount} dari ${totalRefs} referensi (${primaryPct}%) merupakan artikel jurnal/prosiding primer.`,
    severity: primaryPct >= 80 ? 'pass' : 'warning',
  });

  // 5. Reference recency (last 10 years, relative to 2026)
  const recentCount = doc.references.filter((r) => {
    const y = parseInt(r.year, 10);
    return !Number.isNaN(y) && y >= 2016;
  }).length;
  const recentPct = totalRefs > 0 ? Math.round((recentCount / totalRefs) * 100) : 0;
  checks.push({
    id: 'jgi-recency',
    standard: 'JGI',
    rule: 'Referensi 10 Tahun Terakhir & DOI',
    detail: `${recentPct}% referensi terbit ≥ 2016 · ${doc.references.filter((r) => r.doi).length}/${totalRefs} menyertakan DOI.`,
    severity: recentPct >= 65 ? 'pass' : 'warning',
  });

  // 6. Citation cross-reference integrity
  checks.push({
    id: 'citation-integrity',
    standard: style === 'apa7' ? 'APA' : style === 'ieee' ? 'IEEE' : 'JGI',
    rule: 'Sinkronisasi Sitasi Teks & Daftar Pustaka',
    detail:
      missingIndices.length === 0 && uncitedReferences.length === 0
        ? `${occurrences.length} sitasi dalam teks cocok sempurna dengan ${totalRefs} daftar pustaka.`
        : `${occurrences.length} sitasi terdeteksi · ${missingIndices.length} hilang · ${uncitedReferences.length} belum disitasi di teks.`,
    severity: missingIndices.length > 0 ? 'fail' : uncitedReferences.length > 0 ? 'warning' : 'pass',
  });

  // 7. Page layout target
  const totalWords =
    doc.sections.reduce((acc, s) => acc + s.paragraphs.join(' ').split(/\s+/).length, 0) +
    doc.abstract.background.split(/\s+/).length;
  const estPages = Math.max(1, Math.ceil(totalWords / (style === 'ieee' ? 620 : 380)));
  checks.push({
    id: 'layout-spec',
    standard: style === 'apa7' ? 'APA' : style === 'ieee' ? 'IEEE' : 'JGI',
    rule:
      style === 'apa7'
        ? 'Format Halaman APA 7th (Letter, Margin 1 in, Spasi 2.0)'
        : style === 'ieee'
          ? 'Format Halaman IEEE (2 Kolom, TNR 10pt, Heading Romawi)'
          : 'Format Halaman JGI UNDIP (A4, Margin 2 cm, TNR 11pt, Spasi 1.5)',
    detail: `Estimasi ${estPages} halaman (~${totalWords.toLocaleString('id-ID')} kata) siap ekspor ke Word (.docx).`,
    severity: estPages <= 20 ? 'pass' : 'warning',
  });

  return checks;
}

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}
