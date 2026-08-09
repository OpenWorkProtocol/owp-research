#!/usr/bin/env node
// A live briefing room, in one command: an in-memory reference surface, the
// committed catalog, and the dossier over both.
//
//   npm run demo      # → http://localhost:7119
//
// Everything it puts on the surface goes through ordinary verbs, exactly as a
// session would. Nothing here is a fixture the UI reads specially — the whole
// point of the diversity ruling is that the dossier has no privileged path.
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { AddressInfo } from 'node:net';
import { citation, contradictionQuestion, coverage, detectContradictions, load, open } from '../src/catalog.ts';
import { makeBrief } from './brief.ts';
import { RESEARCH_POLICIES, RESEARCH_PROJECT } from './init.ts';
import { Surface } from '../vendor/owp-reference/src/surface.ts';
import { Store } from '../vendor/owp-reference/src/store.ts';
import { makeServer } from '../vendor/owp-reference/src/http.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const KNOWLEDGE = join(HERE, '..', 'knowledge');

const surface = new Surface(new Store(':memory:'));
const op = (verb: string, args: unknown = {}) => surface.call(verb, args, { client: 'operator' }) as any;
const as = (s: string) => (verb: string, args: unknown = {}) => surface.call(verb, args, { session: s }) as any;

op('project.create', { ...RESEARCH_PROJECT, knowledge_dir: KNOWLEDGE });
for (const policy of RESEARCH_POLICIES) op('policy.set', policy);

const cat = load(join(KNOWLEDGE, 'catalog'));
const s = op('session.register', { tool: 'claude-code', host: 'demo', project: 'RSCH' }).id as string;

// The two link types this deployment keeps on a deliverable, and nothing else:
// the shelf it reads by reference, and the handful of sources it cites. The
// corpus stays in the knowledge plane (types/registry.md).
const shelfEntry = (shelf: string) => {
  const c = coverage(cat, shelf);
  return { shelf, entries: c.entries, read: c.read, unread: c.unread, coverage: c.coverage, thinnest: c.thinnest };
};

const thread = (title: string, intent: string, shelf: string,
                cited: [string, string][], kind = 'study') => {
  const { ref } = as(s)('work.create', {
    item: {
      title, intent, kind,
      links: {
        catalog: [shelfEntry(shelf)],
        sources: cited.map(([id, why]) => citation(cat, id, why)),
      },
    },
    dispatch: true,
  });
  as(s)('work.claim', { ref });
  return ref;
}

const market = thread('Market landscape — FY2024 sizing', 'A number the operator can be quoted on.',
  'market-landscape', [['src-5c9c99cb56', 'the FY2024 denominator'],
   ['src-9e2c1503e4', 'the segment split'], ['src-c5a8ac8a92', 'the contested 6.9bn']]);
as(s)('work.update', { ref: market, status_line: '19 catalogued, 10 read; four sizing contradictions open.',
  next_checkpoint: 'the FY2024 denominator, once the outlier is ruled on' });

const eu = thread('EU regulation sweep', 'What the Act actually reaches.', 'eu-regulation', [['src-cc100d2268', 'the consolidated text'], ['src-8731e495d4', 'the scope argument']]);
as(s)('work.update', { ref: eu, status_line: '12 catalogued, 3 read; the thinnest shelf on the desk.',
  next_checkpoint: 'the interpretive guidance tranches' });

// The signature move, live: the shelf's biggest disagreement, asked as a
// question carrying both claims and both quotes.
const found = open(detectContradictions(cat));
for (const c of [found[0], found.find(x => x.kind === 'polarity')]) {
  if (!c) continue;
  const on = c.subject === 'ai act' ? eu : market;
  as(s)('event.append', { ref: on, kind: 'question', body: contradictionQuestion(cat, c) });
}
as(s)('event.append', { ref: market, kind: 'rejection', body: {
  what: 'Meridian Analytics sizing', continuation: 'drop-source',
  reason: 'paywalled (scope policy), and its 11.0bn is an incl.-services denominator quoted as tooling-only' } });
as(s)('event.append', { ref: eu, kind: 'note', body: { text: 'the vendor-count ruling from Q3 is already on the shelf — the detector will not re-ask it' } });

// A ruling already given, so the brief shows what a decision of record looks
// like three months later: the winning source in its own words, not "choice A".
const settled = found.find((x, i) => i > 0 && x.kind === 'numeric-divergence');
if (settled) {
  const q = as(s)('event.append', { ref: market, kind: 'question', body: contradictionQuestion(cat, settled) });
  op('answer', { ref: market, question: q.seq, choice: 'A',
    text: 'the register is the primary; the vendor number predates the Q3 extract' });
}

// The other direction of §12.6: the operator asked mid-flight and the study
// answered at machine speed. It belongs in the margin, never in the fork queue.
const asked = op('event.append', { ref: market, kind: 'question', body: {
  prompt: 'Does the sizing need a EUR line for the board pack, or is USD enough?' } });
as(s)('event.append', { ref: market, kind: 'answer', body: { question: asked.seq, choice: 'other',
  text: 'USD is enough — the one EUR source is on a different basis and would need its own note' } });

// A thread held on an embargo: an ordinary external park, with the handoff that
// makes any session able to resume it (types/registry.md, spec §7.5).
const embargo = thread('Employment effects — the Eurostat panel', 'What the microdata actually shows.',
  'eu-regulation', [['src-cc100d2268', 'the panel methodology']]);
as(s)('work.update', { ref: embargo, status_line: 'methodology read; the panel itself is under embargo.',
  next_checkpoint: 'the release, then the extraction pass' });
as(s)('work.park', { ref: embargo, park: {
  cause: 'external', trigger: 'embargo:eurostat-2024',
  handoff: {
    why: 'the microdata panel is embargoed until release; nothing downstream can be checked without it',
    state_so_far: 'methodology note read and graded A; the extraction template is written',
    resume_point: 'run the extraction template over the released panel',
    on_release: 'extract, then re-run the contradiction pass against the press summaries already on the shelf',
  } } });

// A brief that has stopped at review: the one irreversible act in the room,
// with the whole record on the page before the operator accepts it.
const closing = thread('Vendor concentration — Q3 collation', 'Whether the market is consolidating at all.',
  'market-landscape', [['src-5c9c99cb56', 'the two measures, side by side']], 'collation');
as(s)('work.complete', { ref: closing, record: {
  outcome: 'Consolidating on revenue share, fragmenting on vendor count — the two claims measure different things, and the brief now says so in one sentence.',
  now_true: ['market-landscape.md carries the two-measure framing with its provenance',
    'the vendor-count methodology is retired on the shelf, with the reason'],
  rejected: [{ what: 'a single "market structure" verdict', reason: 'two measures, two answers; one verdict would be false either way' }],
  friction: ['four of the six press summaries quote the same vendor deck'],
  knowledge_edits: ['market-landscape.md'],
} });

// The quarterly refresh, created by the watcher's own clock — recurring
// CREATION, never recurrence (spec §1). Dispatched, and nothing has taken it.
const watcher = (verb: string, args: unknown = {}) => surface.call(verb, args, { client: 'source-watcher' }) as any;
watcher('work.create', {
  item: { title: 'Market landscape — Q4 refresh', intent: 'The delta, not the archaeology.', kind: 'refresh',
    project: 'RSCH', links: { catalog: [shelfEntry('market-landscape')] } },
  dispatch: true,
});

// And a candidate the watcher filed: it reads nothing until the operator admits
// it, which is invisible unless the brief asks.
const { ref: candidate } = watcher('work.create', {
  item: { title: 'Sector wage panel, 2019–2024', kind: 'thread', project: 'RSCH',
    intent: 'A dataset the feed turned up: primary, unpaywalled, and off the current shelves.' },
  dispatch: false,
});
watcher('event.append', { ref: candidate, kind: 'note', body: {
  text: 'graded A on ingest (primary dataset, DOI present); no shelf assigned yet' } });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const surfaceServer = makeServer(surface);
  surfaceServer.listen(0, () => {
    const url = `http://127.0.0.1:${(surfaceServer.address() as AddressInfo).port}`;
    const port = Number(process.env.DEMO_PORT ?? process.env.BRIEF_PORT ?? 7119);
    makeBrief(url).listen(port, () => {
      const p = op('portfolio')[0];
      console.log(`the briefing room → http://localhost:${port}`);
      console.log(`  shelf:  ${cat.sources.size} catalogued · ${cat.claims.size} claims · ${found.length} open contradictions`);
      console.log(`  desk:   ${p.working_set} open — ${p.in_flight.length} reading, ${p.parked.length} held, ${p.review.length} awaiting your read, ${p.todo.length} queued, ${p.proposed.length} awaiting admission`);
      console.log(`  coverage: market-landscape ${coverage(cat, 'market-landscape').coverage}% · eu-regulation ${coverage(cat, 'eu-regulation').coverage}%`);
      console.log(`  the brief opens on what is contested; everything else follows it down the page.`);
    });
  });
}

export { surface, op, as, market, eu };
