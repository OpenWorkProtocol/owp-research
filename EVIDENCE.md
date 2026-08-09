# Release evidence

Validated from an isolated release-shaped checkout on 2026-08-08 with Node
24.19.0. No sibling OWP repositories or `.owp-deps` directory were present.

```text
npm ci             pass; 0 vulnerabilities
npm test           35/35 pass
./owp help          pass
npm run init        pass twice against a scratch durable surface
npm run demo       briefing room returns 200
npm run surface    console and surface.describe return 200
```

The evidence covers a durable catalog, stable deduplication, explainable source
grading, attributed claims, contradiction questions, rulings that retire a
whole contradiction family, least-covered-shelf ranking, a 1,200-source scale
case, and the real dossier UI over the HTTP binding. Corpus data stays in the
knowledge plane; bounded catalog pointers and citations are the seam into work.

The embedded 1.0-rc2 reference runtime is identified by
`vendor/owp-reference/MANIFEST.sha256`; source and watcher provenance are
recorded in `vendor/owp-reference/SNAPSHOT.md`.
