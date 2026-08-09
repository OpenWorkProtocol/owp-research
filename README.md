<p align="center">
  <a href="https://openworkprotocol.io"><img src=".github/assets/owp-icon-black.svg" width="80" alt="Open Work Protocol"></a>
</p>

# owp-research — exhaustive research that compounds

This standalone OWP example models research that runs for hours or days over a
corpus that grows for quarters. Forks become questions decided at
lunch instead of defaults chosen silently at hour one; scope is policy consulted
at the moment a source is admitted; and the framings you rejected in July stay
rejected in October.

[Project site](https://openworkprotocol.io) ·
[RC2 specification](https://github.com/OpenWorkProtocol/owp/blob/main/spec/owp-1.0-rc2.md) ·
[release evidence](EVIDENCE.md) · [contact](mailto:info@openworkprotocol.io)

At scale the desk's scarce resource stops being attention to *studies* and
becomes attention to *disagreements*. So this repo builds the thing that makes a
corpus worth keeping: a **catalog** of thousands of sources with credibility
grades and extracted claims, a **contradiction detector** that turns "two
sources disagree" into one OWP question carrying both quotes, and **coverage as
the assignment rank** — the least-read shelf is worked first.

This repository is a complete, standalone deployment. Pinned snapshots of the
reference surface and generic watcher power its local CLI, tests, demo, and
small durable installations; the briefing room itself still speaks only the
public HTTP binding and can point at any conforming surface. Its
35/35 test result is recorded in [`EVIDENCE.md`](EVIDENCE.md).

```
src/catalog.ts           the catalog plane: dedup, grading, claims, contradictions, coverage
src/watch-sources.ts     the source watcher — observations for owp-ops's runWatcher
src/reference-watcher.ts pinned generic watcher snapshot, repointed at sources
tools/catalog.ts         the command line a research session actually runs
tools/brief.ts           the briefing room's server
ui/index.html            the briefing room itself — the dossier, one page, no build step
tools/demo.ts            a live briefing room over the committed catalog, in one command
                         — a desk in every state: reading, held on an embargo,
                         awaiting your read, queued, and a candidate to admit
knowledge/catalog/       the corpus: jsonl record + generated, greppable markdown pages
skills/owp-research/     the research session protocol for Codex, Claude Code, and Pi
types/registry.md        this deployment's vocabulary — and why the corpus is NOT in links
test/                    the storyboard, the corpus-scale scenes, the catalog unit tests,
                         the strain tests, and the briefing room rendered end to end
```

```sh
npm install
npm test                 # 35 tests: 13 narratives, 12 catalog units, 6 strain, 4 briefing room
npm run demo             # a live dossier over the real catalog → http://localhost:7119
npm run surface          # durable local surface → http://localhost:7117
npm run init             # publish RSCH + vocabulary + standing policies
./owp help               # bundled agent/session CLI
npm run brief            # the briefing room against your own surface
                         # (OWP_URL, default http://127.0.0.1:7117)

npm run catalog stats
npm run catalog ingest knowledge/catalog/seed/feed.jsonl
npm run catalog claims knowledge/catalog/seed/claims.jsonl
npm run catalog contradictions
npm run catalog question ctr-858b5638fc      # → an OWP event.append body
npm run catalog rule ctr-858b5638fc A --event 42 --item RSCH-1
npm run catalog emit                          # rewrite the knowledge pages in place
```

See [`docs/deploy.md`](docs/deploy.md) for a durable surface, catalog storage,
and Codex/Claude/Pi wiring.

## The two planes, and the seam between them

**The corpus is knowledge, not protocol.** `links.sources` is the right home for
the handful of sources a deliverable *cites* and the wrong home for four
thousand candidates with grades, dedup provenance and a contradiction graph.
That belongs to the knowledge plane (spec §13.2): pages on disk, edited in
place, provenance from git. The seam is two link entries — a shelf pointer
carrying its coverage, and the citations — and one thin retrieval verb.

The full argument, the vocabulary and the grading rules are in
[`types/registry.md`](types/registry.md).

## The briefing room

This world's operator experience: a **dossier**, not a dashboard — the desk
reads as one living brief and decisions happen inside the document, where their
context is. It opens the way a brief opens, answering the three questions an
analyst actually arrives with:

> **2 decisions wait on you** — the oldest for 3h. 2 studies are reading, 1
> awaiting your read, 1 held, 1 queued and 1 candidate awaiting admission.
> Least covered: **eu-regulation** — 9 sources still unread of 12, thinnest on
> **regulation**.
> *Nothing stops while you decide — the studies keep reading everything the
> answers do not touch.*

Then a contents page ordered by what is owed, the standing rules once as front
matter, and every study down one scroll. Its instruments are all typographic:
the **standfirst** above; a **reading gauge** (what the shelf holds against what
we have read); a **collation** (a contradiction set as two sources side by side
with their verbatim quotes); and a **colophon** (`surface.describe` as the back
matter: protocol, authority, vocabulary, declared tiebreak). Every open state
reaches the page — reading, held, awaiting your read, queued, and candidates a
watcher filed — because a study nobody picked up is exactly the one that goes
quiet. Every fork says what happens if you do nothing, every ruling stays
readable in the winning source's own words, and a surface that goes silent says
so rather than rendering an empty desk.

This is one of five deliberately different OWP operator interfaces. No
interface has normative or reference status.

## The scenes

1. **The fork at hour two, not hour eight** — two credible framings conflict;
   the question carries both with evidence; the agent keeps reading everything
   common to both while the operator decides at lunch.
2. **Scope as policy** — the paywall rule survives to hour five where kickoff
   prompts die, and compliance is recorded *with its consequence*.
3. **October starts where July ended** — one knowledge page, one rejection list,
   no archaeology.
4. **The contradiction is the product** — the shelf's biggest divergence becomes
   one question carrying both claims, both grades and both sentences; the answer
   goes back into the catalog and retires the whole family. Next quarter's
   detector reads the ruling and asks nothing.
5. **The least-covered shelf is next** — coverage is the declared §11 tiebreak,
   and ingesting more sources makes a thread *less* covered, not more.
6. **The source watcher** — owp-ops's reference watcher, re-pointed at the
   catalog, running all four observation kinds under one trigger-prefix grant.
7. **Discovery** — the deployment publishes its own vocabulary, tiebreak and the
   caller's authority through `surface.describe`.

Plus the upstream direction: the operator steers a running study by asking it a
question mid-flight (spec §12.6) — answered at machine speed, into the thread.

The repo carries a committed `.owp/config.json` naming its tracking project
(`RSCH`); `owp register` here needs no flags.
