// THE SOURCE WATCHER — owp-ops's reference watcher, pointed at the catalog.
//
// Everything here is observation-building. The loop itself is imported, not
// rewritten: this file produces `Observation[]` and hands them to `runWatcher`,
// which owns the idempotency cursor and needs zero read authority on the
// surface (§5). What the corpus does between runs is the watcher's business;
// what the protocol sees is proposals, a link patch, and a released park.
//
// All four observation kinds earn their keep here:
//
//   release  a source appeared in the feed and is not in the shelf → a PROPOSAL
//            carrying its grade rationale as evidence. The ops cursor semantics
//            ("last proposed version per service") map exactly onto "last
//            proposed GRADE per source": a D that becomes a B when
//            corroboration arrives is worth re-surfacing, and nothing else is.
//   state    coverage moved → patch `links.catalog`. The entry carries
//            observed_at, so the SURFACE derives `unreconciled` (§8) from data
//            it already holds: the shelf has grown past what this brief has
//            read. The surface never reads the corpus; the watcher reports it.
//   due      the quarterly refresh, one deliverable per period, keyed by the
//            watcher's own clock — recurring CREATION, not recurrence (§1).
//   trigger  an embargo lifts → release every park carrying `embargo:`, under a
//            trigger-prefix grant and nothing wider (§18).
//
// This file used to end with a complaint: the created deliverables came out
// with ops's `kind` (`upgrade`, `verify`), its title format and its intent
// sentence, because the reference watcher composed them — the reference-client
// half of R-4's parenthetical, filed against owp-ops by two other worlds as
// PUB-9 / D-1. That is closed. An observation now carries its own `kind_label`,
// `title`, `intent` and `links`, so the proposals below leave this file already
// speaking research: an `admission` and a `refresh`, citing the shelf in the
// citation shape `types/registry.md` publishes.
//
// R-4 itself — that `kind` is frozen at CREATION, so a study that becomes a
// collation cannot say so — is a protocol finding and is still open. It is
// evidenced by `test/strain.test.ts`, which is where it always belonged: it was
// never really about borrowing another world's noun, only easiest to see there.
import { citation, coverage, open, detectContradictions, type Catalog, type Letter, type Source } from './catalog.ts';
import type { Observation } from './reference-watcher.ts';

const LADDER: Letter[] = ['A', 'B', 'C', 'D'];
const atLeast = (l: Letter, bar: Letter) => LADDER.indexOf(l) <= LADDER.indexOf(bar);

export interface TrackedThread {
  ref: string;
  shelf: string;
}

export interface WatchPlan {
  /** Sources newly seen in the feed this run — already ingested and graded. */
  candidates?: Source[];
  /** Only propose sources this good or better. A D-graded blog is not news. */
  bar?: Letter;
  /** Threads whose coverage should be reported back onto `links.catalog`. */
  tracked?: TrackedThread[];
  /** The quarterly refresh: the CLIENT's clock names the period, never the protocol. */
  refresh?: { shelf: string; period: string };
  /** Embargo identifiers that lifted since the last run. */
  lifted?: string[];
}

// Short on purpose: an attention row truncates the title at 90 characters, and
// this one has to carry the grade as well. (It used to be short for a worse
// reason — `service` was both the cursor key and the head of a title composed
// somewhere else. The two jobs are separate again.)
const cite = (s: Source) => (s.title.length > 44 ? s.title.slice(0, 43) + '…' : s.title);

export function sourceObservations(cat: Catalog, plan: WatchPlan): Observation[] {
  const obs: Observation[] = [];
  const bar = plan.bar ?? 'C';
  // Detected once per run, not once per candidate: a feed brings hundreds.
  const openContradictions = open(detectContradictions(cat));

  for (const s of plan.candidates ?? []) {
    if (!atLeast(s.grade.letter, bar)) continue;
    const openHere = openContradictions
      .filter(c => [c.a, c.b].some(id => cat.claims.get(id)?.source === s.id));
    obs.push({
      kind: 'release',
      // `service` is the watcher's idempotency key and nothing else now: the
      // catalog id, which is what "the same source seen again" means here.
      // The cursor semantics carry over exactly — last proposed GRADE per
      // source, so a D that becomes a B re-surfaces and nothing else does.
      service: s.id,
      current: 'not in the shelf',
      latest: `graded ${s.grade.letter}`,
      ...(s.url ? { url: s.url } : {}),
      // …and the words are this world's own (PUB-9 / D-1).
      kind_label: 'admission',
      title: `Admit: ${cite(s)} (graded ${s.grade.letter})`,
      intent: `Read it against the ${s.shelf} shelf and either admit it or reject it with a reason the next sweep can read.`,
      // The citation shape `types/registry.md` publishes, written at creation
      // instead of swapped in afterwards by the desk.
      links: { sources: [citation(cat, s.id, `candidate for the ${s.shelf} shelf`)] },
      // §12.1's obligation, one plane down: the row must be decidable from the
      // row. The grade rationale IS the evidence.
      evidence: [
        { claim: `graded ${s.grade.letter}/${s.grade.tier}: ${s.grade.why.join('; ')}` },
        { claim: `shelf ${s.shelf}; facets ${s.facets.join(', ') || 'none'}; ${s.corroborated_by.length} corroborating source(s)` },
        ...(s.grade.flags.length ? [{ claim: `flags: ${s.grade.flags.join(', ')} — the scope policy decides admission, not the grade` }] : []),
        ...(openHere.length ? [{ claim: `admitting it opens ${openHere.length} contradiction(s) already detected against the shelf` }] : []),
      ],
      // A source that contradicts the shelf is not routine reading — it changes
      // a number the brief already rests on.
      urgency: openHere.length ? 'elevated' : 'routine',
    });
  }

  for (const t of plan.tracked ?? []) {
    const c = coverage(cat, t.shelf);
    obs.push({
      kind: 'state', ref: t.ref, type: 'catalog',
      // The tiebreak's numeric field (§11, types/registry.md) rides in here:
      // the surface sorts on `coverage` and understands nothing else about it.
      entry: {
        shelf: c.shelf, entries: c.entries, read: c.read, unread: c.unread,
        coverage: c.coverage, thinnest: c.thinnest,
      },
    });
  }

  if (plan.refresh) {
    const c = coverage(cat, plan.refresh.shelf);
    const stillOpen = openContradictions.length;
    obs.push({
      kind: 'due', task: `shelf-refresh:${plan.refresh.shelf}`, period: plan.refresh.period,
      // `refresh` is a kind this world registered and, until PUB-9/D-1 closed,
      // could not use: the borrowed watcher created it as an ops `verify`.
      kind_label: 'refresh',
      title: `${plan.refresh.shelf} — shelf refresh`,
      intent: `The delta since the shelf was last swept, not the archaeology.`,
      dispatch: false,   // a refresh is judgement; it crosses the human gate
      evidence: [
        { claim: `${c.entries} entries, ${c.read} read (${c.coverage}%); thinnest facet ${c.thinnest ?? 'n/a'}` },
        { claim: `${stillOpen} contradiction(s) still open on the shelf` },
      ],
      // The shelf the refresh is about, in the one-entry `catalog` shape — so
      // the §11 tiebreak can read `coverage` off it like any other thread.
      links: { catalog: [{ shelf: c.shelf, entries: c.entries, read: c.read, unread: c.unread, coverage: c.coverage, thinnest: c.thinnest }] },
    });
  }

  for (const id of plan.lifted ?? []) {
    obs.push({ kind: 'trigger', trigger: `embargo:${id}`, note: `embargo ${id} lifted` });
  }
  return obs;
}

// The desk's half of the handshake. The watcher proposes on agent authority and
// cannot restate purpose (§18: restating intent is a steering act); the desk
// does it at admission, when the operator decides what the source is FOR — the
// study it belongs to, the number it moves.
//
// It used to have to do a second thing here — swap ops's `{url, title}` link
// shape for the catalog citation form — and that half is gone: the citation
// rides in on the observation (PUB-9 / D-1). What is left is steering, which is
// the only thing an admission should have been doing.
export function restate(
  opCall: (verb: string, args: unknown) => any,
  ref: string, intent: string,
) {
  opCall('work.update', { ref, intent });
  return ref;
}
