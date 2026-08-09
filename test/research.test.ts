// The owp-research storyboard (owp repo, docs/examples/owp-research.html) as
// conformance narratives against the UNCHANGED reference surface — the third
// world, run the same way owp-publish ran: anything a scene cannot do without
// changing the surface is a protocol gap (distilled in EVIDENCE.md).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store, Surface } from './surface.ts';

const KNOWLEDGE = join(dirname(fileURLToPath(import.meta.url)), '..', 'knowledge');

function lab() {
  const surface = new Surface(new Store(':memory:'));
  const op = (verb: string, args: unknown = {}) => surface.call(verb, args, { client: 'operator' }) as any;
  const as = (session: string) => (verb: string, args: unknown = {}) => surface.call(verb, args, { session }) as any;
  op('project.create', { key: 'RES', name: 'research desk', goal: 'Reading redirected before the hours are spent.', knowledge_dir: KNOWLEDGE });
  const register = () => op('session.register', { tool: 'claude-code', host: 'lab', project: 'RES' }).id as string;
  return { surface, op, as, register };
}

// ---------- Scene 01 — the fork, caught at hour two instead of hour eight ----------

test('scene 01: the framing fork is a question; the agent keeps reading while it waits', () => {
  const { op, as, register } = lab();
  const s = register();
  const { ref } = as(s)('work.create', {
    item: {
      title: 'Market landscape study', intent: 'The operator argues from defensible numbers.', kind: 'study',
      links: { sources: [{ url: 'https://filings.example/10k', title: 'primary filings', credibility: 'primary' }] },
    },
    dispatch: true,
  });
  as(s)('work.claim', { ref });
  as(s)('work.update', { ref, status_line: '14 sources read; two credible framings conflict.', next_checkpoint: 'sizing, once the frame is decided' });

  // Hour two: the fork. Every option carries a claim about the world.
  const q = as(s)('event.append', {
    ref, kind: 'question',
    body: {
      prompt: 'Two credible framings conflict — market definition drives everything downstream. Sizing differs 4×.',
      options: [
        { id: 'A', label: 'Narrow: tooling only', tradeoff: 'smaller, cleaner story',
          evidence: [{ claim: 'comparable to the analyst numbers you will be quoted against' }] },
        { id: 'B', label: 'Broad: incl. services', tradeoff: 'requires building our own sizing',
          evidence: [{ claim: 'captures where the thesis actually plays; academic work uses this frame' }] },
      ],
    },
  });

  // The load-bearing behavior (this scene forced the re-walk amendment):
  // the question parks NOTHING — the agent works the parts common to both frames.
  as(s)('event.append', { ref, kind: 'progress', body: { text: 'reading sources common to both framings while the fork waits' } });
  const view = op('work.view', { ref });
  assert.equal(view.deliverable.state, 'in_progress');
  assert.equal(view.deliverable.owner_session, s);
  assert.equal(op('attention').rows[0].kind, 'decision');  // …and the fork is on the operator's card

  // Four minutes at lunch redirect six machine-speed hours.
  op('answer', { ref, question: q.seq, choice: 'A', text: 'A for the exec summary, one section arguing B is the real frame.' });
  assert.equal(op('work.view', { ref }).open_questions.length, 0);
  // The worklog carries the whole exchange, in total order, for October's agent.
  const kinds = op('work.view', { ref }).worklog.map((e: any) => e.kind);
  assert.deepEqual(kinds, ['question', 'progress', 'answer']);
});

// ---------- Scene 02 — scope as policy, consulted at the moment it matters ----------

test('scene 02: the paywall policy is consulted at hour five; compliance is recorded WITH its consequence', () => {
  const { op, as, register } = lab();
  op('policy.set', { scope: 'RES', type: 'scope', text: 'No paywalled sources; primary sources for anything quantitative.' });
  const s = register();
  const { ref } = as(s)('work.create', { item: { title: 'Market landscape study', intent: 'Defensible numbers.', kind: 'study' }, dispatch: true });
  as(s)('work.claim', { ref });

  // Kickoff prompts die by hour five; policies do not.
  const applicable = as(s)('policy.applicable', { ref });
  assert.ok(applicable.some((p: any) => p.type === 'scope' && /paywalled/.test(p.text)));

  // The skip is negative knowledge with a reason and a continuation…
  as(s)('event.append', {
    ref, kind: 'rejection',
    body: { reason: 'paywalled (scope policy); replaced with the primary filings it cites', continuation: 'record-only', what: 'Gartner sizing' },
  });
  // …and the flag is the part worth paying for: the consequence, recorded
  // where the operator will see it at review.
  as(s)('event.append', { ref, kind: 'note', body: { text: 'flag: our number will differ from press coverage that quotes Gartner' } });
  const worklog = op('work.view', { ref }).worklog;
  assert.equal(worklog.filter((e: any) => e.kind === 'rejection').length, 1);
});

// ---------- Scene 03 — next quarter starts where this one ended ----------

test('scene 03: October reads one page and a rejection list, not the archaeology', () => {
  const { op, as, register } = lab();
  const july = register();
  const { ref } = as(july)('work.create', { item: { title: 'Market landscape study', intent: 'Defensible numbers.', kind: 'study' }, dispatch: true });
  as(july)('work.claim', { ref });
  as(july)('work.complete', {
    ref,
    record: {
      outcome: 'Narrow frame for comparables; broad argued as the thesis section. Sizing built from primary filings.',
      now_true: ['market-landscape.md carries the decided framing with its provenance'],
      rejected: [
        { what: 'Gartner sizing', reason: 'paywalled (scope policy)' },
        { what: 'vendor-count methodology', reason: 'double-counts platforms' },
      ],
      knowledge_edits: ['market-landscape.md'],
    },
    finalize: true,
  });
  assert.equal(op('portfolio')[0].working_set, 0);   // the study left the desk

  // October: the refresh is a NEW deliverable; its agent's only knowledge-base
  // read is deliberate — one query, one page, July's judgment intact.
  const october = register();
  const { ref: refresh } = as(october)('work.create', { item: { title: 'Market landscape — Q4 refresh', intent: 'The delta, not the archaeology.', kind: 'refresh' }, dispatch: true });
  as(october)('work.claim', { ref: refresh });
  const hits = as(october)('knowledge.query', { q: 'narrow frame' });
  assert.ok(hits.results.length >= 1);
  assert.match(hits.results[0].file, /market-landscape\.md/);
  // The July record survives on the completed item's worklog if ever needed —
  // but nothing forces October to replay it.
  const completed = op('work.view', { ref }).worklog.find((e: any) => e.kind === 'completed');
  assert.match(completed.body.rejected[1].what, /vendor-count/);
});

// ---------- §12.6 — steering mid-flight, the upstream direction ----------

test('§12.6 evidence: the operator steers a running study without a question pending', () => {
  const { op, as, register } = lab();
  const s = register();
  const { ref } = as(s)('work.create', { item: { title: 'Competitive landscape', intent: 'Who actually competes.', kind: 'study' }, dispatch: true });
  as(s)('work.claim', { ref });
  as(s)('work.update', { ref, status_line: '9 vendors profiled; EU coverage thin.' });

  // Mid-flight, unprompted: the operator read the status line and steers.
  // A question, not a verdict — and no options obligation on the human.
  const q = op('event.append', { ref, kind: 'question', body: { prompt: 'The EU dimension matters for the thesis — can this run cover EU vendors before the synthesis, or is that a separate study?' } });

  // Routing: never back into the operator's own queue…
  assert.equal(op('attention').rows.filter((r: any) => r.kind === 'decision').length, 0);
  // …but exactly where the session already reads: its own item read.
  assert.ok(as(s)('work.get', { ref }).worklog.some((e: any) => e.seq === q.seq));
  const open = op('work.view', { ref }).open_questions[0];
  assert.equal(open.seq, q.seq);
  // And the item read says which WAY it points, so an operator client never
  // renders the reader's own question back at them (R-6, closed in §12.6/§15).
  assert.equal(open.direction, 'to_session');

  // The session answers at machine speed and adjusts without stopping.
  as(s)('event.append', { ref, kind: 'answer', body: { question: q.seq, choice: 'other', text: 'This run — EU filings are in the same corpus; adds ~2 hours before synthesis.' } });
  as(s)('work.update', { ref, status_line: '9 vendors profiled; EU sweep added before synthesis.' });
  assert.equal(op('work.view', { ref }).open_questions.length, 0);
  assert.equal(op('work.view', { ref }).deliverable.state, 'in_progress');
});

// ---------- the agnosticism evidence, third world ----------

test('evidence: research vocabulary rides the same envelopes with no surface change', () => {
  const { op, as, register } = lab();
  const s = register();
  const { ref } = as(s)('work.create', {
    item: {
      title: 'Due diligence: Acme', intent: 'Know what we are buying.', kind: 'thread',
      links: {
        sources: [
          { url: 'https://filings.example/acme-10k', title: 'Acme 10-K', credibility: 'primary' },
          { url: 'https://blog.example/hot-take', title: 'analyst hot take', credibility: 'low' },
        ],
        artifacts: [{ url: 'https://drafts.local/acme-brief', kind: 'draft', rev: 1 }],
      },
    },
    dispatch: true,
  });
  const packet = as(s)('work.claim', { ref });
  // Round-trip intact (§7.3): credibility verdicts travel inside the envelope.
  assert.equal(packet.deliverable.links.sources[1].credibility, 'low');
  // A deployment-named continuation needs no registration (§12.3, §19).
  const r = as(s)('event.append', { ref, kind: 'rejection', body: { reason: 'single anonymous source; nothing corroborates', continuation: 'drop-source', what: 'the hot take' } });
  assert.ok(r.seq > 0);
});
