export type FormattingStyle = 'jgi-submission' | 'jgi-published' | 'apa7' | 'ieee';

export interface ManuscriptAuthor {
  id: string;
  name: string;
  affiliation: string;
  isCorresponding: boolean;
  email?: string;
}

export interface StructuredAbstract {
  background: string;
  objective: string;
  method: string;
  results: string;
  conclusion: string;
  keywords: string[];
}

export interface ManuscriptTable {
  id: string;
  number: number;
  title: string;
  headers: string[];
  rows: string[][];
  footnote?: string;
  source?: string;
  afterSectionId?: string;
}

export interface ManuscriptFigure {
  id: string;
  number: number;
  title: string;
  caption: string;
  dataSeries?: {
    labels: string[];
    baseline: number[];
    post: number[];
    baselineLabel: string;
    postLabel: string;
    yAxisLabel: string;
  };
  afterSectionId?: string;
}

export interface ManuscriptSection {
  id: string;
  heading: string;
  level: 1 | 2;
  paragraphs: string[];
}

export interface ParsedAuthorName {
  family: string;
  given: string;
  initials: string;
  raw: string;
}

export type SourceType = 'journal' | 'book' | 'report' | 'conference' | 'web';

export interface ReferenceEntry {
  id: string;
  index: number; // 1-based original/appearance index
  authors: ParsedAuthorName[];
  hasEtAl?: boolean;
  year: string;
  title: string;
  journal: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  url?: string;
  sourceType: SourceType;
  isPrimarySource: boolean;
  raw: string;
}

export interface CitationOccurrence {
  id: string;
  sectionId: string;
  sectionHeading: string;
  paragraphIndex: number;
  rawMatch: string;
  detectedStyle: 'superscript' | 'ieee-bracket' | 'apa-author-year' | 'token';
  refIndices: number[];
  unresolved: boolean;
  contextSnippet: string;
}

export type ComplianceSeverity = 'pass' | 'warning' | 'fail';

export interface ComplianceCheckItem {
  id: string;
  rule: string;
  detail: string;
  severity: ComplianceSeverity;
  standard: 'JGI' | 'APA' | 'IEEE' | 'General';
}

export interface ManuscriptDocument {
  id: string;
  title: string;
  runningHead: string;
  journalMeta: {
    journalName: string;
    volume: string;
    issue: string;
    monthYear: string;
    pages: string;
    receivedDate: string;
    revisedDate: string;
    acceptedDate: string;
    publishedDate: string;
    doi: string;
    issnOnline: string;
    issnPrint: string;
    logoDataUrl?: string;
    logoPosition?: 'left' | 'center' | 'right';
    logoSize?: 'sm' | 'md' | 'lg';
    logoPlacement?: 'all' | 'jgi-only';
  };
  authors: ManuscriptAuthor[];
  abstract: StructuredAbstract;
  sections: ManuscriptSection[];
  tables: ManuscriptTable[];
  figures: ManuscriptFigure[];
  references: ReferenceEntry[];
  sourceFileName?: string;
  updatedAt: string;
}

export interface CollaboratorPresence {
  clientId: string;
  name: string;
  color: string;
  activeSectionId?: string;
  joinedAt: string;
}

export interface ReviewComment {
  id: string;
  sectionId: string;
  sectionLabel: string;
  authorName: string;
  authorColor: string;
  text: string;
  resolved: boolean;
  createdAt: string;
}

export interface CollabRoomState {
  roomId: string;
  style: FormattingStyle;
  document: ManuscriptDocument;
  collaborators: CollaboratorPresence[];
  comments: ReviewComment[];
}
