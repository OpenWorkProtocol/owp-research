// Where the research world strains OWP 1.0-rc1. Same method as always:
// document the behaviour honestly with running code, name the finding, change
// nothing locally. The pinned surface snapshot is unmodified; every workaround below
// is a workaround, not a fix. Release results live in EVIDENCE.md.
//
// R-1, R-2 and R-3 are CLOSED here — each strain this world filed is in the
// spec now, and the test that used to prove the gap proves the fix instead.
// R-4 and R-5 are closed (spec §22), and their reproductions now prove the fixes
// against the reference surface unchanged. R-6 is closed too; its reproduction
// is a scene, not a strain, and lives in research.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OwpError, Store, Surface } from './surface.ts';

const code = (e: unknown) => (e as InstanceType<typeof OwpError>).code;
const HANDOFF = { why: 'w', state_so_far: 's', resume_point: 'r', on_release: 'o' };

function lab(tiebreak?: unknown) {
  const surface = new Surface(new Store(':memory:'));
  const op = (verb: string, args: unknown = {}) => surface.call(verb, args, { client: 'operator' }) as any;
  const as = (session: string) => (verb: string, args: unknown = {}) => surface.call(verb, args, { session }) as any;
  op('project.create', { key: 'RES', name: 'research desk', goal: 'Steerable reading, exhaustively.', ...(tiebreak ? { rank_tiebreak: tiebreak } : {}) });
  const register = () => op('session.register', { tool: 'claude-code', host: 'lab', project: 'RES' }).id as string;
  return { surface, op, as, register };
}

// ---------- R-1 · CLOSED by 1.0-rc1 ----------

test('R-1 closed: a steering decision reframes the study, and the intent field says so', () => {
  const { op, as, register } = lab();
  const s = register();
  const { ref } = as(s)('work.create', {
    item: { title: 'Market landscape study', intent: 'Size the tooling market.', kind: 'study' },
    dispatch: true,
  });
  as(s)('work.claim', { ref });
  const q = as(s)('event.append', { ref, kind: 'question', body: { prompt: 'Frame?', options: [
    { id: 'A', label: 'narrow', evidence: [] }, { id: 'B', label: 'broad', evidence: [] },
  ] } });
  op('answer', { ref, question: q.seq, choice: 'A', text: 'Narrow for comparables, one section arguing broad.' });

  // v0.3: the intent field quietly lied while the truth lived in an answer's
  // text — position beating currency on the protocol's own record. v1.0: the
  // OPERATOR restates it, because restating the purpose IS the steering act.
  op('work.update', { ref, intent: 'Size the tooling market narrowly; argue the broad frame as thesis.' });
  assert.match(op('work.view', { ref }).deliverable.intent, /argue the broad frame as thesis/);

  // The owner restates it too, at checkpoint moments — structure is steerable
  // from both sides (§7.2). Voice is not: status_line stays owner-only.
  as(s)('work.update', { ref, intent: 'Narrow sizing; broad thesis; EU carve-out added.', status_line: '31 sources; frame settled.' });
  assert.throws(() => op('work.update', { ref, status_line: 'the operator writing in the study\'s voice' }), e => code(e) === 'FORBIDDEN');
  // And urgency, the other half of the same ruling, is assignable after creation.
  op('work.reprioritize', { ref, urgency: 'elevated' });
  assert.equal(op('work.view', { ref }).deliverable.urgency, 'elevated');
});

// ---------- R-2 · CLOSED — the attention order is total across ROWS ----------

test('strain R-2 CLOSED: twenty-four contradictions on one item page exactly once, oldest first', () => {
  const { op, as, register } = lab();
  const s = register();
  const { ref } = as(s)('work.create', { item: { title: 'Sizing collation', intent: 'One number.', kind: 'collation' }, dispatch: true });
  as(s)('work.claim', { ref });

  // A collation sweep over a shelf of thousands finds contradictions in a
  // batch. Every one is a question, and every question is on the SAME item —
  // no other world produces this shape, because no other world has one
  // deliverable that owes the operator two dozen decisions at once.
  const asked = [];
  for (let i = 0; i < 24; i++) {
    asked.push(as(s)('event.append', { ref, kind: 'question', body: {
      prompt: `contradiction ${i}: sources disagree on subject ${i}`,
      options: [{ id: 'A', label: 'a', evidence: [] }, { id: 'B', label: 'b', evidence: [] }],
    } }).seq);
  }

  const rows = op('attention').rows.filter((r: any) => r.kind === 'decision');
  assert.equal(rows.length, 24);

  // §15 promises the attention order is total "so paging neither repeats nor
  // skips". The declared keys were kind → age → target. Here every row has the
  // SAME kind and the SAME target…
  assert.equal(new Set(rows.map((r: any) => `${r.kind}|${r.target}`)).size, 1);
  // …so the only declared key left to separate them is `since`, an ISO
  // timestamp — and §7.4 says in as many words: "Clients MUST NOT order by
  // timestamp." A batch that lands inside one millisecond is not undefined
  // only in theory:
  assert.ok(new Set(rows.map((r: any) => r.since)).size < rows.length,
    'several rows share a millisecond, so the DECLARED keys genuinely tie');

  // R-2, closed: §15 now says totality is a property of ROWS, not items — a
  // surface orders on a discriminator that separates two rows of the same kind
  // on the same target at the same age, and carries it in the cursor.
  //
  // If this ever fails with the rows REORDERED rather than merely undefined,
  // read the order before touching the test: a discriminator appended as a
  // STRING puts Q#10 before Q#5, which is the same lexicographic trap the §11
  // chooser's final tier hit — and it costs the projection the "oldest first"
  // §15 promises in the same sentence as the total order. The ordinal must
  // compare as a NUMBER.
  assert.deepEqual(rows.map((r: any) => r.detail.question), asked,
    'decisions page oldest-first within one item — a lexicographic tiebreak would put Q#10 before Q#5');

  // And the paging guarantee itself, which is what the finding was about: read
  // the whole queue five rows at a time, echoing the cursor back unparsed. A
  // cursor that could not name a single row resolved to the head of its tie
  // group forever — the same row served on every call, the rest unreachable.
  const seen: number[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 24; page++) {
    const got = op('attention', { limit: 5, ...(cursor ? { cursor } : {}) });
    assert.ok(got.rows.length, 'a page inside a tie group must advance, never stall');
    for (const r of got.rows) if (r.kind === 'decision') seen.push(r.detail.question);
    cursor = got.cursor;
    if (!got.more) break;
  }
  assert.deepEqual(seen, asked, 'every decision paged exactly once, in order — no repeats, no skips');
});

// ---------- R-3 · CLOSED — the delegation invariant covers proposals ----------

test('strain R-3 CLOSED: a grant holder decides none of its own output — question, record, or proposal', () => {
  const { surface, op, as, register } = lab();

  // A cataloguer bot: agent authority, plus one grant — triage proposals in
  // this project and nothing else (§18).
  const cataloguer = (verb: string, args: unknown) => surface.call(verb, args, {
    client: 'cataloguer', authority: 'agent',
    grants: [{ verbs: ['triage', 'answer'], project: 'RES', states: ['proposed', 'review'] }],
  }) as any;

  // The invariant holds where the spec states it. Its own question:
  const s = register();
  const { ref } = as(s)('work.create', { item: { title: 'Shelf', intent: 'i.', kind: 'thread' }, dispatch: true });
  as(s)('work.claim', { ref });
  const own = cataloguer('event.append', { ref, kind: 'question', body: { prompt: 'admit the paywalled source?' } });
  assert.throws(() => cataloguer('answer', { ref, question: own.seq, choice: 'yes' }),
    e => code(e) === 'FORBIDDEN', 'no actor may decide its own output — the question half');

  // …and its own completion record:
  const worker = (verb: string, args: unknown) => surface.call(verb, args, {
    session: s, grants: [{ verbs: ['triage'], project: 'RES', states: ['review'] }],
  }) as any;
  as(s)('event.append', { ref, kind: 'progress', body: { text: '31 sources graded' } });
  as(s)('work.complete', { ref, record: { outcome: 'graded' } });
  assert.throws(() => worker('triage', { target: ref, decision: 'accept' }),
    e => code(e) === 'FORBIDDEN', 'no actor may decide its own output — the review half');

  // THE THIRD HALF, closed. A proposal is an actor's output too, and a source
  // watcher's entire job is producing them: a bot that could propose AND
  // triage was an unsupervised loop that admitted its own finds to the shelf
  // with nobody in it. §18's invariant now reads on proposals as well, and
  // the surface records the proposing actor (`created_by`) so the check is
  // exact rather than inferred from event archaeology — the same shape as
  // `completed_by`, which owp-desk's D-3 established one turn earlier.
  const { ref: mine } = cataloguer('work.create', {
    item: { project: 'RES', title: 'Admit: anonymous margin teardown', intent: 'Found in the feed.', kind: 'thread' },
    dispatch: false,
  });
  assert.throws(() => cataloguer('triage', { target: mine, decision: 'accept' }),
    e => code(e) === 'FORBIDDEN', 'no actor may decide its own output — the proposal half');
  assert.equal(op('work.view', { ref: mine }).deliverable.state, 'proposed',
    'the proposal waits for someone who did not write it');

  // The delegation the grant exists to give still works: the bot triages a
  // proposal it did NOT create. Closing the hole must not close the door.
  const other = register();
  const { ref: theirs } = surface.call('work.create', {
    item: { project: 'RES', title: 'Admit: a source someone else found', intent: 'i.', kind: 'thread' },
    dispatch: false,
  }, { session: other }) as any;
  assert.equal(cataloguer('triage', { target: theirs, decision: 'accept' }).resolution, 'accepted');
});

// ---------- FINDING R-4 · CLOSED — `kind` joined the restatable structure set ----------

// Same scenario, opposite assertion. This test used to assert the DEFECT: that
// `work.update` answered VALIDATION to `kind`, and that a study which became a
// collation had no way to say so. The reference surface closed it — `kind` is
// structure now, owner-or-operator, exactly the way `intent` went in 1.0 — so
// the reproduction survives as the regression, which is what a finding list is
// for. What did not change is the reason it was safe: `kind` is an open label
// the surface never interprets, so no chooser tier, projection or verb reads it.
test('strain R-4 CLOSED: a study that becomes a collation says so, and keeps its ref', () => {
  const { op, as, register } = lab();
  const s = register();
  const { ref } = as(s)('work.create', { item: { title: 'Landscape', intent: 'Read widely.', kind: 'study' }, dispatch: true });
  as(s)('work.claim', { ref });

  // The reading finishes and the work turns into a collation of contradictions
  // — a different KIND of work, in this deployment's own vocabulary. v1.0 made
  // intent, depends_on and urgency restatable on exactly the argument that a
  // field the protocol says a client owns must be restatable by that client.
  op('work.update', { ref, intent: 'Collate the contradictions the shelf now carries.' });
  op('work.update', { ref, kind: 'collation' });
  assert.equal(op('work.view', { ref }).deliverable.kind, 'collation');
  // The OWNER restates it too: §7.2 structure is "the owner *or* operator
  // authority", and both doors open or the field is only half-restatable.
  as(s)('work.update', { ref, kind: 'study' });
  assert.equal(op('work.view', { ref }).deliverable.kind, 'study');
  // It went into work.update, and not into every verb — the strict schemas
  // still refuse a stray field, which is what keeps "no calendar" enforceable.
  assert.throws(() => op('work.reprioritize', { ref, kind: 'collation' } as never), e => code(e) === 'VALIDATION');

  // The case that made it urgent, and the first finding to come from IMPORTING
  // another world's creator client: this world runs owp-ops's reference watcher
  // (src/reference-watcher.ts), whose deliverables used to arrive wearing ops's
  // vocabulary. That half is closed at the source — PUB-9 / D-1: an observation
  // carries its own kind and words, and `src/watch-sources.ts` now proposes an
  // `admission`. The item below is written BY HAND to keep the reproduction:
  // work that arrives named wrong, from wherever it came from, is restatable in
  // place, and that is the property this test exists to hold.
  const { ref: fromWatcher } = op('work.create', {
    item: { project: 'RES', title: 'source: not in the shelf → graded A', intent: 'Upgrade at machine time.', kind: 'upgrade' },
    dispatch: false,
  });
  const before = op('work.view', { ref: fromWatcher });
  op('work.update', { ref: fromWatcher, intent: 'Admit the sector accounts and re-derive the denominator.', kind: 'thread' });
  const after = op('work.view', { ref: fromWatcher });
  assert.equal(after.deliverable.kind, 'thread');
  assert.equal(after.deliverable.intent, 'Admit the sector accounts and re-derive the denominator.');
  // The whole point of restating rather than recreating: the ref, the state and
  // the worklog are what a ref exists to keep, and they all survive.
  assert.equal(after.deliverable.ref, fromWatcher);
  assert.equal(after.deliverable.state, before.deliverable.state);
  assert.deepEqual(after.worklog.map((e: { seq: number }) => e.seq), before.worklog.map((e: { seq: number }) => e.seq));
});

// ---------- FINDING R-5 · which entry does `link-number` read? ----------

test('strain R-5: a thread spanning two shelves is ranked on the first shelf only', () => {
  const { op, as, register } = lab({ kind: 'link-number', type: 'catalog', field: 'coverage', direction: 'asc' });
  const mk = (title: string, entries: unknown[]) =>
    op('work.create', { item: { project: 'RES', title, intent: 'i.', kind: 'thread', links: { catalog: entries } }, dispatch: true }).ref;

  // A collation genuinely spans two shelves — 90% through one and 5% through
  // the other. By any honest reading it is the least-covered work here.
  const spanning = mk('Cross-shelf collation', [
    { shelf: 'market-landscape', coverage: 90 },
    { shelf: 'eu-regulation', coverage: 5 },
  ]);
  const single = mk('Pricing thread', [{ shelf: 'pricing', coverage: 50 }]);

  // The surface reads entry[0] and nothing else, so the spanning thread ranks
  // as 90% covered and sorts LAST.
  assert.equal(as(register())('work.next').deliverable.ref, single);
  assert.equal(as(register())('work.next').deliverable.ref, spanning);

  // FINDING R-5 (EVIDENCE.md): §19 registers `link-number` and calls its
  // shape stable, and §11 requires surfaces that understand a tiebreak to apply
  // it — but nothing says WHICH entry is read when the type carries several.
  // First, min, max and mean are all defensible; two conforming surfaces would
  // hand two sessions different work, which is the one thing §11 exists to
  // prevent. Same class as the §7.3 link-write gap v1.0 already ruled on
  // (replace wholesale), and it wants the same treatment: say it.
  //
  // Today's workaround is modelling one deliverable per shelf, which is exactly
  // the advice §7.3 gives for independently-written link entries — so the
  // workaround is sound, and the silence is still a gap.
});

// ---------- what did NOT strain ----------

test('non-strain: corpus scale rides the same envelopes — questions, parks, policies, cursors', () => {
  const { op, as, register } = lab();
  const s = register();
  const { ref } = as(s)('work.create', { item: { title: 'Landscape', intent: 'i.', kind: 'study' }, dispatch: true });
  as(s)('work.claim', { ref });
  for (const [prompt, choice] of [['frame?', 'A'], ['include services revenue?', 'B'], ['EU in scope?', 'A']] as const) {
    const q = as(s)('event.append', { ref, kind: 'question', body: { prompt, options: [
      { id: 'A', label: 'yes', evidence: [] }, { id: 'B', label: 'no', evidence: [] } ] } });
    assert.equal(op('attention').rows[0].target, ref);
    op('answer', { ref, question: q.seq, choice });
  }
  assert.equal(op('work.view', { ref }).open_questions.length, 0);

  // An embargoed dataset is an ordinary external park with a handoff.
  as(s)('work.park', { ref, park: { cause: 'external', trigger: 'embargo:q3-dataset', handoff: HANDOFF } });
  op('work.unpark', { trigger: 'embargo:', note: 'embargo lifted' });
  // Any session resumes: the original has no claim on parked work (§7.5).
  const t = register();
  assert.equal(as(t)('work.next').deliverable.ref, ref);

  // A worklog that has run for four quarters is read in pages, not in one gulp
  // (v1.0 bounded reads) — the reason this world asked for them.
  for (let i = 0; i < 40; i++) as(t)('event.append', { ref, kind: 'progress', body: { text: `batch ${i}` } });
  const page = op('work.view', { ref, limit: 10 });
  assert.equal(page.worklog.length, 10);
  assert.ok(page.more);
  assert.equal(op('work.view', { ref, cursor: page.cursor, limit: 10 }).worklog[0].seq > page.cursor, true);
});
