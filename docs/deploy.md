# Operating the research briefing room

This checkout contains a pinned reference surface, CLI, briefing room, catalog,
and canonical research-session skill. The OWP database is the shrinking working
set; `knowledge/catalog/` is the durable research corpus. They are separate
planes and require separate backup/versioning.

## Validate the artifact

```sh
npm install
npm test
npm run demo
```

Open `http://127.0.0.1:7119`. The demo uses an in-memory surface and the
committed catalog. It does not fetch or bootstrap `owp-code` or `owp-ops`.

## Run one persistent research loop

Use three shells. This first proof uses loopback open mode; do not expose it.

```sh
# shell 1 — durable active working set
OWP_DB="$PWD/owp.db" npm run surface
```

```sh
# shell 2 — operator initialization, commissioning, and briefing room
export OWP_URL=http://127.0.0.1:7117
npm run init
./owp create --project RSCH --kind study --dispatch \
  --title "EU developer-tooling obligations" \
  --intent "State which obligations reach providers and the evidence each conclusion rests on." \
  --links '{"catalog":[{"shelf":"eu-regulation","entries":12,"read":3,"unread":9,"coverage":25,"thinnest":"regulation"}]}'
npm run brief
```

Open `http://127.0.0.1:7119`. `npm run init` is safe to repeat and creates the
`RSCH` project, vocabulary, rank tiebreak, and standing policies; it deliberately
creates no study. Commissioning work is an operator/client responsibility.

## Attach Codex or Pi

Codex reads `AGENTS.md` on a new repository session; that file requires the
canonical research skill:

```sh
export OWP_URL=http://127.0.0.1:7117
codex --cd "$PWD" \
  'Operate as an OWP research session. Follow AGENTS.md and skills/owp-research/SKILL.md. Call surface.describe, register if needed, claim the next study, read the shelf before the corpus, and report the ref plus first evidence checkpoint.'
```

Pi can load the same workflow without installation:

```sh
export OWP_URL=http://127.0.0.1:7117
pi --skill ./skills/owp-research \
  'Claim the next OWP research study and execute it under the repository skill.'
```

Use `pi install -l .` for a persistent project-local installation. The
`package.json` `pi.skills` entry exposes `./skills/`. No MCP server is involved:
the skill governs the workflow, the bundled CLI speaks OWP, and the agent edits
the catalog with ordinary repository tools.

Verify the joined loop from either the agent or an operator shell:

```sh
./owp whoami
./owp call surface.describe
./owp get RSCH-1 --json
npm run catalog -- stats
```

The claimed study must appear as reading in the briefing room; `owp progress`
and `owp update --status/--next` must change the dossier. A completed study
stops at review, and its catalog/page edits remain visible even if the surface
is stopped.

One checkout carries one ignored `.owp/session`. Concurrent research agents
need separate worktrees/checkouts or explicit, separately registered
`OWP_SESSION` values.

## Authenticated deployment

Start the surface with distinct operator and agent tokens. Run `npm run init`
and `npm run brief` with the operator token; launch agent hosts with the agent
token.

```sh
OWP_DB=/var/lib/owp/owp.db OWP_HOST=0.0.0.0 \
OWP_OPERATOR_TOKEN="$OWP_OPERATOR_TOKEN" \
OWP_AGENT_TOKEN="$OWP_AGENT_TOKEN" \
npm run surface

OWP_URL=https://owp.example OWP_TOKEN="$OWP_OPERATOR_TOKEN" npm run init
OWP_URL=https://owp.example OWP_TOKEN="$OWP_OPERATOR_TOKEN" npm run brief
```

The briefing room binds `127.0.0.1:7119` by default. Put TLS, user
authentication, and request limits in front of it before making it routable.
Keep the catalog on durable, versioned storage; back up the SQLite database,
WAL, and SHM files together. A source watcher is a separately credentialed
creator client and must not receive the operator token.

## Stop, clean up, and troubleshoot

Stop briefing-room and surface shells with `Ctrl-C`. For the disposable proof:

```sh
rm -f -- "$PWD/owp.db" "$PWD/owp.db-wal" "$PWD/owp.db-shm" "$PWD/.owp/session"
```

Success means `35/35` tests, the room at 7119 reports the commissioned study,
and catalog stats remain available if the surface stops. Set `OWP_TIMEOUT_MS`
to bound proxy waits (default 10000), or change `OWP_PORT`/`BRIEF_PORT` if
7117/7119 is busy. `SURFACE_UNREACHABLE` means only the work plane is down;
catalog errors point to local source/page data. `UNAUTHENTICATED` and
`FORBIDDEN` distinguish bad credentials from insufficient grants. Do not put
licensed/private source text into fixtures or release artifacts.
