# owp-research vocabulary registry

This document defines the deployment-local vocabulary published through
`project.vocabulary` and `surface.describe`. These names do not add protocol
semantics.

```json
{
  "link_types": ["catalog", "sources", "artifacts", "references"],
  "kinds": ["study", "thread", "brief", "refresh", "collation", "admission"],
  "policy_types": ["scope", "method", "credibility"],
  "continuations": ["record-only", "reframe", "dig-deeper", "drop-source"],
  "triggers": ["embargo:"]
}
```

## Knowledge-plane boundary

The complete research corpus is stored in the deployment knowledge plane,
rather than in `links.sources`. Large source sets include catalog state,
deduplication provenance, grade rationale, extracted claims, and contradiction
relationships that are not work lifecycle state.

```text
knowledge/catalog/sources.jsonl   source records
knowledge/catalog/claims.jsonl    attributed extracted claims
knowledge/catalog/rulings.jsonl   contradiction decisions
knowledge/catalog/INDEX.md        generated coverage summary
knowledge/catalog/shard-<0-f>.md  generated source pages
```

The protocol seam contains bounded catalog pointers and the sources cited by a
specific deliverable.

## Link types

| Type | Entry shape | Semantics |
|---|---|---|
| `catalog` | `{shelf, entries, read, unread, coverage, thinnest, observed_at?}` | One shelf pointer with computed coverage. `coverage` participates in assignment ranking. |
| `sources` | `{id, title, credibility, grade, url?, doi?, cited_for?}` | Sources cited by the deliverable, identified by catalog id. |
| `artifacts` | `{url, kind: "draft"|"rendered", rev}` | Draft or rendered report artifacts. |
| `references` | `{ref}` or `{policy}` | Protocol-registered provenance references. |

`credibility` uses the shared values `primary`, `secondary`, and `low`.
`grade` is a deployment-local value from `A` through `D`; clients that do not
recognize it ignore it according to §19.

## Credibility grading

| Source class | Base grade | Ceiling |
|---|---:|---:|
| Filing, peer-reviewed publication, dataset | A | A |
| Preprint | B | B |
| Press, vendor | C | B |
| Blog, anonymous source | D | C |

- Agreement from at least two independent publishers improves the grade by one
  level, subject to the ceiling.
- No independent agreement reduces the grade by one level, not below D.
- A source with no extracted claim receives no corroboration adjustment.

The `paywalled` and `unverifiable` flags record facts. Scope policies determine
whether a session may admit the source.

## Claims and contradictions

A claim has the shape `{source, subject, predicate, value, quote}`. The catalog
compares claims with the same subject and predicate.

| Result | Meaning |
|---|---|
| `numeric-divergence` | Equal basis and unit with a difference above the configured tolerance. |
| `polarity` | One claim asserts what another denies. |
| `label` | Claims contain incompatible categorical values. |
| `basis-mismatch` | Claims use different denominators and are not directly comparable. |
| `unit-mismatch` | Claims require an external conversion. |
| `ruled` | An operator decision already resolved the pair. |

An open contradiction becomes an OWP question whose options include complete
citation evidence. The optional range choice uses an empty `evidence` array to
represent that neither claim independently supports the combined range.

`catalog rule <contradiction> <choice> --event <seq> --item <ref>` records the
decision in the knowledge plane with the OWP event sequence as provenance.

## Policy types

| Type | Example | Application point |
|---|---|---|
| `scope` | Primary sources required for quantitative claims. | Source admission |
| `method` | Market sizing states denominator and year. | Synthesis |
| `credibility` | Single-source claims are marked as uncorroborated. | Drafting |

## Kinds and continuations

Kinds: `study`, `thread`, `brief`, `refresh`, `collation`, and `admission`.

Continuations:

- `record-only`: close the item while retaining the disposition;
- `reframe`: replace the framing before continuing;
- `dig-deeper`: obtain additional evidence before resubmission; and
- `drop-source`: remove the source while continuing the thread.

## Triggers

`embargo:<id>` identifies an external embargo release. The source watcher uses
a grant limited to `work.unpark` and the `embargo:` prefix.

## Assignment tiebreak

```json
{ "kind": "link-number", "type": "catalog", "field": "coverage", "direction": "asc" }
```

The least-covered shelf is selected first. The surface reads the numeric value
without interpreting its domain meaning. Protocol pin and urgency tiers retain
precedence. A deliverable without a catalog entry sorts last; a deliverable
with multiple catalog entries uses `links.catalog[0]` as required by §11.
