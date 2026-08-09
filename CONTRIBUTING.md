# Contributing

From a clean checkout run `npm ci`, `npm test`, the exact operator acceptance
steps in `docs/deploy.md`, and `git diff --check`. Preserve source provenance,
the catalog/knowledge boundary, and the vocabulary in `types/registry.md`.
Protocol changes belong in the specification repository. Standalone operation
must not require a sibling checkout, local path, unpublished package, or
developer database. Never commit credentials, private source corpora,
`.owp/session`, or databases.

Contributions are accepted under MIT. Follow `SECURITY.md` for vulnerabilities.
