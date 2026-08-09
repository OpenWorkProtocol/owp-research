#!/usr/bin/env node
// The catalog's command line — the tool a research session actually runs.
//
//   node tools/catalog.ts stats
//   node tools/catalog.ts ingest feed.jsonl        # dedup + regrade, in place
//   node tools/catalog.ts claims claims.jsonl
//   node tools/catalog.ts coverage [shelf]
//   node tools/catalog.ts contradictions [--all]
//   node tools/catalog.ts question <ctr-id>        # the OWP question body, JSON
//   node tools/catalog.ts rule <ctr-id> <choice> --event N --item REF [--note …]
//   node tools/catalog.ts cite <src-id> [--for "…"]
//   node tools/catalog.ts emit                     # rewrite the knowledge pages
//
// Catalog directory: $OWP_CATALOG_DIR, else ./knowledge/catalog.
//
// It speaks to no surface. Everything that crosses into the protocol plane
// crosses as JSON a session pastes into `owp` — `question` emits an
// `event.append` body, `cite` emits a `links.sources` entry. The seam is
// deliberately narrow and deliberately manual: the catalog is knowledge, and
// knowledge never mutates work state.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import {
  addClaims, citation, contradictionQuestion, coverage, detectContradictions, emit,
  ingest, load, open, save, shelves, applyRuling, describe,
  type Claim, type RawSource,
} from '../src/catalog.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const catalogDir = () => process.env.OWP_CATALOG_DIR ?? resolve(HERE, '..', 'knowledge', 'catalog');

const readRows = <T>(path: string): T[] => {
  const raw = readFileSync(path, 'utf8').trim();
  if (!raw) return [];
  if (raw.startsWith('[')) return JSON.parse(raw) as T[];
  return raw.split('\n').filter(l => l.trim() && !l.startsWith('//')).map(l => JSON.parse(l) as T);
};

const flag = (argv: string[], name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

export function run(argv: string[], out: (s: string) => void = console.log): number {
  const dir = catalogDir();
  const [cmd, ...rest] = argv;
  const cat = load(dir);

  switch (cmd) {
    case 'stats': {
      const c = coverage(cat);
      const cs = detectContradictions(cat);
      out(`catalog: ${dir}`);
      out(`${cat.sources.size} sources across ${shelves(cat).length} shelves · ${cat.claims.size} claims · ${cat.rulings.length} rulings`);
      out(`coverage ${c.read}/${c.entries} = ${c.coverage}%   thinnest facet: ${c.thinnest ?? '—'}`);
      out(`contradictions: ${open(cs).length} open, ${cs.length - open(cs).length} suppressed`);
      for (const l of ['A', 'B', 'C', 'D']) {
        const n = [...cat.sources.values()].filter(s => s.grade.letter === l).length;
        if (n) out(`  ${l}: ${n}`);
      }
      return 0;
    }

    case 'ingest': {
      if (!rest[0] || !existsSync(rest[0])) { out('usage: ingest <file.jsonl|json>'); return 2; }
      const r = ingest(cat, readRows<RawSource>(rest[0]));
      save(dir, cat);
      out(`added ${r.added.length}, merged ${r.merged.length}, rejected ${r.rejected.length} → ${cat.sources.size} entries`);
      for (const m of r.merged) out(`  merged into ${m.into} on ${m.on}`);
      for (const x of r.rejected) out(`  rejected "${x.title}": ${x.reason}`);
      return 0;
    }

    case 'claims': {
      if (!rest[0] || !existsSync(rest[0])) { out('usage: claims <file.jsonl|json>'); return 2; }
      const ids = addClaims(cat, readRows<Omit<Claim, 'id'>>(rest[0]));
      save(dir, cat);
      out(`extracted ${ids.length} claims → ${cat.claims.size} in the catalog`);
      return 0;
    }

    case 'coverage': {
      for (const sh of rest[0] ? [rest[0]] : shelves(cat)) {
        const c = coverage(cat, sh);
        out(`${sh}: ${c.read}/${c.entries} read = ${c.coverage}%  (${c.unread} unread)`);
        for (const [f, b] of Object.entries(c.by_facet).sort((a, b) => a[1].coverage - b[1].coverage)) {
          out(`   ${f.padEnd(16)} ${String(b.read).padStart(4)}/${String(b.entries).padEnd(5)} ${b.coverage}%`);
        }
      }
      return 0;
    }

    case 'contradictions': {
      const all = detectContradictions(cat);
      const rows = rest.includes('--all') ? all : open(all);
      if (!rows.length) { out('no contradictions'); return 0; }
      for (const c of rows) {
        out(`${c.id}  ${c.suppressed ? `[${c.suppressed}] ` : ''}${c.subject} / ${c.predicate}`);
        out(`   ${c.reason}`);
        for (const id of [c.a, c.b]) {
          const cl = cat.claims.get(id)!;
          const s = cat.sources.get(cl.source)!;
          out(`   ${id}  ${s.grade.letter}  ${describe(cl.value)}  — ${s.title}`);
        }
      }
      return 0;
    }

    case 'question': {
      const c = detectContradictions(cat).find(x => x.id === rest[0]);
      if (!c) { out(`no contradiction ${rest[0]}`); return 2; }
      if (c.suppressed) { out(`${c.id} is suppressed (${c.suppressed}) — ${c.reason}`); return 2; }
      out(JSON.stringify({ kind: 'question', body: contradictionQuestion(cat, c) }, null, 2));
      return 0;
    }

    case 'rule': {
      const [id, choice] = rest;
      const event = Number(flag(rest, 'event')), item = flag(rest, 'item');
      if (!id || !choice || !event || !item) { out('usage: rule <ctr-id> <choice> --event N --item REF [--note …]'); return 2; }
      const r = applyRuling(cat, { contradiction: id, choice, event, item, note: flag(rest, 'note') });
      save(dir, cat);
      out(`ruled ${id} → ${choice}; ${r.claims.length} claim(s) now carry the ruling (answer #${event} on ${item})`);
      if (r.set_aside.length) out(`set aside: ${r.set_aside.join(', ')}`);
      out(`${r.retired} open contradiction(s) retired — nobody re-asks them next quarter`);
      return 0;
    }

    case 'cite': {
      if (!rest[0]) { out('usage: cite <src-id> [--for "…"]'); return 2; }
      out(JSON.stringify({ sources: [citation(cat, rest[0], flag(rest, 'for'))] }, null, 2));
      return 0;
    }

    case 'emit': {
      const r = emit(dir, cat);
      out(`wrote ${r.pages.length} page(s) for ${r.entries} entries`);
      for (const p of r.pages) out(`  ${p.replace(dir + '/', '')}`);
      return 0;
    }

    default:
      // The usage block at the top of this file, verbatim — one place to keep
      // right. It ends at the catalog-directory note; the prose below it is
      // for a reader of the source, not for someone who mistyped a command.
      out(readFileSync(join(HERE, 'catalog.ts'), 'utf8').split('\n')
        .slice(1, 14).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
      return cmd ? 2 : 0;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = run(process.argv.slice(2));
}
