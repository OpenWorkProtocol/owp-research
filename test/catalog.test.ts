// The catalog plane on its own terms — no surface in this file at all, which
// is the point: the corpus is knowledge, and knowledge never touches work state.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addClaims, applyRuling, citation, contradictionQuestion, coverage, detectContradictions,
  emit, emptyCatalog, gradeSource, identityKeys, ingest, load, normalizeDoi, normalizeUrl,
  open, save, shelves, type RawSource,
} from '../src/catalog.ts';

const CATALOG = join(dirname(fileURLToPath(import.meta.url)), '..', 'knowledge', 'catalog');
const scratch = () => mkdtempSync(join(tmpdir(), 'owp-catalog-'));

// ---------- dedup ----------

test('dedup: one source reached four ways is one entry, and its id never moves', () => {
  const cat = emptyCatalog();
  const first = ingest(cat, [{ title: 'Tooling structure', doi: '10.1234/x.2024.1',
    url: 'https://journals.example/x/1', publisher: 'JSE', class: 'peer-reviewed', shelf: 'm', read: true }]);
  const id = first.added[0];

  const again = ingest(cat, [
    // the DOI, spelled three legal ways, through a different URL
    { title: 'Tooling structure (mirror)', doi: 'https://doi.org/10.1234/X.2024.1', url: 'https://mirror.example/x1.pdf' },
    { title: 'Tooling structure', doi: 'doi: 10.1234/x.2024.1' },
    // the same URL with campaign junk and a trailing slash
    { title: 'Tooling structure', url: 'https://www.journals.example/x/1/?utm_source=mail&utm_campaign=q3' },
    // the same bytes under another name
    { title: 'x1.pdf', hash: 'DEADBEEF01', url: 'https://cdn.example/x1.pdf' },
    { title: 'a copy', hash: 'deadbeef01' },
  ]);
  assert.equal(again.added.length, 1, 'the hash copy is new until the hash is known on the original');
  assert.equal(cat.sources.size, 2);
  assert.equal(again.merged.length, 4);
  assert.ok(cat.sources.has(id), 'a catalog id printed in last quarter\'s brief still resolves');
  // Merging fills gaps and never downgrades: read stays read, facets union.
  assert.equal(cat.sources.get(id)!.read, true);
  assert.equal(cat.sources.get(id)!.merged_from.length, 3);
});

test('dedup: a shared title is NOT identity when either side has something stronger', () => {
  const cat = emptyCatalog();
  ingest(cat, [{ title: 'Annual report', doi: '10.1234/a.1', publisher: 'Registry' }]);
  ingest(cat, [{ title: 'Annual report', doi: '10.1234/b.2', publisher: 'Registry' }]);
  assert.equal(cat.sources.size, 2, 'two filings may share a title; two papers may not share a DOI');
  // …but with nothing stronger on either side, title+publisher is all there is.
  ingest(cat, [{ title: 'Loose note', publisher: 'nobody' }, { title: 'loose  NOTE', publisher: 'Nobody' }]);
  assert.equal(cat.sources.size, 3);
});

test('normalizers: what is identity and what is decoration', () => {
  assert.equal(normalizeUrl('https://WWW.Example.com/a/b/?utm_source=x&q=1#frag'), 'example.com/a/b?q=1');
  assert.equal(normalizeUrl('mailto:someone@example.com'), null);
  assert.equal(normalizeDoi('DOI: 10.1234/AB.9'), '10.1234/ab.9');
  assert.equal(normalizeDoi('not-a-doi'), null);
  assert.ok(identityKeys({ title: 'x' }).every(k => k.startsWith('title:')));
});

// ---------- grading ----------

test('grading: mechanical, explainable, and bounded by class', () => {
  const filing: RawSource = { title: 'f', class: 'filing', doi: '10.1/1' };
  assert.equal(gradeSource(filing, 0, 3).letter, 'A', 'a filing nobody repeats is still a filing');
  assert.equal(gradeSource({ title: 'p', class: 'press' }, 0, 2).letter, 'D', 'single-sourced press falls');
  assert.equal(gradeSource({ title: 'p', class: 'press' }, 2, 2).letter, 'B', 'corroboration promotes');
  assert.equal(gradeSource({ title: 'b', class: 'blog' }, 5, 4).letter, 'C', 'no amount of repetition makes a blog a filing');
  assert.equal(gradeSource({ title: 'x', class: 'press' }, 0, 0).letter, 'C',
    'nothing extracted yet is not a verdict — the grade waits');
  // Flags are FACTS the session interprets against the scope policy. The
  // catalog reports; it never evaluates (§7.6, one plane down).
  const paywalled = gradeSource({ title: 'g', class: 'vendor', paywalled: true }, 0, 1);
  assert.deepEqual(paywalled.flags, ['paywalled', 'unverifiable']);
  assert.ok(paywalled.why.some(w => /the scope policy decides/.test(w)));
  // One corroborator is neither a promotion nor a demotion — the rules are
  // few enough that every grade is one sentence of arithmetic.
  assert.equal(gradeSource({ title: 'p', class: 'press' }, 1, 2).letter, 'C');
  assert.equal(gradeSource({ title: 'p', class: 'press' }, 2, 2).why.length, 3);
});

test('grading: the corpus decides the grade — a claim arriving regrades its source', () => {
  const cat = emptyCatalog();
  const [press, a, b] = ingest(cat, [
    { title: 'Consolidation is here', publisher: 'The Ledger', class: 'press', url: 'https://l.example/1' },
    { title: 'HHI study', publisher: 'JSE', class: 'peer-reviewed', doi: '10.1/hhi' },
    { title: 'Buyer panel', publisher: 'OpenDev', class: 'dataset', hash: 'aa01' },
  ]).added;
  assert.equal(cat.sources.get(press)!.grade.letter, 'C', 'no claims yet');
  addClaims(cat, [
    { source: press, subject: 'market', predicate: 'trend', value: { kind: 'label', label: 'consolidating' }, quote: 'q' },
    { source: a, subject: 'market', predicate: 'trend', value: { kind: 'label', label: 'consolidating' }, quote: 'q' },
    { source: b, subject: 'market', predicate: 'trend', value: { kind: 'label', label: 'consolidating' }, quote: 'q' },
  ]);
  assert.equal(cat.sources.get(press)!.grade.letter, 'B');
  assert.equal(cat.sources.get(press)!.corroborated_by.length, 2);
});

// ---------- contradictions ----------

test('contradictions: divergence, polarity and label — with the near-misses named, not hidden', () => {
  const cat = emptyCatalog();
  const [x, y, z] = ingest(cat, [
    { title: 'X', publisher: 'P1', class: 'filing', hash: '01' },
    { title: 'Y', publisher: 'P2', class: 'vendor', hash: '02' },
    { title: 'Z', publisher: 'P3', class: 'press', hash: '03' },
  ]).added;
  const q = (source: string, n: number, unit = 'USD bn', basis = 'FY2024') =>
    ({ source, subject: 's', predicate: 'size', value: { kind: 'quantity' as const, n, unit, basis }, quote: `${n}` });
  addClaims(cat, [q(x, 4.0), q(y, 4.3), q(z, 9.0)]);
  const found = detectContradictions(cat);
  assert.equal(open(found).length, 2, '9.0 disagrees with both; 4.0 and 4.3 do not disagree with each other');
  assert.equal(open(found)[0].spread, 0.556);

  // Tolerance is the caller's: at 60% nothing above is a disagreement.
  assert.equal(open(detectContradictions(cat, 0.6)).length, 0);

  // Different denominators, different units, and one source arguing with
  // itself are all reported AND suppressed — a detector that cries wolf gets
  // switched off, and then the real ones go unseen.
  addClaims(cat, [
    { ...q(y, 12.0), value: { kind: 'quantity', n: 12, unit: 'USD bn', basis: 'FY2024 incl services' } },
    { ...q(z, 3.6), value: { kind: 'quantity', n: 3.6, unit: 'EUR bn', basis: 'FY2024' } },
    { ...q(x, 99), value: { kind: 'quantity', n: 99, unit: 'USD bn', basis: 'FY2024' } },
  ]);
  const kinds = new Set(detectContradictions(cat).map(c => c.suppressed).filter(Boolean));
  assert.deepEqual([...kinds].sort(), ['basis-mismatch', 'same-source', 'unit-mismatch']);
});

test('contradictions: a question carries both claims, their grades and their exact sentences', () => {
  const cat = load(CATALOG);
  const c = open(detectContradictions(cat))[0];
  const body = contradictionQuestion(cat, c);
  assert.equal(body.options.length, 3);
  for (const o of body.options.slice(0, 2)) {
    const e = o.evidence[0] as Record<string, string>;
    // Enough to decide from the card without opening the corpus (§12.1).
    for (const field of ['claim', 'catalog_id', 'claim_id', 'grade', 'credibility', 'quote']) assert.ok(e[field], field);
    assert.equal(e.quote, cat.claims.get(e.claim_id)!.quote);
  }
  assert.equal(body.options[2].evidence.length, 0);
});

test('rulings compound: one decision retires the whole family, and survives a reload', () => {
  const dir = scratch();
  const cat = load(CATALOG);
  const sizing = open(detectContradictions(cat)).filter(c => c.subject === 'tooling market');
  assert.equal(sizing.length, 4, 'one outlier against four primaries raises four questions');

  const r = applyRuling(cat, { contradiction: sizing[0].id, choice: 'A', event: 4711, item: 'RSCH-9' });
  assert.equal(r.retired, 4, 'and one answer retires all four');
  save(dir, cat);

  const reloaded = load(dir);
  assert.equal(open(detectContradictions(reloaded)).filter(c => c.subject === 'tooling market').length, 0);
  const setAside = reloaded.claims.get(r.set_aside[0])!;
  assert.equal(setAside.ruling!.verdict, 'set-aside');
  assert.equal(setAside.ruling!.event, 4711);
  // "both" keeps both alive as a range, and still closes the question.
  const cat2 = load(CATALOG);
  const pair = open(detectContradictions(cat2)).find(c => c.kind === 'polarity')!;
  const r2 = applyRuling(cat2, { contradiction: pair.id, choice: 'both', event: 1, item: 'RSCH-1' });
  assert.equal(r2.set_aside.length, 0);
  assert.equal(r2.retired, 1);
  assert.throws(() => applyRuling(cat2, { contradiction: 'ctr-nope', choice: 'A', event: 1, item: 'RSCH-1' }), /no contradiction/);
});

// ---------- coverage ----------

test('coverage: what we have NOT read, per shelf and per facet', () => {
  const cat = load(CATALOG);
  assert.deepEqual(shelves(cat), ['eu-regulation', 'market-landscape']);
  const eu = coverage(cat, 'eu-regulation');
  const market = coverage(cat, 'market-landscape');
  assert.ok(eu.coverage < market.coverage, 'the EU shelf is the thinner one — and therefore next (§11)');
  assert.equal(eu.entries, eu.read + eu.unread);
  assert.equal(eu.thinnest, 'regulation');
  assert.ok(eu.by_facet[eu.thinnest!].coverage <= Math.min(...Object.values(eu.by_facet).map(f => f.coverage)));
  // Read, but nothing pulled out of it yet: the other half of "covered".
  assert.equal(typeof market.unextracted, 'number');
  assert.equal(coverage(cat).entries, cat.sources.size);
});

// ---------- the plane, at scale ----------

test('scale: 1,200 sources ingest, dedup, grade and emit — and the shelf still fits in 16 pages', () => {
  const dir = scratch();
  const cat = emptyCatalog();
  const feed: RawSource[] = [];
  const classes = ['filing', 'peer-reviewed', 'dataset', 'preprint', 'press', 'vendor', 'blog', 'anon'] as const;
  for (let i = 0; i < 1200; i++) {
    feed.push({
      title: `Source ${i}`, url: `https://corpus.example/doc/${i}`, publisher: `P${i % 40}`,
      class: classes[i % classes.length], shelf: i % 3 === 0 ? 'eu-regulation' : 'market-landscape',
      facets: [['sizing', 'eu', 'pricing', 'vendors'][i % 4]], read: i % 5 === 0,
    });
    if (i % 7 === 0) feed.push({ title: `Source ${i} (syndicated)`, url: `https://corpus.example/doc/${i}?utm_source=wire` });
  }
  const r = ingest(cat, feed);
  assert.equal(r.added.length, 1200);
  assert.equal(r.merged.length, feed.length - 1200);
  assert.equal(coverage(cat).coverage, 20);

  // Claims across the corpus, one disagreement planted in every hundred.
  addClaims(cat, [...cat.sources.values()].slice(0, 400).map((s, i) => ({
    source: s.id, subject: `subject ${i % 100}`, predicate: 'size', quote: `q${i}`,
    value: { kind: 'quantity' as const, n: i < 100 ? 90 : 10, unit: 'u', basis: 'b' },
  })));
  // One planted outlier in each of a hundred subjects, three pairs each.
  assert.equal(open(detectContradictions(cat)).length, 300);

  save(dir, cat);
  const out = emit(dir, cat);
  assert.ok(out.pages.length <= 17, 'sixteen shards plus the index — a corpus is not one giant page');
  assert.equal(out.entries, 1200);
  assert.ok(existsSync(join(dir, 'INDEX.md')));
  const index = readFileSync(join(dir, 'INDEX.md'), 'utf8');
  assert.match(index, /1200 sources/);
  assert.match(index, /## Coverage by shelf/);
  // A reload is lossless — the jsonl is the record, the pages are the face.
  const back = load(dir);
  assert.equal(back.sources.size, 1200);
  assert.equal(back.claims.size, cat.claims.size);
});

test('emit: the pages are rewritten in place, never appended (§13.2)', () => {
  const dir = scratch();
  const cat = load(CATALOG);
  emit(dir, cat);
  const first = readFileSync(join(dir, 'INDEX.md'), 'utf8');
  emit(dir, cat);
  assert.equal(readFileSync(join(dir, 'INDEX.md'), 'utf8'), first, 'emitting twice is emitting once');

  // Drop a source and re-emit: the page loses it. There is no supersession
  // model because the page carries current truth and git carries the diff.
  const victim = [...cat.sources.values()][0];
  const shard = join(dir, `shard-${victim.id.slice(4, 5)}.md`);
  assert.match(readFileSync(shard, 'utf8'), new RegExp(victim.id));
  cat.sources.delete(victim.id);
  emit(dir, cat);
  assert.ok(!existsSync(shard) || !new RegExp(victim.id).test(readFileSync(shard, 'utf8')));
});

test('citation: the seam between the planes is one bounded link entry', () => {
  const cat = load(CATALOG);
  const c = citation(cat, 'src-5c9c99cb56', 'the FY2024 denominator') as Record<string, unknown>;
  assert.equal(c.credibility, 'primary');          // the registered vocabulary word
  assert.equal(c.grade, 'A');                      // …and this deployment's finer one
  assert.equal(c.cited_for, 'the FY2024 denominator');
  assert.ok(!('quote' in c) && !('facets' in c), 'the corpus stays in the corpus');
  assert.throws(() => citation(cat, 'src-nope'), /no catalog entry/);
});
