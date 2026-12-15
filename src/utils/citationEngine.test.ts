import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditCompliance,
  detectAllCitations,
  formatInTextCitation,
  formatReference,
  getOrderedReferences,
  parseParagraphSegments,
  parseRawReferenceLine,
} from './citationEngine';
import type { ManuscriptDocument } from '../types/manuscript';

test('parseRawReferenceLine parses Vancouver JGI reference with DOI accurately', () => {
  const raw =
    '22. Putri MD, Wiboworini B, Dirgahayu P. Red dragon fruit juice in reducing ros levels and insulin resistance In rats with type 2 diabetes mellitus model. J Gizi Indones. 2021;10(1):6–14. https://doi.org/10.14710/jgi.10.1.6-14';
  const parsed = parseRawReferenceLine(raw, 22);

  assert.equal(parsed.index, 22);
  assert.equal(parsed.year, '2021');
  assert.equal(parsed.volume, '10');
  assert.equal(parsed.issue, '1');
  assert.equal(parsed.pages, '6–14');
  assert.equal(parsed.doi, '10.14710/jgi.10.1.6-14');
  assert.equal(parsed.authors.length, 3);
  assert.equal(parsed.authors[0].family, 'Putri');
  assert.equal(parsed.authors[0].initials, 'M. D.');
  assert.equal(parsed.isPrimarySource, true);
});

test('formatReference generates valid APA 7th, IEEE, and JGI formats', () => {
  const ref = parseRawReferenceLine(
    '1. Solehah NZ, Prayitno A, Pamungkasari EP. The Effect of Red Dragon Fruit on ROS Plasma. Media Gizi Indones. 2022;17(2):144–50. https://doi.org/10.20473/mgi.v17i2.144-150',
    1
  );

  const apa = formatReference(ref, 'apa7');
  assert.match(apa.plainText, /^Solehah, N\. Z\., Prayitno, A\., & Pamungkasari, E\. P\. \(2022\)\./);
  assert.match(apa.plainText, /https:\/\/doi\.org\/10\.20473\/mgi\.v17i2\.144-150/);

  const ieee = formatReference(ref, 'ieee', 1);
  assert.match(ieee.plainText, /^\[1\] N\. Z\. Solehah, A\. Prayitno, and E\. P\. Pamungkasari, "The Effect of Red Dragon Fruit on ROS Plasma,"/);
  assert.match(ieee.plainText, /vol\. 17, no\. 2, pp\. 144–50, 2022/);

  const jgi = formatReference(ref, 'jgi-submission', 1);
  assert.match(jgi.plainText, /^1\. Solehah NZ, Prayitno A, Pamungkasari EP\./);
});

test('getOrderedReferences sorts alphabetically for APA 7th and numerically for IEEE/JGI', () => {
  const r1 = parseRawReferenceLine('1. Zahra S. Title A. J Ilm. 2019;19(1):12–27.', 1);
  const r2 = parseRawReferenceLine('2. Amiot MJ. Title B. Obes Rev. 2016;17(1):573–86.', 2);

  const apaSorted = getOrderedReferences([r1, r2], 'apa7');
  assert.equal(apaSorted[0].authors[0].family, 'Amiot');
  assert.equal(apaSorted[1].authors[0].family, 'Zahra');

  const ieeeSorted = getOrderedReferences([r2, r1], 'ieee');
  assert.equal(ieeeSorted[0].index, 1);
  assert.equal(ieeeSorted[1].index, 2);
});

test('parseParagraphSegments transforms canonical citations across JGI, IEEE, and APA 7th', () => {
  const r1 = parseRawReferenceLine('1. Sistilli G, Kalendova V, Cajka T. Krill Oil Supplementation. Nutrients. 2021;13(1):1–24.', 1);
  const r2 = parseRawReferenceLine('2. Wang J, Liao B. Antioxidant Supplementation. Oxid Med. 2022;1:1–20.', 2);
  const refs = [r1, r2];
  const text = 'Recent studies confirmed this mechanism{{cite:1}} and meta-analyses agreed{{cite:2}}.';

  const ieeeSegs = parseParagraphSegments(text, refs, 'ieee');
  const ieeeCitations = ieeeSegs.filter((s) => s.type === 'citation').map((s) => s.content);
  assert.deepEqual(ieeeCitations, ['[1]', '[2]']);

  const apaSegs = parseParagraphSegments(text, refs, 'apa7');
  const apaCitations = apaSegs.filter((s) => s.type === 'citation').map((s) => s.content);
  assert.deepEqual(apaCitations, ['(Sistilli et al., 2021)', '(Wang & Liao, 2022)']);

  const jgiSegs = parseParagraphSegments(text, refs, 'jgi-submission');
  const jgiCitations = jgiSegs.filter((s) => s.type === 'citation').map((s) => s.content);
  assert.deepEqual(jgiCitations, ['1', '2']);
});

test('detectAllCitations and auditCompliance identify missing references and JGI rules', () => {
  const r1 = parseRawReferenceLine('1. Khodaee GH, Saeidi M. Childhood obesity. Int J Pediatr. 2016;4(28):1591–601.', 1);
  const doc: ManuscriptDocument = {
    id: 'test-doc',
    title: 'Effect of red dragon fruit juice on leptin levels',
    runningHead: 'DRAGON FRUIT ON LEPTIN',
    journalMeta: {
      journalName: 'Jurnal Gizi Indonesia',
      volume: '14',
      issue: '2',
      monthYear: 'June 2026',
      pages: '111-117',
      receivedDate: '6 August 2025',
      revisedDate: '10 December 2025',
      acceptedDate: '19 January 2026',
      publishedDate: '30 June 2026',
      doi: '10.14710/jgi.14.2.111-117',
      issnOnline: '2338-3119',
      issnPrint: '1858-4942',
    },
    authors: [{ id: 'a1', name: 'Novia Zuriatun Solehah', affiliation: 'Universitas Bumigora', isCorresponding: true, email: 'novia@test.ac.id' }],
    abstract: {
      background: 'bg',
      objective: 'obj',
      method: 'met',
      results: 'res',
      conclusion: 'conc',
      keywords: ['red dragon fruit', 'leptin', 'obesity'],
    },
    sections: [
      { id: 's1', heading: 'INTRODUCTION', level: 1, paragraphs: ['Obesity rises globally{{cite:1}} and leptin rises{{cite:99}}.'] },
    ],
    tables: [],
    figures: [],
    references: [r1],
    updatedAt: '2026-12-15T00:00:00Z',
  };

  const detected = detectAllCitations(doc);
  assert.equal(detected.occurrences.length, 2);
  assert.deepEqual(detected.missingIndices, [99]);

  const audit = auditCompliance(doc, 'jgi-submission');
  const integrity = audit.find((c) => c.id === 'citation-integrity');
  assert.equal(integrity?.severity, 'fail');
  assert.equal(formatInTextCitation([1], [r1], 'apa7'), '(Khodaee & Saeidi, 2016)');
});

test('decimals like 1.9 billion and 10.5 g are never treated as citations', () => {
  const r1 = parseRawReferenceLine('1. Rebello CJ. Is leptin the link? Int J Obes. 2020;44(9):1810–7.', 1);
  const r2 = parseRawReferenceLine('2. Wang J. Antioxidant Supplementation. Oxid Med Cell Longev. 2022;1–20.', 2);

  assert.equal(r1.title, 'Is leptin the link?');
  assert.equal(r1.journal, 'Int J Obes');
  assert.equal(r2.pages, '1–20');
  assert.equal(r2.volume, undefined);

  const text = 'Obesity reached 1.9 billion adults and dose was 10.5 g/200 g BW.{{cite:1}}';
  const ieeeSegs = parseParagraphSegments(text, [r1, r2], 'ieee');
  const citations = ieeeSegs.filter((s) => s.type === 'citation');
  assert.equal(citations.length, 1);
  assert.equal(citations[0].content, '[1]');
});

