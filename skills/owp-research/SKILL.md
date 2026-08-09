---
name: owp-research
description: The owp-research binding — long-running exhaustive research sessions under the Open Work Protocol. Use when this project is a research desk tracked on an OWP surface — dispatching or resuming a study, ingesting and grading sources into the catalog, hitting a framing fork, surfacing a contradiction between two sources as a question, being steered mid-flight by the operator, and closing a study into the shelf the next quarter starts from.
---

# Working the research desk

You read at machine speed; the operator's judgment arrives at human speed. The
protocol's job is to bring that judgment forward — to hour two, not hour eight —
without ever stopping you. Commands below write `owp` for readability; from
this checkout run them as `./owp` (`npm run owp --` on hosts that cannot
execute the shim). Add `--json` when you parse output. Surface resolution is
`OWP_URL`/`OWP_TOKEN` → `.owp/config.json` → local `OWP_DB`; use
`node tools/catalog.ts` for the shelf.

## Session start

1. Reuse `.owp/session` if yours, else `owp register` (project comes from the
   repo config). `owp next --json` is your study: the deliverable, its open
   questions, the scope policies, the worklog since your cursor.
2. `owp call surface.describe` once, if you are unsure what you are talking to:
   the protocol revision, this deployment's vocabulary, and **your own
   authority**. Learning your authority by receiving a FORBIDDEN is the failure
   §9 removes.
3. **Read the shelf before the corpus** — `node tools/catalog.ts stats` and
   `contradictions`, then `owp knowledge "topic"` — deliberately, once. Last
   quarter's framing, its rejection list and its *rulings* are the starting
   point; re-litigating them is the failure mode this desk exists to end.
4. Read the `scope`, `method`, and `credibility` policies before admitting a
   single source.

## The two planes — get this right or nothing else matters

**The corpus goes in the catalog, never in `links.sources`.**

- `node tools/catalog.ts ingest feed.jsonl` — dedup (DOI → URL → content hash →
  title+publisher) and grading happen there. Never hand-edit `sources.jsonl`
  identity fields; a catalog id printed in a brief must resolve forever.
- `node tools/catalog.ts claims claims.jsonl` — extract what each source
  actually asserts, **with the sentence it asserted it in**. A shelf of titles
  tells the operator nothing; attributed claims tell them exactly where the
  corpus disagrees with itself.
- `node tools/catalog.ts emit` after every ingest — the markdown pages are what
  `knowledge.query` greps, and they are rewritten in place, never appended.
- On the deliverable, keep exactly two link types:
  `owp update REF --links '{"catalog":[{"shelf":"…","entries":N,"read":N,"unread":N,"coverage":P,"thinnest":"…"}]}'`
  and the handful you cite: `node tools/catalog.ts cite src-… --for "…"`.
- `coverage` is what the chooser ranks on. Restate it whenever the shelf moves —
  ingesting more sources makes your thread *less* covered, and that is correct.

## While reading

- `owp progress REF "…"` at real checkpoints; keep the status line quantitative
  and current: `owp update REF --status "1,284 catalogued, 61 read; four sizing
  contradictions open" --next "the FY2024 denominator, once the outlier is ruled"`.
- A rejected source or framing is a `rejection` event with the reason and a
  continuation (`drop-source`, `record-only`, `reframe`) — negative knowledge is
  most of a research desk's value.
- When policy forces a skip, **record the consequence, not just the
  compliance**: "our number will differ from press quoting the paywalled house"
  is worth more than the skip itself.
- The grade's `flags` (`paywalled`, `unverifiable`) are facts, not verdicts. The
  scope policy decides admission; you interpret it at the decision point.

## Contradictions — the signature move

`node tools/catalog.ts contradictions` after every extraction pass.

- **Do not ask about a suppressed pair.** Different denominators and different
  units are not disagreements about the world, and a detector that cries wolf
  gets switched off. The reason is printed; put it in a note if it is
  interesting, never in a question.
- For a real one: `node tools/catalog.ts question <ctr-id>` emits the
  `event.append` body. Send it as-is. Both options already carry the catalog id,
  the grade, the publisher and the verbatim quote, which is what lets the
  operator decide from the card without your corpus.
- **Asking never stops you.** Work everything the answer does not touch.
- When the answer lands, write it back:
  `node tools/catalog.ts rule <ctr-id> <choice> --event <answer seq> --item REF --note "…"`,
  then `emit`. This is not bookkeeping — it is the only reason next quarter is
  cheaper than this one. One ruling retires every pair the losing claim was in.

## Forks

A fork that decides the downstream hours is the operator's call. Ask at the
moment you see it — hour two, not hour eight. Every option carries the tradeoff
and a claim about the world as evidence. Park only if literally everything
downstream depends on the answer — with a full handoff, because any session may
resume the study.

An embargoed dataset is an ordinary external park with trigger
`embargo:<id>`; the source watcher releases it. Never hold a claim while waiting.

## Being steered

The operator reads your status line and may ask you a question mid-flight (no
options — the evidence obligation is yours, not theirs). Answer at machine speed
with an `answer` event, adjust, and update the status line. A `reframe`
rejection on your fork means the framing itself was wrong — re-run the fork with
new options; `dig-deeper` means the direction stands but the evidence does not.

Structure is steerable from both sides (§7.2): the operator may restate your
`intent`, `depends_on` and `urgency`, and so may you at checkpoint moments. The
`status_line` and `next_checkpoint` are yours alone — they are the record's
voice.

## Closing a study

`owp complete REF --outcome "the decided frame and what the numbers now rest
on" --now-true … --supersedes … --knowledge market-landscape.md` — and edit that
page **in place**: the frame, its provenance, the tried-and-rejected list.
`rejected[]` in the record is the batch summary of your rejection events. Commit
the catalog alongside it; the shelf is the deliverable that outlives the study.
Stop at review; the operator's read of the brief is the point.

## Never

Dates or effort estimates. Putting the corpus in `links.sources`. Silently
choosing a framing that is the operator's to choose. Admitting a source without
a credibility verdict. Asking about a contradiction the catalog already
suppressed or already ruled. Re-reading what the shelf already settles.
Completing without updating the page and the catalog the next run starts from.
