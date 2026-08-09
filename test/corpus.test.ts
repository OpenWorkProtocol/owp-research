// The research desk AT CORPUS SCALE, against the UNCHANGED 1.0-rc1 reference
// surface. The earlier narratives (research.test.ts) are one study and fourteen
// sources; these are the scenes that only appear when the shelf holds thousands
// and the operator's scarce resource is not attention to *studies* but
// attention to *disagreements*.
//
// Four scenes:
//   04  a catalog contradiction becomes a QUESTION with both claims as evidence
//   05  coverage is the declared §11 tiebreak — the least-read thread is next
//   06  owp-ops's reference watcher, re-pointed at the catalog (all four kinds)
//   07  discovery: what this deployment publishes about itself (§9)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store, Surface } from './surface.ts';
import {
  applyRuling, citation, contradictionQuestion, coverage, detectContradictions,
  ingest, load, open, save,
} from '../src/catalog.ts';
import { runWatcher, emptyState } from '../src/reference-watcher.ts';
import { restate, sourceObservations } from '../src/watch-sources.ts';

const forbidden = (e: unknown) => (e as { code?: string }).code === 'FORBIDDEN';

const HERE = dirname(fileURLToPath(import.meta.url));
const KNOWLEDGE = join(HERE, '..', 'knowledge');
const CATALOG = join(KNOWLEDGE, 'catalog');

// The committed catalog is the real one; tests work on a copy so a test run
// never edits the knowledge plane.
function scratchCatalog() {
  const dir = join(mkdtempSync(join(tmpdir(), 'owp-research-')), 'catalog');
  cpSync(CATALOG, dir, { recursive: true });
  return dir;
}

// This deployment's published vocabulary (types/registry.md), stated once here
// and served to every client through `surface.describe` (§9/§20).
const VOCABULARY = {
  link_types: ['catalog', 'sources', 'artifacts', 'references'],
  kinds: ['study', 'thread', 'brief', 'refresh', 'collation', 'admission'],
  policy_types: ['scope', 'method', 'credibility'],
  continuations: ['record-only', 'reframe', 'dig-deeper', 'drop-source'],
  triggers: ['embargo:'],
};
// §11's one deployment slot, claimed: sort the LEAST-covered shelf first.
const TIEBREAK = { kind: 'link-number' as const, type: 'catalog', field: 'coverage', direction: 'asc' as const };

function desk() {
  const surface = new Surface(new Store(':memory:'));
  const op = (verb: string, args: unknown = {}) => surface.call(verb, args, { client: 'operator' }) as any;
  const as = (session: string) => (verb: string, args: unknown = {}) => surface.call(verb, args, { session }) as any;
  op('project.create', {
    key: 'RSCH', name: 'research desk',
    goal: 'Exhaustive reading that compounds: a shelf, not a folder of tabs.',
    knowledge_dir: KNOWLEDGE, rank_tiebreak: TIEBREAK, vocabulary: VOCABULARY,
  });
  const register = () => op('session.register', { tool: 'claude-code', host: 'lab', project: 'RSCH' }).id as string;
  return { surface, op, as, register };
}

// ---------- Scene 04 — the contradiction is the product ----------

test('scene 04: two sources disagree; the catalog turns it into ONE question carrying both claims', () => {
  const { op, as, register } = desk();
  const dir = scratchCatalog();
  const cat = load(dir);
  const s = register();

  // The thread cites a handful of catalog ids. The shelf itself — 31 entries
  // here, thousands in a real quarter — never enters the protocol record.
  const cited = ['src-5c9c99cb56', 'src-c5a8ac8a92'].map(id => citation(cat, id, 'the FY2024 sizing'));
  const cov = coverage(cat, 'market-landscape');
  const { ref } = as(s)('work.create', {
    item: {
      title: 'Market landscape — FY2024 sizing', intent: 'A number the operator can be quoted on.', kind: 'study',
      links: {
        sources: cited,
        catalog: [{ shelf: 'market-landscape', entries: cov.entries, read: cov.read, coverage: cov.coverage }],
      },
    },
    dispatch: true,
  });
  const packet = as(s)('work.claim', { ref });
  assert.equal(packet.deliverable.links.sources.length, 2);          // the CITED set, bounded
  assert.equal(packet.deliverable.links.catalog[0].entries, 19);      // the shelf, by reference

  // The signature move: the biggest divergence on the shelf becomes a question.
  const biggest = open(detectContradictions(cat))[0];
  assert.equal(biggest.kind, 'numeric-divergence');
  const body = contradictionQuestion(cat, biggest);
  const q = as(s)('event.append', { ref, kind: 'question', body });

  // §12.1 + §3: evidence entries are ENVELOPES. The surface stores the
  // citation, the grade, the publisher and the verbatim quote without knowing
  // what any of them are, and hands them back on the operator's card.
  const row = op('attention').rows.find((r: any) => r.kind === 'decision');
  const evA = row.detail.body.options[0].evidence[0];
  assert.match(evA.catalog_id, /^src-/);
  assert.equal(evA.grade, 'A');
  assert.match(evA.quote, /USD 4\.1bn|USD 4\.2bn|USD 4\.3bn|USD 4\.4bn/);
  assert.equal(row.detail.body.options[2].evidence.length, 0);       // an honest "none"
  // …and asking parked nothing: the study keeps reading everything else.
  assert.equal(op('work.view', { ref }).deliverable.state, 'in_progress');

  // Four minutes: the operator takes the primary.
  const answer = op('answer', { ref, question: q.seq, choice: 'A', text: 'Primary filings; the vendor number is a different denominator dressed as the same one.' });

  // THE COMPOUNDING. The decision goes back out of the protocol plane and into
  // the catalog with the answer's seq as provenance, and it retires the WHOLE
  // family: one outlier against four primaries raised four questions.
  const before = open(detectContradictions(cat)).length;
  const r = applyRuling(cat, { contradiction: biggest.id, choice: 'A', event: answer.seq, item: ref,
    note: 'primary filings win on the FY2024 tooling-only basis' });
  save(dir, cat);
  assert.equal(r.retired, 4);
  assert.equal(open(detectContradictions(cat)).length, before - 4);
  assert.equal(cat.claims.get(r.set_aside[0])!.ruling!.event, answer.seq);

  // Next quarter: a new session re-runs detection over the same shelf and asks
  // NOTHING about sizing. That is the difference between a catalog and a folder.
  const october = load(dir);
  assert.equal(open(detectContradictions(october)).filter(c => c.subject === 'tooling market').length, 0);
  assert.equal(op('work.view', { ref }).open_questions.length, 0);
});

test('scene 04b: the detector does not cry wolf — different denominators are not disagreements', () => {
  const cat = load(scratchCatalog());
  const all = detectContradictions(cat);
  const basis = all.filter(c => c.suppressed === 'basis-mismatch');
  const units = all.filter(c => c.suppressed === 'unit-mismatch');
  assert.ok(basis.length >= 5, 'the incl.-services number differs from every tooling-only number');
  assert.ok(units.length >= 4, 'EUR and USD are not a disagreement about the world');
  // Every suppression carries its reason — the operator audits the detector's
  // judgement from the index page, not from its source.
  for (const c of [...basis, ...units]) assert.match(c.reason, /different (denominators|units)/);
  // And a suppressed pair never becomes a question.
  assert.ok(open(all).every(c => !c.suppressed));
});

test('scene 04c: the catalog is reachable through the protocol\'s own thin retrieval verb', () => {
  const { op, as, register } = desk();
  const s = register();
  const { ref } = as(s)('work.create', { item: { title: 'Refresh', intent: 'The delta.', kind: 'refresh' }, dispatch: true });
  as(s)('work.claim', { ref });
  // §13.2: the surface declares `knowledge_query: "grep"` and the deployment
  // owns retrieval. A catalog id printed in July's brief resolves in October
  // with one deliberate query — no index server, no protocol change.
  const hit = as(s)('knowledge.query', { q: 'src-c5a8ac8a92' });
  assert.ok(hit.results.some((r: any) => /shard-c\.md$/.test(r.file)));
  const settled = as(s)('knowledge.query', { q: 'do not re-litigate' });
  assert.ok(settled.results.some((r: any) => /INDEX\.md$/.test(r.file)));
});

// ---------- Scene 05 — coverage as the declared tiebreak ----------

test('scene 05: the least-covered shelf is worked first, and an unshelved thread sorts last', () => {
  const { op, as, register } = desk();
  const shelf = (name: string, coverage: number) =>
    ({ catalog: [{ shelf: name, entries: 400, read: Math.round(400 * coverage / 100), coverage }] });

  const mk = (title: string, links: Record<string, unknown[]>) =>
    op('work.create', { item: { project: 'RSCH', title, intent: 'i.', kind: 'thread', links }, dispatch: true }).ref;
  const market = mk('Market landscape', shelf('market-landscape', 52.6));
  const eu = mk('EU regulation', shelf('eu-regulation', 25));
  const pricing = mk('Pricing power', shelf('pricing', 61.2));
  const unshelved = mk('Loose ends', {});

  // Identical pin, urgency and priority: the only thing separating them is the
  // declared tiebreak, which the surface applies without knowing what
  // "coverage" means (§11 — it reads a number out of an envelope).
  assert.equal(as(register())('work.next').deliverable.ref, eu);
  assert.equal(as(register())('work.next').deliverable.ref, market);
  assert.equal(as(register())('work.next').deliverable.ref, pricing);
  assert.equal(as(register())('work.next').deliverable.ref, unshelved);   // no coverage claim ⇒ last

  // Ingesting 300 more EU sources makes the EU thread LESS covered, not more —
  // exhaustive research gets further behind by succeeding. The tiebreak tracks
  // it because the number is restated, not remembered.
  op('work.release', { ref: market });
  op('work.update', { ref: market, links: shelf('market-landscape', 9.1) });
  assert.equal(as(register())('work.next').deliverable.ref, market);
});

test('scene 05b: pin and urgency still dominate — the tiebreak is a tiebreak (§11 tiers are fixed)', () => {
  const { op, as, register } = desk();
  const mk = (title: string, coverage: number, urgency = 'routine') =>
    op('work.create', { item: { project: 'RSCH', title, intent: 'i.', kind: 'thread', urgency,
      links: { catalog: [{ shelf: title, entries: 100, read: 1, coverage }] } }, dispatch: true }).ref;
  const thin = mk('thin', 1);
  const covered = mk('covered', 98);
  op('work.reprioritize', { ref: covered, urgency: 'blocking' });        // v1.0: assignable after creation
  assert.equal(as(register())('work.next').deliverable.ref, covered);
  op('work.pin', { ref: thin, pin: 1 });
  op('work.release', { ref: covered });
  assert.equal(as(register())('work.next').deliverable.ref, thin);
});

// ---------- Scene 06 — the reference watcher, re-pointed at a catalog ----------

test('scene 06: owp-ops\'s watcher runs the source feed — proposals, coverage, refresh, embargo', async () => {
  const { surface, op, as, register } = desk();
  const dir = scratchCatalog();
  const cat = load(dir);

  // One creator client, agent authority plus exactly one grant: it may release
  // embargo parks and nothing else (§18).
  const watcher = (verb: string, args: unknown) => surface.call(verb, args, {
    client: 'source-watcher', authority: 'agent',
    grants: [{ verbs: ['work.unpark'], trigger_prefix: 'embargo:' }],
  });

  // A thread already in flight, tracked by the watcher.
  const s = register();
  const { ref } = as(s)('work.create', { item: { title: 'EU regulation sweep', intent: 'What the Act reaches.', kind: 'thread' }, dispatch: true });
  as(s)('work.claim', { ref });
  as(s)('event.append', { ref, kind: 'progress', body: { text: '3 of 12 EU sources read' } });
  // …and a second thread parked on an embargo, with a full handoff.
  const { ref: embargoed } = as(s)('work.create', { item: { title: 'Q3 sizing', intent: 'Size it.', kind: 'study' }, dispatch: true });
  as(s)('work.claim', { ref: embargoed });
  as(s)('work.park', { ref: embargoed, park: { cause: 'external', trigger: 'embargo:q3-dataset',
    handoff: { why: 'the Q3 extract is embargoed', state_so_far: 'method fixed; comparables built',
      resume_point: 'run sizing on the Q3 extract', on_release: 'size, then reconcile against the shelf' } } });

  // The feed brings two new sources. They are ingested and graded FIRST — the
  // watcher proposes what the catalog says, not what the feed says.
  const report = ingest(cat, [
    { title: 'National authority enforcement register', url: 'https://data.example/eu/enforcement', hash: 'aa11bb22cc33',
      publisher: 'EU Data Portal', class: 'dataset', shelf: 'eu-regulation', facets: ['regulation', 'eu'] },
    { title: 'Ten things the AI Act definitely does', url: 'https://someone.example/blog/ten-things',
      publisher: 'personal blog', class: 'blog', shelf: 'eu-regulation', facets: ['regulation'] },
  ]);
  save(dir, cat);
  assert.equal(report.added.length, 2);

  const candidates = report.added.map(id => cat.sources.get(id)!);
  const obs = sourceObservations(cat, {
    candidates, bar: 'C',
    tracked: [{ ref, shelf: 'eu-regulation' }],
    refresh: { shelf: 'eu-regulation', period: '2026Q4' },
    lifted: ['q3-dataset'],
  });
  const state = emptyState();
  const first = await runWatcher(watcher, 'RSCH', obs, state);

  // 1. RELEASE → a proposal per admissible source. The D-graded blog never
  //    reaches the operator's queue: the bar is the client's policy, not the
  //    protocol's (§5 — the creator client acts on its own policy).
  const proposals = op('attention').rows.filter((r: any) => /^Admit: /.test(r.detail?.proposal?.title ?? ''));
  assert.equal(proposals.length, 1);
  assert.match(proposals[0].reason, /enforcement register/i);
  assert.match(proposals[0].detail.proposal.title, /graded A\)$/);
  // …and it arrives as an `admission`, which is a word this world registered
  // and, until PUB-9/D-1 closed, could not make the borrowed watcher say.
  assert.equal(proposals[0].item.kind, 'admission');
  const evidence = proposals[0].detail.proposal.links.evidence;
  assert.match(evidence[0].claim, /graded A\/primary/);
  assert.equal(proposals[0].detail.proposal.links.sources[0].credibility, 'primary');

  // 2. STATE → the coverage patch. `observed_at` is newer than the worklog, so
  //    the SURFACE derives `unreconciled` (§8) from data it already holds: the
  //    shelf has grown past what this brief has read. It never read the shelf.
  const unreconciled = op('attention').rows.find((r: any) => r.action === 'reconcile');
  assert.equal(unreconciled.target, ref);
  assert.equal(unreconciled.detail.link_type, 'catalog');
  assert.equal(unreconciled.detail.entry.entries, 14);

  // 3. DUE → the quarterly refresh, one deliverable per period, keyed by the
  //    watcher's own clock. Recurring CREATION, not recurrence (§1).
  const refreshes = () => op('portfolio')[0].proposed.filter((p: any) => /shelf refresh/.test(p.title));
  assert.equal(refreshes().length, 1);
  const second = await runWatcher(watcher, 'RSCH', sourceObservations(cat, {
    candidates, bar: 'C', refresh: { shelf: 'eu-regulation', period: '2026Q4' },
  }), first.state);
  assert.equal(refreshes().length, 1, 'the same period never creates twice — the cursor is the watcher\'s own');
  assert.ok(!second.actions.some(a => /proposed/.test(a)), 'nor does an unchanged grade re-propose');

  // 4. TRIGGER → the embargo lifts; the park releases by prefix, elevated, with
  //    the handoff riding into whichever session resumes.
  assert.ok(first.actions.some(a => /released RSCH-2/.test(a)));
  const resumed = as(register())('work.next');
  assert.equal(resumed.deliverable.ref, embargoed);
  assert.match(resumed.worklog.find((e: any) => e.kind === 'unparked').body.park.handoff.on_release, /reconcile against the shelf/);

  // The grant is exactly one prefix wide, and covers exactly one verb.
  assert.throws(() => watcher('work.unpark', { trigger: 'window:sun-0300' }), forbidden);
  assert.throws(() => watcher('triage', { target: proposals[0].target, decision: 'accept' }), forbidden);
});

test('scene 06b: the generic watcher speaks research, and admission is left with nothing to repair', async () => {
  const { surface, op } = desk();
  const dir = scratchCatalog();
  const cat = load(dir);
  const watcher = (verb: string, args: unknown) => surface.call(verb, args, { client: 'source-watcher', authority: 'agent' });
  const added = ingest(cat, [{ title: 'Sector accounts, tooling detail', url: 'https://data.example/sector/tooling',
    hash: 'ff00ee11dd22', publisher: 'Statistics Office', class: 'dataset', shelf: 'market-landscape', facets: ['sizing'] }]);
  await runWatcher(watcher, 'RSCH', sourceObservations(cat, { candidates: added.added.map(id => cat.sources.get(id)!) }), emptyState());

  const proposal = op('portfolio')[0].proposed[0];
  const before = op('work.view', { ref: proposal.ref }).deliverable;

  // It arrives in research words. PUB-9 / D-1 — filed against owp-ops by
  // owp-publish and owp-desk, and noted from here as R-4's parenthetical —
  // is closed: the reference watcher composes no world's vocabulary, so the
  // kind, the title, the intent and the citation all came from this file.
  assert.equal(before.kind, 'admission');
  assert.match(before.title, /^Admit: Sector accounts, tooling detail \(graded A\)$/);
  assert.match(before.intent, /market-landscape shelf/);
  assert.equal(before.links.sources[0].id, added.added[0]);
  assert.equal(before.links.sources[0].credibility, 'primary');
  assert.match(before.links.sources[0].cited_for, /candidate for the market-landscape shelf/);
  assert.doesNotMatch(JSON.stringify(before), /upgrade|verify|Upgrade at machine time|release notes/i);

  // What is left for admission to do is the thing admission was always for:
  // the operator decides what the source is FOR, and says so. That is R-1 —
  // `intent` restatable — doing steering work rather than repair work.
  restate(op, proposal.ref, 'Admit the sector accounts and re-derive the FY2024 denominator.');
  const after = op('work.view', { ref: proposal.ref }).deliverable;
  assert.match(after.intent, /re-derive the FY2024 denominator/);
  // The citation and the grade rationale are untouched: a steering
  // restatement is not a link write (§7.3 never runs here at all).
  assert.equal(after.links.sources[0].id, added.added[0]);
  assert.ok(after.links.evidence.length);
  assert.equal(after.kind, 'admission');
});

// ---------- Scene 07 — discovery (§9) ----------

test('scene 07: the deployment publishes itself — vocabulary, tiebreak, and the caller\'s own authority', () => {
  const { surface, op, register } = desk();
  const s = register();

  const asOperator = op('surface.describe');
  assert.equal(asOperator.protocol.version, '1.0-rc2');
  assert.equal(asOperator.authority.class, 'operator');
  const project = asOperator.projects.find((p: any) => p.key === 'RSCH');
  // §20's obligation, machine-readable: a third-party client learns which
  // continuations to offer and which kinds are legal without reading our prose.
  assert.deepEqual(project.vocabulary.continuations, VOCABULARY.continuations);
  assert.ok(project.vocabulary.link_types.includes('catalog'));
  assert.deepEqual(project.rank_tiebreak, { ...TIEBREAK });
  // …and the surface confirms it can actually apply the tiebreak we declared,
  // rather than silently ignoring it (§11: MUST ignore what it does not know).
  assert.ok(asOperator.features.rank_tiebreak_kinds.includes('link-number'));

  // A client learns its OWN authority before it acts, instead of by receiving a
  // FORBIDDEN (§9). The watcher sees its one grant.
  const asWatcher = surface.call('surface.describe', {}, {
    client: 'source-watcher', authority: 'agent',
    grants: [{ verbs: ['work.unpark'], trigger_prefix: 'embargo:' }],
  }) as any;
  assert.equal(asWatcher.authority.class, 'agent');
  assert.deepEqual(asWatcher.authority.grants[0].trigger_prefix, 'embargo:');
  assert.equal(asWatcher.authority.session, null);

  const asSession = surface.call('surface.describe', {}, { session: s }) as any;
  assert.equal(asSession.authority.session.project, 'RSCH');
});
