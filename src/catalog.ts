// THE CATALOG PLANE — where a corpus of thousands actually lives.
//
// The load-bearing decision of this world: at exhaustive scale the corpus is
// NOT protocol data. `links.sources` is an envelope the surface round-trips
// (§7.3), and it is exactly the right home for the handful of sources a
// deliverable CITES. It is the wrong home for four thousand candidate sources
// with credibility grades, dedup provenance, extracted claims and a
// contradiction graph — that is a living body of reference material, which is
// the definition of the knowledge plane (§13.2): pages edited in place, read on
// demand, provenance from the version control they live in.
//
// So the corpus lives here, on disk, in git, beside the study notes:
//
//   knowledge/catalog/sources.jsonl   the durable record — one line per source
//   knowledge/catalog/claims.jsonl    one line per extracted claim
//   knowledge/catalog/rulings.jsonl   the operator's contradiction rulings
//   knowledge/catalog/INDEX.md        generated roll-up (greppable)
//   knowledge/catalog/shard-<h>.md    generated entry pages, sharded by id
//
// The .md pages are rewritten wholesale on every emit — edited in place, never
// appended, exactly as §13.2 requires — and they are what `knowledge.query`
// greps. §13.2 declares retrieval strategy out of scope and lets a surface say
// `knowledge_query: "grep"`; this file is the other half of that ruling, and it
// holds: the deep retrieval is the deployment's, and the protocol never grew a
// search engine to get it.
//
// Nothing in here talks to the surface. The protocol plane references catalog
// entries by id through `links.sources` and `links.catalog`; that is the whole
// seam.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------- the record ----------

export type SourceClass =
  | 'filing' | 'peer-reviewed' | 'dataset'     // primary
  | 'preprint' | 'press' | 'vendor'            // secondary
  | 'blog' | 'anon';                           // low

export type Letter = 'A' | 'B' | 'C' | 'D';
export type Tier = 'primary' | 'secondary' | 'low';

export interface Grade {
  letter: Letter;
  tier: Tier;             // the registered `credibility` vocabulary, derived from the letter
  why: string[];          // every rule that fired, in words — a grade you cannot explain is a guess
  flags: string[];        // recorded facts the AGENT interprets against policy, never evaluated here
}

export interface RawSource {
  title: string;
  url?: string;
  doi?: string;
  hash?: string;          // content hash, when the fetching client computed one
  publisher?: string;
  class?: SourceClass;
  paywalled?: boolean;
  shelf?: string;         // which corpus this belongs to
  facets?: string[];      // the axes coverage is measured along
  read?: boolean;
  ref?: string;           // the OWP ref that admitted it — provenance INTO the protocol plane
}

export interface Source extends RawSource {
  id: string;
  class: SourceClass;
  shelf: string;
  facets: string[];
  read: boolean;
  grade: Grade;
  corroborated_by: string[];  // source ids whose claims agree with this one's
  merged_from: string[];      // ids/keys folded in by dedup — the audit trail of the merge
}

export type ClaimValue =
  | { kind: 'quantity'; n: number; unit: string; basis: string }
  | { kind: 'polarity'; assert: boolean }
  | { kind: 'label'; label: string };

export interface Claim {
  id: string;
  source: string;         // src-…
  subject: string;
  predicate: string;
  value: ClaimValue;
  quote: string;
  // Written back after the operator decides a contradiction this claim was in.
  // THIS is what makes a catalog compound quarterly: October reads the ruling
  // attached to the claim instead of re-asking July's question.
  ruling?: {
    contradiction: string; choice: string; event: number; item: string; note?: string;
    // `set-aside` is corpus-level, not pair-level: once the operator has ruled
    // against a number, every OTHER pair that number is in is settled too. A
    // lone outlier against four primaries raises four questions; one decision
    // retires all four.
    verdict: 'kept' | 'set-aside' | 'both';
  };
}

export interface Ruling {
  contradiction: string;
  choice: string;         // the winning claim id, or 'both' / free text
  event: number;          // the answer event's seq — provenance back into the protocol plane
  item: string;           // the ref the question was asked on
  note?: string;
}

export interface Catalog {
  sources: Map<string, Source>;
  claims: Map<string, Claim>;
  rulings: Ruling[];
}

export const emptyCatalog = (): Catalog => ({ sources: new Map(), claims: new Map(), rulings: [] });

// ---------- identity and dedup ----------

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

// Tracking parameters are not identity. Neither is a trailing slash, a
// fragment, a default port, or the host's case. Everything else is.
const JUNK_PARAM = /^(utm_|ref$|referrer$|fbclid$|gclid$|mc_cid$|mc_eid$|source$|src$)/i;

export function normalizeUrl(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const params = [...u.searchParams.entries()]
    .filter(([k]) => !JUNK_PARAM.test(k))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const qs = params.map(([k, v]) => `${k}=${v}`).join('&');
  const path = u.pathname.replace(/\/+$/, '') || '/';
  return `${host}${path}${qs ? '?' + qs : ''}`;
}

export function normalizeDoi(raw: string): string | null {
  const d = raw.trim().toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, '')
    .replace(/^doi:\s*/, '');
  return /^10\.\d{4,9}\//.test(d) ? d : null;
}

const normalizeTitle = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Three identity keys in precedence order. Two records are the same source if
// ANY key matches — a DOI reached through a press redirect, the same PDF served
// from two mirrors, and the same page with a campaign tag are all one entry.
export function identityKeys(s: RawSource): string[] {
  const keys: string[] = [];
  const doi = s.doi ? normalizeDoi(s.doi) : null;
  if (doi) keys.push(`doi:${doi}`);
  const url = s.url ? normalizeUrl(s.url) : null;
  if (url) keys.push(`url:${url}`);
  if (s.hash) keys.push(`hash:${s.hash.trim().toLowerCase()}`);
  // Title+publisher is the last resort: weak enough that it is only trusted
  // when nothing stronger exists on EITHER record (enforced by the caller).
  const t = normalizeTitle(s.title);
  if (t) keys.push(`title:${t}|${(s.publisher ?? '').toLowerCase()}`);
  return keys;
}

const strongKeys = (keys: string[]) => keys.filter(k => !k.startsWith('title:'));

export const sourceId = (key: string) => 'src-' + sha(key).slice(0, 10);

// ---------- grading ----------

const CLASS_BASE: Record<SourceClass, { letter: Letter; ceiling: Letter; why: string }> = {
  'filing':        { letter: 'A', ceiling: 'A', why: 'regulatory filing — primary' },
  'peer-reviewed': { letter: 'A', ceiling: 'A', why: 'peer-reviewed — primary' },
  'dataset':       { letter: 'A', ceiling: 'A', why: 'primary dataset' },
  'preprint':      { letter: 'B', ceiling: 'B', why: 'preprint — not peer reviewed' },
  'press':         { letter: 'C', ceiling: 'B', why: 'press coverage — secondary' },
  'vendor':        { letter: 'C', ceiling: 'B', why: 'vendor material — interested party' },
  'blog':          { letter: 'D', ceiling: 'C', why: 'personal or unattributed post' },
  'anon':          { letter: 'D', ceiling: 'C', why: 'anonymous — attribution unavailable' },
};

const LADDER: Letter[] = ['A', 'B', 'C', 'D'];
const step = (l: Letter, by: number): Letter => LADDER[Math.min(3, Math.max(0, LADDER.indexOf(l) + by))];
const worse = (a: Letter, b: Letter) => (LADDER.indexOf(a) > LADDER.indexOf(b) ? a : b);
const tierOf = (l: Letter): Tier => (l === 'A' ? 'primary' : l === 'D' ? 'low' : 'secondary');

// Deterministic, explainable, and rule-bounded: a blog never becomes a filing
// no matter how many people repeat it, and a filing never decays because nobody
// picked it up. `flags` are FACTS (paywalled, no stable identifier) that the
// session interprets against the scope policy at admission time — the catalog
// reports and never evaluates, which is §7.6's posture applied one plane down.
export function gradeSource(s: RawSource, independentCorroboration: number, claimCount = 0): Grade {
  const base = CLASS_BASE[s.class ?? 'anon'];
  const why = [base.why];
  let letter = base.letter;

  if (claimCount === 0) {
    // Nothing has been extracted from it yet, so nothing can corroborate it.
    // Saying "single-sourced" here would be a verdict on work not yet done.
    why.push('no claims extracted yet — corroboration unassessed');
  } else if (independentCorroboration >= 2) {
    letter = step(letter, -1);
    why.push(`corroborated by ${independentCorroboration} independent publishers`);
  } else if (independentCorroboration === 0) {
    if (base.letter !== 'A') letter = step(letter, +1);
    why.push('single-sourced — nothing independent agrees with its claims');
  }
  const unclamped = letter;
  letter = worse(letter, base.ceiling);
  if (letter !== unclamped) why.push(`clamped to the class ceiling ${base.ceiling} — corroboration promotes, it does not reclassify`);

  const flags: string[] = [];
  if (s.paywalled) { flags.push('paywalled'); why.push('paywalled — the scope policy decides, not the grade'); }
  if (!s.doi && !s.hash) { flags.push('unverifiable'); why.push('no DOI and no content hash — not reproducible'); }
  return { letter, tier: tierOf(letter), why, flags };
}

// ---------- ingest ----------

export interface IngestReport {
  added: string[];
  merged: { into: string; on: string }[];   // `on` is the key that actually matched
  rejected: { title: string; reason: string }[];
}

// One pass, no surface calls, no network: the caller brings the records. Dedup
// is by identity key, and a merge KEEPS THE ORIGINAL ID — a catalog id printed
// in a brief last quarter must still resolve this quarter, so ids never move.
export function ingest(cat: Catalog, incoming: RawSource[]): IngestReport {
  const report: IngestReport = { added: [], merged: [], rejected: [] };
  const byKey = keyIndex(cat);

  for (const raw of incoming) {
    if (!raw.title?.trim()) { report.rejected.push({ title: raw.title ?? '(untitled)', reason: 'no title' }); continue; }
    const keys = identityKeys(raw);
    if (!keys.length) { report.rejected.push({ title: raw.title, reason: 'no usable identity key' }); continue; }

    const strong = strongKeys(keys);
    // A weak (title+publisher) match only counts when NEITHER side has anything
    // stronger: two different filings can share a title, two different papers
    // cannot share a DOI.
    let hit: string | undefined, on = '';
    for (const k of strong) { const c = byKey.get(k); if (c) { hit = c; on = k; break; } }
    if (!hit && strong.length === 0) {
      for (const k of keys) {
        const candidate = byKey.get(k);
        if (candidate && !strongKeys(identityKeys(cat.sources.get(candidate)!)).length) { hit = candidate; on = k; break; }
      }
    }

    if (hit) {
      const existing = cat.sources.get(hit)!;
      mergeInto(existing, raw, keys);
      // Alias keys learned in a merge are identity too: the mirror URL that
      // resolved to this entry once must resolve to it again next quarter.
      for (const k of [...identityKeys(existing), ...existing.merged_from]) byKey.set(k, existing.id);
      report.merged.push({ into: existing.id, on });
      continue;
    }
    const id = sourceId(strong[0] ?? keys[0]);
    const s: Source = {
      ...raw, id,
      class: raw.class ?? 'anon',
      shelf: raw.shelf ?? 'unshelved',
      facets: [...new Set(raw.facets ?? [])].sort(),
      read: !!raw.read,
      corroborated_by: [],
      merged_from: [],
      grade: { letter: 'D', tier: 'low', why: [], flags: [] },   // regraded below
    };
    cat.sources.set(id, s);
    for (const k of keys) byKey.set(k, id);
    report.added.push(id);
  }
  regrade(cat);
  return report;
}

function keyIndex(cat: Catalog): Map<string, string> {
  const m = new Map<string, string>();
  for (const s of cat.sources.values()) for (const k of identityKeys(s)) m.set(k, s.id);
  return m;
}

// Merge is additive and conservative: fill what is missing, union what is a
// set, and never downgrade `read` — a source stays read once anyone read it.
function mergeInto(existing: Source, raw: RawSource, keys: string[]) {
  const before = new Set([...identityKeys(existing), ...existing.merged_from]);
  existing.url ??= raw.url;
  existing.doi ??= raw.doi;
  existing.hash ??= raw.hash;
  existing.publisher ??= raw.publisher;
  existing.ref ??= raw.ref;
  if (raw.class && existing.class === 'anon') existing.class = raw.class;
  if (raw.paywalled !== undefined) existing.paywalled ||= raw.paywalled;
  if (raw.shelf && existing.shelf === 'unshelved') existing.shelf = raw.shelf;
  existing.facets = [...new Set([...existing.facets, ...(raw.facets ?? [])])].sort();
  existing.read ||= !!raw.read;
  for (const k of keys) if (!before.has(k)) { existing.merged_from.push(k); before.add(k); }
}

// Corroboration is a CLAIMS relation, not a citation count: two sources
// corroborate when they say the same thing about the same subject, and only
// distinct publishers count as independent. That is why grading runs after
// every ingest — the corpus decides the grade, not the record alone.
export function regrade(cat: Catalog) {
  const agrees = new Map<string, Set<string>>();
  for (const [a, b, verdict] of pairwiseClaims(cat)) {
    if (verdict !== 'agree') continue;
    if (a.source === b.source) continue;
    (agrees.get(a.source) ?? agrees.set(a.source, new Set()).get(a.source)!).add(b.source);
    (agrees.get(b.source) ?? agrees.set(b.source, new Set()).get(b.source)!).add(a.source);
  }
  const claimCount = new Map<string, number>();
  for (const c of cat.claims.values()) claimCount.set(c.source, (claimCount.get(c.source) ?? 0) + 1);
  for (const s of cat.sources.values()) {
    const peers = [...(agrees.get(s.id) ?? [])].sort();
    s.corroborated_by = peers;
    const publishers = new Set(peers
      .map(id => cat.sources.get(id)?.publisher?.toLowerCase())
      .filter((p): p is string => !!p && p !== s.publisher?.toLowerCase()));
    s.grade = gradeSource(s, publishers.size, claimCount.get(s.id) ?? 0);
  }
}

// ---------- claims ----------

export const claimId = (c: Omit<Claim, 'id'>) =>
  'clm-' + sha(`${c.source}|${c.subject}|${c.predicate}|${JSON.stringify(c.value)}`).slice(0, 10);

export function addClaims(cat: Catalog, claims: Omit<Claim, 'id'>[]): string[] {
  const ids: string[] = [];
  for (const c of claims) {
    if (!cat.sources.has(c.source)) continue;   // a claim with no source is not a claim
    const id = claimId(c);
    cat.claims.set(id, { ...c, id });
    ids.push(id);
  }
  regrade(cat);
  return ids;
}

// ---------- contradiction detection ----------

export type ContradictionKind =
  | 'numeric-divergence'   // same subject, same basis, same unit, numbers apart
  | 'polarity'             // one asserts, one denies
  | 'label';               // incompatible categorical verdicts

export type Suppression = 'basis-mismatch' | 'unit-mismatch' | 'ruled' | 'same-source';

export interface Contradiction {
  id: string;
  subject: string;
  predicate: string;
  kind: ContradictionKind;
  a: string; b: string;          // claim ids, ordered
  spread?: number;               // relative divergence, for numeric
  suppressed?: Suppression;      // present ⇒ NOT a question; the reason is the value
  reason: string;
}

const pairKey = (a: string, b: string, kind: string) =>
  'ctr-' + sha([a, b].sort().join('|') + '|' + kind).slice(0, 10);

type Verdict = 'agree' | ContradictionKind | Suppression;

function compare(a: Claim, b: Claim, tolerance: number): Verdict {
  if (a.source === b.source) return 'same-source';
  const va = a.value, vb = b.value;
  if (va.kind !== vb.kind) return 'label';
  if (va.kind === 'quantity' && vb.kind === 'quantity') {
    // A number that measures a different thing is not a disagreement about the
    // world. Suppressing these is the whole reason the detector is worth
    // having: a contradiction engine that cries wolf gets turned off by hour
    // three, and then the real ones go unseen.
    if (va.basis.trim().toLowerCase() !== vb.basis.trim().toLowerCase()) return 'basis-mismatch';
    if (va.unit.trim().toLowerCase() !== vb.unit.trim().toLowerCase()) return 'unit-mismatch';
    const denom = Math.max(Math.abs(va.n), Math.abs(vb.n)) || 1;
    return Math.abs(va.n - vb.n) / denom > tolerance ? 'numeric-divergence' : 'agree';
  }
  if (va.kind === 'polarity' && vb.kind === 'polarity') return va.assert === vb.assert ? 'agree' : 'polarity';
  if (va.kind === 'label' && vb.kind === 'label') {
    return va.label.trim().toLowerCase() === vb.label.trim().toLowerCase() ? 'agree' : 'label';
  }
  return 'agree';
}

function* pairwiseClaims(cat: Catalog, tolerance = 0.25): Generator<[Claim, Claim, Verdict]> {
  const groups = new Map<string, Claim[]>();
  for (const c of cat.claims.values()) {
    const k = `${c.subject.trim().toLowerCase()}|${c.predicate.trim().toLowerCase()}`;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(c);
  }
  for (const group of groups.values()) {
    const sorted = [...group].sort((x, y) => (x.id < y.id ? -1 : 1));
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        yield [sorted[i], sorted[j], compare(sorted[i], sorted[j], tolerance)];
      }
    }
  }
}

const SUPPRESSED = new Set<string>(['basis-mismatch', 'unit-mismatch', 'same-source']);

// Everything a pair can be, in one list: real contradictions, and the
// near-misses with the reason they are not. Both are reportable — the
// suppressed ones are how the operator audits the detector's judgement.
export function detectContradictions(cat: Catalog, tolerance = 0.25): Contradiction[] {
  const ruled = new Set(cat.rulings.map(r => r.contradiction));
  const out: Contradiction[] = [];
  for (const [a, b, verdict] of pairwiseClaims(cat, tolerance)) {
    if (verdict === 'agree') continue;
    const kind = (SUPPRESSED.has(verdict) ? 'numeric-divergence' : verdict) as ContradictionKind;
    const id = pairKey(a.id, b.id, SUPPRESSED.has(verdict) ? verdict : kind);
    const [x, y] = a.id < b.id ? [a, b] : [b, a];
    const c: Contradiction = { id, subject: a.subject, predicate: a.predicate, kind, a: x.id, b: y.id, reason: '' };
    if (a.value.kind === 'quantity' && b.value.kind === 'quantity') {
      const denom = Math.max(Math.abs(a.value.n), Math.abs(b.value.n)) || 1;
      c.spread = Math.round((Math.abs(a.value.n - b.value.n) / denom) * 1000) / 1000;
    }
    const setAside = [a, b].find(cl => cl.ruling?.verdict === 'set-aside');
    if (SUPPRESSED.has(verdict)) {
      c.suppressed = verdict as Suppression;
      c.reason = verdict === 'basis-mismatch'
        ? `different denominators (${describe(a.value)} vs ${describe(b.value)}) — not a disagreement about the world`
        : verdict === 'unit-mismatch'
          ? `different units (${describe(a.value)} vs ${describe(b.value)}) — conversion is the reader's, not the catalog's`
          : 'both claims come from the same source';
    } else if (ruled.has(id)) {
      c.suppressed = 'ruled';
      const r = cat.rulings.find(r => r.contradiction === id)!;
      c.reason = `already decided: ${r.choice} (answer #${r.event} on ${r.item})`;
    } else if (setAside) {
      // The corpus-level consequence of a pair-level decision.
      c.suppressed = 'ruled';
      c.reason = `${setAside.id} was set aside by an earlier decision (answer #${setAside.ruling!.event} on ${setAside.ruling!.item})`;
    } else {
      c.reason = kind === 'numeric-divergence'
        ? `${describe(a.value)} vs ${describe(b.value)} — ${Math.round((c.spread ?? 0) * 100)}% apart on the same basis`
        : kind === 'polarity'
          ? `one source asserts what the other denies`
          : `incompatible verdicts: ${describe(a.value)} vs ${describe(b.value)}`;
    }
    out.push(c);
  }
  return out.sort((p, q) => (q.spread ?? 0) - (p.spread ?? 0) || (p.id < q.id ? -1 : 1));
}

export const open = (cs: Contradiction[]) => cs.filter(c => !c.suppressed);

export function describe(v: ClaimValue): string {
  if (v.kind === 'quantity') return `${v.n} ${v.unit} (${v.basis})`;
  if (v.kind === 'polarity') return v.assert ? 'yes' : 'no';
  return v.label;
}

// ---------- the signature move: a contradiction becomes a QUESTION ----------

export interface QuestionBody {
  prompt: string;
  options: { id: string; label: string; tradeoff?: string; evidence: Record<string, unknown>[] }[];
}

// §12.1: every option carries evidence, and evidence entries are ENVELOPES that
// round-trip. So each entry carries the whole citation — catalog id, grade,
// publisher, the verbatim quote and the URL — and the operator decides from the
// card without opening the corpus. That obligation is deliberately asymmetric
// (§1.3): assembling this is seconds of machine work and an afternoon of human
// work, so the machine does it.
export function contradictionQuestion(cat: Catalog, c: Contradiction): QuestionBody {
  const A = cat.claims.get(c.a)!, B = cat.claims.get(c.b)!;
  const ev = (cl: Claim) => {
    const s = cat.sources.get(cl.source)!;
    return {
      claim: `${s.title}: ${describe(cl.value)}`,
      catalog_id: s.id, claim_id: cl.id,
      grade: s.grade.letter, credibility: s.grade.tier,
      publisher: s.publisher ?? null, source_class: s.class,
      quote: cl.quote,
      ...(s.url ? { url: s.url } : {}), ...(s.doi ? { doi: s.doi } : {}),
      ...(s.grade.flags.length ? { flags: s.grade.flags } : {}),
      corroboration: s.corroborated_by.length,
    };
  };
  const label = (cl: Claim) => `${cat.sources.get(cl.source)!.title} — ${describe(cl.value)}`;
  const tradeoff = (mine: Claim, other: Claim) => {
    const s = cat.sources.get(mine.source)!, o = cat.sources.get(other.source)!;
    if (s.grade.letter === o.grade.letter) return `same grade (${s.grade.letter}) as the alternative — the choice is editorial, not evidentiary`;
    return s.grade.letter < o.grade.letter
      ? `better graded (${s.grade.letter} vs ${o.grade.letter}) but ${s.grade.flags.includes('paywalled') ? 'paywalled' : 'narrower'}`
      : `worse graded (${s.grade.letter} vs ${o.grade.letter}); take it only if the basis is the one we argue from`;
  };
  return {
    prompt: `Catalog contradiction on ${c.subject} / ${c.predicate}: ${c.reason}. Both sources are in the shelf and both are graded; the brief can carry only one number.`,
    options: [
      { id: 'A', label: label(A), tradeoff: tradeoff(A, B), evidence: [ev(A)] },
      { id: 'B', label: label(B), tradeoff: tradeoff(B, A), evidence: [ev(B)] },
      // An empty evidence array is an honest "none" (§12.1): carrying both is a
      // presentational choice, and there is no source that argues for it.
      { id: 'both', label: 'Carry both as a range, flagged', tradeoff: 'honest, and unquotable in an exec summary', evidence: [] },
    ],
  };
}

// The decision comes back OUT of the protocol plane and into the catalog, with
// the answer event's seq as provenance. This is the compounding: next quarter
// the detector finds the same pair, sees the ruling, and suppresses it —
// nobody re-asks a question the operator already answered.
export function applyRuling(cat: Catalog, r: Ruling): { claims: string[]; set_aside: string[]; retired: number } {
  // Find the pair BEFORE recording the ruling — once recorded, the detector
  // suppresses it (which is the point) and it would no longer be findable.
  const found = detectContradictions(cat);
  const pair = found.find(x => x.id === r.contradiction);
  if (!pair) throw new Error(`no contradiction ${r.contradiction} in this catalog`);
  const before = open(found).length;
  cat.rulings = cat.rulings.filter(x => x.contradiction !== r.contradiction).concat(r);

  // The option ids `contradictionQuestion` emits are A (= pair.a), B (= pair.b)
  // and `both`; a raw claim id is accepted too, for a decision written in the
  // operator's own words.
  const winner = r.choice === 'A' ? pair.a : r.choice === 'B' ? pair.b
    : r.choice === pair.a || r.choice === pair.b ? r.choice : null;
  const verdictFor = (id: string): 'kept' | 'set-aside' | 'both' =>
    winner === null ? 'both' : id === winner ? 'kept' : 'set-aside';

  const claims: string[] = [], set_aside: string[] = [];
  for (const id of [pair.a, pair.b]) {
    const c = cat.claims.get(id);
    if (!c) continue;
    const verdict = verdictFor(id);
    c.ruling = { contradiction: r.contradiction, choice: r.choice, event: r.event, item: r.item, note: r.note, verdict };
    claims.push(id);
    if (verdict === 'set-aside') set_aside.push(id);
  }
  return { claims, set_aside, retired: before - open(detectContradictions(cat)).length };
}

// ---------- coverage ----------

export interface Coverage {
  shelf: string;
  entries: number;
  read: number;
  unread: number;
  coverage: number;                                    // percent, one decimal
  by_facet: Record<string, { entries: number; read: number; coverage: number }>;
  unextracted: number;                                 // read, but no claims pulled out of it yet
  thinnest: string | null;                             // the facet least read
}

const pct = (read: number, total: number) => (total ? Math.round((read / total) * 1000) / 10 : 100);

// "What have we NOT read" — the only honest measure of an exhaustive study, and
// the number the §11 tiebreak sorts on (types/registry.md). Computed here,
// reported into `links.catalog` by a creator client, never derived by the
// surface: the surface computes from data it holds, and it does not hold a
// corpus (§8).
export function coverage(cat: Catalog, shelf?: string): Coverage {
  const rows = [...cat.sources.values()].filter(s => !shelf || s.shelf === shelf);
  const by_facet: Coverage['by_facet'] = {};
  for (const s of rows) {
    for (const f of s.facets.length ? s.facets : ['unfaceted']) {
      const b = (by_facet[f] ??= { entries: 0, read: 0, coverage: 0 });
      b.entries++; if (s.read) b.read++;
    }
  }
  for (const b of Object.values(by_facet)) b.coverage = pct(b.read, b.entries);
  const read = rows.filter(s => s.read).length;
  const withClaims = new Set([...cat.claims.values()].map(c => c.source));
  const facets = Object.entries(by_facet).sort((a, b) => a[1].coverage - b[1].coverage || (a[0] < b[0] ? -1 : 1));
  return {
    shelf: shelf ?? '*',
    entries: rows.length, read, unread: rows.length - read,
    coverage: pct(read, rows.length),
    by_facet, unextracted: rows.filter(s => s.read && !withClaims.has(s.id)).length,
    thinnest: facets.length ? facets[0][0] : null,
  };
}

export const shelves = (cat: Catalog) => [...new Set([...cat.sources.values()].map(s => s.shelf))].sort();

// The bounded set a deliverable actually CITES, in `links.sources` shape: the
// corpus stays in the catalog, and the protocol record carries a handful of ids
// (types/registry.md). Ten thousand sources; one link entry per citation.
export function citation(cat: Catalog, id: string, cited_for?: string) {
  const s = cat.sources.get(id);
  if (!s) throw new Error(`no catalog entry ${id}`);
  return {
    id: s.id, title: s.title, credibility: s.grade.tier, grade: s.grade.letter,
    ...(s.url ? { url: s.url } : {}), ...(s.doi ? { doi: s.doi } : {}),
    ...(cited_for ? { cited_for } : {}),
  };
}

// ---------- persistence: jsonl in, markdown out ----------

const readJsonl = <T>(path: string): T[] =>
  existsSync(path)
    ? readFileSync(path, 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('//')).map(l => JSON.parse(l) as T)
    : [];

const writeJsonl = (path: string, rows: unknown[]) =>
  writeFileSync(path, rows.map(r => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));

export function load(dir: string): Catalog {
  const cat = emptyCatalog();
  for (const s of readJsonl<Source>(join(dir, 'sources.jsonl'))) cat.sources.set(s.id, s);
  for (const c of readJsonl<Claim>(join(dir, 'claims.jsonl'))) cat.claims.set(c.id, c);
  cat.rulings = readJsonl<Ruling>(join(dir, 'rulings.jsonl'));
  if (cat.sources.size) regrade(cat);
  return cat;
}

export function save(dir: string, cat: Catalog) {
  mkdirSync(dir, { recursive: true });
  const sorted = [...cat.sources.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  writeJsonl(join(dir, 'sources.jsonl'), sorted);
  writeJsonl(join(dir, 'claims.jsonl'), [...cat.claims.values()].sort((a, b) => (a.id < b.id ? -1 : 1)));
  writeJsonl(join(dir, 'rulings.jsonl'), cat.rulings);
}

const SHARDS = '0123456789abcdef'.split('');
const shardOf = (id: string) => id.slice(4, 5);

// The knowledge-plane face of the catalog: rewritten wholesale every emit —
// edited in place, never appended (§1.4/§13.2) — so git carries the diff and
// `knowledge.query` greps the current truth and nothing else.
export function emit(dir: string, cat: Catalog): { pages: string[]; entries: number } {
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (/^shard-[0-9a-f]\.md$/.test(f)) unlinkSync(join(dir, f));

  const pages: string[] = [];
  const contradictions = detectContradictions(cat);
  const byShard = new Map<string, Source[]>();
  for (const s of cat.sources.values()) {
    const k = SHARDS.includes(shardOf(s.id)) ? shardOf(s.id) : '0';
    (byShard.get(k) ?? byShard.set(k, []).get(k)!).push(s);
  }
  const claimsBySource = new Map<string, Claim[]>();
  for (const c of cat.claims.values()) (claimsBySource.get(c.source) ?? claimsBySource.set(c.source, []).get(c.source)!).push(c);

  for (const [shard, rows] of [...byShard.entries()].sort()) {
    const path = join(dir, `shard-${shard}.md`);
    const body = rows.sort((a, b) => (a.id < b.id ? -1 : 1)).map(s => {
      const claims = (claimsBySource.get(s.id) ?? []).map(c =>
        `  - ${c.subject} / ${c.predicate}: **${describe(c.value)}**` +
        (c.ruling ? ` — ruled \`${c.ruling.choice}\` (event #${c.ruling.event} on ${c.ruling.item})` : '') +
        `\n    > ${c.quote}`).join('\n');
      return [
        `## ${s.id} · ${s.grade.letter} · ${s.grade.tier}`,
        `**${s.title}**${s.publisher ? ` — ${s.publisher}` : ''}`,
        [s.url ? `<${s.url}>` : null, s.doi ? `doi \`${s.doi}\`` : null,
         `shelf \`${s.shelf}\``, s.facets.length ? `facets ${s.facets.join(', ')}` : null,
         s.read ? '**read**' : 'unread'].filter(Boolean).join(' · '),
        `Graded **${s.grade.letter}/${s.grade.tier}**: ${s.grade.why.join('; ')}.` +
          (s.grade.flags.length ? ` Flags: ${s.grade.flags.join(', ')}.` : ''),
        s.corroborated_by.length ? `Corroborated by: ${s.corroborated_by.join(', ')}.` : null,
        s.merged_from.length ? `Deduped: folded in ${s.merged_from.length} alias key(s).` : null,
        s.ref ? `Admitted on \`${s.ref}\`.` : null,
        claims || null,
      ].filter(Boolean).join('\n');
    }).join('\n\n');
    writeFileSync(path, `# Catalog shard ${shard} — owp-research\n\n` +
      `Generated by \`tools/catalog.ts emit\`; the record of truth is \`sources.jsonl\`\n` +
      `beside it. Rewritten in place on every emit — git carries the diff.\n\n${body}\n`);
    pages.push(path);
  }

  const index = join(dir, 'INDEX.md');
  const shelfRows = shelves(cat).map(sh => coverage(cat, sh));
  const openC = open(contradictions);
  writeFileSync(index, [
    '# The catalog — index',
    '',
    'The corpus of this research desk. It lives in the knowledge plane, not in',
    '`links.sources`: a deliverable cites a handful of ids, the shelf holds the',
    'thousands (see `types/registry.md`, `EVIDENCE.md`).',
    '',
    `**${cat.sources.size} sources · ${cat.claims.size} claims · ${cat.rulings.length} rulings · ${openC.length} open contradictions**`,
    '',
    '## Coverage by shelf',
    '',
    '| shelf | entries | read | coverage | thinnest facet |',
    '|---|---:|---:|---:|---|',
    ...shelfRows.map(c => `| ${c.shelf} | ${c.entries} | ${c.read} | ${c.coverage}% | ${c.thinnest ?? '—'} (${c.thinnest ? c.by_facet[c.thinnest].coverage : 100}%) |`),
    '',
    '## Grades',
    '',
    '| grade | credibility | count |',
    '|---|---|---:|',
    ...LADDER.map(l => `| ${l} | ${tierOf(l)} | ${[...cat.sources.values()].filter(s => s.grade.letter === l).length} |`),
    '',
    '## Open contradictions',
    '',
    openC.length
      ? openC.map(c => `- **${c.subject} / ${c.predicate}** — ${c.reason}  \n  \`${c.id}\` · ${c.a} vs ${c.b}`).join('\n')
      : '_None open._',
    '',
    '## Settled — do not re-litigate',
    '',
    cat.rulings.length
      ? cat.rulings.map(r => `- \`${r.contradiction}\` → **${r.choice}** (answer #${r.event} on ${r.item})${r.note ? ` — ${r.note}` : ''}`).join('\n')
      : '_Nothing settled yet._',
    '',
    '## Suppressed — looked like disagreements, are not',
    '',
    contradictions.filter(c => c.suppressed && c.suppressed !== 'ruled').length
      ? contradictions.filter(c => c.suppressed && c.suppressed !== 'ruled')
        .map(c => `- **${c.subject} / ${c.predicate}** (${c.suppressed}) — ${c.reason}`).join('\n')
      : '_None._',
    '',
  ].join('\n'));
  pages.push(index);
  return { pages, entries: cat.sources.size };
}
